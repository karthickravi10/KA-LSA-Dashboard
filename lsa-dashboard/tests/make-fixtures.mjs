// Builds synthetic LSA workbooks (Kannada + English, deliberately messy) for the tests.
// Usage: node tests/make-fixtures.mjs   ->  tests/fixtures/*.xlsx
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
const XLSX = require('../public/vendor/xlsx.full.min.js');
const out = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
mkdirSync(out, { recursive: true });

const D = (y, m, d) => new Date(y, m - 1, d); // local-time date, like Excel date cells

const MASTER_HEAD = ['Date', 'AC No', 'AC Name', 'Submitted by', 'Habitation',
  'Position of BJP', 'Political Leaders from the Habitation in BJP', 'Influential Castes in the Habitation from BJP', 'Remarks (BJP)',
  'Position of INC', 'Political Leaders from the Habitation in INC', 'Influential Castes in the Habitation from INC', 'Remarks INC',
  'Position of JD(S)', 'Political Leaders from the Habitation in JD(S)', 'Influential Castes in the Habitation from JD(S)', 'Remarks JD(S)',
  'Other Parties', 'Position of the party in the Habitation', 'Political Leaders from the Habitation in that party', 'Influential Castes in the Habitation from the party', 'Remarks Other Parties',
  'Famous Temples / Mathas', 'Famous Festivals', 'Famous Apolitical Individuals', 'Media Houses / Journalists', 'Influential Social Media', 'NGOs in the Habitation', 'Caste Associations', 'Labour Unions', 'Resident Welfare Associations',
  'Approximate Population', 'Which Taluk Panchayat', 'Which Zilla Panchayat', 'Which Hobli',
  'Major Administrative Issues', 'Current Scenario of Local Body', 'Current Political Scenario'];
const CASTE_HEAD = [];
for (let i = 1; i <= 5; i++) CASTE_HEAD.push(`Caste ${i} Name`, `Caste ${i} %`, `Caste ${i} Political Inclination`, `Caste ${i} Influencers`);
for (let i = 1; i <= 3; i++) CASTE_HEAD.push(`Sub-caste ${i} Name`, `Sub-caste ${i} %`, `Sub-caste ${i} Political Inclination`, `Sub-caste ${i} Influencers`);
// Real workbooks put the caste block right after "Caste 1 Name" is found, so the order here only has to be contiguous.
const HEAD = [...MASTER_HEAD.slice(0, 31), ...CASTE_HEAD, ...MASTER_HEAD.slice(31)];

function row(o) {
  const r = HEAD.map(() => null);
  Object.entries(o).forEach(([k, v]) => { const i = HEAD.indexOf(k); if (i < 0) throw new Error('bad header ' + k); r[i] = v; });
  return r;
}
const castes = (list) => { const o = {}; list.forEach((c, i) => { const n = i + 1; o[`Caste ${n} Name`] = c[0]; o[`Caste ${n} %`] = c[1]; o[`Caste ${n} Political Inclination`] = c[2]; o[`Caste ${n} Influencers`] = c[3] ?? null; }); return o; };

const TARGETS = [
  [1, 'Alpha (SC)', 'Hosahalli', 2400], [1, 'Alpha (SC)', 'Kudachi', 1800], [1, 'Alpha (SC)', 'Mallapura', 900],
  [2, 'Beta', 'Chikkapura', 3000], [2, 'Beta', 'Beta Nagar', 700],
  [3, 'Gamma', 'ಹೊಸಹಳ್ಳಿ', 1500], [3, 'Gamma', 'Gamma Pete', 600],
];

