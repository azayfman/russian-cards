// Dictionary mode: the data adds up, a choice yields the right cards, the course is left exactly as it was, and a word
// file that cannot be read does not break anything.   node tools/test/orus.test.mjs
import './shim.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const nodes = new Map();
const node = selector => {
  if (!nodes.has(selector)) nodes.set(selector, { style: { setProperty() { } }, dataset: {}, hidden: true, textContent: '', classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } }, addEventListener() { }, querySelector(s) { return node(selector + ' ' + s); }, querySelectorAll() { return []; }, focus() { }, blur() { }, setAttribute() { }, append() { }, remove() { }, prepend() { }, getBoundingClientRect() { return { width: 100, height: 100, top: 1, left: 1 }; } });
  return nodes.get(selector);
};
document.querySelector = node; document.body.style = {}; document.createElement = () => node('tmp');
// the handlers the modules hang on the page, kept so that a test can fire them
const heard = {}; document.addEventListener = globalThis.addEventListener = (k, f) => { (heard[k] ??= []).push(f); };
const fire = k => { for (const f of heard[k] || []) f({ detail: {} }); };
Object.assign(globalThis, { innerWidth: 430, innerHeight: 932, matchMedia: () => ({ matches: false }), requestAnimationFrame() { }, cancelAnimationFrame() { } });
globalThis.speechSynthesis = { getVoices: () => [], cancel() { }, addEventListener() { }, speak(u) { u.onend && u.onend(); } }; globalThis.SpeechSynthesisUtterance = class { };
// every file the app asks for is noted; a test can make some of them fail, or answer with other contents
const asked = [], disk = globalThis.fetch; let broken = () => false, fake = () => null;
globalThis.fetch = async u => { asked.push(u); if (broken(u)) throw new TypeError('Failed to fetch'); const f = fake(u); return f === null ? disk(u) : { ok: true, status: 200, json: async () => f }; };
const read = f => JSON.parse(readFileSync(new URL('../../data/or/' + f, import.meta.url), 'utf8'));
const ms = f => { const t = performance.now(); f(); return performance.now() - t; };
let checks = 0; const ok = (c, m) => { checks++; assert.ok(c, m); }, eq = (a, b, m) => { checks++; assert.deepEqual(a, b, m); };

// ----- the data: the grid adds up to the files, every id is unique
const IX = read('index.json'); let rows = [];
IX.chunks.forEach(([file, lo, hi, n]) => { const j = read(file); eq([j.w.length, j.w[0][1], j.w[j.w.length - 1][1]], [n, lo, hi], file + ' holds what the index says'); eq([j.lo, j.hi], [lo, hi], file + ' range'); rows = rows.concat(j.w); });
eq(rows.length, IX.total, 'the files hold every word of the index');
ok(new Set(rows.map(r => r[0])).size === rows.length, 'every id is unique');
ok(rows.every((r, i) => !i || rows[i - 1][1] < r[1]), 'words are in frequency order');
ok(rows.every(r => Number.isInteger(r[0]) && typeof r[2] === 'string' && r[2] && typeof r[3] === 'string' && r[3] && IX.cats[r[4]] && IX.levels[r[5]]), 'every row is complete');
const bandOf = rank => IX.bands.findIndex(b => rank >= b[2] && rank <= b[3]);
const grid = IX.cats.map(() => IX.bands.map(() => IX.levels.map(() => 0))); for (const r of rows) grid[r[4]][bandOf(r[1])][r[5]]++;
eq(grid, IX.grid, 'the grid counts the words of the files');
eq(IX.cats.map(c => c[2]), IX.cats.map((c, i) => rows.filter(r => r[4] === i).length), 'category counts');
eq(IX.bands.map(b => b[4]), IX.bands.map((b, i) => rows.filter(r => bandOf(r[1]) === i).length), 'band counts');
eq(IX.levels.map(l => l[1]), IX.levels.map((l, i) => rows.filter(r => r[5] === i).length), 'level counts');

