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
t('no invented percentages: the old population-weighted estimate is gone', () => { assert.ok(d.records.every((r) => r.leanShare === undefined && r.leanTop === undefined)); });
t('habitation-level reported inclination', () => { assert.equal(rec('Hosahalli', 1).polCat, 'BJP'); assert.equal(rec('Kudachi').polCat, 'INC'); assert.equal(rec('ಹೊಸಹಳ್ಳಿ', 3).polCat, 'UNCLEAR'); assert.equal(rec('ಹೊಸಹಳ್ಳಿ', 3).conc.conf, 'none'); });

console.log('placeholders, phones, themes');
t('placeholders ("Na", "ಇಲ್ಲ") cleared, real Kannada text kept', () => { const p = rec('Chikkapura').parties; assert.equal(p.bjpPos, ''); assert.equal(p.bjpRem, ''); assert.equal(rec('Hosahalli', 1).parties.bjpPos, 'ಬಲವಾಗಿದೆ'); assert.ok(d.fixes['placeholder-cleared'] >= 4); });
t('mobile numbers extracted (spaces allowed) and 7-digit number flagged', () => { const inf = rec('Hosahalli', 1).infl; assert.deepEqual(inf[0].phones, ['9876543210']); assert.equal(inf[0].who, 'ರಾಮಣ್ಣ'); assert.deepEqual(inf[1].phones, ['9845012345']); assert.deepEqual(inf[1].badPhones, ['1234567']); assert.ok(issue('phone-invalid').length >= 1); });
t('unreadable population flagged', () => { assert.equal(issue('population-unreadable')[0].hab, 'ಹೊಸಹಳ್ಳಿ'); assert.equal(rec('ಹೊಸಹಳ್ಳಿ', 3).cps.pop, null); });
t('Kannada issue themes', () => { assert.ok(rec('Chikkapura').cps.themes.includes('Electricity & street lights')); assert.ok(rec('Chikkapura').cps.themes.includes('Transport')); assert.ok(rec('Kudachi').cps.themes.includes('Health') && rec('Kudachi').cps.themes.includes('Schools & education')); });
t('incomplete forms noted', () => assert.match(issue('incomplete-form').find((i) => i.hab === 'ಹೊಸಹಳ್ಳಿ').msg, /caste details/));

