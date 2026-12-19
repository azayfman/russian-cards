// Round two of the review, course data: the news words (course.json "news", from tools/content/news.txt), the rows whose letters
// changed (aliases and progress), typed answers for every listed variant, verb pairs and homes, sub-entries, the grammar notes.
//   node tools/test/r2-course.test.mjs
import './shim.mjs';
import { readFileSync } from 'node:fs';
const nd = { style: { setProperty() { } }, dataset: {}, hidden: true, value: '', innerHTML: '', classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } }, addEventListener() { }, querySelector() { return null; }, querySelectorAll() { return []; }, setAttribute() { }, focus() { } };
document.querySelector = () => nd; document.createElement = () => nd; document.body.style = {};
Object.assign(globalThis, { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: false }), requestAnimationFrame() { }, cancelAnimationFrame() { } });
globalThis.speechSynthesis = { getVoices: () => [], cancel() { }, addEventListener() { }, speak(u) { u.onend && u.onend(); } }; globalThis.SpeechSynthesisUtterance = class { };
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const J = f => JSON.parse(read('data/' + f));
const course = J('course.json'), dict = J('dict.json'), grammar = J('grammar.json');
const { ST, META, S } = await import('../../js/store.js');
const D = await import('../../js/data.js');
const { plain, norm, headword } = await import('../../js/util.js');
const session = await import('../../js/session.js');
await D.loadData();
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; if (fails < 40) console.log('FAIL', m); } };
const A = '\u0301', nv = s => (plain(s).match(/[аеёиоуыэюя]/gi) || []).length;
const rowsOf = sec => Object.entries(course[sec] || {}).flatMap(([n, rs]) => rs.map((r, i) => ({ n: +n, i, r })));

// ----- the news words: under the thematic units, every word stressed, English, no twin of a course word, nouns with a gender and a table
const news = rowsOf('news'), official = rowsOf('vocab'), extra = rowsOf('extra');
ok(news.length >= 120, 'news words: ' + news.length);
ok(news.every(x => x.n >= D.THEM0 && x.n < D.THEM0 + 9), 'every news word goes with a thematic unit');
for (const { n, r } of news) {
  const [ru, en, k, pos, x = {}] = r, where = `news ${n} «${ru}»`;
  ok(k === 2, where + ': kind 2, like the "come across" rows');
  for (const w of ru.replace(/\([^)]*[A-Za-z][^)]*\)/g, ' ').match(/[а-яёА-ЯЁ\u0301-]+/g) || []) for (const p of w.split('-').filter(Boolean)) {
    if (p === p.toUpperCase() && !p.includes(A)) continue;              // НАТО, ООН: abbreviations
    ok(nv(p) < 2 ? !p.includes(A) : p.includes(A) || /ё/i.test(p), `${where}: «${p}» ${nv(p) < 2 ? 'carries a mark on one syllable' : 'has no stress mark'}`);
  }
  ok(/^[\x20-\x7e]+$/.test(en) && !/\b(colour|defence|centre|programme|labour|organis|favour|licence)\b/i.test(en), where + ': plain American English: ' + en);
  if (pos === 'n' && !/\bpl\b|pl\./.test(ru)) ok(x.g || (dict.n[x.l] && dict.n[x.l][2] & 4), where + ': a noun with a gender');
}
const heads = new Set([...official, ...extra].map(x => norm(headword(x.r[0]))));
for (const { n, r } of news) ok(!heads.has(norm(headword(r[0]))), `news ${n} «${r[0]}» repeats a word of the course`);
ok(new Set(news.map(x => norm(x.r[0]))).size === news.length, 'no news word twice');
const nounT = news.filter(x => x.r[3] === 'n' && dict.n[(x.r[4] || {}).l]).length, nouns = news.filter(x => x.r[3] === 'n').length;
ok(nounT >= nouns * 0.8, `news nouns with a table: ${nounT} of ${nouns}`);
ok(dict.n['запуск'] && plain(dict.n['запуск'][4][0]) === 'запуски' && dict.n['премьер-министр'][3][0] === 'премье́р-мини́стр' && dict.n['космос'][2] & 2, 'news tables put right: за́пуски, премье́р-мини́стр, ко́смос singular only');
for (const w of ['президент', 'выборы', 'санкции', 'ракета', 'инфляция', 'кибератака', 'беспилотник', 'налог', 'парламент']) ok(news.some(x => norm(headword(x.r[0])) === w), 'news word ' + w);
// the app builds them as cards when its data.js knows the set (byLn); until then the set is data only
if (D.byLn) {
  const cs = Object.values(D.byLn).flat(); ok(cs.length >= news.length - 5 && cs.every(c => c.k === 2), 'news cards built, kind 2');
  ok(!D.deckCards({ lessons: [105], types: { v: true }, extras: true }).some(c => c.news && !D.byL[105].includes(c)) || S.news, 'news words stay out of a deck while their switch is off');
}