const { S, ST, DEF, logDay } = await import('../../js/store.js');
const { loadData, CARDS, deckCards, OR_N, SRC, live, lessonName, lessonShort, lessonLabel } = await import('../../js/data.js');
const srs = await import('../../js/srs.js');
const session = await import('../../js/session.js');
const or = await import('../../js/orus.js');
await loadData();
Object.assign(S, { sfx: false, haptics: false, xp: false, confetti: false, celeb: false, fx: false, reduceMotion: true, quests: false, lessons: [18, 19], newPerDay: 20, srs: true, revAll: true });
const ids = a => a.map(c => c.id), now = Date.now();
const go = async v => { await or.OR_ACT.orSrc({ dataset: { v }, textContent: '' }); await or.orSettled(); };
const choose = async (bands, cats, levels, skip) => { Object.assign(S, { orBands: bands, orCats: cats, orLevels: levels, orSkip: skip }); or.OR_ACT.orRetry(); await or.orSettled(); return deckCards(); };
const ALLB = IX.bands.map(b => b[0]), ALLC = IX.cats.map(c => c[0]), ALLL = IX.levels.map(l => l[0]);

// ----- run on its own (a fresh start): progress whose word files were never noted, as it arrives by sync
if (process.argv[2] === 'scan') {
  const lost = [read('w05.json').w[10], read('w10.json').w[20]].map(r => 'o:' + r[0]);
  for (const id of lost.concat('o:999999999')) ST.cards[id] = { s: 2, d: now - 864e5, i: 3, e: 250, r: 2, l: 0, p: 0, t: now - 4 * 864e5, m: now };
  Object.assign(S, { src: 'or', orUsed: [] }); await or.orBoot(); await or.orSettled(); const q = srs.reviewQueue();
  ok(or.orOn() && lost.every(id => q.rev.some(c => c.id === id)), 'started words in files nobody noted are found and come up for review');
  eq(S.orUsed, [5, 10], 'and their files are noted for the next start');
  eq(S.orGone, ['o:999999999'], 'a started word that no file holds is remembered');
  console.log('scan: ' + checks + ' checks passed'); process.exit(0);
}
// ----- run on its own: the next start after that reads only what the deck and the noted files need, not every file again
if (process.argv[2] === 'gone') {
  ST.cards['o:999999999'] = { s: 2, d: now - 864e5, i: 3, e: 250, r: 2, l: 0, p: 0, t: now - 4 * 864e5, m: now };
  Object.assign(S, { src: 'or', orUsed: [], orGone: ['o:999999999'] }); await or.orBoot(); await or.orSettled();
  eq(asked.filter(u => /data\/or\/w/.test(u)), ['data/or/w00.json'], 'a word that is gone does not make each start read all 7.7 MB');
  console.log('gone: ' + checks + ' checks passed'); process.exit(0);
}
// ----- run on its own: the first screen of a start waits for the deck's first file, not for a file noted for old reviews
if (process.argv[2] === 'boot') {
  ST.cards['o:' + read('w00.json').w[3][0]] = { s: 2, d: now + 3 * 864e5, i: 3, e: 250, r: 2, l: 0, p: 0, t: now - 4 * 864e5, m: now };
  Object.assign(S, { src: 'or', orBands: ['f7'], orUsed: [0] }); await or.orBoot(); const early = deckCards().length, first = asked.filter(u => /data\/or\/w/.test(u))[0];
  ok(first === 'data/or/w05.json' && early > 0, 'the deck\'s first file comes first: ' + first + ', ' + early + ' words');
  await or.orSettled(); ok(asked.includes('data/or/w00.json') && deckCards().every(c => c.o[1] > 20000), 'the noted file follows, for its reviews only');
  console.log('boot: ' + checks + ' checks passed'); process.exit(0);
}
// ----- run on its own: a damaged index, damaged word files, an empty one
if (process.argv[2] === 'damaged') {
  fake = u => u.endsWith('index.json') ? { total: 1, chunks: [], grid: [], bands: [] } : null; await go('or');
  ok(!or.orOn() && S.src === 'course', 'an index without its lists leaves the app in Course mode');
  // an index whose lists are there but not of the right shape: the Study screen would add them up, so the mode stays closed
  for (const [bad, what] of [[{ ...IX, grid: [[1]] }, 'a grid of the wrong shape'], [{ ...IX, grid: IX.grid.map(g => g.map(r => r.map(() => 'x'))) }, 'counts that are not numbers'], [{ ...IX, chunks: [['../x.json', 1, 2, 3]] }, 'a file name outside data/or'], [{ ...IX, bands: IX.bands.map(b => [b[0]]) }, 'bands without their ranks']]) {
    fake = u => u.endsWith('index.json') ? bad : null; await go('or'); ok(!or.orOn() && S.src === 'course' && !SRC.or, what + ' leaves the app in Course mode');
  }
  fake = u => u.endsWith('w00.json') ? { w: [null, 'x', [1], [7, 'NaN', 'я', 'I', 0, 1, ''], [70001, 1, 'тест', 'a test; trial', 1, 1, 'i', 42], [70002, 2, 'про́ба', 'a try', 0, 1, 'f'], [70003, 3, '  ', 'blank', 0, 1, ''], [70004, 4, 'пусто', ' ', 0, 1, ''], ['x', 5, 'слово', 'word', 0, 1, '']] } : u.endsWith('w01.json') ? { w: [] } : u.endsWith('w02.json') ? {} : null;
  S.orSkip = false; await go('or'); let d = deckCards();
  eq(ids(d), ['o:70001', 'o:70002'], 'rows that cannot be read are left out');
  or.orHome(); or.orCards(); const info = or.orCardInfo(d[0]); ok(/a test/.test(info) && /imperfective/.test(info) && !/42/.test(info), 'the screens and the card sheet draw');
  d = await choose(['f1', 'f3'], ALLC, ALLL, false); eq(d.length, 2, 'an empty word file adds nothing');
  d = await choose(['f4'], ALLC, ALLL, false); or.orHome(); ok(!d.length && /Not saved here yet/.test(node('#v-home').innerHTML), 'a file that is not a word list counts as not there');
  d = await choose([], ALLC, ALLL, false); or.orHome(); ok(/Choose your words/.test(node('#v-home').innerHTML), 'nothing chosen');
  console.log('damaged: ' + checks + ' checks passed'); process.exit(0);
}

