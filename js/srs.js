// Scheduling. Two schedulers share one card record:
//   FSRS (default) models each card's memory with stability and difficulty and aims for a chosen recall rate.
//   SM-2 is the classic ease-factor scheduler.
// Card record: s state (0 new, 1 learning, 2 review, 3 relearning), d due time, i interval in days, e ease %, S stability,
// D difficulty, r reviews, l lapses, p learning step, t last review, st star, su suspended, fl flag, no note, le leech,
// f1 a first sight answered Not yet (its difficulty is set again at the next right answer).
import { clamp, rnd, shuffle, DAYMS, dstart, dkey, dayAdd, daysBetween, fmtDays } from './util.js';
import { evidence, measuredSkill } from './learning.js';
import { ST, S, save, logDay } from './store.js';
import { D, CARDS, byL, byKey, deckCards, LESSONS, customDecks } from './data.js';
import { SRC, live } from './data.js';

// ----- FSRS-5
export const FSRS_W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const DECAY = -0.5, FACTOR = 19 / 81;
const W = FSRS_W;
export const retrievability = (t, s) => s > 0 ? Math.pow(1 + FACTOR * Math.max(0, t) / s, DECAY) : 0;
export const fsrsInterval = (s, r) => s / FACTOR * (Math.pow(r, 1 / DECAY) - 1);
const initS = g => Math.max(W[g - 1], 0.1);
const initD = g => clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);
const nextD = (d, g) => clamp(W[7] * initD(4) + (1 - W[7]) * (d + -W[6] * (g - 3) * (10 - d) / 9), 1, 10);
const recallS = (d, s, r, g) => s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1));
const forgetS = (d, s, r) => Math.min(W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]), s / Math.exp(W[17] * W[18]));
const shortS = (s, g) => s * Math.exp(W[17] * (g - 3 + W[18]));
function fsrsMemory(c, g, now) {
  if (!c.S) { c.S = initS(g); c.D = initD(g); return; }
  const t = c.t ? daysBetween(c.t, now) : 0;
  if (t < 1) { c.S = Math.max(0.05, shortS(c.S, g)); c.D = nextD(c.D, g); return; }
  const r = retrievability(t, c.S);
  c.S = Math.max(0.05, g === 1 ? forgetS(c.D, c.S, r) : recallS(c.D, c.S, r, g)); c.D = nextD(c.D, g);
}

export const stepsOf = k => String(S[k] || '').split(/[\s,]+/).map(Number).filter(x => x > 0);
const blank = () => ({ s: 0, d: 0, i: 0, e: S.startEase, r: 0, l: 0, p: 0 });
const cap = x => clamp(Math.round(x), 1, S.maxIvl);