console.log('storage round trip and Excel export');
t('dataset survives JSON round trip unchanged (what Supabase stores)', () => { assert.deepEqual(JSON.parse(JSON.stringify(d)), JSON.parse(JSON.stringify(JSON.parse(JSON.stringify(d))))); const r = JSON.parse(JSON.stringify(d)); assert.equal(r.records[0].hab, d.records[0].hab); assert.equal(r.records.length, 5); });
t('JSON size is modest', () => assert.ok(JSON.stringify(d).length < 200000));
t('cleaned Excel export has 6 sheets and keeps Kannada', () => {
  const out = LSA.buildExport(XLSX, JSON.parse(JSON.stringify(d)));
  assert.deepEqual(out.SheetNames, ['Cleaned Master', 'Coverage Tracker', 'Influencers', 'Caste Inclination', 'Political Flags', 'Data Quality Log']);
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

console.log('dates: mm-dd-yyyy everywhere');
const withTextDates = (strs) => {
  const wb = load('newformat.xlsx'), ws = wb.Sheets['Master - Final'];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true });
  const ci = aoa[0].findIndex((h) => /^date/i.test(String(h)));
  strs.forEach((v, i) => { aoa[i + 1][ci] = v; });
  wb.Sheets['Master - Final'] = XLSX.utils.aoa_to_sheet(aoa);
  return wb;
};
const NOW = Date.UTC(2026, 11, 4);
const clean2 = (wb, now) => LSA.cleanWorkbook(XLSX, wb, { fileName: 'x.xlsx', now: now || NOW });
const dts = (d) => d.records.map((r) => r.date).sort();
t('text dates are read as mm-dd-yyyy (11-06-2026 is 6 November)', () => {
  const d = clean2(withTextDates(['11-06-2026', '11-07-2026', '11-13-2026', '12-03-2026', '12-03-2026', '12-02-2026']));
  assert.ok(dts(d).every((x) => /^2026-1[12]-/.test(x)), dts(d).join()); assert.equal(d.latest, '2026-12-03'); assert.ok(dts(d).includes('2026-11-13'));
  assert.ok(!d.issues.some((i) => /^date-/.test(i.type)));
});
t('the reported case: a column typed day-first (06-11-2026 = 6 Nov) is read correctly and reported once', () => {
  const d = clean2(withTextDates(['06-11-2026', '07-11-2026', '13-11-2026', '03-12-2026', '03-12-2026', '02-12-2026']));
  assert.ok(dts(d).every((x) => /^2026-1[12]-/.test(x)), dts(d).join()); assert.equal(d.latest, '2026-12-03'); assert.ok(dts(d).includes('2026-11-07'));
  const w = d.issues.filter((i) => i.type === 'date-not-mmddyyyy'); assert.equal(w.length, 1); assert.match(w[0].msg, /day-first/);
});
t('a date that can only be day-first is still read correctly and reported', () => {
  const d = clean2(withTextDates(['11-06-2026', '11-07-2026', '13-11-2026', '12-03-2026', '12-03-2026', '12-02-2026']));
  assert.ok(dts(d).includes('2026-11-13')); assert.ok(d.issues.some((i) => i.type === 'date-not-mmddyyyy' && /13-11-2026/.test(i.msg) && /11-13-2026/.test(i.msg)));
});
t('a date far from the others that cannot be explained by a swap is flagged with its Excel row', () => {
  const d = clean2(withTextDates(['11-20-2026', '02-01-2026', '11-21-2026', '11-25-2026', '11-26-2026', '12-02-2026']));
  const o = d.issues.filter((i) => i.type === 'date-outlier'); assert.equal(o.length, 1); assert.match(o[0].msg, /02-01-2026/); assert.ok(o[0].row >= 2);
});
t('a swapped day/month that fits the survey period is corrected, counted and listed', () => {
  const d = clean2(withTextDates(['11-20-2026', '11-24-2026', '11-21-2026', '11-25-2026', '11-26-2026', '03-12-2026']));
  assert.ok(dts(d).includes('2026-12-03')); assert.ok(!dts(d).includes('2026-03-12')); assert.equal(d.fixes['date-swapped'], 1);
  const i = d.issues.find((x) => x.type === 'date-swapped'); assert.ok(i && /03-12-2026/.test(i.msg) && /12-03-2026/.test(i.msg));
});
t('the reported case: Nov 6 entered day-first (06-11-2026) is corrected and listed', () => {
  const d = clean2(withTextDates(['11-20-2026', '06-11-2026', '11-21-2026', '11-25-2026', '11-26-2026', '12-02-2026']));
  assert.ok(dts(d).includes('2026-11-06')); assert.ok(!dts(d).includes('2026-06-11')); assert.equal(d.fixes['date-swapped'], 1);
  assert.ok(!d.issues.some((i) => i.type === 'date-outlier'));
});
t('a swapped date is never corrected when the swap would not fit either', () => {
  const d = clean2(withTextDates(['11-20-2026', '02-01-2026', '11-21-2026', '11-25-2026', '11-26-2026', '12-02-2026']));
  assert.ok(dts(d).includes('2026-02-01')); assert.ok(!d.fixes['date-swapped']); assert.ok(d.issues.some((i) => i.type === 'date-outlier'));
});
t('dates in the future are flagged', () => {
  const d = clean2(load('newformat.xlsx'), Date.UTC(2026, 10, 20));
  assert.ok(d.issues.some((i) => i.type === 'date-future' && /\d\d-\d\d-2026/.test(i.msg)));
});
t('real Excel date cells are unaffected', () => { const d = clean2(load('newformat.xlsx')); assert.ok(dts(d).includes('2026-11-30')); });
t('the cleaned Excel writes dates as mm-dd-yyyy', () => {
  const d = clean2(load('newformat.xlsx')); const wb = LSA.buildExport(XLSX, d);
  const vals = wb.SheetNames.flatMap((n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1 }).flat()).filter((v) => typeof v === 'string' && /^\d{2}-\d{2}-\d{4}$/.test(v));
  assert.ok(vals.length > 0); assert.ok(vals.includes('11-30-2026'));
});



