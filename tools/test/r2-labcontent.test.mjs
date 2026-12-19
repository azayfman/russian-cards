// Texts content, round two: the tap glossary in context, length cues, numbers in quick listens, the shape of every Texts file.
//   node tools/test/r2-labcontent.test.mjs          (LAB_OUT=<folder> checks a trial build instead of data/lab)
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(root, 'tools', 'content', 'lab'), OUT = process.env.LAB_OUT || join(root, 'data', 'lab');
const A = '\u0301', plain = s => String(s).replace(/\u0301/g, '');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FAIL', m); } };
const load = f => JSON.parse(readFileSync(join(OUT, f), 'utf8'));
const files = existsSync(OUT) ? readdirSync(OUT).filter(f => f.endsWith('.json')) : [];
ok(files.length > 100, 'built Texts files in ' + OUT + ': ' + files.length);

// ----- the gloss the app shows for word i of sentence pi.si (glAt + glGet; the phrase check is the app's own)
const WRE = /[А-Яа-яЁё\u0301]+(?:-[А-Яа-яЁё\u0301]+)*/g, glKey = w => plain(w).toLowerCase();
function glossOf(P, pi, si, word, nth = 0) {
  const gl = { ...P.gl, ...((P.gs || {})[pi + '.' + si] || {}) }, toks = P.ru[pi][si].match(WRE) || [];
  const hits = toks.map((t, i) => [t, i]).filter(([t]) => glKey(t) === glKey(word));
  if (!hits[nth]) return undefined;
  const k = glKey(hits[nth][0]); return gl[k] ?? gl[k.replace(/ё/g, 'е')] ?? '';
}
const passages = {}; for (const f of files.filter(f => /^[ple]/.test(f) && f !== 'index.json')) passages[f] = load(f).items;
const find = (f, text) => { for (const P of passages[f] || []) for (let pi = 0; pi < P.ru.length; pi++) for (let si = 0; si < P.ru[pi].length; si++) if (plain(P.ru[pi][si]).includes(text)) return [P, pi, si]; return null; };
const expect = (f, sentence, word, re, nth = 0) => {
  const hit = find(f, sentence); ok(hit, `${f}: sentence «${sentence}» found`); if (!hit) return;
  const g = glossOf(...hit, word, nth); ok(g !== undefined && re.test(g), `${f} «${sentence}»: «${word}» glossed ${JSON.stringify(g)}, expected ${re}`);
};
// homographs and case forms the round-one builder got wrong (findings c-pass-*#1, lab-reading#1)
expect('p30.json', 'нельзя ни есть, ни пить', 'есть', /to eat/);
expect('p30.json', 'позвоните нам', 'нам', /^мы: us/);
expect('p104.json', 'труднее всего собрать', 'труднее', /comparative/);
expect('p104.json', 'труднее всего собрать', 'всего', /of all/);
expect('p104.json', 'попадала каждая десятая', 'попадала', /get \(to\)/);
expect('px2p.json', 'лечить так, как их учили', 'так', /^так: /);      // «так, как» is not так как 'because'
expect('px2p.json', 'через год после окончания', 'через', /in, after/);
expect('px3.json', 'Стиральная машина освободила', 'машина', /machine/);
expect('p22.json', 'я зову её просто Оля', 'зову', /^звать: /);
expect('p23.json', 'Первое место занял', 'Первое', /^пе́рвый: first$/);
expect('p24.json', 'Ты увидишь два одинаковых дома', 'дома', /^дом: /);
expect('p24.json', 'Дорогой Саша!', 'Дорогой', /dear/);
expect('p32.json', 'Ноги уже почти не болят', 'болят', /hurt/);
expect('p101.json', 'Журналист Илья Сомов', 'Сомов', /^$/);      // a surname after a first name: no 'sheat-fish'
expect('p101.json', '— говорит Сомов', 'Сомов', /^$/);      // and the same surname later in the passage
expect('px2p.json', 'Поклонники Сомова скажут', 'Сомова', /^$/);
expect('px1.json', 'деревня Ключи', 'Ключи', /^$/);
expect('px1.json', 'из Ключей в город', 'Ключей', /^$/);
expect('px1p.json', 'впервые за двенадцать лет', 'лет', /^год: /);
expect('p107.json', 'начинать письма словом', 'словом', /^сло́во: word/);
expect('p107.json', 'Перевод не состоялся', 'Перевод', /transfer/);
expect('lx2.json', 'По данным дорожной службы', 'данным', /according to/);
expect('px2.json', 'Решение принято по иску', 'принято', /adopt/);
expect('p18.json', 'С понедельника по пятницу', 'по', /through/);
expect('lx1.json', 'в половине восьмого', 'восьмого', /half past seven/);      // not 'eighth'
// over every passage: no gloss of a pronoun's case form as the nominative, no bare 'across' for через, no лето for лет
let bad = [];
for (const [f, items] of Object.entries(passages)) for (const P of items) for (let pi = 0; pi < P.ru.length; pi++) for (let si = 0; si < P.ru[pi].length; si++) {
  const toks = P.ru[pi][si].match(WRE) || [];
  toks.forEach((t, i) => {
    const g = glossOf(P, pi, si, t, toks.slice(0, i).filter(x => glKey(x) === glKey(t)).length) || '';
    if (/^(мне|нам|вам|ему|ей|ней|неё|него|нём|них)$/.test(glKey(t)) && /^(я|мы|вы|он|она́|они́): (I|we|he|she|they)\b/.test(g)) bad.push(`${f} ${t} = ${g}`);
    if (glKey(t) === 'через' && /^че́рез: across$/.test(g)) bad.push(`${f} через = ${g}`);
    if (glKey(t) === 'лет' && /^ле́то/.test(g) && i && /^(два|три|пять|шесть|семь|восемь|девять|десять|\S*надцать|двадцать|тридцать|сорок|сто|много|несколько)$/.test(glKey(toks[i - 1]))) bad.push(`${f} лет = ${g}`);
  });
}
ok(!bad.length, `case forms and homographs glossed wrongly: ${bad.slice(0, 8).join('; ')}`);

