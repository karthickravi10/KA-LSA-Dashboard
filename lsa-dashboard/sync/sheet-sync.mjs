// Google Sheet -> dashboard sync. Platform neutral: runs in a Cloudflare Worker and in Node (GitHub Actions).
//
//   1. signs in to Google as a SERVICE ACCOUNT (the Sheet is shared with it as Viewer)
//   2. exports the Sheet as .xlsx and runs it through the SAME cleaning pipeline as a manual upload
//   3. signs in to Supabase as a dedicated administrator account (no service-role key anywhere) and publishes
//      through the same tables and publish_upload() function the browser uses, so every rule and
//      Row Level Security policy still applies and a failed sync leaves the previous data live.
//
// Nothing here talks to the browser. Secrets come in through `env` only.

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const GSHEET_MIME = 'application/vnd.google-apps.spreadsheet';
const MAX_BYTES = 40 * 1048576;
const SOURCE_PREFIX = 'Google Sheet: ';
const REQUIRED = ['GOOGLE_SERVICE_ACCOUNT', 'GOOGLE_SHEET_ID', 'SYNC_EMAIL', 'SYNC_PASSWORD'];

const b64url = (buf) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const enc = (o) => b64url(new TextEncoder().encode(typeof o === 'string' ? o : JSON.stringify(o)));
const pemToDer = (pem) => Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
const hostOnly = (u) => { try { return new URL(u).host; } catch { return u; } };

export class SyncError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export function missingSettings(env) { return REQUIRED.filter((k) => !env[k] || !String(env[k]).trim()); }

export function parseServiceAccount(raw) {
  let j;
  try { j = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { throw new SyncError('bad_service_account', 'GOOGLE_SERVICE_ACCOUNT is not valid JSON. Paste the whole contents of the key file you downloaded from Google Cloud.'); }
  if (!j || !j.client_email || !j.private_key) throw new SyncError('bad_service_account', 'GOOGLE_SERVICE_ACCOUNT must be the full JSON key file (it needs client_email and private_key).');
  return j;
}

async function googleToken(sa, env, f) {
  const now = Math.floor(Date.now() / 1000);
  const tokenUri = env.GOOGLE_TOKEN_URI || sa.token_uri || 'https://oauth2.googleapis.com/token';
  const head = enc({ alg: 'RS256', typ: 'JWT' });
  const claim = enc({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/drive.readonly', aud: tokenUri, iat: now, exp: now + 3300 });
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head + '.' + claim));
  const r = await f(tokenUri, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claim + '.' + b64url(sig) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new SyncError('google_auth', 'Google refused the service account (' + (j.error_description || j.error || r.status) + '). Check that the Google Drive API is enabled for the project and that the key has not been deleted.');
  return j.access_token;
}

async function sheetMeta(id, token, base, f) {
  const r = await f(base + '/drive/v3/files/' + encodeURIComponent(id) + '?fields=id,name,mimeType,modifiedTime,size&supportsAllDrives=true', { headers: { authorization: 'Bearer ' + token } });
  if (r.status === 404 || r.status === 403) throw new SyncError('sheet_access', 'The service account cannot open this Google Sheet (' + r.status + '). Share the Sheet with the service account\'s email address as Viewer, and check GOOGLE_SHEET_ID.');
  if (!r.ok) throw new SyncError('google_error', 'Google Drive returned ' + r.status + ' when reading the Sheet details.');
  return r.json();
}

async function sheetBytes(meta, token, base, f) {
  const isNative = meta.mimeType === GSHEET_MIME;
  const url = base + '/drive/v3/files/' + encodeURIComponent(meta.id) + (isNative ? '/export?mimeType=' + encodeURIComponent(XLSX_MIME) : '?alt=media') + (isNative ? '' : '&supportsAllDrives=true');
  const r = await f(url, { headers: { authorization: 'Bearer ' + token } });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new SyncError('google_export', 'Google could not export the Sheet as Excel (' + r.status + '). ' + (/too large|exportSizeLimitExceeded/i.test(t) ? 'The Sheet is larger than Google\'s 10 MB export limit; remove unused tabs or rows.' : ''));
  }
  const buf = await r.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) throw new SyncError('too_large', 'The exported workbook is ' + Math.round(buf.byteLength / 1048576) + ' MB, over the 40 MB limit.');
  return buf;
}