// ----- Course mode: nothing of the Dictionary is read, and the deck is what it always was
eq([S.src, S.orBands, S.orSkip], ['course', ['f1'], true], 'defaults: Course mode, Top 500, course words left out');
ok(!S.orCats.includes('part') && S.orCats.length === IX.cats.length - 1 && S.orLevels.length === IX.levels.length, 'defaults: every kind but participles, every level');
await or.orBoot();
ok(!asked.some(u => u.includes('data/or/')), 'starting in Course mode loads no Dictionary file');
const deck0 = ids(deckCards()), keys0 = Object.keys(CARDS).length, queue0 = ids(srs.reviewQueue().nw), courseKeys = new Set(Object.values(CARDS).filter(c => c.t === 'v').map(c => c.key));
ok(deck0.length > 50 && !or.orOn(), 'the course deck is there');

// ----- an index that cannot be read leaves the app in Course mode
broken = u => u.includes('data/or/'); await go('or');
ok(!or.orOn() && S.src === 'course' && !SRC.or, 'no dictionary on the device: still Course mode'); eq(ids(deckCards()), deck0, 'and the course deck is untouched');
broken = () => false;

// ----- Dictionary mode with the defaults. The first switch draws the Study screen before any word file is in: it is "opening", not
// "not saved here", and it carries the offline indicator of the course's Study screen.
const homes = []; session.hooks.refresh = () => { or.orHome(); homes.push(node('#v-home').innerHTML); };
S.status = 'starred'; await go('or'); session.hooks.refresh = () => { };
ok(homes.length && /Opening the dictionary/.test(homes[0]) && homes.every(h => !/Not saved here yet/.test(h)), 'the first switch says the dictionary is opening, not that it is missing');
ok(homes.every(h => /id="home-offline"/.test(h)), 'the Dictionary\'s Study screen shows the offline indicator');
ok(or.orOn() && S.src === 'or' && S.status === 'all' && S.orSt === 'starred', 'Dictionary mode is on; the course\'s "only include" filter is put aside');
eq(asked.filter(u => /data\/or\/w/.test(u)), ['data/or/w00.json'], 'Top 500 reads one word file');
let deck = deckCards();
ok(deck.length > 50 && deck.length < 500, 'Top 500 without the course\'s words: ' + deck.length);
ok(deck.every(c => c.id === 'o:' + c.o[0] && c.t === 'v' && c.n === OR_N && c.o[1] <= 500 && c.ru === c.o[2] && c.alt === c.o[3]), 'Dictionary words are vocabulary cards of the pseudo-lesson');
ok(deck.every((c, i) => !i || deck[i - 1].o[1] < c.o[1]), 'most common first');
ok(deck.every(c => !courseKeys.has(c.key)), 'no word of the course is in it');
eq(deckCards({ types: { v: false, c: true, f: false } }), [], 'there are no verb-table cards in the Dictionary');
ok(deckCards({ lessons: [18], types: { v: true } }).every(c => c.n === 18), 'a named lesson is still the course\'s');
eq([lessonName(OR_N), lessonShort(OR_N), lessonLabel(OR_N)], ['Dictionary', 'Dictionary', 'D'], 'the pseudo-lesson prints as Dictionary');
eq(Object.keys(CARDS).length, keys0, 'the course\'s own cards are not added to');
ok(CARDS[deck[0].id] === deck[0] && CARDS['v:18:' + 'x'] === undefined, 'a Dictionary id finds its card');