// ----- length: the best answer is not usually the longest, nor the second longest (c-quick-4#1, lab-reading#2)
function choices(path) {
  const out = []; let cur = null;
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    if (raw.startsWith('? ') || raw.startsWith('[')) { cur = {}; out.push(cur); continue; }
    if (cur && /^[+~\-x] /.test(raw) && !(raw[0] in cur)) cur[raw[0]] = raw.slice(2).split('//')[0].trim().length;
  }
  return out.filter(c => Object.keys(c).length === 4);
}
const rankOf = c => 1 + ['~', '-', 'x'].filter(r => c[r] > c['+']).length;
const share = qs => { const r = [0, 0, 0, 0]; for (const c of qs) r[rankOf(c) - 1]++; return r.map(x => x / (qs.length || 1)); };
const srcs = readdirSync(SRC).filter(f => /\.txt$/.test(f));
const quick = srcs.filter(f => /^q\d+[a-z]?\.txt$/.test(f)), pass = srcs.filter(f => /^(p|px|e|lx)\d+[a-z]*\.txt$/.test(f));
for (const [label, list] of [['quick reads', quick], ['passages', pass]]) {
  const all = list.flatMap(f => choices(join(SRC, f))), s = share(all);
  ok(all.length > 300, `${label}: questions found ${all.length}`);
  ok(Math.max(...s) <= 0.40, `${label}: + at length rank 1..4 = ${s.map(x => Math.round(100 * x)).join('/')}%; no rank should hold over 40%`);
  ok(s[0] + s[1] <= 0.60, `${label}: + is one of the two longest in ${Math.round(100 * (s[0] + s[1]))}%`);
  for (const f of list) { const qs = choices(join(SRC, f)); if (qs.length >= 10) { const t = share(qs); ok(Math.max(...t) <= 0.5, `${f}: + at length rank 1..4 = ${t.map(x => Math.round(100 * x)).join('/')}%`); } }
}

// ----- numbers in quick reads are words: the device voice reads them, in the case the sentence needs (c-quick-2#2, c-quick-3#6, c-quick-4#5)
for (const f of quick) readFileSync(join(SRC, f), 'utf8').split(/\r?\n/).forEach((l, i) => { if (l.startsWith('[')) ok(!/[0-9№%]/.test(l.replace(/^\[\w+\]/, '')), `${f}:${i + 1}: digits or № in a quick-read text: ${l.slice(0, 80)}`); });

