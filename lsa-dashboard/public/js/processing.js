/* LSA habitation survey: cleaning pipeline. Runs in the browser on upload (and in Node for tests). */
(function (root) {
  'use strict';

  // ---------- text helpers ----------
  const ZW = /[​﻿⁠ ]/g;
  const PLACEHOLDER = /^(na|n\/a|n\.a\.?|no|noo|nil|none|null|nothing|not known|not available|unknown|-+|_+|\.+|\?+|0|x+)$/i;
  const KN_NONE = /(ಇಲ್ಲ|ಇಲ್ಲಾ|ಇರುವುದಿಲ್ಲ|ತಿಳಿದಿಲ್ಲ|ಗೊತ್ತಿಲ್ಲ|ಯಾರು ಇಲ್ಲ|ಯಾರೂ ಇಲ್ಲ)[\s.,]*$/;

  function clean(v) {
    if (v === null || v === undefined) return '';
    if (v instanceof Date) return '';
    let s = String(v).normalize('NFC').replace(ZW, ' ').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
    s = s.replace(/^[\s,;:.\-_/|]+|[\s,;:\-_/|]+$/g, '').trim();
    return s;
  }
  function isPlaceholder(s) {
    if (!s) return true;
    if (PLACEHOLDER.test(s)) return true;
    if (s.length <= 26 && KN_NONE.test(s)) return true;
    return false;
  }
  // returns {v, cleared} v='' when empty or placeholder
  function text(v) {
    const s = clean(v);
    if (!s) return { v: '', cleared: false };
    if (isPlaceholder(s)) return { v: '', cleared: true };
    return { v: s, cleared: false };
  }
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9ಀ-೿]+/g, '');
  const keyHab = (s) => clean(s).toLowerCase().replace(/\s+/g, ' ');

  // ---------- parties ----------
  const RX = {
    BJP: /ಬಿಜೆಪಿ|ಭಾಜಪ|bjp|b\.j\.p/i,
    INC: /ಕಾಂಗ್ರೆಸ್|ಕಾಂಗ್ರೇಸ್|ಕಾಂಗ್ರೆಸ|ಕಾಂಗ್ರೆ|congress|\binc\b|\bcong\b/i,
    JDS: /ಜೆಡಿಎಸ್|ಜೆಡಿ\(ಎಸ್\)|ಜನತಾ ?ದಳ|\bjd\(?s\)?\b|\bjds\b|\bjd s\b/i,
  };
  const CUE = /ಹೆಚ್ಚು|ಹೆಚ್ಚಿನ|ಹೆಚ್ಚಿಗೆ|ಹೆಚ್ಚಿದೆ|ಮೇಲುಗೈ|ಬಹುತೇಕ|ಮುಖ್ಯವಾಗಿ|majority|more|mostly|mainly/gi;
  const EQUAL = /ಸಮಾನ|ಸಮ ಬಲ|ಸಮಬಲ|50\s*[-–:]\s*50|equal|half/i;

  function partiesIn(s) {
    const out = [];
    for (const k of ['BJP', 'INC', 'JDS']) if (RX[k].test(s)) out.push(k);
    return out;
  }
  // classify free-text political inclination into BJP / INC / JDS / SPLIT / '' (unclear)
  function classifyLean(raw) {
    const s = clean(raw);
    if (!s || isPlaceholder(s)) return { lean: '', parties: [] };
    const parties = partiesIn(s);
    if (parties.length === 0) return { lean: '', parties: [] };
    if (parties.length === 1) return { lean: parties[0], parties };
    if (EQUAL.test(s)) return { lean: 'SPLIT', parties };
    // look for a "more/most" cue followed (within 30 chars) or preceded by one party mention
    const hits = new Set();
    let m;
    CUE.lastIndex = 0;
    while ((m = CUE.exec(s))) {
      const after = s.slice(m.index, m.index + 34);
      const before = s.slice(Math.max(0, m.index - 24), m.index + m[0].length);
      let found = null, pos = 1e9;
      for (const k of parties) {
        const mm = RX[k].exec(after);
        if (mm && mm.index < pos) { pos = mm.index; found = k; }
      }
      if (!found) for (const k of parties) if (RX[k].test(before)) found = k;
      if (found) hits.add(found);
    }
    if (hits.size === 1) return { lean: [...hits][0], parties, lead: true };
    return { lean: 'SPLIT', parties };
  }

  // ---------- castes ----------
  const CASTE_MAP = [
    [/ಲಿಂಗಾಯತ|lingayat|veerashaiva|panchamasali|ಪಂಚಮಸಾಲಿ|banajiga|ಬಣಜಿಗ|ದೀಕ್ಷ/i, 'Lingayat'],
    [/ಒಕ್ಕಲಿಗ|vokkaliga|okkaliga|gowda caste/i, 'Vokkaliga'],
    [/ಕುರುಬ|kuruba|halumata|ಹಾಲುಮತ|ಒಡೆಯರ್/i, 'Kuruba / Halumata'],
    [/ಮುಸ್ಲಿಂ|ಮುಸ್ಲಿಮ್|ಮಸ್ಲಿಮ್|muslim|islam/i, 'Muslim'],
    [/ಬ್ರಾಹ್ಮಣ|brahmin|brahmana/i, 'Brahmin'],
    [/ಕ್ರಿಶ್ಚಿಯನ್|christian/i, 'Christian'],
    [/ಜೈನ|jain/i, 'Jain'],
    [/ಲಂಬಾಣಿ|lambani|banjara|ಬಂಜಾರ/i, 'SC - Lambani'],
    [/ಭೋವಿ|bhovi|bovi/i, 'SC - Bhovi'],
    [/sc\s*[-–]?\s*(left|ಎಡ)|ಹೊಲೆಯ|ಮಾದಿಗ(?!.*ಬಲ)|holeya|holeyar|madiga|ಮಾದರ/i, 'SC - Left'],
    [/sc\s*[-–]?\s*(right|ಬಲ)|ಬಲಗೈ/i, 'SC - Right'],
    [/ನಾಯಕ|valmiki|ವಾಲ್ಮೀಕಿ|nayaka|nayak\b|\bst\b|ಬೇಡ/i, 'ST - Nayaka'],
    [/ಎಡಿಗ|ಈಡಿಗ|ediga|billava|ಬಿಲ್ಲವ|namdhari|namadhari|ನಾಮಧಾರಿ|poojari|ಪೂಜಾರಿ/i, 'Ediga / Billava / Namdhari Naik'],
    [/ಬಂಟ|bunt|nadava|ನಾಡವ/i, 'Bunt / Nadava'],
    [/ಯಾದವ|ಗೊಲ್ಲ|golla|yadava/i, 'Yadava / Golla'],
    [/ಮರಾಠ|maratha|marata|marati/i, 'Maratha'],
    [/ರೆಡ್ಡಿ|reddy/i, 'Reddy'],
    [/ಉಪ್ಪಾರ|uppara|uppar/i, 'Uppara'],
    [/ಗಾಣಿಗ|ganiga/i, 'Ganiga'],
    [/ಕೋಳಿ|ಕಬ್ಬಲಿಗ|koli|kabbaliga|ಅಂಬಿಗ|ambiga|ಬೆಸ್ತ|besta|ಗಂಗಾಮತ/i, 'Koli / Kabbaliga'],
    [/ಮಡಿವಾಳ|madivala|dhobi/i, 'Madivala'],
    [/ತಿಗಳ|tigala/i, 'Tigala'],
    [/ಆಚಾರ|ಆಚರ|vishwakarma|ವಿಶ್ವಕರ್ಮ/i, 'Vishwakarma'],
  ];
  function canonCaste(raw) {
    const t = text(raw);
    if (!t.v) return { name: '', cleared: t.cleared, known: false };
    for (const [rx, name] of CASTE_MAP) if (rx.test(t.v)) return { name, cleared: false, known: true };
    return { name: t.v, cleared: false, known: false };
  }

  // ---------- numbers ----------
  // returns {v:number|null, fix:string|null}
  function pct(raw) {
    if (raw === null || raw === undefined || raw === '') return { v: null, fix: null };
    if (raw instanceof Date) return { v: null, fix: 'date-as-percentage' };
    let n = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/[%\s]/g, '').replace(',', '.'));
    if (!isFinite(n)) return { v: null, fix: String(raw).trim() && !isPlaceholder(clean(raw)) ? 'unreadable-percentage' : null };
    if (n > 100) return { v: null, fix: 'date-as-percentage' }; // Excel turned "5-10" style entries into a date serial
    if (n > 0 && n <= 1) return { v: Math.round(n * 1000) / 10, fix: 'fraction-to-percent' };
    return { v: n, fix: null };
  }
  function num(raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    const n = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/[,\s]/g, ''));
    return isFinite(n) ? n : null;
  }
  // Dates typed as text can be day-first (06-11-2026 = 6 Nov) or month-first (= 11 Jun). Cells that are real Excel dates are never ambiguous.
  const DATE_RX = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[ T,].*)?$/;
  function toISO(v, order) {
    if (v instanceof Date && !isNaN(v)) {
      const d = new Date(v.getTime() + 12 * 3600e3); // guard against tz shift on whole-day values
      return d.toISOString().slice(0, 10);
    }
    if (typeof v === 'number' && v > 30000 && v < 80000) return toISO(new Date(Math.round((v - 25569) * 86400000)));
    if (typeof v === 'string') {
      const m = v.trim().match(DATE_RX);
      if (m) {
        const x = +m[1], y = +m[2];
        const dayFirst = x > 12 ? true : y > 12 ? false : order === 'dmy';   // a part above 12 settles it for that value
        const d = dayFirst ? x : y, mo = dayFirst ? y : x;
        if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
        return `${m[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
      const d = new Date(v);
      if (!isNaN(d)) return toISO(d);
    }
    return '';
  }
  // Decide day-first or month-first for a whole column of text dates, from the values themselves (any 13-31 part settles it),
  // then plausibility (no dates in the future, a compact survey period), then the header hint ("dd-mm-yyyy" / "mm-dd-yyyy").
  function detectDateOrder(vals, header, now) {
    const t = [];
    vals.forEach((v) => { if (typeof v === 'string') { const m = v.trim().match(DATE_RX); if (m) t.push([+m[1], +m[2], +m[3]]); } });
    const h = String(header || '');
    const hint = /\bdd\W*mm\b/i.test(h) ? 'dmy' : /\bmm\W*dd\b/i.test(h) ? 'mdy' : null;
    if (!t.length) return { order: hint || 'mdy', basis: 'none', count: 0 };
    const dmyProof = t.filter((x) => x[0] > 12).length, mdyProof = t.filter((x) => x[1] > 12).length;
    if (dmyProof && !mdyProof) return { order: 'dmy', basis: 'values', count: t.length };
    if (mdyProof && !dmyProof) return { order: 'mdy', basis: 'values', count: t.length };
    if (dmyProof && mdyProof) return { order: dmyProof >= mdyProof ? 'dmy' : 'mdy', basis: 'mixed', count: t.length };
    const lim = (now || Date.now()) + 36 * 3600e3;
    const score = (o) => { let fut = 0, lo = Infinity, hi = -Infinity; t.forEach((x) => { const d = o === 'dmy' ? x[0] : x[1], mo = o === 'dmy' ? x[1] : x[0], ts = Date.UTC(x[2], mo - 1, d); if (ts > lim) fut++; lo = Math.min(lo, ts); hi = Math.max(hi, ts); }); return { fut, span: (hi - lo) / 864e5 }; };
    const a = score('dmy'), b = score('mdy');
    if (a.fut !== b.fut) return { order: a.fut < b.fut ? 'dmy' : 'mdy', basis: 'plausibility', count: t.length };
    const lo = Math.min(a.span, b.span), hi = Math.max(a.span, b.span);
    if (hi - lo > 45 && hi > lo * 3) return { order: a.span < b.span ? 'dmy' : 'mdy', basis: 'plausibility', count: t.length };
    return { order: hint || 'mdy', basis: hint ? 'header' : 'default', count: t.length };
  }

  // ---------- phones ----------
  function phones(s) {
    const valid = [], invalid = [];
    const rx = /(?:\+?91[\s-]*)?\d[\d\s-]{4,}\d/g;
    let m;
    while ((m = rx.exec(s || ''))) {
      let d = m[0].replace(/\D/g, '');
      if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
      if (d.length === 10 && /^[6-9]/.test(d)) valid.push(d);
      else if (d.length >= 6) invalid.push(d);
    }
    return { valid: [...new Set(valid)], invalid };
  }
  function stripPhones(s) {
    return clean((s || '').replace(/(?:\+?91[\s-]*)?\d[\d\s-]{4,}\d/g, ' ').replace(/\s[/,]\s*$/, ''));
  }

  // ---------- issue themes ----------
  const THEMES = [
    ['Roads', /ರಸ್ತೆ|road/i],
    ['Drinking water', /ಕುಡಿಯುವ ನೀರು|ನೀರಿನ|ನೀರು|water/i],
    ['Drainage & sanitation', /ಚರಂಡಿ|ಒಳಚರಂಡಿ|ಶೌಚಾಲಯ|ಸ್ವಚ್ಛ|ಕಸ|drain|sanitation|toilet|garbage/i],
    ['Health', /ಆರೋಗ್ಯ|ಆಸ್ಪತ್ರೆ|ವೈದ್ಯ|hospital|health|phc/i],
    ['Schools & education', /ಶಾಲೆ|ಕಾಲೇಜು|ಶಿಕ್ಷಣ|ಶಿಕ್ಷಕ|school|college|education/i],
    ['Electricity & street lights', /ವಿದ್ಯುತ್|ಬೀದಿ ?ದೀಪ|ಕರೆಂಟ್|electric|power|street ?light/i],
    ['Jobs & livelihood', /ಉದ್ಯೋಗ|ಕೆಲಸ|ವಲಸೆ|job|employment|migration/i],
    ['Farming & irrigation', /ನೀರಾವರಿ|ರೈತ|ಬೆಳೆ|ಕೆರೆ|ಕಾಲುವೆ|ಬೆಂಬಲ ಬೆಲೆ|irrigation|farmer|crop/i],
    ['Housing & land', /ವಸತಿ|ಮನೆ ?ಗಳು|ಹಕ್ಕುಪತ್ರ|ನಿವೇಶನ|housing|patta|site/i],
    ['Transport', /ಬಸ್|ಸಾರಿಗೆ|ಸಂಪರ್ಕ|bus|transport/i],
    ['Welfare schemes', /ಗ್ಯಾರಂಟಿ|ಪಿಂಚಣಿ|ಪಡಿತರ|ರೇಷನ್|ಗೃಹ ?ಲಕ್ಷ್ಮಿ|ration|pension|guarantee/i],
  ];
  function themesIn(s) {
    const out = [];
    for (const [n, rx] of THEMES) if (rx.test(s)) out.push(n);
    return out;
  }

  // ---------- sheet helpers ----------
  const SHEET_NAMES = {
    master: /^master$/i,
    caste: /^caste demographics/i,
    parties: /^political parties/i,
    hotspot: /^hotspot/i,
    cps: /^cps/i,
    top: /^top\s*\d+\s*habitations/i,
  };
  function findSheet(wb, key) {
    // NEW FORMAT: the master sheet may be called "Master - Final" (the hidden "Master Old" never matches)
    if (key === 'master') { const fin = wb.SheetNames.find((n) => /^master\s*[-\u2013\u2014]\s*final$/i.test(n.trim())); if (fin) return fin; }
    return wb.SheetNames.find((n) => SHEET_NAMES[key].test(n.trim()));
  }
  // The four survey sections, in the order used everywhere: key, short label, column header in "Top 30 Habitations"
  const SECTIONS = [['caste', 'Caste', 'Caste Demographics & Dynamics'], ['parties', 'Parties', 'Political Parties'], ['hotspot', 'Hotspots', 'Hotspot & Influencer Details'], ['cps', 'CPS & Admin', 'CPS & Admin Issues']];
  const isFlag = (v) => v === true || num(v) === 1;
  // does a cleaned record contain real (non-placeholder) answers for each section?
  function sectionPresence(r) {
    const any = (o) => Object.keys(o).some((k) => k !== 'themes' && k !== 'pop' && o[k] !== '' && o[k] != null);
    return { caste: r.castes.some((c) => !c.sub && c.name), parties: any(r.parties), hot: any(r.hot), cps: any(r.cps) || r.cps.pop != null };
  }
  function readAOA(XLSX, wb, name, headerTest) {
    if (!name) return { headers: [], rows: [] };
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false });
    let hi = aoa.findIndex(headerTest);
    if (hi < 0) hi = 0;
    return { headers: (aoa[hi] || []).map((h) => String(h == null ? '' : h)), rows: aoa.slice(hi + 1).map((r, i) => ({ r, line: 0 })), hi, aoa };
  }
  function colFinder(headers) {
    const nh = headers.map(norm);
    return function (label, exact) {
      const nl = norm(label);
      let i = nh.findIndex((h) => h === nl);
      if (i < 0 && !exact) i = nh.findIndex((h) => h && h.startsWith(nl));
      return i;
    };
  }
  const isRowHeader = (r) => r && r.some((c) => typeof c === 'string' && /^ac\s*no/i.test(c.trim()));

  // ---------- main ----------
  function cleanWorkbook(XLSX, wb, opts) {
    opts = opts || {};
    const issues = [];
    const fixes = {};
    const bump = (k, n) => { fixes[k] = (fixes[k] || 0) + (n || 1); };
    const issue = (sev, type, sheet, row, ac, hab, msg) => issues.push({ sev, type, sheet, row, ac, hab, msg });

    const names = {};
    for (const k of Object.keys(SHEET_NAMES)) names[k] = findSheet(wb, k);
    if (!names.master) throw new Error('Could not find a sheet named "Master". Sheets found: ' + wb.SheetNames.join(', '));

    // --- target list (Top 30 per AC)
    const targets = [];
    const flagCol = [-1, -1, -1, -1]; // columns in the target sheet holding the 1/0 completion flag of each section (new format)
    const acName = {};
    if (names.top) {
      const t = readAOA(XLSX, wb, names.top, (r) => r && r.some((c) => /^village$/i.test(String(c || '').trim())));
      const f = colFinder(t.headers);
      const iAC = f('AC No'), iACN = f('AC Name'), iV = f('Village'), iVot = f('Total Voters');
      SECTIONS.forEach(([, , lbl], ci) => { flagCol[ci] = f(lbl); });
      t.rows.forEach(({ r }, ri) => {
        const ac = num(r[iAC]);
        if (ac == null || !clean(r[iV])) return;
        const nm = clean(r[iACN]);
        acName[ac] = acName[ac] || nm;
        targets.push({ n: targets.length + 1, acNo: ac, ac: nm, village: clean(r[iV]), voters: num(r[iVot]), key: ac + '|' + keyHab(r[iV]), line: t.hi + ri + 2, fl: flagCol.map((c) => (c >= 0 ? isFlag(r[c]) : null)) });
      });
    }
    const targetKeys = new Map(targets.map((t) => [t.key, t]));
    const byAC = {};
    targets.forEach((t) => { (byAC[t.acNo] = byAC[t.acNo] || []).push(t); });

    function lev(a, b) {
      if (Math.abs(a.length - b.length) > 2) return 9;
      const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
      for (let j = 1; j <= b.length; j++) d[0][j] = j;
      for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      return d[a.length][b.length];
    }
    // match a submitted habitation to the target list
    function matchTarget(ac, hab, sheet, line) {
      const k = ac + '|' + keyHab(hab);
      if (targetKeys.has(k)) return targetKeys.get(k);
      const list = byAC[ac] || [];
      const a = norm(hab);
      let best = null, bd = 9;
      for (const t of list) { const d = lev(a, norm(t.village)); if (d < bd) { bd = d; best = t; } }
      if (best && bd <= 2 && a.length >= 5) {
        bump('habitation-spelling-matched');
        issue('info', 'habitation-spelling', sheet, line, acName[ac] || ac, hab, `Matched "${hab}" to target "${best.village}"`);
        return best;
      }
      issue('warn', 'habitation-not-in-target-list', sheet, line, acName[ac] || ac, hab, `"${hab}" is not in the target list for AC ${ac}`);
      return null;
    }

    // --- category sheets -> coverage flags
    const catDefs = [['caste', 'Caste'], ['parties', 'Parties'], ['hotspot', 'Hotspots'], ['cps', 'CPS & Admin']];
    const covered = {}; // key -> [bool x4]
    const catCounts = {};
    catDefs.forEach(([k, label], ci) => {
      const sh = names[k];
      catCounts[label] = 0;
      if (!sh) { if (flagCol[ci] < 0) issue('warn', 'sheet-missing', label, '', '', '', `Sheet for ${label} not found`); return; }
      const t = readAOA(XLSX, wb, sh, isRowHeader);
      const f = colFinder(t.headers);
      const iAC = f('AC No'), iH = f('Habitation', true);
      t.rows.forEach(({ r }, ri) => {
        const ac = num(r[iAC]); const hab = clean(r[iH]);
        if (ac == null || !hab) return;
        const tg = matchTarget(ac, hab, sh, t.hi + ri + 2);
        const key = tg ? tg.key : ac + '|' + keyHab(hab);
        if (!covered[key]) covered[key] = [false, false, false, false];
        if (covered[key][ci]) { bump('duplicate-in-' + k); issue('info', 'duplicate-submission', sh, t.hi + ri + 2, acName[ac] || ac, hab, 'Habitation appears more than once in this sheet'); }
        covered[key][ci] = true;
        catCounts[label]++;
      });
    });
    targets.forEach((t) => {
      const cov = covered[t.key] || [false, false, false, false];
      // a section with its own sheet is counted from that sheet (original rule); otherwise from the flag in the target sheet
      t.flags = catDefs.map(([k], ci) => (names[k] ? cov[ci] : !!(t.fl && t.fl[ci])));
      delete t.fl;
      const n = t.flags.filter(Boolean).length;
      t.status = n === 4 ? 'Completed' : n === 0 ? 'Not started' : 'In progress';
    });

    // --- Master -> records
    const M = readAOA(XLSX, wb, names.master, isRowHeader);
    const f = colFinder(M.headers);
    const C = {
      date: f('Date'), acNo: f('AC No'), ac: f('AC Name'), by: f('Submitted by'), hab: f('Habitation', true),
      bjpPos: f('Position of BJP'), bjpLead: f('Political Leaders from the Habitation in BJP'), bjpCastes: f('Influential Castes in the Habitation from BJP'), bjpRem: f('Remarks (BJP)'),
      incPos: f('Position of INC'), incLead: f('Political Leaders from the Habitation in INC'), incCastes: f('Influential Castes in the Habitation from INC'), incRem: f('Remarks INC'),
      jdsPos: f('Position of JD(S)'), jdsLead: f('Political Leaders from the Habitation in JD(S)'), jdsCastes: f('Influential Castes in the Habitation from JD(S)'), jdsRem: f('Remarks JD(S)'),
      othParty: f('Other Parties'), othPos: f('Position of the party in the Habitation'), othLead: f('Political Leaders from the Habitation in that party'), othCastes: f('Influential Castes in the Habitation from the party'), othRem: f('Remarks Other Parties'),
      temples: f('Famous Temples'), festivals: f('Famous Festivals'), apolitical: f('Famous Apolitical'), media: f('Media Houses'), social: f('Influential Social Media'),
      ngos: f('NGOs in'), assoc: f('Caste Associations'), unions: f('Labour Unions'), rwa: f('Resident Welfare'),
      pop: f('Approximate Population'), taluk: f('Which Taluk'), zilla: f('Which Zilla'), hobli: f('Which Hobli'),
      issues: f('Major Administrative Issues'), localBody: f('Current Scenario of Local Body'), polScenario: f('Current Political Scenario'),
    };
    const c1 = f('Caste 1 Name');
    const groups = []; // 5 castes + 3 sub-castes, 4 cols each: name, pct, lean, influencers
    for (let g = 0; g < 8; g++) groups.push({ name: c1 + g * 4, pct: c1 + g * 4 + 1, lean: c1 + g * 4 + 2, inf: c1 + g * 4 + 3, sub: g >= 5 });
    const rawHeaders = M.headers;

    const dateInfo = detectDateOrder(M.rows.map(({ r }) => r[C.date]), M.headers[C.date], opts.now);
    if (dateInfo.count) {
      const how = { values: 'from values such as 13-11-2026 or 11-13-2026 that can only be read one way', mixed: 'most dates can only be read this way (a few are typed the other way round: check them)', plausibility: 'because the other way gives dates in the future or a very long survey period', header: 'from the column heading', default: 'by default' }[dateInfo.basis];
      issue('info', 'date-format', names.master, '', '', '', dateInfo.count + (dateInfo.count === 1 ? ' date is' : ' dates are') + ' typed as text and read as ' + (dateInfo.order === 'dmy' ? 'day-month-year (06-11-2026 is 6 November)' : 'month-day-year (06-11-2026 is 11 June)') + ', ' + how + '.');
    }
    const nowMs = opts.now || Date.now();
    const recs = [];
    M.rows.forEach(({ r }, ri) => {
      const line = M.hi + ri + 2;
      const ac = num(r[C.acNo]);
      const habRaw = clean(r[C.hab]);
      if (ac == null || !habRaw) return;
      const date = toISO(r[C.date], dateInfo.order);
      if (!date) issue('warn', 'bad-date', names.master, line, acName[ac] || ac, habRaw, 'Date could not be read');
      else if (Date.parse(date + 'T00:00:00Z') > nowMs + 36 * 3600e3) issue('warn', 'date-future', names.master, line, acName[ac] || ac, habRaw, 'Date ' + date + ' is in the future: check day and month are the right way round');
      const tg = matchTarget(ac, habRaw, names.master, line);
      const rec = {
        line, date, acNo: ac, ac: acName[ac] || clean(r[C.ac]) || String(ac), by: clean(r[C.by]),
        hab: tg ? tg.village : habRaw, inTarget: !!tg, voters: tg ? tg.voters : null,
        castes: [], infl: [], parties: {}, hot: {}, cps: {}, flags: [],
      };
      if (clean(r[C.ac]) && acName[ac] && clean(r[C.ac]) !== acName[ac]) bump('ac-name-standardised');

      // caste blocks
      groups.forEach((g, gi) => {
        const nm = canonCaste(r[g.name]);
        const p = pct(r[g.pct]);
        const lean = classifyLean(r[g.lean]);
        const leanRaw = text(r[g.lean]);
        const infRaw = text(r[g.inf]);
        if (nm.cleared) bump('placeholder-cleared');
        if (p.fix === 'fraction-to-percent') bump('percent-fraction-fixed');
        if (p.fix === 'date-as-percentage') { bump('percent-date-corrupted'); issue('warn', 'percent-date-corrupted', names.master, line, rec.ac, rec.hab, `${g.sub ? 'Sub-caste' : 'Caste'} ${(gi % 5) + 1} percentage looks like a date (${r[g.pct] instanceof Date ? 'date' : r[g.pct]}). Enter it as a number.`); }
        if (!nm.name && !p.v && !leanRaw.v) return;
        const item = {
          slot: gi + 1, sub: g.sub, name: nm.name, known: nm.known, pct: p.v, lean: lean.lean, leanText: leanRaw.v,
          partiesMentioned: lean.parties,
        };
        rec.castes.push(item);
        if (infRaw.v) {
          const ph = phones(infRaw.v);
          ph.invalid.forEach((x) => { bump('phone-invalid'); issue('warn', 'phone-invalid', names.master, line, rec.ac, rec.hab, `Contact "${x}" is not a 10-digit mobile number (${nm.name || 'caste ' + (gi + 1)})`); });
          rec.infl.push({ caste: nm.name || '', slot: gi + 1, who: stripPhones(infRaw.v), phones: ph.valid, badPhones: ph.invalid, lean: classifyLean(infRaw.v).lean });
        }
      });
      const mains = rec.castes.filter((c) => !c.sub && c.pct != null);
      const sum = mains.reduce((a, c) => a + c.pct, 0);
      rec.pctSum = Math.round(sum * 10) / 10;
      if (mains.length && (sum < 70 || sum > 110)) {
        bump('percent-sum-off');
        issue('warn', 'percent-sum-off', names.master, line, rec.ac, rec.hab, `Main caste percentages add up to ${rec.pctSum}%`);
      }
      // caste-weighted lean estimate (main castes only)
      const share = { BJP: 0, INC: 0, JDS: 0, UNK: 0 };
      mains.forEach((c) => {
        if (c.lean === 'BJP' || c.lean === 'INC' || c.lean === 'JDS') share[c.lean] += c.pct;
        else if (c.lean === 'SPLIT') {
          const ps = c.partiesMentioned.length ? c.partiesMentioned : ['BJP', 'INC'];
          ps.forEach((k) => { share[k] += c.pct / ps.length; });
        } else share.UNK += c.pct;
      });
      const known = share.BJP + share.INC + share.JDS;
      rec.leanShare = known > 0 ? { BJP: share.BJP / known * 100, INC: share.INC / known * 100, JDS: share.JDS / known * 100 } : null;
      rec.leanCoverage = Math.round(known);
      if (rec.leanShare) {
        const s = rec.leanShare, top = Object.keys(s).sort((a, b) => s[b] - s[a]);
        rec.leanTop = s[top[0]] - s[top[1]] < 5 ? 'CLOSE' : top[0];
      } else rec.leanTop = '';

      // party text
      const P = {};
      const put = (k, idx) => { const t = text(r[idx]); if (t.cleared) bump('placeholder-cleared'); P[k] = t.v; };
      ['bjpPos', 'bjpLead', 'bjpCastes', 'bjpRem', 'incPos', 'incLead', 'incCastes', 'incRem', 'jdsPos', 'jdsLead', 'jdsCastes', 'jdsRem', 'othParty', 'othPos', 'othLead', 'othCastes', 'othRem'].forEach((k) => put(k, C[k]));
      rec.parties = P;
      // hotspots
      const H = {};
      ['temples', 'festivals', 'apolitical', 'media', 'social', 'ngos', 'assoc', 'unions', 'rwa'].forEach((k) => { const t = text(r[C[k]]); if (t.cleared) bump('placeholder-cleared'); H[k] = t.v; });
      rec.hot = H;
      // CPS
      const pop = num(r[C.pop]);
      const cps = { pop };
      ['taluk', 'zilla', 'hobli', 'issues', 'localBody', 'polScenario'].forEach((k) => { const t = text(r[C[k]]); if (t.cleared) bump('placeholder-cleared'); cps[k] = t.v; });
      if (pop == null && clean(r[C.pop])) issue('warn', 'population-unreadable', names.master, line, rec.ac, rec.hab, `Population "${r[C.pop]}" is not a number`);
      cps.themes = themesIn(cps.issues + ' ' + cps.localBody);
      rec.cps = cps;
      // blanks check
      const missing = [];
      if (!rec.castes.some((c) => !c.sub && c.name)) missing.push('caste details');
      if (!P.bjpPos && !P.incPos) missing.push('party positions');
      if (!cps.issues) missing.push('administrative issues');
      if (cps.pop == null) missing.push('population');
      rec.missing = missing;
      if (missing.length) issue('info', 'incomplete-form', names.master, line, rec.ac, rec.hab, 'Blank: ' + missing.join(', '));
      recs.push(rec);
    });

    // --- merge duplicates (same AC + habitation): keep the latest, fill blanks from earlier
    const merged = new Map();
    recs.forEach((rec) => {
      const k = rec.acNo + '|' + keyHab(rec.hab);
      if (!merged.has(k)) { merged.set(k, rec); return; }
      const prev = merged.get(k);
      const [older, newer] = prev.date <= rec.date ? [prev, rec] : [rec, prev];
      bump('duplicate-merged');
      issue('info', 'duplicate-merged', names.master, newer.line, newer.ac, newer.hab, `Rows ${older.line} and ${newer.line} are the same habitation; kept the later entry and filled blanks from the earlier`);
      const fill = (a, b) => { for (const k2 of Object.keys(b)) if ((a[k2] === '' || a[k2] == null) && b[k2]) a[k2] = b[k2]; };
      fill(newer.parties, older.parties); fill(newer.hot, older.hot); fill(newer.cps, older.cps);
      if (!newer.castes.length) {
        newer.castes = older.castes;
        // HOSTED-FIX 1: the lean estimate, caste total and contact list are derived from the caste blocks,
        // so they must travel with them. Without this a merged habitation showed "Unclear" lean and lost its contacts.
        newer.leanShare = older.leanShare; newer.leanCoverage = older.leanCoverage; newer.leanTop = older.leanTop; newer.pctSum = older.pctSum;
        if (!newer.infl.length) newer.infl = older.infl;
      }
      // HOSTED-FIX 2: issue themes and the "blank:" notes were computed before the blanks were filled from the earlier row,
      // so a merged habitation lost its themes and showed false "blank" warnings. Recompute them with the same rules as above.
      newer.cps.themes = themesIn(newer.cps.issues + ' ' + newer.cps.localBody);
      newer.missing = [];
      if (!newer.castes.some((c) => !c.sub && c.name)) newer.missing.push('caste details');
      if (!newer.parties.bjpPos && !newer.parties.incPos) newer.missing.push('party positions');
      if (!newer.cps.issues) newer.missing.push('administrative issues');
      if (newer.cps.pop == null) newer.missing.push('population');
      newer.firstDate = older.date;
      newer.dupLines = [older.line, newer.line];
      merged.set(k, newer);
    });
    const records = [...merged.values()].sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.acNo - b.acNo);
    records.forEach((r, i) => { r.id = i + 1; r.sec = sectionPresence(r); });

    // NEW FORMAT: when a section has no sheet of its own, its completion is the flag in the target sheet.
    // Compare that flag with what Master actually contains and report any difference (nothing is hidden or invented).
    const fromFlag = catDefs.map(([k], ci) => !names[k] && flagCol[ci] >= 0);
    const recByKey = new Map(records.map((r) => [r.acNo + '|' + keyHab(r.hab), r]));
    targets.forEach((t) => {
      const r = recByKey.get(t.key);
      t.inMaster = !!r;
      t.evidence = r ? [r.sec.caste, r.sec.parties, r.sec.hot, r.sec.cps] : [false, false, false, false];
    });
    catDefs.forEach(([, label], ci) => { if (fromFlag[ci]) catCounts[label] = targets.filter((t) => t.flags[ci]).length; });
    if (fromFlag.some(Boolean)) {
      targets.forEach((t) => {
        const marked = t.flags.some((x, ci) => x && fromFlag[ci]);
        if (marked && !t.inMaster) issue('warn', 'marked-complete-no-master', names.top, t.line, t.ac, t.village, `"${t.village}" is marked complete in "${names.top}" but has no row in Master`);
        else if (t.inMaster) {
          const empty = catDefs.map(([, label], ci) => (fromFlag[ci] && t.flags[ci] && !t.evidence[ci] ? label : null)).filter(Boolean);
          if (empty.length) issue('info', 'marked-complete-section-empty', names.top, t.line, t.ac, t.village, `Marked complete for ${empty.join(', ')} but Master has no answers for ${empty.length > 1 ? 'them' : 'it'}`);
          const unmarked = catDefs.map(([, label], ci) => (fromFlag[ci] && !t.flags[ci] && t.evidence[ci] ? label : null)).filter(Boolean);
          if (unmarked.length) issue('info', 'data-not-marked-complete', names.top, t.line, t.ac, t.village, `Master has answers for ${unmarked.join(', ')} but "${names.top}" does not mark ${unmarked.length > 1 ? 'them' : 'it'} complete`);
        }
      });
    }

    // cross-sheet consistency
    const masterKeys = new Set(records.map((r) => r.acNo + '|' + keyHab(r.hab)));
    Object.keys(covered).forEach((k) => {
      if (!masterKeys.has(k)) {
        const t = targetKeys.get(k);
        issue('warn', 'missing-in-master', 'Master', '', t ? t.ac : '', t ? t.village : k, 'Submitted in a category sheet but not found in Master');
      }
    });

    // --- stats
    const latest = records.map((r) => r.date).filter(Boolean).sort().pop() || '';
    const firstDay = records.map((r) => r.date).filter(Boolean).sort()[0] || '';
    const acList = Object.keys(acName).map(Number).sort((a, b) => a - b).map((n) => {
      const ts = byAC[n] || [];
      const recsAC = records.filter((r) => r.acNo === n);
      const staff = [...new Set(recsAC.map((r) => r.by).filter(Boolean))];
      return { acNo: n, name: acName[n], staff: staff.join(', '), target: ts.length, completed: ts.filter((t) => t.status === 'Completed').length, started: ts.filter((t) => t.status !== 'Not started').length, submitted: recsAC.length };
    });
    const dataset = {
      v: 1, builtAt: new Date().toISOString(), sourceName: opts.fileName || '', latest, firstDay, dateOrder: dateInfo.order, dateOrderBasis: dateInfo.basis,
      sheets: names, catCounts, rawRows: recs.length,
      coverageSource: catDefs.map(([k], ci) => (names[k] ? 'sheet' : flagCol[ci] >= 0 ? 'top-sheet-flag' : 'none')),
      records,
      targets, acs: acList, issues, fixes,
    };
    return dataset;
  }

  // ---------- Excel export of the cleaned data ----------
  const LEAN_LABEL = { BJP: 'BJP', INC: 'INC', JDS: 'JD(S)', SPLIT: 'Split', '': '' };
  function buildExport(XLSX, ds) {
    const wb = XLSX.utils.book_new();
    const head = ['Date', 'AC No', 'AC Name', 'Submitted by', 'Habitation', 'Approx. population', 'Taluk Panchayat', 'Zilla Panchayat', 'Hobli'];
    for (let i = 1; i <= 8; i++) { const L = i <= 5 ? 'Caste ' + i : 'Sub-caste ' + (i - 5); head.push(L + ' name', L + ' %', L + ' inclination (clean)', L + ' inclination (as written)', L + ' influencers'); }
    head.push('BJP position', 'BJP leaders', 'BJP influential castes', 'BJP remarks', 'INC position', 'INC leaders', 'INC influential castes', 'INC remarks',
      'JD(S) position', 'JD(S) leaders', 'JD(S) influential castes', 'JD(S) remarks', 'Other parties', 'Other party position', 'Other party leaders', 'Other party castes', 'Other party remarks',
      'Temples / Mathas', 'Festivals', 'Apolitical individuals', 'Media / journalists', 'Social media influencers', 'NGOs', 'Caste associations', 'Labour unions', 'Resident welfare associations',
      'Major administrative issues', 'Local body scenario', 'Political scenario',
      'Estimated BJP %', 'Estimated INC %', 'Estimated JD(S) %', 'Lean (caste-weighted)', 'Main caste % total', 'Issue themes', 'Data notes');
    const aoa = [head];
    ds.records.forEach((r) => {
      const row = [r.date, r.acNo, r.ac, r.by, r.hab, r.cps.pop == null ? '' : r.cps.pop, r.cps.taluk, r.cps.zilla, r.cps.hobli];
      for (let s = 1; s <= 8; s++) {
        const c = r.castes.find((x) => x.slot === s), inf = r.infl.find((x) => x.slot === s);
        row.push(c ? c.name : '', c && c.pct != null ? c.pct : '', c ? (LEAN_LABEL[c.lean] || '') : '', c ? c.leanText : '', inf ? (inf.who + (inf.phones.length ? ' ' + inf.phones.join(', ') : '')).trim() : '');
      }
      const P = r.parties, H = r.hot, C = r.cps;
      row.push(P.bjpPos, P.bjpLead, P.bjpCastes, P.bjpRem, P.incPos, P.incLead, P.incCastes, P.incRem, P.jdsPos, P.jdsLead, P.jdsCastes, P.jdsRem, P.othParty, P.othPos, P.othLead, P.othCastes, P.othRem,
        H.temples, H.festivals, H.apolitical, H.media, H.social, H.ngos, H.assoc, H.unions, H.rwa, C.issues, C.localBody, C.polScenario);
      const notes = ds.issues.filter((i) => i.hab === r.hab && i.sheet === ds.sheets.master && i.sev === 'warn').map((i) => i.msg).join(' | ');
      row.push(r.leanShare ? Math.round(r.leanShare.BJP) : '', r.leanShare ? Math.round(r.leanShare.INC) : '', r.leanShare ? Math.round(r.leanShare.JDS) : '',
        r.leanTop === 'CLOSE' ? 'Close' : (LEAN_LABEL[r.leanTop] || ''), r.pctSum, (C.themes || []).join(', '), notes);
      aoa.push(row);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Cleaned Master');

    const cov = [['Sl. No.', 'AC No', 'AC Name', 'Village', 'Total Voters', 'Caste', 'Parties', 'Hotspots', 'CPS & Admin', 'Status', 'Row in Master']];
    ds.targets.forEach((t) => cov.push([t.n, t.acNo, t.ac, t.village, t.voters, ...t.flags.map((x) => (x ? 1 : 0)), t.status, t.inMaster === undefined ? '' : (t.inMaster ? 'Yes' : 'No')]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cov), 'Coverage Tracker');

    const inf = [['Date', 'AC', 'Habitation', 'Submitted by', 'Caste', 'Contact person (text)', 'Mobile', 'Unusable numbers']];
    ds.records.forEach((r) => r.infl.forEach((i) => inf.push([r.date, r.ac, r.hab, r.by, i.caste, i.who, i.phones.join(', '), i.badPhones.join(', ')])));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(inf), 'Influencers');

    const log = [['Severity', 'Type', 'Sheet', 'Row', 'AC', 'Habitation', 'What to fix']];
    ds.issues.forEach((i) => log.push([i.sev, i.type, i.sheet, i.row, i.ac, i.hab, i.msg]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(log), 'Data Quality Log');
    return wb;
  }

  // ---------- pre-publish validation (added for the hosted version) ----------
  // Does not touch the cleaning rules. It only reports problems that would make a
  // published dataset wrong or empty, so a bad workbook is rejected before anything is saved.
  const SHEET_LABEL = {
    master: 'Master (or "Master - Final")',
    top: 'Top 30 Habitations (a sheet named "Top N Habitations")',
    caste: 'Caste Demographics & Dynamics',
    parties: 'Political Parties',
    hotspot: 'Hotspot & Influencer Details',
    cps: 'CPS & Admin Issues',
  };
  function validateWorkbook(XLSX, wb) {
    const errors = [], warnings = [];
    const err = (sheet, msg) => errors.push({ sheet, msg });
    const warn = (sheet, msg) => warnings.push({ sheet, msg });
    const found = {};
    Object.keys(SHEET_NAMES).forEach((k) => { found[k] = findSheet(wb, k); });
    // NEW FORMAT: a section sheet is not needed when "Top 30 Habitations" has that section's 1/0 column
    const topHdr = found.top ? readAOA(XLSX, wb, found.top, (r) => r && r.some((c) => /^village$/i.test(String(c || '').trim()))).headers : [];
    const fTop = colFinder(topHdr);
    const sectionKeys = ['caste', 'parties', 'hotspot', 'cps'];
    Object.keys(SHEET_LABEL).forEach((k) => {
      if (found[k]) return;
      const ci = sectionKeys.indexOf(k);
      if (ci >= 0 && found.top && fTop(SECTIONS[ci][2]) >= 0) return;
      err(SHEET_LABEL[k], 'Sheet not found' + (ci >= 0 ? ' (and "' + (found.top || 'Top 30 Habitations') + '" has no "' + SECTIONS[ci][2] + '" column either)' : '') + '. Sheets in this file: ' + (wb.SheetNames.join(', ') || '(none)') + '.');
    });

    const dataRows = (t, f, cols) => t.rows.filter(({ r }) => cols.every((c) => c >= 0 && clean(r[c]) !== '')).length;

    // Master
    if (found.master) {
      const t = readAOA(XLSX, wb, found.master, isRowHeader);
      if (!t.aoa || !t.aoa.slice(0, t.hi + 1).some(isRowHeader)) {
        err(found.master, 'Header row not found. Expected a row containing "AC No" (and Date, AC Name, Habitation, Caste 1 Name ...).');
      } else {
        const f = colFinder(t.headers);
        const crit = [['Date'], ['AC No'], ['Habitation', true], ['Caste 1 Name']];
        const missing = crit.filter(([l, ex]) => f(l, ex) < 0).map(([l]) => l);
        if (missing.length) err(found.master, 'Required column' + (missing.length > 1 ? 's' : '') + ' missing or renamed: ' + missing.join(', ') + '.');
        const c1 = f('Caste 1 Name');
        if (c1 >= 0 && t.headers.length < c1 + 32) warn(found.master, 'The 8 caste / sub-caste column groups are incomplete (expected 32 columns after "Caste 1 Name", found ' + (t.headers.length - c1) + ').');
        const soft = [['AC Name'], ['Submitted by'], ['Approximate Population'], ['Major Administrative Issues'], ['Position of BJP'], ['Position of INC'], ['Position of JD(S)'], ['Current Scenario of Local Body'], ['Current Political Scenario']]
          .filter(([l]) => f(l) < 0).map(([l]) => l);
        if (soft.length) warn(found.master, 'Columns not found, so those fields will be blank: ' + soft.join(', ') + '.');
        const n = dataRows(t, f, [f('AC No'), f('Habitation', true)]);
        if (!errors.some((e) => e.sheet === found.master) && n === 0) err(found.master, 'No habitation rows found (every row is missing AC No or Habitation).');
      }
    }
    // Target list
    if (found.top) {
      const t = readAOA(XLSX, wb, found.top, (r) => r && r.some((c) => /^village$/i.test(String(c || '').trim())));
      const hasHeader = t.aoa && t.aoa.slice(0, t.hi + 1).some((r) => r && r.some((c) => /^village$/i.test(String(c || '').trim())));
      if (!hasHeader) err(found.top, 'Header row not found. Expected a row containing "Village".');
      else {
        const f = colFinder(t.headers);
        const missing = ['AC No', 'AC Name', 'Village'].filter((l) => f(l) < 0);
        if (missing.length) err(found.top, 'Required column' + (missing.length > 1 ? 's' : '') + ' missing: ' + missing.join(', ') + '.');
        if (f('Total Voters') < 0) warn(found.top, 'Column "Total Voters" not found; voter counts will be blank.');
        if (!missing.length && dataRows(t, f, [f('AC No'), f('Village')]) === 0) err(found.top, 'The target list is empty (no rows with AC No and Village).');
      }
    }
    // Category sheets
    [['caste'], ['parties'], ['hotspot'], ['cps']].forEach(([k]) => {
      if (!found[k]) return;
      const t = readAOA(XLSX, wb, found[k], isRowHeader);
      if (!t.aoa || !t.aoa.slice(0, t.hi + 1).some(isRowHeader)) { err(found[k], 'Header row not found. Expected a row containing "AC No" and "Habitation".'); return; }
      const f = colFinder(t.headers);
      const missing = [['AC No'], ['Habitation', true]].filter(([l, ex]) => f(l, ex) < 0).map(([l]) => l);
      if (missing.length) { err(found[k], 'Required column' + (missing.length > 1 ? 's' : '') + ' missing or renamed: ' + missing.join(', ') + '.'); return; }
      if (dataRows(t, f, [f('AC No'), f('Habitation', true)]) === 0) warn(found[k], 'No habitation rows yet, so coverage for this form will show 0.');
    });
    return { errors, warnings, sheets: found };
  }
  // Checks on the cleaned result, run before saving
  function validateDataset(ds) {
    const errors = [], warnings = [];
    if (!ds.records.length) errors.push({ sheet: 'Master', msg: 'No habitation records could be read from Master.' });
    if (!ds.targets.length) errors.push({ sheet: SHEET_LABEL.top, msg: 'No target habitations could be read.' });
    if (ds.records.length && ds.targets.length && !ds.records.some((r) => r.inTarget))
      errors.push({ sheet: 'Master', msg: 'None of the habitations in Master match the target list. This looks like the wrong workbook, or AC numbers are missing.' });
    if (ds.records.length && !ds.latest) errors.push({ sheet: 'Master', msg: 'No readable submission dates in Master.' });
    const off = ds.records.filter((r) => !r.inTarget).length;
    if (off) warnings.push({ sheet: 'Master', msg: off + ' habitation' + (off === 1 ? '' : 's') + ' in Master are not in the target list (see Data quality).' });
    return { errors, warnings };
  }

  const api = { cleanWorkbook, buildExport, classifyLean, canonCaste, pct, phones, text, themesIn, validateWorkbook, validateDataset };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LSA = api;
})(typeof window !== 'undefined' ? window : globalThis);

