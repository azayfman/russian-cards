import { $, esc, ruH, ic, shuffle, plain, dkey, plural } from './util.js';
import { S, ST, META, setExamDate, logDay, setS } from './store.js';
import { CARDS, byL, ALL_LESSONS, REV, deckCards, lessonLabel, lessonName, loadGrammar, examCards as lessonCards } from './data.js';
import { skills, evidence, score, skillSummary, skillCoverage, weaknesses } from './learning.js';
import { sheet, sheetUpdate, sheetHead, closeSheets, toast, currentAction, whileLoading } from './ui.js';
import { grammarStats, questionName, weakScore } from './lab.js';
import { DRILLS, prepDrill, prepSentences } from './drills.js';
import { SES, MODES, MODE_INFO, startSession, hooks, showType, qCard, showCur } from './session.js';
import { preparation, weakFirst } from './srs.js';

const all = () => Object.values(byL).flat().filter(c=>!ST.cards[c.id]?.su);
const free = () => deckCards({types:{v:true,c:true,f:false}}).filter(c=>!ST.cards[c.id]?.su);
const pct = row => row?.[1] ? Math.round(100*score(row))+'%' : '—';
const rowH = (attrs, titleH, sub, badge='') => `<button class="row" ${attrs}><span>${titleH}<small>${esc(sub)}</small></span><b>${esc(badge)}</b>${ic('next')}</button>`;
const row = (attrs, title, sub, badge='') => rowH(attrs,esc(title),sub,badge);
const drillNames = Object.fromEntries(DRILLS.map(x=>x.slice(0,2)));
// The run that clears a weakness (learning.js): three unaided successes, each on a later practice day.
const CLEAR = 3;
export function skillPanel(c) {
  const rows = evidence().cards[c.id];
  if (!rows) return '';
  const tested = Object.keys(skills).filter(k=>rows[k]?.[4]>=CLEAR);
  return `<div class="mod">Skills · ${tested.length} of 4 consistent</div><div class="grp">${Object.entries(skills).map(([k,name])=>{
    const r = rows[k], stats = skillCoverage([c],k);
    const text = r ? r[0]+' of '+r[1]+' in practice · '+dateOf(stats.last)+
      (r[4]>=CLEAR?' · consistent':'')+
      (stats.delayed?' · '+stats.delayedHits+'/'+stats.delayed+' delayed':'')+
      (stats.helped?' · '+stats.helped+' assisted':'')+
      (stats.retries?' · '+plural(stats.retries,'retry','retries'):'')+
      (stats.self?' · '+stats.self+' self-rated':'') : 'No attempts yet';
    return row('data-act="practiceSkill" data-k="'+k+'" data-id="'+esc(c.id)+'"',name,text,pct(r));
  }).join('')}</div><p class="note">Three spaced successes count as consistent. New hints, retries and self-ratings stay out of this count.</p>`;
}
// Where a word stands whole in a sentence, so the gap never cuts into a longer word («Э́_____ го́род» for тот). -1 if it is not there.
const LET = /[\p{L}\p{M}]/u;
export function wordAt(text, word) {
  if (!text || !word) return -1;
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word,i+1)) if (!LET.test(text[i-1] || ' ') && !LET.test(text[i+word.length] || ' ')) return i;
  return -1;
}
// Mask every repetition, including the two halves of «ни … ни …».
export function contextGap(ex) {
  const target=ex?.[2];
  let rest=ex?.[0], text='', count=0, at;
  while ((at=wordAt(rest,target))>=0) {
    text+=rest.slice(0,at)+'_____';
    rest=rest.slice(at+target.length);
    count++;
  }
  return count ? {ex,text:text+rest,count} : null;
}
const gapOf = c => contextGap(hooks.exampleFor(c));
function topicButton(key,r) {
  const [m,kind] = key.split('|');
  const sub=r[0]+' of '+r[1]+' right · Practice this weakness';
  if (m==='text'||m==='ear') return row(`data-act="labGo" data-m="quick" data-type="${esc(kind)}"${m==='ear'?' data-hear="1"':''}`,(m==='ear'?'Listening · ':'Reading · ')+questionName(kind),sub,pct(r));
  if (!drillNames[m]) return '';
  return row(`data-act="practiceTopic" data-key="${esc(key)}"`,drillNames[m]+(kind?' · '+kind:''),sub,pct(r));
}
const grammarRow = t => row(`data-act="labGo" data-m="fill" data-n="${+t.n}" data-tag="${esc(t.key)}"`,t.title,'Lesson '+lessonLabel(t.n)+' · '+t.wrong+' missed · Practice this weakness',pct([t.right,t.right+t.wrong]));
// The grammar notes behind missed points, one tap away.
const notesLinks = (ns, G) => (ns=ns.filter(n=>G?.lessons?.[n])).length ? `<div class="coach-links">${ns.slice(0,4).map(n=>`<button class="chip" data-act="grammar" data-n="${+n}">${ic('book')}Lesson ${esc(lessonLabel(n))} notes</button>`).join('')}</div>` : '';
const when = at => { const k=dkey(at); return k===dkey() ? 'today' : k===dkey(Date.now()-864e5) ? 'yesterday' : new Date(at).toLocaleDateString('en-US',{month:'short',day:'numeric'}); };
const MODE_NAME = Object.assign(Object.fromEntries(MODE_INFO.map(x=>[x[0],x[1]])),drillNames,{review:'Flashcards',context:'Complete the sentence',contrast:'Word pairs'});
const SPOTS = 8;      // weak spots shown before “Show all”
// One row per word or exercise: the newest miss, how often it happened, the skill and the day, and whether it has been cleared since.
function missRow(m, n, db) {
  const c=CARDS[m.id], r=c && m.skill ? db.cards[c.id]?.[m.skill] : m.topic ? db.topics[m.topic] : null, ctx=MODE_NAME[m.context] || m.context, [cat,k,tag]=String(m.topic).split('|');
  const title=c && !SENT_DRILLS.has(cat) ? '' : skills[m.skill] || drillNames[cat] || 'Exercise';
  const msg=[skills[m.skill]!==title && skills[m.skill], ctx!==skills[m.skill] && ctx!==title && ctx, m.you && 'You answered “'+m.you+'”', m.expected && 'Answer · '+m.expected, when(m.at)+(n>1?' · '+n+' times':''), r?.[4]>=CLEAR && r[2]>m.at && 'cleared since'].filter(Boolean).join(' · ');
  const topicAttr=cat==='grammar'?`data-act="labGo" data-m="fill" data-n="${+k}" data-tag="${esc(tag)}"`:['ear','text'].includes(cat)?`data-act="labGo" data-m="quick" data-type="${esc(k)}" ${cat==='ear'?'data-hear="1"':''}`:drillNames[cat]?'data-act="practiceTopic" data-key="'+esc(m.topic)+'"':'';
  // A miss in one of the word's skills opens its card. A trainer or sentence miss (stress, gender, word order…) opens a round of that trainer, which starts with what was missed.
  const attr=c && (m.skill || !topicAttr) ? 'data-act="card" data-id="'+esc(c.id)+'"' : topicAttr, titleH=title ? esc(title) : ruH(c.ru);
  // Nothing to open (a pair word with no card of its own, a deleted card): plain text, not a button that does nothing.
  return attr ? rowH(attr,titleH,msg) : `<div class="row"><span>${titleH}<small>${esc(msg)}</small></span></div>`;
}
export async function notebook(el) {
  const db=evidence(), cards=all(), full=!!el?.dataset?.all;
  const current=currentAction();
  const [grammar,G]=await whileLoading(Promise.all([grammarStats(),loadGrammar()]),'Loading notebook…');
  if (!current()) return;
  const topics=Object.entries(db.topics).filter(([key,r])=>!key.startsWith('grammar|')&&r[1]>r[0]&&r[4]<CLEAR);
  const groups=grammar.filter(t=>t.wrong && (db.topics['grammar|'+t.n+'|'+t.key]?.[4] || 0)<CLEAR);
  // All weak spots in one list, the latest misses first, so what needs attention now is on top. The rest wait behind “Show all”.
  const spots=[...topics.map(([k,r])=>({at:r[3],s:score(r),h:topicButton(k,r)})),...groups.map(t=>({at:db.topics['grammar|'+t.n+'|'+t.key]?.[3] || 0,s:1-weakScore(t),h:grammarRow(t),n:t.n}))]
    .filter(x=>x.h).sort((a,b)=>b.at-a.at || a.s-b.s), shown=full ? spots : spots.slice(0,SPOTS);
  const seen=new Map(); for (const m of db.misses) { const k=m.id ? m.id+'|'+(m.skill || m.topic) : m.topic+'|'+m.context; const g=seen.get(k); g ? g.n++ : seen.set(k,{m,n:1}); }
  const mistakes=[...seen.values()].slice(0,30).map(({m,n})=>missRow(m,n,db)).join('');
  sheet(sheetHead('Mistake notebook')+`<p class="note">Tap a skill for a short round. Clear a missed word with three spaced correct answers. Hints, retries and self-ratings stay out of this count.</p>
    <p class="note">Recognition: knowing the meaning. Production: typing the Russian. Listening: knowing it by ear. Application: using it in a sentence or in the right form.</p>
    <div class="mod">Vocabulary</div><div class="grp">${Object.entries(skills).map(([k,name])=>{
      const r=skillSummary(cards,k), weak=weaknesses(k,cards), words=weak.slice(0,3).map(c=>plain(c.ru).replace(/\s*\(.*$/,'')).join(', ')+(weak.length>3?'…':'');
      return row(`data-act="practiceSkill" data-k="${k}"`,name,weak.length ? weak.length+' to revisit · '+weaknesses(k,cards,true).length+' due · '+words : 'Practice from your deck',pct(r));
    }).join('')}${row('data-act="confusions"','Words I confuse','Practice pairs in context')}</div>
    <div class="mod">Weak spots</div><div class="grp">${shown.map(x=>x.h).join('')||'<p class="note">Miss a trainer or sentence question to add a focused round here.</p>'}${spots.length>shown.length?row('data-act="notebook" data-all="1"','Show all '+spots.length+' weak spots','The latest misses are listed first'):''}</div>
    ${notesLinks([...new Set(shown.filter(x=>x.n!=null).map(x=>x.n))],G)}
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
    const g=gapOf(c);
    if (!g) return MODES.write.show(c);
    const {ex,text,count}=g, target=ex[2];
    const q=SES.cur={kind:'case',base:c,ruAns:true,ans:target,label:count>1?'Type the repeated word once':'Complete the sentence',say:ex[0],
      promptHtml:`<div class="q-main ru sm">${ruH(text)}</div><div class="q-sub">${esc(ex[1])}</div>`};
    showType(q,qCard(q));
  }
};
export function duePractice(limit, cards=deckCards({types:{v:true}})) {
  const choices=Object.keys(skills).map(k=>[k,weaknesses(k,cards,true).filter(c=>k!=='use'||gapOf(c))]).sort((a,b)=>b[1].length-a[1].length);
  const [skill,items]=choices[0];
  return items.length ? {skill,items:items.slice(0,limit)} : null;
}

const daysTo = date => date ? Math.round((new Date(date+'T00:00:00')-new Date().setHours(0,0,0,0))/86400000) : null;
// The nearest test date still ahead, within `within` days: {n, days}.
export function soonExam(within=7, lesson=null) {
  const out=Object.keys(S.exams||{}).map(Number).filter(n=>REV(n)||byL[n]).map(n=>({n,days:daysTo(S.exams[n])})).filter(x=>(lesson==null || lesson===x.n) && x.days>=0 && x.days<=within).sort((a,b)=>a.days-b.days);
  return out[0] || null;
}
// Words to type from English for Today: ones the learner already recognizes (in review, or picked right in practice).
// Production has its own spacing, apart from the card's schedule: the word's production row comes due again 1, 2 and 4 days after
// right answers, then at longer gaps (learning.js), so a word typed right once in a while keeps coming back to be typed.
// Missed words come first, then words due again and words never typed, taken in turn. A test within a week narrows the pick to that test's words.
export function productionWords(limit, skip=new Set(), scope=null, ex=soonExam(7)) {
  const cs=scope || (ex ? lessonCards(ex.n) : deckCards({types:{v:true}}).filter(c=>!ST.cards[c.id]?.su)), db=evidence().cards, now=Date.now();
  const known=c=>{ const st=ST.cards[c.id], r=db[c.id]?.read; return (st?.s===2 && st.r>0) || (r && r[4]>=1 && score(r)>=.65); };
  const pool=shuffle(cs.filter(c=>{ const w=db[c.id]?.write; return c.t==='v' && !skip.has(c.id) && known(c) && (!w || w[5]<=now); }));
  const w=c=>db[c.id]?.write, missed=pool.filter(c=>w(c) && w(c)[3] && w(c)[4]<CLEAR), due=pool.filter(c=>w(c) && !missed.includes(c)).sort((a,b)=>w(a)[5]-w(b)[5]), never=pool.filter(c=>!w(c));
  const items=missed.slice(0,limit); while (items.length<limit && (due.length || never.length)) { if (due.length) items.push(due.shift()); if (never.length && items.length<limit) items.push(never.shift()); }
  return {items, exam:ex};
}
export function prepPlan(n, days=null) {
  const cs=lessonCards(n), db=evidence().cards, data=c=>db[c.id]||{};
  const untested=cs.filter(c=>!Object.values(data(c)).some(r=>r[7]>0));
  // Never studied: no schedule and no answer yet. They are learned first; the short class test takes only words already met.
  const fresh=untested.filter(c=>!ST.cards[c.id]?.s && !Object.keys(data(c)).length), met=untested.filter(c=>!fresh.includes(c));
  const writing=cs.filter(c=>score(data(c).read)>=.65 && (!data(c).write || score(data(c).write)<.8 || data(c).write[4]===0));
  const listen=weaknesses('listen',cs), missed=weaknesses('write',cs);
  // With the date known, a day's share of what is left, so the rounds grow as the test comes closer.
  const writingCount=new Set([...missed,...writing].map(c=>c.id)).size;
  const left=new Set([...untested,...missed,...writing,...listen].map(c=>c.id)).size, quota=days>0 ? Math.ceil(left/days) : days===0 ? left : 0, per=Math.min(30,Math.max(12,quota));
  const newTest=weakFirst(met).slice(0,per);
  const spell=[...new Set([...missed,...writing])].slice(0,per);
  const studied=cs.filter(c=>ST.cards[c.id]?.s);
  const size=Math.min(cs.length, S.testN);
  return {cs,newTest,spell,writingCount,listen:listen.slice(0,per),size,untested:untested.length,fresh,studied,quota,left,per};
}
const nextExam=()=>Object.keys(S.exams||{}).map(Number).filter(n=>new Date(S.exams[n]+'T23:59:59')>=new Date() && (REV(n)||byL[n])).sort((a,b)=>S.exams[a].localeCompare(S.exams[b]))[0]||S.cur;
// The three displayed components use the same denominators as the estimate.
function parts(p, at) {
  const pct = n => Math.round(n*100)+'%';
  return [
    [at ? 'Memory on test day' : 'Memory now',pct(p.memory),p.reviewed+' of '+p.words+' words in review'],
    ['Skill estimate',pct(p.skills),p.measured+' of '+(p.words*3)+' word and skill combinations tried'],
    ['Test evidence',pct(p.test),p.tested+' of '+p.words+' words tested · limited credit for small samples']
  ];
}
// The test day as a time, for recall projected to it (midday, so the day's own study counts). null: no date, or one already past.
export const examAt = date => { const t = date ? new Date(date+'T12:00:00').getTime() : NaN; return t > Date.now() ? t : null; };
const whenText = days => days==null?'Set your test day':days<0?'Test date passed':days===0?'Test today':days===1?'Test tomorrow':days+' days left';
function planRows(n, plan, days, tags) {
  const button=(mode,label,detail)=>row(`data-act="prepRound" data-m="${mode}" data-n="${n}"`,label,detail);
  const words=cs=>plural(cs.length,'word');
  const allow=Math.max(0,S.newPerDay+(logDay().xn || 0)-Math.max(0,logDay().nw-(+logDay().onw || 0))), learnN=Math.min(plan.per,plan.fresh.length);
  const r={
    test:button('final','Timed class test',plural(plan.size,'question')+' · '+Math.max(1,Math.ceil(plan.size*.5))+' min · all three sections'),
    learn:learnN?button('learn','New words',words(plan.fresh)+' never studied · flashcards for '+learnN+(allow<learnN?' · practice only, today’s new-word limit is reached':'')):'',
    newTest:plan.newTest.length?button('newTest','Not yet tested',words(plan.newTest)+' you have met · a short class test'):'',
    spell:plan.spell.length?button('spell','Recall and spelling',words(plan.spell)+' · type the Russian'):'',
    listen:plan.listen.length?button('listen','Listening mistakes',words(plan.listen)+' · identify the meaning'):'',
    grammar:tags.slice(0,3).map(grammarRow).join(''),
    cram:plan.studied.length?button('cram','Review weakest words',plural(Math.min(30,plan.studied.length),'studied word')+' · the lowest recall first'):'',
  };
  // In the last two days, production and the timed test come first.
  const order=days!==null && days>=0 && days<=2 ? ['test','spell','newTest','listen','grammar','learn','cram'] : ['learn','newTest','spell','listen','grammar','cram','test'];
  return order.map(k=>r[k]).join('');
}
const partRows = (prep, at) => parts(prep,at).map(([k,v,sub])=>`<p class="note"><b>${k} ${v}</b> · ${sub}</p>`).join('');
const dateOf = at => at ? new Date(at).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}) : '';
export function coverage(cs) {
  const prior=cs.filter(c=>ST.cards[c.id]?.s===2 && !ST.cards[c.id]?.r).length;
  const delayed=Object.keys(skills).map(k=>skillCoverage(cs,k));
  const rows=Object.values(skills).map((name,i)=>{
    const m=delayed[i];
    const extras=[
      m.first && m.firstHits+'/'+m.first+' on first exposure',
      m.independent && m.hits+'/'+m.independent+' independent',
      m.helped && m.helped+' assisted',
      m.retries && (m.retries===1?'1 retry':m.retries+' retries'),
      m.self && m.self+' self-rated',
      m.earlier && m.earlier+' older answers without a breakdown'
    ].filter(Boolean);
    return `<div class="skill-coverage"><b>${name}</b><span>${m.tried}/${m.words} words tried${m.today?' · '+m.today+' today':''}${m.last?' · last '+esc(dateOf(m.last)):''}</span>
      <span>${m.delayed?m.delayedHits+'/'+m.delayed+' delayed first attempts correct · last '+esc(dateOf(m.delayedAt)):'No delayed checks yet'}</span>
      ${extras.length?`<small>${extras.join(' · ')}</small>`:''}</div>`;
  });
  const checked=delayed.reduce((n,m)=>n+m.delayed,0), hits=delayed.reduce((n,m)=>n+m.delayedHits,0);
  const latest=Math.max(...delayed.map(m=>m.delayedAt));
  return `<div class="delay-line"><b>Delayed recall</b> · ${checked ? hits+'/'+checked+' correct · last '+esc(dateOf(latest)) : 'Waiting for a later attempt'}</div>
    <details class="skill-record"><summary>Skill coverage · ${plural(cs.length,'word')} · ${prior} marked known</summary>${rows.join('')}
    <p class="note">A delayed check is a first unaided attempt on a later study day, at least 18 hours after the previous attempt. First exposure counts only the first recorded try at a skill, when unaided.</p></details>`;
}
let prepRequest=0;
export async function examSheet(n=nextExam(), update=false) {
  const current=currentAction(), request=++prepRequest, form=update ? $('#prepLesson') : null;
  const date=S.exams[n]||'', days=daysTo(date), plan=prepPlan(n,days), {cs}=plan;
  const [G,grammar]=await whileLoading(Promise.all([loadGrammar(),grammarStats(REV(n)||[n])]),'Loading exam prep…');
  const tags=grammar.filter(t=>t.wrong>0).sort((a,b)=>(b.right+b.wrong>=3)-(a.right+a.wrong>=3) || weakScore(b)-weakScore(a));      // ranked as Texts ranks them: three answers before a point counts as weak
  if (!current() || request!==prepRequest || (update && (!form || form!==$('#prepLesson') || form.closest?.('.out')))) return;
  const prep=preparation(cs,examAt(date)), last=META.lessonTests[n], today=new Date(), min=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0');
  const quota=p=>p.quota && p.left ? `<p class="note">About ${p.quota} word${p.quota===1?'':'s'} a day to cover the ${p.left} not yet ready before the test.</p>` : '';
  const html=sheetHead('Exam prep')+`<div class="grp"><label class="row"><span>Lesson</span><select class="inp" id="prepLesson">${ALL_LESSONS().filter(k=>byL[k]||REV(k)).map(k=>`<option value="${k}"${n===k?' selected':''}>${lessonLabel(k)} · ${esc(lessonName(k))}</option>`).join('')}</select></label>
    <label class="row"><span id="prepWhen">${whenText(days)}</span><input class="inp" type="date" id="prepDate" aria-label="Test date" min="${min}" value="${esc(date)}"></label>
    <button class="row" data-act="prepClear" data-n="${n}" id="prepClear"${date?'':' hidden'}><span>Clear the test date</span></button></div>
    ${n>=101 && n<=109 ? `<button class="row" data-act="prepScope" data-n="${n}" aria-pressed="${!!S.examNews}"><span>Include News in thematic tests<small>${S.examNews?'Course + News':'Course only'} · independent of the study deck</small></span>${ic(S.examNews?'check':'plus')}</button>` : ''}
    <div class="mod">Preparation estimate</div><div class="panel"><div class="prep-score" id="prepScore">${Math.round(prep.estimate*100)}%</div>
    <p>${plan.untested} of ${cs.length} words untested · ${plan.writingCount} need writing. These groups overlap.</p>
    ${last && last.at ? `<p class="note">Last test · ${esc(new Date(last.at).toLocaleDateString())} · ${last.last}%${last.total?' of '+last.total+' questions':''}${last.requested && !last.listening?' · listening unassessed':''}</p>` : ''}
    ${coverage(cs)}
    <div id="prepParts">${partRows(prep,examAt(date))}</div>
    <p class="note">Use this estimate to plan practice. It weighs memory 40%, recognition, production and listening together 30%, and tests 30%. Untried skills count as zero. New assisted answers, retries and self-ratings stay out of the skill estimate.</p><div id="prepQuota">${quota(plan)}</div></div>
    <div class="mod">Your plan</div><div class="grp" id="prepPlan">${planRows(n,plan,days,tags)}</div>${notesLinks(tags.length?[...new Set(REV(n)||[n])]:[],G)}
    <button class="btn s full" style="margin-top:14px" data-act="labExam">Mock reading exam</button>`;
  if (update) sheetUpdate(html); else sheet(html,()=>hooks.refresh());
  $('#prepLesson').onchange=e=>examSheet(+e.target.value,true);
  // A new date updates the countdown and the plan in place: the input stays put, so an open date picker is not pulled from under the finger.
  const redraw=v=>{
    const d=daysTo(v), p=prepPlan(n,d), at=examAt(v), estimate=preparation(cs,at);
    $('#prepWhen').textContent=whenText(d);
    $('#prepScore').textContent=Math.round(estimate.estimate*100)+'%';
    $('#prepParts').innerHTML=partRows(estimate,at);
    $('#prepPlan').innerHTML=planRows(n,p,d,tags);
    $('#prepQuota').innerHTML=quota(p);
    $('#prepClear').hidden=!v;
  };
  $('#prepDate').onchange=e=>{ setExamDate(n,e.target.value); redraw(e.target.value); };
  clearDate=()=>{ setExamDate(n,''); $('#prepDate').value=''; redraw(''); toast('Test date cleared','','check'); };
}
let clearDate=()=>{};
// Application needs a sentence with the word in it. A word with none goes to the trainer that uses it (cases for nouns, agreement for adjectives, the table for verbs), never to an unrelated lesson drill.
function practiceUse(words) {
  if (!words.length) words=shuffle(free().filter(c=>c.t==='v' && gapOf(c)));
  const ctx=words.filter(c=>c.t==='v' && gapOf(c));
  if (ctx.length) return targeted('use',ctx.slice(0,12));
  if (!words.length) return toast('No cards ready', 'Choose a deck to practice', 'info');
  const verbs=words.filter(c=>c.t==='c'), nouns=words.filter(c=>c.pos==='n'), adjs=words.filter(c=>c.pos==='a');
  const [mode,list]=verbs.length?['write',verbs]:nouns.length && nouns.length>=adjs.length?['cases',nouns]:adjs.length?['agree',adjs]:[null,words];
  closeSheets();
  if (!mode) return targeted('write',words.slice(0,12));
  const current=currentAction();
  whileLoading(prepDrill(mode)).then(()=>{ if (!current()) return; const fit=list.filter(c=>!MODES[mode].filter || MODES[mode].filter(c)); fit.length ? startSession(mode,fit.slice(0,12)) : targeted('write',words.filter(c=>c.t==='v').slice(0,12)); });
}
// The sentence trainers draw their own round from the deck. A weak-spot round is drawn from the lesson of the latest missed sentence instead,
// and the missed sentences come first. A miss keeps the sentence (its English or its Russian: Word order, Dictation) or the word that filled the gap (Sentences).
const SENT_DRILLS = new Set(['cloze','build','dictation']);
async function sentenceRound(m, key) {
  const current=currentAction();
  const all=await whileLoading(prepSentences()), pin=[], fits=s=>m==='cloze' ? !!s.target : (n=>n>=3 && n<=9)(s.ru.split(/\s+/).length);
  if (!current()) return;
  for (const x of evidence().misses) {
    if (x.topic!==key || !x.expected) continue;
    for (const s of all) if (fits(s) && !pin.includes(s) && (m==='cloze' ? plain(s.target)===plain(x.expected) : s.en.slice(0,160)===x.expected || plain(s.ru).slice(0,160)===plain(x.expected))) pin.push(s);
    if (pin.length>=8) break;
  }
  closeSheets();
  if (!startSession(m,null,pin.length ? {lesson:pin[0].n} : {}) || !pin.length || SES?.mode!==m) return;
  const mine=pin.slice(0,8).map((s,i)=>({id:'s:'+s.n+':m'+i,t:'s',n:s.n,ru:s.ru,en:s.en,s}));
  SES.q=[...mine,...SES.q.filter(c=>!pin.includes(c.s))].slice(0,Math.max(mine.length,SES.q.length)); SES.total=SES.q.length; showCur();
}
export const COACH_ACT = {
  prepScope(el) { setS('examNews',!S.examNews); return examSheet(+el.dataset.n,true); },
  examPrep(el){examSheet(+el.dataset.n||nextExam());},
  prepClear(){ clearDate(); },
  prepRound(el){
    const n=+el.dataset.n, m=el.dataset.m, plan=prepPlan(n,daysTo(S.exams[n]));
    closeSheets();
    if (m==='final'||m==='newTest') {
      const full=m==='final';
      return startSession('test',full?plan.cs:plan.newTest,{lesson:full?n:null, exam:true, n:full?plan.size:plan.newTest.length, minutes:full?Math.max(1,Math.ceil(plan.size*.5)):0});
    }
    // Studied words only, so cramming never starts dozens of new words past the day's limit. New words have their own row, within the limit.
    if (m==='cram') return startSession('cards',weakFirst(plan.studied).slice(0,30),{lesson:n});
    if (m==='learn') { const L=logDay(), allow=Math.max(0,S.newPerDay+(L.xn || 0)-Math.max(0,L.nw-(+L.onw || 0))), q=plan.fresh.slice(0,plan.per); return startSession('cards',q,{lesson:n,noSrs:allow<q.length}); }
    targeted(m==='spell'?'write':'listen',plan[m]);
  },
  notebook,
  practiceSkill(el) {
    const {k,id}=el.dataset, own=CARDS[id], weak=weaknesses(k,all());
    if (k==='use') return practiceUse(own ? [own] : weak);
    targeted(k,(own?[own]:weak.length?weak:shuffle(free().filter(c=>c.t==='v'))).slice(0,12));
  },
  async practiceTopic(el) {
    const key=el.dataset.key,[m,kind]=key.split('|');
    if (!drillNames[m]) return;
    if (SENT_DRILLS.has(m)) return sentenceRound(m,key);
    // The words missed under this topic come first (kept per topic, so they outlast the shared log), then others the trainer takes from the deck.
    const db=evidence(), ids=[...(db.tids?.[key] || []),...db.misses.filter(x=>x.topic===key).map(x=>x.id)];
    const misses=[...new Set(ids)].map(id=>CARDS[id]).filter(c=>c&&!ST.cards[c.id]?.su);
    const current=currentAction();
    await whileLoading(prepDrill(m));
    if (!current()) return;
    const opts={};
    if (kind && (m==='cases'||m==='agree')) {
      const [label,number]=kind.split(' ');
      opts.caseOnly=[number==='plural'?'pl':'sg',['Nominative','Genitive','Dative','Accusative','Instrumental','Prepositional'].indexOf(label)];
    }
    const fits=c=>!MODES[m].filter || MODES[m].filter(c), mine=misses.filter(fits).slice(0,15);
    const pad=mine.length && mine.length<8 ? shuffle(free().filter(c=>fits(c) && !mine.includes(c))).slice(0,8-mine.length) : [];
    closeSheets();
    startSession(m,!MODES[m].noCards && mine.length ? [...mine,...pad]:null, opts);
  },
};
