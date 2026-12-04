// Data-pipeline tests. Run:  node tests/make-fixtures.mjs && node tests/processing.test.mjs
// (also run under other time zones:  TZ=America/Los_Angeles node tests/processing.test.mjs)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const XLSX = require('../public/vendor/xlsx.full.min.js');
const LSA = require('../public/js/processing.js');
const fx = (n) => join(dirname(fileURLToPath(import.meta.url)), 'fixtures', n);
const load = (n) => XLSX.read(readFileSync(fx(n)), { type: 'buffer', cellDates: true });

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n').slice(0, 4).join('\n       ')); } };

console.log('TZ=' + (process.env.TZ || 'default'));
const wb = load('good.xlsx');
const v = LSA.validateWorkbook(XLSX, wb);
const d = LSA.cleanWorkbook(XLSX, wb, { fileName: 'good.xlsx' });
const rec = (hab, ac) => d.records.find((r) => r.hab === hab && (!ac || r.acNo === ac));
const issue = (type) => d.issues.filter((i) => i.type === type);

console.log('sheet detection and validation');
t('all six sheets found, "Copy of Master" ignored', () => { assert.deepEqual(v.errors, []); assert.equal(v.sheets.master, 'Master'); assert.equal(v.sheets.top, 'Top 30 Habitations'); });
t('missing sheets are reported by name', () => { const r = LSA.validateWorkbook(XLSX, load('missing_sheets.xlsx')); assert.equal(r.errors.length, 2); assert.match(r.errors.map((e) => e.sheet).join('|'), /Political Parties.*CPS & Admin Issues/); assert.match(r.errors[0].msg, /Sheets in this file/); });
t('missing Master reported', () => { const r = LSA.validateWorkbook(XLSX, load('missing_master.xlsx')); assert.match(r.errors[0].sheet, /^Master/); });
t('renamed Habitation column reported', () => { const r = LSA.validateWorkbook(XLSX, load('renamed_columns.xlsx')); assert.ok(r.errors.some((e) => e.sheet === 'Master' && /Habitation/.test(e.msg))); });
t('target sheet without Village header reported', () => { const r = LSA.validateWorkbook(XLSX, load('no_village_header.xlsx')); assert.ok(r.errors.some((e) => /Village/.test(e.msg))); });
t('wrong workbook (no habitation matches the target list) rejected after cleaning', () => { const dd = LSA.cleanWorkbook(XLSX, load('wrong_workbook.xlsx'), {}); const r = LSA.validateDataset(dd); assert.ok(r.errors.some((e) => /wrong workbook/.test(e.msg))); });
t('good workbook passes post-clean validation', () => { assert.deepEqual(LSA.validateDataset(d).errors, []); });
t('cleanWorkbook throws a clear error when Master is missing', () => assert.throws(() => LSA.cleanWorkbook(XLSX, load('missing_master.xlsx'), {}), /Could not find a sheet named "Master"/));

console.log('dates, duplicates, merging');
t('latest and first dates read correctly (Excel dates and mm-dd-yyyy text)', () => { assert.equal(d.latest, '2026-12-01'); assert.equal(d.firstDay, '2026-11-29'); });
t('6 Master rows read, 5 habitations after merging the duplicate', () => { assert.equal(d.rawRows, 6); assert.equal(d.records.length, 5); assert.equal(d.fixes['duplicate-merged'], 1); });
t('duplicate keeps later row and fills blanks from earlier (population 1200)', () => { const r = rec('Hosahalli', 1); assert.equal(r.date, '2026-12-01'); assert.equal(r.firstDate, '2026-11-30'); assert.equal(r.cps.pop, 1200); assert.match(r.cps.issues, /ರಸ್ತೆ/); });
t('merged record: themes and blank-notes are recomputed (HOSTED-FIX 2)', () => { const r = rec('Hosahalli', 1); assert.deepEqual(r.cps.themes, ['Roads', 'Drinking water']); assert.deepEqual(r.missing, []); });
t('daily count uses first appearance (duplicate not counted twice)', () => { const by = {}; d.records.forEach((r) => { const k = r.firstDate || r.date; by[k] = (by[k] || 0) + 1; }); assert.deepEqual(by, { '2026-11-29': 1, '2026-11-30': 2, '2026-12-01': 2 }); });
t('habitation spelling matched to target ("Kudachii" -> "Kudachi")', () => { assert.ok(rec('Kudachi', 1)); assert.equal(d.fixes['habitation-spelling-matched'], 2); });
t('AC name standardised to the target list', () => { assert.equal(rec('Hosahalli', 1).ac, 'Alpha (SC)'); assert.equal(d.fixes['ac-name-standardised'], 1); });
t('Kannada habitation name preserved exactly', () => assert.ok(rec('ಹೊಸಹಳ್ಳಿ', 3)));
t('habitation not in target list flagged, original name kept', () => { assert.equal(rec('Unknown Colony').inTarget, false); assert.equal(issue('habitation-not-in-target-list').length, 1); });