console.log('political analysis: reported inclination, validation and analytical flags');
const pw = load('politics.xlsx');
const before = JSON.stringify(XLSX.utils.sheet_to_json(pw.Sheets['Master'], { header: 1, raw: true }));
const pd = LSA.cleanWorkbook(XLSX, pw, { fileName: 'politics.xlsx', now: Date.UTC(2026, 11, 4) });
const pa = LSA.politicalAnalysis(pd.records);
const C = (n) => pa.castes.find((c) => c.name === n);
const rows = (code) => pa.rows.filter((r) => r.code === code);
const grp = (code, caste) => pa.groups.find((g) => g.code === code && g.caste === caste);
t('classifier: one party named -> that party, reported only', () => { const k = LSA.classifyInclination('ಬಿಜೆಪಿ ಪರ'); assert.equal(k.cls, 'BJP'); assert.equal(k.how, 'single'); assert.equal(k.shares, null); });
t('classifier: several parties, no leader -> Multiple (never shared out)', () => { const k = LSA.classifyInclination('ಬಿಜೆಪಿ ಮತ್ತು ಕಾಂಗ್ರೆಸ್'); assert.equal(k.cls, 'MULTI'); assert.equal(k.shares, null); });
t('classifier: no party, blank and placeholder are different things', () => { assert.equal(LSA.classifyInclination('ಯಾರೋ ಗೊತ್ತಿಲ್ಲ ಮಾತು').cls, 'UNCLEAR'); assert.equal(LSA.classifyInclination('').cls, 'MISSING'); assert.equal(LSA.classifyInclination('Na').cls, 'MISSING'); });
t('classifier: stated percentages are used only when written', () => { const a = LSA.classifyInclination('40% ಬಿಜೆಪಿ, 60% ಕಾಂಗ್ರೆಸ್'); assert.equal(a.cls, 'INC'); assert.deepEqual(a.shares, { BJP: 40, INC: 60 }); assert.equal(LSA.classifyInclination('50% ಬಿಜೆಪಿ 50% ಕಾಂಗ್ರೆಸ್').cls, 'MULTI'); });
t('classifier: "25% BJP" is not called BJP-dominant', () => { const k = LSA.classifyInclination('ಕುರುಬರು 25% ಬಿಜೆಪಿ ಕಡೆ'); assert.equal(k.cls, 'UNCLEAR'); assert.ok(k.why); });
t('classifier: Congress misspelling and independent candidate', () => { assert.equal(LSA.classifyInclination('ಕಂಗ್ರೇಸ್ ಪರ').cls, 'INC'); assert.equal(LSA.classifyInclination('ಪಕ್ಷೇತರ').how, 'other-party'); });
t('original Excel is not changed by cleaning', () => { assert.equal(JSON.stringify(XLSX.utils.sheet_to_json(pw.Sheets['Master'], { header: 1, raw: true })), before); });
t('original wording kept exactly', () => { const k = pd.records.find((r) => r.hab === 'P2').castes.find((c) => c.name === 'Kuruba / Halumata'); assert.equal(k.leanText, 'ಬಿಜೆಪಿ ಆದರೆ ಯಾವುದೇ ಪಕ್ಷದ ಜೊತೆ ಗುರುತಿಸಿಕೊಂಡಿಲ್ಲ'); });
t('duplicate habitation submission is counted once', () => { assert.equal(pd.records.filter((r) => r.hab === 'P1').length, 1); assert.equal(C('Lingayat').habs, 8); assert.equal(pa.totals.entries, pa.castes.reduce((a, c) => a + c.habs, 0)); });
t('caste counts: valid, unclear, conflicting and missing are separate', () => { const m = C('Muslim'); assert.deepEqual([m.INC, m.BJP, m.MULTI, m.UNCLEAR, m.MISSING, m.CONFLICT], [2, 2, 1, 1, 1, 0]); assert.equal(m.valid, 5); assert.equal(m.habs, 7); const l = C('Lingayat'); assert.deepEqual([l.BJP, l.CONFLICT, l.valid], [7, 1, 7]); });
t('two slots naming one caste in a habitation that disagree = one conflicting entry, not two answers', () => { const e = pa.entries.find((x) => x.hab === 'Q3' && x.caste === 'Lingayat'); assert.equal(e.cls, 'CONFLICT'); assert.equal(rows('conflict').length, 1); });
t('all-one-party caste is flagged as single-party concentration, never described as unanimous', () => { const g = grp('single', 'Lingayat'); assert.ok(g); assert.match(g.action, /not unanimous support/); assert.equal(g.n, 7); });
t('a caste with one answer is not "single-party", but is insufficient coverage', () => { assert.equal(grp('single', 'Jain'), undefined); assert.ok(grp('coverage', 'Jain')); assert.equal(C('Jain').small, true); assert.ok(grp('single', 'Reddy') && grp('coverage', 'Reddy')); });
t('high concentration: 5 of 6 name one party', () => { const g = grp('high', 'Vokkaliga'); assert.ok(g); assert.match(g.note, /5 of 6/); assert.equal(grp('single', 'Vokkaliga'), undefined); });
t('conflicting responses across habitations', () => { assert.ok(grp('conflict', 'Muslim')); assert.equal(grp('conflict', 'Vokkaliga'), undefined); });
t('unclear, split, missing flags list the original response', () => { assert.equal(rows('unclear').length, pa.totals.unclear); assert.equal(rows('split').length, C('Muslim').MULTI + C('Kuruba / Halumata').MULTI); assert.equal(rows('missing').length, 1); assert.equal(rows('missing')[0].hab, 'P4'); assert.ok(rows('unclear').every((r) => r.text && r.action && r.ac && r.hab && r.caste)); });
t('review flag: decided from wording or percentages', () => { const hows = rows('review').map((r) => r.how).sort(); assert.ok(hows.includes('equal') && hows.includes('numeric')); assert.ok(rows('review').every((r) => r.note)); });
t('mismatch flag: negation, and a stated 25% called BJP', () => { const m = rows('mismatch'); assert.ok(m.some((r) => r.hab === 'P2' && r.caste === 'Kuruba / Halumata')); assert.ok(m.some((r) => r.hab === 'Q3' && r.caste === 'Kuruba / Halumata')); assert.ok(m.some((r) => r.hab === 'P1' && r.caste === 'Kuruba / Halumata')); });
t('habitation level is never Multiple: a party, or Unclear when exactly level / no evidence', () => { assert.ok(pd.records.every((r) => ['BJP', 'INC', 'JDS', 'UNCLEAR'].includes(r.polCat))); assert.equal(pd.records.find((r) => r.hab === 'P3').polCat, 'UNCLEAR'); assert.equal(pd.records.find((r) => r.hab === 'P2').polCat, 'BJP'); assert.equal(pd.records.find((r) => r.hab === 'P7').polCat, 'BJP'); assert.equal(pd.records.find((r) => r.hab === 'Q4').polCat, 'UNCLEAR'); });
t('habitation distribution: every habitation counted once, four categories, confidence adds up', () => { const h = pa.hab; assert.equal(h.recs, 11); assert.equal(h.BJP + h.INC + h.JDS + h.UNCLEAR, 11); assert.equal(h.MULTI, undefined); assert.equal(h.high + h.medium + h.low, h.BJP + h.INC + h.JDS); });
t('AC filter: the same classes, recomputed for one constituency', () => { const b = LSA.politicalAnalysis(pd.records.filter((r) => r.acNo === 2)); assert.equal(b.hab.recs, 4); assert.equal(b.castes.find((c) => c.name === 'Kuruba / Halumata').habs, 3); assert.equal(b.entries.filter((e) => e.acNo !== 2).length, 0); });
t('Politics and Data Quality use the same class for every answer', () => { const again = LSA.politicalAnalysis(JSON.parse(JSON.stringify(pd)).records); assert.deepEqual(again.entries.map((e) => e.cls), pa.entries.map((e) => e.cls)); assert.deepEqual(again.counts, pa.counts); });
t('saved datasets from before this change are classified on load', () => { const old = JSON.parse(JSON.stringify(pd)); old.records.forEach((r) => { delete r.polCat; r.castes.forEach((c) => { delete c.cls; delete c.how; }); }); LSA.enrichPolitics(old); assert.deepEqual(old.records.map((r) => r.polCat), pd.records.map((r) => r.polCat)); });
t('exports: caste summary and flag sheets keep the original text and have blank correction columns', () => {
  const wbx = LSA.buildExport(XLSX, JSON.parse(JSON.stringify(pd)));
  const flags = XLSX.utils.sheet_to_json(wbx.Sheets['Political Flags'], { header: 1 });
  assert.deepEqual(flags[0].slice(0, 8), ['Issue category', 'Affected records', 'AC No', 'AC Name', 'Habitation', 'Caste', 'Original response', 'Automated classification']);
  assert.ok(flags.flat().includes('ಬಿಜೆಪಿ ಆದರೆ ಯಾವುದೇ ಪಕ್ಷದ ಜೊತೆ ಗುರುತಿಸಿಕೊಂಡಿಲ್ಲ'));
  const head = XLSX.utils.sheet_to_json(wbx.Sheets['Cleaned Master'], { header: 1 })[0];
  assert.ok(!head.includes('Estimated BJP %') && head.includes('Concluded inclination (all four forms)') && head.includes('Confidence'));
});

