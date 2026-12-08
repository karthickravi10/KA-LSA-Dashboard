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
    INC: /ಕಾಂಗ್ರೆಸ್|ಕಾಂಗ್ರೇಸ್|ಕಾಂಗ್ರೆಸ|ಕಾಂಗ್ರೆ|ಕಂಗ್ರೆ|ಕಂಗ್ರೇ|congress|\binc\b|\bcong\b/i,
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


  // ---------- political inclination: classification of one free-text answer ----------
  // This is a REPORTED inclination: what field staff wrote about a caste in one habitation. It is not a vote count and it says
  // nothing about how many people support a party. Categories: BJP / INC / JDS (that party is named as the leaning),
  // MULTI (several parties named, none clearly ahead), UNCLEAR (text present, no party can be read from it), MISSING (blank).
  const OTHERP = /ಪಕ್ಷೇತರ|independent|\baap\b|ಆಮ್ ?ಆದ್ಮಿ|\bbsp\b|ಬಿಎಸ್ಪಿ|\bkrs\b|\bsdpi\b|\bkprp\b|\bkrpp\b|\bncp\b|\bjdu\b|ಎಸ್‌?ಡಿ‌?ಪಿ‌?ಐ|ಕೆ\.?ಆರ್\.?ಪಿ\.?ಪಿ|ಕೆ\.?ಆರ್\.?ಎಸ್/i;
  const KN = '\\u0C80-\\u0CFF';
  const NEGR = new RegExp('(?:ಿಲ್ಲ|ಇಲ್ಲ)(?![' + KN + '])|ಅಲ್ಲ(?![' + KN + '])|ವಿರೋಧ|ವಿರುದ್ಧ|ತಟಸ್ಥ|\\bnot\\b|\\bno\\b|\\bagainst\\b|\\bneutral\\b', 'i');
  const HEDGE = new RegExp('ಕೆಲವು|ಕೆಲ(?![' + KN + '])|ಸ್ವಲ್ಪ|ಅಲ್ಪ|\\bsome\\b|\\bfew\\b|\\bslightly\\b|\\bpartly\\b', 'i');
  const PCT_RX = /(\d{1,3}(?:[.,]\d+)?)\s*(?:%|ಪ್ರತಿಶತ|percent)/gi;
  function partyHits(s) {
    const hits = [];
    for (const k of ['BJP', 'INC', 'JDS']) { const rx = new RegExp(RX[k].source, 'gi'); let m; while ((m = rx.exec(s))) hits.push({ k, i: m.index, j: m.index + m[0].length }); }
    return hits.sort((a, b) => a.i - b.i);
  }
  // percentages that the staff actually wrote next to a party ("60% BJP", "BJP 40%"). Never invented: no stated number, no share.
  function statedShares(s) {
    const hits = partyHits(s);
    if (!hits.length) return null;
    const nums = []; let m;
    PCT_RX.lastIndex = 0;
    while ((m = PCT_RX.exec(s))) { const v = parseFloat(m[1].replace(',', '.')); if (v <= 100) nums.push({ v, i: m.index, j: m.index + m[0].length }); }
    if (!nums.length) return null;
    const shares = {}, only = [...new Set(hits.map((h) => h.k))];
    nums.forEach((n) => {
      let best = null, bd = 1e9;
      hits.forEach((h) => { const after = h.i >= n.j, d = after ? h.i - n.j : n.i >= h.j ? n.i - h.j : 0, dd = d + (after ? 0 : 3); if (d <= 24 && (dd < bd || (dd === bd && after))) { bd = dd; best = h.k; } });
      if (!best && only.length === 1 && nums.length === 1) best = only[0];
      if (best && shares[best] == null) shares[best] = n.v;
    });
    return Object.keys(shares).length ? shares : null;
  }
  const PARTY_LBL = { BJP: 'BJP', INC: 'INC', JDS: 'JD(S)' };

  // ---------- reading a narrative (local body scenario, political scenario and standing, hotspot / influencer text) ----------
  // Short caste answers that name two parties are "Multiple". Narrative text is different: staff write a sentence such as
  // "Lingayats are traditionally BJP voters, but they now vote INC because ...". Both parties are named, yet the sentence says which one the
  // habitation leans to. leadParty weighs the wording instead of only counting names: favouring words (inclination, vote for, support, strength,
  // dominance, lead) raise a party; "traditionally / earlier / even if / although" lower it; "not / against / no" cancel it; whatever follows
  // "but / however" outweighs what comes before. A party is returned only when it clearly leads; otherwise the parties named are returned
  // with no winner, and nothing is guessed.
  const U = '[\\u0CBE-\\u0CCD]';
  const POSW = new RegExp('\\b(?:favou?r\\w*|inclin\\w*|lean\\w*|vot(?:e|es|ed|ing|ers?)|support\\w*|strength\\w*|strong\\w*|dominan\\w*|dominat\\w*|leading|leads?|ahead|win|wins|won|winning|holds?|stronghold|advantage|rapport|trend\\w*|prefer\\w*|majority|popular\\w*|upper hand|now|currently)\\b|ಒಲವು|ಒಲವ|ಪರ(?!' + U + ')|ಬೆಂಬಲ|ಮತ(?!' + U + ')|ಗೆಲ್ಲ|ಗೆಲುವ|ಪ್ರಾಬಲ್ಯ|ಹಿಡಿತ|ಬಲ(?!' + U + ')|ಮುಂದೆ|ಹೆಚ್ಚು|ಜನಪ್ರಿಯ|ಈಗ|ಇದೀಗ|ಸದ್ಯ|ಪ್ರಸ್ತುತ|ಪ್ರಸುತ|ಭದ್ರ ?ಕೋಟೆ|ಪ್ರಭಾವ', 'i');
  const CONCW = new RegExp('\\b(?:even though|even if|although|though|traditionally|previously|earlier|formerly|used to|once|in the past|historically)\\b|ಹಿಂದೆ|ಹಿಂದಿನ|ಸಾಂಪ್ರದಾಯಿಕ|ಮೊದಲು|ಇದ್ದರೂ|ಆದರೂ|ಆಗಿದ್ದರೂ|ಇದ್ದರೆ ಸಹ|ದ್ದರೂ|ದರೂ|ಆಗಿದ್ದರು|ಇದ್ದರು|ಆಗಿತ್ತು|ಇತ್ತು|ಆಗಿದ್ದ(?!' + U + ')', 'i');
  const CONTR = /\b(?:but|however|yet|whereas|nevertheless|still)\b|ಆದರೆ|ಆದಾಗ್ಯೂ|ಹಾಗಿದ್ದರೂ|ಬದಲಾಗಿ/i;
  const NEGW = new RegExp('(?:ಿಲ್ಲ|ಇಲ್ಲ)(?![' + KN + '])|ಅಲ್ಲ(?![' + KN + '])|ವಿರೋಧ|ವಿರುದ್ಧ|\\bnot\\b|\\bno\\b|\\bnever\\b|\\bagainst\\b|\\bwithout\\b|\\black\\b|\\bweak\\w*|\\b(?:edge|lead|ahead|advantage|upper hand)\\s+(?:of|over)\\b|\\blost\\b|anti[- ]?incumbency|\\bsetbacks?\\b|\\bdeclin\\w*|\\breduced\\b|ಕಳೆದು|ಕೊರತೆ|ದುರ್ಬಲ', 'i');
  const HEDGEW = new RegExp('\\b(?:some|few|little|slightly|partly|only|minor|small)\\b|ಕೆಲವು|ಸ್ವಲ್ಪ|ಒಂದಿಷ್ಟು|ಅಲ್ಪ', 'i');
  function leadParty(raw) {
    const s = clean(raw);
    if (!s || isPlaceholder(s)) return { party: '', parties: [], how: 'blank', why: '' };
    const hits = partyHits(s), named = [...new Set(hits.map((h) => h.k))];
    if (!named.length) return { party: '', parties: [], how: 'none', why: '' };
    const cidx = (() => { const m = CONTR.exec(s); return m ? m.index : -1; })();
    const ranges = []; { const sp = new RegExp('[;.!?\\n]|' + CONTR.source, 'gi'); let last = 0, m; while ((m = sp.exec(s))) { ranges.push([last, m.index]); last = m.index + m[0].length; if (!m[0].length) sp.lastIndex++; } ranges.push([last, s.length]); }
    const ws = { BJP: [], INC: [], JDS: [] }, sc = { BJP: 0, INC: 0, JDS: 0 }, cue = { BJP: 0, INC: 0, JDS: 0 }, past = { BJP: 0, INC: 0, JDS: 0 }, neg = { BJP: 0, INC: 0, JDS: 0 };
    // every favouring / earlier / negating word is given to the nearest party name in its own clause
    const flag = hits.map(() => ({ cue: 0, past: 0, neg: 0, hedge: 0 }));
    const clauseOf = (i) => ranges.find(([x, y]) => i >= x && i < y) || [0, s.length];
    const assign = (rx, key) => {
      const g = new RegExp(rx.source, 'gi'); let m;
      while ((m = g.exec(s))) {
        const mid = m.index + m[0].length / 2; let C = clauseOf(m.index);
        // the Kannada "even though" ending (…ದ್ದರೂ) closes its own comma clause: it belongs to the party before it, not the one after the comma
        if (/ರೂ$/.test(m[0])) { const a0 = Math.max(C[0], s.lastIndexOf(',', m.index) + 1), b0 = s.indexOf(',', m.index); C = [a0, b0 < 0 || b0 > C[1] ? C[1] : b0]; }
        let best = -1, bd = 1e9;
        hits.forEach((h, n) => { if (h.i >= C[0] && h.i < C[1]) { const d = Math.abs((h.i + h.j) / 2 - mid); if (d < bd) { bd = d; best = n; } } });
        if (best > -1) flag[best][key]++;
        if (!m[0].length) g.lastIndex++;
      }
    };
    assign(POSW, 'cue'); assign(CONCW, 'past'); assign(NEGW, 'neg'); assign(HEDGEW, 'hedge');
    // parties listed together ("BJP and INC", "BJP, INC and JD(S)") share the words that apply to the list
    for (let n = 0; n < hits.length;) {
      let m = n; while (m + 1 < hits.length && /^\s*(?:,|and|&|\/|or|ಮತ್ತು|ಹಾಗೂ|ಅಥವಾ|ಹಾಗು|-|–)?\s*(?:,|and|&)?\s*$/i.test(s.slice(hits[m].j, hits[m + 1].i))) m++;
      if (m > n) { const u = { cue: 0, past: 0, neg: 0, hedge: 0 }; for (let k = n; k <= m; k++) ['cue', 'past', 'neg', 'hedge'].forEach((q) => { u[q] = Math.max(u[q], flag[k][q]); }); for (let k = n; k <= m; k++) flag[k] = { ...u }; }
      n = m + 1;
    }
    hits.forEach((h, n) => {
      const f = flag[n]; let w = 1;
      if (f.cue) { w = 2.5; cue[h.k]++; }
      if (f.past) { w *= 0.25; past[h.k]++; }
      if (f.hedge && w > 0) w *= 0.4;
      if (f.neg) { w = -1; neg[h.k]++; }
      if (cidx > -1 && h.i < cidx && hits.some((x) => x.i > cidx)) w *= 0.6;
      ws[h.k].push(w);
    });
    ['BJP', 'INC', 'JDS'].forEach((k) => { const a = ws[k].sort((x, y) => y - x); sc[k] = a.length ? (a[0] > 0 ? a[0] + 0.3 * a.slice(1).filter((x) => x > 0).reduce((q, x) => q + x, 0) : Math.min(...a)) : 0; });
    const ks = named.slice().sort((x, y) => sc[y] - sc[x]), top = ks[0], second = ks[1];
    const lbl = (k) => PARTY_LBL[k];
    // "50–40–10 respectively to INC, BJP and JD(S)": the numbers follow the order the parties are named in
    const resp = /(\d{1,3})\s*[–\-:/]\s*(\d{1,3})(?:\s*[–\-:/]\s*(\d{1,3}))?\s*(?:%\s*)?respectiv\w*/i.exec(s);
    let shares = named.length > 1 ? statedShares(s) : null;
    if (resp) {
      const nums = [resp[1], resp[2], resp[3]].filter(Boolean).map(Number), order = [...new Set(partyHits(s.slice(resp.index + resp[0].length)).map((h) => h.k))];
      if (order.length === nums.length) { shares = {}; order.forEach((k, n) => { shares[k] = nums[n]; }); }
    }
    if (shares) {
      const sk = Object.keys(shares).sort((x, y) => shares[y] - shares[x]);
      if (sk.length >= 2 && shares[sk[0]] === shares[sk[1]]) return { party: '', parties: named, how: 'level', why: 'The stated shares are equal (' + sk.map((k) => lbl(k) + ' ' + shares[k] + '%').join(', ') + '), so no single party leads.' };
      if (sk.length >= 2 || shares[sk[0]] > 50) return { party: sk[0], parties: named, how: 'narrative-lead', why: 'Several parties are named; the shares written in the text (' + sk.map((k) => lbl(k) + ' ' + shares[k] + '%').join(', ') + ') put ' + lbl(sk[0]) + ' ahead.' };
    }
    if (named.length === 1) {
      if (sc[top] <= 0) return { party: '', parties: named, how: 'negated', why: lbl(top) + ' is named but with a negation, so no party is read.' };
      return { party: top, parties: named, how: 'single', why: '' };
    }
    const evenly = (EQUAL.test(s) || /\b(?:both|neck[- ]and[- ]neck|tie[sd]?|evenly)\b|50\s*%\s*\w*\s*(?:and|&)\s*50\s*%|ಎರಡೂ ಪಕ್ಷ|ಸಮ ?ಬಲ/i.test(s)) && cidx < 0;
    if (!evenly && sc[top] > 0 && (sc[second] <= 0 || sc[top] >= 1.8 * sc[second])) {
      const pastNames = named.filter((k) => k !== top && (past[k] || neg[k] || sc[k] <= 0)).map(lbl);
      return { party: top, parties: named, how: 'narrative-lead', why: 'Several parties are named. ' + lbl(top) + ' is read as the lean because the wording favours it' + (pastNames.length ? ', while ' + pastNames.join(' and ') + ' appears only as traditional, earlier or negated' : ' and the others carry less weight') + '.' };
    }
    return { party: '', parties: named, how: 'level', why: named.map(lbl).join(' and ') + ' are named with equal weight, so no single party leads.' };
  }
  function classifyInclination(raw) {
    const s = clean(raw);
    if (!s || isPlaceholder(s)) return { cls: 'MISSING', how: 'blank', parties: [], shares: null, kw: '', why: '' };
    const base = classifyLean(s), parties = base.parties;
    const kw = base.lean === 'SPLIT' ? 'MULTI' : base.lean;           // what keyword matching alone says
    const res = { cls: '', how: '', parties, shares: null, kw, why: '' };
    if (!parties.length) {
      if (/50\s*[-–:]\s*50/.test(s) || /ಎರಡು ಪಕ್ಷ|two part(?:y|ies)|both part(?:y|ies)/i.test(s)) { res.cls = 'MULTI'; res.how = 'unnamed-split'; return res; }
      res.cls = 'UNCLEAR'; res.how = OTHERP.test(s) ? 'other-party' : 'no-party';
      if (res.how === 'other-party') res.why = 'The answer names a party or candidate outside BJP, INC and JD(S) (for example an independent), so it is classed Unclear.';
      return res;
    }
    const shares = statedShares(s);
    if (shares) {
      res.shares = shares;
      const ks = Object.keys(shares).sort((a, b) => shares[b] - shares[a]), top = ks[0], complete = parties.every((p) => shares[p] != null);
      if (complete && parties.length >= 2) { res.cls = shares[top] > (shares[ks[1]] || 0) ? top : 'MULTI'; res.how = 'numeric'; }
      else if (shares[top] > 50) { res.cls = top; res.how = 'numeric'; }
      else if (parties.length === 1) { res.cls = 'UNCLEAR'; res.how = 'minority-share'; res.why = PARTY_LBL[top] + ' is given only ' + shares[top] + '% and nothing says where the rest goes, so it cannot be called ' + PARTY_LBL[top] + '-dominant. Keyword matching alone would have said ' + PARTY_LBL[top] + '.'; }
      else if (base.lead) { res.cls = base.lean; res.how = 'lead'; }
      else { res.cls = 'MULTI'; res.how = 'partial-share'; }
      if (res.cls !== 'UNCLEAR' && kw && kw !== 'MULTI' && kw !== res.cls) res.why = 'The stated percentages point to ' + (PARTY_LBL[res.cls] || 'Multiple parties') + ' but keyword matching alone would have said ' + (PARTY_LBL[kw] || kw) + '.';
      return res;
    }
    if (base.lean === 'SPLIT') {
      const L = leadParty(s);
      if (L.how === 'narrative-lead' && !EQUAL.test(s)) { res.cls = L.party; res.how = 'narrative'; res.why = L.why; return res; }
      res.cls = 'MULTI'; res.how = EQUAL.test(s) ? 'equal' : 'multi'; return res;
    }
    res.cls = base.lean; res.how = base.lead ? 'lead' : 'single';
    if (NEGR.test(s)) res.why = 'The answer names ' + PARTY_LBL[res.cls] + ' but also contains a negation or neutral wording ("not", "no", "neutral"), so it may not mean support.';
    else if (HEDGE.test(s)) res.why = 'The answer names ' + PARTY_LBL[res.cls] + ' with a qualifier such as "some" or "a little", so it may not be the main inclination.';
    else if (OTHERP.test(s)) res.why = 'The answer names ' + PARTY_LBL[res.cls] + ' and also another party or an independent candidate.';
    return res;
  }
  const leanOf = (cls) => (cls === 'MULTI' ? 'SPLIT' : cls === 'BJP' || cls === 'INC' || cls === 'JDS' ? cls : '');
  const clsText = (cls, parties) => (cls === 'MULTI' ? 'Multiple parties' + (parties && parties.length ? ' (' + parties.map((p) => PARTY_LBL[p]).join(' + ') + ')' : '') : CLS_LABEL[cls] || cls);
  const CLS_LABEL = { BJP: 'BJP-dominant', INC: 'INC-dominant', JDS: 'JD(S)-dominant', MULTI: 'Multiple parties / split', UNCLEAR: 'Unclear', CONFLICT: 'Conflicting', MISSING: 'Missing', NONE: 'No inclination recorded' };
  const VALID = ['BJP', 'INC', 'JDS', 'MULTI'];

  // ---- caste leaning: the caste's own answer + the "Influential Castes ... from <party>" columns of the Political Parties form ----
  let ICXC = null;
  const icx = () => ICXC || (ICXC = CASTE_MAP.map(([rx, n]) => [new RegExp(rx.source, 'i'), n]).concat([
    [/ಮುಸಲ್ಮಾನ/, 'Muslim'], [/ಅಡಗೈ|ಎಡಗೈ/, 'SC - Left'], [/ಎಸ್ ?ಟಿ(?![ಾ-ೌ])/, 'ST - Nayaka'],
    [/ದಲಿತ|ಎಸ್ ?ಸಿ(?![ಾ-ೌ])|\bsc\b|scheduled caste/i, 'SC*'],
  ]));
  const castesMentioned = (t) => { const out = new Set(); const s = clean(t); if (s && !isPlaceholder(s)) icx().forEach(([rx, n]) => { if (rx.test(s)) out.add(n); }); return out; };
  const PCOL = { BJP: 'bjpCastes', INC: 'incCastes', JDS: 'jdsCastes' };
  function influentialCastes(r) {
    const o = {}; ['BJP', 'INC', 'JDS'].forEach((k) => { o[k] = castesMentioned((r.parties || {})[PCOL[k]]); }); return o;
  }
  const listedUnder = (inf, name) => ['BJP', 'INC', 'JDS'].filter((k) => inf[k].has(name) || (/^SC\b/.test(name) && inf[k].has('SC*')));
  // Final leaning of one caste in one habitation. `ans` is what its own answer says (kept untouched); the influential-castes columns can settle a
  // multiple-party or empty answer, and a disagreement is reported rather than overwritten.
  function resolveCaste(c, inf) {
    const by = listedUnder(inf, c.name || ''), ap = c.ansParties || [];
    c.infBy = by; c.parties = ap.slice();
    if (c.ans === 'BJP' || c.ans === 'INC' || c.ans === 'JDS') {
      c.cls = c.ans; c.src = by.includes(c.ans) ? 'answer + influential castes' : 'answer';
      if (by.length && !by.includes(c.ans)) c.why = c.why || 'Its own answer says ' + PARTY_LBL[c.ans] + ' but the caste is listed under the influential castes of ' + by.map((x) => PARTY_LBL[x]).join(' and ') + '.';
      c.parties = [c.ans];
    } else if (c.ans === 'MULTI') {
      const both = by.filter((x) => ap.includes(x) || !ap.length);
      if (both.length === 1) { c.cls = both[0]; c.how = 'resolved'; c.src = 'answer names several parties; settled by the influential-castes column'; c.parties = [both[0]]; }
      else { c.cls = 'MULTI'; c.src = 'answer'; if (both.length > 1) c.parties = both; }
    } else if (by.length === 1) { c.cls = by[0]; c.how = 'influential'; c.src = 'influential-castes column only'; c.parties = [by[0]]; }
    else if (by.length > 1) { c.cls = 'MULTI'; c.how = 'influential'; c.src = 'influential-castes columns'; c.parties = by.slice(); }
    else { c.cls = c.ans; c.src = 'answer'; }
  }

  // One observation = one caste in one habitation (a habitation is merged to a single record first, so a duplicate submission is never counted twice;
  // two slots in the same habitation that map to the same caste are also merged here).
  function entriesOf(r) {
    const by = new Map();
    (r.castes || []).forEach((c) => { if (c.sub || !c.name) return; if (!by.has(c.name)) by.set(c.name, []); by.get(c.name).push(c); });
    const out = [];
    by.forEach((items, caste) => {
      const cl = items.map((i) => i.cls || 'MISSING'), valid = [...new Set(cl.filter((x) => VALID.includes(x)))];
      const cls = valid.length > 1 ? 'CONFLICT' : valid.length === 1 ? valid[0] : cl.includes('UNCLEAR') ? 'UNCLEAR' : 'MISSING';
      const used = items.find((i) => i.cls === cls) || items[0];
      out.push({ rec: r, recId: r.id, acNo: r.acNo, ac: r.ac, hab: r.hab, caste, cls, how: cls === 'CONFLICT' ? 'conflict' : used.how || '', items,
        parties: [...new Set(items.filter((i) => i.cls === cls).flatMap((i) => i.parties || []))], src: used.src || '',
        text: items.map((i) => i.leanText).filter(Boolean).join(' | '), shares: used.shares || null, ovr: items.some((i) => i.ovr), cls0: used.cls0 || '', note: used.note || '',
        why: cls === 'CONFLICT' ? 'Two answers for this caste in the same habitation disagree (' + items.map((i) => CLS_LABEL[i.cls] || i.cls).join(' / ') + ').' : (used.why || ''), kw: used.kw || '' });
    });
    return out;
  }

  // ---- habitation conclusion: ONE reported inclination from all four forms (never "multiple") ----
  // Points go to a party from each form; the party with most points is the conclusion. A tie is settled by the form that matters most
  // (CPS first, then Political Parties, Caste, Hotspot). Every point is kept in `ev` so the reasoning can be read and challenged.
  const W = { castePerCaste: 1, rank1: 3, rank2: 1, influencer: 0.5, hotspotMention: 0.5, polScenario: 3, localBody: 2 };
  const FORMS = [['cps', 'CPS & Admin Issues'], ['parties', 'Political Parties'], ['caste', 'Caste Demographics & Dynamics'], ['hotspot', 'Hotspot & Influencer Details']];
  function rankOf(t) {
    const s = clean(t); if (!s) return 0;
    const m = /(\d)\s*(?:st|nd|rd|th)/i.exec(s); if (m) return +m[1];
    if (/ಮೊದಲ|first/i.test(s)) return 1; if (/ಎರಡನೇ|ಎರಡನೆ|second/i.test(s)) return 2; if (/ಮೂರನೇ|ಮೂರನೆ|third/i.test(s)) return 3;
    return 0;
  }
  const single = (t) => leadParty(t).party;
  function concludeHab(r, entries) {
    const P3 = () => ({ BJP: 0, INC: 0, JDS: 0 });
    const F = { cps: P3(), parties: P3(), caste: P3(), hotspot: P3() }, ev = [];
    const give = (form, party, pts, label) => { if (!party || !pts) return; F[form][party] += pts; ev.push({ form, party, pts, label }); };
    // CPS: current political scenario / standing, and the local body scenario
    const ps = leadParty(r.cps && r.cps.polScenario), lb = leadParty(r.cps && r.cps.localBody);
    if (ps.party) give('cps', ps.party, W.polScenario, 'Current political scenario and standing');
    if (lb.party) give('cps', lb.party, W.localBody, 'Current scenario of the local body');
    // Political Parties: position of each party in the habitation
    [['BJP', 'bjpPos'], ['INC', 'incPos'], ['JDS', 'jdsPos']].forEach(([k, f]) => { const rk = rankOf((r.parties || {})[f]); if (rk === 1) give('parties', k, W.rank1, PARTY_LBL[k] + ' is in 1st position'); else if (rk === 2) give('parties', k, W.rank2, PARTY_LBL[k] + ' is in 2nd position'); });
    // Caste: every caste whose final leaning (own answer + influential castes) is one party
    entries.forEach((e) => { if (['BJP', 'INC', 'JDS'].includes(e.cls)) give('caste', e.cls, W.castePerCaste, e.caste + ' leans ' + PARTY_LBL[e.cls]); });
    // Hotspot & influencers: parties of influential persons, and any single party named in a hotspot field
    (r.infl || []).forEach((i) => give('hotspot', single(i.who), W.influencer, 'Influential person' + (i.caste ? ' (' + i.caste + ')' : '') + ' belongs to ' + PARTY_LBL[single(i.who)]));
    ['temples', 'festivals', 'apolitical', 'media', 'social', 'ngos', 'assoc', 'unions', 'rwa'].forEach((k) => give('hotspot', single((r.hot || {})[k]), W.hotspotMention, 'A ' + k + ' entry names ' + PARTY_LBL[single((r.hot || {})[k])]));
    const total = P3(); ['BJP', 'INC', 'JDS'].forEach((k) => { total[k] = FORMS.reduce((a, [f]) => a + F[f][k], 0); });
    const topOf = (o) => { const ks = ['BJP', 'INC', 'JDS'].sort((a, b) => o[b] - o[a]); return o[ks[0]] > 0 && o[ks[0]] > o[ks[1]] ? ks[0] : ''; };
    const formTop = {}; FORMS.forEach(([f]) => { formTop[f] = topOf(F[f]); });
    const hasEv = FORMS.filter(([f]) => F[f].BJP + F[f].INC + F[f].JDS > 0).map(([f]) => f);
    let party = 'UNCLEAR', tie = false, tieBy = '';
    if (hasEv.length) {
      const mx = Math.max(total.BJP, total.INC, total.JDS), tops = ['BJP', 'INC', 'JDS'].filter((k) => total[k] === mx);
      if (tops.length === 1) party = tops[0];
      else { tie = true; let cand = tops;
        for (const [f] of FORMS) { const m = Math.max(...cand.map((k) => F[f][k])); const c2 = cand.filter((k) => F[f][k] === m); if (c2.length < cand.length && m > 0) { cand = c2; if (cand.length === 1) break; } }
        if (cand.length > 1) { // still level: the party whose castes make up most of the habitation (caste % as written)
          const wt = {}; cand.forEach((k) => { wt[k] = 0; });
          (r.castes || []).forEach((c) => { if (wt[c.cls] != null && typeof c.pct === 'number') wt[c.cls] += c.pct; });
          const m = Math.max(...cand.map((k) => wt[k])), c3 = cand.filter((k) => wt[k] === m);
          if (m > 0 && c3.length < cand.length) { cand = c3; tieBy = 'caste share'; }
        } else tieBy = 'form';
        party = cand.length === 1 ? cand[0] : 'UNCLEAR'; }
    }
    const agree = party === 'UNCLEAR' ? 0 : hasEv.filter((f) => formTop[f] === party).length;
    const conf = party === 'UNCLEAR' ? 'none' : agree >= 3 && !tie ? 'high' : agree >= 2 ? 'medium' : 'low';
    const sorted = ['BJP', 'INC', 'JDS'].sort((a, b) => total[b] - total[a]);
    return { party, conf, tie, tieBy, agree, forms: hasEv.length, total, F, formTop, ev, margin: total[sorted[0]] - total[sorted[1]],
      lbParty: lb.party, psParty: ps.party, lbParties: lb.parties, psParties: ps.parties, lbWhy: lb.why, psWhy: ps.why };
  }
  // (re)classify every caste answer of a dataset and give each habitation its concluded inclination. Safe to run on older saved datasets.
  function enrichPolitics(ds) {
    (ds.records || []).forEach((r) => {
      const inf = influentialCastes(r);
      (r.castes || []).forEach((c) => {
        if (!c.ovr) { const k = classifyInclination(c.leanText); c.ans = k.cls; c.ansParties = k.parties; c.how = k.how; c.shares = k.shares; c.kw = k.kw; c.why = k.why; c.cls = k.cls; resolveCaste(c, inf); }
        else c.parties = c.parties || [];
        c.lean = leanOf(c.cls);
      });
      r.conc = concludeHab(r, entriesOf(r));
      r.polCat = r.conc.party;
      delete r.leanShare; delete r.leanTop; delete r.leanCoverage;
    });
    return ds;
  }

  const POL = { MIN_HABS: 5, HIGH_SHARE: 0.8, CONFLICT_SHARE: 0.25 };
  const FLAGS = [
    ['single', 'Single-party concentration', 'caste', 'Every available answer for this caste names the same party. That is the reported inclination in these records, not unanimous support by the caste. Check whether more habitations should be surveyed.'],
    ['high', 'High political concentration', 'caste', 'Most answers for this caste name the same party. Treat it as the dominant reported inclination only; look at the few different answers before drawing a wider conclusion.'],
    ['coverage', 'Insufficient caste coverage', 'caste', 'This caste appears in too few surveyed habitations for a wider assessment. Show it as a small sample and do not generalise.'],
    ['conflict', 'Conflicting responses', 'both', 'Habitations report different parties for this caste (or two answers inside one habitation disagree). Compare the original wording; the difference may be real local variation or a recording slip.'],
    ['unclear', 'Unclear inclination', 'record', 'No party could be read from this answer. Read the original text and, if it does state an inclination, record it clearly in the Master sheet.'],
    ['split', 'Split inclination', 'record', 'Several parties are named with no clear leader. Check whether the original says one party is ahead; if so, add it to the Master sheet.'],
    ['review', 'Automated classification requiring review', 'record', 'This class came from interpreting wording (a "more/most" cue, an "equal" word or stated percentages), not from a plain single party name. Check it against the original Kannada or English text.'],
    ['missing', 'Missing inclination', 'record', 'A caste is recorded but its inclination field is blank. Ask the field team to fill it or confirm there is no information.'],
    ['mismatch', 'Possible classification mismatch', 'record', 'The wording and the automated class may not agree. Read the original text; if the class is wrong, record the correction in the Political Review sheet.'],
  ];
  const FLAGBY = Object.fromEntries(FLAGS.map((f) => [f[0], { code: f[0], label: f[1], scope: f[2], action: f[3] }]));

  function politicalAnalysis(records, opts) {
    const P = Object.assign({}, POL, (opts && opts.params) || {});
    const entries = [];
    records.forEach((r) => entriesOf(r).forEach((e) => entries.push(e)));
    // ---- per caste
    const cm = new Map();
    entries.forEach((e) => {
      let o = cm.get(e.caste);
      if (!o) { o = { name: e.caste, habs: 0, BJP: 0, INC: 0, JDS: 0, MULTI: 0, UNCLEAR: 0, CONFLICT: 0, MISSING: 0, entries: [], numeric: 0, multiNames: {} }; cm.set(e.caste, o); }
      o.habs++; o[e.cls]++; o.entries.push(e); if (e.shares) o.numeric++;
      if (e.cls === 'MULTI' && e.parties.length) { const k = e.parties.map((x) => PARTY_LBL[x]).join(' + '); o.multiNames[k] = (o.multiNames[k] || 0) + 1; }
    });
    const castes = [...cm.values()].map((o) => {
      o.valid = o.BJP + o.INC + o.JDS + o.MULTI; o.responded = o.valid + o.UNCLEAR + o.CONFLICT;
      const pv = ['BJP', 'INC', 'JDS'].sort((a, b) => o[b] - o[a]); o.topParty = pv[0]; o.topN = o[pv[0]]; o.secondN = o[pv[1]];
      o.topShare = o.valid ? o.topN / o.valid : 0;
      o.allOne = o.valid >= 1 && o.topN === o.valid;     // every valid entry names the same single party
      o.small = o.habs < P.MIN_HABS;
      return o;
    });
    // ---- habitation-level distribution (overall and per constituency)
    const blank = () => ({ BJP: 0, INC: 0, JDS: 0, UNCLEAR: 0, recs: 0, used: 0, high: 0, medium: 0, low: 0 });
    const hab = blank(), byAC = new Map();
    records.forEach((r) => { const c = r.polCat || 'UNCLEAR', cf = (r.conc && r.conc.conf) || 'none'; let a = byAC.get(r.acNo); if (!a) { a = blank(); a.acNo = r.acNo; a.name = r.ac; byAC.set(r.acNo, a); }
      [hab, a].forEach((o) => { o[c]++; o.recs++; if (o[cf] != null) o[cf]++; }); });
    const fin = (o) => { o.used = o.recs - o.UNCLEAR; return o; }; fin(hab); byAC.forEach(fin);
    // ---- flags
    const rows = [], groups = [];
    const rowOf = (code, e, extra) => Object.assign({ code, label: FLAGBY[code].label, caste: e.caste, acNo: e.acNo, ac: e.ac, hab: e.hab, recId: e.recId, text: e.text, cls: e.cls, clsLabel: clsText(e.cls, e.parties), parties: e.parties, how: e.how, ovr: e.ovr, action: FLAGBY[code].action }, extra || {});
    castes.forEach((o) => {
      const dist = ['BJP', 'INC', 'JDS', 'MULTI', 'UNCLEAR'].filter((k) => o[k]).map((k) => (PARTY_LBL[k] || (k === 'MULTI' ? 'Multiple' : 'Unclear')) + ' ' + o[k]).join(' · ');
      const grp = (code, ents, note) => groups.push({ code, label: FLAGBY[code].label, caste: o.name, n: ents.length, entries: ents.map((e) => rowOf(code, e)), dist, note, action: FLAGBY[code].action, valid: o.valid, habs: o.habs });
      if (o.allOne && o.valid >= 2) grp('single', o.entries.filter((e) => VALID.includes(e.cls)), 'All ' + o.valid + ' available answers name ' + PARTY_LBL[o.topParty] + '.');
      else if (o.valid >= P.MIN_HABS && o.topShare >= P.HIGH_SHARE && !o.allOne) grp('high', o.entries.filter((e) => VALID.includes(e.cls)), o.topN + ' of ' + o.valid + ' available answers (' + Math.round(o.topShare * 100) + '%) name ' + PARTY_LBL[o.topParty] + '.');
      if (o.small) grp('coverage', o.entries, 'Only ' + o.habs + ' surveyed habitation' + (o.habs === 1 ? '' : 's') + ' (minimum ' + P.MIN_HABS + ').');
      if (o.secondN >= 2 && o.valid && o.secondN / o.valid >= P.CONFLICT_SHARE) grp('conflict', o.entries.filter((e) => VALID.includes(e.cls)), 'Habitations report different parties: ' + dist + '.');
    });
    entries.forEach((e) => {
      const add = (code) => rows.push(rowOf(code, e));
      if (e.cls === 'UNCLEAR') add('unclear');
      if (e.cls === 'MULTI') rows.push(rowOf('split', e, { note: e.parties.length ? 'Parties named: ' + e.parties.map((x) => PARTY_LBL[x]).join(', ') + '.' : '' }));
      if (e.cls === 'MISSING') add('missing');
      if (e.cls === 'CONFLICT') rows.push(rowOf('conflict', e, { note: e.why }));
      if (!e.ovr && ['lead', 'equal', 'unnamed-split', 'numeric', 'partial-share', 'resolved', 'influential'].includes(e.how)) rows.push(rowOf('review', e, { note: { lead: 'Decided by a "more/most" wording cue.', equal: 'Decided by an "equal / half" wording cue.', 'unnamed-split': 'Read as split from "50-50" or "two parties" without party names.', numeric: 'Decided from the percentages written in the answer' + (e.shares ? ' (' + Object.keys(e.shares).map((k) => PARTY_LBL[k] + ' ' + e.shares[k] + '%').join(', ') + ').' : '.'), 'partial-share': 'Several parties named but only some have a percentage.', resolved: 'The answer named several parties; the influential-castes column of one of them settled it.', influential: 'The answer is empty or unclear; the leaning comes from the influential-castes column of the Political Parties form.' }[e.how] }));
      if (!e.ovr && e.why && e.cls !== 'CONFLICT') rows.push(rowOf('mismatch', e, { note: e.why }));
    });
    const counts = {};
    FLAGS.forEach(([code]) => {
      const g = groups.filter((x) => x.code === code), r = rows.filter((x) => x.code === code);
      const ids = new Set(); g.forEach((x) => x.entries.forEach((e) => ids.add(e.recId + '|' + e.caste))); r.forEach((e) => ids.add(e.recId + '|' + e.caste));
      counts[code] = { groups: g.length, rows: r.length, records: ids.size };
    });
    const cnt = (k) => entries.filter((e) => e.cls === k).length;
    return { params: P, entries, castes, hab, byAC: [...byAC.values()], groups, rows, counts,
      totals: { entries: entries.length, valid: entries.filter((e) => VALID.includes(e.cls)).length, unclear: cnt('UNCLEAR'), conflict: cnt('CONFLICT'), missing: cnt('MISSING'), reviewed: entries.filter((e) => e.ovr).length, conc: { high: hab.high, medium: hab.medium, low: hab.low, none: hab.UNCLEAR }, numeric: entries.filter((e) => e.shares).length } };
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
  // Dates are read the way the workbook heading says: mm-dd-yyyy (06-11-2026 is 11 June). Real Excel date cells are never ambiguous.
  // A text date that can only be day-first (13-11-2026) is still read correctly, but is reported so it can be fixed at source.
  const DATE_RX = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[ T,].*)?$/;
  const mdy = (iso) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.slice(5, 7) + '-' + iso.slice(8, 10) + '-' + iso.slice(0, 4) : iso || '');
  function parseDate(v, order) {
    if (v instanceof Date && !isNaN(v)) {
      const d = new Date(v.getTime() + 12 * 3600e3); // guard against tz shift on whole-day values
      return { iso: d.toISOString().slice(0, 10) };
    }
    if (typeof v === 'number' && v > 30000 && v < 80000) return parseDate(new Date(Math.round((v - 25569) * 86400000)));
    if (typeof v === 'string') {
      const m = v.trim().match(DATE_RX);
      if (m) {
        const x = +m[1], y = +m[2];
        const dayFirst = x > 12 && y <= 12 ? true : y > 12 && x <= 12 ? false : order === 'dmy';   // a part above 12 settles that value
        const mo = dayFirst ? y : x, d = dayFirst ? x : y;
        if (mo < 1 || mo > 12 || d < 1 || d > 31) return { iso: '' };
        return { iso: `${m[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`, dayFirst, proof: x > 12 || y > 12, text: String(v).trim() };
      }
      const d = new Date(v);
      if (!isNaN(d)) return parseDate(d);
    }
    return { iso: '' };
  }
  const toISO = (v) => parseDate(v).iso;
  // The column heading says mm-dd-yyyy. If the text dates in it can only be day-first (13-11-2026 and none like 11-13-2026), the staff
  // typed the whole column day-first, so reading it month-first would scramble it: read it day-first and report it.
  function textDateOrder(vals) {
    let dmy = 0, mdy = 0;
    const texts = vals.filter((v) => typeof v === 'string' && DATE_RX.test(v.trim()));
    texts.forEach((v) => { const m = v.trim().match(DATE_RX); if (+m[1] > 12 && +m[2] <= 12) dmy++; else if (+m[2] > 12 && +m[1] <= 12) mdy++; });
    if (dmy <= mdy) return { order: 'mdy', dmy, mdy };
    // evidence of day-first typing: accept it only if reading everything that way also gives the tighter survey period
    const span = (o) => { const t = texts.map((v) => Date.parse(parseDate(v, o).iso + 'T00:00:00Z')).filter((x) => !isNaN(x)); return t.length ? Math.max(...t) - Math.min(...t) : 0; };
    return { order: span('dmy') <= span('mdy') ? 'dmy' : 'mdy', dmy, mdy };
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
    review: /^political\s+(classification\s+)?(review|overrides?|corrections?)$/i,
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

    const nowMs = opts.now || Date.now();
    // A date far from all the others whose day and month, swapped, fall inside the survey period is almost certainly a typing slip
    // (Excel and people mix up 06-11 and 11-06). Those are corrected, counted, and listed so the Excel can be fixed at source.
    const tOrder = textDateOrder(M.rows.map(({ r }) => r[C.date]));
    const rawDates = M.rows.map(({ r }) => parseDate(r[C.date], tOrder.order));
    if (tOrder.order === 'dmy') {
      const n = rawDates.filter((x) => x.text).length;
      issue('warn', 'date-not-mmddyyyy', names.master, '', '', '', n + ' dates are typed as text day-first (for example ' + (rawDates.find((x) => x.text && x.proof) || {}).text + ') although the heading says mm-dd-yyyy. The whole column was read day-first so the dates are right. Enter dates as mm-dd-yyyy.');
    }
    const swapped = new Map();
    {
      const isos = rawDates.map((x) => x.iso).filter(Boolean).sort();
      if (isos.length >= 5) {
        const dayNo = (iso) => Date.parse(iso + 'T00:00:00Z') / 864e5, med = dayNo(isos[Math.floor(isos.length / 2)]);
                rawDates.forEach((x, i) => {
          if (!x.iso || Math.abs(dayNo(x.iso) - med) <= 60) return;
          const [y, m, d] = x.iso.split('-');
          if (+d > 12 || m === d) return;
          const sw = y + '-' + d + '-' + m, sd = dayNo(sw);
          if (Math.abs(sd - med) <= 60 && sd * 864e5 <= nowMs + 36 * 3600e3) swapped.set(i, sw);
        });
      }
    }
    const recs = [];
    M.rows.forEach(({ r }, ri) => {
      const line = M.hi + ri + 2;
      const ac = num(r[C.acNo]);
      const habRaw = clean(r[C.hab]);
      if (ac == null || !habRaw) return;
      const pd = rawDates[ri], date = swapped.get(ri) || pd.iso;
      if (swapped.has(ri)) { bump('date-swapped'); issue('warn', 'date-swapped', names.master, line, acName[ac] || ac, habRaw, 'Date ' + mdy(pd.iso) + ' is far from all the other dates, so day and month look swapped. ' + mdy(date) + ' was used. Correct it in Excel (mm-dd-yyyy).'); }
      if (!date) issue('warn', 'bad-date', names.master, line, acName[ac] || ac, habRaw, 'Date could not be read');
      else {
        if (pd.text && ((pd.dayFirst && tOrder.order === 'mdy' && pd.proof) || (!pd.dayFirst && tOrder.order === 'dmy' && pd.proof))) issue('warn', 'date-not-mmddyyyy', names.master, line, acName[ac] || ac, habRaw, 'Date "' + pd.text + '" is not mm-dd-yyyy. It was read as ' + mdy(date) + '. Enter it as mm-dd-yyyy.');
        if (Date.parse(date + 'T00:00:00Z') > nowMs + 36 * 3600e3) issue('warn', 'date-future', names.master, line, acName[ac] || ac, habRaw, 'Date ' + mdy(date) + ' is in the future. Check that month and day are the right way round (mm-dd-yyyy).');
      }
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
        // HOSTED-FIX 1: the caste total and contact list are derived from the caste blocks,
        // so they must travel with them. Without this a merged habitation lost its contacts.
        newer.pctSum = older.pctSum;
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

    // OPTIONAL sheet "Political Review": a person's correction of one caste's political classification in one habitation.
    // The original answer is never changed. The automatic class is kept next to the correction, and every correction is counted and shown as reviewed.
    if (names.review) {
      const RV = readAOA(XLSX, wb, names.review, (r) => r && r.some((c) => /^(habitation|village)/i.test(String(c || '').trim())));
      const rf = colFinder(RV.headers);
      const cAc = rf('AC No'), cHab = rf('Habitation') >= 0 ? rf('Habitation') : rf('Village'), cCaste = rf('Caste'), cNew = rf('Corrected'), cNote = rf('Reviewer note');
      const corr = (v) => {
        const t = clean(v).toLowerCase().replace(/[^a-z0-9ಀ-೿]/g, '');
        if (!t) return null;
        if (/^(bjp|ಬಿಜೆಪಿ)/.test(t)) return 'BJP';
        if (/^(inc|congress|ಕಾಂಗ್ರೆಸ್)/.test(t)) return 'INC';
        if (/^(jds|jd|ಜೆಡಿಎಸ್)/.test(t)) return 'JDS';
        if (/^(multi|multiple|split|mixed|both)/.test(t)) return 'MULTI';
        if (/^unclear/.test(t)) return 'UNCLEAR';
        return undefined;
      };
      if (cHab < 0 || cCaste < 0 || cNew < 0) issue('warn', 'review-invalid', names.review, '', '', '', 'The Political Review sheet needs the columns: AC No, Habitation, Caste, Corrected classification. It was not applied.');
      else RV.rows.forEach(({ r }, ri) => {
        const line = RV.hi + ri + 2, hab = clean(r[cHab]), nc = corr(r[cNew]);
        if (!hab && !clean(r[cNew])) return;
        if (nc === null) return;
        const ac = cAc >= 0 ? num(r[cAc]) : null;
        if (nc === undefined) { issue('warn', 'review-invalid', names.review, line, acName[ac] || '', hab, 'Corrected classification "' + clean(r[cNew]) + '" is not one of BJP, INC, JD(S), Multiple, Unclear.'); return; }
        const rec = records.find((x) => (ac == null || x.acNo === ac) && keyHab(x.hab) === keyHab(hab));
        const cname = canonCaste(r[cCaste]).name;
        const items = rec ? rec.castes.filter((c) => !c.sub && c.name === cname) : [];
        if (!items.length) { issue('warn', 'review-unmatched', names.review, line, acName[ac] || '', hab, 'No ' + (cname || 'caste') + ' answer found for this habitation, so the correction was not applied.'); return; }
        items.forEach((c) => { c.cls0 = classifyInclination(c.leanText).cls; c.cls = nc; c.ovr = true; c.how = 'override'; c.why = ''; c.note = clean(r[cNote]); });
        bump('political-reviewed');
      });
    }
    enrichPolitics({ records });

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
    // dates far from the rest of the survey are almost always a day/month mix-up: flag them (they are not changed)
    {
      const ds0 = records.map((r) => r.date).filter(Boolean).sort();
      if (ds0.length >= 5) {
        const med = Date.parse(ds0[Math.floor(ds0.length / 2)] + 'T00:00:00Z');
        records.forEach((r) => {
          if (!r.date) return;
          const off = Math.round((Date.parse(r.date + 'T00:00:00Z') - med) / 864e5);
          if (Math.abs(off) > 60) issue('warn', 'date-outlier', names.master, r.line, r.ac, r.hab, 'Date ' + mdy(r.date) + ' is ' + Math.abs(off) + ' days ' + (off < 0 ? 'before' : 'after') + ' the typical survey date (' + mdy(ds0[Math.floor(ds0.length / 2)]) + '). Check month and day are the right way round (mm-dd-yyyy).');
        });
      }
    }
    const latest = records.map((r) => r.date).filter(Boolean).sort().pop() || '';
    const firstDay = records.map((r) => r.date).filter(Boolean).sort()[0] || '';
    const acList = Object.keys(acName).map(Number).sort((a, b) => a - b).map((n) => {
      const ts = byAC[n] || [];
      const recsAC = records.filter((r) => r.acNo === n);
      const staff = [...new Set(recsAC.map((r) => r.by).filter(Boolean))];
      return { acNo: n, name: acName[n], staff: staff.join(', '), target: ts.length, completed: ts.filter((t) => t.status === 'Completed').length, started: ts.filter((t) => t.status !== 'Not started').length, submitted: recsAC.length };
    });
    const dataset = {
      v: 1, builtAt: new Date().toISOString(), sourceName: opts.fileName || '', latest, firstDay,
      sheets: names, catCounts, rawRows: recs.length,
      coverageSource: catDefs.map(([k], ci) => (names[k] ? 'sheet' : flagCol[ci] >= 0 ? 'top-sheet-flag' : 'none')),
      records,
      targets, acs: acList, issues, fixes,
    };
    return dataset;
  }

  // ---------- Excel export of the cleaned data ----------
  const LEAN_LABEL = { BJP: 'BJP', INC: 'INC', JDS: 'JD(S)', SPLIT: 'Multiple / split', '': '' };
  function buildExport(XLSX, ds) {
    const wb = XLSX.utils.book_new();
    const head = ['Date', 'AC No', 'AC Name', 'Submitted by', 'Habitation', 'Approx. population', 'Taluk Panchayat', 'Zilla Panchayat', 'Hobli'];
    for (let i = 1; i <= 8; i++) { const L = i <= 5 ? 'Caste ' + i : 'Sub-caste ' + (i - 5); head.push(L + ' name', L + ' %', L + ' inclination (clean)', L + ' inclination (as written)', L + ' influencers'); }
    head.push('BJP position', 'BJP leaders', 'BJP influential castes', 'BJP remarks', 'INC position', 'INC leaders', 'INC influential castes', 'INC remarks',
      'JD(S) position', 'JD(S) leaders', 'JD(S) influential castes', 'JD(S) remarks', 'Other parties', 'Other party position', 'Other party leaders', 'Other party castes', 'Other party remarks',
      'Temples / Mathas', 'Festivals', 'Apolitical individuals', 'Media / journalists', 'Social media influencers', 'NGOs', 'Caste associations', 'Labour unions', 'Resident welfare associations',
      'Major administrative issues', 'Local body scenario', 'Political scenario',
      'Concluded inclination (all four forms)', 'Confidence', 'BJP points', 'INC points', 'JD(S) points', 'Local body leans', 'Political standing leans', 'Main caste % total', 'Issue themes', 'Data notes');
    const aoa = [head];
    ds.records.forEach((r) => {
      const row = [mdy(r.date), r.acNo, r.ac, r.by, r.hab, r.cps.pop == null ? '' : r.cps.pop, r.cps.taluk, r.cps.zilla, r.cps.hobli];
      for (let s = 1; s <= 8; s++) {
        const c = r.castes.find((x) => x.slot === s), inf = r.infl.find((x) => x.slot === s);
        row.push(c ? c.name : '', c && c.pct != null ? c.pct : '', c ? (c.cls && c.cls !== 'MISSING' ? clsText(c.cls, c.parties) : '') + (c && c.ovr ? ' (reviewed)' : '') : '', c ? c.leanText : '', inf ? (inf.who + (inf.phones.length ? ' ' + inf.phones.join(', ') : '')).trim() : '');
      }
      const P = r.parties, H = r.hot, C = r.cps;
      row.push(P.bjpPos, P.bjpLead, P.bjpCastes, P.bjpRem, P.incPos, P.incLead, P.incCastes, P.incRem, P.jdsPos, P.jdsLead, P.jdsCastes, P.jdsRem, P.othParty, P.othPos, P.othLead, P.othCastes, P.othRem,
        H.temples, H.festivals, H.apolitical, H.media, H.social, H.ngos, H.assoc, H.unions, H.rwa, C.issues, C.localBody, C.polScenario);
      const notes = ds.issues.filter((i) => i.hab === r.hab && i.sheet === ds.sheets.master && i.sev === 'warn').map((i) => i.msg).join(' | ');
      const cc = r.conc || { total: {}, conf: '' };
      row.push(PARTY_LBL[r.polCat] || 'Unclear', cc.conf === 'none' ? '' : cc.conf, cc.total.BJP, cc.total.INC, cc.total.JDS, PARTY_LBL[cc.lbParty] || (cc.lbParties && cc.lbParties.length > 1 ? cc.lbParties.join(' + ') + ' level' : ''), PARTY_LBL[cc.psParty] || (cc.psParties && cc.psParties.length > 1 ? cc.psParties.join(' + ') + ' level' : ''), r.pctSum, (C.themes || []).join(', '), notes);
      aoa.push(row);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Cleaned Master');

    const cov = [['Sl. No.', 'AC No', 'AC Name', 'Village', 'Total Voters', 'Caste', 'Parties', 'Hotspots', 'CPS & Admin', 'Status', 'Row in Master']];
    ds.targets.forEach((t) => cov.push([t.n, t.acNo, t.ac, t.village, t.voters, ...t.flags.map((x) => (x ? 1 : 0)), t.status, t.inMaster === undefined ? '' : (t.inMaster ? 'Yes' : 'No')]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cov), 'Coverage Tracker');

    const inf = [['Date', 'AC', 'Habitation', 'Submitted by', 'Caste', 'Contact person (text)', 'Mobile', 'Unusable numbers']];
    ds.records.forEach((r) => r.infl.forEach((i) => inf.push([mdy(r.date), r.ac, r.hab, r.by, i.caste, i.who, i.phones.join(', '), i.badPhones.join(', ')])));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(inf), 'Influencers');

    // political analysis: caste-level summary and every flagged answer, with the original wording
    const pa = politicalAnalysis(ds.records);
    const cs = [['Caste', 'Habitations with this caste', 'BJP-dominant', 'INC-dominant', 'JD(S)-dominant', 'Multiple parties / split', 'Unclear', 'Conflicting', 'Missing', 'Valid answers', 'Small sample (under ' + POL.MIN_HABS + ' habitations)', 'Answers with stated percentages']];
    pa.castes.sort((a, b) => b.habs - a.habs || a.name.localeCompare(b.name)).forEach((o) => cs.push([o.name, o.habs, o.BJP, o.INC, o.JDS, o.MULTI, o.UNCLEAR, o.CONFLICT, o.MISSING, o.valid, o.small ? 'Yes' : '', o.numeric]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cs), 'Caste Inclination');
    const pf = [['Issue category', 'Affected records', 'AC No', 'AC Name', 'Habitation', 'Caste', 'Original response', 'Automated classification', 'Detail', 'Suggested action', 'Corrected classification', 'Reviewer note']];
    pa.groups.forEach((g) => g.entries.forEach((e) => pf.push([g.label, g.n, e.acNo, e.ac, e.hab, e.caste, e.text, e.clsLabel + (e.ovr ? ' (reviewed)' : ''), g.note, g.action, '', ''])));
    pa.rows.forEach((e) => pf.push([e.label, 1, e.acNo, e.ac, e.hab, e.caste, e.text, e.clsLabel + (e.ovr ? ' (reviewed)' : ''), e.note || '', e.action, '', '']));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(pf), 'Political Flags');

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

  const api = { cleanWorkbook, buildExport, classifyLean, classifyInclination, enrichPolitics, politicalAnalysis, entriesOf, concludeHab, influentialCastes, leadParty, clsText, CLS_LABEL, FLAGS, FORMS, W, POL, canonCaste, pct, phones, text, themesIn, validateWorkbook, validateDataset };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LSA = api;
})(typeof window !== 'undefined' ? window : globalThis);

