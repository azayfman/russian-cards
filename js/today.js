import { openReply } from './production.js';
// Today: one sitting that takes in what is due. Cards first, then the Russian typed from English, then sentences, then something to read or to hear, sized to the minutes you have.
import { $, esc, ic, dkey, daysTo, plural } from './util.js';
import { duePractice, targeted, productionWords, soonExam, prepPlan } from './coach.js';
import { skills } from './learning.js';
import { CARDS, lessonLabel, deckCards, REV, examCards } from './data.js';
import { beginStep, remaining, pace, timeStep } from './checkpoint.js';
import { ST, S, META, save, setS, logDay } from './store.js';
import { isDue, reviewQueue, buildReview, lessonQueue } from './srs.js';
import { SES, startSession, updHead } from './session.js';
import { celebQ, lastRun, questEvent } from './game.js';
import { labToday, labStart, labBusy } from './lab.js';
import { trBusy, translateToday } from './translate.js';
import { guideBusy } from './guide.js';
import { modal, closeModal, toast, sheet, sheetUpdate, closeSheet, closeSheets, sheetHead, currentAction, whileLoading } from './ui.js';
import { sfx, hap } from './audio.js';

export const todayHooks = { refresh() { } };
const MINS = [10, 20, 30, 45];
const NAME = { translate:'Translate into Russian', reply:'Try in Russian', skill: 'Weak words', cards: 'Cards', exam: 'Test words', write: 'Type the Russian', test: 'Class test', fill: 'Sentences', quick: 'Quick reads', deep: 'A passage to read', hearq: 'Quick listens', hear: 'A passage by ear' };
const DONE = { translate:'Translation done', reply:'Reply practiced', skill: 'Weak words practiced', cards: 'Cards done', exam: 'Test words done', write: 'Typing done', test: 'Class test done', fill: 'Sentences done', quick: 'Quick reads done', deep: 'Passage read', hearq: 'Quick listens done', hear: 'Passage heard' };
const KIND = { translate:'translate', reply:'reply', skill: 'cards', cards: 'cards', exam: 'cards', write: 'cards', test: 'cards', fill: 'fill', quick: 'quick', hearq: 'quick', deep: 'deep', hear: 'deep' };      // what the session reports when it closes
let preview=null, probeId=0, probeKey='';
function focusOf() {
  const mode = S.todayScope;
  const n=mode==='exam' ? (soonExam(Infinity)?.n || S.cur) : S.cur;
  const label=mode==='mixed' ? 'Mixed practice' : (mode==='exam'?'Test prep · ':'')+(REV(n)?'Review ':'Lesson ')+lessonLabel(n);
  return { mode, n, label, lessons:mode==='mixed'?null:[...(REV(n)||[n])] };
}
const selection = f => f.mode==='exam' ? examCards(f.n) : f.lessons
  ? deckCards({ lessons:f.lessons, types:S.types, extras:S.extras }).filter(c=>!ST.cards[c.id]?.su) : null;