console.log('conclusion from all four forms and influential castes');
const fake = (o) => ({ id: 'x', acNo: 1, ac: 'A', hab: 'H', castes: [], infl: [], hot: {}, parties: {}, cps: {}, ...o });
const conclude = (o) => { const r = fake(o); return LSA.concludeHab(r, LSA.entriesOf(r)); };
const withEnrich = (o) => { const r = fake(o); LSA.enrichPolitics({ records: [r] }); return r; };
t('all four forms pointing to one party gives that party with high confidence', () => {
  const r = withEnrich({ cps: { polScenario: 'BJP', localBody: 'BJP' }, parties: { bjpPos: '1st position', incPos: '2nd position' }, castes: [{ name: 'Lingayat', slot: 1, pct: 40, leanText: 'BJP' }], infl: [{ who: 'BJP', slot: 1, caste: 'Lingayat', phones: [], badPhones: [] }] });
  assert.equal(r.polCat, 'BJP'); assert.equal(r.conc.conf, 'high'); assert.equal(r.conc.agree, 4); assert.ok(r.conc.ev.length >= 5);
});
t('the political scenario and local body outweigh a caste answer', () => {
  const r = withEnrich({ cps: { polScenario: 'ಕಾಂಗ್ರೆಸ್', localBody: 'Congress' }, castes: [{ name: 'Lingayat', slot: 1, pct: 40, leanText: 'BJP' }] });
  assert.equal(r.polCat, 'INC'); assert.equal(r.conc.lbParty, 'INC'); assert.equal(r.conc.psParty, 'INC'); assert.equal(r.conc.total.INC, 5); assert.equal(r.conc.total.BJP, 1);
});
t('a tie is settled by the more important form (CPS before castes)', () => {
  const r = withEnrich({ cps: { localBody: 'BJP' }, castes: [{ name: 'Lingayat', slot: 1, pct: 40, leanText: 'INC' }, { name: 'Vokkaliga', slot: 2, pct: 30, leanText: 'INC' }] });
  assert.equal(r.conc.total.BJP, 2); assert.equal(r.conc.total.INC, 2); assert.equal(r.conc.tie, true); assert.equal(r.polCat, 'BJP'); assert.equal(r.conc.conf, 'low');
});
t('a tie left level by every form is settled by the larger caste share', () => {
  const r = withEnrich({ castes: [{ name: 'Lingayat', slot: 1, pct: 50, leanText: 'BJP' }, { name: 'Vokkaliga', slot: 2, pct: 20, leanText: 'JD(S)' }] });
  assert.equal(r.polCat, 'BJP'); assert.equal(r.conc.tieBy, 'caste share');
  const r2 = withEnrich({ castes: [{ name: 'Lingayat', slot: 1, pct: 20, leanText: 'BJP' }, { name: 'Vokkaliga', slot: 2, pct: 20, leanText: 'JD(S)' }] });
  assert.equal(r2.polCat, 'UNCLEAR');
});
t('no evidence in any form is Unclear with no confidence; one party in one form is low', () => {
  assert.equal(withEnrich({}).polCat, 'UNCLEAR'); assert.equal(withEnrich({}).conc.conf, 'none');
  assert.equal(withEnrich({ cps: { polScenario: 'BJP' } }).conc.conf, 'low');
});
t('three forms agreeing without a tie is high, two is medium', () => {
  assert.equal(withEnrich({ cps: { polScenario: 'BJP' }, parties: { bjpPos: '1st' }, castes: [{ name: 'Lingayat', slot: 1, pct: 40, leanText: 'BJP' }] }).conc.conf, 'high');
  assert.equal(withEnrich({ cps: { polScenario: 'BJP' }, parties: { bjpPos: '1st' } }).conc.conf, 'medium');
});
t('Multiple at caste level keeps the party names', () => {
  const r = withEnrich({ castes: [{ name: 'Muslim', slot: 1, pct: 30, leanText: 'BJP and INC both' }] });
  assert.equal(r.castes[0].cls, 'MULTI'); assert.deepEqual(r.castes[0].parties.slice().sort(), ['BJP', 'INC']);
  assert.equal(LSA.clsText('MULTI', r.castes[0].parties), 'Multiple parties (BJP + INC)');
  assert.equal(chk(d, 'Chikkapura', 'ST - Nayaka').parties.slice().sort().join(), 'BJP,JDS');
});
function chk(data, hab, caste) { return data.records.find((r) => r.hab === hab).castes.find((c) => c.name === caste); }
t('influential castes under a party settle a caste whose answer names several parties', () => {
  const r = withEnrich({ parties: { incCastes: 'Muslim' }, castes: [{ name: 'Muslim', slot: 1, pct: 30, leanText: 'BJP and INC both' }] });
  assert.equal(r.castes[0].cls, 'INC'); assert.match(r.castes[0].src, /influential/); assert.equal(r.castes[0].how, 'resolved');
});
t('influential castes give a leaning to a caste with no usable answer; the original answer is kept', () => {
  const r = withEnrich({ parties: { jdsCastes: 'Vokkaliga' }, castes: [{ name: 'Vokkaliga', slot: 1, pct: 30, leanText: '' }] });
  assert.equal(r.castes[0].cls, 'JDS'); assert.equal(r.castes[0].ans, 'MISSING'); assert.equal(r.castes[0].src, 'influential-castes column only');
  assert.equal(r.castes[0].leanText, '');
});
t('a caste answer that disagrees with the influential-castes column is flagged, not overwritten', () => {
  const r = withEnrich({ parties: { incCastes: 'Lingayat' }, castes: [{ name: 'Lingayat', slot: 1, pct: 40, leanText: 'BJP' }] });
  assert.equal(r.castes[0].cls, 'BJP'); assert.match(r.castes[0].why, /influential castes of INC/);
});
t('Kannada party names and ordinals are understood (ಕಾಂಗ್ರೆಸ್, 2nd)', () => {
  assert.equal(LSA.classifyInclination('ಕಾಂಗ್ರೆಸ್').cls, 'INC');
  const c = conclude({ parties: { jdsPos: '2nd position' } }); assert.equal(c.total.JDS, 1);
});
t('enrichPolitics is idempotent and ignores stale saved fields', () => {
  const r = withEnrich({ cps: { polScenario: 'BJP' }, castes: [{ name: 'Lingayat', slot: 1, pct: 40, leanText: 'BJP' }] }); const a = JSON.stringify(r.conc);
  r.polCat = 'INC'; LSA.enrichPolitics({ records: [r] }); assert.equal(JSON.stringify(r.conc), a); assert.equal(r.polCat, 'BJP');
});
t('export carries the conclusion, confidence, points and the local body / standing party', () => {
  const wbx = LSA.buildExport(XLSX, JSON.parse(JSON.stringify(pd))); const rows = XLSX.utils.sheet_to_json(wbx.Sheets['Cleaned Master']);
  const p2 = rows.find((r) => r['Habitation'] === 'P2'); assert.equal(p2['Concluded inclination (all four forms)'], 'BJP'); assert.ok(['High', 'Medium', 'Low', 'high', 'medium', 'low'].includes(p2['Confidence']));
  assert.ok('Local body leans' in p2 && 'Political standing leans' in p2 && 'BJP points' in p2);
});
console.log('reading the party out of the written local-body and political-standing text');
const LP = (x) => LSA.leadParty(x);
t('"traditionally BJP, but vote INC" reads as INC (the Hirekerur case)', () => { assert.equal(LP("Even though Lingayat votes are high in the town, an inclination toward BJP is traditional, but people now vote for INC.").party, 'INC'); });
t('earlier party / present party: the present one wins, in English and Kannada', () => {
  assert.equal(LP('Earlier it was BJP, but now INC is leading').party, 'INC');
  assert.equal(LP('INC was previously dominant in this area, but now people lean towards the BJP.').party, 'BJP');
  assert.equal(LP('ಹಿಂದೆ ಕಾಂಗ್ರೆಸ್ ಇತ್ತು ಆದರೆ ಈಗ ಬಿಜೆಪಿ ಪರ ಒಲವು ಇದೆ').party, 'BJP');
});
t('a weak or setback party is not the one favoured', () => { assert.equal(LP('BJP is strong, INC is weak').party, 'BJP'); assert.equal(LP('Setback for INC last time. Inclination is toward BJP this time as well.').party, 'BJP'); });
t('stated shares decide when parties are named together', () => { assert.equal(LP('There is around 60% inclination toward Congress and around 40% inclination toward BJP.').party, 'INC'); });
t('the real Hirekerur wording (Kannada: BJP-voting Lingayats, but INC favoured, "even though") reads as INC', () => { assert.equal(LP('ಪಟ್ಟಣದಲ್ಲಿ ಲಿಂಗಾಯತ ಮತಗಳು ಹೆಚ್ಚಿದ್ದರೂ,ಕಾಂಗ್ರೆಸ್ ಪರವಾದ ಒಲವು ಕಂಡುಬರುತ್ತಿದೆ.ಲಿಂಗಾಯತರು ಬಿಜೆಪಿ ಮತವಾಗಿದ್ದರೂ,ಕಾಂಗ್ರೆಸ್ ಗೆ ಮತಹಾಕುತ್ತಾರೆ. ಇಲ್ಲಿ ಪಕ್ಷಕ್ಕಿಂತ ವ್ಯಕ್ತಿಯನ್ನು ಹೆಚ್ಚು ಆಧ್ಯತೆ ನೀಡಿರುವುದು ಕಾಂಗ್ರೆಸ್ ಗೆ ಶಕ್ತಿತಂದಿದೆ.').party, 'INC'); });
t('"edge over X" favours the other party; "50-40-10 respectively" follows the order named', () => {
  assert.equal(LP('The BJP has established dominance and holds an edge over the INC. However, there is stiff competition from the INC. Overall, sentiment leans towards the BJP.').party, 'BJP');
  assert.equal(LP('The current picture is 50-40-10 respectively to the INC, BJP and JD(S).').party, 'INC');
});
t('a true tie stays level and keeps both party names, never "no party"', () => {
  for (const x of ['BJP and INC have equal strength', 'public inclination is 50% toward BJP and 50% toward INC', 'ಬಿಜೆಪಿ ಮತ್ತು ಕಾಂಗ್ರೆಸ್ ಸಮಬಲ', 'People lean towards both BJP and INC']) { const r = LP(x); assert.equal(r.party, ''); assert.equal(r.how, 'level'); assert.deepEqual(r.parties.slice().sort(), ['BJP', 'INC']); assert.ok(r.why); }
});
t('negated and party-free texts are labelled as such', () => { assert.equal(LP('No BJP presence here').how, 'negated'); assert.equal(LP('Local body has no regular income and depends on grants').how, 'none'); assert.equal(LP('').how, 'blank'); });
t('the conclusion now carries the parties named and the reason', () => {
  const x = LSA.concludeHab({ cps: { polScenario: 'Earlier it was BJP, but now INC is leading', localBody: 'BJP and INC have equal strength' }, castes: [], hot: {} }, []);
  assert.equal(x.psParty, 'INC'); assert.equal(x.lbParty, ''); assert.deepEqual(x.lbParties.slice().sort(), ['BJP', 'INC']); assert.ok(x.psWhy && x.lbWhy);
});

