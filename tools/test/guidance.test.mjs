// Guidance: Today's plan, the mistake notebook's evidence rules, word pairs, exam prep, quests, freezes and ranks.
import './shim.mjs';
import assert from 'node:assert/strict';
const nodes = new Map();
const node = selector => {
  if (!nodes.has(selector)) nodes.set(selector, { style: { setProperty(){} }, dataset: {}, hidden: true, classList: {add(){},remove(){},toggle(){},contains(){return false;}}, addEventListener(){}, querySelector(){return null;}, querySelectorAll(){return [];}, focus(){}, blur(){}, setAttribute(){}, append(){}, remove(){}, prepend(){}, getBoundingClientRect(){return {width:100,height:100,top:1,left:1};} });
  return nodes.get(selector);
};
document.querySelector=node; document.body.style={}; document.createElement=()=>node('tmp');
Object.assign(globalThis,{innerWidth:390,innerHeight:844,matchMedia:()=>({matches:false}),requestAnimationFrame(){},cancelAnimationFrame(){}});
globalThis.speechSynthesis={getVoices:()=>[],cancel(){},addEventListener(){},speak(u){u.onend&&u.onend();}};
globalThis.SpeechSynthesisUtterance=class {};
const realNow=Date.now; let T=realNow(); Date.now=()=>T;
const MIN=6e4, DAY=864e5;
const {S, ST, META, setExamDate, logDay} = await import('../../js/store.js');
const {loadData, CARDS, byL} = await import('../../js/data.js');
const {norm, dkey, dayAdd, calendarKey} = await import('../../js/util.js');
const session = await import('../../js/session.js');
await loadData();
Object.assign(S,{sfx:false,haptics:false,xp:true,confetti:false,celeb:false,fx:false,reduceMotion:true});
const L=await import('../../js/learning.js'), {evidence, track, skillFor, weaknesses, lemmaCard} = L;
const coach=await import('../../js/coach.js'), today=await import('../../js/today.js'), game=await import('../../js/game.js');
const {prepSentences}=await import('../../js/drills.js'); await prepSentences();
const {headword}=await import('../../js/util.js');
const fresh=()=>{ META.evidence={cards:{},topics:{},pairs:{},misses:[]}; };
let n=0; const ok=(c,m)=>{ assert.ok(c,m); n++; };

// ----- a weakness clears only with spaced successes (coach#6, time#3), and 50/50 taps give no credit
fresh(); const [a,b]=byL[18];
track(a,'write',false); T+=MIN; track(a,'write',true); track(a,'write',true); track(a,'write',true);
let r=evidence().cards[a.id].write; ok(r[4]===0 && weaknesses('write',[a]).length===1,'three answers within minutes of a miss do not clear it');
T+=10*MIN; track(a,'write',true); r=evidence().cards[a.id].write; ok(r[4]===1 && r[5]===dayAdd(T,1),'the first spaced success counts; the next one is due at the start of the next study day');
T+=MIN; track(a,'write',true); ok(evidence().cards[a.id].write[4]===1,'a success before the row is due adds nothing to the run');
T=evidence().cards[a.id].write[5]; track(a,'write',true); ok(evidence().cards[a.id].write[4]===2,'due the next study day, counted');
ok(weaknesses('write',[a],true).length===0,'not due again until two days later');
T=evidence().cards[a.id].write[5]+MIN; track(a,'write',true); ok(weaknesses('write',[a]).length===0,'three spaced successes clear it');
track(b,'read',false,{context:'Blitz'}); T+=20*MIN; track(b,'read',true,{context:'Blitz'}); track(b,'read',true,{context:'Match'});
ok(evidence().cards[b.id].read[4]===0 && evidence().cards[b.id].read[0]===0 && evidence().cards[b.id].read[1]===1,'a Blitz miss counts; Blitz and Match right answers leave the row as it was (mode-match-blitz#1)');