// The record a card would have after grade g (1 Again, 2 Hard, 3 Good, 4 Easy). Pure: does not touch the store.
export function nextState(prev, g, now = Date.now()) {
  const c = Object.assign(blank(), prev); const wasReview = c.s === 2;
  c.r++; const mod = S.ivlMod / 100;
  const grad = iv => { c.s = 2; c.p = 0; c.i = cap(iv); c.d = dayAdd(now, c.i); };
  if (!S.srs) {                                   // plain known / not-known deck
    // a word is known after one right answer, and mastered only when it is right again on a later day
    const t0 = c.t; c.t = now; if (g >= 3) grad(wasReview && t0 && dstart(t0) < dstart(now) ? Math.max(c.i || 0, S.matureIvl) : Math.max(c.i || 0, 1)); else { if (g === 1 && wasReview) c.l++; c.s = 1; c.i = 0; c.d = now; } return c;
  }
  const fsrs = S.algo === 'fsrs';
  if (fsrs) {
    // A card that reached review without FSRS (SM-2, the plain deck, an older backup) has no memory state yet: its interval stands in for one.
    if (!c.S && wasReview && c.i > 0) { c.S = c.i; c.D = c.D || 5; }
    const first = !c.S && !c.s;
    fsrsMemory(c, g, now);
    // A word never seen before and answered Not yet was being introduced, not forgotten: the next right answer sets its difficulty afresh (f1),
    // so that first sight does not keep it marked as hard for the rest of the course. Its short first intervals stay.
    if (first && g === 1) c.f1 = 1; else if (c.f1 && g > 1) { c.D = initD(g); delete c.f1; }
  }
  const fIvl = () => fsrsInterval(c.S, clamp(S.retention, .7, .99)) * mod;
  if (wasReview) {
    const late = Math.max(0, daysBetween(c.d, now)), early = !fsrs && c.t && dstart(now) < dstart(c.d) ? Math.max(1, daysBetween(c.t, now)) : 0;
    if (g === 1) {
      c.l++; c.e = Math.max(130, c.e - 20); c.lt = now;      // lt: when it was last forgotten ('Forgotten today' keeps it after it is relearned)
      c.i = fsrs ? cap(Math.min(c.i, fIvl())) : cap(c.i * S.lapseMult / 100);
      const rs = stepsOf('relearnSteps');
      if (rs.length) { c.s = 3; c.p = 0; c.d = now + rs[0] * 6e4; } else c.d = dayAdd(now, c.i);
      if (c.l + Math.floor((c.lf || 0) / 4) >= S.leechN) { c.le = 1; if (S.leechAct === 'suspend') c.su = 1; } c.ok = 0;
    }
    if (g > 1 && (c.ok = (c.ok || 0) + 1) >= 4 && c.le) c.le = 0;      // four right reviews in a row clear the leech mark (0, so applySrs does not copy the old one back)
    if (g === 1) { /* the lapse is set above */ }
    else if (fsrs) {
      // keep Hard ≤ Good ≤ Easy and never shrink a remembered card below one day
      const base = fIvl(); let iv = base;
      if (g === 2) iv = Math.min(base, Math.max(c.i, 1) * 1.2 + 1);
      if (g === 4) iv = Math.max(base, c.i + 2);
      if (g === 3) iv = Math.max(base, 1);
      grad(Math.max(1, iv));
    }
    // SM-2 answered before its day (Review ahead, Due today): it grows from the days that really passed, never below the interval it had
    else if (early) { if (g === 2) { c.e = Math.max(130, c.e - 15); grad(c.i); } else if (g === 3) grad(Math.max(c.i, early * c.e / 100 * mod)); else { c.e += 15; grad(Math.max(c.i, early * c.e / 100 * S.easyBonus / 100 * mod)); } }
    else if (g === 2) { c.e = Math.max(130, c.e - 15); grad(Math.max(c.i + 1, c.i * S.hardMult / 100 * mod)); }
    else if (g === 3) grad(Math.max(c.i + 1, (c.i + late / 2) * c.e / 100 * mod));
    else { c.e += 15; grad(Math.max(c.i + 2, (c.i + late) * c.e / 100 * S.easyBonus / 100 * mod)); }
    c.t = now; return c;
  }
  const rel = c.s === 3, fresh = !c.s; const st = stepsOf(rel ? 'relearnSteps' : 'steps'); if (!st.length) st.push(1);
  if (c.s === 0) { c.s = 1; c.p = 0; }
  const out = good => fsrs ? Math.max(1, fIvl()) : rel ? Math.max(1, c.i) + (good ? 0 : 1) : good ? S.gradIvl : S.easyIvl;
  if (g === 1) { c.p = 0; c.d = now + st[0] * 6e4; if (!fresh) { c.lf = (c.lf || 0) + 1; if (c.l + Math.floor(c.lf / 4) >= S.leechN) { c.le = 1; if (S.leechAct === 'suspend') c.su = 1; } } }      // four misses while learning count as one lapse toward the leech mark
  else if (g === 2) { const a = st[Math.min(c.p, st.length - 1)]; c.d = now + (c.p === 0 ? (a + (st[1] || a * 2)) / 2 : a) * 6e4; }
  else if (g === 3) { c.p++; if (c.p >= st.length) grad(out(true)); else c.d = now + st[c.p] * 6e4; }
  else grad(fsrs ? Math.max(out(false), 2) : out(false));
  c.t = now; return c;
}
export function ivlLabel(prev, g) { const now = Date.now(), c = nextState(prev, g, now); if (c.s === 2) return fmtDays(c.i); const m = Math.round((c.d - now) / 6e4); return m < 1 ? '<1m' : m < 60 ? m + 'm' : Math.round(m / 60) + 'h'; }
export function applySrs(id, g, now = Date.now()) {
  const prev = ST.cards[id], c = nextState(prev, g, now);
  // 'Spread reviews': cards learned together drift apart, also when they graduate and on short intervals (a day either way from 3 days up)
  if (S.srs && S.fuzz && c.s === 2 && c.i >= 3) { const f = Math.max(1, Math.round(c.i * .05)); c.i = clamp(c.i + rnd(2 * f + 1) - f, 1, S.maxIvl); c.d = dayAdd(now, c.i); }
  if (prev) for (const k of ['st', 'su', 'no', 'le', 'fl']) if (prev[k] && c[k] == null) c[k] = prev[k];
  if (!prev || !prev.s) c.n0 = now;      // n0: when the card was started
  for (const k of ['S', 'D']) if (c[k]) c[k] = +c[k].toFixed(4);      // four decimals are plenty (S is in days); the full float took a sixth of each saved record
  c.m = now; c.lg = g; ST.cards[id] = c; save('cards',id); return c;
}
// ft keeps when each of these fields was last set, so a merge can keep a note typed on one device and a review done on another.
export function patchCard(id, p) { const c = ST.cards[id] || blank(), now = Date.now(); Object.assign(c, p, { m: now }); c.ft = Object.assign({}, c.ft); for (const k in p) c.ft[k] = now; for (const k in c) if (c[k] === null) delete c[k]; ST.cards[id] = c; save('cards',id); return c; }
// Back after an answer given at `at`: the schedule as it was before it, keeping the star, note and flag as they are now
// (set on the card sheet since), and a suspension set by hand since. prev null: the card had no record.
export function restoreCard(id, prev, at) {
  const cur = ST.cards[id] || {}, keep = {}; for (const k of ['st', 'no', 'ref', 'fl', 'ft']) if (cur[k] != null) keep[k] = cur[k];
  const su = cur.ft && cur.ft.su > at ? cur.su : prev && prev.su, c = Object.assign(prev ? Object.assign({}, prev) : blank(), { st: null, no: null, ref:null, fl: null, ft: null, su: su || null }, keep);
  for (const k in c) if (c[k] == null) delete c[k];
  if (prev || Object.keys(keep).length || su) { c.m = Date.now(); ST.cards[id] = c; } else delete ST.cards[id];
  save('cards',id);
}
// New words that may still start today.
export const newLeft = (L = logDay()) => S.newPerDay + (L.xn || 0) - Math.max(0, L.nw - (+L.onw || 0));
// A practice miss on a review card that is not due yet: it comes back tomorrow, where a review decides, instead of losing its interval to a quiz slip.
export function bringBack(id, now = Date.now()) { const c = ST.cards[id], t = dayAdd(now, 1); if (!c || c.s !== 2 || c.d <= t) return false; c.d = t; c.m = now; save('cards',id); return true; }
export function markKnown(ids, stagger) {
  const now = Date.now();
  for (const id of ids) {
    const iv = stagger ? S.matureIvl + rnd(40) : S.matureIvl, o = ST.cards[id] || {};
    const longer = o.s === 2 && (o.i || 0) >= iv;      // 'Mark known' never shortens a longer interval or brings a later due date forward
    ST.cards[id] = Object.assign({ e: S.startEase, r: 0, l: 0 }, o, { s: 2, p: 0, i: longer ? o.i : iv, S: Math.max(o.S || 0, iv), D: o.D || 5, d: longer ? Math.max(o.d || 0, dayAdd(now, 1)) : dayAdd(now, stagger ? 3 + rnd(iv) : iv), t: now, m: now });
  }
  save('cards');
}
export function resetCards(ids) { const now = Date.now(); for (const id of ids) { const o = ST.cards[id]; if (!o) continue; const k = Object.assign(blank(), { m: now, rs: now }); for (const f of ['st', 'no', 'ref', 'fl', 'su', 'ft']) if (o[f]) k[f] = o[f]; ST.cards[id] = k; } save('cards'); }      // rs: a reset a merge must not undo
// 'Due today' and '+7 days' on the card sheet. A new card stays new and is put first in today's new words; a card in learning stays in learning, due now;
// a review card moves to today, or a week after its due date (never earlier than it was). The card is taken out of suspension: it was asked for.
export function reschedule(id, days) {
  const now = Date.now(), o = ST.cards[id] || blank(), un = o.su ? { su: null } : null;
  if (!o.s && !days) Object.assign(o, { nx: dstart(now) });
  else if (o.s === 1 || o.s === 3) { if (days) Object.assign(o, { s: 2, p: 0, i: Math.max(1, o.i || days), d: dayAdd(now, days), S: o.S || days, D: o.D || 5 }); else o.d = now; }
  else Object.assign(o, { s: 2, p: 0, i: Math.max(1, o.i || days), d: days ? dayAdd(Math.max(o.d || 0, now), days) : dayAdd(now, 0), S: o.S || days, D: o.D || 5 });
  o.m = now; ST.cards[id] = o; if (un) { delete o.su; (o.ft = Object.assign({}, o.ft)).su = now; } save('cards',id);
}