// ----- rows whose letters changed keep their progress: every alias leads to a card, and progress moves on load
const alias = course.alias || {};
for (const [o, t] of Object.entries(alias)) {
  let n = t; for (let i = 0; i < 9 && alias[n] && !D.CARDS[n]; i++) n = alias[n];
  ok(!D.CARDS[o], 'an alias from a card in use: ' + o);
  ok(D.CARDS[n] || D.ALIAS[n] && D.CARDS[D.ALIAS[n]], `alias ${o} -> ${t} leads to no card`);
}
for (const [o, t] of [['v:22:помогать / помочь', 'v:22:помогать / помочь (+ Dat.)'], ['v:5:сегодня («г» is pronounced like «в»)', 'v:5:сегодня (read [севодня])'],
  ['v:24:поздравлять / поздравить (с + Instr.)', 'v:24:поздравлять / поздравить (+ Acc. с + Instr.)'], ['v:37:приходиться / прийтись (+ infinitive)', 'v:37:приходиться / прийтись (+ Dat.) [+ Inf.]']]) {
  ok(alias[o] === t && D.CARDS[t], `${o} -> ${t}`);
  ST.cards[o] = { s: 3, due: 1, r: 2 }; delete ST.cards[t]; META.evidence = { cards: { [o]: { x: 1 } } };
  D.migrateIds(); ok(ST.cards[t] && ST.cards[t].s === 3 && !ST.cards[o] && META.evidence.cards[t], 'progress moves from ' + o);
  delete ST.cards[t];
}

// ----- typed answers: every variant an entry lists, and its headword, is accepted (strict, as in a test); the voice reads no note
const cards = Object.values(D.CARDS).filter(c => c.t === 'v' && !c.custom);
let variants = 0;
for (const c of cards) {
  for (const f of session.forms(c.ru, true)) { variants++; ok(session.checkTyped(f, c.ru, true, true).ok, `«${f}» refused for «${c.ru}»`); }
  ok(session.checkTyped(session.primary(c.ru, true), c.ru, true, true).ok, 'first form of ' + c.ru);
}
ok(variants > cards.length, 'variants checked: ' + variants);
for (const ru of ['помога́ть / помо́чь (+ Dat.)', 'воева́ть (imperf.; с + Instr., про́тив + Gen.)', 'его́ (read [ево́])', 'сего́дня (read [сево́дня])', 'Здра́вствуйте! (read [здра́ствуйте])', 'бе́гать – бежа́ть', 'приходи́ться / прийти́сь (+ Dat.) [+ Inf.]'])
  for (const typed of [{ 'помога́ть / помо́чь (+ Dat.)': 'помогать', 'воева́ть (imperf.; с + Instr., про́тив + Gen.)': 'воевать', 'его́ (read [ево́])': 'его', 'сего́дня (read [сево́дня])': 'сегодня', 'Здра́вствуйте! (read [здра́ствуйте])': 'здравствуйте', 'бе́гать – бежа́ть': 'бежать', 'приходи́ться / прийти́сь (+ Dat.) [+ Inf.]': 'приходиться' }[ru]]) {
    ok(session.checkTyped(typed, ru, true, true).ok, `«${typed}» accepted for «${ru}»`);
    ok(!/read|ево|севодня|здраствуйте/.test(session.forms(ru, true).join(' ')) || ru.startsWith('бе'), `«${ru}»: the pronunciation note is no answer`);
  }