// ----- the overlap switch
deck = await choose(['f1'], S.orCats, ALLL, false);
eq(deck.length, or.orCount(), 'with the switch off the deck is the whole choice'); eq(deck.length, 500, 'Top 500 is 500 words');
ok(deck.some(c => courseKeys.has(c.key)), 'and it holds words of the course');
const left = deck.filter(c => courseKeys.has(c.key)).length; deck = await choose(['f1'], S.orCats, ALLL, true);
ok(500 - deck.length >= left && deck.every(c => !courseKeys.has(c.key)), 'with it on they are left out: ' + (500 - deck.length));

// ----- the deck sheet: a choice whose file is not read yet says "Loading…" (never that the file is missing), and each switch counts
// its words within the rest of the choice
{
  const sh = node('#sheet'), html = () => node('#spc').innerHTML, chip = (g, v) => +(new RegExp('data-g="' + g + '" data-v="' + v + '"[^>]*>[^<]*<small>([\\d,]+)</small>').exec(html()) || [, 'NaN'])[1].replace(/,/g, '');
  or.OR_ACT.orDeck(); sh.hidden = false;
  const G = (c, b, l) => IX.grid[IX.cats.findIndex(x => x[0] === c)][IX.bands.findIndex(x => x[0] === b)][IX.levels.findIndex(x => x[0] === l)], sum = (cs, bs, ls) => { let n = 0; for (const c of cs) for (const b of bs) for (const l of ls) n += G(c, b, l); return n; };
  eq([chip('orCats', 'noun'), chip('orCats', 'part'), chip('orBands', 'f8'), chip('orLevels', 'A1')], [sum(['noun'], ['f1'], ALLL), 0, sum(S.orCats, ['f8'], ALLL), sum(S.orCats, ['f1'], ['A1'])], 'a switch counts its words within the rest of the choice');
  or.OR_ACT.orTog({ dataset: { g: 'orBands', v: 'f4' } });
  ok(/Loading…/.test(html()) && !/kept on this device/.test(html()), 'a new choice shows Loading… while its file is read');
  eq(chip('orCats', 'noun'), sum(['noun'], ['f1', 'f4'], ALLL), 'and the counts follow it');
  await or.orSettled(); ok(/words chosen/.test(node('#orTotal').innerHTML), 'then its total');
  S.orBands = ['f1']; sh.hidden = true;
}

// ----- words that arrive while a sheet is sliding shut still reach the Study screen under it
{
  let drawn = 0; const sh = node('#sheet'), home = node('#v-home'), was = sh.classList.contains;
  session.hooks.refresh = () => drawn++; sh.hidden = home.hidden = false; sh.classList.contains = k => k === 'out';
  S.orBands = ['f1', 'f3']; or.OR_ACT.orRetry(); await or.orSettled();
  ok(asked.includes('data/or/w01.json') && drawn > 0, 'the Study screen is redrawn when words arrive under a closing sheet');
  session.hooks.refresh = () => { }; sh.hidden = home.hidden = true; sh.classList.contains = was;
}

