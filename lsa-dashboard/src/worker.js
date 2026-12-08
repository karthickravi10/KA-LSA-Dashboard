// Cloudflare Worker in front of the static site. It only handles /api/sync and the schedule;
// every other request is served straight from the static assets (see wrangler.toml: run_worker_first).
//
//   cron trigger          -> runSync()  every 15 minutes (unchanged Sheet = one cheap Drive call, nothing published)
//   POST /api/sync        -> administrators only ("Sync now" button), forces a fresh read
//   GET  /api/sync        -> administrators only, tells the page whether syncing is set up
import XLSX from '../public/vendor/xlsx.full.min.js';
import LSA from '../public/js/processing.js';
import { runSync, syncStatus, SyncError } from '../sync/sheet-sync.mjs';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function siteConfig(env, origin) {
  const r = await env.ASSETS.fetch(new Request(origin + '/js/config.js'));
  const t = await r.text();
  const m = /LSA_CONFIG\s*=\s*(\{[\s\S]*?\})\s*;/.exec(t);
  if (!m) throw new SyncError('config', 'The site configuration (js/config.js) could not be read.');
  const c = JSON.parse(m[1]);
  return { url: c.supabaseUrl, anonKey: c.supabaseAnonKey };
}

// the caller must be a signed-in administrator
async function requireAdmin(request, sb) {
  const h = request.headers.get('authorization') || '';
  const jwt = /^Bearer (.+)$/i.exec(h);
  if (!jwt) return null;
  const hdr = { apikey: sb.anonKey, authorization: 'Bearer ' + jwt[1] };
  const u = await fetch(sb.url + '/auth/v1/user', { headers: hdr });
  if (!u.ok) return null;
  const user = await u.json();
  const p = await fetch(sb.url + '/rest/v1/profiles?select=role&id=eq.' + encodeURIComponent(user.id), { headers: hdr });
  const rows = p.ok ? await p.json() : [];
  return rows[0] && rows[0].role === 'admin' ? user : null;
}

const errBody = (e) => (e instanceof SyncError ? { state: 'error', code: e.code, message: e.message } : { state: 'error', code: 'unexpected', message: String(e && e.message || e) });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/sync') return env.ASSETS.fetch(request);
    try {
      const sb = await siteConfig(env, url.origin);
      if (!(await requireAdmin(request, sb))) return json({ state: 'error', code: 'forbidden', message: 'Only administrators can use the Google Sheet sync.' }, 403);
      if (request.method === 'GET') return json({ state: 'ok', ...(await syncStatus(env, {})) });
      if (request.method !== 'POST') return json({ state: 'error', message: 'Method not allowed' }, 405);
      const res = await runSync(env, { force: true, deps: { XLSX, LSA }, supabase: sb });
      return json(res, res.state === 'not_configured' ? 409 : 200);
    } catch (e) { return json(errBody(e), e instanceof SyncError && ['sheet_access', 'google_auth', 'sync_login', 'not_admin', 'bad_service_account'].includes(e.code) ? 422 : 500); }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      try {
        const sb = await siteConfig(env, 'https://assets.invalid');
        const res = await runSync(env, { force: false, deps: { XLSX, LSA }, supabase: sb });
        console.log('sheet sync:', JSON.stringify({ state: res.state, records: res.records, message: res.message }));
      } catch (e) { console.error('sheet sync failed:', e && e.message || e); }
    })());
  },
};