ok(!session.checkTyped('ево', 'его́ (read [ево́])', true, true).ok, 'the spelling in the note is not the answer');
// two rows that differ only by their label keep it on the card front (session.js twins): хо́чется + Inf. / + Gen.
const faceOf = ru => { const c = cards.find(x => x.ru === ru); return c ? session.faces(c) : null; };
const f1 = faceOf('Dat. + хо́чется + Inf.'), f2 = faceOf('Dat. + хо́чется + Gen.');
if (f1 && f2) ok(JSON.stringify(f1) !== JSON.stringify(f2), 'the two хо́чется cards show different fronts');
ok(new Set(official.filter(x => x.n === 26 && x.i < 8).map(x => x.r[1])).size === 8, 'lesson 26: the eight «necessary» forms have eight glosses');

// ----- verbs: a pair points both ways at opposite aspects; every verb has a lesson; 'both' is said in the note
const asym = [], V = course.verbs, homes = new Set([...Object.values(course.vl || {}), ...Object.values(course.vx || {})].flat());
for (const [k, v] of Object.entries(V)) {
  ok(['impf', 'pf', 'both'].includes(v.a), k + ': aspect ' + v.a);
  if (v.a === 'both') ok(/both aspects|biaspectual/i.test(v.n || ''), k + ': a verb of both aspects says so');
  if (v.p) { const p = V[v.p]; ok(p && v.a !== 'both' && p.a !== v.a, `${k} / ${v.p}: partners of opposite aspects`); if (p && p.p !== k) asym.push(`${k} -> ${v.p} -> ${p.p || '—'}`); }
}
ok(asym.length === 0, 'one-way partner links: ' + asym.length + ' ' + asym.slice(0, 12).join('; '));      // the builder keeps both ends of a pair the course teaches
const homeless = Object.keys(V).filter(k => !homes.has(k));
ok(homeless.length === 0, 'verbs no lesson names: ' + homeless.length + ' ' + homeless.slice(0, 15).join(' '));
ok(V['врезаться'] && V['вре́заться'] && V['врезаться'].a === 'impf' && V['вре́заться'].a === 'pf', 'вреза́ться / вре́заться: two verbs, keyed apart');
ok(V['болит'] && V['болеть'] && V['болит'].np[2] === 'боли́т', 'боли́т and боле́ть: two verbs');

// ----- "come across" words: off by default and out of a deck while off; never a second card for an official word
ok(S.extras === false, 'come-across words are off by default');
{ const off = D.deckCards({ lessons: [18, 27, 105], types: { v: true, c: false, f: false }, extras: false }), on = D.deckCards({ lessons: [18, 27, 105], types: { v: true, c: false, f: false }, extras: true });
  ok(!off.some(c => c.k === 2) && on.some(c => c.k === 2) && off.every(c => on.includes(c)), 'the come-across switch adds those words and takes none away'); }
{ const offKeys = new Set(Object.values(D.CARDS).filter(c => c.t === 'v' && c.k !== 2 && !c.custom).map(c => c.key));
  const twin = Object.values(D.CARDS).filter(c => c.k === 2 && offKeys.has(c.key)); ok(!twin.length, 'come-across cards that repeat an official word: ' + twin.map(c => c.ru).slice(0, 5).join(', ')); }

// ----- sub-entries: lessons 37, 38 and the thematic units mark theirs too
const subs = n => (course.vocab[n] || []).filter(r => r[2] === 1).length;
ok(subs(37) >= 3 && subs(38) >= 8, `sub-entries in 37 and 38: ${subs(37)}, ${subs(38)}`);
ok([101, 102, 103, 104, 105, 106, 107, 108, 109].reduce((a, n) => a + subs(n), 0) >= 8, 'sub-entries in the thematic units');
ok(course.vocab[37].find(r => plain(r[0]) === 'сход лавины')[2] === 1, 'сход лави́ны is a sub-entry of лави́на');

