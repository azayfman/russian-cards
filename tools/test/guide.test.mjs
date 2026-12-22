// The guided lesson (js/guide-plan.js): every lesson divides into parts that teach each word once, put it in a sentence, and practice
// each grammar point; and the saved places survive damage and merging.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GROUPS, WORDS, RULES, sections, planParts, planSteps, tiles, tokens, wordsOf, saneGuide, mergeGuide, rng } from '../../js/guide-plan.js';
import { compile, accepts } from '../../js/trmatch.js';
const read = f => JSON.parse(readFileSync(new URL('../../data/' + f, import.meta.url), 'utf8')), course = read('course.json'), notes = read('grammar.json').lessons;
const bare = s => s.replace(/\u0301/g, '').toLowerCase();
let steps = 0, parts = 0;
for (const n of Object.keys(course.vocab).map(Number)) {
  const lab = read(`lab/s${n}.json`), tr = read(`tr/t${n}.json`), secs = sections(notes[n]?.body), count = course.vocab[n].length, P = planParts(n, count, lab, tr, secs), at = 'lesson ' + n;
  const named = (GROUPS[n] || '').split('|').filter(Boolean).flatMap(g => g.split(' ').slice(1));
  assert.deepEqual(named.filter(id => !lab.tags.some(t => t[0] === id)), [], at + ': rules that do not exist'); assert.equal(new Set(named).size, named.length, at + ': a rule named twice');
  assert.deepEqual(P.flatMap(p => p.words).sort((a, b) => a - b), [...Array(count).keys()], at + ': each word in one part');
  assert.deepEqual([...new Set(P.flatMap(p => p.tags))].sort((a, b) => a - b), lab.tags.map((_, i) => i), at + ': every rule');
  const read1 = P.flatMap(p => p.secs).filter(i => i >= 0); assert.deepEqual(read1.sort((a, b) => a - b), [...Array(secs.length - 1).keys()], at + ': every section of the notes once');
  if (secs[0].body) assert.ok(P[0].secs.includes(-1), at + ': the opening notes');
  for (const p of P) assert.ok(p.words.length >= 1 && p.words.length <= WORDS + 1 && p.tags.length >= 1 && p.tags.length <= RULES, at + ': the size of a part');
  parts += P.length + 1;
  for (let k = 0; k <= P.length; k++) {
    const st = planSteps(n, P, k, lab, tr, { missed: [0, 1] }); steps += st.length; assert.deepEqual(st, planSteps(n, P, k, lab, tr, { missed: [0, 1] }), at + ': the same steps each time, so a part can be resumed');
    assert.ok(st.length >= 15 && st.length <= 45, `${at} part ${k}: ${st.length} steps`);
    if (k < P.length) {
      const used = new Set(st.filter(s => s.k === 'build').flatMap(s => wordsOf(s.it, n))), kinds = w => st.filter(s => s.w === w).map(s => s.k);
      for (const w of P[k].words) { assert.ok(used.has(w), `${at}: word ${w} in a sentence`); assert.equal(kinds(w)[0], 'meet', at + ': met before it is asked'); assert.ok(kinds(w).includes('mean'), at); }
      assert.deepEqual([...new Set(st.filter(s => s.k === 'fill').map(s => s.t))].sort((a, b) => a - b), P[k].tags.slice().sort((a, b) => a - b), at + ': each rule of the part');
    } else assert.ok([0, 1].every(w => st.some(s => s.w === w)), at + ': missed words come back at the end');
    for (const s of st) if (s.k === 'build') {
      const own = tokens(s.it[2]), T = tiles(s.it, tr, rng(k + 1)), left = T.slice(); for (const w of own) { const i = left.indexOf(w); assert.ok(i >= 0, at); left.splice(i, 1); }
      assert.ok(left.length === 2 && left.every(w => !own.some(o => bare(o) === bare(w))), `${at}: two tiles that do not belong: ${left}`);
      assert.ok(accepts(compile('ru', s.it[2], s.it[4]), own.join(' ')), `${at}: the tiles make the sentence: ${s.it[2]}`);
    }
  }
}
// ----- saved places
const g = { 18: { d: { 0: [19, 21, 5], 1: [9, 3, 5], x: [1, 1, 1] }, now: { p: 1, i: 4, l: 30, m: [2, 2, -1], r: 2, t: 3 }, w: [3, 3, 'a'], at: 9 }, bad: {}, 19: 7 };
assert.deepEqual(saneGuide(g), { 18: { d: { 0: [19, 21, 5] }, w: [3], at: 9, now: { p: 1, i: 4, l: 30, m: [2], r: 2, t: 3 } } });
assert.deepEqual(saneGuide(null), {}); assert.deepEqual(saneGuide([1]), {});
const m = mergeGuide({ 18: { d: { 0: [1, 2, 10], 2: [2, 2, 3] }, w: [1], at: 20 } }, { 18: { d: { 0: [2, 2, 5], 1: [2, 2, 6] }, w: [2], at: 6 }, 19: { d: {}, w: [], at: 1 } });
assert.deepEqual(m, { 18: { d: { 0: [1, 2, 10], 1: [2, 2, 6], 2: [2, 2, 3] }, w: [1], at: 20 }, 19: { d: {}, w: [], at: 1 } });
console.log(`guide: ${Object.keys(course.vocab).length} lessons, ${parts} parts, ${steps} steps: all checks pass`);
