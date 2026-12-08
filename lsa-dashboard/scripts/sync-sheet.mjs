// Runs one Google Sheet -> dashboard sync from Node (used by .github/workflows/sheet-sync.yml, or by hand).
//   SUPABASE_URL, SUPABASE_ANON_KEY            the same public values the site is built with
//   GOOGLE_SERVICE_ACCOUNT, GOOGLE_SHEET_ID    Google side
//   SYNC_EMAIL, SYNC_PASSWORD                  the dedicated administrator login
//   FORCE=1                                    publish even if the Sheet has not changed
// Exit code 0 = published or nothing to do; 1 = the sync failed (GitHub then shows a red run and e-mails you).
import { createRequire } from 'node:module';
import { runSync, SyncError } from '../sync/sheet-sync.mjs';
const require = createRequire(import.meta.url);
const XLSX = require('../public/vendor/xlsx.full.min.js');
const LSA = require('../public/js/processing.js');
const env = process.env;
try {
  const res = await runSync(env, { force: env.FORCE === '1' || env.FORCE === 'true', deps: { XLSX, LSA }, supabase: { url: (env.SUPABASE_URL || '').trim().replace(/\/+$/, ''), anonKey: (env.SUPABASE_ANON_KEY || '').trim() } });
  if (res.state === 'published') console.log(`Published ${res.records} habitations from "${res.sheet}" (data through ${res.latest}).`);
  else if (res.state === 'unchanged') console.log(`No change: "${res.sheet}" was last edited ${res.modifiedTime}; the last sync (${res.lastStatus}) was ${res.lastSyncAt}.`);
  else if (res.state === 'not_configured') { console.error('Not configured. Missing: ' + res.missing.join(', ')); process.exit(1); }
  else { console.error(res.message); process.exit(1); }
} catch (e) {
  console.error((e instanceof SyncError ? '' : 'Unexpected error: ') + (e && e.message || e));
  process.exit(1);
}
