// A stand-in for Supabase (Auth + PostgREST + Storage) used ONLY by the end-to-end tests.
// It speaks the same HTTP the real supabase-js client sends, but runs every query against a real
// local Postgres that has supabase/schema.sql applied, as the 'authenticated' role with the caller's
// JWT claims. So Row Level Security and publish_upload() are the real thing; only the HTTP layer is faked.
// (Realtime websockets are not implemented: the app's polling / visibility refresh covers that path.)
import http from 'node:http';
import pg from 'pg';

pg.types.setTypeParser(1082, (v) => v);                    // date -> 'YYYY-MM-DD' like PostgREST
pg.types.setTypeParser(1184, (v) => new Date(v).toISOString()); // timestamptz -> ISO
const PORT = +process.env.FAKE_PORT || 54321;
const pool = new pg.Pool({ host: process.env.PGHOST || '/tmp/pg', port: +(process.env.PGPORT || 54329), user: process.env.PGUSER || 'postgres', database: process.env.PGDATABASE || 't', max: 4 });
const TABLES = new Set(['profiles', 'uploads', 'datasets', 'app_state']);
const passwords = new Map(); // email -> password
const state = { failNextPublish: false, log: [] };

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (u) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.fakesig`;
const claimsOf = (req) => { const m = /^Bearer (.+)$/.exec(req.headers.authorization || ''); if (!m) return null; try { return JSON.parse(Buffer.from(m[1].split('.')[1], 'base64url').toString()); } catch { return null; } };
const send = (res, code, body, extra) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*', ...(extra || {}) }); res.end(body === undefined ? '' : JSON.stringify(body)); };
const readBody = (req) => new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });

// run SQL as the caller (authenticated + JWT claims) inside one transaction
async function asUser(claims, fn) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query(claims ? 'set local role authenticated' : 'set local role anon');
    if (claims) { await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)", [claims.sub, JSON.stringify(claims)]); }
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) { try { await c.query('rollback'); } catch {} throw e; } finally { c.release(); }
}
const pgErr = (e) => ({ code: e.code === '42501' ? 403 : e.code === '23505' ? 409 : 400, body: { code: e.code, message: e.message, details: e.detail || null, hint: null } });

function parseFilters(url, cols) {
  const where = [], vals = [];
  for (const [k, v] of url.searchParams) {
    if (['select', 'order', 'limit', 'offset', 'columns'].includes(k)) continue;
    const m = /^(eq|neq)\.(.*)$/.exec(v); if (!m) continue;
    if (!/^[a-z_]+$/.test(k)) throw Object.assign(new Error('bad column'), { code: 'PGRST100' });
    vals.push(m[2]); where.push(`"${k}"::text ${m[1] === 'eq' ? '=' : '<>'} $${vals.length}`);
  }
  return { where: where.length ? 'where ' + where.join(' and ') : '', vals };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') return send(res, 204);
  try {
    const p = url.pathname;
    // ---- test control ----
    if (p === '/__test/user' && req.method === 'POST') {
      const { email, password, role } = JSON.parse((await readBody(req)).toString());
      await pool.query('insert into auth.users(email) values ($1) on conflict do nothing', [email]);
      const { rows } = await pool.query('select id from auth.users where email=$1', [email]);
      await pool.query('insert into public.profiles(id,email) values ($1,$2) on conflict do nothing', [rows[0].id, email]);
      passwords.set(email, password);
      if (role) await pool.query('select public.grant_role($1,$2)', [email, role]);
      return send(res, 200, { id: rows[0].id });
    }
    if (p === '/__test/reset') { await pool.query('truncate public.app_state, public.datasets, public.uploads, public.profiles cascade; delete from auth.users; delete from storage.objects; insert into public.app_state(id) values(true)'); passwords.clear(); return send(res, 200, {}); }
    if (p === '/__test/fail-next-publish') { state.failNextPublish = true; return send(res, 200, {}); }
    if (p === '/__test/query' && req.method === 'POST') { const { sql } = JSON.parse((await readBody(req)).toString()); const r = await pool.query(sql); return send(res, 200, r.rows); }

    // ---- auth ----
    if (p === '/auth/v1/token') {
      const body = JSON.parse((await readBody(req)).toString() || '{}');
      let email;
      if (url.searchParams.get('grant_type') === 'password') {
        email = (body.email || '').toLowerCase();
        if (!passwords.has(email) || passwords.get(email) !== body.password) return send(res, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials', error: 'invalid_grant', error_description: 'Invalid login credentials' });
      } else { email = Buffer.from(body.refresh_token || '', 'base64url').toString(); }
      const { rows } = await pool.query('select id,email from auth.users where lower(email)=lower($1)', [email]);
      if (!rows.length) return send(res, 400, { code: 400, msg: 'Invalid Refresh Token' });
      const u = rows[0];
      return send(res, 200, { access_token: jwt(u), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: Buffer.from(u.email).toString('base64url'),
        user: { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } });
    }
    if (p === '/auth/v1/user') { const c = claimsOf(req); if (!c) return send(res, 401, { msg: 'no token' }); return send(res, 200, { id: c.sub, aud: 'authenticated', role: 'authenticated', email: c.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() }); }
    if (p === '/auth/v1/logout') return send(res, 204);
    if (p === '/auth/v1/recover') { state.log.push('recover'); return send(res, 200, {}); }

    // ---- storage ----
    let m;
    if ((m = /^\/storage\/v1\/object\/workbooks\/(.+)$/.exec(p)) && req.method === 'POST') {
      const claims = claimsOf(req); await readBody(req);
      try { await asUser(claims, (c) => c.query("insert into storage.objects(bucket_id,name) values ('workbooks',$1)", [decodeURIComponent(m[1])])); return send(res, 200, { Id: 'x', Key: 'workbooks/' + m[1] }); }
      catch (e) { return send(res, 403, { statusCode: '403', error: 'Unauthorized', message: e.message }); }
    }

    // ---- rpc ----
    if ((m = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(p)) && req.method === 'POST') {
      const claims = claimsOf(req); const args = JSON.parse((await readBody(req)).toString() || '{}');
      if (!['publish_upload', 'mark_upload_failed'].includes(m[1])) return send(res, 404, { message: 'no such function' });
      if (m[1] === 'publish_upload' && state.failNextPublish) { state.failNextPublish = false; return send(res, 503, { message: 'simulated outage during publish' }); }
      const names = Object.keys(args); const vals = Object.values(args);
      try { await asUser(claims, (c) => c.query(`select public.${m[1]}(${names.map((n, i) => `${n} := $${i + 1}`).join(', ')})`, vals)); return send(res, 200, null); }
      catch (e) { const r = pgErr(e); return send(res, r.code, r.body); }
    }

    // ---- tables ----
    if ((m = /^\/rest\/v1\/([a-z_]+)$/.exec(p)) && TABLES.has(m[1])) {
      const claims = claimsOf(req); const t = m[1];
      if (req.method === 'GET') {
        const sel = (url.searchParams.get('select') || '*'); const cols = sel === '*' ? '*' : sel.split(',').map((c) => { if (!/^[a-z_]+$/.test(c)) throw new Error('bad select'); return `"${c}"`; }).join(',');
        const { where, vals } = parseFilters(url);
        const ord = url.searchParams.get('order'); let order = '';
        if (ord) { const [oc, dir] = ord.split('.'); if (/^[a-z_]+$/.test(oc)) order = `order by "${oc}" ${dir === 'desc' ? 'desc' : 'asc'}`; }
        const lim = url.searchParams.get('limit') ? `limit ${parseInt(url.searchParams.get('limit'), 10)}` : '';
        try { const r = await asUser(claims, (c) => c.query(`select ${cols} from public.${t} ${where} ${order} ${lim}`, vals)); return send(res, 200, r.rows); }
        catch (e) { const r = pgErr(e); return send(res, r.code, r.body); }
      }
      if (req.method === 'POST') {
        const rows = [].concat(JSON.parse((await readBody(req)).toString()));
        try {
          await asUser(claims, async (c) => { for (const row of rows) { const ks = Object.keys(row); await c.query(`insert into public.${t}(${ks.map((k) => `"${k}"`).join(',')}) values (${ks.map((k, i) => `$${i + 1}`).join(',')})`, ks.map((k) => (row[k] !== null && typeof row[k] === 'object' ? JSON.stringify(row[k]) : row[k]))); } });
          return send(res, 201);
        } catch (e) { const r = pgErr(e); return send(res, r.code, r.body); }
      }
    }
    send(res, 404, { message: 'not found: ' + req.method + ' ' + p });
  } catch (e) { send(res, 500, { message: String(e && e.message || e) }); }
});
server.listen(PORT, () => console.log('fake supabase on :' + PORT));
export { server, pool };
