// Lint of the course data the trainers read: data/dict.json (noun and adjective tables), the verb tables and the word
// lists in data/course.json, and data/examples.json (one sentence per card).
//   node tools/test/data.test.mjs [--list]      --list prints every offender of the counted kinds as well
// A defect of a "never" kind fails at once (data/examples.json is rebuilt by tools/build_site.py, so a change to the word
// lists can leave it behind until that runs). A few kinds still have known cases: those are counted, and the test fails
// only when the count grows (lower its limit here when cases are fixed).
import './shim.mjs';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..'), LIST = process.argv.includes('--list');
const J = f => JSON.parse(readFileSync(join(root, 'data', f), 'utf8'));
const dict = J('dict.json'), course = J('course.json'), examples = J('examples.json');
const A = '\u0301', nv = w => (w.match(/[аеёиоуыэюя]/gi) || []).length, plain = s => s.replace(/\u0301/g, '');
let fail = 0; const found = {};
const bad = (kind, where) => { (found[kind] ||= []).push(where); };

// ----- every word of a table cell: Cyrillic, one stress mark on a word of two or more syllables (or ё), none on one syllable
function cell(kind, s, where) {
  if (s == null || s === '') return;
  for (const w of String(s).split(/[\s,;()/]+/).map(x => x.replace(/^[«"!?.…-]+|[»"!?.…:-]+$/g, '')).filter(Boolean)) {
    if (/[^а-яёА-ЯЁ\u0301-]/.test(w)) { bad(kind + ': a character that is not Russian', `${where} «${w}»`); continue; }
    const parts = w.split('-').filter(Boolean), marks = (w.match(/\u0301/g) || []).length;
    if (parts.some(p => (p.match(/\u0301/g) || []).length > 1)) bad(kind + ': two stress marks in one word', `${where} «${w}»`);
    if (nv(w) > 1 && !marks && !/ё/i.test(w)) bad(kind + ': no stress mark on a word of two or more syllables', `${where} «${w}»`);
    if (nv(w) === 1 && marks) bad(kind + ': a stress mark on a one-syllable word', `${where} «${w}»`);
  }
}
for (const [lem, r] of Object.entries(dict.n)) {
  const [g, anim, fl, sg, pl] = r;
  for (const f of [...(sg || []), ...(pl || [])]) cell('noun table', f, lem);
  if (fl & 1) continue;                                              // indeclinable
  // the accusative plural follows animacy: the genitive for people and animals, the nominative for things
  if (pl && pl[0] && pl[1] && pl[3] && pl[3] !== (anim ? pl[1] : pl[0])) bad('noun table: accusative plural contradicts the animacy flag', `${lem} ${pl[3]} (animate ${anim})`);
  if (g === 'm' && !/[ая]$/.test(plain(lem)) && sg && sg[0] && sg[1] && sg[3] && sg[3] !== (anim ? sg[1] : sg[0])) bad('noun table: accusative singular contradicts the animacy flag', `${lem} ${sg[3]} (animate ${anim})`);
  if (pl && pl[4] && !/ми$/.test(plain(pl[4]).split(/[,;/ ]+/)[0])) bad('noun table: instrumental plural not in -ми', `${lem} ${pl[4]}`);
  if (fl & 4 && g) bad('noun table: a plural-only noun with a gender', lem);
}
for (const [lem, r] of Object.entries(dict.a)) for (const f of [r[0], ...(r[1] || []), ...(r[2] || []).flat()]) cell('adjective table', f, lem);
for (const [inf, v] of Object.entries(course.verbs)) {
  const forms = [v.i, ...(v.np || []), ...(v.pa || []), ...(v.im || [])];
  if (forms.includes(null) && forms.includes('')) bad('verb table: a missing form written both as null and as ""', inf);
  for (const f of forms) {
    if (f == null) continue;
    if (f.includes('//')) bad('verb table: "//" left in a form', `${inf} ${f}`);
    if (/[жшчщ]ю/i.test(plain(f))) bad('verb table: жю, шю, чю or щю', `${inf} ${f}`);
    cell('verb table', f, inf);
  }
}
// ----- the word lists
const cards = [];                                                     // [lesson, Russian, kind] as js/data.js makes the cards
for (const [n, rows] of Object.entries(course.vocab)) for (const r of rows) cards.push([+n, r[0], r]);
const official = new Set(cards.map(c => plain(c[1]).toLowerCase().replace(/ё/g, 'е')));
for (const sec of ['extra', 'news']) for (const [n, rows] of Object.entries(course[sec] || {})) for (const r of rows) if (!official.has(plain(r[0]).toLowerCase().replace(/ё/g, 'е'))) cards.push([+n, r[0], r]);      // the "come across" words, then the news words
for (const [n, ru, r] of cards) {
  if (/\d/.test(ru)) bad('word list: a digit in the Russian', `${n} ${ru}`);
  if (/[а-яё\u0301]\(/i.test(ru)) bad('word list: a letter glued to "("', `${n} ${ru}`);
  // a plural-only noun (деньги, очки) has no gender; any other noun needs one for the gender trainer and the tables
  const lem = (r[4] || {}).l || plain(ru).toLowerCase(), d = dict.n[lem];
  if (r[3] === 'n' && !((r[4] || {}).g) && !/\bpl\b|pl\./.test(ru) && !(d && d[2] & 4)) bad('word list: a noun without a gender', `${n} ${ru}`);
}
// ----- examples: each key is a card's own lookup key, "<lesson>:<headword>" (tools/build_site.py, js/drills.js headAcc)
const RUW = /^[а-яёА-ЯЁ\u0301-]+$/;                                // one word: a phrase is looked up whole
const headAcc = ru => {
  let s = ru.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\+\s*[A-Za-z.]+/g, ' ');
  s = s.split(/\s*(?:\/|,|;|–| - )\s*/)[0].replace(/[A-Za-z.!?…:«»"]+/g, ' ').replace(/\s+/g, ' ').trim();
  return RUW.test(s) ? s : '';
};
const key = c => c[0] + ':' + plain(headAcc(c[1]) || c[1]).toLowerCase().replace(/ё/g, 'е');
const known = new Set();                                              // every spelling the tables and word lists hold, without stress
const learn = s => { for (const w of String(s || '').match(/[а-яёА-ЯЁ\u0301-]+/g) || []) known.add(plain(w).toLowerCase()); };
for (const r of Object.values(dict.n)) [...(r[3] || []), ...(r[4] || [])].forEach(learn);
for (const r of Object.values(dict.a)) [r[0], ...(r[1] || []), ...(r[2] || []).flat()].forEach(learn);
for (const v of Object.values(course.verbs)) [v.i, ...(v.np || []), ...(v.pa || []), ...(v.im || [])].forEach(learn);
cards.forEach(c => learn(c[1]));
const keys = new Set(cards.map(key));
for (const [k, ex] of Object.entries(examples)) {
  if (!keys.has(k)) bad('examples: a key that no card looks up', k);
  if (!Array.isArray(ex) || !ex[0] || !ex[1]) { bad('examples: an entry without its sentence and English', k); continue; }
  // a word of two or more syllables needs a mark or ё; «из-за», «что-то» are two words of one syllable each, and a
  // capitalized word that no table knows is a name (Хосе, Кармен), which the builders leave as written
  // (and a word after a stressed little word carries none: «не́ было»)
  const ws = ex[0].match(/[а-яёА-ЯЁ\u0301-]+/g) || [];
  ws.forEach((w, i) => { const after = i > 0 && ws[i - 1].includes(A) && nv(ws[i - 1]) === 1 && ws[i - 1].length <= 3;
    if (!w.includes(A) && !/ё/i.test(w) && w.split('-').some(p => nv(p) > 1) && !after && !(/^[А-Я]/.test(w) && !known.has(w.toLowerCase()))) bad('examples: a word without its stress mark', `${k} «${w}» in ${ex[0]}`); });
}
// coverage as tools/build_site.py counts it: a card is covered by an entry here or by a Phrases sentence under its headword
const norm = s => plain(s).toLowerCase().replace(/ё/g, 'е'), sidx = new Set();
for (const rows of Object.values(J('sentences.json'))) for (const r of rows) { const m = /\{([^}]+)\}/.exec(r[0]); if (r[2] || m) sidx.add(norm(r[2] || m[1])); }
const covered = cards.filter(c => c[2][2] !== 2 && ((c[2][4] || {}).ex || examples[key(c)] || sidx.has(key(c).split(':').slice(1).join(':')))).length, offic = cards.filter(c => c[2][2] !== 2).length;
// ----- recordings: every entry of data/audio.json has its file, every file has an entry, and a card can reach it
// (js/util.js recKeys is how a card finds its recording)
const audio = J('audio.json'), { recKeys } = await import('../../js/util.js'), reach = new Set();
for (const [k, [h]] of Object.entries(audio.w || {})) if (!existsSync(join(root, 'audio', 'w', h + '.mp3'))) bad('recordings: an entry whose file is missing', `${k} audio/w/${h}.mp3`);
const named = new Set(Object.values(audio.w || {}).map(v => v[0] + '.mp3'));
for (const f of readdirSync(join(root, 'audio', 'w'))) if (f.endsWith('.mp3') && !named.has(f)) bad('recordings: a file that no entry names', 'audio/w/' + f);
for (const ru of [...cards.map(c => c[1]), ...Object.values(course.verbs).map(v => v.i)]) for (const k of recKeys(ru, k => !!audio.w[k]) || []) reach.add(k);   // word cards and verb cards
for (const k of Object.keys(audio.w || {})) if (!reach.has(k)) bad('recordings: a recording that no card reaches', k);

// ----- limits: today's known cases of the counted kinds
const LIMIT = {
  'word list: a noun without a gender': 6,                           // имя-отчество, МИД, США…
  'word list: a digit in the Russian': 10,                           // «в 5 часо́в»: clock times written with digits
  'word list: a letter glued to "("': 11,                            // «Извини́(те)!»: the polite ending in brackets
  'examples: a key that no card looks up': 0,
  'examples: a word without its stress mark': 4,
  'recordings: a recording that no card reaches': 17,                // мой, ваш, этот: the card lists the forms together                     // participles in drill sentences: составлен, ограбивших…
};
for (const [kind, list] of Object.entries(found)) {
  const lim = LIMIT[kind] ?? 0, over = list.length > lim;
  if (over) fail++;
  console.log(`${over ? 'FAIL' : 'ok  '} ${kind}: ${list.length}${kind in LIMIT ? ' (limit ' + lim + ')' : ''}`);
  if (over || LIST) for (const x of list.slice(0, LIST ? 1e9 : 8)) console.log('       ' + x);
  if (!over && list.length < lim) console.log(`       fewer than the limit: lower it to ${list.length} in tools/test/data.test.mjs`);
}
console.log(fail ? fail + ' data check(s) failed' : `data checks passed: ${Object.keys(dict.n).length} nouns, ${Object.keys(dict.a).length} adjectives, ${Object.keys(course.verbs).length} verbs, ${cards.length} cards; an example for ${covered} of ${offic} official cards`);
process.exit(fail ? 1 : 0);