// ----- which skill an answer shows (pedagogy#v1, drills-words#4, coach#1)
const sk=(mode,cur,extra={})=>skillFor({mode,cur,opts:{},...extra},a);
ok(sk('review',null,{ruSide:'back'})==='read','a self-graded English-to-Russian flip is recall, not production');
ok(sk('review',null,{ruSide:'back',typedRes:{ok:true}})==='write','a typed and checked Russian answer is production');
for (const m of ['stress','gender','spell','speak','scriptw','build','dictation','alphabet']) ok(sk(m,{})===null,m+' stays under its trainer topic, not in a word skill');
ok(sk('script',{ruAns:true,opts:['дом']})==='read','recognizing handwritten words is still graded');
ok(sk('write',{ruAns:true})==='write' && sk('learn',{ruAns:true,opts:['x']})==='read' && sk('listen',{})==='listen' && sk('cases',{})==='use' && sk('test',{sec:'listen'})==='listen','the other modes keep their skills');
fresh(); const p0=track(a,null,false,{topic:'stress',context:'stress'});
ok(!evidence().cards[a.id] && evidence().topics.stress[1]===1 && evidence().tids.stress[0]===a.id,'a stress miss is kept under its topic with the word, not as a skill row');
L.undoTrack(p0); ok(!evidence().tids.stress && !evidence().topics.stress,'and undo takes it back');

// ----- a sentence's base form finds its card outside the item's own lesson (coach#7)
const earlier=byL[6].find(c=>headword(c.ru) && !byL[18].some(x=>norm(headword(x.ru))===norm(headword(c.ru))));
ok(lemmaCard(18,headword(earlier.ru))===earlier,'lemmaCard reaches an earlier lesson: '+earlier.ru);
ok(lemmaCard(18,headword(byL[18][3].ru))===byL[18][3],'and still prefers the item\'s own lesson');

// ----- the Application gap never cuts into another word (coach#13)
ok(coach.wordAt('Э́то го́род большо́й, а тот ма́ленький.','то')===-1,'то inside Э́то and тот is not a gap');
ok(coach.wordAt('Я ви́жу то окно́.','то')===8 && coach.wordAt('Письмо́ шло с се́вера.','с')===12,'a whole word is found');

// ----- word pairs retire after three spaced clean answers, and one-off slips fade (contrast#6, storage-growth#8)
fresh(); const [x,y]=byL[18].slice(12,14), key=L.pairKey(x.id,y.id);
track(x,'read',false,{other:y}); ok(evidence().pairs[key][0]===1,'a mix-up is recorded');
for (let i=0;i<3;i++) { T=Math.max(T+11*MIN,evidence().pairs[key][3]); track(x,'read',true,{other:y}); }
ok(!evidence().pairs[key],'three spaced clean answers retire the pair');
track(x,'read',false,{other:y}); T+=31*DAY; track(byL[18][20],'read',false,{other:byL[18][21]});
ok(!evidence().pairs[key] && Object.keys(evidence().pairs).length===1,'a single slip older than 30 days is pruned');