function workbook({ master, caste, parties, hotspot, cps, targets = TARGETS, omit = [], renameMasterHeader = null, dropTopVillage = false }) {
  const wb = XLSX.utils.book_new();
  const add = (name, aoa) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa, { cellDates: true }), name);
  const cat = (rows) => [['AC No', 'AC Name', 'Habitation', 'Submitted by'], ...rows.map(([ac, h]) => [ac, '', h, 'Staff'])];
  let head = HEAD.slice();
  if (renameMasterHeader) head = head.map((h) => (h === renameMasterHeader[0] ? renameMasterHeader[1] : h));
  if (!omit.includes('Master')) add('Master', [head, ...master]);
  if (!omit.includes('Copy of Master')) add('Copy of Master', [HEAD, ...master.slice(0, 1)]);
  if (!omit.includes('Top')) add('Top 30 Habitations', [['Top 30 habitations per AC (title row)'], ['Sl. No.', 'AC No', 'AC Name', dropTopVillage ? 'Place' : 'Village', 'Total Voters'], ...targets.map((t, i) => [i + 1, t[0], t[1], t[2], t[3]])]);
  if (!omit.includes('Caste')) add('Caste Demographics & Dynamics', cat(caste));
  if (!omit.includes('Parties')) add('Political Parties', cat(parties));
  if (!omit.includes('Hotspot')) add('Hotspot & Influencer Details', cat(hotspot));
  if (!omit.includes('CPS')) add('CPS & Admin Issues', cat(cps));
  return wb;
}

const R1 = row({
  Date: D(2026, 11, 30), 'AC No': 1, 'AC Name': 'Alpha', 'Submitted by': 'Staff A', Habitation: 'Hosahalli',
  ...castes([['ಲಿಂಗಾಯತ', 40, 'ಬಿಜೆಪಿ', 'ರಾಮಣ್ಣ 9876543210'], ['ಒಕ್ಕಲಿಗ', 35, 'ಜೆಡಿಎಸ್', 'Gowda 98450 12345 / 1234567'], ['ಮುಸ್ಲಿಂ', 25, 'Congress', null]]),
  'Position of BJP': 'ಬಲವಾಗಿದೆ', 'Remarks (BJP)': 'Na', 'Position of INC': 'ಇಲ್ಲ', 'Approximate Population': 1200, 'Which Taluk Panchayat': 'ಹೊಸದುರ್ಗ', 'Which Zilla Panchayat': 'ಚಿತ್ರದುರ್ಗ',
  'Famous Temples / Mathas': 'ಆಂಜನೇಯ ದೇವಸ್ಥಾನ', 'Major Administrative Issues': 'ರಸ್ತೆ ಮತ್ತು ಕುಡಿಯುವ ನೀರಿನ ಸಮಸ್ಯೆ', 'Current Scenario of Local Body': 'ಚರಂಡಿ ಇಲ್ಲ', 'Current Political Scenario': 'BJP ಬಲ',
});
const R2 = row({
  Date: D(2026, 11, 30), 'AC No': 1, 'AC Name': 'Alpha (SC)', 'Submitted by': 'Staff A', Habitation: 'Kudachii',
  ...castes([['Lingayat', 0.5, 'more BJP, less INC'], ['Kuruba / Halumata', 0.3, 'Congress'], ['SC - Left', 0.2, 'ಕಾಂಗ್ರೆಸ್']]),
  'Position of BJP': 'Medium', 'Position of INC': 'Medium', 'Approximate Population': '950', 'Major Administrative Issues': 'ಶಾಲೆ ಮತ್ತು ಆಸ್ಪತ್ರೆ ಬೇಕು', 'Current Political Scenario': 'Close',
});
const R3 = row({ // later duplicate of Hosahalli with corrected percentages; blank population/issues are filled from R1
  Date: D(2026, 12, 1), 'AC No': 1, 'AC Name': 'Alpha (SC)', 'Submitted by': 'Staff A', Habitation: 'Hosahalli',
  ...castes([['ಲಿಂಗಾಯತ', 45, 'ಬಿಜೆಪಿ', 'ರಾಮಣ್ಣ 9876543210'], ['ಒಕ್ಕಲಿಗ', 30, 'ಜೆಡಿಎಸ್', 'Gowda 98450 12345 / 1234567'], ['ಮುಸ್ಲಿಂ', 25, 'ಕಾಂಗ್ರೆಸ್']]),
  'Position of BJP': 'ಬಲವಾಗಿದೆ', 'Position of INC': 'ದುರ್ಬಲ',
});
const R4 = row({
  Date: D(2026, 12, 1), 'AC No': 2, 'AC Name': 'Beta', 'Submitted by': 'Staff B', Habitation: 'Chikkapura',
  ...castes([['ಕುರುಬ', 60, 'ಕಾಂಗ್ರೆಸ್'], ['ಹೊಲೆಯ', D(2026, 5, 10), 'ಕಾಂಗ್ರೆಸ್'], ['ನಾಯಕ', 25, 'ಜೆಡಿಎಸ್/ಬಿಜೆಪಿ 50-50']]),
  'Position of BJP': 'Na', 'Remarks (BJP)': 'ಇಲ್ಲ', 'Approximate Population': 3000, 'Major Administrative Issues': 'ವಿದ್ಯುತ್ ಮತ್ತು ಬೀದಿ ದೀಪ, ಬಸ್ ಸೌಕರ್ಯ ಬೇಕು', 'Current Scenario of Local Body': 'ಉದ್ಯೋಗ ಇಲ್ಲ',
});
const R5 = row({
  Date: D(2026, 12, 1), 'AC No': 2, 'AC Name': 'Beta', 'Submitted by': 'Staff B', Habitation: 'Unknown Colony',
  ...castes([['Brahmin', 20, 'BJP'], ['Jain', 20, 'BJP']]), 'Approximate Population': 400, 'Major Administrative Issues': 'drinking water',
});
const R6 = row({
  Date: '11-29-2026', 'AC No': 3, 'AC Name': 'Gamma', 'Submitted by': 'Staff C', Habitation: 'ಹೊಸಹಳ್ಳಿ',
  'Approximate Population': 'approx 500', 'Famous Festivals': 'ದಸರಾ',
});

