import { nounPicture } from './noun-pictures.js';
import { keypad, enterKey } from './keyboard.js';
import { audioPaper, testOutcome } from './assessment.js';
import { voiceInfo } from './audio.js';
import { lev, phraseSlip, spellingHint } from './spelling.js';
// The study session: one engine, many modes. Each mode supplies show(card) and optional start().
import { $, $$, esc, ic, ruH, clamp, rnd, shuffle, clone, plain, norm, dkey, fmtSec, wait, sayClean, sayEn, DAYMS, dstart, dayAdd, NOTE, stH } from './util.js';
import { ST, S, META, save, flush, logDay, logReview, popLog, setS } from './store.js';
import { D, CARDS, byL, deckCards, LESSONS, PRON, PSAY, ruOf, sayOf, spokenForms, tense, lessonShort, lessonName, isCustom, verbHome, posName, genderName, hasVocab } from './data.js';
import { SRC, cardVersion, CARD_NOTES } from './data.js';
import { evidence, pairKey, track, undoTrack, skillFor, selfRatedDrill, lemmaCard } from './learning.js';
import { answerStep, sample, holdStep } from './checkpoint.js';
import { matchStatus, longInterval, applySrs, nextState, ivlLabel, stat, reviewQueue, buildReview, orderCards, patchCard, markKnown, restoreCard, newLeft, bringBack, reschedule } from './srs.js';
import { sfx, hap, speak, stopSpeak, playbackSerial, noRuVoice, hasNative, hasWordAudio } from './audio.js';
import { addXP, celebQ, streak, checkAch, questEvent, RANKS, insignia, grantFreeze, rankOf, studiedToday } from './game.js';
import { SACT, stressPressed, toast, sheet, closeSheet, modal, closeModal, flash, noMotion, confetti, pulse, burst, sparkAt, tog, seg, sheetHead, dropSheetHandler, lightning } from './ui.js';

export let SES = null;
export const MODES = {};
export const hooks = { refresh() { }, openCard() { }, openDeck() { }, restart() { }, modeOptions() { return ''; }, exampleFor() { return null; } };
export const sbody = $('#sbody'), sfoot = $('#sfoot');
export const MODE_INFO = [
  ['cards', 'Flashcards', 'Flip through the deck at your pace', 'cards'], ['learn', 'Learn', 'Multiple choice, instant feedback', 'list'], ['write', 'Write', 'Type answers, conjugate verbs', 'pencil'], ['listen', 'Listen', 'Hear it, then choose or type', 'ear'],
  ['match', 'Match', 'Pair words against the clock', 'grid'], ['blitz', 'Blitz', 'True or false, beat the timer', 'bolt'], ['test', 'Class test', 'Graded like a vocabulary quiz', 'clip'], ['auto', 'Hands-free', 'Cards play themselves with audio', 'auto'],
];
export const PRAISE = ['Пра́вильно!', 'Хорошо́!', 'Отли́чно!', 'Молоде́ц!', 'Ве́рно!', 'Здо́рово!', 'Так держа́ть!', 'Прекра́сно!', 'То́чно!'];
// 'Mixed' draws each card's side once per session (a missed card comes back the same way round) and afresh in the next one.
const curDir = c => S.dir !== 'mix' ? S.dir : SES ? ((SES.dirs ??= new Map()).get(c.id) ?? (SES.dirs.set(c.id, Math.random() < .5 ? 'ru' : 'en'), SES.dirs.get(c.id))) : Math.random() < .5 ? 'ru' : 'en';

// ----- engine
const shortModes = new Set(['cards','learn','write','listen','auto']);
function dictionaryRound(mode) {
  if (!SRC.or || !SRC.or.drawRound) return null;
  const {drill,filter}=MODES[mode];
  const eligible = c => !ST.cards[c.id]?.su && (S.status==='all' || matchSel(c));
  // Dictionary IDs are unique and have no separate verb form tiles.
  if (mode==='match' || mode==='blitz') return shuffle(deckCards(null,{filter:eligible}));
  if (drill && filter && S.drillN>0 && (S.order==='shuffle' || S.order==='book'))
    return SRC.or.drawRound(S.drillN,c=>eligible(c) && filter(c),evidence().tids?.[mode]);
  if (shortModes.has(mode) && S.order==='shuffle' && S.sessionSize>0)
    return SRC.or.drawRound(S.sessionSize,eligible);
  return null;
}
export function startSession(mode, cards, opts = {}) {
  stopSpeak(); SYN = null; let q, book = null;      // the typed-answer index (otherAnswer) is kept: its key notices a change of cards or settings
  const drawn = !cards && !MODES[mode].noCards ? dictionaryRound(mode) : null;
  if (cards) q = cards.slice();
  else if (MODES[mode].noCards) q = [];
  else if (drawn) q = drawn;
  else if (mode === 'review') q = buildReview();
  else {
    q = orderCards(deckCards(null, { filter: c => !ST.cards[c.id]?.su }).filter(c => S.status === 'all' || matchSel(c)));
    if (mode === 'listen' || mode === 'match' || mode === 'blitz') { const seen = new Set(); q = q.map(c => c.t === 'f' && mode !== 'match' ? CARDS['c:' + c.inf] : c).filter(c => !seen.has(c.id) && seen.add(c.id)); }
    if (mode === 'match' || mode === 'blitz') q = shuffle(q);      // in textbook order every round would open on the same words
    if (S.sessionSize > 0 && shortModes.has(mode)) {
      // book order picks up where the last session of this mode on this deck stopped; the place moves on by the cards done (cursorDone)
      if (S.order === 'book' && q.length > S.sessionSize) { const k = mode + '|' + deckSig(), off = ((META.cursor ??= {})[k] || 0) % q.length; q = q.slice(off).concat(q.slice(0, off)); book = { k, off, n: q.length }; }
      q = q.slice(0, S.sessionSize);
    }
    if (MODES[mode].drill && S.order === 'book') q = shuffle(q);
  }
  if (MODES[mode].filter && !drawn) q = q.filter(MODES[mode].filter);
  // A trainer round from the deck starts with the words missed in that trainer and not answered right since (learning.js keeps them per topic).
  if (!drawn && !cards && MODES[mode].drill) { const t = new Set(evidence().tids?.[mode] || []); if (t.size) q = [...q.filter(c => t.has(c.id)), ...q.filter(c => !t.has(c.id))]; }
  if (!q.length && !MODES[mode].noCards) {
    const filt = !cards && mode !== 'review' && S.status !== 'all' && deckCards(null, { filter: c => !ST.cards[c.id]?.su }).length;      // the deck has cards, the 'Only include' filter left none
    toast(mode === 'review' ? 'Nothing due right now' : filt ? 'No cards match “Only include”' : 'No cards for this mode', mode === 'review' ? 'Try a practice mode or add lessons' : filt ? 'It is set to ' + statusName(S.status) + '. Change it in the deck.' : MODES[mode].need || 'Choose lessons and card types first', 'info'); sfx('err');
    if (mode !== 'review' && !cards) hooks.openDeck(); return false;
  }
  SES?.cardObserver?.disconnect();
  SES = { mode, q, pos: 0, total: q.length, cleared: 0, right: 0, wrong: 0, xp: 0, combo: 0, best: 0, t0: Date.now(), last: Date.now(), missed: new Map(), hist: [], tries: {}, tok: 0, opts, src: cards ? cards.slice() : null, q0: q.slice(), shown: Date.now(),
    pool: deckCards({ lessons: S.lessons.length ? S.lessons : LESSONS(), types: S.types }) };
  // wrong choices should come from the words being studied: a lesson opened on its own brings its own pool
  if (cards && (cards.length >= 6 || opts.priorCheck) && cards.some(c => CARDS[c.id])) { const ls = [...new Set(cards.map(c => c.n).filter(n => byL[n]))].slice(0, 12); SES.pool = [...new Set(cards.filter(c => CARDS[c.id]).concat(ls.flatMap(n => byL[n])))]; }
  if (SES.pool.length < 8) SES.pool = [...new Set(SES.pool.concat(deckCards({ lessons: LESSONS(), types: { v: true, c: true, f: false } })))];      // a small deck keeps its own cards first, the course pads it out
  SES.book = book; warmAnswers();
  if (SRC.or) SES.pool = SRC.or.pool(SES.q, SES.pool);      // Dictionary words: wrong choices from words about as common (js/orus.js)
  META.tot.modes = Object.assign({}, META.tot.modes, { [mode === 'review' ? 'cards' : mode]: 1 });
  { const e = $('#ses'); e.style.height = e.style.top = e.style.bottom = ''; }
  $('#ses').hidden = false; document.body.classList.add('in-session'); document.body.style.overflow = 'hidden'; $('#combo').hidden = true; updStressBtn();
  sfx('start'); if (mode !== 'test' && S.timebox > 0) SES.boxEnd = Date.now() + S.timebox * 60000;
  const tip = { match: ['Tap a Russian tile, then its meaning', 'Each mismatch adds a second'], stress: ['Tap the stressed vowel', 'Listen afterwards to hear it'] }[mode];
  if (tip && !META.seenTips[mode]) {
    const entered=SES;
    setTimeout(()=>{
      if (SES!==entered || entered.fin || entered.cleared) return;
      META.seenTips[mode]=1; toast(tip[0],tip[1],'bulb');
    },650);
  }
  MODES[mode].start && MODES[mode].start();
  if (!SES.q.length && !MODES[mode].endless) { const need = MODES[mode].need || 'Nothing to practice here yet'; closeSession(); toast(need, 'Try other lessons in your deck', 'info'); sfx('err'); return false; }
  if (SES.preflight) showSoundCheck(SES); else showCur(); return true;
}
const matchSel = c => matchStatus(c.id, S.status);
const deckSig = () => [S.lessons.join(','), Object.keys(S.types).filter(t => S.types[t]).join(''), S.status, S.extras ? 1 : 0].join('|');
const statusName = k => ({ new: 'New', learning: 'Learning', due: 'Due', mastered: 'Long interval', prior: 'Previously known', starred: 'Starred', hard: 'Difficult', flagged: 'Flagged', noted: 'With notes' }[k] || k);
// The book-order place moves on by the cards actually done, when the session closes.
function cursorDone(s) { const b = s.book; if (!b || b.done) return; b.done = 1; (META.cursor ??= {})[b.k] = (b.off + Math.min(s.cleared, S.sessionSize > 0 ? S.sessionSize : s.cleared)) % b.n; save(); }
export function updHead() {
  const s = SES; if (!s) return;
  if (s._c !== s.cleared && s._c != null) { const b = $('.sbar'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
  s._c = s.cleared; $('#sprog').style.width = clamp(s.cleared / Math.max(1, s.total) * 100, 0, 100) + '%';
  const left = s.mode === 'test' && s.boxEnd && !s.fin ? Math.max(0, Math.ceil((s.boxEnd - Date.now()) / 1000)) : -1, sc = $('#scount');      // a timed test shows its clock here, written in one place so it does not flicker
  sc.textContent = s.hideCount ? '' : s.cleared + '/' + s.total + (left >= 0 ? ' · ' + fmtSec(left) : ''); if (sc.style) sc.style.color = left >= 0 && left <= 60 ? 'var(--bad)' : '';
}
export function showCur({ restoring = false } = {}) {
  const s = SES; if (!s) return;
  s.cardObserver?.disconnect();
  s.cardObserver = null;
  if (s.preflight) return showSoundCheck(s); clearTimeout(s.timer); clearTimeout(s.limT); clearInterval(s.clock); s.go = null; s.busy = false;
  // Back restores this exact card. Check for due repeats after the next answer.
  if (!restoring) pullDue(s);
  updHead();
  if (s.boxEnd && Date.now() > s.boxEnd && !s.fin) { if (s.mode === 'test') { s.expired = true; toast('Time is up', 'Unanswered questions count as wrong', 'clock'); } else toast('Time box finished', S.timebox + ' minutes are up', 'clock'); return finish(); }
  if (s.pos >= s.q.length && !MODES[s.mode].endless) return finish();
  s.shown = Date.now(); MODES[s.mode].show(s.q[s.pos]);
  if (S.showTimer && !MODES[s.mode].ownTimer) startClock();
}
// Review ('Repeat missed cards'): a card missed or still in its learning steps comes back in the same sitting once its step is due.
// At the end of the queue one due within 20 minutes is shown early, as long as it is not the card just answered.
const AHEAD = 20 * 6e4;
function pullDue(s) {
  if (s.mode !== 'review' || !s.lrn || !s.lrn.size || s.fin) return;
  const now = Date.now(), end = s.pos >= s.q.length, last = s.q[s.pos - 1]; let best = null;
  for (const [id, c] of s.lrn) {
    const st = ST.cards[id]; if (!st || !(st.s === 1 || st.s === 3) || st.su) { s.lrn.delete(id); continue; } if (s.q.indexOf(c, s.pos) >= 0) continue;
    if ((st.d <= now || (end && st.d <= now + AHEAD && (!last || last.id !== id))) && (!best || st.d < ST.cards[best.id].d)) best = c;
  }
  if (best) { s.lrn.delete(best.id); s.q.splice(s.pos, 0, best); s.total++; }
}
function startClock() { const s = SES; let el = $('.timerchip'); if (!el) { el = document.createElement('div'); el.className = 'timerchip'; sbody.prepend(el); } const up = () => { if (SES !== s) return clearInterval(s.clock); const t = (Date.now() - s.shown) / 1000; el.textContent = fmtSec(t); el.classList.toggle('low', S.answerLimit > 0 && t > S.answerLimit * .7); }; up(); s.clock = setInterval(up, 500); }
export function advance(card, rq, far) { const s = SES; if (rq && s.pos + 1 >= s.q.length && (s.tries[card.id] || 0) >= 2) rq = false;      // a missed last card comes straight back once, not again and again
  if (rq) s.q.splice(Math.min(s.q.length, s.pos + 1 + (far ? 7 + rnd(4) : 3 + rnd(3))), 0, card); else s.cleared++; s.pos++; showCur(); }
function xpFloat(n) { if (!S.xp) return; const e = document.createElement('div'); e.className = 'xpf'; e.textContent = '+' + n + ' XP'; $('#ses').append(e); setTimeout(() => e.remove(), 900); }
function comboUI(ok) {
  const el = $('#combo'), s = SES; if (!S.combo || !ok || s.combo < 3) { el.hidden = true; return; } el.hidden = false; el.textContent = s.combo + ' in a row';
  if (s.combo % 5 === 0) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); sfx('combo'); hap('ok'); lightning(); if (s.combo % 10 === 0) confetti(40, .2); }
}
// React to an answer on screen: the painting brightens or dims, sparks fly from the card.
export function react(ok, strong) {
  pulse(ok ? (strong ? 1 : .6) : -.9); flash(ok ? (strong ? 'gold' : 'good') : 'bad');
  if (ok) { const el = $('#fc') || $('.qcard', sbody) || sbody; sparkAt(el, strong ? 22 : 12); }
}
// One undo record per answer: every store an answer touches, so Back puts back exactly that answer and nothing done since.
function snap(id, prev, now) {
  const s = SES, d = dkey(now), step = s.opts.today;
  return { id, prev, at: now, day: d, log: clone(logDay()), xp: META.xp, tot: clone(META.tot), best: clone(META.best), quests: clone(META.quests[d]), ach: clone(META.ach), celeb: celebQ.slice(), q: s.q.slice(),
    ses: { pos: s.pos, cleared: s.cleared, total: s.total, right: s.right, wrong: s.wrong, combo: s.combo, xp: s.xp, best: s.best, selfCount:s.selfCount, checkedRun:s.checkedRun, lrn:s.lrn && new Map(s.lrn), act: s.act, learned: s.learned, mastered: s.mastered, firstToday: s.firstToday, tries: { ...s.tries } },
    missed: [...s.missed.keys()], step: step?.ids?.includes(id) ? Object.hasOwn(step.answers || {}, id) : null };
}
// Record one answer. g: 1 again, 2 hard, 3 good, 4 easy. o.srs: true (schedule), 'practice' (schedule if it helps), false. o.light: a pick among options.
export function record(card, g, o = {}) {
  const s = SES, now = Date.now(), prev = clone(ST.cards[card.id]) || null, wasNew = !prev || !prev.s, L = logDay(), ms = Math.min(60000, now - s.shown), active0 = studiedToday();
  s.hist.push(snap(card.id, prev, now));
  if (s.hist.length > 60) s.hist.shift();
  const self = !!o.self || selfRatedDrill(s.mode);
  let applied = false; const real = !!CARDS[card.id], q = s.cur || {}, skill = skillFor(s,card);
  if (real && o.srs === true) { applySrs(card.id, g, now); applied = true; }
  else if (real && o.srs === 'practice' && S.practiceSrs) {
    // Practice is lighter evidence than a review. A new word starts only within the day's new-word allowance; a learning step moves on only when it is due;
    // a due review is graded once a session, and a pick among options counts as Hard at most; a miss on a review card that is not due brings it back tomorrow.
    // A miss in typing the Russian or in listening says nothing about recognizing the word on sight: a due card stays due, and its review decides.
    const st = prev, due = st && st.s && (st.s === 2 ? dstart(st.d) <= dstart(now) : st.d <= now), again = (s.tries[card.id] || 0) > 0;
    const go = gg => { applySrs(card.id, gg, now); applied = true; };
    if (wasNew) { if (!S.srs || card.o || newLeft(L) > 0) go(g); }
    else if (st.s !== 2) { if (due || g === 1) go(g); }
    else if (due) { if (!again && !(g === 1 && S.srs && (skill === 'write' || skill === 'listen'))) go(o.light && g > 2 ? 2 : g); }
    else if (g === 1) { if (S.srs) bringBack(card.id, now); else go(1); }      // the plain known / not-known deck: a miss is a miss
  }
  const attempt = q.you || s.typedRes?.val || '';
  const target = real ? card : card.s && skill ? lemmaCard(card.n,card.s.lem) : null;      // a sentence's word order or dictation stays under its topic, not on one word
  const isVocab = card.t === 'v' && (!q.kind || q.kind === 'v');
  const ru = q.ruAns ?? (s.ruSide === 'back');
  const other = isVocab && attempt && g===1 && !q.tf && !q.oc ?
    otherAnswer(normA(attempt,ru),ru) : null;      // a pick among options names its card itself (q.other)
  // A right pick with a known mix-up partner among the options is a clean answer for that pair: three spaced ones retire it (learning.js).
  const partner = g > 1 && isVocab && q.oc ? Object.values(q.oc).find(x => x && x.id !== card.id && evidence().pairs[pairKey(card.id, x.id)]) : null;
  const topic = ['cases','agree'].includes(s.mode) ? s.mode+'|'+q.label : MODES[s.mode].drill ? (q.written && s.mode==='dictation' ? 'build' : s.mode) : null;
  // Unaided: no hint, and no Russian spelling slip. An English slip still shows the word was recognized. A hinted answer is filed 'with a hint'.
  const trk = [target, skill, { topic, test: false, aided: !!(q.hints || q.spelling || s.typedRes?.spelling || q.overridden || (s.typedRes && !s.typedRes.ok && g>1)),
    retry: !!s.tries[card.id], self, other: q.other || other || partner, you: attempt, expected: q.ans || (card.s ? card.ru || card.en : MODES[s.mode].drill ? ruOf(card) : ru ? card.ru : card.en), context: (q.label || MODE_NAME[s.mode] || s.mode) + (q.hints && g > 1 ? ' · with a hint' : '') }];
  const hh = s.hist.at(-1); hh.trk = trk; hh.tracking = track(trk[0], trk[1], g > 1 && !q.hints && !(q.almost && ru), trk[2]);
  if (s.mode==='test') sample(s.opts.today); else answerStep(s.opts.today, card.id, g > 1);
  L.n++; if (g > 1) L.c++; if (applied) { if (wasNew) L.nw++; else if (prev.s === 2) L.rv++; }
  if (applied && card.o) { if (wasNew) L.onw = (+L.onw || 0) + 1; else if (prev.s === 2) L.orv = (+L.orv || 0) + 1; }      // Dictionary words are also counted apart: each deck keeps its own daily limits (js/orus.js)
  tick(now);
  if (real) logReview([now, card.id, g, prev ? prev.s || 0 : 0, applied && ST.cards[card.id].s === 2 ? ST.cards[card.id].i : 0, ms, s.mode, prev ? prev.i || 0 : 0, prev ? prev.r || 0 : 0]);
  META.tot.n = (META.tot.n || 0) + 1; const h = new Date().getHours(); if (h >= 22 || h < 4) META.tot.night = 1; if (h >= 4 && h < 7) META.tot.early = 1;
  const ok = g > 1; const fin = [];
  // Keep the round's own streak. Only checked answers can earn a record,
  // and a written fallback cannot count towards a listening quest.
  if (self) s.selfCount = (s.selfCount || 0) + 1;
  s.checkedRun = ok && !self ? (s.checkedRun || 0) + 1 : 0;
  if (ok) {
    s.right++; s.combo++; s.best = Math.max(s.best, s.combo);
    if (!self) {
      if (s.checkedRun > (META.best.combo || 0)) META.best.combo = s.checkedRun;
      fin.push(...questEvent('row', s.checkedRun, true));
      if (o.typed) { META.tot.typed = (META.tot.typed || 0) + 1; fin.push(...questEvent('typed')); }
      if (o.form) { META.tot.forms = (META.tot.forms || 0) + 1; fin.push(...questEvent('forms')); }
      if (o.stat) META.tot[o.stat] = (META.tot[o.stat] || 0) + 1;
      if (q.heard && !q.written && (skill === 'listen' || s.mode === 'dictation' || s.mode === 'numbers')) {
        fin.push(...questEvent('listen'));
      }
    }
  } else { s.wrong++; s.combo = 0; s.missed.set(card.id, card); }
  fin.push(...questEvent('answers')); fin.push(...questEvent('minutes', Math.floor(L.t / 60), true));
  if (applied && wasNew) fin.push(...questEvent('new'));
  const got = addXP((o.xp ?? [0, 2, 6, 10, 12][g]) + Math.min(5, Math.floor(s.checkedRun / 5))); s.xp += got; save();      // the run bonus no longer depends on whether the counter is shown
  if (!o.silent) { if (got && !S.focusMode) xpFloat(got); comboUI(ok); }
  if (!active0 && studiedToday()) s.firstToday = true; if (applied && wasNew) s.learned = (s.learned || 0) + 1;      // this answer made today a streak day (with 'Streak needs the full goal', the goal)
  if (applied && (!prev || !(prev.s === 2 && prev.r && prev.i >= longInterval())) && stat(card.id) === 'mature') { s.mastered = (s.mastered || 0) + 1; fin.push(...questEvent('mature')); }
  cheer(L, fin); return applied;
}
// The day's goal, quests and achievements. A class test keeps them for its paper; a Today plan shows the goal as a toast, not a pop-up.
function cheer(L, fin) {
  const s = SES, quiet = s.mode === 'test', shout = (f, ms) => quiet ? (s.held ??= []).push(f) : setTimeout(f, ms);
  if (L.n === S.goal) { if (S.celeb && !s.opts.today && !celebQ.some(x => x.goal)) celebQ.push({ goal: S.goal }); shout(() => { toast('Daily goal reached', S.goal + ' cards today', 'check'); sfx('goal'); confetti(120); }, 450); }
  if (fin.length) shout(() => { toast('Quest complete', fin.join(' · '), 'target'); sfx('quest'); hap('ok'); }, 700);
  if (!quiet) announce(checkAch(false));
}
// Study time: the gap since the last answer, at most a minute, so a pause is not counted as study. s.act is the session's own.
function tick(now = Date.now()) { const s = SES, gap = Math.min(60, Math.max(0, Math.round((now - s.last) / 1000))); logDay().t += gap; s.act = (s.act || 0) + gap; s.last = now; }
const MODE_NAME = { review: 'Review', cards: 'Flashcard', learn: 'Multiple choice', write: 'Write', listen: 'Listen', match: 'Match', blitz: 'Blitz', test: 'Class test', auto: 'Hands-free', stress: 'Stress', spell: 'Spell', gender: 'Gender', cases: 'Cases', agree: 'Agreement', past: 'Past tense', pairs: 'Aspect', numbers: 'Numbers', cloze: 'Sentences', build: 'Word order', dictation: 'Dictation', speak: 'Speak', alphabet: 'Alphabet', script: 'Handwriting', scriptw: 'Write cursive', contrast: 'Word pairs' };
export function announce(got) {
  if (S.focusMode || !got || !got.length) return;
  setTimeout(() => { if (got.length > 2) toast(got.length + ' achievements unlocked', got.map(a => a[1]).join(' · '), 'trophy'); else got.forEach((a, i) => setTimeout(() => toast(a[1], 'Achievement unlocked · ' + a[2], 'trophy'), i * 700)); sfx('ach'); hap('ok'); confetti(50); }, 500);
}
export function undoCore() {
  const s = SES, h = s && s.hist.pop(); if (!h) return false;
  if (CARDS[h.id]) { if (h.at) restoreCard(h.id, h.prev, h.at); else if (h.prev) ST.cards[h.id] = Object.assign(h.prev, { m: Date.now() }); else delete ST.cards[h.id]; if (!h.intro) popLog(h.id, h.day, h.at); }
  undoTrack(h.tracking);
  if (h.step === false) answerStep(s.opts.today, h.id, false, true);      // only when this answer was the card's first in the Today step
  META.log[h.day] = h.log; META.xp = h.xp; META.tot = h.tot; META.best = h.best; if (h.quests) META.quests[h.day] = h.quests; if (h.ach) META.ach = h.ach;
  if (h.celeb) celebQ.splice(0, celebQ.length, ...h.celeb);      // a promotion the answer earned goes with it
  if (h.intro && s.intro) s.intro.delete(h.id);      // its introduction shows again
  Object.assign(s, h.ses); s.q = h.q; s.missed = new Map(h.missed.map(id => [id, CARDS[id]]).filter(x => x[1])); save('both'); return true;
}
export function undo() {
  // The answer is recorded before its exit animation. Back can cancel
  // the pending advance as soon as there is a history entry to restore.
  const s = SES; if (!s || s.mode === 'test') return;
  if (s.fin) { if (!(s.mode === 'review' || s.mode === 'cards') || !s.hist.length) return; s.fin = false; if (s.boxEnd && Date.now() > s.boxEnd) s.boxEnd = Date.now() + 60000; }      // back from the summary to the last card; an expired time box gives it a minute
  clearTimeout(s.timer); s.go = null;
  if (undoCore()) { sfx('swipe'); hap(); $('#combo').hidden = true; showCur({restoring:true}); const el = $('#fc'); if (el && !noMotion()) { el.classList.remove('in'); el.classList.add('backin'); } } else { toast('This is the first card', 'There is nothing before it to go back to', 'info'); sfx('err'); }
}

