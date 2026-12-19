// Round two of the review, the test gaps it found in the study engine: how multiple-choice options are built (mode-choice#14),
// the new-word introduction and its undo (flashcards#13, session-engine#15), Today's plan sizes (today#10), editing your own cards
// (custom-cards#15), and a performance budget with a year of use (perf#11). Invariants only, so a change of wording or layout passes.
//   node tools/test/r2-course-gaps.test.mjs
import './shim.mjs';
const nodes = new Map();
const node = sel => {
  if (!nodes.has(sel)) nodes.set(sel, { style: { setProperty() { } }, dataset: {}, hidden: true, value: '', innerHTML: '', textContent: '', classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } }, addEventListener() { }, querySelector() { return null; }, querySelectorAll() { return []; }, setAttribute() { }, removeAttribute() { }, focus() { }, appendChild() { }, append() { }, prepend() { }, insertAdjacentHTML() { }, remove() { }, children: [], offsetWidth: 0 });
  return nodes.get(sel);
};
document.querySelector = node; document.body.style = {}; document.createElement = () => node('tmp');
Object.assign(globalThis, { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: false }), requestAnimationFrame() { }, cancelAnimationFrame() { } });
globalThis.speechSynthesis = { getVoices: () => [], cancel() { }, addEventListener() { }, speak(u) { u.onend && u.onend(); } }; globalThis.SpeechSynthesisUtterance = class { };
const { S, ST, META } = await import('../../js/store.js');
const D = await import('../../js/data.js');
const { norm } = await import('../../js/util.js');
const session = await import('../../js/session.js');
const srs = await import('../../js/srs.js');
await D.loadData();
Object.assign(S, { sfx: false, haptics: false, xp: false, confetti: false, celeb: false, fx: false, reduceMotion: true });
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; if (fails < 30) console.log('FAIL', m); } };
const wait = ms => new Promise(r => setTimeout(r, ms));

// ----- multiple choice: for every word of four lessons, both ways: the answer once, distinct options, no second right answer
let qs = 0;
for (const n of [5, 18, 27, 105]) {
  const cs = D.byL[n].filter(c => c.t === 'v'); session.startSession('learn', cs);      // the options come from the session's pool
  for (const c of cs) for (const dir of ['ru', 'en']) {
  const q = session.makeQ(c, 'mc', dir), opts = session.mcOptions(q, 4), key = o => q.ruAns ? norm(o) : String(o).toLowerCase().trim(); qs++;
  const where = `${c.ru} (${dir === 'ru' ? 'RU→EN' : 'EN→RU'})`;
  ok(opts.length >= 3 && opts.length <= 4, where + ': ' + opts.length + ' options');
  ok(new Set(opts.map(key)).size === opts.length, where + ': two options read the same: ' + opts.join(' | '));
  ok(opts.filter(o => key(o) === key(q.ans)).length === 1, where + ': the answer is there once');
  for (const o of opts) {
    if (key(o) === key(q.ans)) continue;
    const oc = q.oc && q.oc[o];
    if (oc && q.ruAns) ok(oc.en.toLowerCase() !== c.en.toLowerCase(), `${where}: «${o}» means the same as the answer`);
    if (oc && !q.ruAns) ok(norm(oc.ru) !== norm(c.ru), `${where}: «${o}» belongs to the same Russian`);
  }
  }
  session.closeSession();
}
ok(qs > 400, 'questions built: ' + qs);

let introTested = false;
// ----- a new word's introduction: "I know this" marks it known, and Back undoes exactly that
{
  const c = D.byL[19].filter(x => x.t === 'v')[30], c2 = D.byL[19].filter(x => x.t === 'v')[31];
  delete ST.cards[c.id]; delete ST.cards[c2.id]; S.introNew = true; S.srs = true;
  session.startSession('review', [c, c2]); const s = session.SES;      // Review introduces a new word first (S.introNew)
  if (s && s.introShown) { introTested = true;
    session.introNext(true); await wait(20);
    ok(ST.cards[c.id] && ST.cards[c.id].s, 'I know this gives the word a schedule');
    s.busy = false; session.undo(); await wait(20);
    ok(!ST.cards[c.id] || !ST.cards[c.id].s, 'Back after I know this leaves the word new again');
  } else ok(true, 'introductions are off in this build');
  session.closeSession(); S.introNew = false;
}