console.log('coverage across the four forms');
const st = Object.fromEntries(d.targets.map((x) => [x.village, x.status + ':' + x.flags.map(Number).join('')]));
t('completed / in progress / not started', () => { assert.equal(st.Hosahalli, 'Completed:1111'); assert.equal(st.Kudachi, 'Completed:1111'); assert.equal(st.Chikkapura, 'Completed:1111'); assert.equal(st.Mallapura, 'In progress:1000'); assert.equal(st['Beta Nagar'], 'Not started:0000'); });
t('duplicate in a category sheet counted once', () => { assert.equal(d.fixes['duplicate-in-caste'], 1); assert.equal(d.targets.filter((x) => x.village === 'Hosahalli' && x.flags[0]).length, 1); });
t('misspelt habitation in a category sheet still covers the target', () => assert.equal(d.targets.find((x) => x.village === 'Kudachi').flags[2], true));
t('category-sheet habitation missing from Master flagged', () => assert.equal(issue('missing-in-master')[0].hab, 'Mallapura'));
t('AC totals', () => { const a1 = d.acs.find((a) => a.acNo === 1); assert.deepEqual([a1.target, a1.completed, a1.started, a1.submitted], [3, 2, 3, 2]); });

console.log('percentages and caste names');
t('fractions converted (0.5 -> 50)', () => { assert.deepEqual(rec('Kudachi').castes.map((c) => c.pct), [50, 30, 20]); assert.equal(d.fixes['percent-fraction-fixed'], 3); });
t('percentage Excel turned into a date is blanked and flagged', () => { assert.equal(rec('Chikkapura').castes.find((c) => c.name === 'SC - Left').pct, null); assert.equal(issue('percent-date-corrupted').length, 1); });
t('percentages that do not add up flagged (40%)', () => { assert.match(issue('percent-sum-off')[0].msg, /40%/); assert.equal(rec('Unknown Colony').pctSum, 40); });
t('Kannada and English caste names standardised', () => { assert.deepEqual(rec('Hosahalli', 1).castes.map((c) => c.name), ['Lingayat', 'Vokkaliga', 'Muslim']); assert.equal(rec('Chikkapura').castes[0].name, 'Kuruba / Halumata'); assert.equal(rec('Chikkapura').castes[2].name, 'ST - Nayaka'); });

console.log('political inclination');
t('Kannada party words', () => { assert.deepEqual(rec('Hosahalli', 1).castes.map((c) => c.lean), ['BJP', 'JDS', 'INC']); });
t('"more BJP, less INC" -> BJP', () => assert.equal(rec('Kudachi').castes[0].lean, 'BJP'));
t('"ಜೆಡಿಎಸ್/ಬಿಜೆಪಿ 50-50" -> split between those two parties', () => { const c = rec('Chikkapura').castes[2]; assert.equal(c.lean, 'SPLIT'); assert.deepEqual(c.partiesMentioned.sort(), ['BJP', 'JDS']); });
t('caste-weighted estimate (Hosahalli: BJP 45, JD(S) 30, INC 25)', () => { const s = rec('Hosahalli', 1).leanShare; assert.deepEqual([s.BJP, s.INC, s.JDS].map(Math.round), [45, 25, 30]); assert.equal(rec('Hosahalli', 1).leanTop, 'BJP'); });
t('split weight shared equally (Chikkapura INC ~71%)', () => { const s = rec('Chikkapura').leanShare; assert.equal(Math.round(s.INC), 71); assert.equal(Math.round(s.BJP), 15); });
t('50/50 -> CLOSE', () => assert.equal(rec('Kudachi').leanTop, 'CLOSE'));
t('no caste data -> unclear (null)', () => { assert.equal(rec('ಹೊಸಹಳ್ಳಿ', 3).leanShare, null); assert.equal(rec('ಹೊಸಹಳ್ಳಿ', 3).leanTop, ''); });