const testWhen = d => d < 0 ? 'the test date has passed' : d === 0 ? 'the test is today' : d === 1 ? 'the test is tomorrow' : `the test is in ${d} days`;
let INFO = null, INFOK = '', LIVE = null;
const mins = () => MINS.includes(S.todayMin) ? S.todayMin : 20;
const low = s => s[0].toLowerCase() + s.slice(1);      // “Go on with type the Russian”, keeping the capital of Russian
// A saved plan can cross midnight or outlive a change to the test date.
function stepLabel(s) {
  if (!['exam','test'].includes(s.k) || !s.lesson) return s.sub;
  const base = s.sub.split(' · the test is ')[0];
  const days = daysTo(S.exams?.[s.lesson]);
  return Number.isFinite(days) && !base.startsWith('Practice ·') ? base+' · '+testWhen(days) : base;
}
// Today's plan, once it has been started. Kept with the rest of the progress, so it survives closing the app.
function saved() {
  const t = META.td; if (!t || typeof t !== 'object' || t.d !== dkey() || !Array.isArray(t.steps) || !t.steps.length) return null;
  return t.steps.every(s => s && typeof s === 'object' && typeof s.k === 'string' && Object.prototype.hasOwnProperty.call(NAME, s.k) && typeof s.sub === 'string' && (s.n == null || (Number.isInteger(s.n) && s.n > 0 && s.n <= 500)) && (s.res == null || typeof s.res === 'string')) ? t : null;
}
const queue = (scope=selection(saved()?.focus || focusOf())) => scope || S.lessons.length ? reviewQueue(scope) : { learn: [], rev: [], nw: [], nextDue: Infinity };
function cardsDue() { const q = queue(); return q.learn.length + q.rev.length + q.nw.length; }
const cardBudget = min => Math.max(5, Math.round(min * 60 * .4 / pace("cards") / 5) * 5);
// The cards step: every due review before any new word, so a short sitting never takes on new words while reviews wait. Kept in the order the settings give.
export function todayCards(n, q = queue()) {
  // Select once, then mix only the selected rows. Drawing a second capped
  // queue silently lost cards with tied dates or random new order.
  const learn=q.learn.slice(0,n);
  const rev=q.rev.slice(0,n-learn.length);
  const nw=q.nw.slice(0,n-learn.length-rev.length);
  return buildReview(n,{learn,rev,nw});
}
// A test within a week: the words of its lesson that the deck leaves out. Its new words come first in the day's new-word allowance.
function testWords(ex, min) {
  const deck = new Set(deckCards({ lessons: S.lessons, types: S.types, extras: S.extras }).map(c => c.id)), out = examCards(ex.n).filter(c => !deck.has(c.id) && (!ST.cards[c.id]?.s || isDue(ST.cards[c.id])));
  return [...out.filter(c => ST.cards[c.id]?.s), ...out.filter(c => !ST.cards[c.id]?.s).slice(0, newCap())].slice(0, min <= 10 ? 10 : 20);
}
const newCap = () => { const L = logDay(); return S.srs ? Math.max(0, S.newPerDay + (L.xn || 0) - Math.max(0, L.nw - (+L.onw || 0))) : 1e9; };      // Dictionary words (L.onw) have their own allowance
// What the minutes buy: about two fifths on cards, a few words typed from English, a third on sentences, the rest on a text. Card time a light day leaves unused goes to sentences.
export function plan(min, lab, f=focusOf()) {
  const scope=selection(f), vocab=scope?.filter(c=>c.t==='v'), q=queue(scope);
  const ex=soonExam(7, f.mode==='mixed'?null:f.n), pick=ex && !scope ? testWords(ex,min) : [];
  const fresh=pick.filter(c=>!ST.cards[c.id]?.s).length, due=q.learn.length+q.rev.length;
  const steps=[];
  let room=min*60;
  function add(k,n,sub,extra={}) {
    if (n<=0) return;
    steps.push({k,n,sub,...extra}); room-=n*pace(k);
  }
  const timed=(ex && ex.days<=1 || f.mode==='exam') && min>=20;
  const target=ex?.n||f.n, size=timed?prepPlan(target).size:0;
  const testN=Math.min(size,Math.floor(min*60*.5/pace('test')));
  const budget=Math.min(cardBudget(min),Math.floor((room-testN*pace('test'))/pace('cards')));
  // Reviews in the selected pool come before any new course words.
  const cards=due+Math.min(q.nw.length,Math.max(0,newCap()-fresh));
  if (cards && budget) {
    const n=Math.min(cards,budget), over=due-n, more=MINS.find(m=>m>min && cardBudget(m)>=due);
    add('cards',n,over>0?`${plural(n,'review')}, no new words · ${over} more due${more?`; ${more} minutes would cover them`:''}`:`${plural(n,'card')}, the ones due first`,{ids:todayCards(n,q).map(c=>c.id)});
  }
  room-=testN*pace('test');
  const fit=(k,n)=>Math.max(0,Math.min(n,Math.floor(room/pace(k))));
  const extra=pick.filter(c=>due<=budget || ST.cards[c.id]?.s).slice(0,fit('exam',pick.length));
  if (extra.length) add('exam',extra.length,`${plural(extra.length,'card')} from Lesson ${lessonLabel(ex.n)} · ${testWhen(ex.days)}`,{lesson:ex.n,ids:extra.map(c=>c.id)});
  const focus=duePractice(fit('skill',min<=10?3:6),vocab);
  if (focus?.items.length) add('skill',focus.items.length,skills[focus.skill]+' · '+focus.items.length+' to revisit',{skill:focus.skill,ids:focus.items.map(c=>c.id)});
  const pw=productionWords(fit('write',min<=10?5:min<=20?8:min<=30?10:12),new Set(focus?.items.map(c=>c.id)),vocab,ex);
  if (pw.items.length>=3) add('write',pw.items.length,`${pw.items.length} ${pw.exam?`words for the Lesson ${lessonLabel(pw.exam.n)} test`:'words you recognize'}, typed from English`,{ids:pw.items.map(c=>c.id)});
  if (testN) {
    room+=testN*pace('test');
    add('test',testN,`Lesson ${lessonLabel(target)} · ${plural(testN,'question')} in ${plural(Math.max(1,Math.ceil(testN*.5)),'minute')}${ex?' · '+testWhen(ex.days):''}`,{lesson:target});
  }
  if (!lab) return steps;
  // Reserve production and reading time before spending spare minutes on fills.
  const goal=steps.length;
  const spoken=min>=20 && room>=pace('reply')+pace('translate')+2*pace('fill');
  if (spoken) room-=pace('reply');
  const trN=fit('translate',min>=30?3:min>=20?2:1);
  if (trN) add('translate',trN,plural(trN,'whole sentence')+' from English');
  if (min>=20 && lab.pass && fit('deep',1)) add('deep',1,`About ${lab.pass.words} words and ${plural(lab.pass.nq,'question')}`,{passage:lab.pass});
  else if (lab.quick) {
    const n=fit('quick',Math.min(lab.quick===true?5:lab.quick,min<=10?3:5));
    add('quick',n,plural(n,'short text')+', one question each');
  }
  if (min>=45 && lab.hear && fit('hear',1)) add('hear',1,plural(lab.hear.nq,'question')+', text hidden until you answer',{passage:lab.hear});
  if (min>=30 && lab.quick && lab.canHear!==false) {
    const available=(lab.quick===true?5:lab.quick)-(steps.find(s=>s.k==='quick')?.n||0);
    const n=fit('hearq',Math.min(available,min>=45?5:4));
    add('hearq',n,plural(n,'short text')+' by ear');
  }
  if (lab.sent) {
    const n=fit('fill',Math.min(min<=10?8:min<=20?16:min<=30?24:32,lab.sent===true?32:lab.sent)), back=Math.min(lab.due,Math.ceil(n/2));
    if (n) {
      add('fill',n,`${plural(n,'sentence')}${back?`, ${back} back from earlier`:''}${lab.weak?.length?', your weakest points first':''}`);
      steps.splice(goal,0,steps.pop());
    }
  }
  if (spoken) {
    room+=pace('reply');
    add('reply',1,'One unscripted response and a follow-up',{lesson:f.n});
  }
  // Light review days leave time for transfer work. Respect the course
  // and daily new-card cap. Never add more readings than the pool holds.
  if (min>=30 && steps.some(s=>s.k==='deep') && lab.quick) {
    const listened=steps.find(s=>s.k==='hearq')?.n || 0;
    const available=Math.max(0,(lab.quick===true?5:lab.quick)-listened);
    const n=fit('quick',Math.min(min>=45?6:3,available));
    if (n) add('quick',n,plural(n,'short text')+', one question each');
  }
  const translations=steps.find(s=>s.k==='translate');
  if (translations) {
    // Even the shortest course list contains 34 English-to-Russian tasks.
    const cap=min>=45?15:min>=30?10:min>=20?6:3;
    const more=fit('translate',cap-translations.n);
    translations.n+=more;
    translations.sub=plural(translations.n,'whole sentence')+' from English';
  }
  // Finish by producing a sentence without the card in sight.
  const tr=steps.findIndex(s=>s.k==='translate');
  if (tr>=0) steps.push(...steps.splice(tr,1));
  return steps;
}
const stepSeconds = s => s.done ? 0 : Math.max(0,(s.total||s.n||1)-(s.count||0))*pace(s.k);
export const planMinutes = steps => Math.ceil(steps.reduce((a,s)=>a+stepSeconds(s),0)/60);
function stepTime(s) {
  const seconds=s.done ? s.elapsed : stepSeconds(s);
  if (!seconds) return '';
  return ' · '+(seconds<60?'under 1':(s.done?'':'~')+Math.round(seconds/60))+' min';
}
function probe(f) {
  const key=JSON.stringify([f,S.labScope,S.labCur,S.labL,S.labLLevel]);
  if (key!==probeKey) { INFO=null; INFOK=''; probeKey=key; }
  const id=++probeId;
  labToday(f.lessons).catch(()=>null).then(i=>{
    if (id!==probeId) return;
    const k=JSON.stringify(i);
    if (k!==INFOK) { INFOK=k; INFO=i || {none:true}; todayHooks.refresh(); }
  });
}
function beginPlan() {
  const t=saved();
  if (t) return t;
  if (!preview?.steps.length || preview.d!==dkey()) { todayHooks.refresh(); return null; }
  META.td={...preview,estimate:planMinutes(preview.steps),updated:Date.now()}; preview=null; save();
  return META.td;
}
// A cards step whose cards were all done elsewhere is done: the card says so, and the button names the step that will really start.
function recheck(t) {
  const s = t && t.steps.find(x => !x.done); if (!s || (s.k !== 'cards' && s.k !== 'exam') || SES) return;
  const left = remaining(s), open = left ? left.filter(id => CARDS[id] && !ST.cards[id]?.su && (!ST.cards[id]?.s || isDue(ST.cards[id]))).length : cardsDue();
  if (open) return;
  t.updated = Date.now(); s.done = 1; s.res = s.count ? `${s.correct} of ${s.count} right` : 'Caught up elsewhere'; save(); recheck(t);
}
// After three days or more away: a short welcome, the backlog, a broken streak and any test date that went by.
function awayNote(t) {
  if (t || logDay().n) return '';
  const r = lastRun(); if (!r || r.gap < 3) return '';
  const q = queue(), due = q.learn.length + q.rev.length, past = Object.keys(S.exams || {}).filter(n => S.exams[n] >= r.day && daysTo(S.exams[n]) < 0);
  return `<p class="note">Welcome back. ${r.streak >= 3 ? `Your ${r.streak}-day streak ended after ${plural(r.gap - 1, 'missed day')}. ` : ''}${due ? `${due} card${due > 1 ? 's are' : ' is'} waiting; a 10-minute plan is a good start.` : 'A 10-minute plan is a good start.'}${past.length ? ` The Lesson ${past.map(n => esc(lessonLabel(+n))).join(', ')} test date has passed: set the next one in Exam prep.` : ''}</p>`;
}
// A skipped step closes the sitting but can still be resumed today. Older
// backups used only the result text to distinguish this from completion.
const skipped = s => s.done && (s.skipped || /^Skipped\b/.test(s.res));
function reopen(t) {
  for (const s of t.steps) {
    if (!skipped(s)) continue;
    delete s.skipped; delete s.done; delete s.res;
  }
  delete t.fin;
  t.updated=Date.now(); save();
}
// The Study screen's one card: `head` (what is ready, the day's ring) above the plan, and one button to start it.
export function todayCard(head = '') {
  if (S.homeToday === false) return ''; const f=focusOf(); probe(f);
  let t = saved(); recheck(t); t = saved();
  const min = t?.min || mins(), steps = t ? t.steps : INFO ? plan(min, INFO.none ? null : INFO,f) : null, next = t && t.steps.find(s => !s.done), all = !!t && !next, L = logDay();
  preview = !t && steps ? {d:dkey(),min,steps,focus:f} : null;
  const paused=all && steps.some(skipped);
  if (all && !paused && questEvent('today').length) toast('Quest complete', 'Finish the Today plan', 'target');
  // Done with the plan, but the words it introduced are due again for their learning step: offer that second look instead of a flat “Done”.
  const q = all ? queue() : null, again = q ? q.learn.length : 0, more = q ? q.rev.length : 0, pl = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
  const soon = q && Number.isFinite(q.nextDue) && dkey(q.nextDue) === dkey() ? new Date(q.nextDue).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  const tail = paused ? `<p class="note">Plan paused · ${steps.filter(skipped).length} of ${steps.length} steps skipped</p><button class="btn p full" data-act="todayGo">${ic('play','fill')}Return to skipped steps</button>`
      + (again+more ? `<button class="btn s full" data-act="todayAgain">${pl(again+more,'review')} due</button>` : '')
    : all ? (again + more ? `<div class="tdone">${ic('check')}Plan done</div><button class="btn p full" data-act="todayAgain">${ic('play', 'fill')}${again ? `A second look · ${pl(again, 'card')}${more ? ` and ${pl(more, 'review')}` : ''}` : `${pl(more, 'more review')} due`}</button>`
    : `<div class="tdone">${ic('check')}Done for today</div>${soon ? `<p class="note" style="text-align:center">The words you just learned come back at ${soon} for a second look.</p>` : ''}`)
    : steps && steps.length ? `<div class="frow"><button class="btn p" data-act="todayGo">${ic('play', 'fill')}${t ? (sResume(next) ? 'Resume ' : t.steps.some(s => s.done) ? 'Go on with ' : 'Start ') + low(NAME[next.k]) : 'Start · about ' + planMinutes(steps) + ' minutes'}</button>${t ? `<button class="btn s sm" data-act="todaySkip" aria-label="Skip ${esc(low(NAME[next.k]))} today">Skip</button>` : ''}</div>` : '';
  const state = s => skipped(s) ? 'skipped' : s.done ? 'done' : s === next ? 'next' : 'to do';
  return `<section class="hero tday">${head}<div class="tph"><span>Today’s plan</span>${t ? `<button class="lnk" data-act="todayNew">${all ? 'Plan another' : 'Start over'}</button>` : `<button class="chip sm" data-act="todayLen" aria-label="${min} min · Change study plan">${ic('clock')}${min} min</button>`}</div>${awayNote(t)}
  <p class="plan-focus">${esc(t?.focus?.label || f.label)}${S.exams?.[t?.focus?.n || f.n] ? ' · Test '+esc(S.exams[t?.focus?.n || f.n]) : ''}${t?' · '+Math.round((+t.elapsed||0)/60)+' min active'+(all?'':' · about '+planMinutes(steps)+' min left'):''}</p>
  ${!t && L.n && L.n >= S.goal ? `<p class="note">${L.n} answers today, past your goal. This plan is extra.</p>` : ''}
  ${!all?tail:''}
  ${!steps ? '<p class="note">Putting today together…</p>' : !steps.length ? '<p class="note">Nothing is waiting today. Choose lessons for your deck, or open Texts.</p>' : `<div class="tsteps" role="list">${steps.map((s, i) => { const txt = (s.done && s.res ? s.res : s.count ? `${s.count} of ${s.total} answered` : stepLabel(s))+stepTime(s), pick = !s.done && s !== (next || steps[0]) && !all; return `<div class="tstep${skipped(s) ? ' skipped' : s.done ? ' done' : s === next ? ' now' : ''}${pick ? ' pick' : ''}" role="listitem"${s === next ? ' aria-current="step"' : ''} aria-label="Step ${i + 1}, ${NAME[s.k]}, ${state(s)}: ${esc(txt)}"><i>${skipped(s) ? ic('minus') : s.done ? ic('check') : i + 1}</i><div><b>${NAME[s.k]}</b><small>${esc(txt)}</small></div>${pick ? `<button class="tsgo" data-act="todayPick" data-i="${i}" aria-label="Move ${esc(low(NAME[s.k]))} to the next step" title="Move up to do next">${ic('next')}</button>` : ''}</div>`; }).join('')}</div>`}
  ${all?tail:''}</section>`;
}
// The plan's length, from a short list (a chip on the card, not four buttons on the screen).
function lenSheet(upd=false) {
  const m=mins(), n=soonExam(Infinity)?.n||S.cur;
  const choices=[
    ['lesson','Current lesson · '+lessonLabel(S.cur),'Cards and texts from this lesson or review group.'],
    ['exam','Test prep · '+lessonLabel(n),'The next scheduled test, or your current lesson. Includes a class test from 20 minutes.'],
    ['mixed','Mixed practice','Your deck, earlier reviews, upcoming tests and your Texts selection. Longer plans can include proficiency listening.']
  ];
  const html=`${sheetHead('Today’s plan','Done')}<div class="mod">Focus</div><div class="grp">${choices.map(([k,title,detail])=>`<button class="row" data-act="todayScope" data-k="${k}" aria-pressed="${k===S.todayScope}"><span>${esc(title)}<small>${detail}</small></span>${k===S.todayScope?ic('check'):''}</button>`).join('')}</div>
    <div class="mod">Study time</div><div class="grp">${MINS.map(v=>`<button class="row" data-act="todayMin" data-v="${v}" aria-pressed="${v===m}"><span>About ${v} minutes</span>${v===m?ic('check'):''}</button>`).join('')}</div>
    <p class="note">Estimates adapt to your recent pace. Close a step to pause and resume today. A timed class test must be restarted if you leave early.</p>`;
  if (upd) sheetUpdate(html); else sheet(html,()=>todayHooks.refresh());
}
const sResume = s => s.count || s.picks;
// A resumed step's header counts from what the step already holds: 6/20, not 0/14.
function resumeHead(s) { if (!SES || !s.count) return; SES.total += s.count; SES.cleared += s.count; updHead(); }
function run() {
  const t = saved(); if (!t) return;
  const s = t.steps.find(x => !x.done);
  if (!s) { if (!t.fin) { t.fin = 1; save(); done(t); } return; }      // the last step was skipped: still close the day with its summary
  if (SES || labBusy()) return;
  if (trBusy() || guideBusy()) return;      // a translation round is on screen
  const skip = why => { t.updated = Date.now(); s.done = 1; s.res = why; save(); todayHooks.refresh(); run(); };
  const left = remaining(s);
  if (left && !left.length) return skip(`${s.correct} of ${s.count} right`);
  if (s.k === 'skill' || s.k === 'write') {
    const sk = s.k === 'write' ? 'write' : s.skill, q = (left || []).map(id => CARDS[id]).filter(c => c && !ST.cards[c.id]?.su);
    if (!q.length || !Object.hasOwn(skills, sk)) return skip(s.count ? `${s.correct} of ${s.count} right` : 'No cards remaining');
    beginStep(s, q.map(c => c.id)); LIVE = s; targeted(sk, q, { today: s }); resumeHead(s); return;
  }
  if (s.k === 'cards' || s.k === 'exam') {
    const q = left ? left.map(id => CARDS[id]).filter(c => c && !ST.cards[c.id]?.su && (!ST.cards[c.id]?.s || isDue(ST.cards[c.id]))) : todayCards(s.n);
    if (!q.length) return skip(s.count ? `${s.correct} of ${s.count} right` : 'Caught up elsewhere');
    beginStep(s, q.map(c => c.id)); LIVE = s;
    startSession('review', q, s.k === 'cards' ? { today: s, src: () => buildReview() } : { today: s }); resumeHead(s); return;
  }
  if (s.k === 'test') {
    const p = prepPlan(s.lesson); if (!p.size) return skip('No words to test');
    const n=Math.min(s.n||p.size,p.size);
    LIVE = s; timeStep(s); startSession('test', p.cs, { lesson: s.lesson, exam: true, n, minutes: Math.max(1, Math.ceil(n * .5)), today: s }); return;
  }
  const f=t.focus||focusOf();
  if (s.k==='reply') { LIVE=s; return openReply(s.lesson,s); }
  if (s.k==='translate') { LIVE=s; return translateToday(s,f.lessons || REV(f.n) || [f.n]); }
  const current=currentAction();
  whileLoading(labToday(f.lessons),'Loading the next step…').then(i => {
    if (!current() || saved()!==t || SES || labBusy() || trBusy() || guideBusy()) return;
    if (!i) { toast('Couldn’t load the texts', 'Check the connection and try again', 'info'); sfx('err'); return; }
    LIVE = s;
    if (s.k === 'deep' || s.k === 'hear') { const p = s.passage || (s.k === 'deep' ? i.pass : i.hear); if (!p) return skip('Nothing unread was left'); s.passage = p; timeStep(s); save(); labStart(s.k, { ...p, step: s }); }
    else if (s.k === 'fill' ? !i.sent : !i.quick) skip('Nothing was left here'); else labStart(s.k, { n: s.n, step: s, lessons:f.lessons });
  });
}
function done(t) {
  const paused=t.steps.some(skipped), fin=paused ? [] : questEvent('today');
  modal(`<div class="insig">${ic(paused?'clock':'check')}</div><h2>${paused?'Plan paused':'Today is done'}</h2>${paused?'<p>Return to the skipped steps today to finish the plan. Your answers are saved.</p>':''}<p>${Math.round((+t.elapsed||0)/60)} min active · ${+t.estimate||+t.min||20} min estimated</p><p>${t.steps.map(s => `${NAME[s.k]}: ${esc(s.res || 'done')}`).join('<br>')}</p>${fin.length ? `<p class="note" style="margin-top:10px">Order complete: ${esc(fin.join(' · '))}</p>` : ''}<button class="btn p full" data-act="closeModal">${paused?'Close':'Good'}</button>`); sfx(paused?'tap':'done'); hap(paused?'tap':'ok');
}
// Closing partway keeps the same step and the same unanswered items. The step is the one Today opened, so a step the Texts side already marked done at Submit is not counted twice.
window.addEventListener('rc-closed', e => {
  const d = e.detail || {}, t = saved(); if (!d.today || !t) return;
  // Without the step Today opened (it is set whenever Today starts one), only a card session falls back to the current step: a passage marked done at Submit
  // must not be counted again as the passage by ear that follows it.
  const s = LIVE && t.steps.includes(LIVE) ? LIVE : d.kind === 'cards' ? t.steps.find(x => !x.done) : null; LIVE = null; if (!s || d.kind !== KIND[s.k]) return;
  if (s.k==='test' && d.assessment && !d.assessment.scored) {
    s.sub=`Practice · ${d.n} of ${d.assessment.total} answered. Restart for a new score.`;
    t.updated=Date.now(); save(); todayHooks.refresh(); return;
  }
  if (!s.done) {
    if (remaining(s)?.length || (!s.count && !d.n)) { todayHooks.refresh(); return; }
    t.updated = Date.now(); s.done = 1; s.res = `${s.count ? s.correct : d.right} of ${d.assessment?.total || s.count || d.n} right` + (d.assessment?.status==='expired'?' · time expired':'') + (d.assessment && !d.assessment.listening?' · listening unassessed':''); save();
  }
  const nx = t.steps.find(x => !x.done), current = currentAction();
  const tick = () => {
    if (!current() || saved() !== t || t.steps.find(x => !x.done) !== nx) return;
    if (SES || labBusy()) return;      // “More” was tapped: carry on from the Study screen later
    if (trBusy() || guideBusy()) return;
    if (!$('#modal').hidden || celebQ.length) return setTimeout(tick, 400);      // a promotion or a streak comes first
    todayHooks.refresh(); if (!nx) { if (!t.fin) { t.fin = 1; save(); done(t); } return; }
    if (d.next && !t.notified) return run();      // 'Next step' on the summary already said where it goes: no second screen in between
    const what = nx.k === 'deep' || nx.k === 'hear' ? low(NAME[nx.k]) + '. ' + nx.sub : stepLabel(nx);
    modal(`<div class="insig">${ic('check')}</div><h2>${DONE[s.k]}</h2><p>${esc(s.res)}.</p><p>${Math.round((+t.elapsed||0)/60)} min active · about ${planMinutes(t.steps)} min left</p><p style="margin-top:10px"><b>Next:</b> ${esc(what)}.</p><button class="btn p full" data-act="todayGo">${ic('play', 'fill')}Go on</button><button class="btn s full" style="margin-top:10px" data-act="todayStop">Stop here for now</button>`);
  };
  setTimeout(tick, 420);
});
export const TODAY_ACT = {
  todayLen() { lenSheet(); },
  todayScope(el) {
    if (!['lesson','mixed','exam'].includes(el.dataset.k)) return;
    setS('todayScope',el.dataset.k); sfx('seg'); hap(); lenSheet(true);
    $('#spc [data-act=todayScope][aria-pressed=true]')?.focus({preventScroll:true});
  },
  todayMin(el) { const v = +el.dataset.v; if (!MINS.includes(v)) return; setS('todayMin', v); sfx('seg'); hap(); if (el.closest('#sheet')) closeSheet(true); todayHooks.refresh(); },
  todayGo(el) {
    if (el?.closest?.('#sheet')) closeSheets();
    closeModal();
    const t=beginPlan(); if (!t) return;
    if (t.steps.every(s=>s.done) && t.steps.some(skipped)) reopen(t);
    hap(); run();
  },
  todayStop() { closeModal(); sfx('tap'); todayHooks.refresh(); },
  // Do a later step now: it moves up to be the next one (no headphones on the bus, reading first). The plan is kept from then on.
  todayPick(el) {
    if (SES || labBusy() || trBusy() || guideBusy()) return;
    const t=beginPlan(); if (!t) return;
    const i = +el.dataset.i, s = t.steps[i], at = t.steps.findIndex(x => !x.done); if (!s || s.done || at < 0 || i <= at) return;
    t.steps.splice(i, 1); t.steps.splice(at, 0, s); t.updated = Date.now(); save(); sfx('tap'); hap(); todayHooks.refresh();
    const start=$('[data-act="todayGo"]');
    start?.focus?.();
    start?.scrollIntoView?.({block:'nearest'});
    toast(NAME[s.k]+' is next','Start whenever you’re ready.','check');
  },
  // Skip the current step for today; the rest of the plan goes on.
  todaySkip() { const t = saved(), s = t && t.steps.find(x => !x.done); if (!s || SES || labBusy()) return; t.updated = Date.now(); s.done = 1; s.skipped = 1; s.res = s.count ? `Skipped after ${s.count} of ${s.total}` : 'Skipped'; save(); sfx('tap'); hap(); todayHooks.refresh(); if (!t.steps.some(x => !x.done) && !t.fin) { t.fin = 1; save(); done(t); } },
  // The second look at words whose learning step has come round.
  todayAgain() { const q = queue(), due = [...q.learn, ...q.rev]; if (!due.length) return todayHooks.refresh(); hap(); startSession('review', due); },
  // A plan in progress asks for a second tap: one stray tap must not wipe the sitting's record.
  todayNew(el) {
    const t = saved();
    if (t && t.steps.some(s => !s.done) && t.steps.some(s => s.done || s.count)) {
      const elapsed=Date.now()-(+el.dataset.confirmedAt || 0);
      if (elapsed>=3000) {
        el.dataset.confirmedAt=Date.now();
        toast('Tap again to start over', 'Answers already given stay in your progress', 'info');
        sfx('tap'); return;
      }
      if (elapsed<600) return;
    }
    delete META.td; save(); sfx('tap'); hap(); todayHooks.refresh();
  },
};

window.addEventListener('rc-time',()=>toast('Study time reached','Finish this step or pause and return today.', 'clock'));
