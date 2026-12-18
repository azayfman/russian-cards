import { $, esc, ic, norm, plain } from './util.js';
import { CARDS, loadGrammar, loadDict, loadSentences, searchCards, lessonLabel } from './data.js';
import { labIndex } from './lab.js';
import { sheet, sheetHead } from './ui.js';
import { SRC } from './data.js';

let loading;
async function collect() {
  const [g, index, dict, sentences]=await Promise.all([loadGrammar(),labIndex(),loadDict(),loadSentences()]);
  const texts=[], grammar=[], forms=new Map();
  let missing=0;
  for (const c of Object.values(CARDS)) {
    const d=c.lem && (dict.n[c.lem] || dict.a[c.lem]);
    if (d) forms.set(c.id,norm(d.flat(4).join(' ')));
  }
  for (const [n,x] of Object.entries(g.lessons||{})) grammar.push({attr:'data-act="grammar" data-n="'+(+n)+'"',title:x.title,body:x.body});
  for (const x of g.ref||[]) grammar.push({attr:'data-act="gref" data-id="'+esc(x.id)+'"',title:x.title,body:x.body});
  for (const [n,rows] of Object.entries(sentences)) for (const [ru,en] of rows) texts.push({title:ru.replace(/[{}]/g,''),body:en,attr:'data-act="phrases" data-n="'+(+n)+'"'});
  const keys=['s','q','p'].flatMap(kind=>Object.keys(index[kind]).map(k=>kind+k));
  // Never index the reserved exam forms.
  async function worker(){
    while (keys.length) {
      const f=keys.shift();
      try {
        const d=await fetch('data/lab/'+f+'.json').then(r=>r.json());
        for (const item of d.items) {
          if (f[0]==='p') texts.push({pass:true,title:item.t,body:[item.te,...item.ru.flat(),...item.en.flat()].join(' '),attr:`data-act="labRead" data-f="${esc(f)}" data-id="${esc(item.id)}"`});
          else {
            const quick=f[0]==='q';
            const title=quick?item[2]:item[2].replace('{}',item[3]==='—'?'':item[3]);
            texts.push({pass:quick,title,body:quick?item[4]:item[6],attr:`data-act="labGo" data-m="${quick?'quick':'fill'}" data-n="${+d.n}" data-only="${esc(item[0])}"`});
          }
        }
      } catch { missing++; }
    }
  }
  await Promise.all(Array.from({length:5},worker));
  for(const x of [...texts,...grammar]) x.key=norm(x.title+' '+x.body).replace(/[{}*]/g,'');
  return {forms,grammar,texts,missing};
}
const snippet = (body,key) => {
  const s=plain(body).replace(/[{}*#|]/g,'').replace(/\s+/g,' ').trim(), start=Math.max(0,norm(s).indexOf(key)-40);
  return (start?'…':'')+s.slice(start,start+138)+(s.length>start+138?'…':'');
};
const item = (attr,title,detail) => `<button class="row" ${attr}><span>${esc(title)}<small>${esc(detail)}</small></span>${ic('next')}</button>`;
export function openSearch() {
  sheet(sheetHead('Search the course')+`<div class="search">${ic('search')}<input class="inp" id="allSearch" type="search" placeholder="Russian or English" autocomplete="off" aria-label="Search the course"></div><div id="searchHits" aria-live="polite"></div>`);
  const input=$('#allSearch'), out=$('#searchHits');
  let idx, timer, limit=6;
  function render(){
    const q=norm(input.value).trim();
    if (!q) {out.innerHTML='<p class="note">Search words, forms, grammar, examples and readings. Stress marks are optional.</p>';return;}
    const pool=Object.values(CARDS).filter(c=>c.t!=='f');
    const found=new Set(searchCards(q,pool)); if(idx) for(const c of pool) if(idx.forms.get(c.id)?.includes(q)) found.add(c);
    const cards=[...found].sort((a,b)=>Number(norm(b.ru).startsWith(q))-Number(norm(a.ru).startsWith(q)));
    const groups=new Map();
    for(const [key,title] of [['v','Cards'],['c','Conjugations']]) groups.set(title,cards.filter(c=>c.t===key));
    if (SRC.or) groups.set('Dictionary',SRC.or.find(q));      // Dictionary mode: its loaded words too (js/orus.js)
    if (idx) {
      const matches=idx.texts.filter(x=>x.key.includes(q));
      groups.set('Grammar',idx.grammar.filter(x=>x.key.includes(q)));
      groups.set('Examples',matches.filter(x=>!x.pass));
      groups.set('Reading',matches.filter(x=>x.pass));
    }
    let html='',more=false;
    for(const [name,list] of groups) {
      if (!list.length) continue;
      if(list.length>limit) more=true;
      html+=`<div class="mod">${name} · ${list.length}</div><div class="grp">${list.slice(0,limit).map(x=>x.attr?item(x.attr,x.title,snippet(x.body,q)):item('data-act="card" data-id="'+esc(x.id)+'"',x.ru,lessonLabel(x.n)+' · '+x.en)).join('')}</div>`;
    }
    out.innerHTML=html+(idx?(html?'':'<p class="note">No matches found.</p>')+(idx.missing?'<p class="note">Some texts are unavailable offline.</p>':''):'<p class="note">Checking texts and forms…</p>')+(more?'<button class="btn s full" id="showHits">More results</button>':'');
    if(more) $('#showHits').onclick=()=>{limit+=20;render();};
  }
  input.oninput=()=>{clearTimeout(timer);limit=6;timer=setTimeout(()=>{if(input.isConnected)render();},120);};
  input.focus(); render();
  (loading??=collect()).then(data=>{idx=data;if (data.missing) loading=null; if(input.isConnected) render();}).catch(()=>{loading=null; if(input.isConnected) out.append('Some course material is unavailable.');});
}
