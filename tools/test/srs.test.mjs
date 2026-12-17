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
console.log(fail ? fail + ' FAILED' : 'all scheduling and data checks passed', '| FSRS Good-only intervals:', seq.join(', '));
process.exit(fail ? 1 : 0);
