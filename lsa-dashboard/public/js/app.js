(function(){
'use strict';
const $=(s,r)=> (r||document).querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf=new Intl.NumberFormat('en-IN');
const fmtN=n=>n==null||n===''?'–':nf.format(n);
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
// every date in the dashboard is shown as mm-dd-yyyy, the same as the Excel heading
const fd=d=>{if(!d)return '–';const [y,m,dd]=d.split('-');return m+'-'+dd+'-'+y;};
const fdl=fd;
const PARTY={BJP:{n:'BJP',c:'var(--bjp)',k:'bjp'},INC:{n:'INC',c:'var(--inc)',k:'inc'},JDS:{n:'JD(S)',c:'var(--jds)',k:'jds'}};
const LEANLBL={BJP:'BJP',INC:'INC',JDS:'JD(S)',MULTI:'Multiple',SPLIT:'Multiple',UNCLEAR:'Unclear',CONFLICT:'Conflicting',MISSING:'Missing',NONE:'No data',UNK:'Unclear','':'Unclear'};
const LEANCLS={BJP:'bjp',INC:'inc',JDS:'jds',MULTI:'split',SPLIT:'split'};
// the five reported-inclination categories, in the order they are drawn
const HCATS=[['BJP','BJP','var(--bjp)'],['INC','INC','var(--inc)'],['JDS','JD(S)','var(--jds)'],['UNCLEAR','Unclear (no party, or exact tie)','var(--unk)']];
const CATS=[['BJP','BJP-dominant','var(--bjp)'],['INC','INC-dominant','var(--inc)'],['JDS','JD(S)-dominant','var(--jds)'],['MULTI','Multiple parties / split','var(--close)'],['UNCLEAR','Unclear','var(--unk)']];
const FIXLBL={
 'placeholder-cleared':['Placeholders such as "Na", "No", "ಇಲ್ಲ" turned into blanks','Answers that only said "none" no longer count as content.'],
 'percent-fraction-fixed':['Percentages typed as fractions converted (0.4 → 40%)','Excel had stored 40% as 0.4 in these cells.'],
 'ac-name-standardised':['AC names standardised to the target list','For example "Kudachi" → "Kudachi (SC)", matched on AC number.'],
 'duplicate-merged':['Duplicate habitation rows merged','Same AC and habitation twice in Master; the later row is kept and blanks are filled from the earlier one.'],
 'habitation-spelling-matched':['Habitation spellings matched to the target list','Spelling differences of up to two letters inside the same AC.'],
 'duplicate-in-caste':['Habitation repeated inside a category sheet','Counted once in coverage.'],
 'percent-date-corrupted':['Percentages Excel turned into dates','Cannot be recovered. Left blank, needs re-entry at the source.'],
 'phone-invalid':['Contact numbers that are not 10-digit mobiles','Too short, too long or not starting with 6–9.'],
 'percent-sum-off':['Habitations whose caste percentages do not add up','Main castes total below 70% or above 110%.'],
 'political-reviewed':['Political classifications corrected by a reviewer','Taken from the "Political Review" sheet. The original answer is kept next to the correction.'],
 'date-swapped':['Dates with day and month swapped, corrected','A date far from all the others whose day and month, swapped, fit the survey period. Correct it in Excel (mm-dd-yyyy).']
};
const THEMEORDER=['Roads','Drinking water','Drainage & sanitation','Electricity & street lights','Health','Schools & education','Farming & irrigation','Jobs & livelihood','Housing & land','Transport','Welfare schemes'];
const TABS=[['overview','Overview'],['master','Master – Final'],['caste','Caste Demographics'],['parties','Political Parties'],['hot','Hotspots & Influencers'],['cps','CPS & Admin Issues'],['quality','Data quality']];
const TITLES={overview:'Overview',master:'Master – Final',caste:'Caste Demographics & Dynamics',parties:'Political Parties',hot:'Hotspot & Influencer Details',cps:'CPS & Admin Issues',quality:'Data quality'};
const ICON={
 home:'<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
 table:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
 users:'<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5a3 3 0 0 1 0 6M18 14c2 .7 3 2.6 3 6"/>',
 flag:'<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
 pin:'<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
 wrench:'<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
 trend:'<path d="M3 17l6-6 4 4 8-9"/><path d="M15 6h6v6"/>',
 alert:'<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
 vote:'<path d="M4 13l8-9 8 9"/><path d="M6 11v9h12v-9"/><path d="M10 20v-5h4v5"/>',
 scale:'<path d="M12 3v18M5 7h14"/><path d="M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/>',
 drop:'<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
 file:'<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
 temple:'<path d="M3 21h18M5 21V11M19 21V11M9 21v-6h6v6"/><path d="M12 3l9 6H3z"/>',
 festival:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
 person:'<circle cx="12" cy="8" r="3.5"/><path d="M5 21c0-4 3-6.5 7-6.5s7 2.5 7 6.5"/>',
 media:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
 social:'<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6"/>',
 heart:'<path d="M12 20s-8-4.8-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.2 12 20 12 20z"/>',
 hammer:'<path d="M14 4l6 6-2 2-6-6z"/><path d="M12 8L4 16v4h4l8-8"/>',
 building:'<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M11 21v-3h2v3"/>',
 road:'<path d="M8 3L4 21M16 3l4 18M12 4v3M12 10v4M12 17v3"/>',
 trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
 cross:'<path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z"/>',
 school:'<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V17c0 1.5 3 3 6 3s6-1.5 6-3v-5.5"/>',
 bolt:'<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
 brief:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4h6v3M3 13h18"/>',
 sprout:'<path d="M12 21v-9"/><path d="M12 12c0-4-3-6-7-6 0 4 3 6 7 6z"/><path d="M12 14c0-3 2.5-5 6-5 0 3-2.5 5-6 5z"/>',
 bus:'<rect x="4" y="3" width="16" height="14" rx="2"/><path d="M4 11h16M7 21v-4M17 21v-4"/>',
 gift:'<rect x="3" y="8" width="18" height="4"/><path d="M5 12v9h14v-9M12 8v13"/><path d="M12 8C10 3 6 4 7.5 7M12 8c2-5 6-4 4.5-1"/>',
 landmark:'<path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18"/>',
 phone:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
 target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>'
};
const ico=n=>`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]||''}</svg>`;
const THEMEICON={'Roads':'road','Drinking water':'drop','Drainage & sanitation':'trash','Electricity & street lights':'bolt','Health':'cross','Schools & education':'school','Farming & irrigation':'sprout','Jobs & livelihood':'brief','Housing & land':'home','Transport':'bus','Welfare schemes':'gift'};
const thIco=t=>ico(THEMEICON[t]||'alert');
const ic=n=>`<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]||''}</svg>`;
const TABALIAS={habs:'master',politics:'parties',issues:'cps',people:'hot'};   // old links keep working
const normTab=k=>{k=TABALIAS[k]||k;return TABS.some(t=>t[0]===k)?k:null;};

let full=null, ds=null, openDay=null, tab=(location.hash||'#overview').slice(1), openAC=null, loadState='loading';
let session=null, profile=null, appState=null, knownVersion=-1, stopSub=null, authMsg='', authOk=false, authBusy=false, authEmail='', loadErr='', uploading=false, upState=null, recovery=/type=recovery/.test(location.hash+location.search);
const isAdmin=()=>!!profile&&profile.role==='admin';
const G={ac:'',lean:'',caste:'',conf:''};   // dashboard-wide filters (constituency, lean, caste)
const filt={ac:'',lean:'',q:'',pq:'',pac:'',pparty:'',iq:'',itheme:'',qtype:'',cq:'',cac:'',ccaste:'',ppq:'',ppac:'',hq:'',hac:'',hfield:'',vac:'',vcode:'',vcaste:'',vq:'',lpq:'',lbp:'',psp:'',lpd:''};
tab=normTab(tab)||'overview';

// ---------- small render helpers ----------
const dot=c=>`<span class="dot" style="background:${c}"></span>`;
function legend(items){return `<div class="legend">${items.map(([c,l])=>`<span>${dot(c)}${esc(l)}</span>`).join('')}</div>`;}
function stack(segs,thin){const t=segs.reduce((a,s)=>a+s.v,0)||1;return `<div class="stack${thin?' thin':''}" role="img" aria-label="${esc(segs.map(s=>s.l+' '+Math.round(s.v/t*100)+'%').join(', '))}">${segs.filter(s=>s.v>0).map(s=>`<i data-tip="${esc(s.l)}: ${s.f||Math.round(s.v/t*100)+'%'}" style="flex:${s.v} 1 0;background:${s.c}"></i>`).join('')}</div>`;}
const CONFL={high:'High',medium:'Medium',low:'Low'};
// the habitation's concluded inclination: one party, with how sure we are and the points behind it
function chipConc(r){const c=r.conc;if(!c||r.polCat==='UNCLEAR')return chipLean('UNCLEAR');const t=c.total;return `<span class="chip ${LEANCLS[r.polCat]||''}" data-tip="${esc(CONFL[c.conf]+' confidence: '+c.agree+' of '+c.forms+' forms with evidence agree. Points BJP '+t.BJP+' · INC '+t.INC+' · JD(S) '+t.JDS+(c.tie?' (tie settled by the more important form)':''))}">${esc(LEANLBL[r.polCat])}</span><span class="conf ${c.conf}" data-tip="${esc(CONFL[c.conf]+' confidence')}"><i></i><i></i><i></i></span>`;}
function chipLean(k){const kk=LEANCLS[k]||'';return `<span class="chip ${kk}">${esc(LEANLBL[k]||'Unclear')}</span>`;}
function chipCls(c){const k=c.cls||'MISSING';const nm=k==='MULTI'&&(c.parties||[]).length?'Multiple: '+c.parties.map(p=>PARTY[p].n).join(' + '):LEANLBL[k]||k;return `<span class="chip ${LEANCLS[k]||''}" data-tip="${esc((c.how==='override'?'Corrected by a reviewer':'Leaning read from: '+(c.src||'its answer'))+(c.cls0?' · automatic class was '+(LEANLBL[c.cls0]||c.cls0):''))}">${esc(nm)}</span>${c.ovr?'<span class="chip done">reviewed</span>':''}`;}
// counts per category as stacked-bar segments (counts, with the percentage of the bar in the tooltip)
function catSegs(o,cats){cats=cats||CATS;const t=cats.reduce((a,[k])=>a+(o[k]||0),0)||1;return cats.map(([k,l,c])=>({v:o[k]||0,c,l,f:(o[k]||0)+' of '+t+' ('+Math.round((o[k]||0)/t*100)+'%)'}));}
const catLine=o=>CATS.filter(([k])=>o[k]).map(([k])=>`${LEANLBL[k]} ${o[k]}${k==='MULTI'&&o.multiNames&&Object.keys(o.multiNames).length?' ('+Object.entries(o.multiNames).map(([n,v])=>n+' '+v).join(', ')+')':''}`).join(' · ')||'no answers';
function pips(fl){return `<span class="pips" data-tip="Caste · Parties · Hotspots · CPS &amp; Admin" aria-label="${fl.filter(Boolean).length} of 4 forms">${fl.map(x=>`<i class="${x?'on':''}"></i>`).join('')}</span>`;}
function kpi(l,v,s,extra,go){return `<div class="card kpi${go?' go':''}"${go?` data-go="${go}" tabindex="0" role="button"`:''}><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s||''}</div>${extra||''}</div>`;}

// ---------- dashboard-wide filters ----------
const gActive=()=>!!(G.ac||G.lean||G.caste||G.conf);
function scopeOf(f){
  if(!gActive())return f;
  const ok=r=>(!G.ac||String(r.acNo)===G.ac)&&(!G.lean||r.polCat===G.lean)&&(!G.conf||(r.conc&&r.conc.conf===G.conf))&&(!G.caste||r.castes.some(c=>!c.sub&&c.name===G.caste));
  return Object.assign({},f,{records:f.records.filter(ok),acs:G.ac?f.acs.filter(a=>String(a.acNo)===G.ac):f.acs,targets:G.ac?f.targets.filter(t=>String(t.acNo)===G.ac):f.targets});
}
function rescope(){if(!full)return;ds=scopeOf(full);D=derive(ds);openAC=null;openDay=null;renderTabs();render();}
function casteNames(){const m={};full.records.forEach(r=>r.castes.forEach(c=>{if(!c.sub&&c.name)m[c.name]=(m[c.name]||0)+1;}));return Object.keys(m).sort((a,b)=>m[b]-m[a]||a.localeCompare(b));}
const enc=encodeURIComponent;
// "tab;ac=3;lean=BJP;caste=Lingayat" -> switch tab and set filters (anything not named is cleared)
function go(spec){
  const parts=String(spec).split(';');let t=null;const o={};
  parts.forEach(p=>{const i=p.indexOf('=');if(i<0){if(p)t=p;}else o[p.slice(0,i)]=decodeURIComponent(p.slice(i+1));});
  G.ac=o.ac||'';G.lean=o.lean||'';G.caste=o.caste||'';G.conf=o.conf||'';filt.lpd=o.lpd||'';filt.itheme=o.theme||'';filt.hfield=o.field||'';
  if(t&&normTab(t))tab=normTab(t);
  try{history.replaceState(null,'','#'+tab);}catch(e){}
  rescope();window.scrollTo({top:0,behavior:'smooth'});
}

// ---------- derived data ----------
function derive(d){
  const D={};
  D.total=d.targets.length;
  D.done=d.targets.filter(t=>t.status==='Completed').length;
  D.prog=d.targets.filter(t=>t.status==='In progress').length;
  D.byDate={};
  d.records.forEach(r=>{const k=r.firstDate||r.date;if(k)D.byDate[k]=(D.byDate[k]||0)+1;});
  const days=[];
  if(d.firstDay&&d.latest){let t=new Date(d.firstDay+'T12:00:00Z');const end=new Date(d.latest+'T12:00:00Z');while(t<=end){days.push(t.toISOString().slice(0,10));t=new Date(t.getTime()+864e5);}}
  D.days=days;
  const submitDays=Object.keys(D.byDate).sort();
  D.today=D.byDate[d.latest]||0;
  D.prev=submitDays.length>1?D.byDate[submitDays[submitDays.length-2]]:null;
  D.prevDay=submitDays.length>1?submitDays[submitDays.length-2]:null;
  D.warn=d.issues.filter(i=>i.sev==='warn').length;
  D.contacts=d.records.reduce((a,r)=>a+r.infl.length,0);
  // reported inclination: counts of habitation records and of caste answers (see the methodology note on the Political Parties tab)
  D.pol=LSA.politicalAnalysis(d.records);
  D.leanCount=D.pol.hab;
  // castes
  const cm={};
  d.records.forEach(r=>{const pop=r.cps.pop;r.castes.filter(c=>!c.sub&&c.name&&c.pct!=null).forEach(c=>{
    const o=cm[c.name]=cm[c.name]||{name:c.name,people:0,habs:0};
    o.people+=pop?pop*c.pct/100:0;o.habs++;});});   // estimated caste population: used only to order castes, never as supporters of a party
  D.castes=Object.values(cm).sort((a,b)=>b.people-a.people);
  // themes
  const th={};const thAC={};
  d.records.forEach(r=>(r.cps.themes||[]).forEach(t=>{th[t]=(th[t]||0)+1;(thAC[r.acNo]=thAC[r.acNo]||{})[t]=(thAC[r.acNo][t]||0)+1;}));
  D.themes=th;D.themesAC=thAC;D.withIssues=d.records.filter(r=>r.cps.issues).length;
  // staff x date
  D.staff=d.acs.map(a=>{const m={};d.records.filter(r=>r.acNo===a.acNo).forEach(r=>{const k=r.firstDate||r.date;m[k]=(m[k]||0)+1;});return {a,m};});
  // section completion (as marked in the workbook) and what Master actually contains
  D.secDone=[0,1,2,3].map(i=>d.targets.filter(t=>t.flags[i]).length);
  D.secEvid=[0,1,2,3].map(i=>d.targets.filter(t=>t.evidence&&t.evidence[i]).length);
  D.master=d.targets.filter(t=>t.inMaster).length;
  D.fromFlag=(d.coverageSource||[]).some(x=>x==='top-sheet-flag');
  D.secAC=d.acs.map(a=>{const ts=d.targets.filter(t=>t.acNo===a.acNo);return {a,target:ts.length,done:[0,1,2,3].map(i=>ts.filter(t=>t.flags[i]).length)};});
  // caste mix per constituency (share of surveyed population)
  D.casteAC={};D.acPop={};
  d.records.forEach(r=>{const pop=r.cps.pop;if(!pop)return;D.acPop[r.acNo]=(D.acPop[r.acNo]||0)+pop;r.castes.filter(c=>!c.sub&&c.name&&c.pct!=null).forEach(c=>{const o=D.casteAC[r.acNo]=D.casteAC[r.acNo]||{};o[c.name]=(o[c.name]||0)+pop*c.pct/100;});});
  return D;
}
let D=null;

// ---------- tabs ----------
function renderTabs(){
  const on=!!ds;
  $('#tabs').hidden=!on;$('#app').classList.toggle('signedout',!on);
  $('#ptitle').textContent=on?TITLES[tab]:'LSA Habitation Dashboard';
  if(!on){$('#dq').innerHTML='';$('#gbar').hidden=true;return;}
  const cnt={master:ds.records.length,caste:D.secDone[0],parties:D.secDone[1],hot:D.secDone[2],cps:D.secDone[3]};
  const NAV=[['overview','home'],['master','table'],'Survey sections',['caste','users'],['parties','flag'],['hot','pin'],['cps','wrench']];
  const SHORT={overview:'Overview',master:'Master – Final',caste:'Caste Demographics',parties:'Political Parties',hot:'Hotspots & Influencers',cps:'CPS & Admin Issues'};
  $('#tabs').innerHTML=NAV.map(x=>typeof x==='string'?`<div class="navlbl">${x}</div>`:`<button class="tab" role="tab" aria-selected="${x[0]===tab}" data-tab="${x[0]}" ${x[0]!=='overview'&&x[0]!=='master'?`data-tip="${esc(TITLES[x[0]])}: ${cnt[x[0]]} of ${D.total} marked complete"`:''}>${ic(x[1])}<span class="t">${SHORT[x[0]]}</span>${cnt[x[0]]!==undefined?`<span class="n">${cnt[x[0]]}</span>`:''}</button>`).join('');
  // data quality lives on its own, bottom left, away from the presentable tabs
  const warn=full.issues.filter(i=>i.sev==='warn').length,auto=Object.entries(full.fixes||{}).filter(([k])=>FIXLBL[k]&&!['phone-invalid','percent-sum-off','percent-date-corrupted'].includes(k)).reduce((a,[,v])=>a+v,0);
  const pflag=new Set(LSA.politicalAnalysis(full.records).rows.filter(x=>['unclear','review','mismatch','missing','conflict'].includes(x.code)).map(x=>x.recId+'|'+x.caste)).size;
  $('#dq').innerHTML=`<button class="tab dqcard ${warn?'bad':''}" role="tab" aria-selected="${tab==='quality'}" data-tab="quality"><span class="dh"><i></i>Data quality</span><span class="dv">${warn?warn:'All clear'}${warn?'<small>to fix at source</small>':''}</span><span class="ds">${fmtN(auto)} fixes applied automatically</span>${pflag?`<span class="ds">${fmtN(pflag)} political answers to check</span>`:''}<span class="go">Open details →</span></button>`;
  renderGbar();
}
function renderGbar(){
  const g=$('#gbar');
  if(!ds||tab==='quality'){g.hidden=true;g.innerHTML='';return;}
  g.hidden=false;g.className='gbar';
  const L=[['','All'],['BJP','BJP'],['INC','INC'],['JDS','JD(S)'],['UNCLEAR','Unclear']];
  g.innerHTML=`<label>Constituency <select id="gac" aria-label="Constituency"><option value="">All (${full.acs.length})</option>${full.acs.map(a=>`<option value="${a.acNo}" ${G.ac==String(a.acNo)?'selected':''}>${esc(a.name)}</option>`).join('')}</select></label>
   <div class="seg" role="group" aria-label="Concluded inclination of the habitation">${L.map(([k,l])=>`<button type="button" data-glean="${k}" aria-pressed="${G.lean===k}">${k&&PARTY[k]?dot(PARTY[k].c):''}${l}</button>`).join('')}</div>
   <label>Caste <select id="gcs" aria-label="Caste"><option value="">Any</option>${casteNames().map(n=>`<option ${G.caste===n?'selected':''}>${esc(n)}</option>`).join('')}</select></label>
   <button type="button" class="seg1" data-gconf="low" aria-pressed="${G.conf==='low'}" data-tip="Habitations where only one form backs the conclusion, or points tied">Close calls only</button>
   ${gActive()?`<button class="btn sm" data-act="clearg">Clear filters</button>`:''}
   <span class="gcount"><b>${ds.records.length}</b> of ${full.records.length} habitations</span>`;
}
function setTab(k){tab=k;openDay=null;try{history.replaceState(null,'','#'+k);}catch(e){}renderTabs();render();window.scrollTo({top:0});}

// ---------- overview ----------
function viewOverview(){
  const pct=Math.round(D.done/D.total*100);
  const delta=D.prev==null?'':(D.today-D.prev>=0?'+':'')+(D.today-D.prev)+' vs '+fd(D.prevDay);
  const staffCount=ds.acs.filter(a=>a.submitted>0).length;
  const pp=D.prog/D.total*100,pd=D.done/D.total*100;
  const k=`<div class="card hero">
   <div class="ring" role="img" aria-label="${pct}% complete"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="52" pathLength="100"/><circle class="pg" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray="${pp} 100" stroke-dashoffset="-${pd}" style="stroke-linecap:butt"/><circle class="fg" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray="${pd} 100"/></svg><div class="mid"><b>${pct}%</b><span>complete</span></div></div>
   <div><div class="eyebrow">Overall progress${G.ac?' · '+esc(ds.acs[0]?ds.acs[0].name:''):''}</div>
    <div class="big"><b>${D.done}</b> <small>of ${D.total}</small> <span style="font-size:18px;font-weight:500;color:var(--ink2)">habitations completed</span></div>
    <div class="sub">${pct}% of target · ${D.prog} in progress${D.fromFlag?` · ${D.master} with data in Master`:''}</div>
    <div class="hstats">
     <div class="hstat"><div class="l">Submitted ${fd(ds.latest)}</div><div class="v">${D.today}</div><div class="s">${delta||'latest day in the file'}</div></div>
     <div class="hstat"><div class="l">Field staff reporting</div><div class="v">${staffCount} <small style="font-size:13px;color:var(--muted);font-weight:500">of ${ds.acs.length}</small></div><div class="s">one LSA per constituency</div></div>
     <div class="hstat"><div class="l">Habitations with data</div><div class="v">${ds.records.length}</div><div class="s">rows in Master – Final</div></div>
    </div></div></div>`;
  const ins=insights();
  const insHtml=ins.length?`<div class="secH"><h2>Key insights</h2><span class="sub">Select any card to explore it</span></div><div class="ins">${ins.map(i=>`<button type="button" class="insc ${i.tone}" data-go="${i.go}"><span class="ic">${ic(i.icon)}</span><span><span class="it">${esc(i.t)}</span><span class="ix" style="display:block">${i.x}</span><span class="ia">${esc(i.a||'Explore')} →</span></span></button>`).join('')}</div>`:'';
  // per-day chart
  const max=Math.max(1,...D.days.map(x=>D.byDate[x]||0));
  const W=Math.max(640,D.days.length*40+40),H=232,pl=28,pb=72,pt=14;const bw=Math.min(24,(W-pl)/Math.max(1,D.days.length)-8);
  const ticks=[0,Math.ceil(max/2),max].filter((v,i,a)=>a.indexOf(v)===i);
  let svg=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Habitations submitted per day">`;
  ticks.forEach(t=>{const y=H-pb-(H-pb-pt)*t/max;svg+=`<line x1="${pl}" x2="${W}" y1="${y}" y2="${y}" stroke="var(--grid)"/><text x="${pl-6}" y="${y+4}" text-anchor="end">${t}</text>`;});
  D.days.forEach((dd,i)=>{const v=D.byDate[dd]||0;const x=pl+8+i*((W-pl-8)/D.days.length)+((W-pl-8)/D.days.length-bw)/2;const h=(H-pb-pt)*v/max;const y=H-pb-h;
    svg+=`<g class="day${openDay===dd?' sel':''}" data-day="${dd}" tabindex="0" role="button" data-tip="${fd(dd)}: ${v} habitation${v===1?'':'s'}${v?' — select to list them':''}"><rect x="${x}" y="${H-pb-(H-pb-pt)}" width="${bw}" height="${H-pb-pt}" fill="transparent"/>${v?`<path d="M${x},${H-pb}V${y+4}a4,4 0 0 1 4,-4h${bw-8}a4,4 0 0 1 4,4V${H-pb}z" fill="${dd===ds.latest?'var(--seq)':'color-mix(in srgb,var(--seq) 55%,var(--surface))'}"/><text x="${x+bw/2}" y="${y-4}" text-anchor="middle" style="fill:var(--ink);font-weight:600">${v}</text>`:''}<text transform="rotate(-90 ${x+bw/2+4} ${H-pb+8})" x="${x+bw/2+4}" y="${H-pb+8}" text-anchor="end">${fd(dd)}</text></g>`;});
  svg+=`<line x1="${pl}" x2="${W}" y1="${H-pb}" y2="${H-pb}" stroke="var(--axis)"/></svg>`;
  const perDay=`<div class="card"><h2>Habitations submitted per day</h2><p class="note">Counted once per habitation on the day it first appears in Master. Select a day to see which habitations came in.</p><div class="scroll">${svg}</div>${dayPanel()}</div>`;
  // forms
  const f=ds.catCounts;const SECTAB=['caste','parties','hot','cps'];const forms=Object.keys(f).map((k2,i)=>{const done=ds.targets.filter(t=>t.flags[i]).length;return `<div class="row go" data-go="${SECTAB[i]};${G.ac?'ac='+G.ac:''}" tabindex="0" role="button" data-tip="Open ${esc(SECNAME[i])}" style="grid-template-columns:110px minmax(0,1fr) auto"><div class="nm"><b>${esc(k2)}</b></div><div class="bar" style="margin:0"><i style="width:${done/D.total*100}%;background:var(--done)"></i></div><div class="num">${done} / ${D.total}</div></div>`;}).join('');
  const formsC=`<div class="card"><h2>Forms received</h2><p class="note">A habitation is complete when all four forms are in. Select a form to open its tab.</p>${forms}</div>`;
  // AC progress
  const acRows=ds.acs.map(a=>{const rem=a.target-a.started;const part=a.started-a.completed;return `<div class="row click" data-ac="${a.acNo}" tabindex="0" role="button" aria-expanded="${openAC===a.acNo}"><div class="nm"><b>${esc(a.name)}</b><span>${esc(a.staff||'No submissions yet')}</span></div>${stack([{v:a.completed,c:'var(--done)',l:'Completed',f:a.completed},{v:part,c:'var(--prog)',l:'In progress',f:part},{v:rem,c:'var(--todo)',l:'Not started',f:rem}])}<div class="num"><b style="color:var(--ink)">${a.completed}</b> / ${a.target}</div></div>`+(openAC===a.acNo?remaining(a):'');}).join('');
  const acC=`<div class="card"><h2>Progress by assembly constituency</h2><p class="note">Select a row to see which target habitations are still pending, or focus the whole dashboard on one constituency.</p>${legend([['var(--done)','Completed'],['var(--prog)','In progress'],['var(--todo)','Not started']])}${acRows}</div>`;
  // heat
  const dayCols=D.days;let mx=1;D.staff.forEach(s=>Object.values(s.m).forEach(v=>mx=Math.max(mx,v)));
  let heat=`<div class="heat" style="grid-template-columns:minmax(110px,150px) repeat(${dayCols.length},minmax(30px,1fr))"><div></div>${dayCols.map(x=>`<div class="h dt">${fd(x)}</div>`).join('')}`;
  D.staff.forEach(s=>{heat+=`<div class="r">${esc(s.a.name)}</div>`+dayCols.map(x=>{const v=s.m[x]||0;const a=v?(.18+.82*v/mx):0;return `<div class="c" data-tip="${esc(s.a.name)} · ${fd(x)}: ${v}" style="${v?`background:color-mix(in srgb,var(--seq) ${Math.round(a*100)}%,var(--surface));color:${a>.55?'#fff':'var(--ink)'}`:''}">${v||''}</div>`;}).join('');});
  heat+='</div>';
  const heatC=`<div class="card"><h2>Who submitted what, by day</h2><p class="note">Habitations per field staff per day. Blank days are days with no Master entry.</p><div class="scroll">${heat}</div></div>`;
  // section completion by constituency
  let sh=`<div class="heat" style="grid-template-columns:minmax(110px,150px) repeat(5,minmax(64px,1fr))"><div></div>${['Caste','Parties','Hotspots','CPS & Admin','All four'].map(x=>`<div class="h">${x}</div>`).join('')}`;
  const tot=[0,0,0,0,0];let tt=0;
  D.secAC.forEach(s=>{tt+=s.target;sh+=`<div class="r">${esc(s.a.name)}</div>`+[...s.done,s.a.completed].map((v,i)=>{tot[i]+=v;const al=s.target?v/s.target:0;return `<div class="c" data-go="${['caste','parties','hot','cps','master'][i]};ac=${s.a.acNo}" data-tip="${esc(s.a.name)} · ${['Caste','Parties','Hotspots','CPS & Admin','All four'][i]}: ${v} of ${s.target} — select to open" style="${v?`background:color-mix(in srgb,var(--done) ${Math.round((.18+.82*al)*100)}%,var(--surface));color:${al>.55?'#fff':'var(--ink)'}`:''}">${v}</div>`;}).join('');});
  sh+=`<div class="r"><b>Total</b></div>`+tot.map(v=>`<div class="c" style="background:var(--wash);color:var(--ink);font-weight:600">${v}</div>`).join('')+'</div>';
  const secC=`<div class="card"><h2>Section completion by constituency</h2><p class="note">Habitations marked complete for each of the four sections, out of ${tt} target habitations${D.fromFlag?' (the 1/0 marks in the Top 30 sheet)':''}. "All four" is the number fully complete.</p><div class="scroll">${sh}</div></div>`;
  return k+insHtml+perDay+`<div class="grid2e">${formsC}${secC}</div>${acC}${heatC}`;
}
function dayPanel(){
  if(!openDay)return '';
  const rs=ds.records.filter(r=>(r.firstDate||r.date)===openDay);
  return `<div style="border-top:1px solid var(--grid);margin-top:10px;padding-top:10px"><div class="note" style="margin:0 0 6px"><b style="color:var(--ink)">${fdl(openDay)}</b> · ${rs.length} habitation${rs.length===1?'':'s'} first submitted</div><div class="chips">${rs.map(r=>`<span class="chip" data-rec="${r.id}" tabindex="0" role="button" data-tip="${esc(r.ac)} · ${esc(r.by)}">${esc(r.hab)}</span>`).join('')||'<span class="sub">None on this day.</span>'}</div></div>`;
}
function insights(){
  const out=[],n=ds.records.length;if(!n)return out;
  const pc=x=>Math.round(x*100);
  if(ds.acs.length>1){
    const arr=ds.acs.map(a=>({a,p:a.target?a.completed/a.target:0})).sort((x,y)=>y.p-x.p),b=arr[0],w=arr[arr.length-1];
    if(b.p>w.p){
      out.push({tone:'good',icon:'trend',t:'Furthest ahead',x:`<b>${esc(b.a.name)}</b> has completed ${b.a.completed} of ${b.a.target} habitations (${pc(b.p)}%).`,go:`overview;ac=${b.a.acNo}`,a:'Focus on it'});
      out.push({tone:'warn',icon:'alert',t:'Needs the most push',x:`<b>${esc(w.a.name)}</b> is at ${pc(w.p)}%, with ${w.a.target-w.a.completed} habitations still to finish.`,go:`overview;ac=${w.a.acNo}`,a:'See what is pending'});
    }
  }
  const c=D.leanCount,lk=['BJP','INC','JDS'].sort((x,y)=>c[y]-c[x]);
  if(c[lk[0]]>0)out.push({tone:'info',icon:'vote',t:'Concluded inclination',x:`<b>${PARTY[lk[0]].n}</b> is the concluded reported inclination in ${c[lk[0]]} of ${c.recs} habitations (${pc(c[lk[0]]/Math.max(1,c.recs))}%), then ${PARTY[lk[1]].n} with ${c[lk[1]]}${c[lk[2]]?` and ${PARTY[lk[2]].n} with ${c[lk[2]]}`:''}. Concluded from all four forms; survey-based, not a vote count.`,go:`master;lean=${lk[0]}${G.ac?';ac='+G.ac:''}`,a:'Show those habitations'});
  if(ds.acs.length>1&&c[lk[0]]>0){
    const odd=D.pol.byAC.filter(o=>o.recs>=3).map(o=>{const t=['BJP','INC','JDS'].sort((x,y)=>o[y]-o[x]);return {o,t:t[0],sh:o[t[0]]/o.recs};}).filter(x=>x.t!==lk[0]&&x.o[x.t]>0).sort((x,y)=>y.sh-x.sh)[0];
    if(odd)out.push({tone:'info',icon:'pin',t:'A different picture',x:`In <b>${esc(odd.o.name)}</b> the concluded inclination leans <b>${PARTY[odd.t].n}</b> (${odd.o[odd.t]} of ${odd.o.recs} habitations), unlike the overall picture.`,go:`parties;ac=${odd.o.acNo}`,a:'Open the constituency'});
  }
  if(c.low>0)out.push({tone:'warn',icon:'scale',t:'Close calls',x:`<b>${c.low}</b> habitation${c.low===1?' rests':'s rest'} on one form or on a tie-break, so ${c.low===1?'its':'their'} conclusion is less certain. ${c.high} are backed by three or more forms.`,go:`master;conf=low${G.ac?';ac='+G.ac:''}`,a:'Review them'});
  {const both=ds.records.filter(r=>r.conc&&r.conc.lbParty&&r.conc.psParty&&r.conc.lbParty!==r.conc.psParty).length;
   if(both)out.push({tone:'warn',icon:'landmark',t:'Local body and political standing differ',x:`In <b>${both}</b> habitation${both===1?'':'s'} the local body scenario and the current political standing name different parties. Read both before relying on the conclusion.`,go:`parties${G.ac?';ac='+G.ac:''}`,a:'Compare them'});}
  const ct=D.castes[0];
  if(ct){const pc0=D.pol.castes.find(x=>x.name===ct.name);
    out.push({tone:'info',icon:'users',t:'Largest caste group',x:`<b>${esc(ct.name)}</b>: about ${fmtN(Math.round(ct.people))} people (estimated caste population, not voters) across ${ct.habs} habitations${pc0&&pc0.valid?`. Reported inclination in ${pc0.valid} habitation answers: ${esc(catLine(pc0))}`:''}.`,go:`parties;caste=${enc(ct.name)}${G.ac?';ac='+G.ac:''}`,a:'See how it is reported'});}
  const th=Object.entries(D.themes).sort((a,b)=>b[1]-a[1])[0];
  if(th)out.push({tone:'info',icon:'drop',t:'Most reported local issue',x:`<b>${esc(th[0])}</b> comes up in ${th[1]} of ${n} habitations.`,go:`cps;theme=${enc(th[0])}${G.ac?';ac='+G.ac:''}`,a:'Read the reports'});
  if(D.fromFlag&&!G.lean&&!G.caste){const gap=ds.targets.filter(t=>t.flags.every(Boolean)&&!t.inMaster).length;
    if(gap)out.push({tone:'warn',icon:'file',t:'Marked complete, but not in Master',x:`<b>${gap}</b> habitation${gap===1?' is':'s are'} ticked complete in the target list without a row in Master – Final.`,go:'quality',a:'Open data quality'});}
  return out.slice(0,8);
}
function remaining(a){
  const rs=ds.targets.filter(t=>t.acNo===a.acNo&&t.status!=='Completed').sort((x,y)=>(y.voters||0)-(x.voters||0));
  if(!rs.length)return `<div class="note" style="padding:6px 8px">Every target habitation in ${esc(a.name)} is complete.</div>`;
  return `<div style="padding:4px 8px 10px"><div class="note" style="margin:0 0 6px">${rs.length} pending, largest first (by voters)</div><div class="chips"><span class="chip done" data-go="overview;ac=${a.acNo}" tabindex="0" role="button">Focus the dashboard on ${esc(a.name)} →</span>${rs.map(t=>`<span class="chip ${t.status==='In progress'?'prog':''}" data-tip="${fmtN(t.voters)} voters · ${t.status} (${t.flags.filter(Boolean).length}/4 forms)">${esc(t.village)}</span>`).join('')}</div></div>`;
}

// ---------- habitations ----------
function filteredRecs(){
  const q=filt.q.trim().toLowerCase();
  return ds.records.filter(r=>(!filt.ac||String(r.acNo)===filt.ac)&&(!filt.lean||r.polCat===filt.lean)&&(!q||(r.hab+' '+r.ac+' '+r.by+' '+r.cps.issues+' '+r.cps.polScenario+' '+r.castes.map(c=>c.name).join(' ')).toLowerCase().includes(q)));
}
function viewMaster(){return `<div class="card" style="background:var(--wash);box-shadow:none"><div class="sub"><b>Master – Final.</b> One row per habitation with its answers from all four sections. Select a row to see the complete record: castes, party positions, hotspots and local issues.</div></div>`+viewHabs();}
function viewHabs(){
  const rs=filteredRecs();
  const tools=`<div class="tools"><input type="search" id="q" placeholder="Search habitation, staff, caste or issue text (Kannada works)" value="${esc(filt.q)}" aria-label="Search habitations">
   <span class="sub">${rs.length} of ${ds.records.length}</span></div>`;
  const rows=rs.map(r=>{const top=[...r.castes].filter(c=>!c.sub&&c.name&&c.pct!=null).sort((a,b)=>b.pct-a.pct)[0];
    const t=ds.targets.find(x=>x.acNo===r.acNo&&x.village===r.hab);
    return `<tr class="click" data-rec="${r.id}" tabindex="0"><td><b>${esc(r.hab)}</b><div class="sub">${esc(r.ac)}</div></td><td>${fd(r.date)}<div class="sub">${esc(r.by)}</div></td><td class="n">${fmtN(r.cps.pop)}</td><td>${chipConc(r)}</td><td>${top?esc(top.name)+`<div class="sub">${Math.round(top.pct)}%</div>`:'–'}</td><td><div class="chips">${(r.cps.themes||[]).slice(0,3).map(x=>`<span class="chip th">${thIco(x)}${esc(x)}</span>`).join('')}</div></td><td>${t?pips(t.flags):''}${r.missing.length?`<div class="sub" style="color:var(--warn)">blank: ${esc(r.missing.join(', '))}</div>`:''}</td></tr>`;}).join('');
  return `<div class="card" style="padding:12px 16px">${tools}</div><div class="tbl"><table><thead><tr><th>Habitation</th><th>Submitted</th><th class="n">Population</th><th data-tip="Concluded from all four forms. The dots show how sure the conclusion is.">Concluded inclination</th><th>Largest caste</th><th>Top issues</th><th>Forms</th></tr></thead><tbody>${rows||'<tr><td colspan="7" class="sub" style="padding:24px">No habitations match.</td></tr>'}</tbody></table></div>`;
}

// ---------- politics ----------
function viewParties(){
  const c=D.leanCount,n=ds.records.length,close=c.low;
  const kp=[['BJP','BJP',c.BJP,'var(--bjp)'],['INC','INC',c.INC,'var(--inc)'],['JDS','JD(S)',c.JDS,'var(--jds)'],['UNCLEAR','Unclear (no party named, or an exact tie)',c.UNCLEAR,'var(--unk)']];
  const k=`<div class="kpis k5">${kp.map(([key,l,v,col])=>kpi(`<span class="dot" style="background:${col}"></span> ${l}`,v,`of ${n} habitations, concluded from all four forms`,'',`master;lean=${key}${G.ac?';ac='+G.ac:''}`)).join('')}${kpi('Close calls',close,'only one form backs the conclusion, or points were tied','',`master;conf=low${G.ac?';ac='+G.ac:''}`)}</div>`;
  const note=`<div class="card" style="background:var(--wash);box-shadow:none"><div class="sub"><b>Survey-based conclusions.</b> Each habitation is concluded as one party from all four forms: the local body and political standing answers, the party positions, the castes' leanings (their own answer plus the Influential castes listed under each party) and the influencers and hotspots. It is the reported inclination of the habitation, not a vote count and not a forecast. Open any habitation to see the evidence.</div></div>`;
  return secStrip(1)+k+`<div class="grid2e">${byConstituencyCard()}${casteLeanCard()}</div>`+scenarioCard()+evidenceCard()+methodCard()+`<div class="grid1">${positionsCard()}</div>`+partyTable()+note;
}
// Local body scenario and current political scenario, for every habitation, highlighted
// chip for one scenario answer: the party it favours, "X + Y level" when it names parties without favouring one, or "no party named"
function scnChip(party,parties,why,txt){
  const tip=why?` title="${esc(why)}"`:'';
  if(party)return `<span${tip}>${chipLean(party)}</span>`;
  if(!txt)return '<span class="chip">not recorded</span>';
  if(parties&&parties.length>1)return `<span class="chip"${tip}>${esc(parties.join(' + '))} level</span>`;
  return `<span class="chip"${tip}>no party named</span>`;
}
function scenarioTable(rs,max){
  const pc=r=>{const k=r.conc||{};return scnChip(k.psParty,k.psParties,k.psWhy,r.cps.polScenario);};
  const lc=r=>{const k=r.conc||{};return scnChip(k.lbParty,k.lbParties,k.lbWhy,r.cps.localBody);};
  const rows=rs.slice(0,max||400).map(r=>`<tr ${rowAttr(r)}>${rowHead(r)}<td class="scn lb kn" lang="kn"><div class="who">${ico('landmark')}${lc(r)}</div>${r.cps.localBody?`<div class="q">${esc(r.cps.localBody)}</div>`:'<span class="sub">not recorded</span>'}</td><td class="scn ps kn" lang="kn"><div class="who">${ico('flag')}${pc(r)}</div>${r.cps.polScenario?`<div class="q">${esc(r.cps.polScenario)}</div>`:'<span class="sub">not recorded</span>'}</td><td>${chipConc(r)}</td></tr>`).join('');
  return `<div class="tbl scn-t"><table style="min-width:900px"><thead><tr><th>Habitation</th><th>${ico('landmark')} Current scenario of the local body</th><th>${ico('flag')} Current political scenario and standing</th><th>Concluded inclination</th></tr></thead><tbody>${rows||emptyRow(4)}</tbody></table></div>${rs.length>(max||400)?`<div class="sub">Showing the first ${max||400}. Narrow with the filters above.</div>`:''}`;
}
function filteredScn(){
  const q=filt.lpq.trim().toLowerCase();
  return ds.records.filter(r=>(!filt.lbp||(r.conc&&r.conc.lbParty===filt.lbp))&&(!filt.psp||(r.conc&&r.conc.psParty===filt.psp))&&(!q||(r.hab+' '+r.ac+' '+r.cps.localBody+' '+r.cps.polScenario).toLowerCase().includes(q)));
}
function scenarioCard(){
  const rs=ds.records,n=rs.length;
  const both=rs.filter(r=>r.conc&&r.conc.lbParty&&r.conc.psParty),agree=both.filter(r=>r.conc.lbParty===r.conc.psParty).length;
  const lbc=countBy(rs.map(r=>r.conc&&r.conc.lbParty)),psc=countBy(rs.map(r=>r.conc&&r.conc.psParty));
  const row=(t,o,icn)=>`<div class="scn-sum"><div class="t">${ico(icn)}<b>${t}</b></div>${stack(HCATS.slice(0,3).map(([kk,l,col])=>({k:kk,l,v:o[kk]||0,c:col})).concat([{k:'n',l:'Level or no party named',v:n-(o.BJP||0)-(o.INC||0)-(o.JDS||0),c:'var(--unk)'}]))}<div class="sub" style="margin-top:3px">${HCATS.slice(0,3).filter(([kk])=>o[kk]).map(([kk,l])=>`${l} ${o[kk]}`).join(' · ')||'no party named'}${n-(o.BJP||0)-(o.INC||0)-(o.JDS||0)?` · level between parties or no party named in ${n-(o.BJP||0)-(o.INC||0)-(o.JDS||0)}`:''}</div></div>`;
  return `<div class="card hilite"><h2>${ico('landmark')} Local body and political standing in every habitation</h2><p class="note">These two answers carry the most weight in the conclusion. For each habitation they are shown below in the field team's words with the party read from them.${both.length?` Where both name a party they agree in <b>${agree}</b> of ${both.length} habitations.`:''}</p>
   ${row('Current scenario of the local body',lbc,'landmark')}${row('Current political scenario and standing',psc,'flag')}
   <div class="tools" style="margin:12px 0 8px"><input type="search" id="lpq" placeholder="Search habitation or scenario text" value="${esc(filt.lpq)}" aria-label="Search scenarios"><select id="lbp" aria-label="Local body party"><option value="">Local body: any</option>${HCATS.slice(0,3).map(([kk,l])=>`<option value="${kk}" ${filt.lbp===kk?'selected':''}>Local body: ${l}</option>`).join('')}</select><select id="psp" aria-label="Political standing party"><option value="">Standing: any</option>${HCATS.slice(0,3).map(([kk,l])=>`<option value="${kk}" ${filt.psp===kk?'selected':''}>Standing: ${l}</option>`).join('')}</select><span class="sub">${filteredScn().length} of ${n}</span></div>
   <div id="scn">${scenarioTable(filteredScn())}</div></div>`;
}
const countBy=a=>a.reduce((m,x)=>{if(x)m[x]=(m[x]||0)+1;return m;},{});
// Concluded inclination by constituency: one party per habitation, never "multiple"
function byConstituencyCard(){
  const h=D.leanCount,P=D.pol;
  const line=o=>HCATS.filter(([k])=>o[k]).map(([k,l])=>`${l} ${o[k]}`).join(' · ');
  const conf=o=>o.recs?`${o.high} high · ${o.medium} medium · ${o.low} low confidence`:'';
  const segs=o=>HCATS.map(([k,l,c])=>({k,l,v:o[k]||0,c}));
  const all=`<div style="margin-bottom:14px"><div class="stack-title"><b>All ${G.ac?'selected ':''}constituencies</b><span class="sub">${h.recs} habitation${h.recs===1?'':'s'}</span></div>${stack(segs(h))}<div class="sub" style="margin-top:6px">${line(h)||'no habitations'}</div><div class="sub">${conf(h)}</div></div>`;
  const rows=P.byAC.slice().sort((a,b)=>a.acNo-b.acNo).map(o=>`<div class="row go" data-go="parties;ac=${o.acNo}" tabindex="0" role="button" data-tip="Focus the dashboard on ${esc(o.name)}" style="grid-template-columns:minmax(110px,170px) minmax(0,1fr)"><div class="nm"><b>${esc(o.name)}</b><span>${o.recs} habitation${o.recs===1?'':'s'}</span></div><div>${stack(segs(o))}<div class="sub" style="margin-top:3px">${line(o)||'none'}</div><div class="sub">${conf(o)}</div></div></div>`).join('');
  return `<div class="card"><h2>Concluded inclination by constituency</h2><p class="note"><span class="chip">Survey-based conclusion</span> One party for each habitation, concluded from all four forms. Each habitation is counted once.</p>${legend(HCATS.map(([,l,c])=>[c,l]))}${all}${rows}</div>`;
}
// what each form says on its own, and how often it agrees with the conclusion
function evidenceCard(){
  const rs=ds.records.filter(r=>r.conc);
  const rowsF=FORMS.map(([f,l])=>{const o={BJP:0,INC:0,JDS:0,none:0,agree:0};rs.forEach(r=>{const t=r.conc.formTop[f];if(t){o[t]++;if(t===r.polCat)o.agree++;}else o.none++;});const used=o.BJP+o.INC+o.JDS;
    return `<div class="row" style="grid-template-columns:minmax(150px,210px) minmax(0,1fr)"><div class="nm"><b>${ico(FORMICON[f])} ${l}</b><span>${used?Math.round(o.agree/used*100)+'% of its answers match the conclusion':'no evidence'}</span></div><div>${stack([{k:'BJP',l:'BJP',v:o.BJP,c:'var(--bjp)'},{k:'INC',l:'INC',v:o.INC,c:'var(--inc)'},{k:'JDS',l:'JD(S)',v:o.JDS,c:'var(--jds)'},{k:'n',l:'No clear party',v:o.none,c:'var(--unk)'}],true)}<div class="sub" style="margin-top:3px">BJP ${o.BJP} · INC ${o.INC} · JD(S) ${o.JDS} · no clear party ${o.none}</div></div></div>`;}).join('');
  const hard=rs.filter(r=>r.conc.tie||r.conc.conf==='low').sort((a,b)=>a.conc.margin-b.conc.margin).slice(0,8);
  const list=hard.map(r=>`<div class="row click" data-rec="${r.id}" tabindex="0" style="grid-template-columns:minmax(110px,170px) minmax(0,1fr) auto"><div class="nm"><b>${esc(r.hab)}</b><span>${esc(r.ac)}</span></div><div class="sub">BJP ${r.conc.total.BJP} · INC ${r.conc.total.INC} · JD(S) ${r.conc.total.JDS}${r.conc.tie?' · tie settled by the more important form':''}</div><div>${chipConc(r)}</div></div>`).join('');
  return `<div class="card"><h2>What each form says</h2><p class="note">The party each form points to on its own for each habitation (the party with the most points in that form). Bars count habitations.</p>${legend([['var(--bjp)','BJP'],['var(--inc)','INC'],['var(--jds)','JD(S)'],['var(--unk)','No clear party']])}${rowsF}${hard.length?`<h3 style="margin:16px 0 4px;font-size:13.5px">Closest calls</h3><p class="note" style="margin-top:0">Habitations where the conclusion rests on one form or on a tie-break. Worth a second look.</p>${list}`:''}</div>`;
}
const FORMS=LSA.FORMS;
const FORMICON={cps:'landmark',parties:'flag',caste:'users',hotspot:'pin'};
function methodCard(){
  const T=D.pol.totals,Wt=LSA.W;
  return `<details class="card method"><summary><b>How the inclination is concluded</b> <span class="sub">· ${ds.records.length} habitations, ${T.entries} caste answers</span></summary>
    <ul class="sub" style="margin:10px 0 0;padding-left:18px;display:grid;gap:5px">
     <li><b>One party per habitation.</b> A habitation is never left as "multiple". All four forms are weighed and the party with the most points is concluded. "Unclear" appears only when no form names a party, or when even the final tie-break below leaves two parties exactly level.</li>
     <li><b>Points.</b> Current political scenario and standing: ${Wt.polScenario}. Local body scenario: ${Wt.localBody}. Party position: ${Wt.rank1} for 1st, ${Wt.rank2} for 2nd. Each caste whose leaning is one party: ${Wt.castePerCaste}. Each influential person and each hotspot entry that names one party: ${Wt.influencer}.</li>
     <li><b>Caste leaning.</b> A caste's own answer is read first. A caste listed under a party's "Influential castes" in the Political Parties form is also counted for that party. If the answer names several parties, the caste is shown as Multiple with the party names and only the Influential castes listing can settle it; otherwise it adds no points.</li>
     <li><b>Ties.</b> A tie goes to the party ahead in the more important form, in this order: CPS &amp; Admin Issues, Political Parties, Caste, Hotspot &amp; Influencers. If still level, the party whose castes make up the larger share of the habitation (caste % as written) wins.</li>
     <li><b>Confidence.</b> High: three or more forms agree and no tie. Medium: two forms agree. Low: one form, or a tie. The Close calls filter lists the low ones.</li>
     <li><b>Percentages.</b> No share is assumed. A percentage is used only where an answer states one (${T.numeric} answers do).</li>
     <li><b>Corrections.</b> A reviewer's correction (Political Review sheet) replaces the automatic caste class and is shown as reviewed. Original wording is always kept.</li></ul></details>`;
}
// ---------- the four survey sections (each has its own tab) ----------
const SECNAME=['Caste Demographics & Dynamics','Political Parties','Hotspot & Influencer Details','CPS & Admin Issues'];
function secStrip(i){
  const done=D.secDone[i],pc=D.total?Math.round(done/D.total*100):0;
  return `<div class="card"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:baseline"><h2 style="margin:0;font-size:16px">${SECNAME[i]}</h2><div class="sub"><b style="color:var(--ink)">${done}</b> of ${D.total} target habitations marked complete (${pc}%)${D.fromFlag?` · ${D.secEvid[i]} with answers in Master`:''}</div></div><div class="bar" role="img" aria-label="${pc}% complete"><i style="width:${pc}%;background:var(--done)"></i></div></div>`;
}
const emptyRow=(n,t)=>`<tr><td colspan="${n}" class="sub" style="padding:24px">${t||'No habitations match.'}</td></tr>`;
const rowHead=r=>`<td><b>${esc(r.hab)}</b><div class="sub">${esc(r.ac)}</div></td>`;
const rowAttr=r=>`class="click" data-rec="${r.id}" tabindex="0"`;
function countVals(vals){const m=new Map();vals.forEach(v=>{const k=String(v).toLowerCase().replace(/\s+/g,' ').trim();if(!k)return;const o=m.get(k)||{v:String(v).trim(),n:0};o.n++;m.set(k,o);});return [...m.values()].sort((a,b)=>b.n-a.n);}

// --- Caste Demographics & Dynamics ---
function casteLeanCard(){
  const byName=new Map(D.pol.castes.map(o=>[o.name,o]));
  const cs=D.castes.slice(0,10).map(x=>{
    const o=byName.get(x.name);if(!o)return '';
    const resp=o.valid+o.UNCLEAR;
    const extra=[o.CONFLICT?o.CONFLICT+' conflicting':'',o.MISSING?o.MISSING+' missing':''].filter(Boolean).join(' · ');
    const qual=o.allOne&&o.valid>=1?`<div class="qual">All ${o.valid} available answer${o.valid===1?'':'s'} name ${PARTY[o.topParty].n}. This is the reported inclination in the surveyed records, not the preference of the whole caste.</div>`:'';
    const small=o.small?`<span class="chip warn" data-tip="Fewer than ${D.pol.params.MIN_HABS} surveyed habitations: too few for a wider conclusion">Small sample</span>`:'';
    return `<div class="row go crow" data-go="caste;caste=${enc(x.name)}${G.ac?';ac='+G.ac:''}" tabindex="0" role="button" data-tip="Filter the dashboard to ${esc(x.name)}" style="grid-template-columns:minmax(110px,170px) minmax(0,1fr)"><div class="nm"><b>${esc(x.name)}</b><span>${o.habs} habitation${o.habs===1?'':'s'} covered</span>${small}</div><div>${resp?stack(catSegs(o)):'<div class="sub">No usable answers</div>'}<div class="sub" style="margin-top:3px">${catLine(o)}${extra?' · '+extra:''}</div>${qual}</div></div>`;}).join('');
  return `<div class="card"><h2>How each caste group leans</h2><p class="note"><span class="chip">Survey-based estimate</span> The ten largest groups by estimated caste population (caste % × habitation population, used only to pick and order them; it is not a count of voters). Bars count the surveyed habitations by what was reported for that caste there. Select a group to filter the dashboard to it.</p>${legend(CATS.map(([,l,c])=>[c,l]))}${cs||'<div class="sub">No caste data in this view.</div>'}</div>`;
}
function filteredCaste(){
  const q=filt.cq.trim().toLowerCase();
  return ds.records.filter(r=>(!filt.cac||String(r.acNo)===filt.cac)&&(!filt.ccaste||r.castes.some(c=>c.name===filt.ccaste))&&(!q||(r.hab+' '+r.ac+' '+r.castes.map(c=>c.name+' '+c.leanText).join(' ')).toLowerCase().includes(q)));
}
function viewCaste(){
  const unk=new Set(),all=new Set();
  ds.records.forEach(r=>r.castes.forEach(c=>{if(c.name){all.add(c.name);if(!c.known)unk.add(c.name);}}));
  const inView=new Set(ds.records.map(r=>r.ac+'|'+r.hab));const fixes=ds.issues.filter(i=>i.sev==='warn'&&(i.type==='percent-sum-off'||i.type==='percent-date-corrupted')&&(!gActive()||inView.has(i.ac+'|'+i.hab))).length;
  const k=`<div class="kpis">${kpi('Caste groups recorded',D.castes.length,'main castes, spellings standardised')}${kpi('Names not standardised',unk.size,unk.size?'shown as written by staff':'all recognised')}${kpi('Percentages to fix',fixes,fixes?'totals off, or turned into dates':'all clear')}${kpi('Habitations with caste data',ds.records.filter(r=>r.castes.some(c=>!c.sub&&c.name)).length,`of ${ds.records.length} in Master`)}</div>`;
  const top=D.castes.slice(0,8);
  let h=`<div class="heat" style="grid-template-columns:minmax(110px,150px) repeat(${top.length},minmax(48px,1fr))"><div></div>${top.map(c=>`<div class="h" style="font-size:10.5px;line-height:1.2">${esc(c.name)}</div>`).join('')}`;
  ds.acs.forEach(a=>{const tot=D.acPop[a.acNo]||0;h+=`<div class="r">${esc(a.name)}</div>`+top.map(c=>{const w=((D.casteAC[a.acNo]||{})[c.name])||0,p=tot?w/tot*100:0,al=Math.min(1,p/60);return `<div class="c${G.caste===c.name&&G.ac==String(a.acNo)?' on':''}" data-go="caste;ac=${a.acNo};caste=${enc(c.name)}" data-tip="${esc(a.name)} · ${esc(c.name)}: ${Math.round(p)}% of surveyed population — select to filter" style="${p>=1?`background:color-mix(in srgb,var(--seq) ${Math.round((.15+.85*al)*100)}%,var(--surface));color:${al>.55?'#fff':'var(--ink)'}`:''}">${p>=1?Math.round(p)+'%':''}</div>`;}).join('');});
  h+='</div>';
  const mix=`<div class="card"><h2>Caste mix by constituency</h2><p class="note">Share of the surveyed population (caste % × habitation population) in each constituency, for the eight largest groups. Select a cell to filter to that constituency and caste.</p><div class="scroll">${h}</div></div>`;
  const names=[...all].sort((a,b)=>a.localeCompare(b));
  const rs=filteredCaste();
  const chip=c=>`<span class="chip ${LEANCLS[c.lean]||''}" data-tip="${esc((c.leanText||'inclination not stated')+(c.src?' · leaning read from: '+c.src:''))}">${esc(c.name||'(unnamed)')} ${c.pct==null?'?':Math.round(c.pct)+'%'}${c.cls==='MULTI'&&(c.parties||[]).length?' · '+esc(c.parties.map(x=>PARTY[x].n).join(' + ')):c.cls&&LEANLBL[c.cls]&&['BJP','INC','JDS'].includes(c.cls)?' · '+LEANLBL[c.cls]:''}</span>`;
  const rows=rs.map(r=>{const main=r.castes.filter(c=>!c.sub).sort((a,b)=>(b.pct||0)-(a.pct||0)),subs=r.castes.filter(c=>c.sub);
    return `<tr ${rowAttr(r)}>${rowHead(r)}<td><div class="chips kn" lang="kn">${main.map(chip).join('')||'–'}</div>${subs.length?`<div class="chips kn" lang="kn" style="margin-top:4px"><span class="sub">Sub-castes</span>${subs.map(chip).join('')}</div>`:''}</td><td>${chipConc(r)}</td><td class="n ${r.pctSum&&(r.pctSum<70||r.pctSum>110)?'sev-warn':''}">${r.pctSum?r.pctSum+'%':'–'}</td></tr>`;}).join('');
  const tools=`<div class="card" style="padding:12px 16px"><div class="tools"><input type="search" id="cq" placeholder="Search habitation, caste or inclination text" value="${esc(filt.cq)}" aria-label="Search castes"><span class="sub">${rs.length} of ${ds.records.length}</span></div><div style="margin-top:10px">${legend([[PARTY.BJP.c,'BJP'],[PARTY.INC.c,'INC'],[PARTY.JDS.c,'JD(S)'],['var(--close)','several parties (names shown)']])}<div class="sub" style="margin-top:-6px">Chips show each caste's share of the habitation, coloured by the caste's leaning, read from its own answer and from the Influential castes listed under each party. Hover for the answer as written. A colour is what was reported for that caste in that habitation, not the preference of the whole caste.</div></div></div>`;
  return secStrip(0)+k+`<div class="grid2e">${casteLeanCard()}${mix}</div>`+tools+`<div class="tbl"><table style="min-width:820px"><thead><tr><th>Habitation</th><th>Castes and sub-castes</th><th>Concluded inclination</th><th class="n">Caste % total</th></tr></thead><tbody>${rows||emptyRow(4)}</tbody></table></div>`;
}

// --- Political Parties ---
function positionsCard(){
  const defs=[['BJP','bjpPos',PARTY.BJP.c],['INC','incPos',PARTY.INC.c],['JD(S)','jdsPos',PARTY.JDS.c]];
  const n=ds.records.length;
  const blocks=defs.map(([nm,key,c])=>{const vals=ds.records.map(r=>r.parties[key]).filter(Boolean),cv=countVals(vals),top=cv.slice(0,4),more=cv.slice(4).reduce((a,x)=>a+x.n,0),mx=Math.max(1,...top.map(x=>x.n));
    return `<div style="margin-bottom:12px"><div style="display:flex;gap:8px;align-items:center;margin-bottom:2px">${dot(c)}<b>${nm}</b><span class="sub">${vals.length} of ${n} habitations gave a position</span></div>${top.map(x=>`<div class="row" style="grid-template-columns:minmax(110px,190px) minmax(0,1fr) auto;padding:5px 0"><div class="nm kn" lang="kn"><span>${esc(x.v)}</span></div><div class="bar" style="margin:0;background:var(--wash)"><i style="width:${x.n/mx*100}%;background:${c}"></i></div><div class="num">${x.n}</div></div>`).join('')||'<div class="sub">No answers yet.</div>'}${more?`<div class="sub">+ ${more} other answers</div>`:''}</div>`;}).join('');
  const oth=countVals(ds.records.map(r=>r.parties.othParty).filter(Boolean));
  return `<div class="card"><h2>Position recorded for each party</h2><p class="note">The answers exactly as the field staff wrote them (for example "1st position"), counted as they are. Only the most common answers are listed; open a habitation for the full text.</p>${blocks}<div class="sub"><b style="color:var(--ink)">Other parties</b>: ${oth.length?oth.slice(0,6).map(x=>`${esc(x.v)} (${x.n})`).join(', ')+(oth.length>6?` and ${oth.length-6} more`:''):'none recorded'}</div></div>`;
}
function filteredParties(){
  const q=filt.ppq.trim().toLowerCase();
  return ds.records.filter(r=>(!filt.ppac||String(r.acNo)===filt.ppac)&&(!q||(r.hab+' '+r.ac+' '+Object.values(r.parties).join(' ')).toLowerCase().includes(q)));
}
function partyTable(){
  const rs=filteredParties();
  const cell=(pos,lead,cst)=>`<td class="kn" lang="kn">${pos?esc(pos):'<span class="sub">–</span>'}${lead?`<div class="q clamp">${esc(lead)}</div>`:''}${cst?`<div class="q clamp">Castes: ${esc(cst)}</div>`:''}</td>`;
  const rows=rs.map(r=>{const P=r.parties;return `<tr ${rowAttr(r)}>${rowHead(r)}${cell(P.bjpPos,P.bjpLead,P.bjpCastes)}${cell(P.incPos,P.incLead,P.incCastes)}${cell(P.jdsPos,P.jdsLead,P.jdsCastes)}<td class="kn" lang="kn">${P.othParty?`<b>${esc(P.othParty)}</b>`:'<span class="sub">–</span>'}${P.othPos?`<div class="q">${esc(P.othPos)}</div>`:''}</td></tr>`;}).join('');
  return `<div class="card" style="padding:12px 16px"><div class="tools"><input type="search" id="ppq" placeholder="Search habitation, leader, caste or remark text" value="${esc(filt.ppq)}" aria-label="Search parties"><span class="sub">${rs.length} of ${ds.records.length}</span></div></div><div class="tbl"><table style="min-width:900px"><thead><tr><th>Habitation</th><th>BJP</th><th>INC</th><th>JD(S)</th><th>Other party</th></tr></thead><tbody>${rows||emptyRow(5)}</tbody></table></div>`;
}

// --- Hotspot & Influencer Details ---
const HOTF=[['temples','Temples, deities, mathas','temple','Temples'],['festivals','Festivals','festival','Festivals'],['apolitical','Apolitical individuals','person','Apolitical individuals'],['media','Media and journalists','media','Media persons'],['social','Social-media influencers','social','Social media'],['ngos','NGOs','heart','NGOs'],['assoc','Caste associations','users','Caste associations'],['unions','Labour unions','hammer','Labour unions'],['rwa','Resident welfare associations','building','RWA']];
const listItems=t=>{const a=String(t||'').split(/\r?\n|(?:^|\s)\d+\s*[.)]\s+/).map(x=>x.trim()).filter(Boolean);return a.length?a:[String(t||'')];};
function filteredHot(){
  const q=filt.hq.trim().toLowerCase();
  return ds.records.filter(r=>(!filt.hac||String(r.acNo)===filt.hac)&&(!filt.hfield||r.hot[filt.hfield])&&(!q||(r.hab+' '+r.ac+' '+Object.values(r.hot).join(' ')).toLowerCase().includes(q)));
}
function viewHot(){
  const n=ds.records.length,recs=ds.records;
  const cnt=HOTF.map(([k,l,icn])=>({k,l,icn,v:recs.filter(r=>r.hot[k]).length}));
  const some=(...ks)=>recs.filter(r=>ks.some(k=>r.hot[k])).length;
  const k=`<div class="kpis">${kpi(ico('temple')+' Temples or festivals',some('temples','festivals'),`habitations of ${n}`)}${kpi(ico('person')+' Apolitical individuals',some('apolitical'),`habitations of ${n}`)}${kpi(ico('media')+' Media or social media',some('media','social'),`habitations of ${n}`)}${kpi(ico('heart')+' NGOs, associations, unions',some('ngos','assoc','unions','rwa'),`habitations of ${n}`)}</div>`;
  const bars=cnt.map(x=>`<div class="row go" data-go="hot;field=${x.k}${G.ac?';ac='+G.ac:''}${G.caste?';caste='+enc(G.caste):''}" tabindex="0" role="button" data-tip="Show only habitations with: ${esc(x.l)}" style="grid-template-columns:minmax(120px,220px) minmax(0,1fr) auto"><div class="nm"><b>${ico(x.icn)} ${esc(x.l)}</b></div><div class="bar" style="margin:0;background:var(--wash)"><i style="width:${n?x.v/n*100:0}%;background:var(--issue)"></i></div><div class="num">${x.v} <span style="color:var(--muted)">(${n?Math.round(x.v/n*100):0}%)</span></div></div>`).join('');
  const A=`<div class="card"><h2>${ico('pin')} What was recorded</h2><p class="note">Habitations with a real answer for each item (blank, "NA" and "No" answers are not counted). Select an item to list those habitations.</p>${bars}</div>`;
  const rs=filteredHot();
  const cell=(r,key)=>{const v=r.hot[key];if(!v)return '<td class="hc nil">–</td>';const it=listItems(v),sh=it.slice(0,3);return `<td class="hc kn" lang="kn"><ul>${sh.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>${it.length>3?`<details><summary>+${it.length-3} more</summary><ul>${it.slice(3).map(x=>`<li>${esc(x)}</li>`).join('')}</ul></details>`:''}</td>`;};
  const rows=rs.map(r=>`<tr ${rowAttr(r)}><td class="hh">${rowHead(r).replace(/^<td>|<\/td>$/g,'')}</td>${HOTF.map(([key])=>cell(r,key)).join('')}</tr>`).join('');
  const head=HOTF.map(([key,l,icn,short])=>`<th class="hth${filt.hfield===key?' on':''}" data-tip="${esc(l)}: ${cnt.find(x=>x.k===key).v} of ${n} habitations">${ico(icn)}<span>${esc(short)}</span><small>${cnt.find(x=>x.k===key).v}</small></th>`).join('');
  const tools=`<div class="card" style="padding:12px 16px"><div class="tools"><input type="search" id="hq" placeholder="Search habitation or any hotspot text" value="${esc(filt.hq)}" aria-label="Search hotspots"><select id="hfd" aria-label="Item"><option value="">Any item</option>${HOTF.map(([key,l])=>`<option value="${key}" ${filt.hfield===key?'selected':''}>Has: ${esc(l)}</option>`).join('')}</select><span class="sub">${rs.length} of ${n}</span></div></div>`;
  const people=`<div class="card" style="padding:12px 16px"><h2>${ico('users')} Influential persons</h2><p class="note" style="margin:0">People named for each caste in the Master sheet (name / party / position / contact). Mobile numbers are checked and copyable.</p></div>`;
  return secStrip(2)+k+A+tools+`<div class="tbl hot-t"><table style="min-width:${220+HOTF.length*170}px"><thead><tr><th class="hh">${ico('home')}<span>Habitation</span></th>${head}</tr></thead><tbody>${rows||emptyRow(HOTF.length+1)}</tbody></table></div>`+people+`<div id="contacts">${viewPeople()}</div>`;
}

// --- CPS & Admin Issues ---
function viewCps(){
  const recs=ds.records,pop=recs.reduce((a,r)=>a+(r.cps.pop||0),0);
  const top=Object.entries(D.themes).sort((a,b)=>b[1]-a[1])[0];
  const k=`<div class="kpis">${kpi('Population covered',fmtN(pop),`${recs.filter(r=>r.cps.pop!=null).length} habitations gave a figure`)}${kpi('Habitations with issues listed',D.withIssues,`of ${recs.length}`)}${kpi('Most reported issue',top?`<span style="font-size:18px">${esc(top[0])}</span>`:'–',top?`${top[1]} habitations`:'')}${kpi(ico('landmark')+' Local body and political standing described',recs.filter(r=>r.cps.localBody||r.cps.polScenario).length,`habitations of ${recs.length}`)}</div>`;
  const rows=ds.acs.map(a=>{const rs=recs.filter(r=>r.acNo===a.acNo),p=rs.reduce((x,r)=>x+(r.cps.pop||0),0),tk=[...new Set(rs.map(r=>r.cps.taluk).filter(Boolean))];
    return `<div class="row" style="grid-template-columns:minmax(110px,170px) minmax(0,1fr) auto"><div class="nm"><b>${esc(a.name)}</b><span>${rs.length} habitation${rs.length===1?'':'s'}</span></div><div class="sub kn" lang="kn">${tk.length?esc(tk.slice(0,4).join(', '))+(tk.length>4?' +'+(tk.length-4)+' more':''):'–'}</div><div class="num">${fmtN(p)} people</div></div>`;}).join('');
  const byAC=`<div class="card"><h2>Population and taluks by constituency</h2><p class="note">Approximate population of the surveyed habitations and the taluk panchayats they fall under, as reported.</p>${rows}</div>`;
  return secStrip(3)+k+scenarioCard()+viewIssues()+byAC;
}

// ---------- issues ----------
function viewIssues(){
  const ths=THEMEORDER.filter(t=>D.themes[t]).sort((a,b)=>D.themes[b]-D.themes[a]);
  const mx=Math.max(1,...ths.map(t=>D.themes[t]));
  const bars=ths.map(t=>`<div class="row go" data-go="cps;theme=${enc(t)}${G.ac?';ac='+G.ac:''}" tabindex="0" role="button" data-tip="Read the ${esc(t)} reports" style="grid-template-columns:minmax(120px,190px) minmax(0,1fr) auto"><div class="nm"><b>${thIco(t)} ${esc(t)}</b></div><div class="bar" style="margin:0;background:var(--wash)"><i style="width:${D.themes[t]/mx*100}%;background:var(--issue)"></i></div><div class="num">${D.themes[t]} <span style="color:var(--muted)">(${Math.round(D.themes[t]/Math.max(1,D.withIssues)*100)}%)</span></div></div>`).join('');
  const A=`<div class="card"><h2>What villages report</h2><p class="note">Habitations mentioning each theme in the administrative-issues and local-body answers (${D.withIssues} habitations answered). Themes are picked up from Kannada and English keywords.</p>${bars||'<div class="sub">No issues recorded yet.</div>'}</div>`;
  let h=`<div class="heat" style="grid-template-columns:minmax(110px,150px) repeat(${ths.slice(0,8).length},minmax(46px,1fr))"><div></div>${ths.slice(0,8).map(t=>`<div class="h" style="font-size:10.5px;line-height:1.2">${thIco(t)}<br>${esc(t.replace(' & ',' &​ '))}</div>`).join('')}`;
  const m2=Math.max(1,...Object.values(D.themesAC).flatMap(o=>Object.values(o)));
  ds.acs.forEach(a=>{h+=`<div class="r">${esc(a.name)}</div>`+ths.slice(0,8).map(t=>{const v=(D.themesAC[a.acNo]||{})[t]||0;const al=v?.2+.8*v/m2:0;return `<div class="c${filt.itheme===t&&G.ac==String(a.acNo)?' on':''}" data-go="cps;ac=${a.acNo};theme=${enc(t)}" data-tip="${esc(a.name)} · ${esc(t)}: ${v} — select to read them" style="${v?`background:color-mix(in srgb,var(--issue) ${Math.round(al*100)}%,var(--surface));color:${al>.55?'#fff':'var(--ink)'}`:''}">${v||''}</div>`;}).join('');});
  h+='</div>';
  const B=`<div class="card"><h2>Themes by constituency</h2><p class="note">Number of habitations in each constituency mentioning the theme.</p><div class="scroll">${h}</div></div>`;
  const q=filt.iq.trim().toLowerCase();
  const rs=ds.records.filter(r=>r.cps.issues&&(!filt.itheme||(r.cps.themes||[]).includes(filt.itheme))&&(!q||(r.hab+' '+r.cps.issues+' '+r.cps.localBody).toLowerCase().includes(q)));
  const list=rs.map(r=>`<div class="row click" data-rec="${r.id}" tabindex="0" style="grid-template-columns:minmax(110px,170px) minmax(0,1fr)"><div class="nm"><b>${esc(r.hab)}</b><span>${esc(r.ac)}</span></div><div><div class="kn" lang="kn" style="font-size:13.5px">${esc(r.cps.issues)}</div>${r.cps.localBody?`<div class="q kn hl lb" lang="kn">${ico('landmark')}<b>Local body:</b> ${esc(r.cps.localBody)}</div>`:''}${r.cps.polScenario?`<div class="q kn hl ps" lang="kn">${ico('flag')}<b>Political standing:</b> ${esc(r.cps.polScenario)}</div>`:''}<div class="chips" style="margin-top:4px">${(r.cps.themes||[]).map(x=>`<span class="chip th">${thIco(x)}${esc(x)}</span>`).join('')}</div></div></div>`).join('');
  const C=`<div class="card"><h2>Issues as reported</h2><p class="note">Original wording as submitted, with the local-body and political-scenario answers. Select a row for the full habitation record.</p><div class="tools" style="margin-bottom:8px"><input type="search" id="iq" placeholder="Search issue text" value="${esc(filt.iq)}" aria-label="Search issues"><select id="ith" aria-label="Theme"><option value="">All themes</option>${ths.map(t=>`<option ${filt.itheme===t?'selected':''}>${esc(t)}</option>`).join('')}</select><span class="sub">${rs.length} habitations</span></div>${list||'<div class="sub">No matches.</div>'}</div>`;
  return `<div class="grid2e">${A}${B}</div>${C}`;
}

// ---------- contacts ----------
function allContacts(){const out=[];ds.records.forEach(r=>r.infl.forEach(i=>out.push({r,i})));return out;}
function viewPeople(){
  const q=filt.pq.trim().toLowerCase();
  const all=allContacts();
  const rs=all.filter(({r,i})=>(!filt.pac||String(r.acNo)===filt.pac)&&(!filt.pparty||i.lean===filt.pparty)&&(!q||(i.who+' '+i.caste+' '+r.hab+' '+i.phones.join(' ')).toLowerCase().includes(q)));
  const withPh=all.filter(x=>x.i.phones.length).length, bad=all.reduce((a,x)=>a+x.i.badPhones.length,0);
  const k=`<div class="kpis">${kpi('Contact entries',all.length,'influencer groups listed')}${kpi('With a valid mobile',withPh,'10 digits, starts 6–9')}${kpi('Unusable numbers',bad,bad?'listed in Data quality':'none')}${kpi('Habitations covered',new Set(all.map(x=>x.r.id)).size,'with at least one contact')}</div>`;
  const tools=`<div class="card" style="padding:12px 16px"><div class="tools"><input type="search" id="pq" placeholder="Search name, caste, habitation or number" value="${esc(filt.pq)}" aria-label="Search contacts"><select id="pac" aria-label="Constituency"><option value="">All constituencies</option>${ds.acs.map(a=>`<option value="${a.acNo}" ${filt.pac==String(a.acNo)?'selected':''}>${esc(a.name)}</option>`).join('')}</select><select id="ppa" aria-label="Party"><option value="">Any party</option>${[['BJP','BJP'],['INC','INC'],['JDS','JD(S)'],['SPLIT','Mixed']].map(([v,l])=>`<option value="${v}" ${filt.pparty===v?'selected':''}>${l}</option>`).join('')}</select><span class="sub">${rs.length} shown</span></div></div>`;
  const rows=rs.slice(0,400).map(({r,i})=>`<tr><td><div class="kn" lang="kn">${esc(i.who)||'<span class="sub">(number only)</span>'}</div></td><td>${esc(i.caste)||'–'}</td><td>${i.lean?chipLean(i.lean):'<span class="sub">–</span>'}</td><td class="mono">${i.phones.map(p=>`${p} <button class="copy" data-copy="${p}">copy</button>`).join('<br>')||'–'}${i.badPhones.map(p=>`<div class="sev-warn" data-tip="Not a 10-digit mobile number">${p}</div>`).join('')}</td><td><b>${esc(r.hab)}</b><div class="sub">${esc(r.ac)}</div></td></tr>`).join('');
  return k+tools+`<div class="tbl"><table><thead><tr><th>Person / role</th><th>Caste</th><th>Party</th><th>Mobile</th><th>Habitation</th></tr></thead><tbody>${rows||'<tr><td colspan="5" class="sub" style="padding:24px">No matches.</td></tr>'}</tbody></table></div>`+(rs.length>400?`<div class="sub">Showing the first 400. Narrow with search.</div>`:'');
}

// ---------- data quality ----------
function viewQuality(){
  const ds=full;
  const fx=Object.entries(ds.fixes).filter(([k])=>FIXLBL[k]&&!['phone-invalid','percent-sum-off','percent-date-corrupted'].includes(k));
  const fixed=fx.map(([k,v])=>`<div class="row" style="grid-template-columns:56px minmax(0,1fr)"><div style="font-size:20px;font-weight:600" class="mono">${fmtN(v)}</div><div class="nm" style="white-space:normal"><b style="white-space:normal">${esc(FIXLBL[k][0])}</b><span style="white-space:normal">${esc(FIXLBL[k][1])}</span></div></div>`).join('');
  const A=`<div class="card"><h2>Fixed automatically on upload</h2><p class="note">Nothing here needs action. All of it is already applied in the dashboard and in the cleaned Excel.</p>${fixed||'<div class="sub">No automatic fixes were needed.</div>'}<details style="margin-top:12px"><summary>Other rules applied</summary><ul class="sub" style="margin:8px 0 0;padding-left:18px"><li>Spaces, line breaks and invisible characters trimmed; Kannada text normalised.</li><li>Party names in Kannada and English (ಬಿಜೆಪಿ, Bjp, ಕಾಂಗ್ರೆಸ್, Inc, ಜೆಡಿಎಸ್…) mapped to BJP / INC / JD(S).</li><li>Caste spellings in both scripts mapped to one name.</li><li>Dates read as mm-dd-yyyy and shown as day-month.</li><li>Mobile numbers pulled out of free-text contact entries.</li><li>The "Copy of Master" and empty sheets are ignored.</li></ul></details></div>`;
  const ws=ds.issues.filter(i=>i.sev==='warn');
  const types=[...new Set(ws.map(i=>i.type))];
  const TL={'percent-date-corrupted':'Percentage turned into a date','phone-invalid':'Unusable phone number','percent-sum-off':'Caste % does not add up','missing-in-master':'Missing from Master','habitation-not-in-target-list':'Not in target list','bad-date':'Date unreadable','date-future':'Date in the future','date-swapped':'Day and month look swapped','date-outlier':'Date far from the others','date-not-mmddyyyy':'Date not in mm-dd-yyyy','population-unreadable':'Population not a number','sheet-missing':'Sheet missing','marked-complete-no-master':'Marked complete, no Master row','review-unmatched':'Political review row not matched','review-invalid':'Political review row not usable'};
  const sel=filt.qtype?ws.filter(i=>i.type===filt.qtype):ws;
  const rows=sel.map(i=>`<tr><td><span class="chip warn">${esc(TL[i.type]||i.type)}</span></td><td><b>${esc(i.hab)}</b><div class="sub">${esc(i.ac)}</div></td><td>${esc(i.msg)}</td><td class="n">${esc(i.sheet)}${i.row?' · row '+i.row:''}</td></tr>`).join('');
  const B=`<div class="card"><h2>Needs fixing at the source</h2><p class="note">These cannot be repaired automatically. Correct them in the Master sheet before the next upload.</p><div class="tools" style="margin-bottom:10px"><select id="qt" aria-label="Issue type"><option value="">All types (${ws.length})</option>${types.map(t=>`<option value="${t}" ${filt.qtype===t?'selected':''}>${esc(TL[t]||t)} (${ws.filter(i=>i.type===t).length})</option>`).join('')}</select></div><div class="tbl"><table><thead><tr><th>Problem</th><th>Habitation</th><th>Detail</th><th class="n">Where</th></tr></thead><tbody>${rows||'<tr><td colspan="4" class="sub" style="padding:20px">Nothing to fix.</td></tr>'}</tbody></table></div></div>`;
  const src=`<div class="sub">Source file: <b>${esc(ds.sourceName||'saved upload')}</b> · ${ds.rawRows} Master rows read, ${ds.records.length} habitations after merging duplicates · cleaned ${fdt(ds.builtAt)}</div>`;
  return `<div style="display:grid;gap:16px">${B}${politicalValidation()}${A}</div>${src}`;
}


// ---------- political data validation and analytical flags ----------
// Warnings about how the political answers can be read. They are not proof that an answer is wrong, and nothing here changes or hides an answer.
function politicalValidation(){
  const all=full.records,recs=filt.vac?all.filter(r=>String(r.acNo)===filt.vac):all;
  const A=LSA.politicalAnalysis(recs),T=A.totals,P=A.params;
  const acn=filt.vac?(full.acs.find(a=>String(a.acNo)===filt.vac)||{}).name:'All constituencies';
  const code=filt.vcode,cst=filt.vcaste,q=filt.vq.trim().toLowerCase();
  const mt=x=>(!cst||x.caste===cst)&&(!q||(x.hab+' '+x.ac+' '+x.caste+' '+(x.text||'')).toLowerCase().includes(q));
  const groups=A.groups.filter(g=>(!code||g.code===code)&&(!cst||g.caste===cst)&&(!q||g.caste.toLowerCase().includes(q)||g.entries.some(mt)));
  const rows=A.rows.filter(x=>(!code||x.code===code)&&mt(x));
  const LV={caste:'Per caste',record:'Per answer',both:'Per caste and answer'};
  const sum=LSA.FLAGS.map(([c,l,sc])=>{const n=A.counts[c];return `<tr class="click ${code===c?'sel':''}" data-vcode="${c}" tabindex="0" data-tip="Show only: ${esc(l)}"><td><b>${esc(l)}</b></td><td class="sub">${LV[sc]}</td><td class="n">${n.groups+n.rows}</td><td class="n"><b>${n.records}</b></td></tr>`;}).join('');
  const castes=[...new Set(A.entries.map(e=>e.caste))].sort((a,b)=>a.localeCompare(b));
  const filters=`<div class="tools" style="margin:12px 0"><label class="sub">Constituency <select id="vac" aria-label="Constituency"><option value="">All (${full.acs.length})</option>${full.acs.map(a=>`<option value="${a.acNo}" ${filt.vac==String(a.acNo)?'selected':''}>${esc(a.name)}</option>`).join('')}</select></label>
   <label class="sub">Category <select id="vcode" aria-label="Issue category"><option value="">All categories</option>${LSA.FLAGS.map(([c,l])=>`<option value="${c}" ${code===c?'selected':''}>${esc(l)} (${A.counts[c].records})</option>`).join('')}</select></label>
   <label class="sub">Caste <select id="vcs" aria-label="Caste"><option value="">Any</option>${castes.map(n=>`<option ${cst===n?'selected':''}>${esc(n)}</option>`).join('')}</select></label>
   <input type="search" id="vq" placeholder="Search habitation or original response" value="${esc(filt.vq)}" aria-label="Search flagged records">
   ${(filt.vac||code||cst||q)?`<button class="btn sm" data-act="clearv">Clear</button>`:''}</div>`;
  const orig=t=>t?`<div class="kn" lang="kn" style="white-space:normal;min-width:200px;max-width:380px">${esc(t)}</div>`:'<span class="sub">(blank)</span>';
  const cl=e=>`${chipLean(e.cls)}${e.ovr?' <span class="chip done">reviewed</span>':''}`;
  const gRows=groups.map(g=>{const es=g.entries.filter(mt).slice(0,300);
    const inner=`<div class="tbl nested"><table><thead><tr><th>Constituency</th><th>Habitation</th><th>Original response</th><th>Automated class</th></tr></thead><tbody>${es.map(e=>`<tr class="click" data-rec="${e.recId}" tabindex="0"><td>${esc(e.ac)}</td><td><b>${esc(e.hab)}</b></td><td>${orig(e.text)}</td><td>${cl(e)}</td></tr>`).join('')}</tbody></table></div>`;
    return `<tr><td><span class="chip warn">${esc(g.label)}</span></td><td><b>${esc(g.caste)}</b><div class="sub">${esc(g.dist)}</div></td><td class="n"><b>${g.n}</b><div class="sub">of ${g.habs} habitations</div></td><td>${esc(acn)}</td><td>${esc(g.note)}<details><summary>Show the ${es.length} record${es.length===1?'':'s'}</summary>${inner}</details></td><td class="sub" style="white-space:normal;min-width:220px">${esc(g.action)}</td></tr>`;}).join('');
  const rRows=rows.slice(0,300).map(x=>`<tr class="click" data-rec="${x.recId}" tabindex="0"><td><span class="chip warn">${esc(x.label)}</span>${x.note?`<div class="sub" style="white-space:normal;max-width:240px;margin-top:4px">${esc(x.note)}</div>`:''}</td><td class="n">1</td><td>${esc(x.ac)}</td><td><b>${esc(x.hab)}</b></td><td>${esc(x.caste)}</td><td>${orig(x.text)}</td><td>${cl(x)}</td><td class="sub" style="white-space:normal;min-width:220px">${esc(x.action)}</td></tr>`).join('');
  const castePart=groups.length?`<h3 style="margin:16px 0 6px;font-size:14px">Caste-level checks <span class="sub">(${groups.length})</span></h3><div class="tbl"><table style="min-width:980px"><thead><tr><th>Issue category</th><th>Caste</th><th class="n">Affected records</th><th>Assembly Constituency</th><th>Detail and records</th><th>Suggested action</th></tr></thead><tbody>${gRows}</tbody></table></div>`:'';
  const recPart=rows.length?`<h3 style="margin:16px 0 6px;font-size:14px">Answer-level checks <span class="sub">(${rows.length}${rows.length>300?', first 300 shown':''})</span></h3><div class="tbl"><table style="min-width:1180px"><thead><tr><th>Issue category</th><th class="n">Affected records</th><th>Assembly Constituency</th><th>Habitation</th><th>Caste</th><th>Original response</th><th>Automated classification</th><th>Suggested action</th></tr></thead><tbody>${rRows}</tbody></table></div>`:'';
  const none=(!groups.length&&!rows.length)?'<div class="sub" style="padding:14px 4px">Nothing flagged for this selection.</div>':'';
  return `<div class="card" id="polval"><h2>Political Data Validation and Analytical Flags</h2>
   <p class="note">Checks on how the political answers can be read. These are <b>analytical warnings, not proof that an answer is wrong</b>. No classification is changed to balance a chart, and the original Kannada or English text is shown for every flag. To correct a class, add a row to a sheet named <b>Political Review</b> in the workbook (AC No, Habitation, Caste, Corrected classification, optional Reviewer note); the original answer is kept and the row is marked reviewed.</p>
   <div class="sub" style="margin-bottom:10px"><b style="color:var(--ink)">${esc(acn)}</b>: ${T.entries} caste answers from ${recs.length} habitation records · <b>${T.valid}</b> valid (a party or multiple parties named) · <b>${T.unclear}</b> unclear · <b>${T.conflict}</b> conflicting · <b>${T.missing}</b> missing${T.reviewed?` · <b>${T.reviewed}</b> reviewed manually`:''}</div>
   <div class="tbl"><table><thead><tr><th>Issue category</th><th>Level</th><th class="n">Flags</th><th class="n">Affected records</th></tr></thead><tbody>${sum}</tbody></table></div>
   <details style="margin-top:8px"><summary class="sub">Thresholds used</summary><ul class="sub" style="margin:6px 0 0;padding-left:18px"><li>Small sample: a caste in fewer than ${P.MIN_HABS} surveyed habitations.</li><li>High concentration: ${P.MIN_HABS} or more valid answers and ${Math.round(P.HIGH_SHARE*100)}% or more naming one party (but not all).</li><li>Single-party concentration: 2 or more valid answers, all naming the same party.</li><li>Conflicting: a second party with at least 2 answers and ${Math.round(P.CONFLICT_SHARE*100)}% or more of the valid answers; or two answers for one caste in one habitation that disagree.</li><li>Classification is keyword-based. "Requiring review" marks answers decided from a wording cue or stated percentages rather than a plain single party name.</li></ul></details>
   ${filters}${none}${castePart}${recPart}</div>`;
}

// ---------- drawer ----------
function scenarioBlock(r){
  const C=r.cps,K=r.conc||{};
  const one=(icn,t,txt,party,parties,why)=>`<div class="scn-box"><div class="t">${ico(icn)}<b>${t}</b>${scnChip(party,parties,why,txt)}</div><div class="q kn" lang="kn">${txt?esc(txt):'<span class="sub">Not recorded for this habitation.</span>'}</div></div>`;
  return `<div class="sec hilite"><h3>Local body and political standing</h3><div class="scn-pair">${one('landmark','Current scenario of the local body',C.localBody,K.lbParty,K.lbParties,K.lbWhy)}${one('flag','Current political scenario and standing',C.polScenario,K.psParty,K.psParties,K.psWhy)}</div></div>`;
}
function concBlock(r){
  const K=r.conc;if(!K)return '';
  const tot=K.total,mx=Math.max(1,tot.BJP,tot.INC,tot.JDS);
  const bars=['BJP','INC','JDS'].map(k=>`<div class="row" style="grid-template-columns:60px minmax(0,1fr) 34px;padding:3px 0"><div class="nm"><b>${PARTY[k].n}</b></div><div class="bar" style="margin:0;background:var(--wash)"><i style="width:${tot[k]/mx*100}%;background:${PARTY[k].c}"></i></div><div class="num">${tot[k]}</div></div>`).join('');
  const forms=FORMS.map(([f,l])=>{const pts=['BJP','INC','JDS'].filter(k=>K.F[f][k]>0).map(k=>`${PARTY[k].n} ${K.F[f][k]}`).join(' · ');const ev=K.ev.filter(e=>e.form===f);
    return `<div class="it"><div class="t"><div>${ico(FORMICON[f])} <b>${l}</b></div><div>${K.formTop[f]?chipLean(K.formTop[f]):'<span class="chip">no clear party</span>'}</div></div>${ev.length?`<ul class="ev kn" lang="kn">${ev.map(e=>`<li><span class="dot" style="background:${PARTY[e.party].c}"></span>${esc(e.label)} <span class="sub">(+${e.pts} ${PARTY[e.party].n})</span></li>`).join('')}</ul>`:'<div class="sub">Nothing in this form points to a party.</div>'}${pts?`<div class="sub">Points: ${pts}</div>`:''}</div>`;}).join('');
  const why=r.polCat==='UNCLEAR'?'No form names a party, so the inclination cannot be concluded.':`${PARTY[r.polCat].n} has the most points (${tot[r.polCat]}). ${K.agree} of ${K.forms} form${K.forms===1?'':'s'} with evidence point to it${K.tie?'; points were tied and the more important form settled it':''}.`;
  return `<div class="sec"><h3>How the inclination was concluded</h3><div style="margin-bottom:6px">${chipConc(r)} <span class="sub">${CONFL[K.conf]||'No'} confidence. ${why}</span></div>${bars}<div class="cast" style="margin-top:10px">${forms}</div></div>`;
}
function drawer(r){
  const ds=full;
  const t=ds.targets.find(x=>x.acNo===r.acNo&&x.village===r.hab);
  const caste=r.castes.map(c=>{const inf=r.infl.find(x=>x.slot===c.slot);return `<div class="it"><div class="t"><div><b>${esc(c.name||'(unnamed)')}</b> <span class="sub">${c.sub?'sub-caste':'caste'} ${c.sub?c.slot-5:c.slot}</span></div><div style="display:flex;gap:8px;align-items:center"><span class="mono"><b>${c.pct==null?'–':c.pct+'%'}</b></span>${chipCls(c)}</div></div>${c.leanText?`<div class="q kn" lang="kn">“${esc(c.leanText)}”</div>`:''}${c.src&&c.cls!=='MISSING'&&c.cls!=='UNCLEAR'?`<div class="sub">Leaning read from: ${esc(c.src)}</div>`:''}${c.why?`<div class="sub" style="color:var(--warn)">Check: ${esc(c.why)}</div>`:''}${c.note?`<div class="sub">Reviewer note: ${esc(c.note)}</div>`:''}${inf?`<div class="q kn" lang="kn">${esc(inf.who)} ${inf.phones.map(p=>`<span class="mono">${p}</span>`).join(' ')} ${inf.badPhones.map(p=>`<span class="sev-warn mono">${p}</span>`).join(' ')}</div>`:''}</div>`;}).join('');
  const P=r.parties;
  const party=(k,l,pos,lead,cst,rem)=>(pos||lead||cst||rem)?`<div class="it"><div class="t"><b>${l}</b></div><dl class="kv kn" lang="kn" style="margin-top:6px">${pos?`<dt>Position</dt><dd>${esc(pos)}</dd>`:''}${lead?`<dt>Local leaders</dt><dd>${esc(lead)}</dd>`:''}${cst?`<dt>Influential castes</dt><dd>${esc(cst)}</dd>`:''}${rem?`<dt>Remarks</dt><dd>${esc(rem)}</dd>`:''}</dl></div>`:'';
  const parties=party('b','BJP',P.bjpPos,P.bjpLead,P.bjpCastes,P.bjpRem)+party('i','INC',P.incPos,P.incLead,P.incCastes,P.incRem)+party('j','JD(S)',P.jdsPos,P.jdsLead,P.jdsCastes,P.jdsRem)+party('o','Other: '+esc(P.othParty||''),P.othPos,P.othLead,P.othCastes,P.othRem);
  const H=r.hot;const hot=[['Temples / Mathas',H.temples],['Festivals',H.festivals],['Apolitical figures',H.apolitical],['Media',H.media],['Social media',H.social],['NGOs',H.ngos],['Caste associations',H.assoc],['Labour unions',H.unions],['Resident associations',H.rwa]].filter(x=>x[1]);
  const C=r.cps;
  const notes=ds.issues.filter(i=>i.hab===r.hab&&i.acNo!==0&&i.sev!=='info'||false);
  const own=ds.issues.filter(i=>i.hab===r.hab&&i.ac===r.ac&&i.sev==='warn');
  return `<div class="scrim" data-close="1"></div><aside class="drawer" role="dialog" aria-label="${esc(r.hab)}">
   <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start"><div><h2>${esc(r.hab)}</h2><div class="sub">${esc(r.ac)} · AC ${r.acNo} · ${esc(r.by)} · submitted ${fdl(r.date)}</div></div><button class="btn" data-close="1">Close</button></div>
   <div class="sec"><h3>Snapshot</h3><dl class="kv"><dt>Population</dt><dd>${fmtN(C.pop)}</dd><dt>Voters (target list)</dt><dd>${fmtN(r.voters)}</dd><dt>Forms received</dt><dd>${t?pips(t.flags)+' '+t.flags.filter(Boolean).length+' of 4':'–'}</dd><dt>Concluded inclination</dt><dd>${chipConc(r)}<div class="sub" style="margin-top:4px">Concluded from all four forms (see below). Not a vote share.</div></dd><dt>Taluk / Zilla / Hobli</dt><dd class="kn" lang="kn">${[C.taluk,C.zilla,C.hobli].map(x=>esc(x||'–')).join(' · ')}</dd></dl></div>
   ${scenarioBlock(r)}
   ${concBlock(r)}
   ${own.length?`<div class="sec" style="background:var(--warnbg)"><h3 style="color:var(--warn)">Needs fixing at source</h3>${own.map(i=>`<div class="sub" style="color:var(--ink)">• ${esc(i.msg)} (row ${i.row})</div>`).join('')}</div>`:''}
   <div class="sec"><h3>Castes and what they said</h3><div class="cast">${caste||'<span class="sub">No caste data.</span>'}</div></div>
   ${parties?`<div class="sec"><h3>Party positions</h3><div class="cast">${parties}</div></div>`:''}
   <div class="sec"><h3>Local issues</h3><dl class="kv kn" lang="kn"><dt>Administrative issues</dt><dd>${esc(C.issues||'–')}</dd></dl>${(C.themes||[]).length?`<div class="chips" style="margin-top:8px">${C.themes.map(x=>`<span class="chip th">${thIco(x)}${esc(x)}</span>`).join('')}</div>`:''}</div>
   ${hot.length?`<div class="sec"><h3>Hotspots and institutions</h3><dl class="kv kn" lang="kn">${hot.map(([a,b])=>`<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl></div>`:''}
  </aside>`;
}

// ---------- main render ----------
const authCard=inner=>`<div class="auth card">${inner}</div>`;
function field(id,label,type,extra){return `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${id}" type="${type}" ${extra||''}></div>`;}
function render(){
  const m=$('#main');
  if(!ds){
    const S=loadState, admin=isAdmin();
    if(S==='config')m.innerHTML=authCard(`<h2>Database not connected</h2><p class="note">This site is missing its Supabase settings. Set <b>SUPABASE_URL</b> and <b>SUPABASE_ANON_KEY</b> in Cloudflare Pages (Settings, Variables and secrets) and redeploy. See the README for the exact steps.</p>`);
    else if(S==='login')m.innerHTML=authCard(`<h2>Sign in</h2><p class="note">Use the email and password issued to you for the LSA Habitation Dashboard.</p><form id="loginform" novalidate>${field('lemail','Email','email','autocomplete="username" required value="'+esc(authEmail)+'"')}${field('lpass','Password','password','autocomplete="current-password" required')}${authMsg?`<p class="${authOk?'sub':'sev-warn'}" role="alert">${esc(authMsg)}</p>`:''}<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn primary" type="submit" ${authBusy?'disabled':''}>${authBusy?'Signing in…':'Sign in'}</button><button class="copy" type="button" data-act="forgot">Forgot password?</button></div></form>`);
    else if(S==='recovery')m.innerHTML=authCard(`<h2>Set a new password</h2><p class="note">Choose a password of at least 8 characters.</p><form id="pwform" novalidate>${field('npass','New password','password','autocomplete="new-password" required')}${field('npass2','Repeat password','password','autocomplete="new-password" required')}${authMsg?`<p class="sev-warn" role="alert">${esc(authMsg)}</p>`:''}<button class="btn primary" type="submit" ${authBusy?'disabled':''}>Save password</button></form>`);
    else if(S==='pending')m.innerHTML=authCard(`<h2>Waiting for access</h2><p class="note">You are signed in as <b>${esc(profile?profile.email:'')}</b>, but an administrator has not given this account access yet. Ask the dashboard administrator to approve it, then reload this page.</p><div style="display:flex;gap:8px"><button class="btn" data-act="reload">Check again</button><button class="btn" data-act="signout">Sign out</button></div>`);
    else if(S==='error')m.innerHTML=authCard(`<h2>Could not load the dashboard</h2><p class="sev-warn" role="alert">${esc(loadErr||'Unknown error')}</p><div style="display:flex;gap:8px"><button class="btn primary" data-act="retry">Try again</button><button class="btn" data-act="signout">Sign out</button></div>`);
    else if(S==='empty')m.innerHTML=admin
      ?`<div class="empty"><h2>Upload the daily Excel to begin</h2><p>Drop the LSA Habitation Task workbook here. It is cleaned on your device, saved for everyone, and the dashboard fills in.</p><div class="drop" id="drop"><button class="btn primary" data-act="pick">Choose Excel file</button><p class="sub" style="margin-top:10px">or drag it onto this box</p></div></div>`
      :`<div class="empty"><h2>No data yet</h2><p>An administrator has not uploaded the first Excel workbook. This page will fill in automatically as soon as they do.</p></div>`;
    else m.innerHTML=`<div class="card"><div class="skel" style="width:40%"></div><div class="skel" style="width:70%;margin-top:12px"></div><div class="skel" style="width:55%;margin-top:12px"></div></div>`;
    return;
  }
  if(tab!=='quality'&&!ds.records.length&&gActive()){m.innerHTML=`<div class="card nofit"><h2>No habitations match these filters</h2><p class="note" style="margin:0">Try a different combination, or clear the filters to see everything.</p><button class="btn primary" data-act="clearg">Clear filters</button></div>`;return;}
  m.innerHTML=({overview:viewOverview,master:viewMaster,caste:viewCaste,parties:viewParties,hot:viewHot,cps:viewCps,quality:viewQuality})[tab]();
}
const ROLELBL={admin:'Administrator',viewer:'Viewer',pending:'No access yet'};
const fdt=x=>{const d=new Date(x);if(isNaN(d))return '–';const p=n=>String(n).padStart(2,'0'),h=d.getHours()%12||12;return p(d.getMonth()+1)+'-'+p(d.getDate())+'-'+d.getFullYear()+', '+h+':'+p(d.getMinutes())+' '+(d.getHours()<12?'am':'pm');};
function head(){
  const admin=isAdmin(),ds=full;
  $('#up').hidden=!admin;
  $('#sync').hidden=!(admin&&syncOK);
  $('#dl').hidden=!(admin&&ds);
  $('#hist').hidden=!admin;
  $('#who').hidden=!profile;
  $('#out').hidden=!profile;
  if(profile)$('#who').innerHTML=`${esc(profile.email||'')} <span class="chip ${profile.role==='admin'?'done':''}">${ROLELBL[profile.role]||esc(profile.role)}</span>`;
  if(ds){
    const fn=(appState&&appState.original_filename)||ds.sourceName;
    $('#fresh').innerHTML=`Data through <b>${fdl(ds.latest)}</b> · uploaded ${fdt((appState&&appState.uploaded_at)||ds.builtAt)}${fn?' · '+esc(fn):''}`;
  }else{
    $('#fresh').textContent=loadState==='loading'?'Loading the latest data…':loadState==='empty'?'No data uploaded yet':(session||profile)?'Signed in':'Sign in to view the dashboard';
  }
}
function renderAll(){renderTabs();head();render();}
function setData(d,st){
  LSA.enrichPolitics(d);   // classify every caste answer the same way for every tab, also for datasets saved earlier
  full=d;ds=scopeOf(full);D=derive(ds);loadState='ready';
  if(st){appState=st;knownVersion=Number(st.version);}
  renderTabs();head();render();
}
let toastT;function toast(msg){let t=$('#toast');if(!t){t=document.createElement('div');t.id='toast';t.className='toast';t.setAttribute('role','status');document.body.appendChild(t);}t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>{t.hidden=true;},7000);}

// ---------- modal (upload progress, upload history) ----------
function modal(html){$('#modal').innerHTML=`<div class="scrim mscrim" ${uploading?'':'data-act="closemodal"'}></div><div class="box" role="dialog" aria-modal="true">${html}</div>`;}
function closeModal(){if(!uploading)$('#modal').innerHTML='';}

// ---------- sign-in / session ----------
function resetUser(){
  if(stopSub){stopSub();stopSub=null;}
  session=null;profile=null;syncOK=false;full=null;ds=null;D=null;G.ac=G.lean=G.caste='';appState=null;knownVersion=-1;
  $('#layer').innerHTML='';if(!uploading)$('#modal').innerHTML='';
}
async function onSession(s){
  if(recovery)return;
  if(!s){resetUser();loadState='login';renderAll();return;}
  if(session&&session.user.id===s.user.id&&(ds||loadState==='loading')){session=s;return;}   // token refresh or tab refocus
  session=s;loadState='loading';renderAll();
  try{profile=await LSABackend.getProfile(s);}catch(e){loadErr=e.message;loadState='error';renderAll();return;}
  if(profile.role==='pending'){loadState='pending';renderAll();return;}
  initSync();
  await loadLive();
}
// ---------- Google Sheet sync (administrators; only when the Cloudflare Worker is deployed and configured) ----------
let syncOK=false;
async function initSync(){
  syncOK=false;
  try{
    const r=await fetch('/api/sync',{headers:{authorization:'Bearer '+session.access_token},cache:'no-store'});
    if(r.ok&&/json/.test(r.headers.get('content-type')||'')){const j=await r.json();syncOK=!!j.configured;}
  }catch(e){}
  head();
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// "Sync Google Sheet": starts the GitHub job, then watches it until it ends and loads the new data
async function syncNow(){
  if(!isAdmin()||uploading||!syncOK)return;
  uploading=true;const b=$('#sync');b.disabled=true;b.textContent='Starting…';
  const auth=async()=>({authorization:'Bearer '+(await LSABackend.getSession()).access_token});
  try{
    const r=await fetch('/api/sync',{method:'POST',headers:await auth()});
    let j;try{j=await r.json();}catch(e){j={state:'error',message:'The sync service did not answer ('+r.status+').'};}
    if(j.state==='running'){toast('A sync is already running. Wait about a minute and refresh.');return;}
    if(j.state!=='started'){toast(j.message||'The Google Sheet sync could not be started.');return;}
    toast('Sync started. It takes about a minute.');
    b.textContent='Syncing… about 1 min';
    const known=new Set(j.known||[]);let run=null;
    for(let i=0;i<60;i++){                                   // up to about 4 minutes
      await sleep(4000);
      try{const g=await fetch('/api/sync',{headers:await auth(),cache:'no-store'}).then(x=>x.json());run=(g.runs||[]).find(x=>!known.has(x.id))||run;}catch(e){}
      if(run&&run.status==='completed')break;
    }
    if(!run||run.status!=='completed'){toast('The sync is taking longer than usual. Refresh the page in a few minutes.');return;}
    if(run.conclusion==='success'){
      const x=await LSABackend.fetchCurrent();$('#layer').innerHTML='';
      if(x.dataset){setData(x.dataset,x.state);toast(`Google Sheet synced: ${x.dataset.records.length} habitations, data through ${fdl(x.dataset.latest)}.`);}
    }else{
      let why='';try{const h=(await LSABackend.history(3)).find(u=>/^Google Sheet: /.test(u.original_filename||'')&&u.status==='failed'&&Date.now()-new Date(u.uploaded_at)<15*60000);why=h&&h.error_message||'';}catch(e){}
      modal(`<div class="mhead"><div><h2>Google Sheet not published</h2></div><button class="btn" data-act="closemodal">Close</button></div><div class="sec" style="background:var(--warnbg)"><h3 style="color:var(--warn)">The sync did not finish</h3>${why?`<p style="margin:0 0 6px">${esc(why)}</p>`:'<p style="margin:0 0 6px">The details are in the job log.</p>'}${run.url?`<p style="margin:0 0 6px"><a href="${esc(run.url)}" target="_blank" rel="noopener noreferrer">Open the job log on GitHub</a></p>`:''}<p class="sub" style="margin:8px 0 0">The dashboard still shows the previous data. Fix the Sheet (or the setting named in the log) and press Sync again.</p></div>`);
    }
  }catch(e){toast('The Google Sheet could not be synced: '+(e&&e.message?e.message:e));}
  finally{uploading=false;b.disabled=false;b.textContent='Sync Google Sheet';}
}
async function loadLive(){
  loadState='loading';renderAll();
  try{
    const r=await LSABackend.fetchCurrent();
    if(!r.dataset){appState=r.state;knownVersion=r.state?Number(r.state.version):0;loadState='empty';renderAll();}
    else setData(r.dataset,r.state);
  }catch(e){loadErr=e.message;loadState='error';renderAll();return;}
  if(!stopSub)stopSub=LSABackend.subscribe(st=>{if(!uploading)refreshFromServer(st);},()=>knownVersion);
}
// another administrator published new data (or this tab regained focus after a change)
async function refreshFromServer(st){
  try{
    const r=await LSABackend.fetchCurrent(st);
    if(!r.dataset)return;
    $('#layer').innerHTML='';
    setData(r.dataset,r.state);
    toast('New data was uploaded. The dashboard has been refreshed.');
  }catch(e){toast('A new upload exists but could not be loaded: '+e.message);}
}

// ---------- upload (administrators) ----------
const UP_STEPS=[['read','Reading the file'],['parse','Opening the workbook'],['check','Checking sheets and columns'],['clean','Cleaning and standardising the data'],['verify','Verifying the result'],['store','Keeping a copy of the original file'],['record','Creating the upload record'],['save','Saving the processed data'],['publish','Switching the dashboard to the new data']];
const tick=()=>new Promise(r=>setTimeout(r,25));
function userErr(title,items){const e=new Error(title);e.title=title;e.items=items;return e;}
function renderUpload(){
  const st=upState;if(!st)return;
  const idx=UP_STEPS.findIndex(s=>s[0]===st.cur);
  const pctDone=st.status==='ok'?100:Math.round(Math.max(idx,0)/UP_STEPS.length*100);
  const steps=UP_STEPS.map(([k,l],i)=>{const c=st.status==='ok'||i<idx?'done':i===idx?(st.status==='error'?'fail':'act'):'todo';return `<li class="ustep ${c}"><span class="ic" aria-hidden="true">${c==='done'?'✓':c==='fail'?'✕':c==='act'?'…':'○'}</span>${esc(l)}</li>`;}).join('');
  const list=(arr,cls)=>arr.length?`<ul class="ulist ${cls}">${arr.map(x=>`<li>${x.sheet?`<b>${esc(x.sheet)}</b>: `:''}${esc(x.msg)}</li>`).join('')}</ul>`:'';
  let body='';
  if(st.status==='error')body=`<div class="sec" style="background:var(--warnbg)"><h3 style="color:var(--warn)">${esc(st.title||'Upload failed')}</h3>${list(st.errors,'')}<p class="sub" style="color:var(--ink);margin:8px 0 0">${ds?'Nothing was changed. The dashboard is still showing the previous data.':'Nothing was saved.'}</p></div>${st.warnings.length?`<div class="sec"><h3>Also noticed</h3>${list(st.warnings,'')}</div>`:''}`;
  else if(st.status==='ok'){const s=st.summary;body=`<div class="sec"><h3>Done</h3><p style="margin:0 0 6px"><b>${s.records}</b> habitations from <b>${s.rows}</b> Master rows. Data through <b>${fdl(s.latest)}</b>. ${s.fixes} automatic fixes applied; <b>${s.warn}</b> item${s.warn===1?'':'s'} to fix at source (see Data quality).</p><p class="sub" style="margin:0">Everyone with access now sees this data.</p></div>${st.warnings.length?`<div class="sec"><h3>Worth a look</h3>${list(st.warnings,'')}</div>`:''}${st.note?`<div class="sec"><div class="sub">${esc(st.note)}</div></div>`:''}`;}
  modal(`<div class="mhead"><div><h2>${st.status==='ok'?'Upload complete':st.status==='error'?'Upload not completed':'Uploading…'}</h2><div class="sub">${esc(st.file)}</div></div>${st.status==='run'?'':'<button class="btn primary" data-act="closemodal">'+(st.status==='ok'?'Done':'Close')+'</button>'}</div><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pctDone}" style="margin:0 0 12px"><i style="width:${pctDone}%;background:${st.status==='error'?'var(--warn)':'var(--done)'}"></i></div><ol class="usteps">${steps}</ol>${body}`);
}
async function handleFile(file){
  if(!file)return;
  if(!isAdmin()){toast('Only administrators can upload workbooks.');return;}
  if(uploading)return;
  uploading=true;
  upState={file:file.name,cur:'read',status:'run',errors:[],warnings:[]};
  renderUpload();
  $('#up').disabled=true;$('#up').textContent='Uploading…';
  const go=async k=>{upState.cur=k;renderUpload();await tick();};
  try{
    if(!/\.(xlsx|xls|xlsm)$/i.test(file.name))throw userErr('Unsupported file type',[{sheet:file.name,msg:'Choose an Excel workbook (.xlsx, .xls or .xlsm).'}]);
    if(!window.XLSX)throw userErr('The Excel reader did not load',[{msg:'Refresh the page and try again.'}]);
    if(file.size>40*1048576)throw userErr('File too large',[{sheet:file.name,msg:'The file is '+Math.round(file.size/1048576)+' MB. The limit is 40 MB.'}]);
    await go('read');const buf=await file.arrayBuffer();
    await go('parse');let wb;
    {const sig=new Uint8Array(buf.slice(0,4)),zip=sig[0]===0x50&&sig[1]===0x4B,ole=sig[0]===0xD0&&sig[1]===0xCF&&sig[2]===0x11&&sig[3]===0xE0;
     if(!zip&&!ole)throw userErr('This file could not be opened as an Excel workbook',[{sheet:file.name,msg:'The file contents are not an Excel workbook. Open it in Excel and save it again as .xlsx, then upload that file.'}]);}
    try{wb=XLSX.read(buf,{type:'array',cellDates:true});}
    catch(e){throw userErr('This file could not be opened as an Excel workbook',[{sheet:file.name,msg:'It may be damaged, password-protected, or not a real Excel file. ('+(e&&e.message?e.message:e)+')'}]);}
    await go('check');const v=LSA.validateWorkbook(XLSX,wb);upState.warnings=v.warnings;
    if(v.errors.length)throw userErr('The workbook cannot be published until these are fixed',v.errors);
    await go('clean');let d;
    try{d=LSA.cleanWorkbook(XLSX,wb,{fileName:file.name});}
    catch(e){throw userErr('The workbook could not be processed',[{msg:e&&e.message?e.message:String(e)}]);}
    await go('verify');const v2=LSA.validateDataset(d);upState.warnings=upState.warnings.concat(v2.warnings);
    if(v2.errors.length)throw userErr('The processed data is not usable',v2.errors);
    const res=await LSABackend.publish(d,file,k=>{upState.cur=k;renderUpload();});
    let st=null;try{st=await LSABackend.fetchState();}catch(e){}
    $('#layer').innerHTML='';
    setData(d,st);
    upState.status='ok';upState.cur='publish';upState.note=res.storageNote;
    upState.summary={records:d.records.length,rows:d.rawRows,latest:d.latest,fixes:Object.values(d.fixes).reduce((a,b)=>a+b,0),warn:D.warn};
    uploading=false;renderUpload();
    toast(`Published ${d.records.length} habitations. ${D.warn} need fixing at source.`);
  }catch(e){
    upState.status='error';upState.title=e.title||'Upload failed';
    upState.errors=e.items||[{msg:e&&e.message?e.message:String(e)}];
    uploading=false;renderUpload();
  }finally{
    uploading=false;
    $('#up').disabled=false;$('#up').textContent="Upload today's Excel";
  }
}
function download(){
  const ds=full;
  if(!ds||!isAdmin())return;
  try{
    const wb=LSA.buildExport(XLSX,ds);
    const out=XLSX.write(wb,{type:'array',bookType:'xlsx'});
    const blob=new Blob([out],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`LSA_Habitation_Cleaned_${ds.latest||'latest'}.xlsx`;
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  }catch(e){toast('Download was not possible: '+(e&&e.message?e.message:e));}
}
async function showHistory(){
  if(!isAdmin())return;
  modal(`<div class="mhead"><h2>Upload history</h2><button class="btn" data-act="closemodal">Close</button></div><div class="skel" style="width:60%"></div><div class="skel" style="width:80%;margin-top:12px"></div>`);
  try{
    const rows=await LSABackend.history(200);rows.forEach((r,i)=>{r.n=rows.length-i;});
    const stc={published:'done',superseded:'',failed:'warn',processing:'prog'};
    const body=rows.map(r=>`<tr><td><b>#${r.n}</b><div class="sub mono" data-tip="${esc(r.id)}">${esc(r.id.slice(0,8))} <button class="copy" data-copy="${esc(r.id)}">copy</button></div></td><td>${esc(r.original_filename)}</td><td>${esc(r.uploaded_by_email||'–')}</td><td>${fdt(r.uploaded_at)}</td><td>${r.latest_data_date?fdl(r.latest_data_date):'–'}</td><td class="n">${r.records_processed==null?'–':fmtN(r.records_processed)}</td><td><span class="chip ${stc[r.status]||''}">${esc(r.status)}</span>${r.error_message?`<div class="sub" style="color:var(--warn);max-width:260px;white-space:normal">${esc(r.error_message)}</div>`:''}</td></tr>`).join('');
    modal(`<div class="mhead"><div><h2>Upload history</h2><div class="sub">${rows.length} upload${rows.length===1?'':'s'}. The most recent successful one is live. A failed upload never replaces live data.</div></div><button class="btn" data-act="closemodal">Close</button></div><div class="tbl"><table style="min-width:720px"><thead><tr><th>Upload</th><th>File</th><th>Uploaded by</th><th>Uploaded</th><th>Latest survey date</th><th class="n">Records</th><th>Status</th></tr></thead><tbody>${body||'<tr><td colspan="7" class="sub" style="padding:24px">No uploads yet.</td></tr>'}</tbody></table></div>`);
  }catch(e){modal(`<div class="mhead"><h2>Upload history</h2><button class="btn" data-act="closemodal">Close</button></div><p class="sev-warn">${esc(e.message)}</p>`);}
}
async function act(a,el){
  if(a==='pick')return $('#file').click();
  if(a==='closemodal')return closeModal();
  if(a==='signout'){try{await LSABackend.signOut();}catch(e){}resetUser();loadState='login';authMsg='';renderAll();return;}
  if(a==='reload')return location.reload();
  if(a==='retry'){if(!session)return;loadErr='';if(!profile){session=null;const s=await LSABackend.getSession();return onSession(s);}return loadLive();}
  if(a==='history')return showHistory();
  if(a==='forgot'){
    const em=(($('#lemail')||{}).value||'').trim();authEmail=em;
    if(!/.+@.+/.test(em)){authMsg='Type your email address above first.';authOk=false;return render();}
    try{await LSABackend.sendPasswordReset(em);authMsg='If that email has an account, a password reset link is on its way.';authOk=true;}
    catch(e){authMsg=e.message;authOk=false;}
    return render();
  }
  if(a==='theme')return cycleTheme();
  if(a==='clearv'){filt.vac=filt.vcode=filt.vcaste=filt.vq='';return render();}
  if(a==='clearg'){G.ac=G.lean=G.caste=G.conf='';Object.keys(filt).forEach(k=>{filt[k]='';});return rescope();}
}
// theme: follows the device by default; the button cycles auto / light / dark (stored as a display preference only)
function applyTheme(m){const r=document.documentElement;if(m==='light'||m==='dark')r.setAttribute('data-theme',m);else r.removeAttribute('data-theme');const b=$('#theme');if(b)b.textContent=m==='light'?'☀ Light':m==='dark'?'☾ Dark':'◐ Auto';}
function cycleTheme(){const cur=(()=>{try{return localStorage.getItem('lsa-theme')||'auto';}catch(e){return 'auto';}})();const nx=cur==='auto'?'light':cur==='light'?'dark':'auto';try{localStorage.setItem('lsa-theme',nx);}catch(e){}applyTheme(nx);}

// ---------- events ----------
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-tab],[data-go],[data-day],[data-glean],[data-ac],[data-rec],[data-close],[data-act],[data-copy],[data-vcode],[data-gconf]');
  if(!t)return;
  if(t.dataset.tab)return setTab(t.dataset.tab);
  if(t.dataset.go)return go(t.dataset.go);
  if(t.dataset.day){openDay=openDay===t.dataset.day?null:t.dataset.day;return render();}
  if(t.dataset.glean!==undefined){G.lean=G.lean===t.dataset.glean?'':t.dataset.glean;return rescope();}
  if(t.dataset.ac){const n=+t.dataset.ac;openAC=openAC===n?null:n;return render();}
  if(t.dataset.rec){const r=full.records.find(x=>x.id==t.dataset.rec);if(r){$('#layer').innerHTML=drawer(r);}return;}
  if(t.dataset.close){$('#layer').innerHTML='';return;}
  if(t.dataset.gconf!==undefined){G.conf=G.conf===t.dataset.gconf?'':t.dataset.gconf;return rescope();}
  if(t.dataset.vcode){filt.vcode=filt.vcode===t.dataset.vcode?'':t.dataset.vcode;return render();}
  if(t.dataset.act)return act(t.dataset.act,t);
  if(t.dataset.copy){const v=t.dataset.copy;const done=()=>{t.textContent='copied';setTimeout(()=>t.textContent='copy',1200);};try{navigator.clipboard.writeText(v).then(done,()=>{});}catch(x){}}
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){$('#layer').innerHTML='';closeModal();}
  if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-ac],[data-rec],[data-go],[data-day],[data-vcode],[data-gconf]')){e.preventDefault();e.target.click();}
});
document.addEventListener('input',e=>{
  const id=e.target.id;
  const keep=()=>{const p=e.target.selectionStart;render();const n=$('#'+id);if(n){n.focus();try{n.setSelectionRange(p,p);}catch(x){}}};
  if(['q','iq','pq','cq','ppq','hq','vq','lpq'].includes(id)){filt[id]=e.target.value;keep();}
});
document.addEventListener('change',e=>{
  const id=e.target.id,v=e.target.value;
  if(id==='file'){handleFile(e.target.files[0]);e.target.value='';return;}
  if(id==='gac'){G.ac=v;return rescope();}
  if(id==='gcs'){G.caste=v;return rescope();}
  const SEL={fac:'ac',flean:'lean',pac:'pac',ppa:'pparty',ith:'itheme',qt:'qtype',cac:'cac',ccs:'ccaste',ppc:'ppac',hac:'hac',hfd:'hfield',vac:'vac',vcode:'vcode',vcs:'vcaste',lbp:'lbp',psp:'psp'};
  if(SEL[id])filt[SEL[id]]=v;else return;
  render();
});
$('#up').addEventListener('click',()=>$('#file').click());
$('#dl').addEventListener('click',download);
$('#sync').addEventListener('click',syncNow);
document.addEventListener('submit',async e=>{
  const f=e.target;if(!f||(f.id!=='loginform'&&f.id!=='pwform'))return;
  e.preventDefault();
  if(f.id==='loginform'){
    const em=f.lemail.value.trim(),pw=f.lpass.value;authEmail=em;
    if(!em||!pw){authMsg='Enter your email and password.';authOk=false;return render();}
    authBusy=true;authMsg='';render();
    try{await LSABackend.signIn(em,pw);}   // the auth listener loads the dashboard
    catch(x){authMsg=x.message;authOk=false;}
    authBusy=false;if(authMsg)render();
  }else{
    const a=f.npass.value,b=f.npass2.value;
    if(a.length<8){authMsg='Use at least 8 characters.';return render();}
    if(a!==b){authMsg='The two passwords do not match.';return render();}
    authBusy=true;authMsg='';render();
    try{await LSABackend.setPassword(a);recovery=false;authBusy=false;toast('Password updated.');try{history.replaceState(null,'','#overview');}catch(x){}onSession(await LSABackend.getSession());}
    catch(x){authMsg=x.message;authBusy=false;render();}
  }
});
['dragover','dragenter'].forEach(ev=>document.addEventListener(ev,e=>{if(isAdmin()&&!uploading&&e.dataTransfer&&[...e.dataTransfer.types].includes('Files')){e.preventDefault();const d=$('#drop');if(d)d.classList.add('over');}}));
document.addEventListener('dragleave',()=>{const d=$('#drop');if(d)d.classList.remove('over');});
document.addEventListener('drop',e=>{if(isAdmin()&&!uploading&&e.dataTransfer&&e.dataTransfer.files.length){e.preventDefault();handleFile(e.dataTransfer.files[0]);}});
// tooltip
const tip=$('#tip');
document.addEventListener('mouseover',e=>{const t=e.target.closest('[data-tip]');if(t){tip.textContent=t.getAttribute('data-tip');tip.style.display='block';}});
document.addEventListener('mousemove',e=>{if(tip.style.display==='block'){const x=Math.min(e.clientX+12,innerWidth-tip.offsetWidth-8);tip.style.left=x+'px';tip.style.top=(e.clientY+16)+'px';}});
document.addEventListener('mouseout',e=>{if(e.target.closest('[data-tip]')&&!(e.relatedTarget&&e.relatedTarget.closest&&e.relatedTarget.closest('[data-tip]')))tip.style.display='none';});
window.addEventListener('hashchange',()=>{const k=normTab((location.hash||'#overview').slice(1));if(k&&k!==tab){tab=k;openDay=null;renderTabs();render();}});

// ---------- boot ----------
try{applyTheme(localStorage.getItem('lsa-theme')||'auto');}catch(e){applyTheme('auto');}
(async function boot(){
  renderTabs();head();
  if(!LSABackend.isConfigured()){loadState='config';renderAll();return;}
  try{
    // The auth listener must be registered before anything else touches the client.
    LSABackend.onAuthChange((event,s)=>{
      if(event==='PASSWORD_RECOVERY'){recovery=true;session=s;profile=null;full=null;ds=null;loadState='recovery';authMsg='';setTimeout(renderAll,0);return;}
      if(event==='SIGNED_OUT'){setTimeout(()=>onSession(null),0);return;}
      if(event==='SIGNED_IN'){setTimeout(()=>onSession(s),0);}
    });
    const s=await LSABackend.getSession();
    if(recovery){loadState='recovery';renderAll();return;}
    await onSession(s);
  }catch(e){loadErr=e.message;loadState='error';renderAll();}
})();
})();
