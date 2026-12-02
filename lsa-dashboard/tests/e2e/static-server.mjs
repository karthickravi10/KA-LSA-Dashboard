// Serves dist/ the way Cloudflare Pages would, including the global headers from public/_headers.
// Test-only tweak: the CSP connect-src host for Supabase is swapped for the local fake.
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };
export function serve(dist, port, supabaseOrigin) {
  const hdr = readFileSync(join(dist, '_headers'), 'utf8').split('\n');
  const globalHeaders = {}; let inGlobal = false;
  for (const line of hdr) { if (/^\S/.test(line)) inGlobal = line.trim() === '/*'; else if (inGlobal && line.includes(':')) { const i = line.indexOf(':'); globalHeaders[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim(); } }
  if (globalHeaders['content-security-policy']) globalHeaders['content-security-policy'] = globalHeaders['content-security-policy'].replace('https://*.supabase.co wss://*.supabase.co', supabaseOrigin + ' ' + supabaseOrigin.replace('http', 'ws'));
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
    const f = join(dist, p);
    if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404, globalHeaders); return res.end('not found'); }
    res.writeHead(200, { ...globalHeaders, 'content-type': MIME[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f));
  });
  return new Promise((ok) => s.listen(port, () => ok(s)));
}