const caste1 = [[1, 'Hosahalli'], [1, 'Kudachi'], [1, 'Hosahalli'], [2, 'Chikkapura'], [1, 'Mallapura']];
const parties1 = [[1, 'Hosahalli'], [1, 'Kudachi'], [2, 'Chikkapura']];
const hotspot1 = [[1, 'Hosahalli'], [1, 'Kudachii'], [2, 'Chikkapura']];
const cps1 = [[1, 'Hosahalli'], [1, 'Kudachi'], [2, 'Chikkapura']];

const save = (name, wb) => { writeFileSync(join(out, name), XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', cellDates: true })); };
const base = { master: [R1, R2, R3, R4, R5, R6], caste: caste1, parties: parties1, hotspot: hotspot1, cps: cps1 };

save('good.xlsx', workbook(base));
// Day 2: a new habitation submitted + earlier one now fully covered
const R7 = row({
  Date: D(2026, 12, 2), 'AC No': 1, 'AC Name': 'Alpha (SC)', 'Submitted by': 'Staff A', Habitation: 'Mallapura',
  ...castes([['Lingayat', 55, 'BJP'], ['Vokkaliga', 45, 'JD(S)']]), 'Approximate Population': 700, 'Major Administrative Issues': 'ಕೆರೆ ನೀರಾವರಿ ಬೇಕು',
});
save('good_day2.xlsx', workbook({ ...base, master: [R1, R2, R3, R4, R5, R6, R7], caste: [...caste1], parties: [...parties1, [1, 'Mallapura']], hotspot: [...hotspot1, [1, 'Mallapura']], cps: [...cps1, [1, 'Mallapura']] }));

// New format (2026-12): "Master - Final" + hidden "Master Old" + Top 30 sheet with 1/0 section flags, no separate section sheets.
function newFormat({ master, flags, masterName = 'Master - Final', withOld = true }) {
  const wb = XLSX.utils.book_new();
  const add = (name, aoa) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa, { cellDates: true }), name);
  add('Summary', [['Summary'], ['AC', 'Done']]);
  add(masterName, [HEAD, ...master]);
  add('Top 30 Habitations', [['Top 30 habitations per AC'], ['Sl. No.', 'AC No', 'AC Name', 'Village', 'Total Voters',
    'Caste Demographics & Dynamics', 'Political Parties', 'Hotspot & Influencer Details', 'CPS & Admin Issues', 'Task Status'],
    ...TARGETS.map((t, i) => [i + 1, t[0], t[1], t[2], t[3], ...flags[i], null])]);
  if (withOld) add('Master Old', [HEAD, ...master.slice(0, 1)]);
  if (withOld) wb.Workbook = { Sheets: wb.SheetNames.map((n) => ({ name: n, Hidden: n === 'Master Old' ? 1 : 0 })) };
  return wb;
}
// order follows TARGETS: Hosahalli, Kudachi, Mallapura, Chikkapura, Beta Nagar, ಹೊಸಹಳ್ಳಿ, Gamma Pete
const FLAGS = [[1, 1, 1, 1], [1, 1, 1, 0], [1, 1, 1, 1], [1, 0, 0, 1], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
save('newformat.xlsx', newFormat({ master: [R1, R2, R3, R4, R5, R6], flags: FLAGS }));
save('newformat_nomaster.xlsx', (() => { const w = newFormat({ master: [R1], flags: FLAGS, masterName: 'Something else' }); return w; })());
// Political analysis fixture: controlled answers so every check can be asserted exactly.
{
  const PT = [[1, 'Alpha', 'P1', 900], [1, 'Alpha', 'P2', 900], [1, 'Alpha', 'P3', 900], [1, 'Alpha', 'P4', 900], [1, 'Alpha', 'P5', 900], [1, 'Alpha', 'P6', 900], [1, 'Alpha', 'P7', 900],
    [2, 'Beta', 'Q1', 900], [2, 'Beta', 'Q2', 900], [2, 'Beta', 'Q3', 900], [2, 'Beta', 'Q4', 900]];
  const pr = (ac, an, hab, date, list) => row({ Date: date, 'AC No': ac, 'AC Name': an, 'Submitted by': 'Staff ' + an, Habitation: hab, 'Approximate Population': 1000, ...castes(list.map((c) => [c[0], 20, c[1], null])) });
  const rows = [
    pr(1, 'Alpha', 'P1', D(2026, 11, 30), [['Lingayat', 'ಬಿಜೆಪಿ'], ['Vokkaliga', 'ಜೆಡಿಎಸ್'], ['Muslim', 'ಕಾಂಗ್ರೆಸ್'], ['Reddy', 'ಬಿಜೆಪಿ'], ['Kuruba / Halumata', 'ಪಕ್ಷೇತರ']]),
    pr(1, 'Alpha', 'P1', D(2026, 12, 1), [['Lingayat', 'ಬಿಜೆಪಿ'], ['Vokkaliga', 'ಜೆಡಿಎಸ್'], ['Muslim', 'ಕಾಂಗ್ರೆಸ್'], ['Reddy', 'ಬಿಜೆಪಿ'], ['Kuruba / Halumata', 'ಪಕ್ಷೇತರ']]),
    pr(1, 'Alpha', 'P2', D(2026, 11, 30), [['Lingayat', 'ಬಿಜೆಪಿ'], ['Vokkaliga', 'ಜೆಡಿಎಸ್'], ['Muslim', 'ಕಾಂಗ್ರೆಸ್ ಮತ್ತು ಬಿಜೆಪಿ ಸಮಾನ'], ['Kuruba / Halumata', 'ಬಿಜೆಪಿ ಆದರೆ ಯಾವುದೇ ಪಕ್ಷದ ಜೊತೆ ಗುರುತಿಸಿಕೊಂಡಿಲ್ಲ']]),
    pr(1, 'Alpha', 'P3', D(2026, 11, 30), [['Lingayat', 'ಬಿಜೆಪಿ'], ['Vokkaliga', 'ಜೆಡಿಎಸ್'], ['Muslim', 'ಸ್ಥಳೀಯ ನಾಯಕರ ಮಾತು ಕೇಳುತ್ತಾರೆ']]),
    pr(1, 'Alpha', 'P4', D(2026, 11, 30), [['Lingayat', 'ಬಿಜೆಪಿ'], ['Vokkaliga', 'ಜೆಡಿಎಸ್'], ['Muslim', null]]),
    pr(1, 'Alpha', 'P5', D(2026, 11, 30), [['Lingayat', 'ಬಿಜೆಪಿ'], ['Vokkaliga', 'ಜೆಡಿಎಸ್'], ['Muslim', 'ಕಾಂಗ್ರೆಸ್']]),
    pr(1, 'Alpha', 'P6', D(2026, 11, 30), [['Lingayat', 'ಬಿಜೆಪಿ'], ['Vokkaliga', 'ಕಾಂಗ್ರೆಸ್']]),
    pr(1, 'Alpha', 'P7', D(2026, 11, 30), [['Lingayat', 'ಬಿಜೆಪಿ'], ['Reddy', 'ಬಿಜೆಪಿ'], ['Jain', 'ಬಿಜೆಪಿ']]),
    pr(2, 'Beta', 'Q1', D(2026, 11, 30), [['Muslim', 'BJP'], ['Kuruba / Halumata', '50% ಬಿಜೆಪಿ 50% ಕಾಂಗ್ರೆಸ್']]),
    pr(2, 'Beta', 'Q2', D(2026, 11, 30), [['Muslim', 'BJP'], ['Kuruba / Halumata', '60% ಕಾಂಗ್ರೆಸ್, 40% ಬಿಜೆಪಿ']]),
    pr(2, 'Beta', 'Q3', D(2026, 11, 30), [['Lingayat', 'ಬಿಜೆಪಿ'], ['Panchamasali', 'ಕಾಂಗ್ರೆಸ್'], ['Kuruba / Halumata', '25% ಬಿಜೆಪಿ']]),
    pr(2, 'Beta', 'Q4', D(2026, 11, 30), []),
  ];
  const lists = (hs) => hs.map(([ac, h]) => [ac, h]);
  const w = workbook({ master: rows, caste: lists(PT.map((t) => [t[0], t[2]])), parties: [], hotspot: [], cps: [], targets: PT });
  save('politics.xlsx', w);
  const w2 = workbook({ master: rows, caste: lists(PT.map((t) => [t[0], t[2]])), parties: [], hotspot: [], cps: [], targets: PT });
  XLSX.utils.book_append_sheet(w2, XLSX.utils.aoa_to_sheet([
    ['AC No', 'Habitation', 'Caste', 'Corrected classification', 'Reviewer note'],
    [1, 'P2', 'Kuruba', 'Unclear', 'Says neutral, not BJP'],
    [1, 'Nowhere', 'Kuruba', 'BJP', 'no such habitation'],
    [1, 'P3', 'Muslim', 'Maybe', 'not a class'],
  ]), 'Political Review');
  save('politics_review.xlsx', w2);
}
// Bad uploads
save('missing_sheets.xlsx', workbook({ ...base, omit: ['Parties', 'CPS'] }));
save('missing_master.xlsx', workbook({ ...base, omit: ['Master'] }));
save('renamed_columns.xlsx', workbook({ ...base, renameMasterHeader: ['Habitation', 'Village name'] }));
save('no_village_header.xlsx', workbook({ ...base, dropTopVillage: true }));
save('wrong_workbook.xlsx', workbook({ ...base, targets: [[7, 'Other AC', 'Elsewhere', 100]] }));
writeFileSync(join(out, 'not_excel.xlsx'), 'this is plain text, not a workbook');
console.log('fixtures written to', out);
