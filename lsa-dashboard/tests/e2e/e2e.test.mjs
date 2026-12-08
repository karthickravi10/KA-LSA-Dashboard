// End-to-end test in real headless Chrome:  static site (dist/ with the real _headers CSP)
//   -> real supabase-js -> fake Supabase HTTP layer -> real Postgres with the real schema.sql + RLS.
// Prereqs: Postgres running with tests/sql/supabase_stub.sql + supabase/schema.sql applied, fixtures built.
//   TZ=Asia/Kolkata node tests/e2e/e2e.test.mjs
import puppeteer from 'puppeteer-core';
import { execSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import './fake-supabase.mjs';
import { serve } from './static-server.mjs';
const require = createRequire(import.meta.url);
const XLSX = require('../../public/vendor/xlsx.full.min.js');
const LSAP = require('../../public/js/processing.js');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FX = (n) => join(root, 'tests', 'fixtures', n);
const API = 'http://localhost:54321', SITE = 'http://localhost:8788';

execSync('node scripts/build.mjs', { cwd: root, env: { ...process.env, SUPABASE_URL: API, SUPABASE_ANON_KEY: 'test-anon-key' }, stdio: 'pipe' });
await serve(join(root, 'dist'), 8788, API);
const post = (p, b) => fetch(API + p, { method: 'POST', body: JSON.stringify(b || {}) }).then((r) => r.json());
const sql = (q) => post('/__test/query', { sql: q });
await post('/__test/reset');
await post('/__test/user', { email: 'admin@lsa.test', password: 'Adm1n-pass!', role: 'admin' });
await post('/__test/user', { email: 'viewer@lsa.test', password: 'Vi3wer-pass!', role: 'viewer' });
await post('/__test/user', { email: 'pending@lsa.test', password: 'Pend1ng-pass!' });

let pass = 0, fail = 0;
const ck = async (name, fn) => { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n').slice(0, 5).join('\n       ') + '\n       @' + ((e.stack || '').match(/e2e\.test\.mjs:\d+/g) || []).join(' ')); } };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || 'values differ') + `: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, re, m) => { if (!re.test(s)) throw new Error((m || 'text mismatch') + `: ${JSON.stringify(s.slice(0, 300))} does not match ${re}`); };
const not = (s, re, m) => { if (re.test(s)) throw new Error((m || 'unexpected text') + `: ${JSON.stringify(s.slice(0, 300))} matches ${re}`); };

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--lang=en-IN'] });
const dl = mkdtempSync(join(tmpdir(), 'lsa-dl-'));
const bcdp = await browser.target().createCDPSession();
await bcdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });

const problems = [];
async function newPage(ctx, label) {
  const page = await ctx.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  page.on('pageerror', (e) => problems.push(`[${label}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|WebSocket|websocket|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_CONNECTION|Failed to load resource/.test(m.text())) problems.push(`[${label}] console.error: ${m.text()}`); });
  await page.evaluateOnNewDocument(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' <- ' + e.blockedURI)); });
  return page;
}
const T = (page, sel) => page.$eval(sel, (e) => e.innerText).catch(() => '');
const waitFor = (page, fn, arg, ms) => page.waitForFunction(fn, { timeout: ms || 15000 }, arg);
const waitMain = (page, re) => waitFor(page, (s) => new RegExp(s, 'i').test(document.querySelector('#main').innerText), re.source).catch(async (e) => { throw new Error(e.message + ' waiting for ' + re + '; page shows: ' + JSON.stringify((await T(page, '#main')).slice(0, 400))); });
const waitModal = (page, re) => waitFor(page, (s) => new RegExp(s, 'i').test(document.querySelector('#modal').innerText), re.source);
const visible = (page, sel) => page.$eval(sel, (e) => !e.hidden && e.offsetParent !== null).catch(() => false);
async function login(page, email, pw) {
  await page.goto(SITE, { waitUntil: 'domcontentloaded' });
  await waitFor(page, () => document.querySelector('#loginform'));
  await page.type('#lemail', email); await page.type('#lpass', pw);
  await page.click('#loginform button[type=submit]');
}
async function upload(page, fixture) {
  await (await page.$('#file')).uploadFile(FX(fixture));
}
const closeModal = async (page) => { await page.click('#modal [data-act=closemodal].btn').catch(() => {}); await waitFor(page, () => !document.querySelector('#modal').innerHTML.trim()); };

const admin = await newPage(browser.defaultBrowserContext(), 'admin');
const vctx = await browser.createBrowserContext();   // a second, separate browser profile: "another device"
const viewer = await newPage(vctx, 'viewer');

console.log('sign-in');
await ck('signed-out visitors see only the sign-in form (no tabs, no data)', async () => {
  await admin.goto(SITE, { waitUntil: 'domcontentloaded' });
  await waitFor(admin, () => document.querySelector('#loginform'));
  eq(await visible(admin, '#tabs'), false, 'tabs visible'); eq(await visible(admin, '#up'), false, 'upload visible');
  has(await T(admin, '#fresh'), /Sign in to view/);
});
await ck('wrong password gives a clear message', async () => {
  await admin.type('#lemail', 'admin@lsa.test'); await admin.type('#lpass', 'nope'); await admin.click('#loginform button[type=submit]');
  await waitMain(admin, /incorrect/);
});
await ck('"Forgot password" requests a reset email', async () => {
  await admin.click('[data-act=forgot]'); await waitMain(admin, /reset link is on its way/);
});
await ck('pending account sees "Waiting for access" and no data', async () => {
  const c = await browser.createBrowserContext(); const p = await newPage(c, 'pending');
  await login(p, 'pending@lsa.test', 'Pend1ng-pass!'); await waitMain(p, /Waiting for access/);
  eq(await visible(p, '#up'), false); eq(await visible(p, '#tabs'), false); await c.close();
});

console.log('administrator: first upload');
await ck('admin signs in and sees the empty state with upload controls', async () => {
  await admin.$eval('#lemail', (e) => (e.value = '')); await admin.$eval('#lpass', (e) => (e.value = ''));
  await admin.type('#lemail', 'admin@lsa.test'); await admin.type('#lpass', 'Adm1n-pass!'); await admin.click('#loginform button[type=submit]');
  await waitMain(admin, /Upload the daily Excel to begin/);
  has(await T(admin, '#who'), /admin@lsa\.test\s+Administrator/); eq(await visible(admin, '#up'), true); eq(await visible(admin, '#hist'), true); eq(await visible(admin, '#out'), true);
});
await ck('a file that is not Excel is rejected with a clear message; nothing saved', async () => {
  await upload(admin, 'not_excel.xlsx'); await waitModal(admin, /could not be opened as an Excel workbook/); has(await T(admin, '#modal'), /not an Excel workbook/);
  eq((await sql('select count(*)::int n from public.uploads'))[0].n, 0); await closeModal(admin);
});
await ck('workbook with missing sheets lists each missing sheet; nothing saved', async () => {
  await upload(admin, 'missing_sheets.xlsx'); await waitModal(admin, /cannot be published until these are fixed/);
  const m = await T(admin, '#modal'); has(m, /Political Parties/); has(m, /CPS & Admin Issues/); has(m, /Nothing was saved/);
  eq((await sql('select count(*)::int n from public.uploads'))[0].n, 0); await closeModal(admin);
});
await ck('workbook with a renamed column names the column', async () => {
  await upload(admin, 'renamed_columns.xlsx'); await waitModal(admin, /Habitation/); has(await T(admin, '#modal'), /Master.*Required column/s); await closeModal(admin);
});
await ck('good workbook uploads, shows progress, and publishes', async () => {
  await upload(admin, 'good.xlsx'); await waitModal(admin, /Upload complete/);
  const m = await T(admin, '#modal'); has(m, /5 habitations from 6 Master rows/); has(m, /Data through 12-01-2026/);
  await closeModal(admin);
  const rows = await sql("select status, original_filename, records_processed, latest_data_date::text d, uploaded_by_email from public.uploads");
  eq(rows.length, 1); eq(rows[0].status, 'published'); eq(rows[0].original_filename, 'good.xlsx'); eq(rows[0].records_processed, 5); eq(rows[0].d, '2026-12-01'); eq(rows[0].uploaded_by_email, 'admin@lsa.test');
  eq((await sql('select count(*)::int n from public.datasets'))[0].n, 1);
  eq((await sql('select version::int v from public.app_state'))[0].v, 1);
  eq((await sql("select count(*)::int n from storage.objects where bucket_id='workbooks'"))[0].n, 1);
});

console.log('dashboard content (all six tabs)');
await ck('header shows file name, upload date and latest data date', async () => { const f = await T(admin, '#fresh'); has(f, /Data through 12-01-2026/); has(f, /uploaded \d\d-\d\d-2026, \d+:\d\d [ap]m/); has(f, /good\.xlsx/); });
await ck('Overview: AC-wise completion, KPIs, per-day chart, forms received', async () => {
  const m = await T(admin, '#main'); has(m, /3\s*of 7/); has(m, /43% of target · 1 in progress/); has(m, /Alpha \(SC\)/); has(m, /Habitations submitted per day/);
  has(m, /Caste\s*4 \/ 7/); has(m, /Parties\s*3 \/ 7/); has(m, /Hotspots\s*3 \/ 7/); has(m, /CPS & Admin\s*3 \/ 7/);
  eq(await admin.$$eval('#main svg rect', (r) => r.length) > 0, true, 'chart drawn');
  await admin.click('.row.click[data-ac="1"]'); has(await T(admin, '#main'), /Mallapura/);   // pending list expands
});
await ck('Habitations: 5 rows, Kannada renders, filters work, detail drawer opens', async () => {
  await admin.click('button.tab[data-tab=master]'); await waitFor(admin, () => document.querySelectorAll('tbody tr.click').length === 5);
  has(await T(admin, '#main'), /ಹೊಸಹಳ್ಳಿ/);
  await admin.select('#gac', '2'); eq(await admin.$$eval('tbody tr.click', (r) => r.length), 2);
  await admin.select('#gac', ''); await admin.type('#q', 'ಹೊಸಹಳ್ಳಿ'); eq(await admin.$$eval('tbody tr.click', (r) => r.length), 1);
  await admin.click('tbody tr.click'); await waitFor(admin, () => document.querySelector('.drawer'));
  has(await T(admin, '.drawer'), /ಹೊಸಹಳ್ಳಿ/); await admin.click('.drawer [data-close]'); await admin.$eval('#q', (e) => (e.value = '')); await admin.type('#q', 'Hosahalli');
  await admin.click('tbody tr.click'); await waitFor(admin, () => document.querySelector('.drawer'));
  const dr = await T(admin, '.drawer'); has(dr, /ರಸ್ತೆ ಮತ್ತು ಕುಡಿಯುವ ನೀರಿನ ಸಮಸ್ಯೆ/); has(dr, /Lingayat/); has(dr, /Concluded inclination\s*BJP/); has(dr, /How the inclination was concluded/i); has(dr, /Local body and political standing/i); has(dr, /not a vote share/i); has(dr, /Roads/);
  await admin.click('.drawer [data-close]');
});
await ck('Political Parties: lean counts, constituency estimate, positions, table', async () => {
  await admin.click('button.tab[data-tab=parties]'); await waitMain(admin, /Concluded inclination by constituency/);
  const m = await T(admin, '#main'); has(m, /Political Parties/); has(m, /BJP\s*2\s*of 5 habitations/); has(m, /INC\s*2\s*of 5 habitations/); has(m, /JD\(S\)\s*0\s*of 5/); has(m, /Unclear[^\n]*\n\s*1\s*\n?\s*of 5/); has(m, /Close calls/); has(m, /Position recorded for each party/);
  has(m, /Local body and political standing in every habitation/); has(m, /Current scenario of the local body/); has(m, /Current political scenario and standing/); has(m, /What each form says/);
  has(m, /Survey-based conclusion/); has(m, /How each caste group leans/); has(m, /habitations? covered/); not(m, /BJP-leaning|Too close to call|Estimated lean by constituency/);
  eq(await admin.$$eval('.scn-t tbody tr', (r) => r.length), 5, 'scenario rows for every habitation');
  eq(await admin.$$eval('.tbl:not(.scn-t) tbody tr.click', (r) => r.length), 5);
  await admin.type('#ppq', 'Chikka'); eq(await admin.$$eval('.tbl:not(.scn-t) tbody tr.click', (r) => r.length), 1);
  await admin.type('#lpq', 'zzzz-no-match'); eq(await admin.$$eval('.scn-t tbody tr.click', (r) => r.length), 0); await admin.$eval('#lpq', (e) => (e.value = '')); await admin.type('#lpq', 'x'); await admin.$eval('#lpq', (e) => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); });
});
await ck('Caste Demographics: lean by caste, mix by constituency, table and filters', async () => {
  await admin.click('button.tab[data-tab=caste]'); await waitMain(admin, /Caste mix by constituency/);
  const m = await T(admin, '#main'); has(m, /Caste Demographics & Dynamics/); has(m, /4 of 7 target habitations marked complete/); has(m, /How each caste group leans/); has(m, /Lingayat/); has(m, /Kuruba \/ Halumata/);
  eq(await admin.$$eval('tbody tr.click', (r) => r.length), 5);
  await admin.select('#gac', '2'); eq(await admin.$$eval('tbody tr.click', (r) => r.length), 2);
  await admin.select('#gac', ''); await admin.select('#gcs', 'Lingayat'); eq(await admin.$$eval('tbody tr.click', (r) => r.length) >= 1, true, 'caste filter');
  await admin.select('#gcs', '');
});
await ck('Hotspots & Influencers: coverage, table, contacts', async () => {
  await admin.click('button.tab[data-tab=hot]'); await waitMain(admin, /What was recorded/);
  const m = await T(admin, '#main'); has(m, /Hotspot & Influencer Details/); has(m, /Temples, deities, mathas/); has(m, /Contact entries/);
  has(m, /ಆಂಜನೇಯ ದೇವಸ್ಥಾನ/);
  const heads = await admin.$$eval('.hot-t thead th.hth', (e) => e.map((x) => x.innerText.replace(/\s+/g, ' ').trim().replace(/ \d+$/, '')));
  eq(heads.join('|').toLowerCase(), 'Temples|Festivals|Apolitical individuals|Media persons|Social media|NGOs|Caste associations|Labour unions|RWA'.toLowerCase(), 'one column per category');
  eq(await admin.$$eval('.hot-t thead th.hth svg.ico', (e) => e.length), 9, 'an icon on every column'); eq(await admin.$$eval('#main .row.go svg.ico', (e) => e.length) >= 9, true, 'icons on the coverage bars');
  eq(await admin.$$eval('.hot-t tbody tr.click', (r) => r.length), 5); eq(await admin.$$eval('.hot-t tbody tr.click:first-child td', (r) => r.length), 10);
  has(await admin.$eval('.hot-t tbody', (e) => e.innerText), /ಆಂಜನೇಯ ದೇವಸ್ಥಾನ/);
});
if (process.env.SHOTS) { await admin.setViewport({ width: 1400, height: 1000 }); await new Promise((r) => setTimeout(r, 1300)); await admin.screenshot({ path: '/tmp/shot_hot.png', fullPage: true }); }
await ck('CPS & Admin Issues: themes and Kannada issue text', async () => {
  await admin.click('button.tab[data-tab=cps]'); await waitMain(admin, /What villages report/);
  const m = await T(admin, '#main'); has(m, /Roads/); has(m, /Drinking water/); has(m, /ಶಾಲೆ ಮತ್ತು ಆಸ್ಪತ್ರೆ ಬೇಕು/);
  has(m, /Local body and political standing in every habitation/); eq(await admin.$$eval('.scn-t tbody tr', (r) => r.length), 5, 'a row for every habitation');
  eq(await admin.$$eval('.scn-t td.scn.lb', (r) => r.length), 5); eq(await admin.$$eval('.scn-t td.scn.ps', (r) => r.length), 5);
  { const chips = await admin.$$eval('.scn-t td.scn .who .chip', (r) => r.map((x) => x.textContent.trim())); eq(chips.some((x) => /no party read/i.test(x)), false, 'old "no party read" label is gone'); eq(chips.every((x) => /^(BJP|INC|JD\(S\)|Congress|not recorded|no party named|.+ level)/i.test(x) || x.length < 40), true, 'chips are a party, level, or no party named'); }
  eq(await admin.$$eval('.row.go svg.ico', (e) => e.length) >= 5, true, 'issue themes have icons'); eq(await admin.$$eval('#main .chip.th svg.ico', (e) => e.length) >= 3, true, 'theme chips have icons');
  await admin.select('#ith', 'Health'); eq(await admin.$$eval('#main .row.click', (r) => r.length), 1);
});
if (process.env.SHOTS) { await admin.setViewport({ width: 1400, height: 1000 }); await new Promise((r) => setTimeout(r, 1300)); await admin.screenshot({ path: '/tmp/shot_cps.png', fullPage: true }); }
await ck('Contacts (inside Hotspots & Influencers): valid mobile shown, unusable number flagged', async () => {
  await admin.click('button.tab[data-tab=hot]'); await waitMain(admin, /Contact entries/);
  const m = await T(admin, '#main'); has(m, /9876543210/); has(m, /9845012345/); has(m, /1234567/); has(m, /ರಾಮಣ್ಣ/);
  await admin.type('#pq', '9845'); eq(await admin.$$eval('#contacts tbody tr', (r) => r.length), 1);
});
await ck('Data quality: fixes applied and items to fix at source', async () => {
  await admin.click('button.tab[data-tab=quality]'); await waitMain(admin, /Needs fixing at the source/);
  const m = await T(admin, '#main'); has(m, /Fixed automatically on upload/); has(m, /Percentages typed as fractions converted/); has(m, /Percentage turned into a date/); has(m, /Not in target list/); has(m, /Unusable phone number/); has(m, /Missing from Master/); has(m, /good\.xlsx/);
});

console.log('interactive dashboard');
const gcount = (page) => page.$eval('.gcount b', (e) => +e.innerText);
await ck('Data quality sits alone at the bottom-left; presentable tabs are above it', async () => {
  const r = await admin.evaluate(() => { const q = document.querySelector('#dq button').getBoundingClientRect(), t = [...document.querySelectorAll('#tabs .tab')].pop().getBoundingClientRect(), sd = document.querySelector('#side').getBoundingClientRect(); return { qTop: q.top, tBottom: t.bottom, qLeft: q.left, sideRight: sd.right, qBottom: q.bottom, vh: innerHeight, inTabs: !!document.querySelector('#tabs [data-tab=quality]') }; });
  eq(r.inTabs, false, 'quality tab is not in the nav list'); eq(r.qTop > r.tBottom, true, 'below the tabs'); eq(r.qLeft < 40 && r.sideRight < 320, true, 'left side'); eq(r.qBottom > r.vh - 60, true, 'at the bottom');
  has(await T(admin, '#dq'), /data quality/i);
});
await ck('lean buttons filter every tab and show the count; Clear resets', async () => {
  await admin.click('button.tab[data-tab=master]'); await admin.$eval('#q', (e) => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await admin.click('button.tab[data-tab=overview]'); await waitMain(admin, /Key insights/);
  eq(await gcount(admin), 5); await admin.click('[data-glean=INC]'); await waitFor(admin, () => +document.querySelector('.gcount b').innerText === 2);
  has(await T(admin, '#tabs'), /Master – Final\s*2/); await admin.click('button.tab[data-tab=master]'); await waitFor(admin, () => document.querySelectorAll('tbody tr.click').length === 2);
  await admin.click('[data-act=clearg]'); await waitFor(admin, () => +document.querySelector('.gcount b').innerText === 5);
});
await ck('a filter with no matches shows a friendly message and a way out', async () => {
  await admin.select('#gac', '3'); await admin.click('[data-glean=INC]'); await waitMain(admin, /No habitations match these filters/);
  await admin.click('#main [data-act=clearg]'); await waitFor(admin, () => +document.querySelector('.gcount b').innerText === 5);
});
await ck('insight cards are clickable and apply their filter', async () => {
  await admin.click('button.tab[data-tab=overview]'); await waitMain(admin, /Key insights/);
  eq(await admin.$$eval('.insc', (e) => e.length) >= 3, true, 'insight cards');
  const spec = await admin.$eval('.insc[data-go*="lean="]', (e) => e.dataset.go); await admin.click('.insc[data-go*="lean="]');
  await waitFor(admin, () => document.querySelector('.gcount b') && /Master – Final/.test(document.querySelector('#ptitle').innerText));
  has(spec, /^master;lean=/); eq(await admin.$eval('[data-glean][aria-pressed=true]', (e) => e.dataset.glean), spec.split('lean=')[1].split(';')[0]);
  await admin.click('[data-act=clearg]');
});
await ck('KPI cards and chart rows click through (party KPI -> filtered Master)', async () => {
  await admin.click('button.tab[data-tab=parties]'); await waitMain(admin, /BJP-dominant/);
  await admin.click('.kpi.go[data-go*="lean=INC"]'); await waitFor(admin, () => /Master – Final/.test(document.querySelector('#ptitle').innerText) && document.querySelectorAll('tbody tr.click').length === 2);
  await admin.click('[data-act=clearg]');
});
await ck('selecting a day in the per-day chart lists its habitations', async () => {
  await admin.click('button.tab[data-tab=overview]'); await waitMain(admin, /Habitations submitted per day/);
  await admin.evaluate(() => [...document.querySelectorAll('.day')].find((g) => /: [1-9]/.test(g.dataset.tip)).dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await waitMain(admin, /first submitted/); eq(await admin.$$eval('#main .chips [data-rec]', (e) => e.length) >= 1, true, 'habitation chips');
});
await ck('heat-map cell filters to a constituency and caste', async () => {
  await admin.click('button.tab[data-tab=caste]'); await waitMain(admin, /Caste mix by constituency/);
  await admin.click('.heat .c[data-go]'); await waitFor(admin, () => document.querySelector('#gac').value !== '' && document.querySelector('#gcs').value !== '');
  await admin.click('[data-act=clearg]'); await waitFor(admin, () => document.querySelector('#gac').value === '');
});

console.log('persistence and download');
await ck('reload keeps the data and the session (served from the database)', async () => {
  await admin.reload({ waitUntil: 'domcontentloaded' }); await waitFor(admin, () => document.querySelector('#tabs') && !document.querySelector('#tabs').hidden);
  has(await T(admin, '#fresh'), /Data through 12-01-2026/);
  eq(await admin.evaluate(() => localStorage.getItem('lsa-dataset')), null, 'dataset must not be cached in localStorage');
});
await ck('cleaned Excel downloads as a valid workbook', async () => {
  await admin.click('#dl'); let f; for (let i = 0; i < 40 && !f; i++) { await new Promise((r) => setTimeout(r, 250)); f = readdirSync(dl).find((x) => x.endsWith('.xlsx')); }
  if (!f) throw new Error('no file downloaded'); eq(f, 'LSA_Habitation_Cleaned_2026-12-01.xlsx');
  const wb = XLSX.read(readFileSync(join(dl, f)), { type: 'buffer' }); eq(wb.SheetNames.join(','), 'Cleaned Master,Coverage Tracker,Influencers,Caste Inclination,Political Flags,Data Quality Log');
  eq(XLSX.utils.sheet_to_json(wb.Sheets['Cleaned Master'], { header: 1 }).length, 6);
});
await ck('upload history lists the upload with ID, file, user, date, records, status', async () => {
  await admin.click('#hist'); await waitModal(admin, /good\.xlsx/); const m = await T(admin, '#modal');
  has(m, /#1/); has(m, /admin@lsa\.test/); has(m, /12-01-2026/); has(m, /\b5\b/); has(m, /published/); await closeModal(admin);
});

console.log('viewer on a second browser');
await ck('viewer signs in and sees the same data', async () => {
  await login(viewer, 'viewer@lsa.test', 'Vi3wer-pass!'); await waitFor(viewer, () => document.querySelector('#main .hero'));
  const m = await T(viewer, '#main'); has(m, /3\s*of 7/); has(await T(viewer, '#fresh'), /Data through 12-01-2026.*good\.xlsx/s); has(await T(viewer, '#who'), /Viewer/);
});
await ck('viewer has no upload / download / history controls', async () => {
  for (const s of ['#up', '#dl', '#hist']) eq(await visible(viewer, s), false, s + ' visible');
});
await ck('viewer can search, filter and open habitation details', async () => {
  await viewer.click('button.tab[data-tab=master]'); await waitFor(viewer, () => document.querySelectorAll('tbody tr.click').length === 5);
  await viewer.type('#q', 'Chikka'); await viewer.click('tbody tr.click'); await waitFor(viewer, () => document.querySelector('.drawer')); has(await T(viewer, '.drawer'), /Chikkapura/); await viewer.click('.drawer [data-close]');
});
await ck('database refuses a viewer who calls the backend directly', async () => {
  const r = await viewer.evaluate(async () => {
    const fake = { records: [{ id: 1 }], targets: [{ n: 1 }], fixes: {}, issues: [], latest: '2026-12-31', rawRows: 1 };
    let err = null; try { await LSABackend.publish(fake, new File(['x'], 'evil.xlsx')); } catch (e) { err = e.message; }
    return { err, hist: await LSABackend.history() };
  });
  has(r.err, /administrator permission/); eq(r.hist.length, 0, 'viewer saw upload history');
  eq((await sql('select count(*)::int n from public.uploads'))[0].n, 1, 'upload rows changed');
  eq((await sql('select version::int v from public.app_state'))[0].v, 1, 'live version changed');
});

console.log('refresh, failed uploads, rollback safety');
await ck('admin uploads day 2; viewer on the other browser is refreshed automatically', async () => {
  await upload(admin, 'good_day2.xlsx'); await waitModal(admin, /Upload complete/); await closeModal(admin);
  has(await T(admin, '#fresh'), /Data through 12-02-2026/); await admin.click('button.tab[data-tab=overview]'); await waitMain(admin, /4\s*of 7/);
  await viewer.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await waitFor(viewer, () => /Data through 12-02-2026/.test(document.querySelector('#fresh').innerText));
  await waitFor(viewer, () => /New data was uploaded/.test((document.querySelector('#toast') || { innerText: '' }).innerText));
  has(await T(viewer, '#fresh'), /good_day2\.xlsx/);
  const s = await sql("select status, count(*)::int n from public.uploads group by status order by status"); eq(JSON.stringify(s), JSON.stringify([{ status: 'published', n: 1 }, { status: 'superseded', n: 1 }]));
  eq((await sql('select version::int v from public.app_state'))[0].v, 2);
});
await ck('wrong workbook is rejected and the previous dataset stays', async () => {
  await upload(admin, 'wrong_workbook.xlsx'); await waitModal(admin, /Upload not completed/);
  has(await T(admin, '#modal'), /wrong workbook/); has(await T(admin, '#modal'), /still showing the previous data/); await closeModal(admin);
  has(await T(admin, '#fresh'), /Data through 12-02-2026/); eq((await sql('select version::int v from public.app_state'))[0].v, 2); eq((await sql('select count(*)::int n from public.uploads'))[0].n, 2);
});
await ck('database failure mid-publish: upload marked failed, previous dataset still live for everyone', async () => {
  await post('/__test/fail-next-publish');
  await upload(admin, 'good.xlsx');
  try { await waitModal(admin, /Upload not completed/); } catch (e) { throw new Error('modal was: ' + JSON.stringify(await T(admin, '#modal')) + ' main: ' + (await T(admin, '#fresh'))); }
  has(await T(admin, '#modal'), /previous dataset is still live/); await closeModal(admin);
  const f = await sql("select status, error_message from public.uploads where status='failed'"); eq(f.length, 1); has(f[0].error_message, /simulated outage/);
  eq((await sql('select count(*)::int n from public.datasets where upload_id in (select id from public.uploads where status=\'failed\')'))[0].n, 0, 'failed dataset left behind');
  eq((await sql('select version::int v from public.app_state'))[0].v, 2);
  has(await T(admin, '#fresh'), /Data through 12-02-2026/);
  await viewer.reload({ waitUntil: 'domcontentloaded' }); await waitFor(viewer, () => document.querySelector('#tabs') && !document.querySelector('#tabs').hidden); has(await T(viewer, '#fresh'), /good_day2\.xlsx/);
});
await ck('history shows published, superseded and failed uploads', async () => {
  await admin.click('#hist'); await waitModal(admin, /failed/); const m = await T(admin, '#modal'); has(m, /published/); has(m, /superseded/); has(m, /simulated outage/); await closeModal(admin);
});

console.log('new workbook format');
await ck('new-format workbook (Master - Final, flags in Top 30) uploads; section tabs follow the flags', async () => {
  await upload(admin, 'newformat.xlsx'); await waitModal(admin, /5 habitations from/); await closeModal(admin);
  await admin.click('button.tab[data-tab=overview]'); await waitMain(admin, /Section completion by constituency/);
  has(await T(admin, '#main'), /4 with data in Master/);
  await admin.click('button.tab[data-tab=caste]'); await waitMain(admin, /4 of 7 target habitations marked complete/);
  await admin.click('button.tab[data-tab=parties]'); await waitMain(admin, /3 of 7 target habitations marked complete/);
  await admin.click('button.tab[data-tab=quality]'); await waitMain(admin, /Marked complete, no Master row/);
});

console.log('political analysis and data quality flags');
await ck('political workbook uploads (with a Political Review sheet)', async () => {
  await upload(admin, 'politics_review.xlsx'); await waitModal(admin, /Upload complete/); await closeModal(admin);
});
const pdx = LSAP.cleanWorkbook(XLSX, XLSX.read(readFileSync(FX('politics_review.xlsx')), { type: 'buffer', cellDates: true }), { now: Date.UTC(2026, 11, 4) });
const pax = LSAP.politicalAnalysis(pdx.records);
await ck('Politics: constituency chart counts habitation records, keeps Multiple and Unclear apart, labelled survey-based', async () => {
  await admin.click('button.tab[data-tab=parties]'); await waitMain(admin, /Concluded inclination by constituency/);
  const m = await T(admin, '#main');
  has(m, /Survey-based conclusion/); has(m, /11 habitations/); has(m, /Alpha[\s\S]*7 habitations/); has(m, /Beta[\s\S]*4 habitations/);
  has(m, new RegExp(`BJP ${pax.hab.BJP}`)); has(m, new RegExp(`Unclear \\(no party, or exact tie\\) ${pax.hab.UNCLEAR}`));
  eq(await admin.$$eval('#main .card', (cs) => /Multiple parties/.test(cs.find((c) => /Concluded inclination by constituency/.test(c.innerText)).innerText)), false, 'no Multiple at habitation level');
  eq(await admin.$$eval('.stack i', (e) => e.some((x) => /^Unclear/.test(x.dataset.tip))), true, 'unclear segment');
});
await ck('Politics: each caste shows habitations covered, valid/unclear/conflicting/missing, small sample and the single-party qualification', async () => {
  const m = await T(admin, '#main');
  has(m, /Lingayat\s*8 habitations covered/); has(m, /BJP 7 · 1 conflicting/);
  has(m, /All 7 available answers name BJP\. This is the reported inclination in the surveyed records, not the preference of the whole caste/);
  has(m, /Muslim\s*7 habitations covered[\s\S]*BJP 2 · INC 2 · Multiple 1 \(BJP \+ INC 1\) · Unclear 1 · 1 missing/);
  has(m, /Jain\s*1 habitation covered\s*Small sample/);
  const card = await admin.$$eval('#main .card', (cs) => cs.find((c) => /How each caste group leans/.test(c.innerText)).innerText);
  not(card, /unanimous|100%/);
  const rowsTxt = await admin.$$eval('#main .crow', (r) => r.map((x) => x.innerText)); const vk = rowsTxt.find((x) => /^Vokkaliga/.test(x)); has(vk, /JD\(S\) 5/); not(vk, /All \d+ available/, 'Vokkaliga is 5 of 6, not all');
});
if (process.env.SHOTS) { await admin.setViewport({ width: 1400, height: 1000 }); await new Promise((r) => setTimeout(r, 1200)); await admin.screenshot({ path: '/tmp/shot_parties.png', fullPage: true }); }
await ck('Politics: methodology is explained and says nothing is rebalanced; stated percentages counted', async () => {
  const t = await admin.$eval('details.method', (e) => e.textContent);
  has(t, /One party per habitation/); has(t, /never left as "multiple"/); has(t, /Influential castes/); has(t, /Ties\./); has(t, /Confidence\./); has(t, new RegExp(pax.totals.numeric + ' answers do'));
  has(t, new RegExp('11 habitations, ' + pax.totals.entries + ' caste answers'));
});
await ck('Politics: constituency filter keeps working and re-counts', async () => {
  await admin.select('#gac', '2'); await waitMain(admin, /Lingayat\s*1 habitation covered/);
  const m = await T(admin, '#main'); not(m, /Lingayat\s*8 habitations/);
  await admin.click('[data-act=clearg]'); await waitFor(admin, () => document.querySelector('#gac').value === '');
});
await ck('Data quality: the political section lists all nine checks with counts', async () => {
  await admin.click('button.tab[data-tab=quality]'); await waitMain(admin, /Political Data Validation and Analytical Flags/);
  const m = await T(admin, '#polval');
  for (const l of ['Single-party concentration', 'High political concentration', 'Insufficient caste coverage', 'Unclear inclination', 'Conflicting responses', 'Split inclination', 'Automated classification requiring review', 'Missing inclination', 'Possible classification mismatch']) has(m, new RegExp(l));
  has(m, /analytical warnings, not proof/); has(m, /Political Review/);
  has(m, new RegExp(`${pax.totals.entries} caste answers from 11 habitation records · ${pax.totals.valid} valid .*· ${pax.totals.unclear} unclear · ${pax.totals.conflict} conflicting · ${pax.totals.missing} missing · 1 reviewed manually`));
  has(await T(admin, '#dq'), /political answers to check/);
});
if (process.env.SHOTS) { await admin.click('button.tab[data-tab=quality]'); await waitMain(admin, /Political Data Validation/); await new Promise((r) => setTimeout(r, 1200)); await admin.screenshot({ path: '/tmp/shot_quality.png', fullPage: true }); await admin.click('button.tab[data-tab=parties]'); await waitMain(admin, /Concluded inclination by constituency/); }
await ck('Data quality: same classes as the Politics tab (totals match)', async () => {
  const q = await T(admin, '#polval'); const n = +q.match(/(\d+) caste answers from/)[1];
  await admin.click('button.tab[data-tab=parties]'); await waitMain(admin, /Concluded inclination by constituency/);
  const t = await admin.$eval('details.method summary', (e) => e.textContent); eq(+t.match(/(\d+) caste answers/)[1], n, 'answers counted');
  await admin.click('button.tab[data-tab=quality]'); await waitMain(admin, /Political Data Validation/);
});
await ck('Data quality: answer-level flags show every required field and the original Kannada', async () => {
  await admin.select('#vcode', 'mismatch'); await waitFor(admin, () => /Possible classification mismatch/.test(document.querySelector('#polval tbody:last-of-type') ? document.querySelector('#polval').innerText : ''));
  const m = await T(admin, '#polval');
  for (const h of ['Issue category', 'Affected records', 'Assembly Constituency', 'Habitation', 'Caste', 'Original response', 'Automated classification', 'Suggested action']) has(m, new RegExp(h, 'i'));
  has(m, /25% ಬಿಜೆಪಿ/); has(m, /ಪಕ್ಷೇತರ/); not(m, /ಯಾವುದೇ ಪಕ್ಷದ ಜೊತೆ ಗುರುತಿಸಿಕೊಂಡಿಲ್ಲ/, 'reviewed answer must not be flagged again');
  const rows = await admin.$$eval('#polval tbody tr[data-rec]', (r) => r.length); eq(rows, pax.rows.filter((r) => r.code === 'mismatch').length, 'rows');
});
await ck('Data quality: constituency, caste and search filters narrow the flags', async () => {
  await admin.select('#vcode', 'missing'); eq(await admin.$$eval('#polval tbody tr[data-rec]', (r) => r.length), 1); has(await T(admin, '#polval'), /P4/);
  await admin.select('#vcode', ''); await admin.select('#vac', '2'); await waitFor(admin, () => /4 habitation records/.test(document.querySelector('#polval').innerText));
  const b = LSAP.politicalAnalysis(pdx.records.filter((r) => r.acNo === 2)); has(await T(admin, '#polval'), new RegExp(b.totals.entries + ' caste answers from 4 habitation records'));
  await admin.select('#vac', ''); await admin.select('#vcs', 'Muslim'); await admin.select('#vcode', 'conflict');
  await waitFor(admin, () => /Habitations report different parties/.test(document.querySelector('#polval').innerText));
  await admin.click('[data-act=clearv]'); await waitFor(admin, () => document.querySelector('#vcode').value === '' && document.querySelector('#vac').value === '');
});
await ck('Data quality: caste-level flag lists its records; single-party caste is not called unanimous', async () => {
  await admin.select('#vcode', 'single'); await waitFor(admin, () => /Show the 7 records/.test(document.querySelector('#polval').innerText));
  const m = await admin.$$eval('#polval .tbl:not(.nested)', (es) => es.map((e) => e.textContent).join(' ')); has(m, /Lingayat/); has(m, /not unanimous support/); has(m, /Reddy/); not(m, /Jain/, 'a one-answer caste is not single-party');
  await admin.click('#polval .tbl details summary'); await waitFor(admin, () => document.querySelectorAll('#polval .nested tbody tr').length >= 7);
  await admin.click('#polval .nested tbody tr'); await waitFor(admin, () => document.querySelector('.drawer')); await admin.click('.drawer [data-close]');
  await admin.select('#vcode', '');
});
await ck('Reviewed answer keeps the original text, shows the automatic class and the reviewer note; problems with the review sheet are listed', async () => {
  await admin.type('#vq', 'ಗುರುತಿಸಿಕೊಂಡಿಲ್ಲ'); await waitFor(admin, () => document.querySelectorAll('#polval tbody tr[data-rec]').length >= 1).catch(async (e) => { throw new Error(e.message + ' vq=' + (await admin.$eval('#vq', (x) => x.value)) + ' text=' + JSON.stringify((await T(admin, '#polval')).slice(-600))); });
  await admin.click('#polval tbody tr[data-rec]'); await waitFor(admin, () => document.querySelector('.drawer'));
  const dr = await T(admin, '.drawer'); has(dr, /ಯಾವುದೇ ಪಕ್ಷದ ಜೊತೆ ಗುರುತಿಸಿಕೊಂಡಿಲ್ಲ/); has(dr, /reviewed/i); has(dr, /Reviewer note: Says neutral, not BJP/);
  await admin.click('.drawer [data-close]'); await admin.$eval('#vq', (e) => (e.value = '')); await admin.click('[data-act=clearv]');
  const q = await T(admin, '#main'); has(q, /Political review row not matched/); has(q, /Political review row not usable/); has(q, /Political classifications corrected by a reviewer/);
});
await ck('cleaned Excel download carries the flags with original text', async () => {
  for (const f of readdirSync(dl)) { try { (await import('node:fs')).unlinkSync(join(dl, f)); } catch (e) {} }
  await admin.click('#dl'); let f; for (let i = 0; i < 40 && !f; i++) { await new Promise((r) => setTimeout(r, 250)); f = readdirSync(dl).find((x) => x.endsWith('.xlsx')); }
  if (!f) throw new Error('no file downloaded');
  const wb = XLSX.read(readFileSync(join(dl, f)), { type: 'buffer' }); const fl = XLSX.utils.sheet_to_json(wb.Sheets['Political Flags'], { header: 1 });
  eq(fl[0].slice(0, 8).join('|'), 'Issue category|Affected records|AC No|AC Name|Habitation|Caste|Original response|Automated classification'); eq(fl.flat().includes('50% ಬಿಜೆಪಿ 50% ಕಾಂಗ್ರೆಸ್'), true, 'original text');
});

console.log('sign out and security headers');
await ck('sign out returns to the sign-in form and clears the data from the page', async () => {
  await viewer.click('#out'); await waitFor(viewer, () => document.querySelector('#loginform')); eq(await visible(viewer, '#tabs'), false); not(await T(viewer, 'body'), /Hosahalli/);
});
console.log('google sheet sync button');
await ck('without the sync service the button stays hidden; with it the administrator can start a sync and sees the outcome; a viewer never sees it', async () => {
  eq(await visible(admin, '#sync'), false, 'hidden when /api/sync does not exist');
  eq(await visible(viewer, '#sync'), false);
  const c = await browser.createBrowserContext(); const p = await newPage(c, 'sync');
  let posts = 0, outcome = 'failure', started = false;
  await p.setRequestInterception(true);
  p.on('request', (r) => {
    if (!/\/api\/sync$/.test(r.url())) return r.continue();
    const ok = (o) => r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (!/Bearer .+/.test(r.headers().authorization || '')) return r.respond({ status: 403, contentType: 'application/json', body: '{"state":"error"}' });
    if (r.method() === 'POST') { posts++; started = true; return ok({ state: 'started', known: [5] }); }
    ok({ state: 'ok', configured: true, runs: started ? [{ id: 6, status: 'completed', conclusion: outcome, url: 'https://github.com/o/r/actions/runs/6' }, { id: 5, status: 'completed', conclusion: 'success' }] : [{ id: 5, status: 'completed', conclusion: 'success' }] });
  });
  await login(p, 'admin@lsa.test', 'Adm1n-pass!'); await waitMain(p, /Overview|habitations|Master/i);
  await waitFor(p, () => !document.querySelector('#sync').hidden);
  has(await T(p, '#sync'), /Sync Google Sheet/);
  await p.click('#sync'); await waitModal(p, /Google Sheet not published/); has(await T(p, '#modal'), /previous data/); has(await T(p, '#modal'), /Open the job log on GitHub/);
  eq(await p.$eval('#modal a', (e) => e.getAttribute('rel')), 'noopener noreferrer');
  await p.click('#modal [data-act=closemodal]'); started = false; outcome = 'success'; await p.click('#sync');
  await waitFor(p, () => /Google Sheet synced/.test(document.querySelector('#toast') ? document.querySelector('#toast').textContent : ''), null, 20000);
  eq(posts, 2); eq(await p.$eval('#sync', (e) => e.disabled), false); await c.close();
});
await ck('no Content-Security-Policy violations in any page; no uncaught errors', async () => {
  const v = [...await admin.evaluate(() => window.__csp), ...await viewer.evaluate(() => window.__csp)];
  eq(JSON.stringify(v), '[]', 'CSP violations'); eq(JSON.stringify(problems), '[]', 'page problems');
});
await ck('no reference to Claude hosting APIs remains in the shipped files', async () => {
  const out = execSync(`grep -rIl "window\\.claude\\|claude\\.use(" dist --include=*.html --include=*.js --exclude-dir=vendor || true`, { cwd: root }).toString().trim(); eq(out, '', 'files still referencing window.claude');
  const k = execSync(`grep -rIl "service_role" dist --exclude-dir=vendor || true`, { cwd: root }).toString().trim(); eq(k, '', 'service_role referenced in shipped files');
});

await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