// ----- status
// Schedule labels describe the interval. A user can cap it below their
// chosen threshold, so stats, filters, goals and achievements share this.
export const longInterval = () => Math.min(S.matureIvl,S.maxIvl);
export function stat(id) { const c = ST.cards[id]; if (!c || !c.s) return 'new'; if (c.su) return 'susp'; if (c.s === 2 && !c.r) return 'prior'; if (c.s === 2) return c.i >= longInterval() ? 'mature' : 'young'; return 'learning'; }
export function isDue(c, now = Date.now()) { if (!c || !c.s || c.su) return false; return c.s === 2 ? dstart(c.d) <= dstart(now) : c.d <= now; }
export const STATUS = [['all', 'All'], ['new', 'New'], ['learning', 'Learning'], ['due', 'Due'], ['mastered', 'Long interval'], ['prior', 'Previously known'], ['starred', 'Starred'], ['hard', 'Difficult'], ['flagged', 'Flagged'], ['noted', 'With notes']];
export function matchStatus(id, f) {
  const s = ST.cards[id], k = stat(id);
  return f === 'new' || f === 'prior' ? k === f : f === 'learning' ? (k === 'learning' || k === 'young') : f === 'due' ? isDue(s) : f === 'mastered' ? k === 'mature' : f === 'starred' ? !!s?.st
    : f === 'hard' ? !!(s && (s.l >= 3 || s.le)) : f === 'flagged' ? !!s?.fl : f === 'noted' ? !!s?.no : f === 'susp' ? !!s?.su : true;
}
export function counts(cards) { const o = { new: 0, learning: 0, young: 0, mature: 0, prior: 0, susp: 0 }; for (const c of cards) o[stat(c.id)]++; return o; }
// Under SM-2 (or a card that never had FSRS) the interval stands in for stability, as nextState does: an overdue word does not read 90% recalled.
export const recallAt = (id, at = Date.now()) => { const c = ST.cards[id]; if (!c || c.s !== 2 || !c.r) return null; const st = S.algo === 'fsrs' ? c.S || c.i : c.i || c.S; if (!st) return null; return retrievability(daysBetween(c.t || at, at), st); };
export const recallNow = id => recallAt(id, Date.now());
// Equal weight per word. A mature schedule alone cannot establish production or listening.
// at: when the words are needed (a test date): memory is the recall expected then, not today. Test accuracy counts one
// attempt more than was made, so a single right answer is not read as a sure thing.
// A word marked as known without a review counts half its expected recall; a word with no schedule but right answers in a class
// test counts half its test accuracy as memory (the test does not schedule), so a learner who aces the papers is not shown near zero.
export function preparation(cards, at = Date.now()) {
  const db = evidence(), when = Math.max(at ?? 0, Date.now());
  const p = {words:0, memory:0, reviewed:0, skills:0, measured:0, test:0, tested:0};
  for (const {id} of cards) {
    const st=ST.cards[id];
    if (st?.su) continue;
    p.words++;
    const rows=db.cards[id]||{};
    for (const key of ['read','write','listen']) {
      if (!rows[key]?.[1]) continue;
      p.skills += measuredSkill(db,id,key);
      p.measured++;
    }
    const [hits,tests]=Object.values(rows).reduce(([h,n],r)=>[h+r[6],n+r[7]],[0,0]);
    if (tests) p.tested++;
    const test=tests ? hits/(tests+1) : 0;
    p.test+=test;
    if (st?.r && st.s===2) p.reviewed++;
    p.memory+=st?.r ? (st.s===2 ? (recallAt(id,when)??.9) : .35) :
      st?.s===2 ? .5*retrievability(daysBetween(st.t || when,when),st.S || st.i || 1) : .5*test;
  }
  const words=Math.max(1,p.words);
  p.skills/=3*words;
  p.test/=words;
  p.memory/=words;
  p.estimate=.4*p.memory+.3*p.skills+.3*p.test;
  return p;
}
export const readiness = (cards,at) => preparation(cards,at).estimate;
export const weakFirst = cards => cards.slice().sort((a, b) => { const k = c => { const s = ST.cards[c.id]; return !s || !s.s ? -1 : s.s !== 2 ? 0 : (recallNow(c.id) ?? .9); }; return k(a) - k(b); });
export const hardness = c => { const s = ST.cards[c.id]; return s && s.s ? s.l * 10 + (s.D ? s.D : (300 - s.e) / 20) + (s.s !== 2 ? 6 : 0) : 1; };