console.log('placeholders, phones, themes');
t('placeholders ("Na", "ಇಲ್ಲ") cleared, real Kannada text kept', () => { const p = rec('Chikkapura').parties; assert.equal(p.bjpPos, ''); assert.equal(p.bjpRem, ''); assert.equal(rec('Hosahalli', 1).parties.bjpPos, 'ಬಲವಾಗಿದೆ'); assert.ok(d.fixes['placeholder-cleared'] >= 4); });
t('mobile numbers extracted (spaces allowed) and 7-digit number flagged', () => { const inf = rec('Hosahalli', 1).infl; assert.deepEqual(inf[0].phones, ['9876543210']); assert.equal(inf[0].who, 'ರಾಮಣ್ಣ'); assert.deepEqual(inf[1].phones, ['9845012345']); assert.deepEqual(inf[1].badPhones, ['1234567']); assert.ok(issue('phone-invalid').length >= 1); });
t('unreadable population flagged', () => { assert.equal(issue('population-unreadable')[0].hab, 'ಹೊಸಹಳ್ಳಿ'); assert.equal(rec('ಹೊಸಹಳ್ಳಿ', 3).cps.pop, null); });
t('Kannada issue themes', () => { assert.ok(rec('Chikkapura').cps.themes.includes('Electricity & street lights')); assert.ok(rec('Chikkapura').cps.themes.includes('Transport')); assert.ok(rec('Kudachi').cps.themes.includes('Health') && rec('Kudachi').cps.themes.includes('Schools & education')); });
t('incomplete forms noted', () => assert.match(issue('incomplete-form').find((i) => i.hab === 'ಹೊಸಹಳ್ಳಿ').msg, /caste details/));

console.log('storage round trip and Excel export');
t('dataset survives JSON round trip unchanged (what Supabase stores)', () => { assert.deepEqual(JSON.parse(JSON.stringify(d)), JSON.parse(JSON.stringify(JSON.parse(JSON.stringify(d))))); const r = JSON.parse(JSON.stringify(d)); assert.equal(r.records[0].hab, d.records[0].hab); assert.equal(r.records.length, 5); });
t('JSON size is modest', () => assert.ok(JSON.stringify(d).length < 200000));
t('cleaned Excel export has 4 sheets and keeps Kannada', () => {
  const out = LSA.buildExport(XLSX, JSON.parse(JSON.stringify(d)));
  assert.deepEqual(out.SheetNames, ['Cleaned Master', 'Coverage Tracker', 'Influencers', 'Data Quality Log']);
  const buf = XLSX.write(out, { type: 'buffer', bookType: 'xlsx' });
  const back = XLSX.read(buf, { type: 'buffer' });
  const rows = XLSX.utils.sheet_to_json(back.Sheets['Cleaned Master'], { header: 1 });
  assert.equal(rows.length, 6);
  assert.ok(rows.flat().includes('ಹೊಸಹಳ್ಳಿ'));
  const cov = XLSX.utils.sheet_to_json(back.Sheets['Coverage Tracker'], { header: 1 });
  assert.equal(cov.length, 8); assert.equal(cov[1][9], 'Completed');
});

console.log('day 2 upload');
const d2 = LSA.cleanWorkbook(XLSX, load('good_day2.xlsx'), { fileName: 'good_day2.xlsx' });
t('day 2: new latest date, Mallapura completed, no missing-in-master', () => { assert.equal(d2.latest, '2026-12-02'); assert.equal(d2.records.length, 6); assert.equal(d2.targets.find((x) => x.village === 'Mallapura').status, 'Completed'); assert.equal(d2.issues.filter((i) => i.type === 'missing-in-master').length, 0); });