// ----- Today: reviews before new words, a production step, a test near (pedagogy#6, do-first 15, examprep#4)
T=new Date(2026,11,20,0,15).getTime(); fresh(); for (const k of Object.keys(ST.cards)) delete ST.cards[k];
S.lessons=[18]; S.homeToday=true; S.exams={}; META.log={}; META.td=null;
const due=byL[18].slice(0,30);
for (const c of due) ST.cards[c.id]={s:2,d:T-DAY,i:3,S:3,D:5,r:2,t:T-4*DAY,l:0};
const p10=today.plan(10,null), cs=p10.find(s=>s.k==='cards');
ok(cs.n===25 && /25 reviews, no new words · 5 more due; 20 minutes would cover them/.test(cs.sub),'a short sitting takes reviews only and says what is left: '+cs.sub);
const ids=today.todayCards(cs.n).map(c=>c.id); ok(ids.length===25 && ids.every(id=>ST.cards[id]?.s===2),'the cards step is all due reviews');
const w=p10.find(s=>s.k==='write'); ok(w && w.n===5 && w.ids.every(id=>due.some(c=>c.id===id)),'a short typed step from words already known: '+(w&&w.sub));
evidence().cards[w.ids[0]]={write:[3,3,T,0,3,T+9*DAY,0,0]};
ok(!coach.productionWords(30).items.some(c=>c.id===w.ids[0]),'a word typed right on three days leaves the typing step');
const p20=today.plan(20,{sent:true,due:0,weak:[],quick:true,pass:{words:100,nq:4}});
const c20=p20.find(s=>s.k==='cards'), q20=today.todayCards(c20.n);
ok(c20.n===50 && q20.filter(c=>ST.cards[c.id]?.s===2).length===30 && q20.length===50,'a longer sitting covers every review and some new words: '+c20.sub);
ok(p20.some(s=>s.k==='fill') && today.planMinutes(p20)>5,'the estimate adds up the steps: '+today.planMinutes(p20));
// Exam dates roll over at local midnight, unlike the 4 am study day.
ok(dkey()==='2026-12-19' && calendarKey()==='2026-12-20','after midnight the study log still belongs to yesterday');
ok(calendarKey(T,1)==='2026-12-21','the next local calendar date is tomorrow');
setExamDate(19,calendarKey(T,1));
const pe=today.plan(20,null), ex=pe.find(s=>s.k==='exam'), te=pe.find(s=>s.k==='test');
ok(ex && ex.ids.every(id=>CARDS[id].n===19) && /the test is tomorrow/.test(ex.sub),'a test tomorrow on a lesson outside the deck brings its words in: '+(ex&&ex.sub));
ok(te && te.lesson===19,'and the timed practice test');
ok(pe.find(s=>s.k==='write')?.sub.includes('Lesson 19 test') || !pe.some(s=>s.k==='write'),'typing narrows to the test words');
META.td={d:dkey(),min:20,updated:T,steps:[te]};
setExamDate(19,calendarKey());
ok(coach.soonExam()?.days===0 && today.todayCard().includes('the test is today'),'a saved plan uses the current countdown');
setExamDate(19,'');
ok(!today.todayCard().includes('the test is tomorrow'),'clearing an exam date removes the countdown from a saved plan');

// ----- Today: the card notices work done elsewhere, and a done plan points at the second look (today#2, today#4)
META.td={d:dkey(),updated:T,min:10,steps:[{k:'cards',n:2,sub:'2 cards'},{k:'fill',n:10,sub:'10 sentences'}]};
for (const c of due) ST.cards[c.id].d=T+5*DAY; logDay().nw=S.newPerDay;      // every review and the day's new words done from the hero instead
let html=today.todayCard(); ok(META.td.steps[0].done && META.td.steps[0].res==='Caught up elsewhere' && /Go on with sentences/.test(html),'a cards step done elsewhere shows as done, and the button names the step that starts');
META.td.steps[1].done=1; META.td.steps[1].res='10 of 10 right';
ST.cards[due[0].id]={s:1,d:T-MIN,i:0,S:1,D:5,r:1,t:T-20*MIN,l:0,p:1};
html=today.todayCard(); ok(/A second look · 1 card/.test(html) && !/Done for today/.test(html),'learning cards due again: a second look, not a flat Done');
ST.cards[due[0].id].d=T+30*MIN; html=today.todayCard(); ok(/Done for today/.test(html) && /come back at/.test(html),'otherwise Done, with the time they come back');
ok(/aria-current|role="listitem"/.test(today.todayCard()),'steps are a list with their state');