// ---- Supabase (as the sync administrator, through the normal REST API and RLS) ----
function db(url, anon, jwt, f) {
  const H = (extra) => ({ apikey: anon, authorization: 'Bearer ' + jwt, 'content-type': 'application/json', ...extra });
  const bad = async (r, what) => { const j = await r.json().catch(() => ({})); return new SyncError('database', what + ' failed (' + r.status + '): ' + (j.message || j.msg || r.statusText)); };
  return {
    async get(path) { const r = await f(url + '/rest/v1/' + path, { headers: H() }); if (!r.ok) throw await bad(r, 'Reading ' + path.split('?')[0]); return r.json(); },
    async post(path, body, what) { const r = await f(url + '/rest/v1/' + path, { method: 'POST', headers: H({ prefer: 'return=minimal' }), body: JSON.stringify(body) }); if (!r.ok) throw await bad(r, what || path); },
    async rpc(name, args) { const r = await f(url + '/rest/v1/rpc/' + name, { method: 'POST', headers: H(), body: JSON.stringify(args) }); if (!r.ok) throw await bad(r, name + '()'); },
    async store(path, bytes) { try { const r = await f(url + '/storage/v1/object/workbooks/' + path, { method: 'POST', headers: { apikey: anon, authorization: 'Bearer ' + jwt, 'content-type': XLSX_MIME }, body: bytes }); return r.ok ? path : null; } catch { return null; } },
  };
}

