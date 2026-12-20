import './shim.mjs';
const { S } = await import('../../js/store.js');
const { loadData, deckCards, CARDS, LESSONS, byL, byLx } = await import('../../js/data.js');
const srs = await import('../../js/srs.js');
const { DAYMS, dstart } = await import('../../js/util.js');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
await loadData();
// ----- data integrity
const all = Object.values(CARDS); ok(all.length > 5000, 'cards indexed: ' + all.length);
ok(deckCards({ lessons: [18], types: { v: true } }).length === 52, 'lesson 18 has 52 official entries, got ' + deckCards({ lessons: [18], types: { v: true } }).length);
ok(deckCards({ lessons: [18], types: { v: true }, extras: true }).length > 52, 'extras add cards');
ok(deckCards({ lessons: [18], types: { v: true }, subs: false }).length < 52, 'sub-entries can be left out');
const ids = new Set(); for (const c of all) { ok(!ids.has(c.id), 'duplicate id ' + c.id); ids.add(c.id); ok(c.ru && c.en != null, 'card has both sides ' + c.id); }
for (const n of LESSONS()) for (const c of byL[n]) ok(c.n === n, 'card lesson');
// ----- FSRS behaviour
const now = Date.UTC(2026, 11, 16, 20); S.algo = 'fsrs'; S.srs = true; S.fuzz = false; S.retention = .9; S.maxIvl = 36500; S.steps = '1 10';
let c = srs.nextState(null, 3, now); ok(c.s === 1 && c.p === 1, 'good on new -> second learning step');
c = srs.nextState(c, 3, now + 10 * 6e4); ok(c.s === 2 && c.i >= 1, 'graduates after steps, interval ' + c.i);
const g1 = c.i; let t = c.d + 1000; const seq = [g1];
for (let k = 0; k < 6; k++) { c = srs.nextState(c, 3, t); ok(c.s === 2, 'stays in review'); seq.push(c.i); t = c.d + 1000; }
for (let k = 1; k < seq.length; k++) ok(seq[k] > seq[k - 1], 'interval grows on Good: ' + seq.join(','));
ok(seq[seq.length - 1] > 60, 'intervals reach months: ' + seq.join(','));
const before = c.i, S0 = c.S; const lapse = srs.nextState(c, 1, t); ok(lapse.s === 3 && lapse.l === 1 && lapse.S < S0, 'lapse lowers stability and relearns');
const h = srs.nextState(c, 2, t), g = srs.nextState(c, 3, t), e = srs.nextState(c, 4, t); ok(h.i <= g.i && g.i <= e.i, `hard<=good<=easy ${h.i},${g.i},${e.i}`);
S.retention = .8; const lo = srs.nextState(c, 3, t).i; S.retention = .95; const hi = srs.nextState(c, 3, t).i; S.retention = .9; ok(lo > hi, 'lower target recall gives longer intervals ' + lo + ' vs ' + hi);
const easyNew = srs.nextState(null, 4, now); ok(easyNew.s === 2 && easyNew.i >= 2, 'easy on new graduates at once: ' + easyNew.i);
ok(Math.abs(srs.retrievability(10, 10) - .9) < 1e-9, 'retrievability is 90% when elapsed = stability');
ok(Math.abs(srs.fsrsInterval(10, .9) - 10) < 1e-9, 'interval at 90% equals stability');
S.maxIvl = 30; ok(srs.nextState(c, 4, t).i <= 30, 'longest interval is respected'); S.maxIvl = 36500;
// ----- SM-2 behaviour
S.algo = 'sm2'; let m = srs.nextState(null, 3, now); m = srs.nextState(m, 3, now + 6e5); ok(m.s === 2 && m.i === S.gradIvl, 'sm2 graduating interval');
const m2 = srs.nextState(m, 3, m.d + 1000); ok(m2.i > m.i, 'sm2 grows'); const m3 = srs.nextState(m2, 1, m2.d + 1000); ok(m3.s === 3 && m3.e < m2.e, 'sm2 lapse'); S.algo = 'fsrs';
// ----- plain mode
S.srs = false; const p = srs.nextState(null, 3, now); ok(p.s === 2, 'without scheduling a right answer marks the card known'); S.srs = true;
// ----- days are counted on the calendar, so a clock change neither skips nor repeats one
{
  const { dayAdd, dkey, dk, daysBetween, uid, sayClean, NOTE, calendarKey, daysTo, studyDayNumber } = await import('../../js/util.js');
  // walk a year back from a fixed evening; every step must land on the previous calendar day (holds in any time zone, with or without clock changes)
  let d = dstart(new Date(2026, 11, 16, 20).getTime()), prev = dk(d), bad = 0;
  for (let i = 0; i < 370; i++) { d = dayAdd(d, -1); const k = dk(d), want = new Date(prev + 'T12:00:00'); want.setDate(want.getDate() - 1); const w = want.getFullYear() + '-' + String(want.getMonth() + 1).padStart(2, '0') + '-' + String(want.getDate()).padStart(2, '0'); if (k !== w) bad++; prev = k; }
  ok(bad === 0, 'walking back a year day by day never skips or repeats a date: ' + bad + ' slips');
  const t0 = new Date(2026, 9, 28, 20).getTime(); for (const n of [1, 3, 5, 10, 40, 200]) ok(daysBetween(t0, dayAdd(t0, n)) === n && dstart(dayAdd(t0, n)) === dayAdd(t0, n), 'a card due in ' + n + ' days falls due on that day');
  // Exercise every local 04:00 boundary, including spring and fall
  // transitions and half-hour shifts in the Lord Howe test environment.
  for (let i=0;i<366;i++) {
    const at=new Date(2026,0,1+i,4).getTime(), prev=at-1;
    const today=calendarKey(at), tomorrow=calendarKey(at,1);
    ok(dkey(prev)===calendarKey(at,-1) && dkey(at)===today, '04:00 study cutoff on '+today);
    ok(dstart(at)===at && dayAdd(prev,1)===at && dstart(prev)===dayAdd(at,-1),'local due time on '+today);
    ok(studyDayNumber(at)===studyDayNumber(prev)+1 && daysBetween(prev,at)===1,'day count on '+today);
    ok(daysTo(today,prev)===0 && daysTo(tomorrow,prev)===1 && daysTo(today,dayAdd(at,1))===-1,
       'exam dates use the local calendar on '+today);
  }
  // a review interval lands on the right study day across the autumn and spring changes
  S.algo = 'sm2'; let r = srs.nextState({ s: 2, d: t0, i: 5, e: 250, r: 3, l: 0, p: 0, t: t0 - 5 * DAYMS }, 3, t0); ok(daysBetween(t0, r.d) === r.i, 'due date matches the interval: ' + r.i + ' vs ' + daysBetween(t0, r.d)); S.algo = 'fsrs';
  // ids made in a burst are all different
  const many = new Set(Array.from({ length: 5000 }, uid)); ok(many.size === 5000, 'ids made in one burst are unique: ' + many.size);
  // grammar labels are not spoken
  ok(sayClean('ста́вить / поста́вить зада́чу (пе́ред + Instr.) + infinitive') === 'ставить, поставить задачу', 'labels are left out of speech: ' + sayClean('ста́вить / поста́вить зада́чу (пе́ред + Instr.) + infinitive'));
  ok(sayClean('Dat. + ну́жен + Nom.') === 'нужен' && sayClean('гора́здо + comparative adj. / adv.') === 'гораздо' && sayClean('страда́ть (+ Instr.) imperf. only') === 'страдать', 'case labels around a word are dropped');
  // no entry carries a Latin letter posing as a Cyrillic one, or the reverse, in its grammar labels
  let mixed = 0; for (const x of all) if (x.t === 'v' && (/(^|[\s(])c(?=[\s)]|$)/.test(x.ru) || /Асс|Gеn|Dаt/.test(x.ru))) mixed++; ok(mixed === 0, 'lookalike letters in entries: ' + mixed);
}
// ----- a card that reached review without FSRS keeps its interval when FSRS takes over
{
  const t = Date.UTC(2026, 11, 16, 20), old = { s: 2, d: t, i: 120, e: 250, r: 9, l: 0, p: 0, t: t - 120 * DAYMS };
  S.algo = 'fsrs'; const g = srs.nextState(old, 3, t), h = srs.nextState(old, 2, t), e = srs.nextState(old, 4, t);
  ok(g.i >= 120, 'good on a 120-day card without memory state keeps it long: ' + g.i); ok(h.i >= 60 && h.i <= g.i && g.i <= e.i, `hard<=good<=easy without memory state ${h.i},${g.i},${e.i}`);
}
// ----- a word repeated word for word in a later lesson is still offered when only that lesson is in the deck
{
  const { ST } = await import('../../js/store.js');
  const keep = { lessons: S.lessons, cards: ST.cards, revAll: S.revAll, npd: S.newPerDay, types: S.types, order: S.newOrder }; S.revAll = true; S.newPerDay = 9999; S.types = { v: true, c: false, f: false }; S.newOrder = 'book'; ST.cards = {};
  let short = 0; for (const n of LESSONS()) { S.lessons = [n]; const want = deckCards({ lessons: [n], types: S.types }).length, got = srs.reviewQueue().newAll; if (got !== want) short++; }
  ok(short === 0, 'every lesson offers all of its own new words when studied alone: ' + short + ' lessons short');
  // ...but once its twin in an earlier lesson has been started, the repeat is not a new word
  { const { byKey } = await import('../../js/data.js'); let pair = null; for (const k in byKey) { const v = byKey[k].filter(x => x.t === 'v' && x.k !== 2); const tw = v.find(x => v.some(y => y !== x && y.en === x.en && y.n < x.n)); if (tw) { pair = [v.find(y => y !== tw && y.en === tw.en && y.n < tw.n), tw]; break; } }
    ok(!!pair, 'the course has an entry repeated word for word in a later lesson'); if (pair) { S.lessons = [pair[1].n]; const before = srs.reviewQueue().newAll; ST.cards[pair[0].id] = { s: 2, d: Date.now() + 9e8, i: 10, e: 250, r: 2, l: 0, p: 0, t: Date.now() }; const after = srs.reviewQueue(); ok(after.newAll === before - 1, 'a repeat of a started word is not offered as new: ' + before + ' -> ' + after.newAll); ST.cards = {}; } }
  S.lessons = keep.lessons; ST.cards = keep.cards; S.revAll = keep.revAll; S.newPerDay = keep.npd; S.types = keep.types; S.newOrder = keep.order;
}
console.log(fail ? fail + ' FAILED' : 'all scheduling and data checks passed', '| FSRS Good-only intervals:', seq.join(', '));
process.exit(fail ? 1 : 0);
