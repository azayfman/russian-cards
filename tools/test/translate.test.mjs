// Tests for the Translation mode: the built sentences (data/tr, from tools/build_tr.py) and js/translate.js.
//   node tools/test/translate.test.mjs
import './shim.mjs';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { compile, accepts, norm, check } from '../../js/trmatch.js';

let fails = 0, n = 0;
const ok = (c, what) => { n++; if (!c) { fails++; if (fails <= 40) console.log('FAIL ' + what); } };
const eq = (got, want, what) => ok(JSON.stringify(got) === JSON.stringify(want), `${what}\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
const root = new URL('../../', import.meta.url), read = p => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const plain = s => s.replace(/\u0301/g, '');

// ---------------------------------------------------------------- the built data
if (!existsSync(new URL('data/tr/index.json', root))) { console.log('data/tr/index.json is missing: run python tools/build_tr.py first'); process.exit(1); }
const index = read('data/tr/index.json'), course = read('data/course.json'), lessons = Object.keys(index.lessons);
const onDisk = readdirSync(new URL('data/tr/', root)).filter(f => /^t\d+\.json$/.test(f)).sort();
eq(onDisk, lessons.map(l => `t${l}.json`).sort(), 'the index lists exactly the lesson files in data/tr');
let total = 0, patterns = 0; const everywhere = new Map(), FILES = {};
for (const l of lessons) {
  const L = index.lessons[l], f = FILES[l] = read(`data/tr/t${l}.json`), where = `t${l}.json`, seen = new Set();
  ok(String(f.n) === l && Array.isArray(f.secs) && Array.isArray(f.items) && f.items.length > 0, `${where}: has n, secs and items`);
  ok(course.vocab[l], `${where}: lesson ${l} is a lesson of the course`);
  const cnt = f.secs.map(() => [0, 0, 0]), sid = f.secs.map(() => ['', '', '']);
  for (const it of f.items) {
    const at = `${where} ${it[0]} «${String(it[2]).slice(0, 40)}»`; total++;
    ok(Array.isArray(it) && it.length === 9 && /^[\w-]{4}$/.test(it[0]) && Number.isInteger(it[1]) && it[1] >= 0 && it[1] < f.secs.length && typeof it[2] === 'string' && typeof it[3] === 'string' && Array.isArray(it[4]) && Array.isArray(it[5]) && [1, 2, 3].includes(it[6]) && typeof it[7] === 'string' && Array.isArray(it[8]), `${at}: the row has the nine fields`);
    ok(!seen.has(it[0]), `${at}: the id is used twice in the lesson`); seen.add(it[0]);
    ok(/[а-яё]/i.test(it[2]) && !/[а-яё]/i.test(it[3]) && /[a-z]/i.test(it[3]), `${at}: Russian on the Russian side, English on the English side`);
    for (const [lang, canon, pats] of [['ru', it[2], it[4]], ['en', it[3], it[5]]]) {
      patterns += pats.length;
      for (const p of pats) { try { compile(lang, '', [p]); } catch (e) { ok(false, `${at}: ${lang} pattern does not compile (${e.message}): ${p}`); } }
      let cp = null; try { cp = compile(lang, canon, pats); } catch (e) { ok(false, `${at}: the ${lang} side does not compile: ${e.message}`); }
      if (cp) { ok(accepts(cp, canon), `${at}: the ${lang} side does not accept its own sentence`); ok(accepts(cp, plain(canon).toUpperCase().replace(/[.,!?]/g, '')), `${at}: the ${lang} side should not mind capitals, punctuation or stress marks`); ok(!accepts(cp, 'zzz'), `${at}: the ${lang} side accepts anything`); }
    }
    const key = norm('ru', it[2]).join(' '); ok(!everywhere.has(key), `${at}: the same Russian sentence as ${everywhere.get(key)}`); everywhere.set(key, at);
    for (const w of it[8]) { const m = /^(?:(\d+)\.)?(\d+)$/.exec(String(w)), rows = m && course.vocab[m[1] || l]; ok(!!rows && +m[2] < rows.length && (typeof w === 'number') === !m[1], `${at}: W: ${w} is not a word of the course`); }
    if (cnt[it[1]]) { cnt[it[1]][it[6] - 1]++; sid[it[1]][it[6] - 1] += it[0]; }
  }
  eq(L.n, f.items.length, `${where}: the index counts its sentences`);
  eq(L.d, [0, 1, 2].map(d => f.items.filter(it => it[6] === d + 1).length), `${where}: the index counts them by difficulty`);
  eq(L.secs.map(s => s.slice(0, 3)), f.secs, `${where}: the index names the same sections`);
  eq(L.secs.map(s => s[4]), cnt, `${where}: the index counts each section by difficulty`);
  eq(L.secs.map(s => s[3]), cnt.map(c => c[0] + c[1] + c[2]), `${where}: the index counts each section`);
  eq(L.secs.map(s => s[5]), sid, `${where}: the index holds the ids of each section by difficulty`);
  ok(new Set(f.secs.map(s => s[0])).size === f.secs.length && f.secs.every(s => /^[a-z0-9][a-z0-9.\-]*$/.test(s[0]) && s[1]), `${where}: section keys are unique and every section has a title`);
  ok(cnt.every(c => c[0] + c[1] + c[2] > 0), `${where}: no empty section`);
}
eq(index.total, total, 'the index holds the grand total');
ok(total > 0, 'there is at least one sentence');

// ---------------------------------------------------------------- the mode
// Progress that was damaged in storage must not stop the mode: it is put there before the module is first loaded.
localStorage.setItem('rc3t', JSON.stringify({ v: 1, seen: { '21r': 'abc', bad: 'xxxx', '21e': 7 }, due: { '21r:abcd': [1, 99], x: 3, '21e:abcd': 'soon' }, n: 'many', ok: [[21, 'r', 'abcd', '', 'p', 'm', 1], 'junk', [21, 'q', 'abcd', 'a', 'p', 'm', 1]], day: [1, 2] }));
const nodes = new Map();
const node = sel => { if (!nodes.has(sel)) nodes.set(sel, { style: { setProperty() { } }, dataset: {}, hidden: true, classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } }, addEventListener() { }, querySelector() { return null; }, querySelectorAll() { return []; }, focus() { }, blur() { }, select() { }, setAttribute() { }, append() { }, remove() { }, prepend() { }, scrollIntoView() { }, getBoundingClientRect() { return { width: 100, height: 100, top: 1, left: 1 }; } }); return nodes.get(sel); };
document.querySelector = node; document.body.style = {}; document.body.append = () => { }; document.createElement = () => node('tmp');
Object.assign(globalThis, { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: false }), requestAnimationFrame() { }, cancelAnimationFrame() { } });
globalThis.speechSynthesis = { getVoices: () => [], cancel() { }, addEventListener() { }, speak(u) { u.onend && u.onend(); } }; globalThis.SpeechSynthesisUtterance = class { };
const { S } = await import('../../js/store.js');
const { loadData, CARDS } = await import('../../js/data.js');
await loadData();
const tr = await import('../../js/translate.js'), T = tr.trTest;
Object.assign(S, { sfx: false, haptics: false, xp: false, confetti: false, celeb: false, fx: false, reduceMotion: true, tts: false });
eq(T.store(), { v: 1, seen: {}, due: {}, n: {}, ok: [], day: {} }, 'damaged progress is read as no progress');
for (const junk of [null, 7, 'x', [], { v: 1, seen: [], due: null, ok: {}, n: 3 }, { seen: { '21r': 'ab' }, due: { '21r:ab': [1, 0] } }]) { tr.trImport(junk, true); eq(T.store(), { v: 1, seen: {}, due: {}, n: {}, ok: [], day: {} }, 'a damaged backup is read as no progress'); }
const ix = await T.index(); ok(ix.ok && ix.total === total, 'the mode reads the index: ' + ix.total + ' of ' + total);
const L1 = lessons.map(Number).sort((a, b) => a - b)[0], L2 = lessons.map(Number).sort((a, b) => a - b).slice(-1)[0];

// picking: nothing repeats before the whole range has been seen in that direction, and a round never asks a sentence both ways
for (const [dir, picked, per] of [['ru', [L1], 10], ['en', [L1], 40], ['mix', [L1], 10], ['mix', [...new Set([L1, L2])], 20]]) {
  tr.trReset(); Object.assign(S, { trScope: 'pick', trL: picked, trSec: [], trD: [1, 2, 3], trN: per, trDir: dir }); T.fixSet();
  const pool = T.pool(), dirs = dir === 'mix' ? ['r', 'e'] : [dir === 'ru' ? 'r' : 'e'], all = pool.length * dirs.length, seen = new Set(); let rounds = 0, bad = '';
  eq(pool.length, picked.reduce((a, l) => a + index.lessons[l].n, 0), `the range of ${dir} ${picked} is every sentence of the lessons`);
  while (seen.size < all && rounds < 500) {
    const list = T.plan({}); rounds++; if (!list.length) { bad = 'an empty round'; break; }
    if (new Set(list.map(x => x.n + ':' + x.id)).size !== list.length) bad = 'a sentence twice in one round';
    if (list.length > per) bad = 'a round longer than asked for';
    for (const x of list) { const k = x.n + x.dir + ':' + x.id; if (!dirs.includes(x.dir)) bad = 'a direction that was not chosen'; if (seen.has(k) && seen.size < all) bad = `${k} came again with ${all - seen.size} still new`; seen.add(k); T.markSeen(x.n + x.dir, x.id); }
    if (bad) break;
  }
  ok(!bad, `picking ${dir} in lesson(s) ${picked}: ${bad}`); ok(seen.size === all, `picking ${dir} in lesson(s) ${picked}: ${seen.size} of ${all} seen after ${rounds} rounds`);
  ok(rounds <= Math.ceil(all / Math.min(per, pool.length)) + 2, `picking ${dir} in lesson(s) ${picked}: ${rounds} rounds for ${all} is too many`);
  const lap = T.plan({}); ok(lap.length === Math.min(per, pool.length) && lap.every(x => seen.has(x.n + x.dir + ':' + x.id)), 'once all are seen a second lap starts');
}
// sections and difficulty narrow the range
{ tr.trReset(); const sc = index.lessons[L1].secs[0]; Object.assign(S, { trScope: 'pick', trL: [L1], trSec: [L1 + ':' + sc[0]], trD: [1, 2, 3], trDir: 'ru', trN: 5 }); T.fixSet(); eq(T.pool().length, sc[3], 'a picked section is the whole range');
  S.trD = [1]; T.fixSet(); eq(T.pool().length, sc[4][0], 'a picked difficulty narrows it'); S.trSec = ['999:nothing']; S.trD = [1, 2, 3]; T.fixSet(); eq(T.pool().length, index.lessons[L1].n, 'a pick outside the lessons means every section'); }

// a round: a miss comes back at the end of the round and the next day; "I was right" is remembered
tr.trReset(); Object.assign(S, { trScope: 'pick', trL: [L1], trSec: [], trD: [1, 2, 3], trN: 5, trDir: 'ru', typo: 'en' });
await T.start({}); let s = T.state();
const cont = () => { const c = T.state() && T.state().cur; if (c) c.t1 = 0; tr.TR_ACT.trCont(); };      // Continue, tapped a moment after the answer was marked
ok(s && s.q.length === 5 && s.total === 5 && tr.trBusy(), 'a round of five starts');
{ const x = s.cur.x, key = x.n + x.dir + ':' + x.id, wrong = 'surely nobody would write this';
  ok(x.dir === 'r' && x.it && T.sideOf(x).lang === 'en', 'Russian is shown and English is typed');
  ok(T.judge(x, x.it[3]).ok && !T.judge(x, wrong).ok, 'the model answer is right and nonsense is not');
  T.mark(wrong, false); ok(s.cur.done && !s.cur.ok && s.wrong === 1, 'a wrong answer is marked wrong');
  eq(T.store().due[key], [T.dn() + 1, 0], 'a missed sentence is due the next day');
  tr.TR_ACT.trCont(); ok(s.pos === 0 && s.cur.x === x && s.go, 'Continue right after Check (the second tap of a double tap) leaves the answer on screen');
  cont(); ok(s.q.length === 6 && s.q[5].again && s.q[5].id === x.id && s.cleared === 0, 'and it comes back at the end of the round');
  const y = s.cur.x, ky = y.n + y.dir + ':' + y.id; T.mark('Surely nobody would write THIS!', false); ok(!s.cur.ok, 'the same nonsense is wrong for the next sentence too');
  T.override(); ok(s.cur.ok && s.right === 1 && s.wrong === 1 && !T.store().due[ky] && !s.missed.has(ky), '"I was right" counts the answer as correct and clears the miss');
  eq(T.store().ok.map(r => r.slice(0, 4)), [[y.n, 'r', y.id, 'Surely nobody would write THIS!']], 'the answer is kept');
  cont(); ok(s.q.length === 6 && s.cleared === 1, 'and the sentence does not come back');
  ok(T.judge(y, wrong).ok && T.judge(y, wrong).mine && T.judge(y, 'surely, nobody would write this.').ok, 'a remembered answer is accepted afterwards, whatever its capitals and punctuation');
  ok(!T.judge(x, wrong).ok && !T.judge(Object.assign({}, y, { dir: 'e', cp: null }), wrong).ok, 'but only for that sentence and that direction');
  const saved = tr.trExport(); tr.trReset(); ok(!T.judge(y, wrong).ok, 'a reset forgets it'); tr.trImport(saved, true); ok(T.judge(y, wrong).ok, 'and a backup brings it back');
  tr.trImport(saved, false); eq(T.store().ok.length, 1, 'merging the same backup twice keeps one copy');
  while (s.pos < s.q.length && !s.fin) { const c = s.cur.x; T.mark(c.dir === 'r' ? c.it[3] : plain(c.it[2]), false); ok(s.cur.ok, 'the model answer is accepted in a round'); cont(); }
  ok(s.fin && s.cleared === 5 && s.missed.size === 1, 'the round ends with one sentence to go over');
  eq(T.store().due[key], [T.dn() + 1, 0], 'right on the second try the same day still leaves it due tomorrow');
  tr.TR_ACT.trQuit(); ok(!T.state() && !tr.trBusy(), 'the round closes');
  // the days after: right on its day moves it on by three and seven days, then it is learned
  const due = T.store().due; due[key] = [T.dn(), 0]; ok(T.dueKeys().includes(key), 'on its day the sentence is due');
  T.schedRight(key); eq(due[key], [T.dn() + 3, 1], 'right on its day: back in three days'); T.schedRight(key); eq(due[key], [T.dn() + 3, 1], 'right before its day changes nothing');
  due[key] = [T.dn() - 2, 1]; T.schedRight(key); eq(due[key], [T.dn() + 7, 2], 'then in seven'); due[key] = [T.dn(), 2]; T.schedRight(key); ok(!due[key], 'then it is learned');
  due[key] = [T.dn(), 0]; const back = T.plan({ due: true }); ok(back.length === 1 && back[0].id === x.id && back[0].due, 'a round of due sentences holds it');
  await T.start({ due: true }); s = T.state(); ok(s && s.q.length === 1 && s.q[0].id === x.id, 'and can be started'); T.mark(x.it[3], false); eq(T.store().due[key], [T.dn() + 3, 1], 'answered right there, it moves on'); cont(); tr.TR_ACT.trQuit();
}
// English → Russian, with a slip of a letter forgiven only where the setting says so
{ tr.trReset(); S.trDir = 'en'; await T.start({}); s = T.state(); const x = s.cur.x, ru = plain(x.it[2]);
  ok(x.dir === 'e' && T.sideOf(x).lang === 'ru' && T.judge(x, ru).ok && T.judge(x, x.it[2]).ok, 'English is shown and Russian is typed, with or without stress marks');
  const long = norm('ru', ru).find(w => w.length >= 6);
  if (long) { const slip = ru.toLowerCase().replace(/ё/g, 'е').replace(long, long.slice(0, 2) + (long[2] === 'ж' ? 'ш' : 'ж') + long.slice(3)); S.typo = 'en'; const a = T.judge(x, slip); S.typo = 'all'; const b = T.judge(x, slip); ok(a.exact || (!a.ok && b.ok && b.typos === 1), 'a slip in Russian is forgiven only when typos are forgiven everywhere'); S.typo = 'en'; }
  tr.TR_ACT.trQuit(); ok(!T.state(), 'an untouched round just closes'); }

// the words of a sentence open their cards
let withW = 0;
for (const l of lessons) for (const it of FILES[l].items) { if (!it[8].length) continue; withW++; const cs = T.wordCards(+l, it[8]); ok(cs.length === it[8].length && cs.every(c => c && CARDS[c.id] === c && c.t === 'v'), `t${l}.json ${it[0]}: every W: word has a card (${cs.length} of ${it[8].length})`); }
ok(withW > 0, 'some sentences name their lesson words');
{ const diff = T.diffH('en', 'I has a red book', 'I have a red book.'); ok(/<i class="trx">has<\/i>/.test(diff[0]) && /<i class="trm">have<\/i>/.test(diff[1]) && !/trx">red/.test(diff[0]), 'the word that differs is marked on both sides'); }

// a sentence due both ways comes back one way in a round, in a round of due ones and in an ordinary one
{ tr.trReset(); const id = FILES[L1].items[0][0], due = T.store().due; due[L1 + 'r:' + id] = [T.dn(), 0]; due[L1 + 'e:' + id] = [T.dn() - 1, 0];
  eq(T.plan({ due: true }).filter(x => x.id === id).length, 1, 'a sentence due both ways is asked one way in a round of due ones');
  Object.assign(S, { trScope: 'pick', trL: [L1], trSec: [], trD: [1, 2, 3], trN: 10, trDir: 'mix' }); T.fixSet();
  for (let i = 0; i < 20; i++) { const n = T.plan({}).filter(x => x.n === L1 && x.id === id).length; if (n !== 1) { ok(false, `a sentence due both ways is asked ${n} times in an ordinary round`); break; } }
  tr.trReset(); }

// the range is named by its ends when it leaves out no lesson with sentences (review lessons have none)
{ const all = lessons.map(Number).sort((a, b) => a - b), les = all.filter(n => n < 101), cur = S.cur;
  Object.assign(S, { trScope: 'upto', cur: les[les.length - 1] }); T.fixSet();
  ok(les.length < 3 || T.scopeText() === `Lessons ${les[0]}–${les[les.length - 1]}`, 'everything up to the last lesson is named as a range: ' + T.scopeText());
  if (les.length >= 4) { Object.assign(S, { trScope: 'pick', trL: [les[0], les[1], les[3]] }); T.fixSet(); eq(T.scopeText(), `Lessons ${les[0]}, ${les[1]}, ${les[3]}`, 'a pick that leaves out a lesson with sentences is listed'); }
  S.cur = cur; }

// a pasted paragraph is turned down at once, and the shortcut changes nothing that the matcher accepts
{ const sides = []; for (const l of lessons) for (const it of FILES[l].items) for (const dir of ['r', 'e']) sides.push({ n: +l, id: it[0], dir, it, cp: null });
  const big = sides.map(x => [x, T.sideOf(x).n]).sort((a, b) => b[1] - a[1])[0][0], lang = big.dir === 'r' ? 'en' : 'ru', canon = norm(lang, big.dir === 'r' ? big.it[3] : big.it[2]);
  const para = Array.from({ length: 300 }, (_, i) => canon[i % canon.length] + (i % 3 ? '' : 'q')).join(' '); S.typo = 'all';
  const t0 = performance.now(), r = T.judge(big, para), ms = performance.now() - t0; ok(!r.ok && typeof r.best === 'string' && r.best && ms < 3000, `a 300-word answer is turned down in ${ms.toFixed(0)} ms`);
  let same = 0, tried = 0;
  for (const x of sides.filter((_, i) => i % 37 === 0)) {
    const lg = x.dir === 'r' ? 'en' : 'ru', w = norm(lg, x.dir === 'r' ? x.it[3] : x.it[2]), slip = w.map(t => t.length >= 6 && !/\d/.test(t) ? t.slice(0, 2) + (t[2] === 'q' ? 'z' : 'q') + t.slice(3) : t);
    for (const a of [w, slip, [...w, 'extra'], [...slip, 'and', 'more', 'and', 'more'], [...w, ...w.slice(0, 2)]]) { const s = a.join(' '); tried++; if (T.judge(x, s).ok === check(T.sideOf(x), s, { typo: true }).ok) same++; else ok(false, `judge and the matcher disagree on «${s}»`); }
  }
  ok(same === tried && tried > 50, `judge agrees with the matcher on ${same} of ${tried} answers`); S.typo = 'en'; }

// damaged content does not stop the mode: a junk index is read as no sentences, a bad pattern is left out, a missing file leaves its sentences out
{ for (const junk of [null, 7, 'x', [], { lessons: 3 }, { lessons: { 21: { secs: 'x' }, abc: {}, 22: { secs: [[1, 2], ['k', 'T', '', 1, [1, 0, 0], ['ab', 'cdef', 7]]] } } }]) eq(T.saneIndex(junk).total, 0, 'a damaged index is read as no sentences: ' + JSON.stringify(junk));
  const part = T.saneIndex({ lessons: { 21: { secs: [['k', 'T', 'd', 2, [1, 1, 0], ['abcd', 'efgh', '']], ['bad']] }, 22: null } }); ok(part.ok && part.total === 2 && part.lessons[21].secs.length === 1, 'the sound part of a damaged index is kept');
  const x = { n: 21, id: 'abcd', dir: 'r', it: ['abcd', 0, 'Я дома.', 'I am at home.', ['[broken'], ["[I am|I'm] (at) home", '(unclosed', 7], 1, '', []], cp: null };
  ok(T.judge(x, 'I am home').ok && T.judge(x, "I'm at home").ok && !T.judge(x, 'unclosed').ok, 'a pattern that does not compile is left out, the others still count');
  ok(T.judge({ ...x, dir: 'e', cp: null }, 'я дома').ok, 'and the sentence itself always counts');
  eq((await T.resolve([{ n: L1, id: 'zz~z', dir: 'r' }, { n: 999, id: 'abcd', dir: 'e' }])).length, 0, 'sentences missing from the files are left out of a round'); }

// "I was right" takes its button away, so one answer cannot be counted twice
{ tr.trReset(); Object.assign(S, { trScope: 'pick', trL: [L1], trSec: [], trD: [1, 2, 3], trN: 5, trDir: 'ru' }); await T.start({}); const s2 = T.state(), foot = nodes.get('#trfoot'), was = foot.querySelector; let gone = 0;
  foot.querySelector = sel => sel === '[data-act=trOver]' ? { remove() { gone++; } } : null;
  T.mark('surely nobody would write this', false); T.override(); foot.querySelector = was; ok(gone === 1 && s2.cur.ok && s2.right === 1, '"I was right" removes its button');
  tr.TR_ACT.trQuit(); tr.TR_ACT.trQuit(); ok(!T.state(), 'the round closes'); }

// once a range is used up, a sentence missed today waits for its day: the rounds of the second lap are not all the same misses
{ tr.trReset(); Object.assign(S, { trScope: 'pick', trL: [L1], trSec: [], trD: [1, 2, 3], trN: 10, trDir: 'ru' }); T.fixSet();
  const pool = T.pool(); for (const x of pool) T.markSeen(L1 + 'r', x.id); for (const x of pool.slice(0, 10)) T.store().due[L1 + 'r:' + x.id] = [T.dn() + 1, 0];
  const met = new Set(); for (let r = 0; r < 3; r++) for (const x of T.plan({})) { met.add(x.id); T.markSeen(x.n + x.dir, x.id); }
  ok(met.size >= Math.min(pool.length, 30) - 5, `three rounds of a second lap hold ${met.size} different sentences of ${pool.length}`);
  T.store().due[L1 + 'r:' + pool[0].id] = [T.dn(), 0]; ok(T.plan({}).some(x => x.id === pool[0].id), 'one whose day has come is in the next round'); tr.trReset(); }

// lessons picked by hand keep the due sentences of other lessons out of an ordinary round
{ tr.trReset(); const other = lessons.map(Number).find(n => n !== L1), id2 = FILES[other].items[0][0], cur = S.cur; T.store().due[other + 'r:' + id2] = [T.dn(), 0];
  Object.assign(S, { trScope: 'pick', trL: [L1], trSec: [], trD: [1, 2, 3], trDir: 'ru', trN: 10 }); T.fixSet(); ok(!T.plan({}).some(x => x.n === other), 'a picked lesson keeps the due sentences of other lessons out');
  ok(T.plan({ due: true }).some(x => x.n === other && x.id === id2), 'a round of due sentences still holds them');
  Object.assign(S, { trScope: 'cur', cur: L1 }); T.fixSet(); ok(T.plan({}).every(x => x.n === L1), 'current lesson rounds keep the selected scope');
  Object.assign(S, { trScope: 'upto' }); T.fixSet();
  ok(T.plan({}).every(x => x.n <= L1), 'up to this lesson excludes later reviews');
  const items = T.pool(), a = items.find(x => items.some(y => x.s === y.s && x.d !== y.d));
  const b = items.find(x => x.s !== a.s), c = items.find(x => x.s === a.s && x.d !== a.d);
  ok(!!b && !!c, 'test lesson has more than one section and difficulty');
  for (const x of [a, b, c]) T.store().due[x.n+'r:'+x.id] = [T.dn(), 0];
  Object.assign(S, { trScope: 'cur', trSec: [L1 + ':' + index.lessons[L1].secs[a.s][0]], trD:[a.d] }); T.fixSet();
  const round = T.plan({}), due = T.plan({due:true});
  ok(round.every(x => x.n === L1 && x.d === a.d && x.s === a.s) && round.some(x => x.id === a.id && x.due), 'reviews respect section and difficulty');
  ok(due.length === 4 && T.plan({count:1}).length === 1, 'explicit due round retains the other reviews, short round obeys its size');
  S.cur = cur; tr.trReset(); }

// a quick double tap on Reset is one tap
{ tr.trReset(); T.markSeen(L1 + 'r', FILES[L1].items[0][0]); const small = { textContent: 'old' }, el = { dataset: {}, querySelector: () => small };
  tr.TR_ACT.trWipe(el); tr.TR_ACT.trWipe(el); ok(Object.keys(T.store().seen).length === 1, 'a quick double tap on Reset does not erase the progress');
  el.dataset.armed = Date.now() - 1000; try { tr.TR_ACT.trWipe(el); } catch (e) { } ok(!Object.keys(T.store().seen).length, 'a second tap a moment later does'); }

// an unchanged store is not written: an idle second tab, or a store this version cannot read, is not overwritten
{ tr.trReset(); localStorage.setItem('rc3t', 'written by another tab'); T.flush(true); eq(localStorage.getItem('rc3t'), 'written by another tab', 'an unchanged store is not written when the page is hidden');
  const id = FILES[L1].items[0][0]; T.markSeen(L1 + 'r', id); T.flush(true); eq((JSON.parse(localStorage.getItem('rc3t')).seen || {})[L1 + 'r'], id, 'a changed one is'); tr.trReset();
  localStorage.setItem('rc3t', JSON.stringify({ v: 2, from: 'a newer version' })); const t2 = (await import('../../js/translate.js?newer')).trTest; eq(t2.store().seen, {}, 'a newer store is read as no progress');
  t2.flush(true); eq(JSON.parse(localStorage.getItem('rc3t')).v, 2, 'and is left as it is'); localStorage.removeItem('rc3t'); }

// a second copy in IndexedDB brings the progress back when localStorage alone was cleared
{ const kv = new Map(), req = v => { const q = {}; setTimeout(() => { q.result = v; q.onsuccess && q.onsuccess(); }); return q; }, os = { get: k => req(kv.get(k)), put(v, k) { kv.set(k, v); return req(k); }, delete(k) { kv.delete(k); return req(); }, getAllKeys: () => req([...kv.keys()]) };
  const txn = () => { const t = { objectStore: () => os }; setTimeout(() => t.oncomplete && t.oncomplete(), 1); return t; };
  globalThis.indexedDB = { open() { const r = { result: { createObjectStore() { }, transaction: txn } }; setTimeout(() => { r.onupgradeneeded && r.onupgradeneeded(); r.onsuccess && r.onsuccess(); }); return r; } };
  const tick = () => new Promise(r => setTimeout(r, 60)), id = FILES[L1].items[1][0];
  tr.trReset(); T.markSeen(L1 + 'e', id); T.flush(true); await tick(); eq(kv.get('tr'), localStorage.getItem('rc3t'), 'the progress is copied to IndexedDB when the page is left');
  localStorage.removeItem('rc3t'); const t3 = (await import('../../js/translate.js?cleared')).trTest; await tick(); await tick();
  eq(t3.store().seen[L1 + 'e'], id, 'and comes back from there when localStorage was cleared'); ok(localStorage.getItem('rc3t') === kv.get('tr'), 'and is written back to localStorage');
  globalThis.indexedDB = undefined; }

console.log(fails ? `${fails} of ${n} checks failed` : `all ${n} checks passed: ${total} sentences in ${lessons.length} lessons, ${patterns} patterns`);
process.exit(fails ? 1 : 0);
