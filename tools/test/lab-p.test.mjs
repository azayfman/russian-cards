// Passages, exam forms and listening texts (Texts): the sources tools/content/lab/p*.txt, px*.txt, e*.txt, lx*.txt.
// Checks what the review of this content found: the answer-length cue, question structure, evidence quotes,
// stress fixes in the passage text, American English, numbers spelled out for the voice, the exam's levels.
//   node tools/test/lab-p.test.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(root, 'tools', 'content', 'lab');
const TYPES = ['main', 'detail', 'infer', 'cause', 'purpose', 'tone', 'vocab', 'seq', 'ref', 'num'], ROLES = '+~-x';
const key = s => s.replace(/[\u0301']/g, '').toLowerCase().replace(/ё/g, 'е');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };

// ----- read every passage: text, English, glosses, questions
const files = readdirSync(SRC).filter(f => /^(p|px|e|lx)\d+[a-z]*\.txt$/.test(f)).sort();
const passages = [];
for (const f of files) {
  let cur = null;
  readFileSync(join(SRC, f), 'utf8').split(/\r?\n/).forEach((raw, i) => {
    const l = raw.trim(), where = `${f}:${i + 1}`;
    if (!l || l.startsWith('//')) return;
    if (l.startsWith('@')) { cur = { f, where, head: l.slice(1).split('|').map(x => x.trim()), ru: [], en: [], qs: [] }; passages.push(cur); return; }
    if (!cur) return;
    const two = l.slice(0, 2);
    if (two === '= ') cur.en.push(l.slice(2));
    else if (two === '* ') { }
    else if (two === '? ') { const m = l.match(/^\?\s*\[(\w+)\]\s*(.+)/); cur.qs.push({ where, type: m && m[1], q: m ? m[2] : l, c: {}, e: [] }); }
    else if (cur.qs.length && ROLES.includes(l[0]) && l[1] === ' ') { const [a, w = ''] = l.slice(2).split('//'); cur.qs.at(-1).c[l[0]] = { t: a.trim(), why: w.trim(), where }; }
    else if (cur.qs.length && l[0] === '^') cur.qs.at(-1).e.push(...l.slice(1).split('|').map(x => x.trim()).filter(Boolean));
    else if (!cur.qs.length) cur.ru.push(l);
  });
}
ok(passages.length > 150, 'passages found: ' + passages.length);
const allQ = passages.flatMap(p => p.qs.map(q => Object.assign(q, { p })));
ok(allQ.length > 750, 'questions found: ' + allQ.length);

// ----- structure the builder and the app rely on
for (const p of passages) {
  ok(p.ru.length && p.ru.length === p.en.length, `${p.where}: ${p.ru.length} Russian paragraphs, ${p.en.length} English`);
  const text = key(p.ru.join(' '));
  for (const q of p.qs) {
    ok(TYPES.includes(q.type), `${q.where}: question type must be one of ${TYPES.join(' ')}`);
    ok([...ROLES].every(r => q.c[r] && q.c[r].t && q.c[r].why), `${q.where}: needs + ~ - x, each with a // reason`);
    ok(q.e.length && q.e.every(e => text.includes(key(e))), `${q.where}: every ^ quote must be in the passage`);
    ok(!/[а-яё]'/i.test(q.q + Object.values(q.c).map(c => c.t + c.why).join(' ')), `${q.where}: stress apostrophe outside the passage text`);
    const ts = Object.values(q.c).map(c => c.t.toLowerCase().replace(/[.!?]$/, ''));
    ok(!/^true\b.*\bbut\b/i.test(q.c['~']?.why), q.where + ': the near miss needs a specific error, not a true summary');
    ok(new Set(ts).size === 4, `${q.where}: two choices have the same text`);
  }
}

// A level can span several source files. Check the exact prompts, answer roles and
// feedback in the same order that build_lab.py packs them for offline use.
const byFile = new Map();
for (const p of passages) {
  const file = p.f.match(/^[ple]x?\d+p?/)[0] + '.json';
  if (!byFile.has(file)) byFile.set(file, []);
  byFile.get(file).push(p);
}
for (const [file, source] of byFile) {
  const { items } = JSON.parse(readFileSync(join(root, 'data', 'lab', file), 'utf8'));
  ok(items.length === source.length, file + ': passage count differs from source');
  for (const [i, p] of source.entries()) {
    const questions = items[i]?.q || [];
    ok(questions.length === p.qs.length, p.where + ': question count differs from offline bank');
    for (const [j, q] of p.qs.entries()) {
      const choices = [...ROLES].map(r => [q.c[r]?.t, q.c[r]?.why]);
      ok(questions[j]?.[1] === q.q && JSON.stringify(questions[j]?.[2]) === JSON.stringify(choices),
        q.where + ': prompt, choices or review differ from offline bank');
    }
  }
}

// ----- the answer-length cue (c-pass-e1#1, lab-exam#2, lab-reading#2 and the per-slice findings)
// rank 1 = the longest of the four; ties are shared out evenly
function rankShares(qs) {
  const R = [0, 0, 0, 0];
  for (const q of qs) {
    const L = Object.fromEntries([...ROLES].map(r => [r, q.c[r].t.length])), me = L['+'];
    const longer = Object.values(L).filter(x => x > me).length, tie = Object.values(L).filter(x => x === me).length;
    for (let i = longer; i < longer + tie; i++) R[i] += 1 / tie;
  }
  return R.map(x => x / (qs.length || 1));
}
const groups = { 'exam form 1': /^e1\.txt$/, 'exam form 2': /^e2\.txt$/, 'listening': /^lx/, 'ladder 1': /^px1[bc]?\.txt$/, 'ladder 1+': /^px1p/, 'ladder 2-3': /^px(2|2p|3)\.txt$/, 'lesson passages': /^p\d/ };
for (const [g, rx] of Object.entries(groups)) {
  const qs = allQ.filter(q => rx.test(q.p.f)), R = rankShares(qs);
  const pct = R.map(x => Math.round(x * 100) + '%').join(' ');
  console.log(`  ${g}: ${qs.length} questions, best answer by length rank 1..4: ${pct}`);
  ok(R[0] <= 0.30, `${g}: the best answer is the longest choice too often (${pct})`);
  ok(R[0] + R[1] <= 0.55, `${g}: the best answer is one of the two longest too often (${pct})`);
  ok(R[3] >= 0.10, `${g}: the best answer is almost never the shortest (${pct})`);
}

// ----- the mock exam: every level present, and the same number of questions at each (c-pass-e1#7, c-pass-e2#11)
for (const f of ['e1.txt', 'e2.txt']) {
  const per = {};
  for (const p of passages.filter(p => p.f === f)) per[p.head[3]] = (per[p.head[3]] || 0) + p.qs.length;
  ok(['1', '1+', '2', '2+', '3'].every(l => per[l] === 6), `${f}: six questions at every level, got ${JSON.stringify(per)}`);
}
// the exam's level-2 passage on the doctor program repeated px2p (c-pass-e1#3)
ok(!passages.some(p => p.f === 'e1.txt' && /Врач едет в село/.test(p.head[0])), 'e1: the doctor passage that repeated px2p is gone');

// ----- stress marks in the passage text that the builder got wrong (c-stress#5, c-pass-*: Сочи, среда, вести, никому, полчаса, names)
const ruAll = passages.map(p => ({ f: p.f, t: [p.head[0], ...p.ru].join(' ') }));
const wrong = [
  [/(^|[^а-яё'])[вВ]\s+среду(?![а-яё'])/, 'в среду needs сре\'ду'], [/(^|[^а-яё'])на\s+среду(?![а-яё'])/, 'на среду needs сре\'ду'],
  [/Сочи(?!')/, 'Сочи needs Со\'чи'], [/без\s+вести(?!')/, 'без вести needs ве\'сти'], [/(^|[^а-яё'])никому(?!')/, 'никому needs никому\''],
  [/(^|[^а-яё'])полчаса(?!')/, 'полчаса needs полчаса\''], [/не\s+стоит(?!')\s+с\s+выводами|торопиться с выводами не стоит(?!')/, 'не стоит (not worth) needs сто\'ит'],
  [/Громов(?!')/, 'Громов is Гро\'мов'], [/Сомов(?!')/, 'Сомов is Со\'мов'], [/изо льда/, 'изо льда gets и́зо from the builder'],
  [/Приносить еду(?!')/, 'еду\' (food)'], [/Уха(?!')|уху(?!')/, 'уха\'/уху\' (fish soup)'],
];
for (const { f, t } of ruAll) for (const [rx, m] of wrong) ok(!rx.test(t), `${f}: ${m}`);

// ----- listening texts are read by the phone's voice: numbers spelled out, no brackets
for (const p of passages.filter(p => p.f.startsWith('lx'))) {
  ok(!/\d/.test(p.ru.join(' ')), `${p.where}: a listening text must spell numbers out`);
  ok(!/[()[\]]/.test(p.ru.join(' ')), `${p.where}: a listening text cannot have brackets`);
}

// ----- the English is American (c-pass-*#9/#10 and friends): no British forms in translations, questions or choices
const brit = /\b(pensioners?|pupils?|shop assistants?|the cinema|a cinema|autumn|railway station|towards|trousers|Yours (sincerely|faithfully)|handbrake|motorway|lorry|petrol|queue|neighbour|colour|favour|centre|metre|kilometre|programme|at the (second|third) attempt|the shop|shops)\b/i;
for (const p of passages) {
  for (const [i, e] of p.en.entries()) ok(!brit.test(e), `${p.where}: British English in = line ${i + 1}: ${e.match(brit)?.[0]}`);
  for (const q of p.qs) {
    const s = [q.q, ...Object.values(q.c).flatMap(c => [c.t, c.why])].join(' ').replace(/«[^»]*»/g, '');
    if (q.p.f === 'px1pc.txt' && /repair shop|Экран/.test(p.head.join(' '))) continue;      // a repair shop is American
    ok(!brit.test(s), `${q.where}: British English: ${s.match(brit)?.[0]}`);
  }
  ok(!/\b\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December)\b/.test(p.en.join(' ')), `${p.where}: dates as "June 12", not "12 June"`);
}

// ----- a few content slips the review found, so they do not come back
const txt = f => readFileSync(join(SRC, f), 'utf8');
ok(!/предлагает меньше всех/.test(txt('p109.txt')) && /почти на треть/.test(txt('p109.txt')), 'p109: sell to the lowest bidder / figures that do not add up');
ok(/вы тридцать лет тренируете/.test(txt('p23.txt')), 'p23: twenty years of coaching cannot give former pupils over forty');
ok(/снимаем у Вас дом/.test(txt('p29.txt')), 'p29: the tenant of a flat does not repair the roof');
ok(/Вчера утром центр города/.test(txt('p33.txt')), 'p33: a midday stoppage cannot make people late for work');
ok(/промежуточной посадкой/.test(txt('p35.txt')), 'p35: one flight number with a change of planes');
ok(!/а значит, зелёный/.test(txt('p28.txt')), 'p28: the police report should not draw the conclusion the question asks for');
ok(/Решения можно принять, только если придёт больше половины/.test(txt('px1.txt')), 'px1: attendance alone does not adopt a decision');
ok(/безопасный счёт/.test(txt('p38.txt')) && !/защищённ/.test(txt('p38.txt')), 'p38: the real phrase is «безопасный счёт»');
ok(!/после задержания/.test(txt('p38.txt')), 'p38: no detention is mentioned');

console.log(fail ? `lab-p: ${fail} failed` : 'lab-p: all passed');
process.exit(fail ? 1 : 0);
