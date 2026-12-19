// Today: one sitting that takes in what is due. Cards first, then the Russian typed from English, then sentences, then something to read or to hear, sized to the minutes you have.
import { $, esc, ic, dkey, plural } from './util.js';
import { duePractice, targeted, productionWords, soonExam, prepPlan } from './coach.js';
import { skills } from './learning.js';
import { CARDS, lessonLabel, deckCards, REV, examCards } from './data.js';
import { beginStep, remaining } from './checkpoint.js';
import { ST, S, META, save, setS, logDay } from './store.js';
import { isDue, reviewQueue, buildReview, lessonQueue } from './srs.js';
import { SES, startSession, updHead } from './session.js';
import { celebQ, lastRun, questEvent } from './game.js';
import { labToday, labStart, labBusy } from './lab.js';
import { trBusy } from './translate.js';
import { modal, closeModal, toast, sheet, closeSheet, sheetHead } from './ui.js';
import { sfx, hap } from './audio.js';

export const todayHooks = { refresh() { } };
const MINS = [10, 20, 30, 45];
const NAME = { skill: 'Weak words', cards: 'Cards', exam: 'Test words', write: 'Type the Russian', test: 'Class test', fill: 'Sentences', quick: 'Quick reads', deep: 'A passage to read', hearq: 'Quick listens', hear: 'A passage by ear' };
const DONE = { skill: 'Weak words practiced', cards: 'Cards done', exam: 'Test words done', write: 'Typing done', test: 'Class test done', fill: 'Sentences done', quick: 'Quick reads done', deep: 'Passage read', hearq: 'Quick listens done', hear: 'Passage heard' };
const KIND = { skill: 'cards', cards: 'cards', exam: 'cards', write: 'cards', test: 'cards', fill: 'fill', quick: 'quick', hearq: 'quick', deep: 'deep', hear: 'deep' };      // what the session reports when it closes
// Rough seconds per item, for the time the plan will really take.
const SECS = { cards: 9, exam: 9, skill: 12, write: 20, test: 30, fill: 15, quick: 45, hearq: 60, deep: 300, hear: 180 };
const testWhen = d => d === 0 ? 'the test is today' : d === 1 ? 'the test is tomorrow' : `the test is in ${d} days`;
let INFO = null, INFOK = '', LIVE = null, ARMED = 0;
const mins = () => MINS.includes(S.todayMin) ? S.todayMin : 20;
const low = s => s[0].toLowerCase() + s.slice(1);      // “Go on with type the Russian”, keeping the capital of Russian
// Today's plan, once it has been started. Kept with the rest of the progress, so it survives closing the app.
function saved() {
  const t = META.td; if (!t || typeof t !== 'object' || t.d !== dkey() || !Array.isArray(t.steps) || !t.steps.length) return null;
  return t.steps.every(s => s && typeof s === 'object' && typeof s.k === 'string' && Object.prototype.hasOwnProperty.call(NAME, s.k) && typeof s.sub === 'string' && (s.n == null || (Number.isInteger(s.n) && s.n > 0 && s.n <= 500)) && (s.res == null || typeof s.res === 'string')) ? t : null;
}
const queue = () => S.lessons.length ? reviewQueue() : { learn: [], rev: [], nw: [], nextDue: Infinity };
function cardsDue() { const q = queue(); return q.learn.length + q.rev.length + q.nw.length; }
const cardBudget = min => Math.max(10, Math.round(min * 60 * .4 / 9 / 5) * 5);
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
export function plan(min, lab) {
  const ex = soonExam(7), pick = ex ? testWords(ex, min) : [], fresh = pick.filter(c => !ST.cards[c.id]?.s).length;
  const steps = [], q = queue(), due = q.learn.length + q.rev.length, cards = due + Math.min(q.nw.length, Math.max(0, newCap() - fresh)), budget = cardBudget(min);
  let spare = 0;
  if (cards) {
    const n = Math.min(cards, budget), over = due - n, more = MINS.find(m => m > min && cardBudget(m) >= due);
    steps.push({ k: 'cards', n, ids:todayCards(n,q).map(c=>c.id), sub: over > 0 ? `${plural(n, 'review')}, no new words · ${over} more due${more ? `; ${more} minutes would cover them` : ''}` : `${n} card${n > 1 ? 's' : ''}, the ones due first` });
    spare = (budget - n) * SECS.cards;
  }
  const focus = duePractice(min <= 10 ? 3 : 6);
  if (focus) steps.push({ k: 'skill', skill: focus.skill, ids: focus.items.map(c => c.id), n: focus.items.length, sub: skills[focus.skill] + ' · ' + focus.items.length + ' to revisit' });
  if (pick.length) steps.push({ k: 'exam', ids: pick.map(c => c.id), n: pick.length, sub: `${pick.length} card${pick.length > 1 ? 's' : ''} from Lesson ${lessonLabel(ex.n)} · ${testWhen(ex.days)}` });
  // A short production step: words already recognized, typed from English and checked. A test within a week narrows it to that test's words.
  const pw = productionWords(min <= 10 ? 5 : min <= 20 ? 8 : min <= 30 ? 10 : 12, new Set(focus ? focus.items.map(c => c.id) : []));
  if (pw.items.length >= 3) { const k = pw.items.length; steps.push({ k: 'write', ids: pw.items.map(c => c.id), n: k, sub: `${k} ${pw.exam ? `words for the Lesson ${lessonLabel(pw.exam.n)} test` : 'words you recognize'}, typed from English` }); }
  // The day before the test, and on the day: the timed class test, as in Exam prep.
  if (ex && ex.days <= 1 && min >= 20) { const p = prepPlan(ex.n); if (p.size) steps.push({ k: 'test', lesson: ex.n, n: p.size, sub: `Lesson ${lessonLabel(ex.n)} · ${plural(p.size, 'question')} in ${plural(Math.max(1, Math.ceil(p.size * .5)), 'minute')} · ${testWhen(ex.days)}` }); }
  if (!lab) return steps;
  const typing = steps.filter(s => s.k === 'write' || s.k === 'exam' || s.k === 'test').reduce((a, s) => a + s.n * SECS[s.k], 0);
  if (lab.sent) { const n = Math.min(50, Math.max(10, Math.round(Math.max(0, min * 60 * (cards ? .35 : .6) + spare - typing) / SECS.fill / 2) * 2)), back = Math.min(lab.due, Math.ceil(n / 2)); steps.push({ k: 'fill', n, sub: `${n} sentences${back ? `, ${back} back from earlier` : ''}${lab.weak.length ? ', your weakest points first' : ''}` }); }
  if (min <= 10) { if (lab.quick) steps.push({ k: 'quick', n: 3, sub: '3 short texts, one question each' }); return steps; }
  if (lab.pass) steps.push({ k: 'deep', sub: `About ${lab.pass.words} words and ${plural(lab.pass.nq, 'question')}` }); else if (lab.quick) steps.push({ k: 'quick', n: 5, sub: '5 short texts, one question each' });
  if (min >= 30 && lab.quick) { const n = min >= 45 ? 5 : 4; steps.push({ k: 'hearq', n, sub: `${n} short texts by ear` }); }
  if (min >= 45 && lab.hear) steps.push({ k: 'hear', sub: `${plural(lab.hear.nq, 'question')}, the text hidden until you answer` });
  return steps;
}
// Minutes the steps not yet done will take.
export const planMinutes = steps => Math.max(1, Math.round(steps.filter(s => !s.done).reduce((a, s) => a + (s.k === 'deep' || s.k === 'hear' ? SECS[s.k] : (s.n || 0) * SECS[s.k]), 0) / 60));
// The Texts side is read from its index, which may not be loaded yet: the card is drawn again when it arrives or changes.
function probe() { labToday().then(i => { const k = JSON.stringify(i); if (k !== INFOK) { INFOK = k; INFO = i || { none: true }; todayHooks.refresh(); } }).catch(() => { if (!INFO) { INFO = { none: true }; todayHooks.refresh(); } }); }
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
  const q = queue(), due = q.learn.length + q.rev.length, past = Object.keys(S.exams || {}).filter(n => S.exams[n] >= r.day && new Date(S.exams[n] + 'T23:59:59') < new Date());
  return `<p class="note">Welcome back. ${r.streak >= 3 ? `Your ${r.streak}-day streak ended after ${plural(r.gap - 1, 'missed day')}. ` : ''}${due ? `${due} card${due > 1 ? 's are' : ' is'} waiting; a 10-minute plan is a good start.` : 'A 10-minute plan is a good start.'}${past.length ? ` The Lesson ${past.map(n => esc(lessonLabel(+n))).join(', ')} test date has passed: set the next one in Exam prep.` : ''}</p>`;
}
// The Study screen's one card: `head` (what is ready, the day's ring) above the plan, and one button to start it.
export function todayCard(head = '') {
  if (S.homeToday === false) return ''; probe();
  let t = saved(); recheck(t); t = saved();
  const min = mins(), steps = t ? t.steps : INFO ? plan(min, INFO.none ? null : INFO) : null, next = t && t.steps.find(s => !s.done), all = !!t && !next, L = logDay();
  if (all && questEvent('today').length) toast('Quest complete', 'Finish the Today plan', 'target');      // the order is met however the last step ended (done here, done elsewhere, skipped)
  // Done with the plan, but the words it introduced are due again for their learning step: offer that second look instead of a flat “Done”.
  const q = all ? queue() : null, again = q ? q.learn.length : 0, more = q ? q.rev.length : 0, pl = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
  const soon = q && Number.isFinite(q.nextDue) && dkey(q.nextDue) === dkey() ? new Date(q.nextDue).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  const tail = all ? (again + more ? `<div class="tdone">${ic('check')}Plan done</div><button class="btn p full" data-act="todayAgain">${ic('play', 'fill')}${again ? `A second look · ${pl(again, 'card')}${more ? ` and ${pl(more, 'review')}` : ''}` : `${pl(more, 'more review')} due`}</button>`
    : `<div class="tdone">${ic('check')}Done for today</div>${soon ? `<p class="note" style="text-align:center">The words you just learned come back at ${soon} for a second look.</p>` : ''}`)
    : steps && steps.length ? `<div class="frow"><button class="btn p" data-act="todayGo">${ic('play', 'fill')}${t ? (sResume(next) ? 'Resume ' : t.steps.some(s => s.done) ? 'Go on with ' : 'Start ') + low(NAME[next.k]) : 'Start · about ' + planMinutes(steps) + ' minutes'}</button>${t ? `<button class="btn s sm" data-act="todaySkip" aria-label="Skip ${esc(low(NAME[next.k]))} today">Skip</button>` : ''}</div>` : '';
  const state = s => s.done ? 'done' : s === next ? 'next' : 'to do';
  return `<section class="hero tday">${head}<div class="tph"><span>Today’s plan</span>${t ? `<button class="lnk" data-act="todayNew">${all ? 'Plan another' : 'Start over'}</button>` : `<button class="chip sm" data-act="todayLen" aria-label="Plan length: ${min} minutes. Change it">${ic('clock')}${min} min</button>`}</div>${awayNote(t)}
  ${!t && L.n && L.n >= S.goal ? `<p class="note">${L.n} answers today, past your goal. This plan is extra.</p>` : ''}
  ${!steps ? '<p class="note">Putting today together…</p>' : !steps.length ? '<p class="note">Nothing is waiting today. Choose lessons for your deck, or open Texts.</p>' : `<div class="tsteps" role="list">${steps.map((s, i) => { const txt = s.done && s.res ? s.res : s.count ? `${s.count} of ${s.total} answered` : s.sub, pick = !s.done && s !== (next || steps[0]) && !all; return `<div class="tstep${s.done ? ' done' : s === next ? ' now' : ''}${pick ? ' pick' : ''}" role="listitem"${s === next ? ' aria-current="step"' : ''} aria-label="Step ${i + 1}, ${NAME[s.k]}, ${state(s)}: ${esc(txt)}"><i>${s.done ? ic('check') : i + 1}</i><div><b>${NAME[s.k]}</b><small>${esc(txt)}</small></div>${pick ? `<button class="tsgo" data-act="todayPick" data-i="${i}" aria-label="Do ${esc(low(NAME[s.k]))} now">${ic('next')}</button>` : ''}</div>`; }).join('')}</div>`}
  ${tail}</section>`;
}
// The plan's length, from a short list (a chip on the card, not four buttons on the screen).
function lenSheet() { const m = mins(); sheet(`${sheetHead('Length of today’s plan', '')}<div class="grp">${MINS.map(v => `<button class="row" data-act="todayMin" data-v="${v}" aria-pressed="${v === m}"><span>About ${v} minutes</span>${v === m ? ic('check') : ''}</button>`).join('')}</div><p class="note">The plan takes what is due first, then sentences and something to read, to fill the time.</p>`); }
const sResume = s => s.count || s.picks;
// A resumed step's header counts from what the step already holds: 6/20, not 0/14.
function resumeHead(s) { if (!SES || !s.count) return; SES.total += s.count; SES.cleared += s.count; updHead(); }
function run() {
  const t = saved(); if (!t) return;
  const s = t.steps.find(x => !x.done);
  if (!s) { if (!t.fin) { t.fin = 1; save(); done(t); } return; }      // the last step was skipped: still close the day with its summary
  if (SES || labBusy()) return;
  if (trBusy()) return;      // a translation round is on screen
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
    LIVE = s; startSession('test', p.cs, { lesson: s.lesson, exam: true, n: p.size, minutes: Math.max(1, Math.ceil(p.size * .5)), today: s }); return;
  }
  labToday().then(i => {
    if (!i) { toast('Couldn’t load the texts', 'Check the connection and try again', 'info'); sfx('err'); return; }
    LIVE = s;
    if (s.k === 'deep' || s.k === 'hear') { const p = s.passage || (s.k === 'deep' ? i.pass : i.hear); if (!p) return skip('Nothing unread was left'); s.passage = p; save(); labStart(s.k, { ...p, step: s }); }
    else if (s.k === 'fill' ? !i.sent : !i.quick) skip('Nothing was left here'); else labStart(s.k, { n: s.n, step: s });
  });
}
function done(t) {
  const fin = questEvent('today');      // the daily order that is the plan itself
  modal(`<div class="insig">${ic('check')}</div><h2>Today is done</h2><p>${t.steps.map(s => `${NAME[s.k]}: ${esc(s.res || 'done')}`).join('<br>')}</p>${fin.length ? `<p class="note" style="margin-top:10px">Order complete: ${esc(fin.join(' · '))}</p>` : ''}<button class="btn p full" data-act="closeModal">Good</button>`); sfx('done'); hap('ok');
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
  const nx = t.steps.find(x => !x.done);
  const tick = () => {
    if (SES || labBusy()) return;      // “More” was tapped: carry on from the Study screen later
    if (trBusy()) return;
    if (!$('#modal').hidden || celebQ.length) return setTimeout(tick, 400);      // a promotion or a streak comes first
    todayHooks.refresh(); if (!nx) { if (!t.fin) { t.fin = 1; save(); done(t); } return; }
    if (d.next) return run();      // 'Next step' on the summary already said where it goes: no second screen in between
    const what = nx.k === 'deep' || nx.k === 'hear' ? low(NAME[nx.k]) + '. ' + nx.sub : nx.sub;
    modal(`<div class="insig">${ic('check')}</div><h2>${DONE[s.k]}</h2><p>${esc(s.res)}.</p><p style="margin-top:10px"><b>Next:</b> ${esc(what)}.</p><button class="btn p full" data-act="todayGo">${ic('play', 'fill')}Go on</button><button class="btn s full" style="margin-top:10px" data-act="todayStop">Stop here for now</button>`);
  };
  setTimeout(tick, 420);
});
export const TODAY_ACT = {
  todayLen() { lenSheet(); },
  todayMin(el) { const v = +el.dataset.v; if (!MINS.includes(v)) return; setS('todayMin', v); sfx('seg'); hap(); if (el.closest('#sheet')) closeSheet(true); todayHooks.refresh(); },
  todayGo() {
    closeModal(); let t = saved();
    if (!t) { const steps = INFO ? plan(mins(), INFO.none ? null : INFO) : []; if (!steps.length) return; META.td = t = { updated: Date.now(), d: dkey(), min: mins(), steps }; save(); }
    hap(); run();
  },
  todayStop() { closeModal(); sfx('tap'); todayHooks.refresh(); },
  // Do a later step now: it moves up to be the next one (no headphones on the bus, reading first). The plan is kept from then on.
  todayPick(el) {
    let t = saved(); if (SES || labBusy() || trBusy()) return;
    if (!t) { const steps = INFO ? plan(mins(), INFO.none ? null : INFO) : []; if (!steps.length) return; META.td = t = { updated: Date.now(), d: dkey(), min: mins(), steps }; }
    const i = +el.dataset.i, s = t.steps[i], at = t.steps.findIndex(x => !x.done); if (!s || s.done || at < 0 || i <= at) return;
    t.steps.splice(i, 1); t.steps.splice(at, 0, s); t.updated = Date.now(); save(); sfx('tap'); hap(); todayHooks.refresh();
  },
  // Skip the current step for today; the rest of the plan goes on.
  todaySkip() { const t = saved(), s = t && t.steps.find(x => !x.done); if (!s || SES || labBusy()) return; t.updated = Date.now(); s.done = 1; s.res = s.count ? `Skipped after ${s.count} of ${s.total}` : 'Skipped'; save(); sfx('tap'); hap(); todayHooks.refresh(); if (!t.steps.some(x => !x.done) && !t.fin) { t.fin = 1; save(); done(t); } },
  // The second look at words whose learning step has come round.
  todayAgain() { const q = queue(), due = [...q.learn, ...q.rev]; if (!due.length) return todayHooks.refresh(); hap(); startSession('review', due); },
  // A plan in progress asks for a second tap: one stray tap must not wipe the sitting's record.
  todayNew() {
    const t = saved();
    if (t && t.steps.some(s => !s.done) && t.steps.some(s => s.done || s.count) && Date.now() - ARMED > 3000) { ARMED = Date.now(); toast('Tap again to start over', 'Answers already given stay in your progress', 'info'); sfx('tap'); return; }
    ARMED = 0; delete META.td; save(); sfx('tap'); hap(); todayHooks.refresh();
  },
};