export async function supabaseSignIn(url, anon, email, password, f) {
  const r = await f(url + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: anon, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new SyncError('sync_login', 'The sync login (SYNC_EMAIL) could not sign in to Supabase (' + (j.msg || j.error_description || r.status) + '). Check the e-mail and password, and that the user is confirmed.');
  return j;
}

const uuid = () => crypto.randomUUID();
const stamp = (t) => (t ? new Date(t).getTime() : 0);

/** Run one sync. Returns { state, ... }:
 *   not_configured | unchanged | published | failed     (config and access problems throw SyncError)
 *  options: { force, deps: { XLSX, LSA }, fetch, supabase: { url, anonKey } , now }   */
export async function runSync(env, opts) {
  const f = opts.fetch || fetch, { XLSX, LSA } = opts.deps, force = !!opts.force;
  const missing = missingSettings(env);
  if (missing.length) return { state: 'not_configured', missing };
  const sb = opts.supabase || {};
  if (!sb.url || !sb.anonKey) throw new SyncError('config', 'The site\'s Supabase address and public key are not available to the sync job.');
  const sa = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT);
  const base = (env.GOOGLE_API_BASE || 'https://www.googleapis.com').replace(/\/+$/, '');

  const gtoken = await googleToken(sa, env, f);
  const meta = await sheetMeta(String(env.GOOGLE_SHEET_ID).trim(), gtoken, base, f);
  const session = await supabaseSignIn(sb.url, sb.anonKey, env.SYNC_EMAIL.trim(), env.SYNC_PASSWORD, f);
  const jwt = session.access_token, d = db(sb.url, sb.anonKey, jwt, f);

  // is this sync user really an administrator? (the database would refuse anyway; this gives a clear message)
  const me = (await d.get('profiles?select=role&id=eq.' + encodeURIComponent(session.user && session.user.id))) || [];
  if (!me.length || me[0].role !== 'admin') throw new SyncError('not_admin', 'The sync login is not an Administrator. In the Supabase SQL editor run:  select public.grant_role(\'' + env.SYNC_EMAIL.trim() + '\', \'admin\');');

  const label = SOURCE_PREFIX + (meta.name || 'Sheet');
  const recent = await d.get('uploads?select=id,uploaded_at,status,original_filename,error_message&order=uploaded_at.desc&limit=30');
  const last = recent.find((u) => String(u.original_filename || '').startsWith(SOURCE_PREFIX));
  const modified = stamp(meta.modifiedTime);
  if (!force && last) {
    const sameOrNewer = modified <= stamp(last.uploaded_at);
    const ok = last.status === 'published' || last.status === 'superseded';
    const retryFailedAfter = 2 * 3600 * 1000;
    if (sameOrNewer && (ok || (Date.now() - stamp(last.uploaded_at)) < retryFailedAfter)) {
      return { state: 'unchanged', sheet: meta.name, modifiedTime: meta.modifiedTime, lastSyncAt: last.uploaded_at, lastStatus: last.status, lastError: last.error_message || null };
    }
  }

  const bytes = await sheetBytes(meta, gtoken, base, f);
  const id = uuid();
  const fileName = label + '.xlsx';
  const fail = async (title, items) => {
    const msg = title + ': ' + items.map((x) => (x.sheet ? x.sheet + ' - ' : '') + x.msg).join(' | ');
    // leave a visible row in the upload history, and keep the previous data live
    try {
      await d.post('uploads', { id, original_filename: label, status: 'processing' }, 'Recording the failed sync');
      await d.rpc('mark_upload_failed', { p_upload_id: id, p_message: msg });
    } catch { /* history is best effort */ }
    return { state: 'failed', sheet: meta.name, title, errors: items, message: msg };
  };

  let wb;
  try { wb = XLSX.read(new Uint8Array(bytes), { type: 'array', cellDates: true }); }
  catch (e) { return fail('The exported Sheet could not be opened', [{ msg: String(e && e.message || e) }]); }
  const v = LSA.validateWorkbook(XLSX, wb);
  if (v.errors.length) return fail('The Google Sheet cannot be published until these are fixed', v.errors);
  let data;
  try { data = LSA.cleanWorkbook(XLSX, wb, { fileName }); }
  catch (e) { return fail('The Google Sheet could not be processed', [{ msg: String(e && e.message || e) }]); }
  const v2 = LSA.validateDataset(data);
  if (v2.errors.length) return fail('The processed data is not usable', v2.errors);

  const json = JSON.stringify(data);
  const path = await d.store(id + '/' + fileName.replace(/[^A-Za-z0-9._-]+/g, '_'), bytes);
  const fixes = Object.values(data.fixes || {}).reduce((a, b) => a + b, 0);
  const warns = (data.issues || []).filter((i) => i.sev === 'warn').length;
  await d.post('uploads', { id, original_filename: label, status: 'processing', latest_data_date: data.latest || null, records_processed: data.records.length,
    rows_read: data.rawRows, warnings_count: warns, fixes_count: fixes, size_bytes: json.length, workbook_path: path }, 'Creating the upload record');
  try {
    await d.post('datasets', { upload_id: id, data }, 'Saving the processed data');
    await d.rpc('publish_upload', { p_upload_id: id });
  } catch (e) {
    try { await d.rpc('mark_upload_failed', { p_upload_id: id, p_message: e.message }); } catch { /* best effort */ }
    return { state: 'failed', sheet: meta.name, title: 'Publishing failed', errors: [{ msg: e.message }], message: e.message + ' The previous dataset is still live.' };
  }
  return { state: 'published', sheet: meta.name, modifiedTime: meta.modifiedTime, uploadId: id, records: data.records.length, rows: data.rawRows, latest: data.latest, fixes, warnings: warns };
}

/** Status for the dashboard (administrators): is it configured, what did the last sync do. */
export async function syncStatus(env, opts) {
  const f = opts.fetch || fetch;
  const missing = missingSettings(env);
  const out = { configured: !missing.length, missing, serviceAccountEmail: null, sheetId: env.GOOGLE_SHEET_ID ? String(env.GOOGLE_SHEET_ID).trim() : null };
  try { out.serviceAccountEmail = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT).client_email; } catch { /* not set */ }
  void f; return out;
}

export { SOURCE_PREFIX, hostOnly };