// ----- a choice yields exactly its words
const want = (bands, cats, levels) => rows.filter(r => bands.includes(IX.bands[bandOf(r[1])][0]) && cats.includes(IX.cats[r[4]][0]) && levels.includes(IX.levels[r[5]][0])).map(r => 'o:' + r[0]);
for (const [b, c, l] of [[['f2'], ['noun'], ['B1', 'B2']], [['f1', 'f3'], ['verb', 'adv'], ALLL], [['f4'], ALLC, ['none']], [['f2'], [], ALLL], [[], ALLC, ALLL]]) {
  deck = await choose(b, c, l, false); const w = want(b, c, l);
  eq(ids(deck), w, 'choice ' + JSON.stringify([b, c, l])); eq(or.orCount(), w.length, 'and the index counts it without the files');
}
ok(!asked.some(u => /w0[3-9]|w1/.test(u)), 'only the files of the chosen bands were read');

// ----- cards: the short meaning, the whole list, gender and aspect
deck = await choose(['f1', 'f2'], S.orCats, ALLL, false);
const by = w => deck.find(c => c.key === w), byt = by('быть'), otk = by('отказаться');
eq([byt.id, byt.en, byt.pos], ['o:9', 'to be, to exist (there is, there are)', 'v'], 'быть');
eq(or.gloss('in; to, into; on, at, in; per, a; in'), 'in, to, on, per', 'first wording of each sense, four at most, nothing twice');
eq(or.gloss('  friend (informal, familiar), companion '), 'friend (informal, familiar)');
eq(or.gloss('  single sense (' + 'x'.repeat(58) + ') '), 'single sense');
eq(or.gloss(' (' + 'x'.repeat(58) + ')'), '(' + 'x'.repeat(58) + ')');
eq(or.gloss('what; that'), 'what, that'); eq(or.gloss('big, large'), 'big');
ok(deck.every(c => c.en && c.en.length <= 150), 'every card has a short meaning');
ok(by('способ').g === 'm' && by('способ').pos === 'n' && !byt.g, 'nouns carry their gender');
const info = or.orCardInfo(otk).replace(/<[^>]+>/g, '');
ok(/#602/.test(info) && /B2/.test(info) && /perfective/.test(info) && /отказываться/.test(info) && /to turn down/.test(info) && /OpenRussian/.test(info), 'the card sheet lists rank, level, aspect, partner and every meaning');

// ----- the daily queue: new words most common first, started words from their records
let q = srs.reviewQueue();
eq(ids(q.nw), ids(deck.slice(0, 20)), 'twenty new words, the commonest first'); eq([q.learn.length, q.rev.length, q.newAll], [0, 0, deck.length], 'nothing started yet');
S.newOrder = 'random'; eq(ids(srs.reviewQueue().nw), ids(deck.slice(0, 20)), 'whatever the course\'s order of new cards'); S.newOrder = 'book';
const A = deck[0], B = deck[3];
srs.applySrs(A.id, 3, now - 3600e3); srs.markKnown([B.id]); ST.cards[B.id].d = now - 864e5;
q = srs.reviewQueue();
ok(q.learn.includes(A) && q.rev.includes(B) && !q.nw.includes(A) && !q.nw.includes(B) && q.newAll === deck.length - 2, 'a started word is due from its record');
eq(ids(srs.buildReview(5)).slice(0, 1), [A.id], 'the review starts with the word in learning');
srs.patchCard(deck[5].id, { st: 1 }); eq(ids(srs.customQueue('starred')), [deck[5].id], 'custom study looks at Dictionary words');
ok(live(A.id) && !live(deck0[0]) && srs.forecast(3)[0] === 2, 'statistics count Dictionary words only');
// switched off, a started word still comes back for review while "keep reviewing" is on
const d2 = await choose(['f2'], S.orCats, ALLL, false);
q = srs.reviewQueue(); ok(!d2.includes(A) && q.learn.includes(A) && q.rev.includes(B) && q.nw[0] === d2[0], 'words switched off are still reviewed');
S.orRev = false; q = srs.reviewQueue(); ok(!q.learn.includes(A) && !q.rev.includes(B), 'unless "keep reviewing" is off'); S.orRev = true;
S.revAll = false; q = srs.reviewQueue(); ok(q.learn.includes(A) && q.rev.includes(B), 'the course\'s "keep reviewing" switch is a separate one'); S.revAll = true;
deck = await choose(['f1', 'f2'], S.orCats, ALLL, false);

// ----- each deck keeps its own daily limits: new words of one do not use up the allowance of the other
{
  const L = logDay(), was = { ...L }, nw = () => srs.reviewQueue().nw.length; Object.assign(L, { nw: 0, rv: 0, xn: 0, onw: 0, orv: 0, oxn: 0 });
  L.nw = S.newPerDay; L.rv = S.revPerDay; eq(nw(), S.newPerDay, 'a day\'s new course words leave the Dictionary its own new words'); Object.assign(L, { nw: 0, rv: 0 });
  session.startSession('review'); const fresh = session.SES.q.filter(c => !ST.cards[c.id]).slice(0, 5); for (const c of fresh) session.record(c, 3, { srs: true }); session.closeSession();
  eq([fresh.length, L.nw, L.onw], [5, 5, 5], 'Dictionary words count among the day\'s new words, and apart'); eq(nw(), S.newPerDay - 5, 'they use up the Dictionary\'s allowance');
  await go('course'); eq(ids(srs.reviewQueue().nw), queue0, 'but not the course\'s');
  await go('or'); L.onw = S.newPerDay; eq(nw(), 0, 'a full day in the Dictionary'); session.hooks.refresh = () => { };
  { // the session has just ended and a learning step waits: the Study screen says so and still offers more new words
    const a = ST.cards[A.id].d, b = ST.cards[B.id].d; ST.cards[A.id].d = Date.now() + 600e3; ST.cards[B.id].d = Date.now() + 3 * 864e5;
    or.orHome(); const h = node('#v-home').innerHTML; ok(/A short break/.test(h) && /data-act="orMoreNew"/.test(h), 'while a learning step waits, "Learn 10 more" is offered');
    ST.cards[A.id].d = a; ST.cards[B.id].d = b;
  }
  or.OR_ACT.orMoreNew(); session.closeSession(); eq([L.oxn, L.xn || 0, nw()], [10, 0, 10], '"Learn 10 more" there raises the Dictionary\'s limit only');
  await go('course'); eq(ids(srs.reviewQueue().nw), queue0, 'the course\'s queue is still what it was'); await go('or');
  for (const c of fresh) delete ST.cards[c.id]; for (const k in L) delete L[k]; Object.assign(L, was);
}

// ----- study modes on Dictionary words
ok(session.startSession('learn'), 'multiple choice starts'); let s = session.SES;
ok(s.q.length === S.sessionSize && s.q.every(c => c.n === OR_N), 'a round of Dictionary words');
ok(s.pool.length >= 20 && s.pool.length <= 900 && s.pool.every(c => c.n === OR_N), 'wrong choices come from a few hundred Dictionary words: ' + s.pool.length);
ok(s.cur.opts.length === S.mcN && new Set(s.cur.opts).size === S.mcN && s.cur.opts.includes(s.cur.ans), 'four different choices, one of them right');
session.closeSession();
ok(session.startSession('review') && session.SES.q[0] === A, 'the review opens on the Dictionary queue');
// the switch can take keyboard focus under the session: switching there would leave the rest of the session's answers unsaved
await or.OR_ACT.orSrc({ dataset: { v: 'course' }, textContent: '' }); ok(or.orOn() && S.src === 'or' && SRC.or && CARDS[A.id] === A, 'the deck is not switched under an open session'); session.closeSession();
Object.assign(S, { testRuEn: true, testEnRu: false, testListen: false, testMC: false, testTF: false });
const typed = (card, text) => { session.startSession('test', [card]); const t = session.SES; node('#tin').value = text; session.checkWrite(false); clearTimeout(t.timer); const r = t.ans[0].ok; session.closeSession(); return r; };
ok(typed(otk, 'to refuse') && typed(otk, 'to decline') && typed(otk, 'relinquish') && !typed(otk, 'to agree'), 'any meaning the word lists is right, another is not');
ok(!typed(deckCards({ lessons: [18], types: { v: true } })[0], 'zzz'), 'course cards are checked as before');
Object.assign(S, { testRuEn: false, testEnRu: true });
ok(typed(otk, 'отказаться') && typed(otk, 'отказываться') && !typed(otk, 'закрыть'), 'the aspect partner is accepted for the Russian');
Object.assign(S, { testRuEn: true, testListen: true });
for (const m of ['cards', 'write', 'listen', 'match', 'blitz', 'test', 'auto', 'stress', 'spell', 'gender', 'speak', 'script']) { ok(session.startSession(m), m + ' starts on the Dictionary deck'); ok(session.SES.q.some(c => c.n === OR_N) || session.MODES[m].noCards, m + ' has Dictionary words'); session.closeSession(); }

// ----- back to the course and again to the Dictionary: both decks and their progress are kept
await go('course');
ok(!or.orOn() && S.src === 'course' && S.status === 'starred' && !SRC.or, 'Course mode again, with its filter back'); S.status = 'all';
eq(ids(deckCards()), deck0, 'the course deck is exactly what it was'); eq(Object.keys(CARDS).length, keys0, 'and so are its cards');
ok(CARDS[A.id] === undefined && !live(A.id) && live(deck0[0]), 'the course does not see Dictionary words');
eq(ids(srs.reviewQueue().nw), queue0, 'the course queue is what it was'); q = srs.reviewQueue();
ok(!q.learn.some(c => c.n === OR_N) && !q.rev.some(c => c.n === OR_N), 'Dictionary reviews stay out of the course');
ok(ST.cards[A.id].s === 1 && ST.cards[B.id].s === 2, 'Dictionary progress is kept while the course is on');
const K = CARDS[deck0[0]]; srs.applySrs(K.id, 3, now - 3600e3);
ok(srs.reviewQueue().learn.includes(K), 'a course card is studied');
eq(or.orExport(), { v: 1, used: [0] }, 'a backup notes which word file holds started words');
await go('or');
eq(ids(deckCards()), ids(deck), 'the Dictionary deck is back'); q = srs.reviewQueue();
ok(q.learn.includes(A) && q.rev.includes(B) && !q.learn.includes(K) && ST.cards[K.id].s === 1, 'with its progress, and the course\'s is kept');

// ----- a word file that cannot be read
broken = u => /w0[3-9]|w1/.test(u);
deck = await choose(['f1', 'f2', 'f3', 'f4', 'f5'], ALLC, ALLL, false);      // Top 10,000 needs w00 to w03; the last one is not there
eq([deck.length, or.orCount()], [5000, 10000], 'a file that fails leaves the words that did load');
ok(srs.reviewQueue().nw.length === 20 && session.startSession('learn'), 'and studying goes on'); session.closeSession();
or.orHome(); ok(/Top 10,000/.test(node('#v-home').innerHTML), 'the Study screen draws');
ok(/5,000 not on this device yet/.test(node('#v-home').innerHTML) && !/Not saved here yet/.test(node('#v-home').innerHTML), 'and its deck row says how many words are not on this device');
broken = () => false; or.OR_ACT.orRetry(); await or.orSettled();
eq(deckCards().length, 10000, 'trying again loads the rest');
{ // a course entry that teaches two words leaves out both («наве́рно / наве́рное», «нуль, ноль»)
  const { norm } = await import('../../js/util.js'), two = ['наверное', 'ноль'];
  ok(two.every(k => rows.some(r => norm(r[2]) === k && r[1] <= 10000)), 'these words are in the Top 10,000');
  ok(two.every(k => Object.values(CARDS).some(c => c.t === 'v' && c.key !== k && c.key.includes(k))), 'and the second word of a course entry');
  deck = await choose(['f1', 'f2', 'f3', 'f4', 'f5'], ALLC, ALLL, true); ok(two.every(k => !deck.some(c => c.key === k)), 'every word of a course entry is left out, not only the first: ' + two.filter(k => deck.some(c => c.key === k)));
}

// ----- everything: all 89,863 words, and how long the screens take
const t0 = performance.now(); deck = await choose(ALLB, ALLC, ALLL, false); const tLoad = performance.now() - t0;
{
  const before=ids(deck);
  const alpha=deck.slice().sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
  for (const limit of [0,1,60,160,5000,25000,deck.length])
    eq(ids(or.alphabeticalPage(deck,limit)),ids(alpha.slice(0,limit)), 'alphabetical page matches a full stable sort at '+limit);
  eq(ids(deck),before,'alphabetical paging leaves the frequency deck untouched');
  const prior=deck[110], excluded=deck[108];
  for (let i=0;i<30;i++) {
    const cards=SRC.or.drawRound(15,c=>c!==excluded,[prior.id,prior.id,'o:999999999',excluded.id]);
    ok(cards[0]===prior && !cards.includes(excluded) && new Set(cards).size===15,
       'eligible misses before unique random cards, seed '+i);
  }
  eq(ids(SRC.or.drawRound(15,c=>c===prior || c===excluded,[prior.id])),[prior.id,excluded.id],
     'an exhausted sample only includes eligible words');
}
eq(deck.length, IX.total, 'every word is in the deck'); eq(new Set(ids(deck)).size, IX.total, 'once');
eq(Object.keys(CARDS).length, keys0, 'the course\'s own cards are still not added to');
or.orRows(); const stats = await import('../../js/stats.js');
let filtered, cached;
const time = {
  'load and index every file': tLoad,
  'deck after a change of choice': ms(() => { S.orSkip = true; filtered = deckCards(); }),
  'deck again (cached)': ms(() => { cached = deckCards(); }),
  'daily queue': ms(() => srs.reviewQueue()), 'Study screen': ms(() => or.orHome()), 'Cards tab': ms(() => or.orCards()), 'Progress tab': ms(() => stats.renderStats()),
  'start a review': ms(() => session.startSession('review')), 'start multiple choice': (session.closeSession(), ms(() => session.startSession('learn'))), 'start match': (session.closeSession(), ms(() => session.startSession('match'))),
  'start the stress trainer': (session.closeSession(), ms(() => session.startSession('stress'))),
};
session.closeSession();
ok(/of 89863 cards studied|of 89,863 cards studied/.test(node('#v-stats').innerHTML) && /Whole dictionary/.test(node('#v-stats').innerHTML), 'the Progress tab counts the whole dictionary');
// Test cache reuse directly, including the first read after a filter
// change. Report the first timing as before, but budget the median of five
// reads so an isolated scheduler or garbage collection pause cannot fail it.
ok(filtered !== deck && filtered.length < deck.length && cached === filtered, 'changed filters rebuild the deck once');
const reads = [time['deck again (cached)']];
while (reads.length < 5) {
  reads.push(ms(() => { cached = deckCards(); }));
  ok(cached === filtered, 'unchanged filters reuse the same deck');
}
ok(time['daily queue'] < 60 && time['Study screen'] < 120 && reads.sort((a,b)=>a-b)[2] < 5,
   'the Study screen does not walk the deck: ' + JSON.stringify({time,reads}));
// a rare word scheduled from its card sheet: its file is noted when the app is put away, so it is read at the next start
const rare = deck.find(c => c.o[1] > 45000 && c.o[1] < 50000); srs.reschedule(rare.id, 0); eq(S.orUsed, [0], 'not noted yet');
document.hidden = true; fire('visibilitychange'); document.hidden = false; eq(S.orUsed, [0, rare.ch], 'noted when the app is hidden');
// 'Due today' on a new word (srs.js reschedule) puts it first in today's new words, as it does for the course
ok(!ST.cards[rare.id].s && srs.reviewQueue().nw[0] === rare && srs.reviewQueue().nw.length === 20, 'a new word asked for today comes first');
// with every word read, a search that finds nothing has looked everywhere: no "Search the whole dictionary" that would do nothing
{
  const q = v => { for (const f of heard.input || []) try { f({ target: { id: 'orq', value: v } }); } catch (e) { } or.orRows(); return node('#orlist').innerHTML; };
  ok(!/data-act="orAll"/.test(q('zzzq')) && /Try another spelling\./.test(q('zzzq')), 'nothing to widen once every word is read');
  deck = await choose(['f1'], ALLC, ALLL, false); ok(/data-act="orAll"/.test(q('дом')) && /not only your deck/.test(q('дом')), 'a deck smaller than what is read still offers the rest');
  q(''); deck = await choose(ALLB, ALLC, ALLL, false);
}
S.orSkip = false; await go('course');
eq(ids(deckCards()), deck0, 'with every word loaded, the course deck is still exactly what it was');
eq(or.orExport().used, [0, 7], 'used files are remembered');

// ----- in a fresh start each: progress whose files were never noted, and damaged files
const { spawnSync } = await import('node:child_process'), { fileURLToPath } = await import('node:url');
for (const k of ['scan', 'gone', 'boot', 'damaged']) { const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), k], { encoding: 'utf8' }), out = (r.stdout + r.stderr).trim(); ok(r.status === 0, k + ' failed:\n' + out); console.log(out.split('\n').pop()); }
console.log(checks + ' checks passed');
for (const k in time) console.log('  ' + (time[k].toFixed(1) + ' ms').padStart(10) + '  ' + k + ' (all ' + IX.total + ' words)');
process.exit(0);