// ----- flashcards
// «у меня есть» is possession and «без вести» a set phrase: their есть and вести are not the verbs to eat and to lead
const NOVERB = /(^|\s)у\s+\S+\s+(нет|есть)|без\s+вести/i;
const vlinks = c => { const out = [], skip = NOVERB.test(plain(c.ru)); for (const w of plain(c.ru).replace(/\([^)]*\)/g, ' ').split(/[\s\/,;]+/)) if (D.verbs[w] && !out.includes(w) && !(skip && (w === 'есть' || w === 'вести'))) out.push(w); return out.length ? `<div class="vl">${out.slice(0, 2).map(w => `<button class="vlink ru" data-act="card" data-id="c:${esc(w)}">${ruH(D.verbs[w].i)} · all forms</button>`).join('')}</div>` : ''; };
// Four verbs are both aspects (испо́льзовать, жени́ться…): their one set of forms is present or future.
const aspName = a => a === 'pf' ? 'perfective' : a === 'both' ? 'both aspects' : 'imperfective';
const longCls = (s, a = 22, b = 44) => { const n = plain(s).length; return n > b ? ' vlong' : n > a ? ' long' : ''; };
// The word lists attach English grammar labels to the Russian entry: «звезда (pl. звёзды)», «до + Gen.», «Dat. + нужен + Nom.».
// A plain card keeps its Russian side Russian: labels with Latin letters move to the answer side. Russian in brackets stays.
export function plainRu(ru) {
  const src = String(ru ?? ''); if (!/[A-Za-z]/.test(src)) return src;
  const t = src.replace(/\s*(\([^)]*[A-Za-z][^)]*\)|\[[^\]]*[A-Za-z][^\]]*\])/g, ' ').replace(NOTE, m => /[A-Za-z]/.test(m) ? ' ' : m)
    .replace(/\s+/g, ' ').replace(/\s+([,;.!?])/g, '$1').replace(/(\/\s*)+\//g, '/').replace(/^[\s+,;\/]+|[\s+,;\/]+$/g, '').trim();
  const u = t.split(/\s*;\s*/).filter((x, i) => !i || !/^(?:(?:в|во|на|за|с|со|к|ко|о|об|у|по|до|из|от|для|без|про|через|под|над|при|между)\s*\/?\s*)+$/i.test(x)).join('; ');      // a part left with prepositions only («; на / за») goes
  return u && !/[A-Za-z]/.test(u) ? u : src;
}
// Two entries can differ only by their label: «с + Gen.» is 'from', «с (+ Instr.)» is 'with'. Without the label both fronts would read «с».
// Where that happens and the meanings share no word, the label is what tells the cards apart, so those cards keep it.
const EN_SKIP = new Set(['to', 'the', 'an', 'of', 'or', 'be', 'as', 'smth', 'smb']);
const enWords = en => new Set(String(en ?? '').toLowerCase().replace(/[^a-z]+/g, ' ').split(' ').filter(w => w.length > 1 && !EN_SKIP.has(w)));
let TWIN = null, TWIN_N = -1;
function twins() {
  const ids = Object.keys(CARDS); if (TWIN && TWIN_N === ids.length) return TWIN;
  const g = {}; for (const id of ids) { const c = CARDS[id]; if (c.t === 'v') (g[plainRu(c.ru).replace(/\u0301/g, '')] ??= []).push(c); }
  TWIN = new Set(); TWIN_N = ids.length;
  for (const k in g) {
    const a = g[k]; if (a.length < 2) continue; const w = a.map(c => enWords(c.en));
    // in one lesson two such fronts always keep their labels: the learner could not tell which meaning is asked
    a.forEach((c, i) => { if (a.some((d, j) => j !== i && d.ru !== c.ru && (d.n === c.n || ![...w[i]].some(x => [...w[j]].some(y => x === y || (x.length > 3 && y.startsWith(x)) || (y.length > 3 && x.startsWith(y))))))) TWIN.add(c.id); });
  }
  return TWIN;
}
function spokenExample(text,english,personal=false) {
  return `<div class="cex ru"><button class="example-say" data-act="say" data-tts="1" data-say="${esc(text)}" ${personal?'data-personal="1"':''} aria-label="Listen to the example">${ic('speaker')}</button>${ruH(text)}${english?`<small>${esc(english)}</small>`:''}</div>`;
}
export function faces(c) {
  const st = ST.cards[c.id] || {}, kind = c.k === 2 ? (c.news ? 'news word' : 'come across') : c.t === 'v' ? posName(c.pos) : 'verb';
  const tag = S.tag ? `<span class="tag">${lessonShort(c.n)} · ${kind}</span>` : '';
  const btns = say => `<div class="cbtns"><button class="star${st.st ? ' on' : ''}" data-act="star" aria-label="Star this card" aria-pressed="${!!st.st}">${ic('star')}</button>${say ? `<button data-act="say" data-say="${esc(say)}" aria-label="Listen">${ic('speaker')}</button>` : ''}</div>`;
  const note = (Object.hasOwn(CARD_NOTES, c.id) ? `<div class="cnote">${stH(CARD_NOTES[c.id])}</div>` : '') + (st.no ? `<div class="cnote">${esc(st.no)}</div>` : '');
  if (c.t === 'v') {
    const X = S.cardExtras, word = X || twins().has(c.id) ? c.ru : plainRu(c.ru), labels = !X && word !== c.ru;      // labels: the entry carried English grammar labels, now shown with the answer
    const R = `<div class="big ru${longCls(word)}">${ruH(word)}</div>`, RF = `<div class="big ru${longCls(c.ru)}">${ruH(c.ru)}</div>`, E = `<div class="en${c.en.length > 46 ? ' long' : ''}">${esc(c.en)}</div>`;
    const chips = c.g ? `<div class="chips2"><span>${genderName(c.g)}</span></div>` : '';
    const ex = S.showExample ? hooks.exampleFor(c) : null, exH = ex ? spokenExample(ex[0],ex[1]) : (c.ex ? spokenExample(c.ex,c.exEn,true) : '');
    const vl = vlinks(c);
    // Plain cards carry one language a side. With «More on the back» the answer side also repeats the word and adds gender, an example and verb links.
    // the back always names a noun's gender and opens its example: the context that makes a word stick
    const T = X ? tag : '', more = X ? chips + (S.showExample ? exH : '') + vl : chips + (S.showExample && exH ? `<details class="example" data-no-flip open><summary>Example</summary>${exH}</details>` : '');
    const picture = S.nounPictures === 'off' ? '' : nounPicture(c);
    const front = S.nounPictures === 'both' ? picture : '', back = T + btns(c.ru) + picture;
    return curDir(c) === 'ru'
      ? [T + btns(c.ru) + front + R, back + E + (X || (labels && S.notes) ? `<div class="sub ru">${ruH(c.ru)}</div>` : '') + more + note, 'front']
      : [T + btns() + front + E, back + RF + (X ? `<div class="sub">${esc(c.en)}</div>` : '') + more + note, 'back'];
  }
  const vb = c.vb, X = S.cardExtras, T = X ? tag : '';
  if (c.t === 'c') {
    const rows = vb.np.map((f, i) => `<tr><td>${PRON[i]}</td><td class="ru">${f ? ruH(f) : '—'}</td></tr>`).join('');
    const past = vb.pa.some(Boolean) ? `<div class="past ru"><span class="cjl">Past</span>${[0, 1, 2, 3].filter(i => vb.pa[i]).map(i => ruH(vb.pa[i])).join(' · ')}</div>` : '';
    const imp = vb.im && vb.im[0] ? `<div class="past ru"><span class="cjl">Command</span>${ruH(vb.im[0])} · ${ruH(vb.im[1])}</div>` : '';
    const pair = vb.p && D.verbs[vb.p] ? `<div class="past ru"><span class="cjl">${vb.a === 'pf' ? 'Imperfective' : vb.a === 'both' ? 'Aspect' : 'Perfective'} partner</span>${ruH(D.verbs[vb.p].i)}</div>` : '';
    const asp = aspName(vb.a);
    return [T + btns(vb.i) + `<div class="big ru">${ruH(vb.i)}</div>` + (X ? `<div class="sub">${esc(vb.en)}</div><span class="asp">${asp}</span>` : ''),
    T + btns(spokenForms(vb)) + `<div class="ru" style="font-size:22px;font-weight:700">${ruH(vb.i)}</div>${X ? '' : `<div class="sub" style="margin-top:4px">${esc(vb.en)} · ${asp}</div>`}<div class="cjh">${vb.n ? esc(vb.n) : vb.a === 'both' ? 'Present / future' : tense(c) === 'future' ? 'Future (perfective)' : 'Present'}</div><table class="cj">${rows}</table>${past}${imp}${pair}${note}`, 'front'];
  }
  return [T + btns() + `<div class="big ru">${PRON[c.i]} …</div><div class="sub"><b class="ru" style="color:var(--card-ink)">${ruH(vb.i)}</b> · ${tense(c)}${X ? '<br>' + esc(c.en) : ''}</div>`,
  T + btns(PSAY[c.i] + ' ' + c.f) + `<div class="big ru">${PRON[c.i]} ${ruH(c.f)}</div><div class="sub ru">${ruH(vb.i)} · ${tense(c)}</div>${X ? '' : `<div class="sub">${esc(c.en)}</div>`}` + note, 'back'];
}
function cardHtml(c, stamps) {
  const [f, b, ruSide] = faces(c), s = SES, tb = c.t === 'c' ? ' tb' : '';
  s.ruSide = ruSide;
  const sc = S.showState && s.mode === 'review' ? { new: 'new', learning: 'learning', young: 'review', mature: 'review', prior: 'prior knowledge', susp: '' }[stat(c.id)] : '';
  return `<div class="stackw"><div class="fcw">${S.stackFx && s.q.length - s.pos > 1 ? '<div class="under u2"></div><div class="under"></div>' : ''}<div class="fc in fx-${noMotion() ? 'none' : S.flipAnim}" id="fc" tabindex="0" role="group" aria-roledescription="flashcard">${stamps ? `<span class="stamp y" aria-hidden="true">${S.fourBtn ? 'Good' : 'Got it'}</span><span class="stamp n" aria-hidden="true">${S.fourBtn ? 'Again' : 'Not yet'}</span>${S.fourBtn && S.swipeVert ? '<span class="stamp e" aria-hidden="true">Easy</span><span class="stamp h" aria-hidden="true">Hard</span>' : ''}` : ''}<div class="inner"><div class="face front">${f}${S.cardExtras || c.t !== 'v' ? `<span class="hint">${sc ? sc + (S.tapFlip ? ' · ' : '') : ''}${S.tapFlip ? 'tap to flip' : ''}</span>` : ''}</div><div class="face back${tb}" aria-hidden="true" inert>${b}</div></div></div></div>${stamps && S.tapFlip ? '<button class="btn s flip-access" data-act="flip">Turn the card</button>' : ''}</div>`;      // a screen reader hears the front, then the back once it is turned
}
const holdBack = c => S.revealFirst || (S.typeInReview && c.t === 'v');
function fcFoot() {
  const s = SES, c = s.q[s.pos], can = s.hist.length > 0;
  const u = !S.undo ? '' : S.fourBtn ? `<button class="ibtn" data-act="undo" aria-label="Back to the previous card"${can ? '' : ' disabled style="opacity:.35"'}>${ic('undo')}</button>`
    : `<button class="btn s fcback" data-act="undo" aria-label="Back to the previous card"${can ? '' : ' disabled'}>${ic('undo')}<span>Back</span></button>`;
  const tips = (META.seenTips.fcHint | 0) < 15 && (S.tapFlip || S.swipe) ? `<div class="fchint">${[S.tapFlip ? 'tap the card to turn it' : '', S.swipe && (s.flipped || !holdBack(c)) ? 'swipe right if you knew it, left if not' : ''].filter(Boolean).join(' · ')}</div>` : '';
  if (S.typeInReview && !s.flipped && c.t === 'v') { const ruAns = s.ruSide === 'back', pad=ruAns && S.kbd; sfoot.innerHTML = `<div id="fcspell"></div><div class="frow">${u}<input class="tin${ruAns ? ' ru' : ''}" id="tin" ${tinAttr} ${pad?'readonly inputmode="none"':''} enterkeyhint="done" lang="${ruAns ? 'ru' : 'en'}" placeholder="${ruAns ? 'по-русски' : 'in English'}" style="margin:0;flex:1;min-width:0;font-size:18px;padding:12px"><button class="btn p" data-act="typeCheck" style="flex:none">Check</button></div>${pad?kbdHtml():''}`; return; }
  if ((S.revealFirst || !S.tapFlip) && !s.flipped) { sfoot.innerHTML = `${tips}<div class="frow">${u}<button class="btn p" data-act="flip">Show answer</button></div>`; return; }      // with tap-to-turn off, this button is the way to turn the card
  const prev = ST.cards[c.id], lb = g => S.showIvl && S.srs && s.mode === 'review' ? `<small>${ivlLabel(prev, g)}</small>` : '';
  const B = S.fourBtn ? [[1, 'a', 'Again'], [2, 'h', 'Hard'], [3, 'g', 'Good'], [4, 'e', 'Easy']] : [[1, 'a', 'Not yet'], [3, 'g', 'Got it']];
  const tr = s.typedRes, trH = tr ? `<div class="res ${tr.ok ? (tr.almost ? 'al' : 'ok') : 'no'}" style="margin:0 0 8px;padding:9px 12px"><b style="font-size:15px">${tr.ok ? (tr.almost ? 'Almost: ' + diffHtml(tr.val, tr.want) : 'You typed it right') : tr.val ? 'You typed: ' + diffHtml(tr.val, tr.want) : 'No answer typed'}</b></div>` : '';
  sfoot.innerHTML = `${tips}${trH}<div class="frow">${u}<div class="grades ${S.fourBtn ? 'g4' : 'g2'}" style="flex:1">${B.map(b => `<button class="gb ${b[1]}" data-act="grade" data-g="${b[0]}"${tr && ((tr.ok && b[0] === 3) || (!tr.ok && b[0] === 1)) ? ' style="outline:3px solid var(--ink);outline-offset:2px"' : ''}>${b[2]}${lb(b[0])}</button>`).join('')}</div></div>`;
}
// A spelling hint never reveals the model answer or starts a review.
// A second check uses the ordinary result. Timed reveals stay on time.
function retrySpelling(inp, status) {
  if (inp.dataset) inp.dataset.spelling = '1';
  if (status) status.innerHTML = `<div class="res al" role="status"><b>${spellingHint}</b></div>`;
  else toast('Check the spelling', 'Try a correction or check again to use your typo allowance.', 'info');
  inp.focus?.({preventScroll:true});
}
export function typeCheck(expired = false) {
  const s = SES, c = s && s.q[s.pos], inp = $('#tin'); if (!c || s.flipped || !inp) return; const ruAns = s.ruSide === 'back', want = ruAns ? c.ru : c.en, val = inp.value.trim();
  if (val && wrongScript(val, want, ruAns)) return keyNote(inp, ruAns);
  let r = val ? checkTyped(val, want, ruAns, false) : { ok: false }; if (!r.ok && val && ruAns) r = synCheck(val, c, false) || r; if (!r.ok && val && !ruAns) r = homCheck(val, c, false) || r;
  if (r.almost && !expired && !inp.dataset?.spelling) return retrySpelling(inp, $('#fcspell'));
  s.typedRes = { ok: r.ok, almost: r.almost, spelling: !!inp.dataset?.spelling, val, ru: ruAns, want: diffTo(val, want, ruAns) }; try { inp.blur(); } catch (e) { }
  flipCard(); fcFoot(); if (r.ok) { META.tot.typed = (META.tot.typed || 0) + 1; }
}
export function flipCard() {
  const s = SES, el = $('#fc'); if (s && s.introShown) return introNext(false); if (!el || !s || s.fin || s.busy) return; s.flipped = !s.flipped; el.classList.toggle('flip', s.flipped);
  { const fr = el.querySelector('.face.front'), bk = el.querySelector('.face.back'); if (fr && bk && fr.setAttribute) {
    if ((s.flipped?fr:bk).contains?.(document.activeElement)) el.focus({preventScroll:true});
    fr.inert=s.flipped; bk.inert=!s.flipped;
    fr.setAttribute('aria-hidden', String(s.flipped)); bk.setAttribute('aria-hidden', String(!s.flipped)); if (s.flipped && s.mode !== 'auto') srSay(bk.textContent || ''); } } if (s.mode !== 'auto') { sfx('flip'); hap(); } const c = s.q[s.pos]; clearTimeout(s.limT);      // hands-free turns quietly, under its own speech
  if (S.autoSpeak && s.mode !== 'auto' && s.flipped && s.ruSide === 'back') speak(sayOf(c)); if ((S.revealFirst || S.typeInReview || !S.tapFlip) && s.mode !== 'auto') fcFoot();
}
export function gradeCard(g) {
  if (SES && SES.introShown) return introNext(false);
  const s = SES;
  if (!s || s.fin || s.busy || (s.mode !== 'review' && s.mode !== 'cards')) return;
  const c = s.q[s.pos], el = $('#fc');
  if (!c) return;
  if (!s.flipped && holdBack(c)) return S.typeInReview && c.t === 'v' && $('#tin') ? typeCheck() : flipCard();      // 'Turn the card first' and 'Type the answer' hold a grade back until the card is turned
  s.busy = true; s.lastIn = Date.now(); const wasLeech = !!ST.cards[c.id]?.le; META.seenTips.fcHint = (META.seenTips.fcHint | 0) + 1;
  record(c, g, { srs: s.opts.noSrs ? false : s.mode === 'review' ? true : 'practice', form: c.t !== 'v', self: !s.typedRes, xp: s.typedRes ? undefined : 8 });      // a self-graded flip pays the same for any grade
  sfx(g === 1 ? 'again' : g === 2 ? 'hard' : g === 4 ? 'easy' : 'good', s.combo); hap(g === 1 ? 'bad' : 'light'); react(g > 1, g === 4);
  const st = ST.cards[c.id]; s.tries[c.id] = (s.tries[c.id] || 0) + 1; let rq = false, far = false;
  if (st && st.le && !wasLeech) toast('This card keeps slipping', st.su ? 'It has been suspended. Find it under Cards → Suspended' : 'Add a note or an example to make it stick', 'flag');
  // Scheduled cards come back when their learning step is due (pullDue). Only unscheduled practice repeats by position.
  if (s.tries[c.id] < 5 && !(s.mode === 'review' && S.srs)) rq = g === 1 && S.requeue;
  if (s.mode === 'review' && S.srs && S.requeue && st && (st.s === 1 || st.s === 3) && !s.opts.noSrs) (s.lrn ??= new Map()).set(c.id, c);
  if (el) { const sm = el.querySelector(g === 1 ? '.stamp.n' : g === 2 ? '.stamp.h' : g === 4 ? '.stamp.e' : '.stamp.y'); sm && sm.classList.add('hit'); el.style.transition = ''; el.classList.remove('in'); el.classList.add(g === 1 ? 'outL' : g === 2 ? 'outD' : g === 4 ? 'outU' : 'outR'); }
  const back = sfoot.querySelector('[data-act="undo"]');
  if (back?.disabled) { back.disabled = false; back.style.opacity = ''; }
  s.timer = setTimeout(() => { if (SES === s && !s.fin) advance(c, rq, far); }, noMotion() ? 0 : 140);
}
// Overlong answers, tables and notes use native scrolling, including
// when all four grades are enabled. Keep the vertical keys for reading
// even at either end of a long answer. A scroll must never record a grade.
function hasScroll(face) {
  return face && face.scrollHeight > face.clientHeight + 1;
}
export function scrollCard(key) {
  if (!SES || !['review','cards','auto'].includes(SES.mode) || SES.fin ||
      !['ArrowUp','ArrowDown','PageUp','PageDown','Home','End'].includes(key)) return false;
  const face = $(SES.flipped ? '#fc .back' : '#fc .front');
  if (!hasScroll(face)) return false;
  const by = Math.max(40, face.clientHeight - 32);
  face.scrollTop = key === 'Home' ? 0 : key === 'End' ? face.scrollHeight :
    face.scrollTop + ({ArrowUp:-40,ArrowDown:40,PageUp:-by,PageDown:by})[key];
  return true;
}
function bindDrag(el) {
  if (!S.swipe || !el) return; let x0 = 0, y0 = 0, dx = 0, dy = 0, drag = 0, t0 = 0, pid = null; const st = k => el.querySelector('.stamp.' + k), SY = st('y'), SN = st('n'), SE = st('e'), SH = st('h');
  const s = SES, back = el.querySelector('.back');
  if (back && S.swipeVert && S.fourBtn && typeof ResizeObserver !== 'undefined') {
    // A larger font, an expanded example, a resized viewport or the
    // keyboard can change what fits after the card was first drawn.
    const sync = () => back.classList.toggle('can-grade-vertically', !hasScroll(back));
    s.cardObserver = new ResizeObserver(sync);
    s.cardObserver.observe(back);
    for (const node of back.children) s.cardObserver.observe(node);
  }
  let vertical = false, scrolling = false;
  el.addEventListener('pointerdown', e => {
    if (e.isPrimary === false || e.button !== 0 || e.target.closest('button,details')) return;
    if (s !== SES || s.busy || s.fin) return;
    scrolling = false;
    vertical = S.swipeVert && S.fourBtn && s.flipped && !hasScroll(back);
    x0 = e.clientX; y0 = e.clientY; dx = dy = 0; drag = 0; t0 = Date.now(); pid = e.pointerId;
  });
  el.addEventListener('pointermove', e => {
    if (pid !== e.pointerId || scrolling) return;
    dx = e.clientX - x0; dy = e.clientY - y0;
    if (!vertical && !drag && Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
      // A vertical drag can end with a synthesized click, especially
      // on a mouse or at a scroll boundary. It should not turn the card.
      scrolling = true;
      return;
    }
    if (!drag) { if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) drag = 1; else if (vertical && Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx) * 1.4) drag = 2; if (drag) { try { el.setPointerCapture(pid); } catch (_) { } el.classList.remove('in'); } }
    if (drag === 1) { el.style.transition = 'none'; el.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)` + (S.fxCardTilt ? ` rotateY(${clamp(dx / 14, -14, 14)}deg)` : ''); const k = clamp(Math.abs(dx) / 90, 0, 1); if (SY) SY.style.opacity = dx > 0 ? k : 0; if (SN) SN.style.opacity = dx < 0 ? k : 0; }
    else if (drag === 2) { el.style.transition = 'none'; el.style.transform = `translateY(${dy}px) scale(${1 - Math.min(.1, Math.abs(dy) / 1500)})` + (S.fxCardTilt ? ` rotateX(${clamp(-dy / 16, -12, 12)}deg)` : ''); const k = clamp(Math.abs(dy) / 90, 0, 1); if (SE) SE.style.opacity = dy < 0 ? k : 0; if (SH) SH.style.opacity = dy > 0 ? k : 0; }
  });
  const end = e => {
    if (pid !== e.pointerId) return;
    pid = null;
    if (SES !== s || s.fin || s.busy) return;
    if (scrolling && e.type !== 'pointercancel') s.dragged = Date.now();
    if (!drag) return;
    s.dragged = Date.now(); const d = drag === 1 ? dx : dy, v = Math.abs(d) / Math.max(1, Date.now() - t0), c = SES.q[SES.pos];
    // A drag the system cancelled, a flick shorter than 60 px, or one nearly as steep as it is wide is not an answer; nor is a swipe on a card that must be turned first.
    const deliberate = drag === 1 ? Math.abs(dx) > Math.abs(dy) * 1.3 :
      s.flipped && !hasScroll(back) && Math.abs(dy) > Math.abs(dx) * 1.3;
    const go = e.type !== 'pointercancel' && deliberate &&
      (Math.abs(d) > 90 || (v > .6 && Math.abs(d) > 60));
    if (go && !(c && !SES.flipped && holdBack(c))) gradeCard(drag === 1 ? (dx > 0 ? 3 : 1) : (dy < 0 ? 4 : 2));
    else { el.style.transition = 'transform .28s cubic-bezier(.2,1.5,.4,1)'; el.style.transform = ''; for (const x of [SY, SN, SE, SH]) if (x) x.style.opacity = 0; if (go) gradeCard(3); } drag = 0;      // gradeCard turns a held card instead
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
function introCard(c) {
  const s = SES, ex = hooks.exampleFor(c), kind = c.t === 'v' ? posName(c.pos) : 'verb';
  sbody.innerHTML = `<div class="stackw"><div class="qcard" style="width:100%;max-width:440px;padding:34px 20px 28px"><div class="qlabel">New ${c.k === 2 ? (c.news ? 'news word' : 'word you came across') : kind} · ${lessonShort(c.n)}</div><div class="q-main ru${longCls(ruOf(c), 20, 40) ? ' sm' : ''}">${ruH(ruOf(c))}</div><div class="q-sub" style="font-size:20px;color:var(--card-ink);margin-top:14px">${esc(c.en)}</div>${c.g ? `<div class="chips2"><span>${genderName(c.g)}</span></div>` : ''}${c.t === 'c' ? `<span class="asp">${aspName(c.vb.a)}</span>` : ''}${ex ? spokenExample(ex[0],ex[1]) : ''}<div class="cbtns"><button data-act="say" data-say="${esc(sayOf(c))}" data-force="1" aria-label="Listen">${ic('speaker')}</button></div></div></div>`;
  const back = S.undo && s.hist.length ? `<button class="ibtn" data-act="undo" aria-label="Back to the previous card">${ic('undo')}</button>` : '';
  sfoot.innerHTML = `<div class="frow">${back}<button class="btn s" data-act="introKnow">I know this</button><button class="btn p" data-act="introGo">Got it</button></div>`; speak(sayOf(c));
}
export function introNext(known) {
  const s = SES, c = s && s.q[s.pos]; if (!c || !s.introShown) return; s.introShown = false; (s.intro ??= new Set()).add(c.id); sfx(known ? 'easy' : 'tap'); hap();
  if (known) { s.hist.push(Object.assign(snap(c.id, clone(ST.cards[c.id]) || null, Date.now()), { intro: true })); answerStep(s.opts.today, c.id, true); markKnown([c.id]); s.cleared++; s.pos++; toast('Marked as known', 'It will come back as a review in a few weeks', 'check'); } else { s.q.splice(Math.min(s.q.length, s.pos + 3 + rnd(2)), 0, c); s.pos++; }      // Back takes 'I know this' back too
  showCur();
}
MODES.review = MODES.cards = {
  show(c) {
    const s = SES; if (S.introNew && s.mode === 'review' && S.srs && c.t !== 'f' && stat(c.id) === 'new' && !(s.intro && s.intro.has(c.id))) { s.introShown = true; return introCard(c); }
    s.introShown = false; s.flipped = false; s.typedRes = null; s.dragged = 0; sbody.innerHTML = cardHtml(c, true); fcFoot(); if (S.typeInReview && c.t === 'v' && !S.kbd) try { $('#tin') && $('#tin').focus({ preventScroll: true }); } catch (e) { } bindDrag($('#fc')); if (S.autoSpeak && s.ruSide === 'front') speak(sayOf(c));
    // 'Reveal the answer after' (the hidden old autoFlip value no longer counts: Settings shows the limit as off). What was typed by then is checked, not thrown away.
    const lim = S.answerLimit > 0 ? S.answerLimit : 0; if (lim) s.limT = setTimeout(() => { if (SES === s && !s.flipped && !s.busy) { if (S.typeInReview && c.t === 'v' && $('#tin')) typeCheck(true); else flipCard(); } }, lim * 1000);
  }
};

// ----- hands-free
// The screen wake lock: taken while hands-free plays, given back on pause, at the end and in the background (the browser drops it there anyway).
function wakeOn(s) { if (s.wake || s.waking) return; try { if (!navigator.wakeLock) return; s.waking = true; navigator.wakeLock.request('screen').then(w => { s.waking = false; if (SES === s && s.playing && !document.hidden) { s.wake = w; } else w.release(); }).catch(() => { s.waking = false; }); } catch (e) { s.waking = false; } }
function wakeOff(s) { try { s.wake && s.wake.release(); } catch (e) { } s.wake = null; }
// Headset and lock-screen buttons, where the system offers them for a web app: play, pause, next and previous press the footer's own buttons.
function hfMedia(s, on) {
  if (on ? !S.hfControls || S.musicMode || document.hidden || s.ownsMedia : !s.ownsMedia) return;
  const ms = typeof navigator !== 'undefined' && navigator.mediaSession; if (!ms || !ms.setActionHandler) return;
  s.ownsMedia = on;
  if (!on) try { ms.metadata = null; } catch {}
  const tap = (a, when) => () => { if (SES !== s || s.fin || !s.ownsMedia || document.hidden || (when != null && s.playing !== when)) return; const b = sfoot.querySelector && sfoot.querySelector('[data-act=' + a + ']'); b && b.click && b.click(); };
  const H = { play: tap('hfPlay', false), pause: tap('hfPlay', true), nexttrack: tap('hfNext'), previoustrack: tap('hfPrev') };
  for (const k in H) try { ms.setActionHandler(k, on ? H[k] : null); } catch (e) { }
  try { ms.playbackState = on ? (s.playing ? 'playing' : 'paused') : 'none'; } catch (e) { }
}
MODES.auto = {
  start() { SES.playing = true; },
  show(c) {
    const s = SES, tk = ++s.tok; s.flipped = false; sbody.innerHTML = cardHtml(c, false); const rs = s.ruSide;
    sfoot.innerHTML = `<div class="frow"><button class="ibtn" data-act="hfPrev" aria-label="Previous">${ic('prev')}</button><button class="btn p" data-act="hfPlay">${s.playing ? ic('pause') + 'Pause' : ic('play', 'fill') + 'Play'}</button><button class="ibtn" data-act="hfNext" aria-label="Next">${ic('next')}</button></div>`;
    if (s.playing) hfMedia(s, true);
    if (s.ownsMedia) try { navigator.mediaSession.playbackState = s.playing ? 'playing' : 'paused'; if (typeof MediaMetadata === 'function') navigator.mediaSession.metadata = new MediaMetadata({ title: plain(ruOf(c)), artist: c.en }); } catch (e) { }
    if (!s.playing) { wakeOff(s); return; } wakeOn(s); s.last = Date.now(); const live = () => SES === s && s.tok === tk && s.playing;      // the screen stays lit only while it plays
    // Stay on an unheard card when a course download or device voice fails.
    // A tap on another speaker can legitimately replace this request.
    const read = async (text, opts) => {
      if (!live()) return;
      const job = speak(text, { force: true, ...opts }), token = playbackSerial();
      if (!await job && live() && token === playbackSerial()) {
        pauseHandsFree();
        toast('Audio unavailable', 'Tap Play to retry or Next to skip this card.', 'info');
      }
    };
    const ru = async () => {
      for (let i = 0; live() && i < Math.max(1, S.hfRepeat); i++) {
        await read(sayOf(c));
        if (live() && i < S.hfRepeat - 1) await wait(500);
      }
    };
    const en = () => S.hfEn && sayEn(c.en) ? read(c.en, { lang: 'en-US', rate: 1.1 }) : null;
    // A verb table reads its forms («я чита́ю, ты чита́ешь…»), then the meaning.
    const side = async k => {
      if (k === 'back' && c.t === 'c') { await read(spokenForms(c.vb)); await en(); }
      else if ((rs === 'front') === (k === 'front')) await ru();
      else await en();
    };
    (async () => { if (!live()) return; await side('front'); if (!live()) return; await wait(S.hfFront * 1000); if (!live()) return; flipCard(); await side('back'); if (!live()) return; await wait(S.hfBack * 1000); if (!live()) return; tick(); s.cleared++; s.pos++; if (S.hfLoop && s.pos >= s.q.length) { s.pos = 0; s.cleared = 0; if (S.order !== 'book') s.q = shuffle(s.q); } showCur(); })();      // listening time is study time; nothing is scheduled. A loop comes round in a new order
  }
};

// ----- questions
const clsOf = c => c.t !== 'v' || c.pos === 'v' ? 'verb' : c.pos === '#' ? 'num' : c.pos === 'p' ? 'phrase' : c.pos === 'a' ? 'adj' : 'word';
// The senses of an entry, normalized as typed answers are. A card that shares one with the answer is right too, so it is never offered as a wrong option.
const SENSE = new Map();
const senses = (t, isRu) => { const k = (isRu ? 'r' : 'e') + t; let v = SENSE.get(k); if (!v) { v = new Set(forms(String(t || ''), isRu).map(f => normA(f, isRu)).filter(Boolean)); if (SENSE.size > 30000) SENSE.clear(); SENSE.set(k, v); } return v; };
const meets = (a, b) => { for (const x of a) if (b.has(x)) return true; return false; };
// A wrong option of another shape (a sentence among words, a 'to …' verb among nouns) gives the answer away.
const shapeOf = c => /[.!?…]$/.test(String(c.en || '').trim()) || /[.!?…]$/.test(plain(ruOf(c)).trim()) ? 's' : /^to\s/i.test(c.en || '') ? 'v' : 'w';
const sound = c => norm(sayClean(sayOf(c))).replace(/[^\p{L}\d ]/gu, '').trim();
export function distract(card, n, f) {
  const key = x => f === 'en' ? x.en : norm(plain(ruOf(x))), en0 = (card.en || '').trim().toLowerCase(), ru0 = norm(plain(ruOf(card))), pool = SES.pool.filter(x => x.t !== 'f' && x.id !== card.id && (x.en || '').trim().toLowerCase() !== en0 && norm(plain(ruOf(x))) !== ru0), cl = clsOf(card), sh = shapeOf(card), seen = new Set([key(card)]), out = [];
  // Not a wrong option: a card that shares a meaning or a Russian form with the answer, or in Listen one that sounds the same.
  const E0 = senses(card.en, false), R0 = senses(ruOf(card), true), heard = SES.mode === 'listen' || SES.cur?.sec === 'listen' ? sound(card) : null;
  const fair = x => !meets(senses(x.en, false), E0) && !meets(senses(ruOf(x), true), R0) && (heard == null || sound(x) !== heard);
  // Include the most frequent mix-up in ordinary practice after two mistakes.
  const pairs = evidence().pairs;
  // A partner from another lesson comes too: it is a word the learner has met and mixed up twice.
  const me = JSON.stringify(card.id), frequent = card.t === 'v' && SES.mode !== 'test'
    ? Object.entries(pairs).filter(([k, r]) => (r?.[0] || 0) >= 2 && k.includes(me)).map(([k, r]) => [CARDS[JSON.parse(k).find(x => x !== card.id)], r[0]])
      .filter(([x]) => x && x.t === 'v' && !ST.cards[x.id]?.su).sort((a, b) => b[1] - a[1]).map(([x]) => x) : [];
  const near = pool.filter(x => clsOf(x) === cl && (!S.mcSame || x.n === card.n)), same = pool.filter(x => clsOf(x) === cl);
  // Now and then one look-alike (стол beside стул): a word that starts the same or differs by a letter or two. Not always, so the look-alike is no clue.
  const r0 = norm(plain(ruOf(card))), alike = card.t === 'v' && Math.random() < .5 ? shuffle(near.filter(x => { const r = norm(plain(ruOf(x))); return r.length > 2 && (r.slice(0, 3) === r0.slice(0, 3) || lev(r, r0) <= 2); })).slice(0, 1) : [];
  const tiers = [frequent, alike, shuffle(near.filter(x => shapeOf(x) === sh)), shuffle(near), shuffle(same.filter(x => shapeOf(x) === sh)), shuffle(same), shuffle(pool), shuffle((byL[card.n] || []).concat(byL[S.cur] || [], byL[1] || []))];
  for (const t of tiers) for (const x of t) { const k = key(x); if (x.id === card.id || seen.has(k) || (x.en || '').trim().toLowerCase() === en0 || norm(plain(ruOf(x))) === ru0 || !fair(x)) continue; seen.add(k); out.push(x); if (out.length >= n) return out; } return out;
}
const lcsub = (a, b) => { let best = 0; for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) { let k = 0; while (a[i + k] && a[i + k] === b[j + k]) k++; if (k > best) best = k; } return best; };      // longest run of letters two words share
const formOf = (c, i) => { const vb = c.vb; if (i == null) { const a = vb.np.map((f, k) => f ? k : -1).filter(k => k >= 0); i = a[rnd(a.length)]; } return { t: 'f', id: c.id, inf: c.inf, vb, i, f: vb.np[i], en: c.en, n: c.n }; };
export function makeQ(card, want, dirOverride) {
  let c = card;
  // the aspect-partner question, but not for a partner the course only teaches later
  if (c.t === 'c' && want === 'mc' && c.vb.p && c.vb.a !== 'both' && D.verbs[c.vb.p] && !(verbHome[c.vb.p] > c.n) && Math.random() < .22) { const pf = c.vb.a !== 'pf'; return { base: card, card: c, kind: 'pair', show: 'ru', label: `Which verb is its ${pf ? 'perfective' : 'imperfective'} partner?`, promptHtml: `<div class="q-main ru">${ruH(c.vb.i)}</div><div class="q-sub">${esc(c.en)} · ${pf ? 'imperfective' : 'perfective'}</div>`, ans: D.verbs[c.vb.p].i, ruAns: true, say: c.vb.i }; }
  if (c.t === 'c' && want !== 'listen' && !dirOverride && c.vb.np.some(Boolean) && (want === 'type' || Math.random() < .6)) c = formOf(c);
  if (c.t === 'f') return { base: card, fc: c, kind: 'form', show: 'form', label: want === 'type' ? 'Type the right form' : 'Which form fits?', promptHtml: `<div class="q-main ru">${PRON[c.i]} …</div><div class="q-sub"><b class="ru" style="color:var(--card-ink)">${ruH(c.vb.i)}</b> · ${tense(c)} · ${esc(c.en)}</div>`, ans: c.f, ruAns: true, say: PSAY[c.i] + ' ' + c.f };
  const dir = dirOverride || (want === 'listen' ? (S.listenBy === 'type' ? 'en' : 'ru') : want === 'type' ? (S.typeDir === 'follow' ? curDir(c) : S.typeDir === 'ru' ? 'ru' : 'en') : curDir(c)), R = ruOf(c);
  return dir === 'ru' ? { base: card, card: c, kind: 'v', show: 'ru', label: c.t === 'v' && !c.o && c.n && homOf(c).length ? 'What does this mean? · ' + lessonName(c.n) : 'What does this mean?', promptHtml: `<div class="q-main ru${longCls(R, 20, 40) ? ' sm' : ''}">${ruH(R)}</div>`, ans: c.en, ruAns: false, say: R }
    : { base: card, card: c, kind: 'v', show: 'en', label: 'How do you say it in Russian?', promptHtml: `<div class="q-main en${c.en.length > 40 ? ' sm' : ''}">${esc(c.en)}</div>`, ans: R, ruAns: true, say: R };
}
export function mcOptions(q, n) {
  // Aspect partner: wrong options of the right aspect that share the root (написа́ть beside записа́ть, переписа́ть), so the root alone does not give it away; then the lesson's own verbs.
  if (q.kind === 'pair') { const a = D.verbs[q.card.vb.p].a, root = w => { let b = 0; for (const x of [q.card.inf, q.card.vb.p]) b = Math.max(b, lcsub(plain(w), plain(x))); return b; }, o = shuffle(Object.keys(D.verbs).filter(k => D.verbs[k].a === a && k !== q.card.vb.p && k !== q.card.inf && !(verbHome[k] > Math.max(+q.card.n || 0, +S.cur || 0)))).map(k => [k, Math.min(root(k), 5), verbHome[k] === q.card.n ? 1 : 0]).sort((x, y) => y[1] - x[1] || y[2] - x[2]).slice(0, n - 1).map(x => D.verbs[x[0]].i); return shuffle([q.ans, ...o]); }
  if (q.kind === 'form') { const vb = q.fc.vb; let o = [...new Set(vb.np.filter(f => f && f !== q.ans))]; if (o.length < n - 1) o = o.concat(vb.pa.filter(f => f && !o.includes(f) && f !== q.ans)); return shuffle([q.ans, ...shuffle(o).slice(0, n - 1)]); }
  const ds = distract(q.card, n - 1, q.ruAns ? 'ru' : 'en'), txt = x => q.ruAns ? ruOf(x) : x.en; q.oc = { [q.ans]: q.card }; for (const x of ds) q.oc[txt(x)] ??= x;      // q.oc: the card behind each option, so a mix-up is filed against the card picked
  return shuffle([q.ans, ...ds.map(txt)]);
}
export const qCard = (q, extra = '') => `<div class="qcard"><div class="qlabel">${esc(q.label)}</div>${q.promptHtml}${q.show === 'ru' ? `<div class="cbtns"><button data-act="say" data-say="${esc(q.say)}" aria-label="Listen">${ic('speaker')}</button></div>` : ''}${extra}</div>`;
export function sealFx(ok) { const h = $('.qcard', sbody); if (!h) return; const o = h.querySelector('.qseal'); o && o.remove(); const e = document.createElement('i'); e.className = 'qseal ' + (ok ? 'ok' : 'no'); e.innerHTML = ic(ok ? 'check' : 'x'); h.append(e); }
export function afterAnswer(q, ok, o = {}) {
  // A pick among options is lighter evidence than a typed answer; the aspect-partner question says nothing about the conjugation card's own schedule.
  const s = SES, c = q.base; record(c, ok ? (o.hard ? 2 : 3) : 1, { srs: s.opts.noSrs || q.kind === 'pair' ? false : o.srs ?? (MODES[s.mode].noSrs ? false : 'practice'), light: !!q.opts && !o.typed, typed: o.typed, form: q.kind === 'form' || q.kind === 'table', xp: ok ? (o.xp ?? 8) : 2, silent: o.silent, stat: o.stat });
  // The word is spoken after the answer sound, not under it.
  if (!o.silent) { sealFx(ok); sfx(ok ? 'good' : 'wrong', s.combo); hap(ok ? 'light' : 'bad'); react(ok); const word = S.musicMode ? null : S.autoSpeak && q.ruAns && q.say ? {} : !ok && s.mode === 'listen' && q.say ? { force: true } : null; if (word) { if (S.sfx && S.sfxAnswer) { const q0 = q; setTimeout(() => { if (SES === s && s.cur === q0 && !s.fin) speak(q.say, word); }, 380); } else speak(q.say, word); } srSay(ok ? 'Right.' : 'Not quite. The answer: ' + plain(q.ans || '')); }
  s.tries[c.id] = (s.tries[c.id] || 0) + 1; const rq = !ok && !s.opts.priorCheck && S.requeue && s.tries[c.id] < 4 && !MODES[s.mode].noRequeue;
  const go = () => { if (SES !== s || s.cur !== q || s.fin) return; s.go = null; advance(c, rq); };      // not after the summary is up
  if (o.silent) { s.timer = setTimeout(go, 220); return; }
  if (ok && S.autoAdv && !o.stay) { s.timer = setTimeout(go, S.advMs); sfoot.innerHTML = ''; }
  else {
    const back = S.undo && ['learn', 'listen', 'write'].includes(s.mode) ? `<button class="btn s fcback" data-act="undo" aria-label="Take this answer back">${ic('undo')}<span>Back</span></button>` : '';      // a slip of the thumb can be taken back
    s.go = go; sfoot.innerHTML = `<div class="frow">${back}${o.override && !ok ? '<button class="btn s" data-act="override">I was right</button>' : ''}<button class="btn p" data-act="cont">Continue</button></div>`;
    try { $('[data-act=cont]', sfoot).focus({ preventScroll: true }); } catch (e) { }
  }
}
// One live region in the session screen, so a screen reader hears each result.
function srSay(t) { try { srSay1(t); } catch (e) { } }
function srSay1(t) { let e = $('#sesLive'); if (!e) { e = document.createElement('div'); e.id = 'sesLive'; e.setAttribute('role', 'status'); e.setAttribute('aria-live', 'polite'); e.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap'; const h = $('#ses'); if (!h || !h.append) return; h.append(e); } e.textContent = ''; setTimeout(() => { e.textContent = t; }, 30); }
export function pick(i) {
  const s = SES, q = s.cur; if (s.fin || !q || q.done || q.unheard || !q.opts || !Number.isInteger(i) || i<0 || i>=q.opts.length) return;
  q.done = true; q.you = q.opts[i]; const ok = q.opts[i] === q.ans; if (!ok && q.oc) q.other = q.oc[q.opts[i]]; if (q.onPick) return q.onPick(i, ok);
  const t = s.mode === 'test';
  $$('.opt', sbody).forEach((b, k) => {
    const cl = q.opts[k] === q.ans ? (t ? (k === i ? '' : 'dim') : 'ok') : k === i ? (t ? '' : 'no') : 'dim'; cl && b.classList.add(cl); if (t && k === i) b.style.borderColor = 'var(--acc)';
    // after a pick: what the right and the picked option mean (the ✓ and ✕ marks come from app.css)
    if (!t && (cl === 'ok' || cl === 'no')) { const x = q.oc && q.oc[q.opts[k]], g = x && (q.ruAns ? x.en : ruOf(x)), sp = b.querySelector && b.querySelector('span'); if (g && sp) sp.insertAdjacentHTML('beforeend', `<small class="${q.ruAns ? '' : 'ru'}" style="display:block;opacity:.75;font-size:.8em;margin-top:2px">${q.ruAns ? esc(g) : ruH(g)}</small>`); b.setAttribute('aria-label', (cl === 'ok' ? 'Right answer: ' : 'Your pick, not right: ') + (b.textContent || '')); }
  });
  if (t) { s.ans[s.pos] = { q, ok, you: q.opts[i] }; return afterAnswer(q, ok, { silent: true }); }
  if (s.mode === 'listen') $('#lrev') && ($('#lrev').innerHTML = `<div class="q-main ru sm" style="margin-top:10px">${ruH(q.say)}</div>`);
  else if (q.say && q.show !== 'ru') { const qc = $('.qcard', sbody); if (qc && qc.querySelector && !qc.querySelector('[data-act=say]')) qc.insertAdjacentHTML('beforeend', `<div class="cbtns"><button data-act="say" data-say="${esc(q.say)}" aria-label="Listen">${ic('speaker')}</button></div>`); }      // the Russian can be heard in either direction once answered
  afterAnswer(q, ok, { stat: q.stat });
}
export const optsHtml = q => `<div class="opts">${q.opts.map((o, i) => `<button class="opt${q.ruAns ? ' ru' : ''}" data-act="pick" data-i="${i}"><kbd>${i + 1}</kbd><span>${q.ruAns ? ruH(o) : esc(o)}</span></button>`).join('')}</div>`;
MODES.learn = { show(c) { const s = SES, q = s.cur = makeQ(c, 'mc', s.opts.direction);
  if (s.opts.priorCheck) q.label = 'Earlier lessons · ' + lessonShort(c.n) + ' · Pick the meaning';
  q.opts = mcOptions(q, S.mcN); sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = DUNNO; if (S.autoSpeak && q.show === 'ru') speak(q.say); } };
// 'Don’t know' instead of a guess among the options: a miss, with no option taken for a mix-up.
const DUNNO = '<div class="frow"><button class="btn s" data-sact="dunno">Don’t know</button></div>';
export function dunno() {
  const s = SES, q = s && s.cur; if (!s || s.fin || !q || q.done || q.unheard || !q.opts || q.onPick || s.mode === 'test') return;
  q.done = true; q.you = ''; $$('.opt', sbody).forEach((b, k) => b.classList.add(q.opts[k] === q.ans ? 'ok' : 'dim'));
  if (s.mode === 'listen' && $('#lrev')) $('#lrev').innerHTML = `<div class="q-main ru sm" style="margin-top:10px">${ruH(q.say)}</div>`;
  afterAnswer(q, false, { stat: q.stat });
}

// ----- typing
// English is compared in one spelling: '18' and 'eighteen', '7th' and 'seventh', 'what's' and 'what is', 'O.K.' and 'OK', 'smth.' and 'something'.
const EN_N = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), EN_T = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const EN_O = { first: 1, second: 2, third: 3, fifth: 5, eighth: 8, ninth: 9, twelfth: 12 }, ordS = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const enNum = w => { w = w.toLowerCase(); if (EN_O[w]) return ordS(EN_O[w]); if (w.endsWith('ieth') && EN_T[w.slice(0, -4) + 'y']) return ordS(EN_T[w.slice(0, -4) + 'y']); if (w.endsWith('th') && EN_N.includes(w.slice(0, -2))) return ordS(EN_N.indexOf(w.slice(0, -2))); const i = EN_N.indexOf(w); return i >= 0 ? String(i) : EN_T[w] != null ? String(EN_T[w]) : w === 'hundred' ? '100' : w === 'thousand' ? '1000' : null; };
const EN_CONTR = [[/\b(can)['’]?t\b|\b(can)not\b/gi, 'can not'], [/\bwon['’]?t\b/gi, 'will not'], [/\b(do|does|did|is|are|was|were|could|would|should|have|has|had|must|need)n['’]?t\b/gi, '$1 not'], [/\b(\w+)n['’]t\b/gi, '$1 not'],
  [/\bi['’]?m\b/gi, 'i am'], [/\b(you|we|they)['’]re\b|\b(you|they)re\b/gi, (m, a, b) => (a || b) + ' are'], [/\b(it|that|what|he|she|there|here|who|where|how)['’]s\b|\b(that|what|there|here|where)s\b/gi, (m, a, b) => (a || b) + ' is'], [/\blet['’]s\b/gi, 'let us'],
  [/\b(\w+)['’]ve\b/gi, '$1 have'], [/\b(\w+)['’]ll\b/gi, '$1 will'], [/\b(i|you|he|she|we|they)['’]d\b/gi, '$1 would'], [/\b(smth|sth)\b\.?/gi, 'something'], [/\b(smb|smbd|sb)\b\.?/gi, 'somebody'], [/\bokay\b/gi, 'ok']];
// British spellings count as the American ones the glosses use.
const EN_BR = { colour: 'color', favourite: 'favorite', honour: 'honor', neighbour: 'neighbor', behaviour: 'behavior', labour: 'labor', harbour: 'harbor', flavour: 'flavor', humour: 'humor', rumour: 'rumor', grey: 'gray', theatre: 'theater', centre: 'center', metre: 'meter', litre: 'liter', programme: 'program', travelled: 'traveled', travelling: 'traveling', traveller: 'traveler', cheque: 'check', jewellery: 'jewelry', aeroplane: 'airplane', defence: 'defense', licence: 'license', offence: 'offense', practise: 'practice', organise: 'organize', realise: 'realize', recognise: 'recognize', apologise: 'apologize', pyjamas: 'pajamas', tyre: 'tire', plough: 'plow', mum: 'mom', maths: 'math' };
const EN_BR_RE = new RegExp('\\b(' + Object.keys(EN_BR).join('|') + ')(s?)\\b', 'gi');
// nums false: number words stay words, so a slip in 'sevneth' can still be measured against 'seventh'.
const enNorm = (s, nums = true) => { for (const [re, to] of EN_CONTR) s = s.replace(re, to); s = s.replace(EN_BR_RE, (m, w, p) => EN_BR[w.toLowerCase()] + p); if (!nums) return s; return s.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\s-](one|two|three|four|five|six|seven|eight|nine|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)\b/gi, (m, t, u) => { const a = EN_T[t.toLowerCase()], b = enNum(u); return /\D/.test(b) ? ordS(a + parseInt(b)) : String(a + +b); }).replace(/\b[a-z]+\b/gi, w => enNum(w) ?? w); };
// keepYo: compare ё as written (a class test asks for the spelling). words: English number words are not turned into digits.
export function normA(s, isRu, keepPar, keepYo, words) {
  const osk = isRu && S.kbd;      // the first layout uses lowercase letters: they cannot count against an answer typed there
  s = plain(s); if (S.ignoreCase || osk) s = s.toLowerCase(); s = keepPar ? s.replace(/[()\[\]]/g, ' ') : s.replace(/\([^)]*\)|\[[^\]]*\]/g, ' '); if (isRu) s = s.replace(NOTE, ' ');
  s = s.replace(/(^|[^\p{L}])((?:\p{L}\.){2,})/gu, (m, a, b) => a + b.replace(/\./g, '')); if (!isRu) s = enNorm(s, !words);      // U.S.A., Ф.И.О.
  if (S.ignorePunct || osk) s = s.replace(/[.,!?…:;«»"“”'’—–]/g, ' ').replace(/\s-\s/g, ' '); if (isRu && S.yoEqual && !keepYo) s = s.replace(/ё/g, 'е').replace(/Ё/g, 'Е');
  s = s.replace(/\s+/g, ' ').trim(); if (!isRu) s = s.replace(/^(to|a|an|the) /i, ''); return s;
}
// The course writes several answers in one entry. forms() spells out every answer it stands for:
//   «краси́вый, -ая, -ое, -ые» the word and its endings · «брать / взять в плен» a slash between the words that differ, the rest shared ·
//   «Извини́(те)!» an optional ending · «в (во)», «Вам (тебе́) та́кже», «2 (два) часа́» a word said in place of the one before ·
//   «(Э́то) пра́вда.» an optional word · «вое́нно-возду́шные си́лы (ВВС)» an abbreviation · «кру́глые су́тки (= круглосу́точно)» an equivalent.
// English: «country(side)», «he / it has», «(This is / That is) true.», «1) Excuse me! Pardon me!; 2) Sorry!». The first form is the plain headword.
const PRONS = new Set('я меня мне мной ты тебя тебе тобой он его ему им нем него нему ним она ее ей ею нее ней оно мы нас нам нами вы вас вам вами они их ими них мой моя мое мои твой твоя твое твои ваш ваша ваше ваши наш наша наше наши i me my you your he him his she her it its we us our they them their'.split(' '));
const NUMW = /^(\d+|один|одна|одно|два|две|три|четыре|пять|шесть|семь|восемь|девять|десять|\S+дцать|сорок|девяносто|сто|\S+сти|\S+ста|\S+сот)$/, INF = /(ть|ти|чь)(ся|сь)?$/, ADJ = /(ый|ий|ой|ая|яя|ое|ее|ые|ие)$/;
const lw = w => norm(String(w).replace(/\([^)]*\)|\[[^\]]*\]/g, '')).replace(/[^\p{L}\d]/gu, ''), cpre = (a, b) => { let k = 0; while (k < a.length && a[k] === b[k]) k++; return k; };
const abbr = w => { const t = plain(w).replace(/[.\s\/]/g, ''); return t.length >= 2 && t.length <= 6 && /^[A-ZА-ЯЁ]+$/.test(t) ? t.toLowerCase() : ''; };
// x said in place of w: «в / во», «вам / тебе», «2 / два», «брать / взять», «жаль / жалко», «смертник / террорист-смертник»; not «Как (ваш)», «Покажите (пожалуйста)».
const swaps = (w, x) => { w = lw(w); x = lw(x); if (!w || !x || w === x) return false; if ((PRONS.has(w) && PRONS.has(x)) || (NUMW.test(w) && NUMW.test(x)) || (INF.test(w) && INF.test(x))) return true; const k = cpre(w, x); return k >= 3 || (k >= 1 && Math.abs(w.length - x.length) <= 1) || (w.length >= 3 && x.includes(w)); };
const stem = (x, ws) => { x = lw(x); return x.length >= 4 && ws.some(w => { w = lw(w); return (w.length >= 3 && x.includes(w)) || cpre(x, w) >= 4; }); };
// Split outside brackets only.
function splitTop(s, re) {
  const out = []; let d = 0, last = 0; const dep = []; for (let i = 0; i < s.length; i++) { if ('(['.includes(s[i])) d++; dep[i] = d; if (')]'.includes(s[i]) && d) d--; }
  re.lastIndex = 0; let m; while ((m = re.exec(s))) { if (!m[0].length) { re.lastIndex++; continue; } if (!dep[m.index]) { out.push(s.slice(last, m.index)); last = m.index + m[0].length; } }
  out.push(s.slice(last)); return out;
}
// Words and bracketed groups; sp: a space before it.
function toks(s) {
  const out = []; let i = 0, sp = true;
  while (i < s.length) {
    const ch = s[i]; if (/\s/.test(ch)) { sp = true; i++; continue; }
    if (ch === '(' || ch === '[') { const cl = ch === '(' ? ')' : ']'; let d = 0, j = i; for (; j < s.length; j++) { if (s[j] === ch) d++; else if (s[j] === cl && !--d) break; } out.push({ g: s.slice(i + 1, j), sp }); i = j + 1; sp = false; continue; }
    let j = i; while (j < s.length && !/[\s(\[]/.test(s[j])) j++; out.push({ w: s.slice(i, j), sp }); i = j; sp = false;
  }
  return out;
}
const hasW = x => /[\p{L}\d]/u.test(x.replace(/\([^)]*\)|\[[^\]]*\]/g, ''));
const units = p => { const out = []; for (const x of splitTop(p, /\s+/g).filter(Boolean)) { if (out.length && !hasW(x)) out[out.length - 1] += ' ' + x; else out.push(x); } return out; };      // a group goes with the word before it; one at the start is a word of its own
// «брать / взять в плен»: the words either side of the slash are the choice, the rest is shared. Sides of a sentence each («Осторо́жно! / Бу́дьте осторо́жны!»),
// a side that is a whole other word for the thing («овся́ная ка́ша / овся́нка»), or sides of the same length stay whole answers.
function sides(s, isRu) {
  const P = splitTop(s, /\s*\/\s*|\s+[–-]\s+/g).map(p => p.trim()).filter(Boolean); if (P.length < 2) return P;
  const U = P.map(units); if (U.every(u => u.length === U[0].length) || P.slice(0, -1).some(p => /[.!?…]$/.test(p))) return P;
  const head = U[0].slice(0, -1), tail = U[U.length - 1].slice(1), slot = [U[0][U[0].length - 1], ...U.slice(1, -1).map(u => u.join(' ')), U[U.length - 1][0]];
  if (slot.some(x => stem(x, head.concat(tail))) || (isRu && new Set(slot.map(x => ADJ.test(lw(x)))).size > 1)) return P;
  if (!isRu && slot.some((x, i) => slot.some((y, j) => i !== j && lw(y).length >= 3 && lw(x).length > lw(y).length && lw(x).startsWith(lw(y))))) return P;      // «hometown / home state»: one word for two
  return slot.map(x => [...head, x, ...tail].join(' '));
}
// Spell out the bracketed groups of one answer.
function expand(s, isRu) {
  const T = toks(s), whole = []; let V = [[]];
  const lastW = v => { for (let i = v.length - 1; i >= 0; i--) if (hasW(v[i][0])) return i; return -1; };
  for (let k = 0; k < T.length; k++) {
    const t = T[k]; if (t.w != null) { V = V.map(v => v.concat([[t.w, t.sp]])); continue; }
    const g = t.g.trim(), nx = T[k + 1]; if (!g || /^[-–]/.test(g)) continue;      // «(-а)»: a genitive ending, not an answer
    if (/^=/.test(g)) { whole.push(g.slice(1).trim()); continue; }
    if (!t.sp && V.some(v => v.length && /\p{L}$/u.test(v[v.length - 1][0]))) { V = V.flatMap(v => { const i = v.length - 1; return i < 0 ? [v] : [v, v.slice(0, i).concat([[v[i][0] + g, v[i][1]]])]; }); continue; }      // «Извини́(те)», «country(side)»
    if (nx && nx.w != null && !nx.sp && /^\p{L}/u.test(nx.w)) { V = V.flatMap(v => [v.concat([[nx.w, t.sp]]), v.concat([[g + nx.w, t.sp]])]); k++; continue; }      // «(авто)запра́вка»
    const items = g.split(/\s*[,\/;]\s*|\s+[–-]\s+|\s+or\s+|\s*(?:…|\.\.\.)\s*/).map(x => x.trim()).filter(x => hasW(x) && !/^(etc|и т\.? ?д)\.?$/i.test(x)), ab = abbr(g);
    V = V.flatMap(v => {
      const out = [v], i = lastW(v), w = i >= 0 ? v[i][0] : '';
      if (ab) {      // «вое́нно-возду́шные си́лы (ВВС)» stands for the words before it, «бронетранспортёр (БТР)» for the whole
        let n = 0, j = v.length; while (j > 0 && n < ab.length) { j--; n += v[j][0].split('-').filter(hasW).length; }
        const ini = v.slice(j).map(x => x[0]).join(' ').split(/[\s-]+/).filter(hasW).map(x => lw(x)[0]).join('');
        if (n === ab.length && ini === ab) out.push(v.slice(0, j).concat([[g, j < v.length ? v[j][1] : true]])); else whole.push(g); return out;
      }
      if (i >= 0 && abbr(w)) { out.push(v.slice(0, i).concat([[g, v[i][1]]], v.slice(i + 1))); return out; }      // «ЧП (чрезвыча́йное происше́ствие)»
      const sw = x => { if (isRu) return i >= 0 && swaps(w, x) ? v.slice(0, i).concat([[x, v[i][1]]], v.slice(i + 1)) : null;
        const xs = x.split(' '), n = xs.length, ws = v.slice(-n).map(y => lw(y[0])); if (n > 3 || v.length < n || ws.some((y, j) => !y)) return null;      // English: «He is (she is / I am)», «2 (3, 4) years», «his (her)»
        const rel = (a, b) => (PRONS.has(a) && PRONS.has(b)) || (/^\d+$/.test(a) && /^\d+$/.test(enNorm(b)));
        return xs.every((y, j) => { const a = ws[j], b = lw(y); return a === b || rel(a, b) || (['is', 'am', 'are', 'was', 'were', 'do', 'does'].includes(a) && ['is', 'am', 'are', 'was', 'were', 'do', 'does'].includes(b)); }) && xs.some((y, j) => rel(ws[j], lw(y))) ? v.slice(0, v.length - n).concat([[x, v[v.length - n][1]]]) : null; };
      const sub = items.length ? items.map(sw) : [];
      if (sub.length && sub.every(Boolean)) { if (items.length === 1 && lw(w).length >= 3 && lw(g).includes(lw(w))) whole.push(g); return out.concat(sub); }      // «социа́льная сеть (со́цсе́ть)» stands for the whole
      out.push(v.concat([[g, true]])); if (items.length > 1) for (const x of items) out.push(v.concat([[x, true]]));
      if (items.length === 1 && stem(g, v.map(y => y[0]))) whole.push(g);      // «зени́тка (зени́тное ору́дие)»
      return out;
    });
    if (V.length > 64) V = V.slice(0, 64);
  }
  return V.map(v => v.map((x, i) => (i && x[1] ? ' ' : '') + x[0]).join('')).concat(whole);
}
// Russian number words for the digits in an entry: the on-screen keyboard has none, and «пять часов» is the same answer as «5 часов».
const RU_1 = ',один,два,три,четыре,пять,шесть,семь,восемь,девять,десять,одиннадцать,двенадцать,тринадцать,четырнадцать,пятнадцать,шестнадцать,семнадцать,восемнадцать,девятнадцать'.split(','), RU_10 = ',,двадцать,тридцать,сорок,пятьдесят,шестьдесят,семьдесят,восемьдесят,девяносто'.split(','), RU_100 = ',сто,двести,триста,четыреста,пятьсот,шестьсот,семьсот,восемьсот,девятьсот'.split(',');
const ruNum = n => n > 999 ? null : !n ? 'ноль' : [RU_100[Math.floor(n / 100)], n % 100 < 20 ? RU_1[n % 100] : RU_10[Math.floor(n % 100 / 10)] + ' ' + RU_1[n % 10]].join(' ').replace(/\s+/g, ' ').trim();
const ruDigits = f => { const w = f.replace(/\d+/g, d => ruNum(+d) ?? d); if (w === f) return []; const sub = (a, b) => w.replace(new RegExp('(?<!\\p{L})' + a + '(?!\\p{L})', 'gu'), b); return [w, sub('один', 'одна'), sub('один', 'одно'), sub('два', 'две')]; };
const SENT = /(?<=[!?…]|\p{L}{3}\.)\s+(?=[A-ZА-ЯЁ«"])/gu;
const FORMS = new Map();
export function forms(ans, isRu) {
  const key = (isRu ? 'r' : 'e') + ans; if (FORMS.has(key)) return FORMS.get(key);
  let s = plain(ans).replace(/\s+/g, ' ').trim();
  if (isRu) s = s.replace(/\s*(\([^()]*(?:\([^()]*\)[^()]*)*\)|\[[^\]]*\])/g, m => /[A-Za-z]/.test(m) ? ' ' : m).replace(NOTE, m => /[A-Za-z]/.test(m) ? ' ' : m).replace(/(^|\s)[+=](?=\s|$)/g, ' ');      // labels: «(m.)», «+ Gen.»
  s = s.replace(/(^|;\s*)\d\)\s*/g, '$1').replace(/\s+/g, ' ').trim();      // sense numbers «1) … ; 2) …»
  const out = [];
  for (let g of splitTop(s, /\s*;\s*/g)) {
    g = g.trim(); if (!g) continue; const cs = splitTop(g, /\s*,\s*/g).map(x => x.trim()).filter(Boolean); let ps = [g];
    if (isRu && cs.length > 1 && /^[а-яё-]+$/i.test(cs[0]) && cs.slice(1).every(x => /^-?[а-яё]{1,3}$/i.test(x))) ps = [cs[0], ...cs.slice(1).map(e => cs[0].slice(0, -2) + e.replace(/^-/, ''))];      // «но́вый, -ая, -ое, -ые»
    else if (isRu) { if (cs.length > 1 && cs.every(x => units(x).length === 1 && lw(x)[0] === lw(cs[0])[0])) ps = cs; }      // «мой, моя́, моё»
    else if (!/^[A-Z(].*[.!?…]$/.test(g)) ps = cs;      // an English list, but not the commas of a sentence («To you, too.»)
    for (const p of ps) for (const t of splitTop(p, SENT)) for (const o of isRu ? [t] : splitTop(t, /\s+or\s+/g)) for (const x of sides(o.trim(), isRu)) out.push(...expand(x, isRu));
  }
  if (!isRu) for (const f of out.slice()) { const b = f.replace(/\s*\b(smth|smb|smbd|sth|sb|something|somebody|someone)\b\.?/gi, ''); if (b !== f) out.push(b); }      // 'to lay smth.' → 'to lay'
  if (isRu) for (const f of out.slice()) if (/\d/.test(f)) out.push(...ruDigits(f));      // «5 часо́в» typed «пять часов»
  const r = [...new Set(out.map(x => x.replace(/\s+([,.!?…;:])/g, '$1').replace(/\s+/g, ' ').replace(/^[\s,;:–+-]+|[\s,;:–+-]+$/g, '').trim()).filter(hasW))];
  if (FORMS.size > 20000) FORMS.clear(); FORMS.set(key, r); return r;
}
export function alts(ans, isRu) { const a = new Set([normA(ans, isRu), normA(ans, isRu, true)]); for (const f of forms(ans, isRu)) a.add(normA(f, isRu)); a.delete(''); return [...a]; }
// The accepted form closest to what was typed: what 'You wrote' compares against, and what a hint continues.
export function closest(val, ans, isRu) { const v = normA(val, isRu), F = forms(ans, isRu); let best = F[0] || plain(ans), d = 1e9; if (v) for (const f of F) { const e = lev(v, normA(f, isRu), 1e9); if (e < d) { d = e; best = f; } } return best; }
// Several accepted answers typed together: «е́здить/е́хать», «отвечать, ответить», «house home».
function together(val, set, isRu) {
  const parts = val.split(/\s*[\/,;]\s*|\s+[–-]\s+/).map(x => normA(x, isRu)).filter(Boolean); if (parts.length > 1 && parts.every(x => set.has(x))) return true;
  const w = normA(val, isRu).split(' '), n = w.length; if (n < 2 || n > 12) return false; const best = Array(n + 1).fill(0); best[0] = 1;      // fewest pieces that cover the words, +1
  for (let i = 1; i <= n; i++) for (let j = 0; j < i; j++) if (best[j] && set.has(w.slice(j, i).join(' ')) && (!best[i] || best[j] + 1 < best[i])) best[i] = best[j] + 1;
  return best[n] > 2;
}
// A valid answer to another card must never win by edit distance.
let lookup;
function answerIndex() {
  const key=[S.ignoreCase,S.ignorePunct,S.yoEqual,S.kbd,cardVersion].join();
  if (lookup?.key!==key) lookup={key,words:[new Map(),new Map()],cards:Object.values(CARDS),pos:0};
  return lookup;
}
function indexNext(db) {
  const c=db.cards[db.pos++];
  const add=(side,word)=>{
    const prev=db.words[side].get(word);
    if (!prev || (prev.t!=='v' && c.t==='v')) db.words[side].set(word,c);
  };
  if (c.t!=='f') for (const w of alts(c.en,false)) add(0,w);
  for (const w of alts(c.t==='f'?c.f:ruOf(c),true)) add(1,w);
}
// The first card used to trigger a single several-hundred-ms scan. Build
// in small idle slices. A lookup before completion still checks every card.
export function warmAnswers() {
  if (typeof requestAnimationFrame!=='function' || !D) return;
  const db=answerIndex();
  if (db.queued || db.pos>=db.cards.length) return;
  db.queued=true;
  const enqueue=()=>typeof requestIdleCallback==='function' ? requestIdleCallback(fill,{timeout:150}) : setTimeout(fill,16);
  function fill() {
    if (db!==lookup || db!==answerIndex()) return warmAnswers();
    const stop=performance.now()+5;
    while (db.pos<db.cards.length && performance.now()<stop) indexNext(db);
    if (db.pos<db.cards.length) enqueue(); else db.queued=false;
  }
  enqueue();
}
function otherAnswer(v, ru) {
  if (!v) return null;
  const db=answerIndex(), found=db.words[+!!ru].get(v);
  if (found?.t==='v' || db.pos===db.cards.length) return found;
  // Only a cold lookup. The Russian answer expander can delete letters,
  // add endings already present in the prompt, or spell out digits.
  const letters=ru ? [...new Set(v.toLowerCase().replace(/ё/g,'е').match(/[а-я]/g)||[])] : [];
  let alt=found;
  for (let i=db.pos;i<db.cards.length;i++) {
    const c=db.cards[i];
    if (!ru && c.t==='f') continue;
    const raw=ru ? (c.t==='f'?c.f:ruOf(c)) : c.en;
    if (ru && letters.length && !/\d/.test(raw)) {
      const text=raw.toLowerCase().replace(/ё/g,'е');
      if (letters.some(l=>!text.includes(l))) continue;
    }
    if (!alts(raw,ru).includes(v)) continue;
    if (c.t==='v') return c;
    alt ||= c;
  }
  return alt;
}
export function checkTyped(val, ans, isRu, strict) {
  const v = normA(val, isRu), A = alts(ans, isRu), set = new Set(A);
  if (set.has(v)) return strict && isRu && S.yoEqual && /ё/i.test(val) && !yoRight(val, ans) ? { ok: false } : { ok: true };
  if (together(val, set, isRu)) return { ok: true };
  // a slip of a letter or two, but not another word: a plural ('expenses'), a Russian ending ('доску' for 'доска'), or the answer to another card ('sixty' for 'sixth').
  // English number words are also compared as words, so 'sevneth' is a slip for 'seventh'.
  if (!strict && (S.typo === 'all' || (S.typo === 'en' && !isRu))) {
    const P = A.map(a => [v, a]); if (!isRu) { const w = normA(val, false, false, false, true); for (const f of forms(ans, false)) P.push([w, normA(f, false, false, false, true)]); }
    for (const [x, a] of P) if (phraseSlip(x, a, isRu) && !otherAnswer(v, isRu)) return { ok: true, almost: true };
  }
  return { ok: false };
}
// 'Spelling counts': е may stand for ё, as Russian print does, but ё may not stand for е (всё for все).
const yoRight = (val, ans) => { const y = normA(val, true, false, true); return [ans, ...forms(ans, true)].some(f => { const a = normA(f, true, false, true); return a.length === y.length && [...y].every((ch, i) => ch === a[i] || (ch === 'е' && a[i] === 'ё')); }); };
// Other words the course gives for exactly the same English (как долго / сколько времени, надо / нужно): typing one of them is right.
let SYN = null;
export const synOf = c => { if (!c || !c.en) return []; if (SRC.or && c.o) return SRC.or.syn(c); if (!SYN) { SYN = new Map(); for (const x of Object.values(CARDS)) if (x.t === 'v') { const k = x.en.trim().toLowerCase(); SYN.has(k) ? SYN.get(k).push(x) : SYN.set(k, [x]); } } const me = plain(ruOf(c)); return (SYN.get(c.en.trim().toLowerCase()) || []).filter(x => x.id !== c.id && plain(ruOf(x)) !== me); };
const synCheck = (val, c, strict) => { for (const x of synOf(c)) { const t = checkTyped(val, ruOf(x), true, strict); if (t.ok) return { ok: true, almost: t.almost, syn: x }; } return null; };
// The same Russian taught again with another meaning (пол: floor, then gender): from the Russian side the learner cannot tell which card is asked,
// so the other card's meaning is right too.
let HOM = null, HOMN = -1;
// Prompt identity includes visible labels and ё, independent of learner input settings.
const homKey = c => plain(ruOf(c)).normalize('NFC').replace(/\s+/g,' ').trim();
export const homOf = c => { if (!c || c.t !== 'v' || c.o) return []; const n = cardVersion; if (!HOM || HOMN !== n) { HOM = new Map(); HOMN = n; for (const x of Object.values(CARDS)) if (x.t === 'v' && !x.o) { const k = homKey(x); HOM.has(k) ? HOM.get(k).push(x) : HOM.set(k, [x]); } } return (HOM.get(homKey(c)) || []).filter(x => x.id !== c.id && x.en !== c.en); };
const homCheck = (val, c, strict) => { for (const x of homOf(c)) { const t = checkTyped(val, x.en, false, strict); if (t.ok) return { ok: true, almost: t.almost, hom: x }; } return null; };
// The plain first answer of an entry: no labels, no ending list, no brackets («до + Gen.» → до, «но́вый, -ая» → новый).
export const primary = (ans, isRu) => forms(ans, isRu)[0] || plain(ans).trim();
// What a typed answer is compared with on screen: the accepted form nearest to it, without the 'to', article or end mark the learner left off.
export function diffTo(val, ans, isRu) {
  let f = closest(val, ans, isRu); const t = String(val || '').trim();
  if (!isRu && !/^(to|a|an|the)\s/i.test(t)) f = f.replace(/^(to|a|an|the)\s+/i, ''); if (!/[.!?…]$/.test(t)) f = f.replace(/\s*[.!?…]+$/, ''); return f;
}
// Typed in the other alphabet because the keyboard was not switched: that is not an answer, so nothing is graded.
export const wrongScript = (val, ans, isRu) => isRu ? /[a-z]/i.test(val) && !/[а-яё]/i.test(val) && !forms(ans, true).some(f => /[a-z]/i.test(f)) : /[а-яё]/i.test(val) && !/[a-z]/i.test(val);
function keyNote(inp, isRu) {
  const t = 'Switch to the ' + (isRu ? 'Russian' : 'English') + ' keyboard', r = $('#res', sbody); sfx('err'); hap('bad');
  if (r) r.innerHTML = `<div class="res al" role="status"><b>${t}</b><small>Nothing was graded. Type it again.</small></div>`; else toast(t, 'Nothing was graded', 'info');
  try { inp.style.animation = 'none'; void inp.offsetWidth; inp.style.animation = 'shake .35s'; inp.focus(); } catch (e) { }
}
// Mark which letters of what was typed differ from the answer (longest common subsequence).
export function diffHtml(you, ans) {
  const a = [...you], b = [...ans]; if (a.length > 70 || b.length > 70) return esc(you); const m = a.length, n = b.length, L = Array.from({ length: m + 1 }, () => new Uint8Array(n + 1));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) L[i][j] = a[i].toLowerCase() === b[j].toLowerCase() ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  let i = 0, j = 0, out = ''; while (i < m && j < n) { if (a[i].toLowerCase() === b[j].toLowerCase()) { out += esc(a[i]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out += `<del>${esc(a[i++])}</del>`; else { out += `<ins>${esc(b[j++])}</ins>`; } }
  while (i < m) out += `<del>${esc(a[i++])}</del>`; while (j < n) out += `<ins>${esc(b[j++])}</ins>`; return `<span class="diff">${out}</span>`;
}
export const kbdHtml = () => keypad('kb');
export const tinAttr = 'autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"';
export function showType(q, head) {
  const s = SES, osk = S.kbd && q.ruAns;
  if (osk || !$('#tin', sbody) || $('#tin').dataset.osk !== String(!!osk)) sbody.innerHTML = `<div id="wq"></div><input class="tin" id="tin" ${tinAttr} enterkeyhint="done" data-osk="${!!osk}" ${osk ? 'readonly inputmode="none"' : ''}><div id="res"></div>${osk ? kbdHtml() : ''}`;
  $('#wq').innerHTML = head; const inp = $('#tin'); inp.value = ''; inp.className = 'tin' + (q.ruAns ? ' ru' : ''); inp.lang = q.ruAns ? 'ru' : 'en'; inp.placeholder = q.ruAns ? 'по-русски' : 'in English'; inp.readOnly = !!osk; $('#res').innerHTML = ''; s.kin = inp;
  const test = s.mode === 'test';
  sfoot.innerHTML = `<div class="frow">${S.hints && !test ? `<button class="ibtn" data-act="hint" aria-label="Show a letter">${ic('bulb')}</button>` : ''}<button class="btn s" data-act="skip">${test ? 'Skip' : 'Don’t know'}</button><button class="btn p" data-act="check">${test ? 'Next' : 'Check'}</button></div>`;
  if (!osk) try { inp.focus({ preventScroll: true }); } catch (e) { }
}
export function checkWrite(giveUp) {
  const s = SES, q = s?.cur; if (!q || s.fin || q.done || q.unheard) return; if (q.check) return q.check(giveUp); if (q.kind === 'table') return checkTable(giveUp); const inp = $('#tin'); if (!inp) return; const val = inp.value;
  if (!giveUp && !val.trim()) { try { inp.focus(); } catch (e) { } return; }
  if (!giveUp && wrongScript(val, q.ans, q.ruAns)) return keyNote(inp, q.ruAns);
  const test = s.mode === 'test'; let r = giveUp ? { ok: false } : checkTyped(val, q.ans, q.ruAns, q.kind === 'form' || q.kind === 'case' || test);      // an ending is the whole point of a form drill: no typo allowance
  if (!r.ok && !giveUp && q.ruAns && q.kind === 'v' && q.show === 'en') r = synCheck(val, q.card, test) || r;
  if (!r.ok && !giveUp && !q.ruAns && q.kind === 'v' && q.card && q.card.alt && q.ans === q.card.en) r = checkTyped(val, q.card.alt, false, test);
  if (!r.ok && !giveUp && !q.ruAns && q.kind === 'v' && q.card && q.show === 'ru') r = homCheck(val, q.card, test) || r;      // a Dictionary word: any meaning it lists is right, not only the short one on the card
  // Hints that gave away more than a third of the word leave nothing recalled: that counts as a miss, not as a right answer.
  const shown = r.ok && q.hints > 0 && q.hints * 3 > (q.hintLen || 1); if (shown) r = { ok: false, shown: true };
  if (!test && r.almost && !q.spelling) {
    q.spelling = true;
    return retrySpelling(inp, $('#res'));
  }
  q.done = true;
  q.you = giveUp ? '' : val; q.almost = r.almost;
  if (test) { s.ans[s.pos] = { q, ok: r.ok, you: giveUp ? '' : val }; afterAnswer(q, r.ok, { silent: true, typed: true }); s.ans[s.pos].h = s.hist.at(-1); return; }
  $('.kbd',sbody)?.remove?.();
  inp.classList.add(r.ok ? (r.almost ? 'al' : 'ok') : 'no'); inp.readOnly = true; const corr = q.ruAns ? ruH(q.ans) : esc(q.ans), wrote = `<small>You wrote: ${diffHtml(val.trim(), diffTo(val, q.ans, q.ruAns))}</small>`;
  $('#res').innerHTML = r.ok ? (r.almost ? `<div class="res al"><b>Almost. Check the spelling</b><span class="ans${q.ruAns ? ' ru' : ''}">${r.syn ? ruH(ruOf(r.syn)) : corr}</span>${r.syn ? '' : wrote}</div>` : `<div class="res ok"><b class="ru">${q.hints ? 'Right, with a hint' : S.praise === false ? 'Right' : ruH(PRAISE[rnd(PRAISE.length)])}</b>${normA(val, q.ruAns) !== normA(q.ans, q.ruAns) || q.ruAns ? `<span class="ans${q.ruAns ? ' ru' : ''}">${corr}</span>` : ''}${r.syn ? '<small>Your word means the same. The card has this one.</small>' : ''}${r.hom ? `<small>That is right for the same word in ${r.hom.n >= 100 ? 'Unit ' + (r.hom.n - 100) : 'Lesson ' + r.hom.n} (“${esc(r.hom.en)}”). This card asks for this meaning.</small>` : ''}</div>`)
    : `<div class="res no"><b>${giveUp ? 'Here it is' : shown ? 'Revealed by the hints' : 'Not quite'}</b><span class="ans${q.ruAns ? ' ru' : ''}">${corr}</span>${giveUp || shown ? '' : wrote}</div>`;
  if (s.mode === 'listen' && $('#lrev')) $('#lrev').innerHTML = `<div class="q-sub">${esc(q.base.en)}</div>`;
  try { const rs = $('#res'); rs && rs.scrollIntoView && rs.scrollIntoView({ block: 'nearest' }); } catch (e) { }      // with the keyboard up, the result must not sit below the fold
  afterAnswer(q, r.ok, { typed: !q.hints, hard: q.hints > 0 || r.almost, xp: q.hints ? 6 : 12, override: !giveUp && !shown, stay: r.almost, stat: q.stat });
}
function writeTable(c) {
  const s = SES, vb = c.vb, osk = S.kbd; s.cur = { base: c, kind: 'table', say: vb.i };
  sbody.innerHTML = `<div class="qcard"><div class="qlabel">Conjugate · ${tense(c)}</div><div class="q-main ru">${ruH(vb.i)}</div><div class="q-sub">${esc(vb.en)} · ${aspName(vb.a)}</div></div>` +
    vb.np.map((f, i) => f ? `<div class="cjin"><label class="ru" for="cj${i}">${PRON[i]}</label><input class="tin ru cji" id="cj${i}" data-i="${i}" lang="ru" ${tinAttr} enterkeyhint="${i < 5 ? 'next' : 'done'}" ${osk ? 'readonly inputmode="none"' : ''}></div>` : '').join('') + (osk ? kbdHtml() : '');
  sfoot.innerHTML = `<div class="frow"><button class="btn s" data-act="skip">Don’t know</button><button class="btn p" data-act="check">Check</button></div>`; const f = $('.cji', sbody); s.kin = f; try { f && f.focus({ preventScroll: true }); } catch (e) { }
}
function checkTable(giveUp) {
  const s = SES, q = s.cur, vb = q.base.vb; let bad = 0; const cells = $$('.cji', sbody);
  if (!giveUp && cells.every(inp => !inp.value.trim())) { try { cells[0] && cells[0].focus(); } catch (e) { } return; }      // Check on an empty table is a stray tap, not an answer
  q.done = true;
  $('.kbd',sbody)?.remove?.();
  cells.forEach(inp => { const f = vb.np[+inp.dataset.i], ok = !giveUp && normA(inp.value, true) === normA(f, true); inp.classList.add(ok ? 'ok' : 'no'); inp.readOnly = true; if (!ok) { bad++; inp.parentNode.insertAdjacentHTML('beforeend', `<div class="fix ru">${ruH(f)}</div>`); } });
  if (s.mode === 'test') s.ans[s.pos] = { q, ok: !bad, you: '' };
  afterAnswer(q, !bad && !giveUp, { typed: true, xp: 20, stay: bad > 0 });      // one wrong form is a wrong table: the red cell and a green seal would say two things
}
MODES.write = { show(c) { const s = SES; if (c.t === 'c' && c.vb.np.filter(Boolean).length > 2) return writeTable(c); const q = s.cur = makeQ(c, 'type', s.opts.direction); q.hints = 0; showType(q, qCard(q)); } };
// A hint keeps what is typed correctly so far and adds the next letter of the accepted form nearest to it (no labels, no leading 'to').
export function hint() {
  const s = SES, q = s.cur, inp = $('#tin'); if (!q || q.done || q.unheard || q.kind === 'table' || !q.ans || !inp) return;
  let p = closest(inp.value, q.ans, q.ruAns); if (!q.ruAns) p = p.replace(/^(to|a|an|the)\s+/i, '');
  const t = inp.value; let k = 0; while (k < t.length && k < p.length && norm(t[k]) === norm(p[k])) k++;
  if (k >= p.length) { sfx('err'); return; } q.hints = (q.hints || 0) + 1; q.hintLen = [...p].length; inp.value = p.slice(0, k + 1); sfx('tap'); try { S.kbd && q.ruAns || inp.focus(); } catch (e) { }
}
export function kbPress(k) {
  const s=SES;
  if (!s || s.cur?.done) return;
  enterKey(s.kin?.isConnected ? s.kin : $('#tin'),k);
}

// ----- listen
MODES.listen = {
  // Flashcard audio works without an installed voice. A missing download
  // is handled by playPrompt before any answer can be graded.
  filter: c => !noRuVoice() || S.native && hasWordAudio(sayOf(c)),
  get need() { return noRuVoice() ? 'No Russian voice on this device, and no recordings for these words' : undefined; },
  show(c) {
    const s = SES, q = s.cur = makeQ(c, 'listen'), byType = !s.opts.skill && S.listenBy === 'type', nov = noRuVoice() && !hasWordAudio(q.say);
    const head = `<div class="qcard"><div class="qlabel">${byType ? 'Type what you hear' : 'Listen and choose the meaning'}</div><button class="lbig" data-act="promptPlay" data-say="${esc(q.say)}" data-force="1" aria-label="Play again">${ic('speaker')}</button><div><button class="chip" data-act="promptPlay" data-say="${esc(q.say)}" data-rate=".6" data-force="1">Slower</button></div>${nov ? '<p class="note">No Russian voice was found on this device. Add one in Settings → Accessibility → Spoken Content → Voices.</p>' : ''}<p class="sound-status" role="status" id="soundStatus"></p><div id="lrev"></div></div>`;
    if (byType) { q.label = ''; q.show = 'audio'; showType(q, head); } else { q.ruAns = false; q.ans = c.en; q.opts = mcOptions(q, S.mcN); sbody.innerHTML = head + optsHtml(q); sfoot.innerHTML = DUNNO; }
    playPrompt(s,q);
  }
};

// ----- match
const mtxt = c => c.t === 'f' ? [`${PRON[c.i]} · ${ruH(c.vb.i)}`, ruH(c.f), true] : [ruH(ruOf(c)), esc(c.en), false];
const longTile = c => plain(ruOf(c)).length > 26 || (c.en || '').length > 34;
// A tile's text as the learner read it, for the notebook: a verb form's tiles are the pronoun with the verb, and the form.
const mplain = (c, side) => c.t === 'f' ? (side ? c.f : PRON[c.i] + ' · ' + c.vb.i) : side ? c.en : ruOf(c);
// 'Speak Russian automatically' reads a Russian word tile when it is picked.
const mSay = t => { if (S.autoSpeak && !t.side && t.c.t !== 'f') speak(sayOf(t.c)); };
MODES.match = {
  endless: true, ownTimer: true, start() { SES.mi = 0; SES.boards = 0; }, show() {
    // Short entries fill a board; long ones join too, two a board at most, so the long phrases of later lessons are not left out.
    // No two tiles may read the same: not the same Russian, not the same English.
    const s = SES, n = S.matchPairs, pk = [], seen = new Set(); let k = 0, nl = 0;
    for (; k < s.q.length && pk.length < n; k++) { const c = s.q[(s.mi + k) % s.q.length], r = plain(ruOf(c)), L = longTile(c); if (seen.has(r) || seen.has('e' + c.en) || (L && nl >= 2)) continue; if (L) nl++; seen.add(r); seen.add('e' + c.en); pk.push(c); }
    s.mi = (s.mi + Math.max(k, 1)) % Math.max(1, s.q.length); const tiles = shuffle(pk.flatMap((c, k) => [{ k, side: 0, c }, { k, side: 1, c }]));
    s.m = { tiles, sel: null, left: pk.length, t0: Date.now(), pen: 0, miss: 0, n: pk.length, bad: [] }; s.total = pk.length; s.cleared = 0; updHead();
    sbody.innerHTML = `<div class="timer" id="mtime">0:00</div><div class="mgrid">${tiles.map((t, i) => { const x = mtxt(t.c); return `<button class="mt${t.side === 0 || x[2] ? ' ru' : ''}" data-act="mt" data-i="${i}" style="animation-delay:${i * 18}ms">${x[t.side]}</button>`; }).join('')}</div>`; sfoot.innerHTML = '';
    clearInterval(s.iv); s.iv = setInterval(() => { const e = $('#mtime'); if (e && SES === s && !s.held0) e.textContent = fmtSec((Date.now() - s.m.t0) / 1000 + s.m.pen); }, 250);
  }
};
export function matchTap(i) {
  const s = SES, m = s.m, el = $$('.mt', sbody); if (!m || !m.tiles[i] || m.tiles[i].done || (m.busy && m.busy.has(i))) return;
  if (m.sel === i) { el[i].classList.remove('sel'); m.sel = null; return; } if (m.sel == null) { m.sel = i; el[i].classList.add('sel'); sfx('tap'); hap(); mSay(m.tiles[i]); return; }
  const a = m.sel, ta = m.tiles[a], tb = m.tiles[i];
  if (ta.side === tb.side) { el[a].classList.remove('sel'); m.sel = i; el[i].classList.add('sel'); sfx('tap'); hap(); mSay(tb); return; }      // another tile on the same side is a change of mind, not a mismatch
  m.sel = null; el[a].classList.remove('sel'); const ok = ta.k === tb.k;
  // The last pair of a board is found by elimination and says nothing. A mismatch among twelve tiles is mostly a slip, so it is not filed as a word pair.
  if (!(ok && m.left === 1)) track(ta.c, ta.c.t === 'v' ? 'read' : 'use', ok, { other: null, context: 'Match', you: mplain(tb.c, tb.side), expected: mplain(ta.c, tb.side) });
  tally(ok);
  if (ok) {
    ta.done = tb.done = true; el[a].classList.add('ok'); el[i].classList.add('ok'); m.left--; s.cleared++; s.right++; s.combo++; s.best = Math.max(s.best, s.combo); sfx('pop'); hap(); sparkAt(el[i], 8); pulse(.4);
    s.xp += addXP(4); save(); updHead();
    if (!m.left) {
      clearInterval(s.iv); const t = (Date.now() - m.t0) / 1000 + m.pen, key = 'm' + m.n, best = META.best[key], rec = best == null || t < best; if (rec) META.best[key] = +t.toFixed(1); if (t < 30 && m.n >= 6) META.tot.matchFast = 1; s.boards++;
      const fin = questEvent('match'); save(); announce(checkAch(false)); if (fin.length) toast('Quest complete', fin.join(' · '), 'target');
      setTimeout(() => {
        if (SES !== s) return; sfx('done'); if (rec) confetti(110); const redoN = [...s.missed.values()].filter(c => CARDS[c.id]).length;
        const bad = m.bad.length ? `<div class="missed"><h2 class="sec"><span>Mixed up on this board</span></h2><div class="grp">${m.bad.slice(0, 12).map(([x, y]) => `<button class="crow" data-act="card" data-id="${esc(x.id)}"><i class="dot"></i><span><b class="ru">${ruH(ruOf(x))}</b><small>${esc(x.en)} · not “${esc(y.en)}” (${ruH(ruOf(y))})</small></span></button>`).join('')}</div></div>` : '';
        sbody.innerHTML = `<div class="sum"><h2>${rec ? 'New best time' : 'Board cleared'}</h2><div class="score">${fmtSec(t)}</div><p style="margin-top:8px">${m.miss ? m.miss + ' mismatch' + (m.miss > 1 ? 'es' : '') + ' (+1 s each)' : 'No mismatches'} · best ${fmtSec(META.best[key])}</p>${bad}</div>`;
        sfoot.innerHTML = `<div class="frow" style="flex-wrap:wrap">${redoN ? `<button class="btn s" data-act="redo">Redo ${redoN} missed</button>` : ''}<button class="btn s" data-act="quit">Done</button><button class="btn p" data-act="again">Next board</button></div>`;
      }, 450);
    }
  } else {
    m.miss++; m.pen += 1; s.wrong++; s.combo = 0; s.missed.set(ta.c.id, ta.c); m.bad.push(ta.side ? [tb.c, ta.c] : [ta.c, tb.c]); m.busy = new Set([a, i]);      // only the two flashing tiles wait; the rest of the board takes taps
    el[a].classList.add('no'); el[i].classList.add('no'); sfx('wrong'); hap('bad'); pulse(-.5); setTimeout(() => { el[a] && el[a].classList.remove('no'); el[i] && el[i].classList.remove('no'); m.busy = null; }, 380);
  }
}

// Match and Blitz count their own answers, right and wrong; the day's first answer, its study time, the daily goal and the quests are owed all the same.
function tally(ok) {
  const s = SES, L = logDay(), a0 = studiedToday(); L.n++; if (ok) L.c++; META.tot.n = (META.tot.n || 0) + 1; tick(); if (!a0 && studiedToday()) s.firstToday = true;
  cheer(L, questEvent('answers'));
}

// ----- blitz
MODES.blitz = {
  endless: true, ownTimer: true, start() {
    const s = SES; s.hideCount = true; s.b = { score: 0, i: 0, sec: S.blitzSec, end: Date.now() + S.blitzSec * 1000, row: 0 }; clearInterval(s.iv);      // b.sec: the length this round started with, for its bar and its record
    s.iv = setInterval(() => { if (SES !== s) return clearInterval(s.iv); if (s.held0) return; const left = s.b.end - Date.now(), bar = $('#btime'), w = $('.tbar', sbody); if (bar) { bar.style.width = clamp(left / (s.b.sec * 10), 0, 100) + '%'; w.classList.toggle('low', left < 6000); } if (left < 5200 && left > 0 && Math.floor(left / 1000) !== s.b.lt) { s.b.lt = Math.floor(left / 1000); sfx('tick'); } if (left <= 0) { clearInterval(s.iv); blitzEnd(); } }, 100);
  },
  show() {
    const s = SES, b = s.b, c = s.q[b.i++ % s.q.length], truth = Math.random() < .5, d = truth ? null : distract(c, 1, 'en')[0]; b.c = c; b.other=d; b.truth = truth || !d; b.lock = false; b.at = Date.now();
    const w = clamp((b.end - Date.now()) / (b.sec * 10), 0, 100);      // the bar starts where the clock is, not full
    sbody.innerHTML = `<div class="tbar${b.end - Date.now() < 6000 ? ' low' : ''}"><i id="btime" style="width:${w}%"></i></div><div class="score" id="bscore">${b.score}</div><div class="qcard" style="margin-top:14px"><div class="qlabel">Does it match?</div><div class="q-main ru">${ruH(ruOf(c))}</div><div class="q-main en sm" style="margin-top:14px;color:var(--acc2)">${esc(b.truth ? c.en : d.en)}</div><div id="bfix"></div></div>`;
    sfoot.innerHTML = `<div class="tf"><button class="gb a" data-act="tf" data-v="0">${ic('x')}No</button><button class="gb g" data-act="tf" data-v="1">${ic('check')}Yes</button></div>`;
    if (S.autoSpeak) speak(sayOf(c));
  }
};
export function blitzAns(yes) {
  const s = SES, b = s.b; if (!b || b.lock || s.fin || s.held0) return;
  b.lock = true; const ok = yes === b.truth; track(b.c,'read',ok,{other:b.other,context:'Blitz',you:yes ? b.other?.en : '',expected:b.c.en}); tally(ok);
  if (ok) { b.row++; b.score += 1 + (b.row % 5 === 0 ? 2 : 0); s.right++; s.combo++; s.best = Math.max(s.best, s.combo); sfx('good', b.row); hap(); pulse(.4); if (b.row % 5 === 0) { sfx('combo'); toast('+2 bonus', b.row + ' in a row', 'bolt'); } s.xp += addXP(3); save(); MODES.blitz.show(); }
  else {
    // a wrong answer costs two seconds, so guessing does not beat reading; the feedback says what each word means
    b.row = 0; b.end -= 2000; s.wrong++; s.combo = 0; s.missed.set(b.c.id, b.c); sfx('wrong'); hap('bad'); pulse(-.7); const qc = $('.qcard', sbody); if (qc && S.fxShake) qc.style.animation = 'shake .35s';
    $('#bfix').innerHTML = `<div class="res no" style="margin-top:12px">${b.truth ? `<b>It does match</b><span class="ans">${esc(b.c.en)}</span>` : `<b><span class="ru">${ruH(ruOf(b.c))}</span> means</b><span class="ans">${esc(b.c.en)}</span><small>“${esc(b.other.en)}” is <span class="ru">${ruH(ruOf(b.other))}</span></small>`}<small>−2 s</small></div>`;
    save(); setTimeout(() => { if (SES === s && !s.fin) MODES.blitz.show(); }, b.truth ? 850 : 1300);
  }
  const e = $('#bscore'); if (e) e.textContent = b.score;
}
function blitzEnd() {
  // A record or achievement needs four answers in five right: blind tapping does not set one.
  const s = SES, b = s.b, key = 'b' + b.sec, tot = s.right + s.wrong, fair = tot > 0 && s.right / tot >= .8, best = META.best[key] || 0, rec = fair && b.score > best; if (rec) META.best[key] = b.score; if (fair && b.score > (META.best.blitz || 0)) META.best.blitz = b.score; save(); announce(checkAch(false)); s.fin = true; sfx('done'); if (rec && b.score > 3) confetti(120);
  streakCheer(s); const redoN = [...s.missed.values()].filter(c => CARDS[c.id]).length;
  sbody.innerHTML = `<div class="sum"><h2>${rec && b.score > 3 ? 'New high score' : 'Time’s up'}</h2><div class="score">${b.score}</div><p style="margin-top:8px">${tot ? Math.round(s.right / tot * 100) : 0}% accurate · best ${META.best[key] || 0}${!fair && tot ? ' · a record needs 80% right' : ''}</p>${missedHtml()}</div>`;
  // the buttons wait a moment: a tap meant for Yes or No at the buzzer would land on them
  sfoot.innerHTML = `<div class="frow" style="flex-wrap:wrap">${redoN ? `<button class="btn s" data-act="redo">Redo ${redoN} missed</button>` : ''}<button class="btn s" data-act="quit">Done</button><button class="btn p" data-act="again">Play again</button></div>`;
  if (celebQ.length) setTimeout(showCeleb, 900);
}

// Test the actual output path before the clock or any skill judgment.
const recorded = c => hasNative(ruOf(c));
const soundPaper = (s,mode) => audioPaper(s.q,s.tk,recorded,mode);
function showSoundCheck(s,message='') {
  const recordedCount = soundPaper(s,'recorded').filter(p=>p.kind==='listen').length;
  const writtenCount = soundPaper(s,'written').length;
  s.cur = null; holdStep(s.opts.today,true);
  const option = (mode,label,off=false) => `<button class="btn s full" data-act="soundCheck" data-mode="${mode}" ${off?'disabled':''}>${label}</button>`;
  $('#scount').textContent = 'Ready?';
  sbody.innerHTML = `<div class="qcard"><div class="qlabel">Class test · audio</div><h2>Check your sound</h2>
    <p class="sound-status" role="status">${esc(message || (!S.native && noRuVoice() ? 'No Russian device voice. Use a recorded or written paper, or add a voice and retry.' : 'Play a sample. Confirm you heard it to start the timer.'))}</p>
    <p class="sound-status">${S.native?'Course audio first':esc(voiceInfo())} · ${s.requestedListening} listening</p></div>
    <div class="sound-actions">
    ${s.verified ? `<button class="btn p full" data-act="soundCheck" data-mode="begin">I heard it · Start ${soundPaper(s,s.verified).length} questions</button>` : ''}
    ${option('full',ic('speaker')+(S.native?'Check course audio':'Check Russian voice'),s.checking)}
    ${recordedCount ? option('recorded','Check recordings only · '+recordedCount+' listening',s.checking) : ''}
    ${option('written','Written only · '+writtenCount+' questions')}
    <p class="note">Written only leaves listening unassessed. Unavailable audio never counts as a miss.</p></div>`;
  sfoot.innerHTML='';
}
export async function soundCheck(mode) {
  const s=SES;
  if (!s?.preflight || s.fin) return;
  if (mode==='begin' || mode==='written') {
    const selected=mode==='begin'?s.verified:'written';
    if (!selected) return;
    stopSpeak();
    const paper=soundPaper(s,selected);
    if (!paper.length) return;
    s.preflight=false; s.recordingsOnly=selected==='recorded';
    s.q=paper.map(p=>p.card); s.tk=paper.map(p=>p.kind); s.total=paper.length;
    holdStep(s.opts.today,false); startTestClock(s); showCur(); return;
  }
  if (s.checking) return;
  s.checking=true; s.verified=null;
  const native=mode==='recorded';
  const sample=(native || S.native) ? soundPaper(s,mode).find(p=>p.kind==='listen')?.card : null;
  showSoundCheck(s,'Playing a sample…');
  const ok=await speak(sample ? sayOf(sample) : 'Здравствуйте!',{force:true,tts:!sample,recordingsOnly:native,max:6000});
  if (SES!==s || !s.preflight) return;
  s.checking=false; if (ok) s.verified=mode;
  showSoundCheck(s,ok ? 'Did you hear the sample? Check the volume before starting.' : 'Playback failed. Try again or use the written paper. The timer has not started.');
  if (ok) $('[data-mode=begin]',sbody)?.focus();
}
function releaseAudio(s) {
  if (!s.audioHold) return;
  if (s.boxEnd) s.boxEnd+=Date.now()-s.audioHold;
  s.audioHold=0; holdStep(s.opts.today,false);
}
export async function playPrompt(s=SES,q=s?.cur,rate=1) {
  if (!q || s.fin || s.cur!==q) return;
  if (q.done) return speak(q.say,{force:true,rate,tts:q.tts,recordingsOnly:s.recordingsOnly});
  const attempt=q.audioAttempt=(q.audioAttempt||0)+1;
  if (!q.heard) {
    q.unheard=true;
    if (s.mode==='test' && !s.audioHold) { s.audioHold=Date.now(); holdStep(s.opts.today,true); }
    for (const b of $$('#sfoot button, #sbody .opt')) b.disabled=true;
  }
  const status=$('#soundStatus');
  if (status) status.textContent='Playing…';
  const ok=await speak(q.say,{force:true,rate,tts:q.tts,recordingsOnly:s.recordingsOnly});
  if (SES!==s || s.cur!==q || s.fin || q.done || attempt!==q.audioAttempt) return;
  q.heard=!!(ok || q.heard); q.unheard=!q.heard;
  if (q.heard || q.writtenFallback) {
    const fallback = !q.heard;
    if (fallback) { q.unheard=false; q.written=true; q.writtenFallback(); }
    releaseAudio(s);
    if (status && !fallback) status.textContent=ok?'':'Replay failed. Try again.';
    for (const b of $$('#sfoot button, #sbody .opt')) b.disabled=false;
    return;
  }
  if (status) status.innerHTML=`Playback failed. Nothing graded.<br><button class="chip" data-act="promptPlay">Retry</button> <button class="chip" data-act="omitAudio">Replace this item</button>`;
}
export function omitAudio() {
  const s=SES, q=s?.cur;
  if (!q?.unheard || s.fin) return;
  stopSpeak(); releaseAudio(s);
  const skip=s.failedAudio??=new Set();
  skip.add(q.base.id);
  const replacement=(s.src || s.q0).find(c=>c.t==='v' && !skip.has(c.id) && !s.q.includes(c) && (s.recordingsOnly ? recorded(c) : MODES.listen.filter(c)));
  if (s.mode==='test' && replacement) s.q[s.pos]=replacement;
  else {
    s.q.splice(s.pos,1); s.tk?.splice(s.pos,1); s.total--;
    if (!s.total) { toast('No playable questions','No grade recorded','info'); return closeSession(); }
    toast('Unavailable audio excluded','No grade for this item','info');
  }
  showCur();
}

// ----- class test: no feedback until the end, then a graded paper
MODES.test = {
  noRequeue: true, noSrs: true, start() {
    const s = SES, kinds = s.opts.exam ? ['ruen','enru','listen'] : [S.testRuEn && 'ruen', S.testEnRu && 'enru', S.testListen && 'listen', S.testMC && 'mc', S.testTF && 'tf'].filter(Boolean); if (!kinds.length) kinds.push('ruen');
    // a retake takes the words tested least so far first, so several papers cover the lesson
    const tested = c => Object.values(evidence().cards[c.id] || {}).reduce((a, r) => a + (r[7] || 0), 0);
    s.q = shuffle(s.q.filter(c => c.t !== 'f')).sort((a, b) => tested(a) - tested(b)).slice(0, s.opts.n || S.testN); s.total = s.q.length;
    // shuffle the kinds first, then keep verb cards out of true/false and listening (a shuffle after the rule undid it)
    s.tk = shuffle(s.q.map((c, i) => kinds[i % kinds.length])).map((k, i) => s.q[i].t !== 'v' && (k === 'tf' || k === 'listen') ? 'enru' : k); s.ans = [];
    // The paper comes in sections, as a class quiz does: listening and Russian → English (typed in English), then English → Russian, then the rest.
    // On a phone that is one change of keyboard, not one every few questions.
    { const at = ['listen', 'ruen', 'enru', 'mc', 'tf'], o = s.q.map((c, i) => [c, s.tk[i], i]).sort((x, y) => at.indexOf(x[1]) - at.indexOf(y[1]) || x[2] - y[2]); s.q = o.map(x => x[0]); s.tk = o.map(x => x[1]); }
    s.originalTotal=s.total;
    s.requestedListening=s.tk.filter(k=>k==='listen').length;
    if (s.requestedListening) { s.preflight=true; return; }
    startTestClock(s);
  },
  show(c) {
    const s = SES, k = s.tk[s.pos], sec = { ruen: 'Russian → English', enru: 'English → Russian', listen: 'Listening', mc: 'Multiple choice', tf: 'True or false' }[k];
    if (k === 'ruen' || k === 'enru') { const q = s.cur = makeQ(c, 'type', k === 'ruen' ? 'ru' : 'en'); q.sec = k; q.label = sec + (k === 'enru' ? ' · spelling counts' : ''); return showType(q, qCard(q)); }
    if (k === 'listen') {
      const q = s.cur = makeQ(c, 'listen', 'ru');
      Object.assign(q,{sec:k,show:'audio',label:'',ruAns:false,ans:c.en});
      showType(q, `<div class="qcard"><div class="qlabel">Listening · write the meaning</div><button class="lbig" data-act="promptPlay" aria-label="Play again">${ic('speaker')}</button><p class="sound-status" id="soundStatus" role="status"></p></div>`);
      return playPrompt(s,q);
    }
    if (k === 'tf') { const truth = Math.random() < .5, d = truth ? null : distract(c, 1, 'en')[0], q = s.cur = { base: c, kind: 'v', tf: true, sec: k, truth: truth || !d, say: sayOf(c), ans: c.en, label: sec }; q.shown = q.truth ? c.en : d.en;
      sbody.innerHTML = `<div class="qcard"><div class="qlabel">${sec}</div><div class="q-main ru">${ruH(ruOf(c))}</div><div class="q-main en sm" style="margin-top:14px;color:var(--acc2)">${esc(q.shown)}</div></div>`;
      sfoot.innerHTML = `<div class="tf"><button class="gb a" data-act="ttf" data-v="0">False</button><button class="gb g" data-act="ttf" data-v="1">True</button></div>`; return; }
    const q = s.cur = makeQ(c, 'mc'); q.sec = k; q.opts = mcOptions(q, S.mcN); sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = '';
  }
};

function startTestClock(s) {
    s.last=s.t0=Date.now();
    const minutes=s.opts.minutes ?? S.testLimit;
    if (minutes>0) {
      s.boxEnd=Date.now()+minutes*60000;
      const tick=()=>{
        if (SES!==s || s.fin) return clearInterval(s.iv);
        if (s.audioHold) return;
        const left=Math.max(0,Math.ceil((s.boxEnd-Date.now())/1000)); updHead();
        if (left === 60 && !s.warned) { s.warned = 1; hap('bad'); toast('One minute left', '', 'clock'); }
        if (!left) { s.expired = true; const q = s.cur, inp = $('#tin'); if (q && !q.done && !q.opts && !q.tf && inp && inp.value && inp.value.trim()) checkWrite(false); toast('Time is up','Unanswered questions count as wrong','clock'); finish(); }      // what is in the box when time runs out is the answer
      };
      s.iv=setInterval(tick,250); tick();
    }
}
export function testTF(v) { const s = SES, q = s.cur; if (!q || q.done || !q.tf) return; q.done = true; const ok = v === q.truth; s.ans[s.pos] = { q, ok, you: (v ? 'True' : 'False') + ' for “' + q.shown + '”' }; afterAnswer(q, ok, { silent: true }); }
const gradeOf = acc => acc >= 90 ? 'A' : acc >= 80 ? 'B' : acc >= 70 ? 'C' : acc >= 60 ? 'D' : 'F';

// ----- finish
// A missed sentence or number has no card to open: its row reads it aloud instead.
export function missedHtml() { const s = SES; if (!s.missed.size) return ''; return `<div class="missed"><h2 class="sec"><span>To go over again</span></h2><div class="grp">${[...s.missed.values()].slice(0, 40).map(c => `<button class="crow" ${CARDS[c.id] ? `data-act="card" data-id="${esc(c.id)}"` : `data-act="say" data-say="${esc(plain(c.ru || ''))}" data-force="1" aria-label="Listen: ${esc(plain(c.ru || ''))}"`}><i class="dot ${CARDS[c.id] ? stat(c.id) : ''}"></i><span><b class="ru">${ruH(c.t === 'f' ? PRON[c.i] + ' ' + c.f : ruOf(c))}</b><small>${esc(c.en)}</small></span></button>`).join('')}</div></div>`; }
export function finish() {
  const s = SES; if (!s || s.fin) return; s.fin = true; s.busy = false; s.cardObserver?.disconnect(); s.onFinish?.(); s.go = null; clearTimeout(s.timer); clearTimeout(s.limT); clearInterval(s.iv); clearInterval(s.clock); s.tok++; stopSpeak(); wakeOff(s); if (s.mode === 'auto') hfMedia(s, false); $('#combo').hidden = true;
  const tot = s.right + s.wrong, unans = s.mode === 'test' ? Math.max(0, s.total - tot) : 0, acc = tot + unans ? Math.round(s.right / (tot + unans) * 100) : 100;
  const fin = [];
  if (!s.selfCount && tot >= 10) {
    if (!s.wrong && !unans) META.tot.perfect = 1;
    if (acc >= 90) fin.push(...questEvent('accuracy'));
  }
  if (MODES[s.mode].drill && tot >= 5) fin.push(...questEvent('drill'));
  streakCheer(s);
  const rq = S.srs ? reviewQueue() : null, more = rq ? (s.opts.src ? s.opts.src().length : rq.learn.length + rq.rev.length + rq.nw.length) : 0; if (s.mode === 'review' && rq && !Number.isFinite(rq.nextDue) && !rq.learn.length && !rq.rev.length) fin.push(...questEvent('review'));      // Keep going restarts from the session's own source (a lesson, Review ahead) when it has one
  s.sum = { rq, more, st: streak() };
  if (s.mode === 'test') testDone(s, tot, unans, acc);
  announce(checkAch(true)); save(); flush(); if (fin.length) setTimeout(() => { toast('Quest complete', fin.join(' · '), 'target'); sfx('quest'); }, 1200);
  (s.held || []).forEach((f, i) => setTimeout(f, 1600 + i * 700)); s.held = null;      // the goal and quests a class test kept for its paper
  paintSum(s);
  if (tot) { sfx('done'); hap('ok'); pulse(1); if (acc >= 80 && tot >= 5) confetti(acc === 100 ? 160 : 90); } else if (s.mode === 'auto' && s.cleared) sfx('done');
  if (celebQ.length) setTimeout(showCeleb, 900);
}
// The day became a streak day in this session. Inside a Today plan that is a toast: the plan goes on, so no 'come back tomorrow' pop-up.
function streakCheer(s) {
  const st = streak(); if (!s.firstToday || !st) return; s.firstToday = false; const fz = grantFreeze(st);
  if (s.opts && s.opts.today) toast(st + '-day streak', fz ? 'You earned a streak freeze' : st > 1 ? 'You showed up again' : 'Today counts', 'flame'); else celebQ.unshift({ streak: st, freeze: fz });
}
const SEC_N = { ruen: 'Russian → English', enru: 'English → Russian', listen: 'Listening', mc: 'Multiple choice', tf: 'True or false' };
// A class test is stored as a result only when it was handed in or ran out of time; one ended early by the learner is shown, not counted.
function testDone(s, tot, unans, acc) {
  if (!testOutcome(s).scored) { s.testNote=' · Practice only · '+tot+' of '+s.total+' answered · no test score'; return; }
  s.q.forEach((c,i)=>{ if (!s.ans[i] && CARDS[c.id]) s.missed.set(c.id,c); });
  // An abandoned test remains practice. Only a submitted or expired
  // paper contributes to the test-coverage counters.
  for (const a of s.ans) {
    const h=a?.h;
    if (!h?.tracking || !h.trk) continue;
    h.trk[2].test=true;
    const {id,skill,topic}=h.tracking, db=evidence();
    for (const row of [db.cards[id]?.[skill],db.topics[topic]]) if (row) { row[7]++; if (a.ok) row[6]++; }
  }
  save('skill');
  s.T0 = testLesson(s) != null ? clone(META.lessonTests[testLesson(s)]) : null; testStore(s, acc);
  // A review word missed on the paper comes back in tomorrow's review instead of keeping its long interval.
  if (S.srs && S.practiceSrs) s.ans.forEach(a => { const id = a && !a.ok && a.q.base && a.q.base.id, c = id && CARDS[id] && ST.cards[id], d = c && c.d; if (c && bringBack(id)) { a.pull = d; s.pulled = (s.pulled || 0) + 1; } });
}
function testStore(s, acc) {
  const was = s.paper || {}, pass = acc >= 80 ? 1 : 0, perf = acc === 100 && s.right + s.wrong >= 10 ? 1 : 0;
  META.tot.testsPassed = (META.tot.testsPassed || 0) + pass - (was.pass || 0); META.tot.testsPerfect = (META.tot.testsPerfect || 0) + perf - (was.perf || 0); s.paper = { pass, perf };
  const ln = testLesson(s); if (ln == null) return; const T = Object.assign({ best: 0, n: 0 }, s.T0); T.best = Math.max(T.best, acc); T.last = acc; T.n++; T.at = Date.now(); T.total=s.total; T.listening=testOutcome(s).listening; T.requested=s.requestedListening; META.lessonTests[ln] = T; s.testNote = ` · best ${T.best}%`;
}
// The lesson a paper is stored under: the one it was started for, or the deck's only lesson when it was started from the Study tab.
const testLesson = s => s.opts.lesson ?? (!s.src && S.lessons.length === 1 && LESSONS().includes(S.lessons[0]) ? S.lessons[0] : null);
// 'I was right' on a paper row: the answer counts as correct, and the score, the stored result, the word's evidence and its schedule follow.
export function paperOk(i) {
  const s = SES, a = s && s.fin && s.mode === 'test' && s.ans && s.ans[i]; if (!a || a.ok || !a.you || !a.h) return;
  a.ok = a.over = true; s.right++; s.wrong--; s.missed.delete(a.q.base.id);
  const h = a.h; if (h.tracking) undoTrack(h.tracking); if (h.trk) h.tracking = track(h.trk[0], h.trk[1], true, Object.assign({}, h.trk[2], { other: null, aided:true }));
  const L = META.log[h.day]; if (L) L.c++; s.xp += addXP(6);
  if (a.pull) { const c = ST.cards[a.q.base.id]; if (c) { c.d = a.pull; save('cards'); } a.pull = 0; s.pulled--; }
  const tot = s.right + s.wrong, unans = Math.max(0, s.total - tot), acc = Math.round(s.right / Math.max(1, tot + unans) * 100);
  if (testOutcome(s).scored) testStore(s, acc); save(); paintSum(s); sfx('good'); hap();
}
function paperHtml(s) {
  const secs = {}; s.tk.forEach((k, i) => { (secs[k] ??= [0, 0])[1]++; if (s.ans[i]?.ok) secs[k][0]++; });
  const typed = a => !a.q.opts && !a.q.tf, row = (a, i) => {
    const can = !a.ok && a.you && a.h && typed(a), you = a.ok ? (a.over ? ' · counted as right' : '') : !a.you ? ' · no answer' : ' · you: ' + (typed(a) ? diffHtml(a.you.trim(), diffTo(a.you, a.q.ans, a.q.ruAns)) : esc(a.you));
    const r = `<button class="crow" data-act="card" data-id="${esc(a.q.base.id)}" style="grid-template-columns:22px minmax(0,1fr);flex:1;min-width:0"><span style="color:var(--${a.ok ? 'good' : 'bad'})">${ic(a.ok ? 'check' : 'x')}</span><span><b class="ru">${a.q.kind === 'form' ? PRON[a.q.fc.i] + ' … ' + ruH(a.q.fc.vb.i) : a.q.show === 'en' ? esc(a.q.base.en) : ruH(a.q.say)}</b><small>${a.q.ruAns ? ruH(a.q.ans) : esc(a.q.ans)}${you} · ${SEC_N[a.q.sec] || ''}</small></span></button>`;
    return can ? `<div style="display:flex;align-items:center;gap:6px">${r}<button class="btn s" data-sact="paperOk" data-i="${i}" style="flex:none;padding:6px 10px;font-size:13px">I was right</button></div>` : r;
  };
  const unanswered = s.q.map((c, i) => s.ans[i] ? '' : `<button class="crow" data-act="card" data-id="${esc(c.id)}"><i class="dot"></i><span><b class="ru">${ruH(ruOf(c))}</b><small>${esc(c.en)} · ${SEC_N[s.tk[i]]} · unanswered</small></span></button>`).join('');
  return `<div class="missed"><h2 class="sec"><span>By section</span></h2>${s.requestedListening && !secs.listen ? '<p class="note">Written only · listening unassessed</p>' : ''}${s.total<s.originalTotal ? `<p class="note">${s.originalTotal-s.total} audio items excluded</p>` : ''}<div class="grp">${Object.keys(secs).map(k => `<div class="row"><span>${SEC_N[k]}</span><b>${secs[k][0]} / ${secs[k][1]}</b></div>`).join('')}</div>${s.pulled ? `<p class="note" style="margin:8px 4px 0">${s.pulled} missed word${s.pulled > 1 ? 's come' : ' comes'} back in tomorrow’s review.</p>` : ''}<h2 class="sec"><span>Your paper</span></h2><div class="grp">${s.ans.map((a, i) => a ? row(a, i) : '').join('')}${unanswered}</div></div>`;
}
// The summary screen, drawn again when a paper answer is counted as right.
function paintSum(s) {
  const tot = s.right + s.wrong, test = s.mode === 'test', unans = test ? Math.max(0, s.total - tot) : 0, acc = tot + unans ? Math.round(s.right / (tot + unans) * 100) : 100, { rq, more, st } = s.sum, C = 2 * Math.PI * 62, auto = s.mode === 'auto';
  $('#sprog').style.width = '100%';
  const partial=test && !testOutcome(s).scored;
  const title = s.opts.priorCheck ? 'Earlier lessons' : auto ? 'Playback finished' : test && s.quit && unans ? 'Test ended early' : !tot ? 'Session ended' : s.selfCount === tot ? 'Self-rated practice' : s.selfCount ? 'Practice results' : acc === 100 ? 'Flawless' : acc >= 85 ? 'Great work' : acc >= 60 ? 'Good effort' : 'Keep at it';
  const detail = test && s.ans ? paperHtml(s) : missedHtml(), mins = Math.round((s.act || 0) / 60);
  const tiles = auto ? [[s.cleared, 'Cards played'], [mins, mins === 1 ? 'Minute' : 'Minutes'], [st, 'Day streak']] : [['+' + s.xp, 'XP earned'], [s.best, 'Best run'], [st, 'Day streak']];
  sbody.innerHTML = `<div class="sum">${tot && !partial ? `<div class="sumring"><svg viewBox="0 0 150 150"><circle class="bg" cx="75" cy="75" r="62"/><circle class="fg" cx="75" cy="75" r="62" stroke-dasharray="${C}" stroke-dashoffset="${C}" id="sring"/></svg><b>${test ? gradeOf(acc) : acc + '%'}</b></div>` : ''}<h2>${title}</h2><p>${auto ? s.cleared + ' card' + (s.cleared === 1 ? '' : 's') + ' played' : tot + ' answer' + (tot === 1 ? '' : 's')} · ${fmtSec(s.act || 0)}${partial ? s.testNote : test ? ' · ' + acc + '%' + (s.testNote || '') + (unans ? ' · ' + unans + ' not answered' : '') : ''}</p>
  ${s.selfCount ? `<p>${s.selfCount} of ${tot} self-rated. Your ratings stay separate from independently checked answers.</p>` : ''}
  ${s.opts.priorCheck ? `<p>${s.right} of ${tot} recognized. This small sample only checks recognition. No words were marked as known or rescheduled.</p>` : ''}
  <div class="sgrid">${tiles.map(t => `<div><b>${t[0]}</b><small>${t[1]}</small></div>`).join('')}</div>${s.learned || s.mastered ? `<p>${[s.learned && s.learned + ' new card' + (s.learned > 1 ? 's' : '') + ' started', s.mastered && s.mastered + ' reached a long interval'].filter(Boolean).join(' · ')}</p>` : ''}${S.srs && more && s.mode === 'review' && !s.opts.today ? `<p>${more} more card${more > 1 ? 's' : ''} ready when you are.</p>` : ''}${s.mode === 'review' && Number.isFinite(rq?.nextDue) ? `<p>Next learning step at ${new Date(rq.nextDue).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}. Try a sentence drill while you wait.</p>` : ''}${detail}</div>`;
  sbody.scrollTop = 0; requestAnimationFrame(() => requestAnimationFrame(() => { const r = $('#sring'); if (r) r.style.strokeDashoffset = C * (1 - acc / 100); }));
  // In a Today plan the main button hands over to the next step; Keep going would leave the plan.
  const plan = !!s.opts.today, again = plan ? '' : s.mode === 'review' ? (more ? `<button class="btn p" data-act="again">Keep going</button>` : '') : `<button class="btn p" data-act="again">${s.opts.priorCheck && s.opts.src ? 'Another sample' : 'Again'}</button>`;
  const redoN = s.mode === 'contrast' ? 0 : [...s.missed.values()].filter(c => CARDS[c.id]).length;
  const back = S.undo && (s.mode === 'review' || s.mode === 'cards') && s.hist.length ? `<button class="btn s fcback" data-act="undo" aria-label="Back to the last card">${ic('undo')}<span>Back</span></button>` : '';
  sfoot.innerHTML = `<div class="frow" style="flex-wrap:wrap">${back}${redoN && !plan ? `<button class="btn s" data-act="redo">Redo ${redoN} missed</button>` : ''}<button class="btn ${plan ? 'p' : 's'}" ${plan ? 'data-sact="nextStep"' : 'data-act="quit"'}>${plan ? test && !testOutcome(s).scored ? 'Back to Today' : 'Next step' : 'Done'}</button>${again}</div>`;
}
export function closeSession() {
  const s = SES; if (!s) return; s.cardObserver?.disconnect(); streakCheer(s); cursorDone(s);
  clearTimeout(s.timer); clearTimeout(s.limT); clearInterval(s.iv); clearInterval(s.clock); s.tok++; stopSpeak(); wakeOff(s); if (s.mode === 'auto') hfMedia(s, false); s.onClose && s.onClose();
  SES = null; $('#ses').hidden = true; document.body.classList.remove('in-session'); document.body.style.overflow = ''; { const e = $('#ses'); e.style.height = e.style.top = e.style.bottom = ''; } sbody.innerHTML = ''; sfoot.innerHTML = ''; flush(); hooks.refresh(); if (celebQ.length) setTimeout(showCeleb, 300);
  window.dispatchEvent(new CustomEvent('rc-closed', { detail: { kind: 'cards', today: !!(s.opts && s.opts.today), n: s.right + s.wrong, right: s.right, next: !!s.toNext, assessment:s.mode==='test' ? testOutcome(s) : null } }));      // next: 'Next step' was tapped, so Today goes straight on
}
// × and Escape. A class test with questions left asks first (and 'Ask before ending a session' asks everywhere); a test ended early is shown, not counted.
export function quitSession(sure) {
  const s = SES; if (!s) return; const n = s.right + s.wrong, left = s.mode === 'test' ? s.total - n : 0, endless = MODES[s.mode].endless;
  if (!sure && !s.fin && n > 0 && !endless && (left > 0 || S.confirmQuit)) {
    modal(`<h2>${s.mode === 'test' ? 'End the test now?' : 'End this session?'}</h2><p>${s.mode === 'test' ? `${left} question${left > 1 ? 's are' : ' is'} not answered. Your paper is shown, but it does not count as a result.` : 'Your answers so far are kept.'}</p><div class="frow"><button class="btn s" data-act="closeModal">Keep going</button><button class="btn p" data-sact="quitNow">${s.mode === 'test' ? 'End the test' : 'End'}</button></div>`); return;
  }
  if (!s.fin && n > 0 && !endless) { if (s.mode === 'test') s.quit = true; finish(); } else closeSession();
}
// Use the same dispatcher as the other screen-specific controls.
Object.assign(SACT, {
  paperOk: el => paperOk(+el.dataset.i),
  quitNow() { closeModal(); quitSession(true); },
  dunno,
  nextStep() { if (!SES) return; SES.toNext = true; quitSession(); }
});
export function updStressBtn() { stressPressed(); }
export function sesMenu() {
  // 'This card' is the card on screen (Blitz: its statement; Match: the selected tile), never in a class test, where it would show the answer.
  // A lesson test has a set number of questions, so its Questions option, which would do nothing, is left out. Blitz and Match clocks stop while this is open.
  const s = SES, mt = s && s.m && s.m.sel != null && s.m.tiles[s.m.sel], c = s && !s.fin && s.mode !== 'test' && (s.mode === 'blitz' ? s.b && s.b.c : s.mode === 'match' ? mt && mt.c : s.q[s.pos]);
  const mo = s && !s.fin && !(s.mode === 'test' && s.opts.n) ? hooks.modeOptions(s.mode) : '';
  if (s && !s.fin) clockStop(s);
  sheet(`${sheetHead('Session options', 'Done')}
  ${mo ? `<div class="grp">${mo}</div><p class="note" style="margin:8px 4px 0">Changing these restarts the round.</p><div class="mod"></div>` : ''}${c && CARDS[c.id] ? `<div class="grp"><button class="row" data-act="card" data-id="${esc(c.id)}"><i class="lead">${ic('cards')}</i><span>This card<small>Star, flag, suspend, add a note, see its schedule</small></span>${ic('next')}</button></div><div class="mod"></div>` : ''}
  <div class="grp">${tog('stress', 'Stress marks', 'Mark the stressed vowel')}${tog('autoSpeak', 'Speak Russian automatically', S.musicMode ? 'Paused by Music mode in Sound' : '')}${tog('notes', 'Grammar notes')}${tog('sfx', 'Sound effects', S.musicMode ? 'Muted by Music mode in Sound' : '')}${tog('haptics', 'Haptic taps')}${tog('showTimer', 'Timer on each card')}
  ${seg('dir', 'Show first', '', [['ru', 'Russian'], ['en', 'English'], ['mix', 'Mixed']])}${seg('textSize', 'Card text size', '', [[0, 'S'], [1, 'M'], [2, 'L'], [3, 'XL']])}</div>
  <div class="mod"></div><div class="frow"><button class="btn s" data-act="restart">Restart</button><button class="btn s danger" data-act="endNow">End session</button></div>`, () => { if (SES) clockGo(SES); if (SES && SES.restartOnClose && !SES.fin) hooks.restart(); });
}
// Blitz and Match run on the clock: it stops while the session menu is open or the app is in the background, and the time away is given back.
function clockStop(s) { if ((s.mode === 'blitz' || s.mode === 'match') && !s.fin && !s.held0) s.held0 = Date.now(); }
function clockGo(s) { if (!s.held0) return; const away = Date.now() - s.held0; s.held0 = 0; if (s.b) s.b.end += away; if (s.m) s.m.t0 += away; }
// A paused lesson can still own the headset's Play key. Give the keys
// back on every interruption, even if Pause was tapped just beforehand.
// The learner can opt back in by pressing Play in the visible app.
function pauseHandsFree() {
  const s = SES;
  if (s?.mode !== 'auto' || s.fin) return;
  hfMedia(s, false);
  if (!s.playing) return;
  s.playing = false;
  showCur();
}
window.addEventListener('rc-audio-interrupted', pauseHandsFree);
window.addEventListener('pagehide', pauseHandsFree);
document.addEventListener('visibilitychange', () => {
  const s = SES; if (!s || s.fin) return;
  if (document.hidden) { clockStop(s); pauseHandsFree(); wakeOff(s); return; }
  if (!sheetUp()) clockGo(s);
});
const sheetUp = () => { const e = $('#sheet'); return !!(e && !e.hidden); };

// ----- celebrations
export function showCeleb() {
  if (S.focusMode || !S.celeb) { const fz = celebQ.find(x => x.froze); celebQ.length = 0; if (fz) toast('Streak saved', 'A streak freeze covered ' + fz.froze + ' missed day' + (fz.froze > 1 ? 's' : ''), 'snow'); return; }      // a spent freeze is news even in focus mode
  if (!$('#modal').hidden) return; if (SES && !SES.fin && MODES[SES.mode] && MODES[SES.mode].ownTimer) return;      // never over a running Blitz or Match clock: the queue waits for the end
  const c = celebQ.shift(); if (!c) return;
  if (c.streak) {
    let hadGoal = false; for (let i = celebQ.length - 1; i >= 0; i--) if (celebQ[i].goal) { celebQ.splice(i, 1); hadGoal = true; }
    const t0 = dstart(), dow = (new Date(t0 + 1e3).getDay() + 6) % 7, L = 'MTWTFSS'; let w = '';
    for (let i = 0; i < 7; i++) { const d = dayAdd(t0, i - dow), k = dkey(d + 1e3), on = ((META.log[k] || {}).n || 0) > 0; w += `<i class="${on ? 'on' : META.frozen[k] ? 'fz' : ''}${i === dow ? ' td' : ''}">${L[i]}</i>`; }
    modal(`<div class="insig">${ic('flame', 'fill')}</div><h2>${c.streak}-day streak</h2><p>${c.streak > 1 ? 'You showed up again. That is how it sticks.' : (META.best.streak || 0) > 1 ? `Back at it: a new streak starts today. Your best so far is ${META.best.streak} days.` : 'Day one of your streak. Each day you study adds one.'}${hadGoal ? ' Daily goal reached, too.' : ''}${c.freeze ? ' You earned a streak freeze.' : ''}</p><div class="wk">${w}</div><button class="btn p full" data-act="closeModal">Continue</button>`); sfx('streak'); hap('ok'); confetti(80, .4); return;
  }
  if (c.goal) { modal(`<div class="insig">${ic('check')}</div><h2>Daily goal reached</h2><p>${c.goal} cards today. Anything more is a bonus.</p><button class="btn p full" data-act="closeModal">Continue</button>`); sfx('goal'); hap('ok'); confetti(90, .4); return; }
  // A freeze can be applied at startup or on return, before any gesture.
  if (c.froze) { modal(`<div class="insig">${ic('snow')}</div><h2>Streak saved</h2><p>You missed ${c.froze} day${c.froze > 1 ? 's' : ''}, and a streak freeze covered it. Your ${c.st}-day streak is safe.</p><button class="btn p full" data-act="closeModal">Carry on</button>`); return; }
  const r = RANKS[c.rank]; modal(`<div class="insig">${insignia(c.rank)}</div><h2 class="ru">${ruH(r[0])}</h2><p>Promoted to ${esc(r[1])}. ${Number(META.xp).toLocaleString('en-US')} XP earned so far.</p><button class="btn p full" data-act="closeModal">Carry on</button>`);
  sfx('rank'); hap('ok'); confetti(140, .4); pulse(1);
}
