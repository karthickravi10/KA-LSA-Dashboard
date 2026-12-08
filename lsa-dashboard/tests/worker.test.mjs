// The /api/sync Worker (the dashboard's "Sync Google Sheet" button): admin-only, starts the GitHub workflow, reports runs.
//   node tests/worker.test.mjs      (needs the test Postgres, like tests/sync.test.mjs)
import http from 'node:http';
import assert from 'node:assert/strict';
import './e2e/fake-supabase.mjs';
import worker from '../src/worker.js';
const API = 'http://localhost:54321', GH = 'http://localhost:54500';

const gh = { runs: [], dispatches: [], status: 200, dispatchStatus: 204, lastAuth: null };
http.createServer(async (req, res) => {
  const u = new URL(req.url, GH); gh.lastAuth = req.headers.authorization;
  const send = (c, b) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(b === undefined ? '' : JSON.stringify(b)); };
  if (gh.status !== 200) return send(gh.status, { message: 'nope' });
  if (/\/actions\/workflows\/sheet-sync\.yml\/runs$/.test(u.pathname)) return send(200, { workflow_runs: gh.runs });
  if (/\/actions\/workflows\/sheet-sync\.yml\/dispatches$/.test(u.pathname) && req.method === 'POST') {
    let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { gh.dispatches.push({ path: u.pathname, body: JSON.parse(b) }); send(gh.dispatchStatus); }); return;
  }
  send(404, {});
}).listen(54500);

const post = (p, b) => fetch(API + p, { method: 'POST', body: JSON.stringify(b || {}) }).then((r) => r.json());
await post('/__test/reset');
await post('/__test/user', { email: 'admin@lsa.test', password: 'Adm1n-pass!', role: 'admin' });
await post('/__test/user', { email: 'viewer@lsa.test', password: 'Vi3wer-pass!', role: 'viewer' });
const tok = async (e, p) => (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: e, password: p }) }).then((r) => r.json())).access_token;
const ASSETS = { fetch: async (rq) => (new URL(rq.url).pathname === '/js/config.js' ? new Response('window.LSA_CONFIG = ' + JSON.stringify({ supabaseUrl: API, supabaseAnonKey: 'test-anon-key' }) + ';') : new Response('static')) };
const ENV = { ASSETS, GITHUB_TOKEN: 'ghp_testtoken', GITHUB_REPO: 'karthickravi10/KA-LSA-Dashboard', GITHUB_API_BASE: GH };
const call = (method, jwt, env) => worker.fetch(new Request('https://site.example/api/sync', { method, headers: jwt ? { authorization: 'Bearer ' + jwt } : {} }), env || ENV);

let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n').slice(0, 4).join('\n       ')); } };
const A = await tok('admin@lsa.test', 'Adm1n-pass!'), V = await tok('viewer@lsa.test', 'Vi3wer-pass!');

console.log('Sync Google Sheet button: /api/sync Worker');
await t('other paths go straight to the static site', async () => { const r = await worker.fetch(new Request('https://site.example/index.html'), ENV); assert.equal(await r.text(), 'static'); });
await t('no token, or a Viewer, cannot see or start anything (403)', async () => {
  for (const m of ['GET', 'POST']) { assert.equal((await call(m, null)).status, 403); assert.equal((await call(m, V)).status, 403); }
  assert.equal(gh.dispatches.length, 0);
});
await t('not set up: says exactly which settings are missing, starts nothing', async () => {
  const g = await (await call('GET', A, { ASSETS })).json(); assert.equal(g.configured, false); assert.deepEqual(g.missing, ['GITHUB_TOKEN', 'GITHUB_REPO']);
  const p = await call('POST', A, { ASSETS }); assert.equal(p.status, 409); assert.equal(gh.dispatches.length, 0);
});
await t('configured: GET reports the latest runs and never reveals the token', async () => {
  gh.runs = [{ id: 11, status: 'completed', conclusion: 'success', created_at: '2026-12-08T07:00:00Z', html_url: 'https://github.com/x/y/actions/runs/11' }];
  const r = await call('GET', A); const j = await r.json(); assert.equal(j.configured, true); assert.equal(j.runs[0].id, 11); assert.equal(j.runs[0].conclusion, 'success');
  assert.ok(!JSON.stringify(j).includes('ghp_testtoken'));
});
await t('an administrator starts the workflow: correct branch, forced publish, token sent only to GitHub', async () => {
  const r = await call('POST', A); const j = await r.json(); assert.equal(r.status, 200); assert.equal(j.state, 'started'); assert.deepEqual(j.known, [11]);
  assert.equal(gh.dispatches.length, 1); assert.deepEqual(gh.dispatches[0].body, { ref: 'main', inputs: { force: 'true' } });
  assert.match(gh.dispatches[0].path, /\/repos\/karthickravi10\/KA-LSA-Dashboard\/actions\/workflows\/sheet-sync\.yml\/dispatches$/); assert.equal(gh.lastAuth, 'Bearer ghp_testtoken');
});
await t('a sync already running is not started twice', async () => {
  gh.runs = [{ id: 12, status: 'in_progress', conclusion: null, created_at: '2026-12-08T07:10:00Z', html_url: 'u' }, ...gh.runs];
  const r = await call('POST', A); const j = await r.json(); assert.equal(j.state, 'running'); assert.equal(gh.dispatches.length, 1);
});
await t('repository written as a full GitHub URL is accepted', async () => {
  gh.runs = []; const before = gh.dispatches.length;
  const r = await call('POST', A, { ...ENV, GITHUB_REPO: 'https://github.com/karthickravi10/KA-LSA-Dashboard.git' }); assert.equal((await r.json()).state, 'started'); assert.equal(gh.dispatches.length, before + 1);
});
await t('GitHub refusing the token gives a plain-language fix, not a crash', async () => {
  gh.status = 401; const r = await call('POST', A); const j = await r.json(); assert.equal(r.status, 422); assert.match(j.message, /Actions: Read and write/);
  gh.status = 404; const r2 = await call('POST', A); assert.match((await r2.json()).message, /GITHUB_REPO/); gh.status = 200;
});
await t('dispatch refused by GitHub (workflow missing) is reported', async () => {
  gh.runs = []; gh.dispatchStatus = 404; const r = await call('POST', A); assert.equal(r.status, 422); assert.match((await r.json()).message, /sheet-sync\.yml/); gh.dispatchStatus = 204;
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