// ----- the daily queue
const studyable = c => !ST.cards[c.id]?.su;
// The same entry, word for word, already started in another lesson: it is not a new word any more.
// Glosses are compared without brackets, case and punctuation: a repeat with a slightly different gloss is still a repeat.
const glossKey = s => String(s || '').toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const startedTwin = c => S.dedupe && c.t === 'v' && (byKey[c.key] || []).some(x => x.id !== c.id && (x.en === c.en || glossKey(x.en) === glossKey(c.en)) && ST.cards[x.id]?.s);
// 'One new verb form a day per verb' holds across queue builds: a verb with a form started today gets no other new form today.
const formsToday = now => { const t = dstart(now), out = new Set(); for (const id in ST.cards) { const s = ST.cards[id]; if (s.n0 >= t && id.startsWith('f:') && CARDS[id]) out.add(CARDS[id].inf); } return out; };
export function reviewQueue(scope = null) {
  const now = Date.now(), L = logDay();
  if (!scope && SRC.or) return SRC.or.queue(now, L);      // Dictionary mode builds the same queue from its own deck (js/orus.js)
  const sel = scope ? scope.filter(studyable) : deckCards({ lessons: S.lessons, types: S.types, extras: S.extras }, { filter: studyable }), inSel = new Set(sel.map(c => c.id));
  let base = sel; const have = new Set(inSel);
  // 'Words you came across' off stops new ones only: those already started keep coming back, as Progress counts them
  if (!scope && S.srs && !S.extras) { const more = deckCards({ lessons: S.lessons, types: S.types, extras: true }, { filter: studyable }).filter(c => c.k === 2 && ST.cards[c.id]?.s && !have.has(c.id)); more.forEach(c => have.add(c.id)); base = base.concat(more); }
  if (!scope && S.revAll && S.srs && S.lessons.length) {     // cards started earlier in lessons outside the deck still come back when due
    const rest = []; for (const id in ST.cards) { const s = ST.cards[id], c = CARDS[id]; if (!c || !s.s || s.su || have.has(id) || !S.types[c.t] || (c.k === 1 && !S.subs)) continue; rest.push(c); }
    base = base.concat(rest);
  }
  let nextDue = Infinity;
  const learn = [], rev = [], nw = [], newVerb = S.bury ? formsToday(now) : new Set();
  for (const c of base) {
    const s = ST.cards[c.id];
    if (!s || !s.s) {
      if (!inSel.has(c.id) || startedTwin(c)) continue;
      if (S.bury && c.t === 'f') { if (newVerb.has(c.inf)) continue; newVerb.add(c.inf); }   // one new form per verb a day
      nw.push(c);
    } else if (!S.srs) { if (s.s !== 2 && inSel.has(c.id)) learn.push(c); }
    else if (s.s === 2) { if (dstart(s.d) <= dstart(now)) rev.push(c); }
    else if (s.d <= now) learn.push(c);
    else nextDue = Math.min(nextDue, s.d);
  }
  if (S.revOrder === 'random') rev.splice(0, rev.length, ...shuffle(rev));
  else if (S.revOrder === 'hard') rev.sort((a, b) => hardness(b) - hardness(a));
  else { const r = new Map(rev.map(c => [c.id, Math.random()])); rev.sort((a, b) => dstart(ST.cards[a.id].d) - dstart(ST.cards[b.id].d) || r.get(a.id) - r.get(b.id)); }      // most overdue day first; within a day, mixed
  if (S.newOrder === 'random') nw.splice(0, nw.length, ...shuffle(nw)); nw.sort((a, b) => (ST.cards[b.id]?.nx >= dstart(now) ? 1 : 0) - (ST.cards[a.id]?.nx >= dstart(now) ? 1 : 0));      // 'Due today' on a new card puts it first
  const revCap = S.srs ? Math.max(0, S.revPerDay - Math.max(0, L.rv - (+L.orv || 0))) : 1e9;
  // Behind on reviews (more due than the day's review limit, as after a break): half the day's new words, so new material does not pile onto the backlog.
  // 'Learn 10 more' (xn) still adds its ten.
  const behind = S.srs && rev.length > revCap, newCap = S.srs ? Math.max(0, S.newPerDay - (behind ? Math.ceil(S.newPerDay / 2) : 0) + (L.xn || 0) - Math.max(0, L.nw - (+L.onw || 0))) : 1e9;      // Dictionary words do not use up the course's daily limits
  return { learn, nextDue, rev: rev.slice(0, revCap), nw: nw.slice(0, newCap), revAll: rev.length, newAll: nw.length, behind };
}
// One lesson's own session: what is in learning or due there, then a day's worth of its new words. The deck is left alone.
export function lessonQueue(ls) {
  const now = Date.now(), learn = [], rev = [], nw = [], newVerb = S.bury ? formsToday(now) : new Set();
  for (const c of deckCards({ lessons: ls, types: S.types, extras: S.extras }, { filter: studyable })) {
    const s = ST.cards[c.id];
    if (!s || !s.s) { if (startedTwin(c)) continue; if (S.bury && c.t === 'f') { if (newVerb.has(c.inf)) continue; newVerb.add(c.inf); } nw.push(c); } else if (s.s === 2) { if (dstart(s.d) <= dstart(now)) rev.push(c); } else if (isDue(s, now)) learn.push(c);
  }
  rev.sort((a, b) => ST.cards[a.id].d - ST.cards[b.id].d);
  return [...learn, ...rev, ...nw.slice(0, S.srs ? Math.max(0, newLeft()) : Math.max(5, S.newPerDay))];      // new words come out of the same daily allowance as Review
}
export function buildReview(max, q=reviewQueue()) {
  let rest;
  if (S.mixNew === 'newFirst') rest = [...q.nw, ...q.rev]; else if (S.mixNew === 'revFirst') rest = [...q.rev, ...q.nw];
  else { rest = []; const a = q.rev, b = q.nw, t = a.length + b.length; let i = 0, j = 0; for (let k = 0; k < t; k++) { if (j >= b.length || (i < a.length && i / (a.length || 1) <= j / (b.length || 1))) rest.push(a[i++]); else rest.push(b[j++]); } }
  const all = [...q.learn, ...rest], cap = max > 0 ? max : S.sessionSize; return cap > 0 ? all.slice(0, cap) : all;
}
export function orderCards(a) {
  if (S.order === 'shuffle') return shuffle(a); if (S.order === 'hard') return a.slice().sort((x, y) => hardness(y) - hardness(x));
  if (S.order === 'due') return a.slice().sort((x, y) => (ST.cards[x.id]?.s ? ST.cards[x.id].d : 9e15) - (ST.cards[y.id]?.s ? ST.cards[y.id].d : 9e15));
  if (S.order === 'weak') return a.slice().sort((x, y) => (recallNow(x.id) ?? 2) - (recallNow(y.id) ?? 2));
  return a;
}
// Custom study presets (the "filtered deck" of other apps).
export function customQueue(kind, arg) {
  const now = Date.now(), t0 = dstart(now), pool = SRC.or ? SRC.or.started() : deckCards({ lessons: LESSONS().concat(customDecks().map(d => d.id)), types: { v: true, c: true, f: true }, extras: true }, { filter: studyable });
  const st = c => ST.cards[c.id];
  if (kind === 'forgot') return pool.filter(c => { const s = st(c), from = dayAdd(t0, 1 - (arg || 1)); return s && ((s.lt || 0) >= from || (s.t >= from && (s.s === 3 || s.s === 1 && s.l > 0 || s.lg === 1))); });
  if (kind === 'ahead') return pool.filter(c => { const s = st(c); return s && s.s === 2 && dstart(s.d) > t0 && dstart(s.d) <= dayAdd(t0, arg || 2) && !(s.t >= t0); }).sort((a, b) => st(a).d - st(b).d);      // not a card answered today: a second answer the same day would only multiply its stability
  if (kind === 'starred') return pool.filter(c => st(c)?.st);
  if (kind === 'leech') return pool.filter(c => { const s = st(c); return s && (s.le || s.l >= 3); }).sort((a, b) => st(b).l - st(a).l);
  if (kind === 'weak') return pool.filter(c => st(c)?.s === 2).sort((a, b) => (recallNow(a.id) ?? 2) - (recallNow(b.id) ?? 2)).slice(0, arg || 30);
  if (kind === 'flag') return pool.filter(c => st(c)?.fl === arg);
  if (kind === 'today') return pool.filter(c => st(c)?.t >= t0);
  return [];
}
// Reviews that fall due on each of the next n days (index 0 = today, including overdue and cards in learning).
// With 'Review all started cards' off, only the deck's cards come back, so only they are counted.
export function forecast(n = 14) {
  const t0 = dstart(), fc = Array(n).fill(0), deck = S.revAll || !S.srs ? null : new Set(deckCards({ lessons: S.lessons, types: S.types, extras: true }).map(c => c.id));
  for (const id in ST.cards) { const s = ST.cards[id]; if (s.su || !s.s || !live(id) || (deck && !deck.has(id))) continue; if (s.s === 2) { const dd = daysBetween(t0, s.d); if (dd < n) fc[Math.max(0, dd)]++; } else fc[0]++; }
  return fc;
}