// ----- notation: one way to write each label
const RU = [...official, ...extra].map(x => x.r[0]);
for (const [re, what] of [[/\bInst\./, 'Inst.'], [/\.\.\./, '...'], [/\s…\s*\?|…\s+\?/, '… ?'], [/\+(?=[A-Za-z])/, '+Acc.'], [/\bsg\.? only|\bsing only/, 'sg. only'], [/[^\s]\/|\/[^\s]/, 'a slash without spaces'], [/[а-яё\u0301]\+/, 'a letter glued to +'], [/\binf\.|infinitive/, 'inf.']])
  ok(!RU.some(s => re.test(s)), 'notation ' + what + ': ' + RU.filter(s => re.test(s)).slice(0, 3).join(' | '));
ok(!/\(usu\. pl\.\)/.test(official.find(x => x.n === 21 && plain(x.r[0]).startsWith('волосы')).r[1]), 'во́лосы: the label is on the Russian side');

// ----- grammar notes (tools/content/grammar.txt -> data/grammar.json): the review's additions are there, every Russian word stressed
const G = n => (grammar.lessons[n] || {}).body || '', R = id => (grammar.ref.find(r => r.id === id) || {}).body || '';
for (const [where, text, re] of [['L21 interrupted action', G(21), /позвони́ла/], ['L28 с- and об-', G(28), /сойти́[\s\S]*обойти́/], ['L28 сходить, съездить', G(28), /съе́здили/],
  ['motion ref вз-', R('motion'), /вз-/], ['L38 придя', G(38), /придя́/], ['L32 idioms glossed', G(32), /вести́ себя́\} \| to behave/], ['L35 -ённый', G(35), /решённый/],
  ['numbers ref years', R('numbers'), /пя́того го́да/], ['prepositions ref мимо', R('prepositions'), /ми́мо/], ['prepositions ref под + Acc.', R('prepositions'), /\{под\} \(under, direction\)/],
  ['pronouns ref ею', R('pronouns'), /е́ю/], ['L13 есть, пить', G(13), /пьёшь/], ['L14 шёл, мог', G(14), /могла́/], ['L8 н- after a preposition', G(8), /у него́/], ['L2 plural possessives', G(2), /мои́/],
  ["L18 at someone's", G(18), /at someone/], ['L17 брать / взять', G(17), /взять/], ['L12 one-word answer', G(12), /Никто́\./]]) ok(re.test(text), 'grammar: ' + where);
ok(!/музе́й|ша́хматы|ти́хой/.test(G(2) + G(3) + G(13)) && !/продолжа́ть/.test(G(18)), 'grammar: lesson notes use words the learner has met');
const ENDING = /^(ого|его|ому|ему|ия|ие|ии|ее|ами|ями|ыми|ими|ую|уешь|аю|овать|евать|авать|ейший|айший|ущий|ющий|ащий|ящий|емый|имый|анный|енный|обо|пере|кое|нибудь|было)$/;      // endings, prefixes; не́ было
for (const sec of [...Object.values(grammar.lessons), ...grammar.ref]) for (const t of sec.body.match(/\{[^}]*\}/g) || []) for (const w of t.match(/[а-яёА-ЯЁ\u0301]+/g) || [])
  if (nv(w) > 1 && !w.includes(A) && !/ё/i.test(w) && !ENDING.test(w)) ok(false, `grammar «${sec.title}»: «${w}» has no stress mark`);

console.log(fails ? `${fails} of ${checks} course checks failed` : `r2-course: all ${checks} checks passed (${news.length} news words, ${variants} typed variants, ${Object.keys(alias).length} aliases)`);
process.exit(fails ? 1 : 0);