// ----- quests: the Today plan is always an order, and impossible orders are not drawn (journey#4, game#2, home#8)
const seen=new Set();
for (let d=0; d<40; d++) { T+=DAY; delete META.quests[dkey()]; const q=game.todayQuests(); ok(q[0].id==='today' && q.length===3,'Today first'); q.forEach(o=>seen.add(o.id)); }
ok(!seen.has('forms') && !seen.has('mature'),'no verb forms without verb cards in the deck, no mastering without a card near the mark');
const fin=game.questEvent('today'); ok(fin.includes('Finish the Today plan'),'finishing the plan completes its order');
S.homeToday=false; delete META.quests[dkey()]; ok(!game.todayQuests().some(o=>o.id==='today'),'not when Today is off'); S.homeToday=true;
const L0=logDay(); L0.n=25; delete META.quests[dkey()]; game.todayQuests();
const qa=META.quests[dkey()]; if (qa.ids.some(i=>i[0]==='answers')) ok(qa.prog.answers===25,'answers come from the day log, so Texts answers count');

// ----- freezes and the welcome back (bh-core#5, journey#7)
META.log={}; META.freezes=0; META.frozen={}; META.lastFreezeDay=null; META.starterFreeze=0;
S.streakGoalOnly=true; S.goal=30; logDay().n=10;
ok(game.grantFreeze(7)===false,'a day that does not count yet earns no freeze');
logDay().n=30; ok(game.grantFreeze(1)===true && META.freezes===1,'the first day studied earns a starter freeze');
ok(game.grantFreeze(1)===false,'only once');
S.streakGoalOnly=false; META.log={}; for (let d=4; d<=8; d++) META.log[dkey(T-d*DAY)]={n:5,c:5,xp:0,t:60,nw:0,rv:0};
const lr=game.lastRun(); ok(lr && lr.gap===4 && lr.streak===5,'the last run before a gap: '+JSON.stringify(lr));
META.td=null; ok(/Welcome back/.test(today.todayCard()) && /5-day streak ended after 3 missed days/.test(today.todayCard()),'a welcome back after days away');

// ----- ranks (c-inline#10, game#4)
const names=game.RANKS.map(x=>x[0]);
ok(names.indexOf('ста́рший пра́порщик')===names.indexOf('пра́порщик')+1 && names.indexOf('мла́дший лейтена́нт')===names.indexOf('лейтена́нт')-1,'the full ladder');
ok(game.RANKS.every((x,i)=>!i || x[2]>game.RANKS[i-1][2]) && game.RANKS.at(-1)[2]>=400000,'thresholds climb and reach far enough for the whole course');
const stars=i=>(game.insignia(i).match(/z/g)||[]).length;
ok(stars(names.indexOf('лейтена́нт'))===2 && stars(names.indexOf('ста́рший лейтена́нт'))===3 && stars(names.indexOf('капита́н'))===4,'lieutenant two stars, senior lieutenant three, captain four');

// ----- exam prep: never-studied words are learned first, the quota grows as the day comes (examprep#4, examprep#5, examprep#6)
for (const k of Object.keys(ST.cards)) delete ST.cards[k]; fresh();
const pp=coach.prepPlan(19,2); ok(pp.fresh.length===pp.cs.length && pp.newTest.length===0 && pp.studied.length===0,'a lesson not yet studied: nothing for the graded test, all for learning');
ok(pp.quota===Math.ceil(pp.left/2) && coach.prepPlan(19,0).quota===pp.left,'a day\'s share of what is left');

// ----- weak-spot rounds start with what was missed (coach#2, coach#v1)
const sents=(await prepSentences()).filter(s=>s.n===19 && s.ru.split(/\s+/).length>=3 && s.ru.split(/\s+/).length<=9);
fresh(); S.lessons=[18];
track(null,null,false,{topic:'build',expected:sents[0].en,context:'build'});
await coach.COACH_ACT.practiceTopic({dataset:{key:'build'}});
ok(session.SES && session.SES.mode==='build' && session.SES.q[0].s===sents[0] && session.SES.q.every(c=>c.n===19),'a Word order weak spot starts with the missed sentence, in its own lesson');
session.closeSession();
console.log(`Guidance checks passed (${n}): spaced weaknesses, skills, pairs, Today's plan and card, quests, freezes, ranks, exam prep and weak-spot rounds.`);
Date.now=realNow;
