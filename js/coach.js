import { $, esc, ruH, ic, shuffle, plain } from './util.js';
import { S, ST, META, setExamDate } from './store.js';
import { CARDS, byL, ALL_LESSONS, REV, deckCards, lessonLabel, lessonName } from './data.js';
import { skills, evidence, score, skillSummary, weaknesses } from './learning.js';
import { sheet, sheetHead, closeSheets, toast } from './ui.js';
import { grammarStats, questionName, LAB_ACT } from './lab.js';
import { DRILLS, prepDrill } from './drills.js';
import { SES, MODES, startSession, hooks, showType, qCard } from './session.js';
import { readiness, weakFirst } from './srs.js';

const all = () => Object.values(byL).flat().filter(c=>!ST.cards[c.id]?.su);
const pct = row => row?.[1] ? Math.round(100*score(row))+'%' : '—';
const row = (attrs, title, sub, badge='') => `<button class="row" ${attrs}><span>${esc(title)}<small>${esc(sub)}</small></span><b>${esc(badge)}</b>${ic('next')}</button>`;
const drillNames = Object.fromEntries(DRILLS.map(x=>x.slice(0,2)));
export function skillPanel(c) {
  const rows = evidence().cards[c.id];
  if (!rows) return '';
  const tested = Object.keys(skills).filter(k=>rows[k]?.[4]>=2);
  return `<div class="mod">Skills · ${tested.length} of 4 consistent</div><div class="grp">${Object.entries(skills).map(([k,name])=>{
    const r=rows[k], text = r ? r[0]+' of '+r[1]+' unaided'+(r[4]>=2?' · consistent':'') : 'No attempts yet';
    return row('data-act="practiceSkill" data-k="'+k+'" data-id="'+esc(c.id)+'"',name,text,pct(r));
  }).join('')}</div><p class="note">Two unaided successes in a row count as consistent.</p>`;
}
function topicButton(key,r) {
  const [m,kind] = key.split('|');
  const sub=r[0]+' of '+r[1]+' right · Practice this weakness';
  if (m==='text'||m==='ear') return row(`data-act="labGo" data-m="quick" data-type="${esc(kind)}"${m==='ear'?' data-hear="1"':''}`,(m==='ear'?'Listening · ':'Reading · ')+questionName(kind),sub,pct(r));
  if (!drillNames[m]) return '';
  return row(`data-act="practiceTopic" data-key="${esc(key)}"`,drillNames[m]+(kind?' · '+kind:''),sub,pct(r));
}
const grammarRow = t => row(`data-act="labGo" data-m="fill" data-n="${+t.n}" data-tag="${esc(t.key)}"`,t.title,'Lesson '+lessonLabel(t.n)+' · '+t.wrong+' missed · Practice this weakness',pct([t.right,t.right+t.wrong]));
export async function notebook() {
  const db=evidence(), cards=all();
  const grammar=await grammarStats();
  const topics=Object.entries(db.topics).filter(([key,r])=>!key.startsWith('grammar|')&&r[1]>r[0]&&r[4]<3).sort((a,b)=>score(a[1])-score(b[1]));
  const groups=grammar.filter(t=>t.wrong && (db.topics['grammar|'+t.n+'|'+t.key]?.[4] || 0)<3).sort((a,b)=>a.right/(a.right+a.wrong)-b.right/(b.right+b.wrong));
  const mistakes=db.misses.slice(0,30).map(m=>{
    const c=CARDS[m.id], msg=[m.context, m.you && 'You answered “'+m.you+'”', m.expected && 'Answer · '+m.expected].filter(Boolean).join(' · ');
    const title=c?plain(c.ru):skills[m.skill] || 'Exercise';
    if (c) return row('data-act="card" data-id="'+esc(c.id)+'"',title,msg);
    const [cat,n,tag]=String(m.topic).split('|');
    const attr=cat==='grammar'?`data-act="labGo" data-m="fill" data-n="${+n}" data-tag="${esc(tag)}"`:['ear','text'].includes(cat)?`data-act="labGo" data-m="quick" data-type="${+n}" ${cat==='ear'?'data-hear="1"':''}`:'data-act="practiceTopic" data-key="'+esc(m.topic)+'"';
    return row(attr,title,msg);
  }).join('');
  sheet(sheetHead('Mistake notebook')+`<p class="note">Tap a skill for a short round. Missed words stay in the rotation until three unaided successes. Each skill has its own practice schedule.</p>
    <div class="mod">Vocabulary</div><div class="grp">${Object.entries(skills).map(([k,name])=>{
      const r=skillSummary(cards,k), weak=weaknesses(k,cards);
      return row(`data-act="practiceSkill" data-k="${k}"`,name,weak.length ? weak.length+' to revisit · '+weaknesses(k,cards,true).length+' due' : 'Practice from your deck',pct(r));
    }).join('')}${row('data-act="confusions"','Words I confuse','Practice pairs in context')}</div>
    <div class="mod">Weak spots</div><div class="grp">${topics.map(([k,r])=>topicButton(k,r)).join('')+groups.map(grammarRow).join('')||'<p class="note">Miss a trainer or sentence question to add a focused round here.</p>'}</div>
    <div class="mod">Recent misses</div><div class="grp">${mistakes||'<p class="note">Your next mistakes will appear here.</p>'}</div>`);
}
export const modeForSkill = {read:'learn',write:'write',listen:'listen',use:'context'};
export function targeted(skill,cards,opts={}) {
  if (!cards.length) return toast('No cards ready', 'Choose a deck to practice', 'info');
  closeSheets();
  startSession(modeForSkill[skill],cards,{...opts,direction:skill==='read'?'ru':'en',skill,noSrs:true});
}
MODES.context = {
  noSrs:true,
  show(c) {
    const ex=hooks.exampleFor(c), target=ex?.[2];
    if (!target || !ex[0].includes(target)) return MODES.write.show(c);
    const q=SES.cur={kind:'case',base:c,ruAns:true,ans:target,label:'Complete the sentence',say:ex[0],
      promptHtml:`<div class="q-main ru sm">${ruH(ex[0].replace(target,'_____'))}</div><div class="q-sub">${esc(ex[1])}</div>`};
    showType(q,qCard(q));
  }
};
export function duePractice(limit) {
  const cards=deckCards({types:{v:true}});
  const choices=Object.keys(skills).map(k=>[k,weaknesses(k,cards,true).filter(c=>k!=='use'||hooks.exampleFor(c)?.[2])]).sort((a,b)=>b[1].length-a[1].length);
  const [skill,items]=choices[0];
  return items.length ? {skill,items:items.slice(0,limit)} : null;
}
const lessonCards = n=>deckCards({lessons:REV(n)||[n],types:{v:true},extras:false}).filter(c=>!ST.cards[c.id]?.su);
export function prepPlan(n) {
  const cs=lessonCards(n), db=evidence().cards, data=c=>db[c.id]||{};
  const untested=cs.filter(c=>!Object.values(data(c)).some(r=>r[7]>0));
  const writing=cs.filter(c=>score(data(c).read)>=.65 && (!data(c).write || score(data(c).write)<.8 || data(c).write[4]===0));
  const listen=weaknesses('listen',cs), missed=weaknesses('write',cs);
  const newTest=weakFirst(untested).slice(0,12);
  const spell=[...new Set([...missed,...writing])].slice(0,12);
  const size=Math.min(cs.length, S.testN);
  return {cs,newTest,spell,listen:listen.slice(0,12),size,untested:untested.length};
}
const nextExam=()=>Object.keys(S.exams||{}).map(Number).filter(n=>new Date(S.exams[n]+'T23:59:59')>=new Date() && (REV(n)||byL[n])).sort((a,b)=>S.exams[a].localeCompare(S.exams[b]))[0]||S.cur;
export async function examSheet(n=nextExam()) {
  const plan=prepPlan(n), {cs,size}=plan;
  const tags=(await grammarStats(REV(n)||[n])).filter(t=>t.wrong>0).sort((a,b)=>a.right/(a.right+a.wrong)-b.right/(b.right+b.wrong));
  const last=META.lessonTests[n], date=S.exams[n]||'';
  const days=date?Math.round((new Date(date+'T00:00:00')-new Date().setHours(0,0,0,0))/86400000):null;
  const when=days==null?'Set your test day':days<0?'Test date passed':days===0?'Test today':days===1?'Test tomorrow':days+' days left';
  const button=(mode,label,detail)=>row(`data-act="prepRound" data-m="${mode}" data-n="${n}"`,label,detail);
  const words=cs=>cs.length+(cs.length===1?' word':' words');
  const test=button('final','Timed practice test',size+' questions · '+Math.max(1,Math.ceil(size*.5))+' min · all three sections');
  sheet(sheetHead('DLI exam prep')+`<div class="grp"><label class="row"><span>Lesson</span><select class="inp" id="prepLesson">${ALL_LESSONS().filter(k=>byL[k]||REV(k)).map(k=>`<option value="${k}"${n===k?' selected':''}>${lessonLabel(k)} · ${esc(lessonName(k))}</option>`).join('')}</select></label>
    <label class="row"><span>${when}</span><input class="inp" type="date" id="prepDate" value="${esc(date)}"></label></div>
    <div class="mod">Readiness estimate</div><div class="panel"><div class="prep-score">${Math.round(readiness(cs)*100)}%</div>
    <p>${plan.untested} of ${cs.length} words untested${last?' · Last test '+last.last+'%':''}</p>
    <p class="note">40% scheduled recall, 30% unaided skill accuracy and 30% test accuracy. Untried words contribute zero. Use this estimate to plan practice.</p></div>
    <div class="mod">Your plan</div><div class="grp">${days!==null && days>=0 && days<=1?test:''}
    ${plan.newTest.length?button('newTest','Untested vocabulary',words(plan.newTest)+' · graded mini-test'):''}
    ${plan.spell.length?button('spell','Recall and spelling',words(plan.spell)+' · type the Russian'):''}
    ${plan.listen.length?button('listen','Listening mistakes',words(plan.listen)+' · identify the meaning'):''}
    ${tags.slice(0,3).map(grammarRow).join('')}
    ${button('cram','Review weakest words','Start with the lowest recall estimates')}
    ${days!==null && days>=0 && days<=1?'':test}</div>
    <button class="btn s full" style="margin-top:14px" data-act="labExam">Mock reading exam</button>`,()=>hooks.refresh());
  $('#prepLesson').onchange=e=>examSheet(+e.target.value);
  $('#prepDate').onchange=e=>{setExamDate(n,e.target.value);examSheet(n);};
}
export const COACH_ACT={
  examPrep(el){examSheet(+el.dataset.n||nextExam());},
  prepRound(el){
    const n=+el.dataset.n, m=el.dataset.m, plan=prepPlan(n);
    closeSheets();
    if (m==='final'||m==='newTest') {
      const full=m==='final';
      return startSession('test',full?plan.cs:plan.newTest,{lesson:full?n:null, exam:true, n:full?plan.size:plan.newTest.length, minutes:full?Math.max(1,Math.ceil(plan.size*.5)):0});
    }
    if (m==='cram') return startSession('cards',weakFirst(plan.cs).slice(0,30),{lesson:n});
    targeted(m==='spell'?'write':'listen',plan[m]);
  },
  notebook,
  practiceSkill(el) {
    const {k,id}=el.dataset, own=CARDS[id], weak=weaknesses(k,all()), pool=own?[own]:weak.length?weak:shuffle(deckCards({types:{v:true}}).filter(c=>!ST.cards[c.id]?.su));
    const cards=k==='use'?pool.filter(c=>hooks.exampleFor(c)?.[2]):pool;
    if (k==='use'&&!cards.length) {
      const mode=own?.t==='c'?'write':own?.pos==='n'?'cases':own?.pos==='a'?'agree':'';
      if (mode) { closeSheets(); return prepDrill(mode).then(()=>startSession(mode,[own])); }
      const n=own?.n || S.cur; closeSheets(); return LAB_ACT.labGo({dataset:{n,m:'fill'}});
    }
    targeted(k,cards.slice(0,12));
  },
  async practiceTopic(el) {
    const key=el.dataset.key,[m,kind]=key.split('|');
    if (!drillNames[m]) return;
    const misses=evidence().misses.filter(x=>x.topic===key).map(x=>CARDS[x.id]).filter(c=>c&&!ST.cards[c.id]?.su);
    await prepDrill(m);
    const opts={};
    if (kind && (m==='cases'||m==='agree')) {
      const [label,number]=kind.split(' ');
      opts.caseOnly=[number==='plural'?'pl':'sg',['Nominative','Genitive','Dative','Accusative','Instrumental','Prepositional'].indexOf(label)];
    }
    closeSheets();
    startSession(m,!MODES[m].noCards && misses.length ? [...new Set(misses)].slice(0,15):null, opts);
  },
};