console.log('manual review through the workbook (Political Review sheet)');
const rd = LSA.cleanWorkbook(XLSX, load('politics_review.xlsx'), { fileName: 'politics_review.xlsx', now: Date.UTC(2026, 11, 4) });
const ra = LSA.politicalAnalysis(rd.records);
t('a reviewer correction is applied, kept beside the automatic class and the original text', () => {
  const k = rd.records.find((r) => r.hab === 'P2').castes.find((c) => c.name === 'Kuruba / Halumata');
  assert.equal(k.cls, 'UNCLEAR'); assert.equal(k.ovr, true); assert.equal(k.cls0, 'BJP'); assert.equal(k.leanText, 'ಬಿಜೆಪಿ ಆದರೆ ಯಾವುದೇ ಪಕ್ಷದ ಜೊತೆ ಗುರುತಿಸಿಕೊಂಡಿಲ್ಲ'); assert.equal(k.note, 'Says neutral, not BJP');
  assert.equal(rd.fixes['political-reviewed'], 1); assert.equal(ra.totals.reviewed, 1);
});
t('reviewed answers are not flagged as mismatch/review again', () => { assert.ok(!ra.rows.some((r) => r.hab === 'P2' && r.caste === 'Kuruba / Halumata' && ['mismatch', 'review'].includes(r.code))); assert.ok(ra.rows.some((r) => r.hab === 'P2' && r.caste === 'Kuruba / Halumata' && r.code === 'unclear')); });
t('review rows that match nothing or use an unknown class are reported, not applied', () => { assert.equal(rd.issues.filter((i) => i.type === 'review-unmatched').length, 1); assert.equal(rd.issues.filter((i) => i.type === 'review-invalid').length, 1); assert.equal(rd.records.find((r) => r.hab === 'P3').castes.find((c) => c.name === 'Muslim').ovr, undefined); });
t('review sheet does not change the other results', () => { assert.deepEqual(ra.castes.map((c) => c.name + c.habs), pa.castes.map((c) => c.name + c.habs)); });
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
