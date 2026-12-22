// Quick reads (Texts): the sources in tools/content/lab/q*.txt and what build_lab.py made of them in data/lab/q*.json.
//   node tools/test/lab-q.test.mjs
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(root, 'tools', 'content', 'lab'), OUT = join(root, 'data', 'lab');
const TYPES = ['main', 'detail', 'infer', 'cause', 'purpose', 'tone', 'vocab', 'seq', 'ref', 'num'], ROLE = { '+': 0, '~': 1, '-': 2, 'x': 3 };
const A = '\u0301', V = /[аеёиоуыэюя]/gi;
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };

// ----- sources: one block per item, as build_quick reads them
const items = [], byFile = new Map();
for (const f of readdirSync(SRC).filter(f => /^q\d+[a-z]?\.txt$/.test(f)).sort()) {
  const out = f.match(/^q\d+/)[0] + '.json';
  if (!byFile.has(out)) byFile.set(out, []);
  const lines = readFileSync(join(SRC, f), 'utf8').split(/\r?\n/); let cur = null;
  lines.forEach((raw, i) => {
    const l = raw.trim(); if (l.startsWith('//')) return;
    if (!l) { cur = null; return; }
    if (!cur) { cur = { where: f + ':' + (i + 1), head: l, ch: [null, null, null, null], why: [], q: [] }; items.push(cur); byFile.get(out).push(cur); return; }
    const c = l[0], rest = l.slice(1).trim();
    if (c in ROLE && l[1] === ' ') cur.ch[ROLE[c]] = rest; else if (c === '!') cur.why.push(rest); else if (c === '?') cur.q.push(rest);
  });
}
ok(items.length > 400, 'quick reads found: ' + items.length);
for (const it of items) {
  const m = it.head.match(/^\[(\w+)\]\s*(.+)/);
  ok(m && TYPES.includes(m[1]), it.where + ': first line must be [type] Russian text');
  ok(!it.ch.includes(null) && it.q.length === 1 && it.why.length, it.where + ': needs one ?, the four answers + ~ - x, and !');
  ok(new Set(it.ch.map(t => t?.toLowerCase().replace(/[.!?]$/, ''))).size === 4, it.where + ': two choices have the same text');
  // the app shuffles the choices, so an explanation must never name one by its place
  for (const w of it.why) ok(!/\b(first|second|third|fourth|last)\s+(choice|answer|option)/i.test(w), it.where + ': "!" names a choice by its place: ' + w.slice(0, 80));
}

// ----- answer patterns a test-wise learner could use without reading the Russian
// (lab_lengths.py checks length alone; this also catches a predictable length difference between two similar choices)
const STOP = new Set('the a an of to and in is it on at he she they for'.split(' '));
const words = s => new Set((s.toLowerCase().match(/[a-z']+/g) || []).filter(w => !STOP.has(w)));
let longest = 0, blind = 0, n = 0;
for (const it of items) {
  if (it.ch.includes(null)) continue; n++;
  const L = it.ch.map(c => c.length), W = it.ch.map(words);
  if (L[0] === Math.max(...L)) longest++;
  // pick the longer of the two choices that share the most words (a tie goes to the later pair)
  let best = [-1, 0, 0];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { const s = [...W[i]].filter(w => W[j].has(w)).length; if (s > best[0] || (s === best[0] && (i > best[1] || (i === best[1] && j > best[2])))) best = [s, i, j]; }
  if ((L[best[1]] >= L[best[2]] ? best[1] : best[2]) === 0) blind++;
}
ok(longest / n <= .35, `the best answer is the longest choice in ${longest} of ${n} items; keep it near one in four`);
ok(blind / n <= .35, `"pick the longer of the two most alike choices" gets ${blind} of ${n} right without reading; vary which of the two close choices is more concise`);

// ----- shipped data: stress marks
const TRAPS = [ // homographs the dictionary gets wrong in these texts; mark them in the source with an apostrophe
  [/Сочи́/, 'Со́чи'], [/по́лчаса/, 'полчаса́'], [/(^|[^а-яё])[вВ] среду́/, 'в сре́ду'], [/контролём/, 'контро́лем'],
  [/(^|[^а-яё])[вВ] (соц)?се́ти/, 'в сети́'], [/(^|[^а-яё])[кК] у́тру/, 'к утру́'], [/седы́х во́лос/, 'седы́х воло́с'], [/У Маши́/, 'У Ма́ши'], [/но́белевск/, 'нобе́левских']];
const UNMARKED_OK = new Set(['обо', 'либо', 'Соколов', 'Ивановы']); // a clitic, когда-либо, two surnames whose stress varies
const qfiles = existsSync(OUT) ? readdirSync(OUT).filter(f => /^q\d+\.json$/.test(f)) : [];
ok(qfiles.length >= 40, 'built quick-read files: ' + qfiles.length);
let shipped = 0;
for (const f of qfiles) {
  const rows = JSON.parse(readFileSync(join(OUT, f), 'utf8')).items;
  const source = byFile.get(f) || [];
  ok(source.length === rows.length, f + ': quick read count differs from source');
  for (const [i, it] of rows.entries()) {
    const q = source[i];
    ok(q && JSON.stringify(it.slice(4, 7)) === JSON.stringify([q.q[0], q.ch, q.why.join(' ')]),
      f + ' ' + it[0] + ': prompt, choices or review differ from source');
    shipped++; const ru = it[2];
    ok(Array.isArray(it[5]) && it[5].length === 4 && it[5].every(c => c), f + ' ' + it[0] + ': four answers');
    for (const [re, right] of TRAPS) ok(!re.test(ru), `${f} ${it[0]}: wrong stress, should be ${right}: ${ru.slice(0, 90)}`);
    const ws = ru.match(/[а-яёА-ЯЁ\u0301]+/g) || [];
    ws.forEach((w, i) => {
      // a word after a stressed little word carries no mark of its own: «не́ было», «на́ пол»
      const nv = (w.match(V) || []).length, after = i > 0 && ws[i - 1].includes(A) && (ws[i - 1].match(V) || []).length === 1 && ws[i - 1].length <= 3;
      if (nv > 1 && !w.includes(A) && !/ё/i.test(w) && !UNMARKED_OK.has(w) && !after) ok(false, `${f} ${it[0]}: no stress mark on «${w}»`);
      ok(w.split(A).length <= 2, `${f} ${it[0]}: two stress marks in «${w}»`);
    });
  }
}
ok(shipped === items.length, 'some quick reads are missing from the offline bank');
console.log(fail ? fail + ' quick-read check(s) failed' : `${items.length} quick reads in the sources and ${shipped} shipped pass (best answer longest ${Math.round(100 * longest / n)}%, text-blind rule ${Math.round(100 * blind / n)}%)`);
process.exit(fail ? 1 : 0);