// ----- drills: after два, три, четыре the plural is a choice (c-drills-4#8); a damaged past form never is (c-drills-14#1)
if (files.includes('s18.json')) {
  const it = load('s18.json').items.find(x => plain(x[2]).startsWith('В этой куртке три'));
  ok(it && it[5].map(plain).includes('карманы') && it[5].map(plain).includes('карманов'), 's18 num24: the plural and the genitive plural are offered: ' + (it && it[5]));
}
for (const f of files.filter(f => /^s\d+[a-z]?\.json$/.test(f))) for (const it of load(f).items) for (const c of it[5] || []) ok(!/[ая]тл[аои]?$|тьл(ся|ась|ось|ись)$|[аяе]тй(те)?$/.test(plain(c)), `${f} ${it[0]}: a damaged verb form is offered: ${c}`);      // отража́тла, выделыватьлся, отража́тй

// ----- the shape of every Texts file the app loads (tests-tooling#6)
const TYPES = 10, ID = /^[A-Za-z0-9_-]{4}$/;
const idx = files.includes('index.json') ? load('index.json') : null;
ok(idx && ['s', 'q', 'p', 'l', 'e'].every(k => idx[k] && typeof idx[k] === 'object'), 'index.json lists every kind');
for (const kind of ['s', 'q', 'p', 'l', 'e']) for (const key of Object.keys(idx?.[kind] || {})) {
  const f = kind + key + '.json'; ok(files.includes(f), `index.json lists ${f}, which exists`); if (!files.includes(f)) continue;
  const d = load(f), ids = new Set();
  for (const it of d.items) {
    const id = kind === 's' || kind === 'q' ? it[0] : it.id; ok(ID.test(id) && !ids.has(id), `${f}: id ${id} is four characters and unique`); ids.add(id);
    if (kind === 's') {
      ok(Number.isInteger(it[1]) && it[1] >= 0 && it[1] < d.tags.length, `${f} ${id}: tag index`);
      ok((it[2].match(/\{\}/g) || []).length === 1 && it[3] && Array.isArray(it[5]) && it[5].every(c => c && c !== it[3]), `${f} ${id}: one gap, an answer, choices that are not the answer`);
    } else if (kind === 'q') {
      ok(Number.isInteger(it[1]) && it[1] < TYPES && it[2] && it[3] && it[4] && it[5].length === 4 && it[5].every(Boolean) && it[6], `${f} ${id}: type, text, English, question, four answers, why`);
    } else {
      ok(Array.isArray(it.ru) && it.ru.length === it.en.length && it.ru.every(p => Array.isArray(p) && p.every(s => typeof s === 'string' && s)), `${f} ${id}: Russian and English paragraphs`);
      ok(Object.keys(it.gl).every(k => k === k.toLowerCase() && !k.includes(A) && /^[а-яё-]+$/.test(k)), `${f} ${id}: glossary keys are plain lower-case words`);
      ok(Object.values(it.gl).every(v => /^[а-яё\u0301 -]+: \S/.test(v)), `${f} ${id}: every gloss reads «headword: English»`);
      for (const s of Object.keys(it.gs || {})) { const [pi, si] = s.split('.').map(Number); ok(it.ru[pi] && it.ru[pi][si], `${f} ${id}: gs ${s} names a sentence`); }
      for (const q of it.q) {
        ok(Number.isInteger(q[0]) && q[0] < TYPES && q[1] && q[2].length === 4 && q[2].every(c => c[0] && c[1]), `${f} ${id}: question type, text, four answers with reasons`);
        ok(q[3].length && q[3].every(([pi, si]) => it.ru[pi] && it.ru[pi][si]), `${f} ${id}: evidence points at sentences`);
      }
      if (kind === 'e') ok(['x1', 'x1p', 'x2', 'x2p', 'x3'].includes(it.lv), `${f} ${id}: exam level`);
    }
  }
}
console.log(fail ? `${fail} of ${n} Texts content checks failed` : `${n} Texts content checks pass (${OUT})`);
process.exit(fail ? 1 : 0);
