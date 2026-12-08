// Cloudflare Worker in front of the static site. It only answers /api/sync; every other request is served from the static assets
// (see wrangler.toml: run_worker_first = ["/api/*"]).
//
// The "Sync Google Sheet" button does NOT process the workbook here (that needs more CPU than the free plan allows).
// It starts the GitHub Actions workflow .github/workflows/sheet-sync.yml, which does the work, and reports its progress.
//   POST /api/sync   administrators only: start the workflow now (nothing happens on a schedule)
//   GET  /api/sync   administrators only: is it set up, and how are the latest runs doing
//
// Worker settings (Cloudflare > the project > Settings > Variables and secrets):
//   GITHUB_TOKEN  (secret)  fine-grained token for THIS repository only, permission "Actions: Read and write"
//   GITHUB_REPO   (text)    owner/name, for example karthickravi10/KA-LSA-Dashboard
//   GITHUB_REF    (text, optional) branch, default main
//   GITHUB_WORKFLOW (text, optional) workflow file name, default sheet-sync.yml
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function siteConfig(env, origin) {
  const r = await env.ASSETS.fetch(new Request(origin + '/js/config.js'));
  const t = await r.text();
  const m = /LSA_CONFIG\s*=\s*(\{[\s\S]*?\})\s*;/.exec(t);
  if (!m) throw new Error('The site configuration (js/config.js) could not be read.');
  const c = JSON.parse(m[1]);
  return { url: c.supabaseUrl, anonKey: c.supabaseAnonKey };
}

// the caller must be a signed-in administrator
async function requireAdmin(request, sb) {
  const jwt = /^Bearer (.+)$/i.exec(request.headers.get('authorization') || '');
  if (!jwt) return null;
  const hdr = { apikey: sb.anonKey, authorization: 'Bearer ' + jwt[1] };
  const u = await fetch(sb.url + '/auth/v1/user', { headers: hdr });
  if (!u.ok) return null;
  const user = await u.json();
  const p = await fetch(sb.url + '/rest/v1/profiles?select=role&id=eq.' + encodeURIComponent(user.id), { headers: hdr });
  const rows = p.ok ? await p.json() : [];
  return rows[0] && rows[0].role === 'admin' ? user : null;
}

const settings = (env) => ({
  token: (env.GITHUB_TOKEN || '').trim(), repo: (env.GITHUB_REPO || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, ''),
  ref: (env.GITHUB_REF || 'main').trim(), workflow: (env.GITHUB_WORKFLOW || 'sheet-sync.yml').trim(), base: (env.GITHUB_API_BASE || 'https://api.github.com').replace(/\/+$/, ''),
});
const missing = (s) => [!s.token && 'GITHUB_TOKEN', !/^[\w.-]+\/[\w.-]+$/.test(s.repo) && 'GITHUB_REPO'].filter(Boolean);
const gh = (s, path, init) => fetch(s.base + path, { ...init, headers: { authorization: 'Bearer ' + s.token, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'lsa-dashboard', ...(init && init.headers) } });

async function latestRuns(s) {
  const r = await gh(s, `/repos/${s.repo}/actions/workflows/${encodeURIComponent(s.workflow)}/runs?event=workflow_dispatch&per_page=5`);
  if (!r.ok) return { error: r.status };
  const j = await r.json();
  return { runs: (j.workflow_runs || []).map((x) => ({ id: x.id, status: x.status, conclusion: x.conclusion, createdAt: x.created_at, url: x.html_url })) };
}
const githubProblem = (status) => status === 401 || status === 403
  ? 'GitHub refused the token (' + status + '). Create the token for this repository only, with the permission "Actions: Read and write", and check it has not expired.'
  : status === 404 ? 'GitHub could not find the repository or the workflow (404). Check GITHUB_REPO (owner/name) and that .github/workflows/sheet-sync.yml exists on the branch, and that the token can see this repository.'
  : 'GitHub returned ' + status + '.';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/sync') return env.ASSETS.fetch(request);
    try {
      const sb = await siteConfig(env, url.origin);
      if (!(await requireAdmin(request, sb))) return json({ state: 'error', code: 'forbidden', message: 'Only administrators can use the Google Sheet sync.' }, 403);
      const s = settings(env), miss = missing(s);
      if (request.method === 'GET') {
        if (miss.length) return json({ state: 'ok', configured: false, missing: miss });
        const l = await latestRuns(s);
        return json({ state: 'ok', configured: true, runs: l.runs || [], ...(l.error ? { message: githubProblem(l.error) } : {}) });
      }
      if (request.method !== 'POST') return json({ state: 'error', message: 'Method not allowed' }, 405);
      if (miss.length) return json({ state: 'not_configured', missing: miss, message: 'Not set up: ' + miss.join(', ') }, 409);

      const before = await latestRuns(s);
      if (before.error) return json({ state: 'error', code: 'github', message: githubProblem(before.error) }, 422);
      const active = before.runs.find((x) => x.status !== 'completed');
      if (active) return json({ state: 'running', run: active, message: 'A sync is already running. Wait for it to finish.' });
      const d = await gh(s, `/repos/${s.repo}/actions/workflows/${encodeURIComponent(s.workflow)}/dispatches`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ref: s.ref, inputs: { force: 'true' } }) });
      if (d.status !== 204 && !d.ok) return json({ state: 'error', code: 'github', message: githubProblem(d.status) }, 422);
      return json({ state: 'started', known: before.runs.map((x) => x.id) });
    } catch (e) { return json({ state: 'error', code: 'unexpected', message: String(e && e.message || e) }, 500); }
  },
};
