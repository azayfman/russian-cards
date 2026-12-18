import { $, $$, esc, ruH, shuffle, norm, headword } from './util.js';
import { CARDS } from './data.js';
import { ST } from './store.js';
import { evidence } from './learning.js';
import { sheet, sheetHead, closeSheets } from './ui.js';
import { MODES, hooks, startSession, SES, sbody, sfoot, optsHtml, afterAnswer } from './session.js';

// The two forms in each question fit the same grammatical slot.
const lessons = [
  [['одева́ть','надева́ть'],['Я помога́ю сестре́ ___ ребёнка.','В моро́з на́до ___ ша́пку.'],'Одева́ть takes the person you dress. Надева́ть takes the item you put on.'],
  [['знать','уме́ть'],['Ну́жно ___ а́дрес шко́лы.','Спаса́тель до́лжен ___ пла́вать.'],'Знать takes a fact or a person. Уме́ть plus an infinitive describes a skill.'],
  [['идти́','ходи́ть'],['Сейча́с нам пора́ ___ домо́й.','Я люблю́ ка́ждый день ___ в парк.'],'Идти́ follows one trip in one direction. Ходи́ть here describes a repeated trip.'],
  [['слы́шать','слу́шать'],['Из-за шу́ма я переста́л ___ твой го́лос.','На уро́ке ну́жно внима́тельно ___ учи́теля.'],'Слы́шать means that sound reaches you. Слу́шать means you pay attention to it.']
];
const vocab = () => Object.values(CARDS).filter(c=>c.t==='v');
export function contrasts() {
  const personal=[];
  for (const [key,[count]] of Object.entries(evidence().pairs).sort((a,b)=>b[1][0]-a[1][0])) {
    let ids; try { ids=JSON.parse(key); } catch { continue; }
    if (!Array.isArray(ids)||ids.length!==2) continue;
    const pair=ids.map(id=>CARDS[id]);
    if (pair.some(c=>!c || ST.cards[c.id]?.su) || pair[0].en===pair[1].en || norm(pair[0].ru)===norm(pair[1].ru)) continue;
    personal.push({count,words:pair.map(c=>c.ru),pair,why:pair.map(c=>c.ru+' — '+c.en).join(' · ')});
  }
  const cards=vocab();
  const built=lessons.map(([words,sentences,why],i)=>({words,sentences,why,pair:words.map((w,j)=>cards.find(c=>norm(headword(c.ru))===norm(w)) || {id:'contrast:'+i+':'+j,ru:w,en:why,t:'v',n:0})}));
  return [...personal,...built];
}
export function pairQueue(groups) {
  return shuffle(groups.flatMap(({words,pair,sentences,why})=>pair.map((c,i)=>{
    const ex=hooks.exampleFor(c);
    const context=sentences?.[i] || (ex?.[2] && ex[0].includes(ex[2]) ? ex[0].replace(ex[2],'___')+' · '+ex[1] : c.en);
    return {...c, contrast:{words,answer:words[i],context,why,other:pair[1-i],full:sentences?.[i].replace('___',words[i]) || ex?.[0]}};
  })));
}
MODES.contrast={
  noSrs:true, noRequeue:true,
  show(c) {
    const x=c.contrast;
    const q=SES.cur={base:c,kind:'v',label:'Words I confuse',ans:x.answer,ruAns:true,opts:shuffle(x.words),other:x.other};
    sbody.innerHTML=`<div class="qcard"><div class="qlabel">Which word fits?</div><div class="q-main ru sm">${ruH(x.context)}</div></div>${optsHtml(q)}<div id="contrastResult" role="status"></div>`;
    sfoot.innerHTML='';
    q.onPick=(i,ok)=>{
      $$('.opt',sbody).forEach((b,k)=>{b.disabled=true;b.classList.add(q.opts[k]===x.answer?'ok':i===k?'no':'dim');});
      $('#contrastResult').innerHTML=`<div class="res ${ok?'ok':'no'}"><b class="ru">${ruH(x.full||x.answer)}</b><small>${esc(x.why)}</small></div>`;
      afterAnswer(q,ok,{stay:true,srs:false});
    };
  }
};
export const CONTRAST_ACT={
  confusions(){
    const sets=contrasts();
    sheet(sheetHead('Words I confuse')+`<p class="note">Mix-ups from answers and matching games appear first. Pairs you miss twice get priority. Pick a pair to practice both directions.</p>
      <button class="btn p full" data-act="pairRound">Practice a mix</button>
      <div class="mod">Pairs</div><div class="grp">${sets.map(({count,words},i)=>`<button class="row" data-act="pairRound" data-i="${i}"><span>${esc(words.join(' / '))}<small>${count?count+' mix-up'+(count===1?'':'s'):'Two sentences'}</small></span></button>`).join('')}</div>`,null,{push:true});
  },
  pairRound(el) {
    const all=contrasts(), groups=el.dataset.i!=null?[all[+el.dataset.i]]:all.slice(0,8);
    closeSheets();startSession('contrast',pairQueue(groups),{noSrs:true});
  }
};
