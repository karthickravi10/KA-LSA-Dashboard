// Google Sheet sync tests: fake Google (token + Drive) and the fake Supabase over the real Postgres schema + RLS.
//   node tests/make-fixtures.mjs && node tests/sync.test.mjs      (needs the test Postgres, see tests/e2e header)
import http from 'node:http';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';
import './e2e/fake-supabase.mjs';
import { runSync, SyncError } from '../sync/sheet-sync.mjs';
import worker from '../src/worker.js';
const require = createRequire(import.meta.url);
const XLSX = require('../public/vendor/xlsx.full.min.js');
const LSA = require('../public/js/processing.js');
const here = dirname(fileURLToPath(import.meta.url));
const fx = (n) => readFileSync(join(here, 'fixtures', n));
const API = 'http://localhost:54321', GPORT = 54400, G = 'http://localhost:' + GPORT;

// ---- fake Google ----
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = { type: 'service_account', client_email: 'sync@proj.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: G + '/token' };
const g = { sheet: 'good.xlsx', modified: '2026-12-01T10:00:00.000Z', share: true, name: 'KA LSA Habitation Master', mime: 'application/vnd.google-apps.spreadsheet', tokens: 0, exports: 0, lastAssertion: null };
http.createServer(async (req, res) => {
  const u = new URL(req.url, G), send = (c, b, t = 'application/json') => { res.writeHead(c, { 'content-type': t }); res.end(Buffer.isBuffer(b) ? b : typeof b === 'string' ? b : JSON.stringify(b)); };
  if (u.pathname === '/token') {
    const body = await new Promise((ok) => { let s = ''; req.on('data', (d) => (s += d)); req.on('end', () => ok(s)); });
    const a = new URLSearchParams(body).get('assertion'); g.lastAssertion = a; const [h, c, s] = a.split('.');
    const okSig = crypto.verify('sha256', Buffer.from(h + '.' + c), publicKey, Buffer.from(s, 'base64url'));
    const claim = JSON.parse(Buffer.from(c, 'base64url').toString());
    if (!okSig || claim.iss !== SA.client_email || claim.aud !== SA.token_uri || !/drive\.readonly$/.test(claim.scope)) return send(400, { error: 'invalid_grant', error_description: 'bad assertion' });
    g.tokens++; return send(200, { access_token: 'gtoken', expires_in: 3600 });
  }
  if (req.headers.authorization !== 'Bearer gtoken') return send(401, { error: 'no' });
  if (!g.share) return send(404, { error: { message: 'File not found' } });
  if (u.pathname === '/drive/v3/files/SHEET1' && !u.searchParams.get('alt')) return send(200, { id: 'SHEET1', name: g.name, mimeType: g.mime, modifiedTime: g.modified });
  if (u.pathname === '/drive/v3/files/SHEET1/export' && /spreadsheetml/.test(u.searchParams.get('mimeType'))) { g.exports++; return send(200, fx(g.sheet), 'application/octet-stream'); }
  if (u.pathname === '/drive/v3/files/SHEET1' && u.searchParams.get('alt') === 'media') { g.exports++; return send(200, fx(g.sheet), 'application/octet-stream'); }
  send(404, {});
}).listen(GPORT);

const edited = async () => { await new Promise((ok) => setTimeout(ok, 40)); return new Date().toISOString(); };
const post = (p, b) => fetch(API + p, { method: 'POST', body: JSON.stringify(b || {}) }).then((r) => r.json());
const sql = (q) => post('/__test/query', { sql: q });
const ENV = { GOOGLE_SERVICE_ACCOUNT: JSON.stringify(SA), GOOGLE_SHEET_ID: 'SHEET1', SYNC_EMAIL: 'sync@lsa.test', SYNC_PASSWORD: 'Sync-pass-1!', GOOGLE_API_BASE: G };
const SB = { url: API, anonKey: 'test-anon-key' };
const run = (over, o) => runSync({ ...ENV, ...(over || {}) }, { deps: { XLSX, LSA }, supabase: SB, ...(o || {}) });

await post('/__test/reset');
await post('/__test/user', { email: 'sync@lsa.test', password: 'Sync-pass-1!', role: 'admin' });
await post('/__test/user', { email: 'viewer@lsa.test', password: 'Vi3wer-pass!', role: 'viewer' });
await post('/__test/user', { email: 'admin@lsa.test', password: 'Adm1n-pass!', role: 'admin' });
await post('/__test/user', { email: 'notadmin@lsa.test', password: 'Nope-pass-1!', role: 'viewer' });

let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n').slice(0, 4).join('\n       ')); } };
const state = async () => (await sql('select s.records_processed, s.original_filename, s.version::int as version, s.current_upload_id from public.app_state s'))[0];
const ups = () => sql('select original_filename, status, error_message, workbook_path, uploaded_by_email from public.uploads order by uploaded_at');

console.log('Google Sheet sync');
await t('nothing configured: reports exactly what is missing and does nothing', async () => {
  const r = await runSync({}, { deps: { XLSX, LSA }, supabase: SB });
  assert.equal(r.state, 'not_configured'); assert.deepEqual(r.missing, ['GOOGLE_SERVICE_ACCOUNT', 'GOOGLE_SHEET_ID', 'SYNC_EMAIL', 'SYNC_PASSWORD']);
});
await t('first sync exports the Sheet as Excel, cleans it like an upload, and publishes it', async () => {
  const r = await run(); assert.equal(r.state, 'published'); assert.ok(r.records > 0);
  const s = await state(); assert.equal(s.records_processed, r.records); assert.equal(s.original_filename, 'Google Sheet: KA LSA Habitation Master.xlsx'.replace('.xlsx', ''));
  const u = await ups(); assert.equal(u.length, 1); assert.equal(u[0].status, 'published'); assert.equal(u[0].uploaded_by_email, 'sync@lsa.test'); assert.match(u[0].workbook_path || '', /\.xlsx$/);
});
await t('the Google sign-in is a correctly signed service-account assertion with read-only Drive scope', async () => { assert.ok(g.tokens >= 1); assert.equal(g.lastAssertion.split('.').length, 3); });
await t('the same data as a manual upload (identical processing code)', async () => {
  const d = LSA.cleanWorkbook(XLSX, XLSX.read(fx('good.xlsx'), { type: 'buffer', cellDates: true }), { fileName: 'x' });
  const [row] = await sql('select data from public.datasets limit 1');
  assert.equal(row.data.records.length, d.records.length); assert.deepEqual(row.data.records.map((r) => r.conc.polCat || r.polCat), d.records.map((r) => r.conc.polCat || r.polCat));
});
await t('Sheet not edited since the last sync: nothing is published, nothing is downloaded', async () => {
  const before = g.exports, v = (await state()).version;
  const r = await run(); assert.equal(r.state, 'unchanged'); assert.equal(g.exports, before); assert.equal((await state()).version, v);
});
await t('"Sync now" (force) publishes again even when unchanged', async () => {
  const v = (await state()).version; const r = await run({}, { force: true }); assert.equal(r.state, 'published'); assert.equal((await state()).version, v + 1);
});
await t('Sheet edited after the last sync: published again; older one becomes history', async () => {
  g.modified = await edited(); g.sheet = 'good_day2.xlsx';
  const r = await run(); assert.equal(r.state, 'published');
  const u = await ups(); assert.equal(u.filter((x) => x.status === 'published').length, 1); assert.ok(u.filter((x) => x.status === 'superseded').length >= 2);
});
await t('an uploaded .xlsx kept in Drive (not a native Sheet) is read with a plain download', async () => {
  g.mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'; g.modified = await edited();
  const r = await run(); assert.equal(r.state, 'published'); g.mime = 'application/vnd.google-apps.spreadsheet';
});
await t('a broken Sheet (missing tabs) is NOT published: the previous data stays live and the failure is in the history', async () => {
  const live = await state(); g.sheet = 'missing_sheets.xlsx'; g.modified = await edited();
  const r = await run(); assert.equal(r.state, 'failed'); assert.match(r.message, /Political Parties|CPS/);
  const s = await state(); assert.equal(s.current_upload_id, live.current_upload_id); assert.equal(s.version, live.version);
  const u = await ups(); assert.equal(u[u.length - 1].status, 'failed'); assert.match(u[u.length - 1].error_message, /cannot be published/);
});
await t('a failed Sheet is not retried every run; fixing the Sheet makes the next run pick it up', async () => {
  const exp = g.exports; const r1 = await run(); assert.equal(r1.state, 'unchanged'); assert.equal(r1.lastStatus, 'failed'); assert.equal(g.exports, exp);
  g.sheet = 'good_day2.xlsx'; g.modified = await edited(); const r2 = await run(); assert.equal(r2.state, 'published');
});
await t('a failure while saving leaves the previous data live (simulated database outage)', async () => {
  const live = await state(); await post('/__test/fail-next-publish');
  const r = await run({}, { force: true }); assert.equal(r.state, 'failed'); assert.match(r.message, /previous dataset is still live/i);
  assert.equal((await state()).current_upload_id, live.current_upload_id);
});
await t('Sheet not shared with the service account: clear instruction naming the cause', async () => {
  g.share = false; await assert.rejects(() => run(), (e) => e instanceof SyncError && e.code === 'sheet_access' && /Share the Sheet/.test(e.message)); g.share = true;
});
await t('wrong sync password: clear message, nothing changes', async () => {
  const v = (await state()).version; await assert.rejects(() => run({ SYNC_PASSWORD: 'wrong' }), (e) => e.code === 'sync_login'); assert.equal((await state()).version, v);
});
await t('a sync login that is only a Viewer is refused with the exact fix', async () => {
  await assert.rejects(() => run({ SYNC_EMAIL: 'notadmin@lsa.test', SYNC_PASSWORD: 'Nope-pass-1!' }), (e) => e.code === 'not_admin' && /grant_role/.test(e.message));
});
await t('a bad or foreign key file is reported, not crashed on', async () => {
  await assert.rejects(() => run({ GOOGLE_SERVICE_ACCOUNT: 'not json' }), (e) => e.code === 'bad_service_account');
  await assert.rejects(() => run({ GOOGLE_SERVICE_ACCOUNT: JSON.stringify({ ...SA, client_email: 'other@x.iam' }) }), (e) => e.code === 'google_auth');
});
await t('no service-role / secret key anywhere in the sync code or the site', async () => {
  const files = ['../sync/sheet-sync.mjs', '../src/worker.js', '../scripts/sync-sheet.mjs'].map((f) => readFileSync(join(here, f), 'utf8')).join('\n');
  assert.ok(!/service_role|SERVICE_ROLE|sb_secret/.test(files.replace(/no service-role key/gi, '')));
});

console.log('Cloudflare Worker endpoint (/api/sync)');
const envW = { ...ENV, ASSETS: { fetch: async () => new Response('window.LSA_CONFIG = ' + JSON.stringify({ supabaseUrl: API, supabaseAnonKey: 'test-anon-key' }) + ';') } };
const tok = async (email, password) => (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) }).then((r) => r.json())).access_token;
const call = (method, jwt, e) => worker.fetch(new Request('https://site.example/api/sync', { method, headers: jwt ? { authorization: 'Bearer ' + jwt } : {} }), e || envW);
await t('other paths go straight to the static site', async () => {
  const r = await worker.fetch(new Request('https://site.example/index.html'), { ASSETS: { fetch: async () => new Response('static') } }); assert.equal(await r.text(), 'static');
});
await t('no token, or a Viewer, cannot start a sync (403)', async () => {
  assert.equal((await call('POST', null)).status, 403); assert.equal((await call('POST', await tok('viewer@lsa.test', 'Vi3wer-pass!'))).status, 403); assert.equal((await call('GET', await tok('viewer@lsa.test', 'Vi3wer-pass!'))).status, 403);
});
await t('an administrator sees the set-up status, including which e-mail to share the Sheet with', async () => {
  const r = await call('GET', await tok('admin@lsa.test', 'Adm1n-pass!')); const j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.configured, true); assert.equal(j.serviceAccountEmail, SA.client_email); assert.ok(!JSON.stringify(j).includes('PRIVATE KEY'));
});
await t('an administrator can run "Sync now"', async () => {
  const r = await call('POST', await tok('admin@lsa.test', 'Adm1n-pass!')); const j = await r.json(); assert.equal(r.status, 200); assert.equal(j.state, 'published'); assert.ok(j.records > 0);
});
await t('not configured: 409 with the list of missing settings', async () => {
  const r = await call('POST', await tok('admin@lsa.test', 'Adm1n-pass!'), { ASSETS: envW.ASSETS }); const j = await r.json(); assert.equal(r.status, 409); assert.equal(j.missing.length, 4);
});
await t('the schedule runs the same sync without forcing', async () => {
  let done; const p = new Promise((ok) => (done = ok)); const before = (await state()).version;
  await worker.scheduled({}, envW, { waitUntil: (x) => x.then(done) }); await p; assert.equal((await state()).version, before);
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