// ----- Today: a longer sitting never plans less, and the estimate stays near the minutes chosen
{
  const today = await import('../../js/today.js'), lab = { sent: true, due: 4, weak: [], quick: true, pass: { words: 150, nq: 4 }, hear: { nq: 4 } };
  const sizes = [10, 20, 30, 45].map(m => { const p = today.plan(m, lab); return { m, p, items: p.reduce((a, s) => a + (s.n || 1), 0), est: today.planMinutes(p) }; });
  for (let i = 1; i < sizes.length; i++) ok(sizes[i].items >= sizes[i - 1].items, `Today: ${sizes[i].m} minutes plan no less than ${sizes[i - 1].m}`);
  for (const x of sizes) { ok(x.p.every(s => s.k && (s.n == null || s.n > 0)), `Today ${x.m}: every step has something to do`); ok(x.est <= x.m * 1.6 + 3, `Today ${x.m}: estimated ${x.est} minutes`); }
  ok(sizes[3].p.some(s => s.k === 'hear') && !sizes[0].p.some(s => s.k === 'hear'), 'Today: a passage by ear at 45 minutes only');
}

// ----- your own cards: an edit of one side keeps the progress, of both sides starts over; a deck move moves the card
{
  const br = await import('../../js/browse.js');
  const u = br.newCustom("пробное сло'во", 'trial word', D.CUSTOM0); ok(u && D.CARDS[u.id], 'a card of your own is made');
  ST.cards[u.id] = { s: 2, d: Date.now() + 864e5, i: 3, r: 2 };
  br.editCustom(u.id, "пробное сло'во", 'test word', D.CUSTOM0); ok(ST.cards[u.id] && ST.cards[u.id].s === 2 && D.CARDS[u.id].en === 'test word', 'a new English keeps the schedule');
  br.editCustom(u.id, "друго'е сло'во", 'another word', D.CUSTOM0); ok(ST.cards[u.id].s === 0 && ST.cards[u.id].rs > 0, 'a new card on both sides starts over even after sync');
  ST.decks.push({ id: D.CUSTOM0 + 7, name: 'Trial deck' }); br.editCustom(u.id, "друго'е сло'во", 'another word', D.CUSTOM0 + 7);
  ok((D.byL[D.CUSTOM0 + 7] || []).some(c => c.id === u.id) && !(D.byL[D.CUSTOM0] || []).some(c => c.id === u.id), 'a deck move moves the card');
  br.deleteCustoms([u.id]); ok(!D.CARDS[u.id] && !ST.custom.some(x => x.id === u.id), 'and it can be deleted');
  ST.decks = ST.decks.filter(d => d.id !== D.CUSTOM0 + 7);
}

// ----- performance budget: a year of use (every card scheduled, a review log entry a day) stays quick to plan and small to save
{
  const ids = Object.keys(D.CARDS), now = Date.now(); let i = 0;
  for (const id of ids) { i++; ST.cards[id] = { s: 2, d: now + ((i % 60) - 20) * 864e5, i: 1 + (i % 90), e: 250, r: 3 + (i % 7), l: i % 5 ? 0 : 1, p: 0, t: now - (i % 365) * 864e5, S: 1 + (i % 90), D: 5 }; }
  Object.assign(S, { lessons: D.LESSONS(), types: { v: true, c: true, f: true } });
  let t = performance.now(); const q = srs.reviewQueue(); const tq = performance.now() - t;
  t = performance.now(); const all = D.deckCards({ lessons: D.LESSONS(), types: { v: true, c: true, f: true }, extras: true }); const td = performance.now() - t;
  t = performance.now(); const json = JSON.stringify(ST.cards); const ts = performance.now() - t;
  ok(q && tq < 2500, `review queue for ${ids.length} scheduled cards: ${tq.toFixed(0)} ms`);
  ok(all.length > 5000 && td < 600, `the whole deck: ${td.toFixed(0)} ms`);
  ok(ts < 400 && json.length < 2.5e6, `saving the schedules: ${ts.toFixed(0)} ms, ${(json.length / 1e6).toFixed(2)} MB`);
  console.log(`budget: ${ids.length} cards, review queue ${tq.toFixed(0)} ms, deck ${td.toFixed(0)} ms, schedules ${(json.length / 1e6).toFixed(2)} MB in ${ts.toFixed(0)} ms`);
  for (const id of ids) delete ST.cards[id];
}

console.log(fails ? `${fails} of ${checks} engine-gap checks failed` : `r2-course gaps: all ${checks} checks passed (${qs} multiple-choice questions${introTested ? ', the introduction and its undo' : ', no introduction shown'})`);
process.exit(fails ? 1 : 0);