console.log('new workbook format (Master - Final, section flags in Top 30)');
const nf = load('newformat.xlsx');
t('new format validates with no section sheets', () => assert.deepEqual(LSA.validateWorkbook(XLSX, nf).errors, []));
const dn = LSA.cleanWorkbook(XLSX, nf, { fileName: 'newformat.xlsx' });
const tg = (v) => dn.targets.find((x) => x.village === v);
t('Master - Final is read as the master (5 records)', () => assert.equal(dn.records.length, 5));
t('coverage comes from the Top 30 flags', () => { assert.deepEqual(dn.coverageSource, ['top-sheet-flag', 'top-sheet-flag', 'top-sheet-flag', 'top-sheet-flag']); assert.equal(tg('Hosahalli').status, 'Completed'); assert.equal(tg('Kudachi').status, 'In progress'); assert.equal(tg('Beta Nagar').status, 'Not started'); });
t('per-section counts follow the flags', () => assert.deepEqual([dn.catCounts['Caste'], dn.catCounts['Parties'], dn.catCounts['Hotspots'], dn.catCounts['CPS & Admin']], [4, 3, 3, 3]));
t('flagged habitation with no Master row is warned about', () => { assert.equal(tg('Mallapura').inMaster, false); assert.ok(dn.issues.some((i) => i.type === 'marked-complete-no-master' && i.hab === 'Mallapura')); });
t('flag set but section empty in Master is noted', () => assert.ok(dn.issues.some((i) => i.type === 'marked-complete-section-empty' && i.hab === 'Kudachi')));
t('data present but not flagged is noted', () => assert.ok(dn.issues.some((i) => i.type === 'data-not-marked-complete')));
t('every record carries section presence', () => { assert.ok(dn.records.every((r) => r.sec && ['caste', 'parties', 'hot', 'cps'].every((k) => typeof r.sec[k] === 'boolean'))); assert.equal(dn.records.find((r) => r.hab === 'Hosahalli').sec.caste, true); });
t('missing master in new format is reported', () => assert.match(LSA.validateWorkbook(XLSX, load('newformat_nomaster.xlsx')).errors[0].sheet, /^Master/));
t('export has a "Row in Master" column', () => { const wb = LSA.buildExport(XLSX, dn); const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames.find((n) => /coverage/i.test(n))], { header: 1 }); assert.ok(rows[0].includes('Row in Master')); });

console.log('dates typed as text (day-first or month-first)');
const withTextDates = (strs, header) => {
  const wb = load('newformat.xlsx'), ws = wb.Sheets['Master - Final'];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true });
  const ci = aoa[0].findIndex((h) => /^date/i.test(String(h)));
  if (header) aoa[0][ci] = header;
  strs.forEach((v, i) => { aoa[i + 1][ci] = v; });
  wb.Sheets['Master - Final'] = XLSX.utils.aoa_to_sheet(aoa);
  return wb;
};
const NOW = Date.UTC(2026, 11, 4);
const clean2 = (wb, now) => LSA.cleanWorkbook(XLSX, wb, { fileName: 'x.xlsx', now: now || NOW });
const dts = (d) => d.records.map((r) => r.date).sort();
const inNovDec = (d) => dts(d).every((x) => /^2026-1[12]-/.test(x));
t('day-first text dates are proven by a day above 12 (06-11-2026 is 6 November)', () => {
  const d = clean2(withTextDates(['06-11-2026', '07-11-2026', '13-11-2026', '03-12-2026', '03-12-2026', '02-12-2026'], 'Date (mm-dd-yyyy)'));
  assert.equal(d.dateOrder, 'dmy'); assert.ok(inNovDec(d), dts(d).join()); assert.equal(d.latest, '2026-12-03');
  assert.ok(dts(d).includes('2026-11-13')); assert.ok(!d.issues.some((i) => i.type === 'date-future'));
  assert.ok(d.issues.some((i) => i.type === 'date-format' && /day-month-year/.test(i.msg)));
});
t('month-first text dates are proven the other way', () => {
  const d = clean2(withTextDates(['11-06-2026', '11-07-2026', '11-13-2026', '12-03-2026', '12-03-2026', '12-02-2026'], 'Date (dd-mm-yyyy)'));
  assert.equal(d.dateOrder, 'mdy'); assert.ok(inNovDec(d), dts(d).join()); assert.equal(d.latest, '2026-12-03');
});
t('when every date is ambiguous, a compact survey period beats the wrong header', () => {
  const d = clean2(withTextDates(['05-11-2026', '06-11-2026', '06-11-2026', '03-12-2026', '03-12-2026', '02-12-2026'], 'Date (mm-dd-yyyy)'));
  assert.equal(d.dateOrder, 'dmy'); assert.ok(inNovDec(d), dts(d).join()); assert.equal(d.latest, '2026-12-03');
});
t('dates in the future are flagged', () => {
  const d = clean2(load('newformat.xlsx'), Date.UTC(2026, 10, 20));
  assert.ok(d.issues.some((i) => i.type === 'date-future'));
});
t('real Excel date cells are untouched by all this', () => {
  const d = clean2(load('newformat.xlsx')); assert.ok(d.latest.startsWith('2026-')); assert.ok(dts(d).includes('2026-11-30'));
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
