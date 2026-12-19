// The course's word tables (data/course.json and data/dict.json, built by tools/build_course.py): every form must fit its stem
// and its ending pattern, the corrections of the review must hold, and the card ids a correction changed must keep their progress.
//   node tools/test/course-tables.test.mjs
import './shim.mjs';
import { readFileSync } from 'node:fs';
const J = f => JSON.parse(readFileSync(new URL('../../data/' + f, import.meta.url), 'utf8'));
const course = J('course.json'), dict = J('dict.json');
const { ST, META } = await import('../../js/store.js');
const D = await import('../../js/data.js');
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL', m); } };
const A = '\u0301', P = s => String(s || '').replace(/\u0301/g, ''), nv = s => (P(s).match(/[аеёиоуыэюя]/gi) || []).length;

// ----- each form: Russian letters, one stress, no impossible spelling
const formBad = f => {
  if (!/^[а-яё\u0301-]+$/i.test(f)) return 'letters';
  const m = (f.match(/\u0301/g) || []).length;
  if (f.split('-').some(p => (p.match(/\u0301/g) || []).length > 1)) return 'two stress marks';      // се́веро-восто́к: one in each part
  if (nv(f) > 1 && !m && !/ё/i.test(f) && !/-/.test(f)) return 'no stress mark';
  if (nv(f) === 1 && m) return 'a stress mark on one syllable';
  if (/[жшчщ][юыя]/i.test(P(f))) return 'spelling';
  return '';
};
const each = (where, fs) => fs.forEach((f, i) => { if (f) { const b = formBad(f); ok(!b, `${where}[${i}] «${f}»: ${b}`); } });

// ----- nouns: endings, animacy, number
const ADJN = (sg, pl) => /(ого|его)$/.test(P(sg[1])) || /(ая|яя)$/.test(P(sg[0])) && /(ой|ей)$/.test(P(sg[1])) || /(ых|их)$/.test(P(pl[1]));      // declined like an adjective (рабо́чий, живо́тное)
const SUPPLETIVE = new Set(['ребенок', 'человек']);                      // plural from another stem: де́ти, лю́ди
for (const [lem, row] of Object.entries(dict.n)) {
  const [g, an, fl, sg, pl, loc] = row; each('n ' + lem, [...sg, ...pl, loc]);
  ok(['m', 'f', 'n', ''].includes(g), `n ${lem}: gender «${g}»`);
  if (fl & 2) ok(!pl.some(Boolean), `n ${lem}: singular only, yet a plural`);
  if (fl & 4) ok(!sg.some(Boolean) && !g, `n ${lem}: plural only, yet a singular or a gender`);
  if (!(fl & 4) && sg[0]) ok(!!g, `n ${lem}: no gender`);
  if (fl & 1) continue;
  const adj = ADJN(sg, pl);
  if (pl[0] && pl[1] && pl[3]) ok(P(pl[3]) === P(an ? pl[1] : pl[0]), `n ${lem}: accusative plural «${pl[3]}» against animate=${an}`);
  if (g === 'm' && sg[0] && sg[1] && sg[3] && !/[ая]$/.test(P(sg[0]))) ok(P(sg[3]) === P(an ? sg[1] : sg[0]), `n ${lem}: accusative singular «${sg[3]}» against animate=${an}`);
  if (pl[2]) ok(adj ? /(ым|им)$/.test(P(pl[2])) : /(ам|ям)$/.test(P(pl[2])), `n ${lem}: dative plural «${pl[2]}»`);
  if (pl[4]) ok(adj ? /(ыми|ими)$/.test(P(pl[4])) : /(ами|ями|ьми)$/.test(P(pl[4])), `n ${lem}: instrumental plural «${pl[4]}»`);
  if (pl[5]) ok(adj ? /(ых|их)$/.test(P(pl[5])) : /(ах|ях)$/.test(P(pl[5])), `n ${lem}: prepositional plural «${pl[5]}»`);
  if (sg[5]) ok(!/[ую]\u0301$/.test(sg[5]), `n ${lem}: the prepositional «${sg[5]}» is a locative (it belongs in the sixth field)`);
  if (loc) ok(/[ую]\u0301$/.test(loc) || nv(loc) === 1 && /[ую]$/.test(loc) || /и\u0301$/.test(loc) && /ь$/.test(P(sg[0])), `n ${lem}: locative «${loc}»`);      // в лесу́, во рту, в крови́
  const stem = w => P(w).toLowerCase().replace(/ё/g, 'е')[0];      // the plural keeps the stem's first letter (not лета́ for год); fleeting vowels may go (день, дни)
  if (sg[0] && pl[0] && !SUPPLETIVE.has(lem)) ok(pl.every(f => !f || f === 'лет' || stem(f) === stem(sg[0])),      // ten years: десять лет
    `n ${lem}: plural ${pl.join(' ')} does not fit ${sg[0]}`);
  if (sg[1]) ok(sg.slice(1).every(f => !f || stem(f) === stem(sg[1])), `n ${lem}: singular ${sg.join(' ')}`);
}
// ----- adjectives
const PRON = new Set(['весь', 'тот', 'этот', 'сам', 'один']);
for (const [lem, [cmp, sh, decl]] of Object.entries(dict.a)) {
  each('a ' + lem, [cmp, ...sh, ...decl.flat()]);
  if (PRON.has(lem)) continue;
  ok(!sh.some(Boolean) || !!sh[0], `a ${lem}: short forms without the masculine`);
  const st = P(decl[0][0]).replace(/(ый|ий|ой)$/, '').slice(0, -1);
  ok(decl.flat().every(f => !f || P(f).startsWith(st)), `a ${lem}: a form off the stem «${st}»`);
}
// ----- verbs: one stem through the present (2nd to 5th person), -те after the command, past in -л -ла -ло -ли
const IRR = new Set(['есть', 'хотеть', 'дать', 'продать', 'создать', 'сдать', 'сдаться', 'задать', 'удаться', 'передать', 'издать', 'отдать', 'преподать', 'бежать', 'спать']);
const PAST_OK = new Set(['умереть', 'запереть', 'ошибиться']);
for (const [k, v] of Object.entries(course.verbs)) {
  const w = 'v ' + k;
  ok(['impf', 'pf', 'both'].includes(v.a), `${w}: aspect «${v.a}»`);
  ok(/^[а-яё\u0301-]+(?: \([а-яё\u0301 ]+\))?$/i.test(v.i) && formBad(v.i.split(' (')[0]) === '', `${w}: infinitive «${v.i}»`);
  each(w + ' np', v.np); each(w + ' pa', v.pa); each(w + ' im', v.im);
  if (v.p) ok(!!course.verbs[v.p] && course.verbs[v.p].a !== v.a, `${w}: partner ${v.p}`);
  const np = v.np.map(f => f && P(f).toLowerCase().replace(/ё/g, 'е'));
  if (!IRR.has(k) && np.slice(1, 5).every(Boolean)) {
    const stems = new Set(np.slice(1, 5).map(f => f.replace(/(ешь|ишь|ет|ит|ем|им|ете|ите)(ся|сь)?$/, '')));
    ok(stems.size === 1, `${w}: present stems ${[...stems]}`);
    const at = f => { const i = f.indexOf(A); return i < 0 ? f.indexOf('ё') : i - 1; };
    ok(new Set(v.np.slice(1, 5).map(f => at(f) - (P(f).length - P(v.np[1]).length))).size === 1 || new Set(v.np.slice(1, 5).map(at)).size === 1, `${w}: present stress ${v.np.slice(1, 5)}`);
  }
  if (v.im[0] && v.im[1]) { const a = P(v.im[0]), b = P(v.im[1]); ok(b === a + 'те' || b === a.replace(/(ся|сь)$/, 'тесь'), `${w}: command ${v.im}`); }
  if (v.pa.every(Boolean)) {
    const pa = v.pa.map(P), base = pa[1].replace(/ла(сь)?$/, '');
    ok(/ла(сь)?$/.test(pa[1]) && pa[2] === base + 'ло' + (pa[1].endsWith('сь') ? 'сь' : '') && pa[3] === base + 'ли' + (pa[1].endsWith('сь') ? 'сь' : ''), `${w}: past ${v.pa}`);
    const inf = P(v.i).split(' (')[0];
    if (/[аяеиоуы]ть(ся)?$/.test(inf) && !/(нуть|ереть)(ся)?$/.test(inf) && !PAST_OK.has(k)) ok(base === inf.replace(/ть(ся)?$/, ''), `${w}: past «${v.pa[1]}» does not fit «${v.i}»`);
  }
}

// ----- the corrections of the review
const n = k => dict.n[k], a = k => dict.a[k], vb = k => course.verbs[k];
ok(n('год')[4][0] === 'го́ды' && n('год')[3][5] === 'го́де' && n('год')[5] === 'году́', 'год: го́ды, о го́де, в году́');
ok(n('рабочий')[3][3] === 'рабо́чего' && n('животное')[4][3] === 'живо́тных' && n('участок')[3][3] === 'уча́сток' && n('держава')[4][3] === 'держа́вы', 'accusatives of рабочий, животное, участок, держава');
ok(n('рак')[1] === 0 && n('истребитель')[1] === 0 && n('член')[1] === 1 && n('генерал')[1] === 1 && n('личность')[1] === 0, 'animacy by the meaning taught');
ok(n('ничья')[4][4] === 'ничьи́ми' && n('ничья')[4][5] === 'ничьи́х' && n('каникулы')[4][4] === 'кани́кулами' && n('мороженое')[3][5] === 'моро́женом', 'ничья, каникулы, мороженое');
ok(n('среда')[3][3] === 'сре́ду' && n('клуб')[4][0] === 'клу́бы' && n('фронт')[4][0] === 'фронты́' && n('скорость')[4][1] === 'скоросте́й', 'в сре́ду, клу́бы, фронты́, скоросте́й');
ok(n('декрет')[0] === 'm' && n('ограбление')[0] === 'n' && n('ограбление')[4][0] === 'ограбле́ния' && n('дядя')[0] === 'm', 'genders of декрет, ограбление, дядя');
ok(n('молодежь')[2] & 2 && n('спорт')[2] & 2 && !n('свет')[4].some(Boolean), 'singular only: молодёжь, спорт, свет');
ok(!n('тут') && !n('справа') && !n('пять') && !n('тридцать'), 'no noun table for тут, справа, пять, тридцать');
ok(a('здоровый')[1].join() === 'здоро́в,здоро́ва,здоро́во,здоро́вы' && a('независимый')[1][1] === 'незави́сима' && a('больной')[0] === 'больне́е', 'здоро́ва, незави́сима, больне́е');
ok(!a('военный')[1].some(Boolean) && !a('вечерний')[1].some(Boolean), 'no short forms for relative adjectives');
ok(vb('отражать').pa[0] === 'отража́л' && vb('отражать').im[0] === 'отража́й', 'отража́л, отража́й');
ok(vb('врезаться').np[0] === 'вреза́юсь' && vb('вре́заться').np[0] === 'вре́жусь' && vb('врезаться').p === 'вре́заться', 'вреза́ться / вре́заться are two verbs');
ok(vb('болит').np[2] === 'боли́т' && vb('заболит').np[5] === 'заболя́т' && vb('заболеть').en === 'to fall ill, to get sick', 'болит / заболит; заболеть glossed «to fall ill»');
ok(vb('похитить').np[0] === 'похи́щу' && vb('происходить').np[2] === 'происхо́дит' && vb('удочерить').im[1] === 'удочери́те', 'похи́щу, происхо́дит, удочери́те');
ok(vb('пожениться').np[0] === '' && vb('удаться').pa[2] === 'удало́сь' && !vb('удаться').np[0] && !vb('жениться').p, 'пожениться plural only, удаться impersonal, жениться without пожениться');
ok(vb('подняться').pa[2] === 'подняло́сь' && vb('сдаться').pa[3] === 'сдали́сь' && vb('продать').pa[0] === 'про́дал' && vb('класть').pa[1] === 'кла́ла', 'past stress: подняло́сь, сдали́сь, про́дал, кла́ла');
ok(vb('поносить').a === 'pf' && !vb('водить').p && vb('использовать').a === 'both', 'поноси́ть perfective, води́ть without поводи́ть, испо́льзовать both aspects');
for (const k of ['применить', 'сказаться', 'внедриться', 'проникнуть', 'помолиться', 'наблюдать', 'посадить', 'предъявить', 'признать', 'воевать', 'встретиться', 'познакомиться']) ok(!!vb(k), 'verb table for ' + k);
const row = (l, ru) => (course.vocab[l] || []).find(r => P(r[0]) === ru);
ok(row(1, 'тут')[3] === 'o' && row(3, 'пять')[3] === '#' && row(7, 'как')[3] === 'o' && row(24, 'перед (+ Instr.)')[3] === 'o', 'тут, пять, как, перед are not nouns or adjectives');
ok(!row(11, 'есть')[4] && row(30, '(У + Gen.) болеть / заболеть')[4].v.join() === 'болит,заболит', 'есть «there is» has no verb table; «(У + Gen.) боле́ть» is боли́т');
ok(!(row(23, 'каникулы') || row(19, 'каникулы') || [, , , , {}])[4].g, 'plural-only nouns have no gender');
for (const [l, rows] of Object.entries(course.vocab)) for (const r of rows) {
  if (/^(?:\d+|(?:[a-z]+[ -])*(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand))(?:, \d+)?$/.test(r[1])) ok(r[3] === '#', `L${l} ${r[0]} «${r[1]}» is a number`);
  ok(!/^\d+(?:st|nd|rd|th)?$/.test(r[1]), `L${l} ${r[0]}: a numeral glossed only in digits «${r[1]}»`);
}
// different words with the same English: only true synonyms
const SYN = new Set(['(over) here', '[car] rental', 'all the best!', 'among', 'avalanche', 'body', 'car (repair) shop', "driver's license", 'hotel', 'i (you) need to…', 'illness, disease',
  'my, mine', 'our, ours', 'necessary, essential, vital', 'necessary, needed', 'suddenly', 'text message', 'to fly', 'to rent [a car]', 'to take (smb.) hostage', 'to take medicine', '(for) how long…?']);
const glossOf = {}, head = ru => P(ru).toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').split(/\s*(?:\/|,|;|–| - )\s*/)[0].trim();
for (const [l, rows] of Object.entries(course.vocab)) for (const r of rows) (glossOf[r[1].toLowerCase()] ??= new Set()).add(head(r[0]));
for (const [en, hs] of Object.entries(glossOf)) if (hs.size > 1) ok(SYN.has(en), `different words glossed the same: «${en}» ${[...hs].join(', ')}`);

// ----- cards: ids, aliases, the "come across" lists, verb homes, search
await D.loadData();
const { CARDS, ALIAS, verbHome, byLx, searchCards, deckCards, loadDict, migrateIds } = D;
for (const o of Object.keys(course.alias || {})) { let t = ALIAS[o]; while (ALIAS[t] && !CARDS[t]) t = ALIAS[t]; ok(!CARDS[o] && !!CARDS[t], `alias ${o} -> ${t}`); }
ST.cards['v:106:применять / применить для + Gen.'] = { s: 3, d: 1 }; ST.cards['v:3:два (m. ,n.. pl.); две (f. pl.)'] = { s: 2, d: 1 };
META.evidence = { cards: { 'v:106:применять / применить для + Gen.': { r: 1 } }, topics: {}, pairs: {}, misses: [] };
ok(migrateIds() > 0 && ST.cards['v:106:применять / применить (для + Gen.)']?.s === 3 && !ST.cards['v:106:применять / применить для + Gen.'] && META.evidence.cards['v:106:применять / применить (для + Gen.)'], 'progress moves to the renamed card');
ok(ST.cards['v:3:два (m., n.); две (f.)']?.s === 2, 'a corrected typo keeps its progress');
ok(verbHome['мечтать'] === 13 && verbHome['есть'] === 13 && verbHome['вре́заться'] === 28, 'verb homes: мечтать (come across, L13), есть (L13), вре́заться (L28)');
ok(deckCards({ lessons: [13], types: { v: false, c: true, f: false }, extras: true }).some(c => c.id === 'c:мечтать') && !deckCards({ lessons: [13], types: { v: false, c: true, f: false }, extras: false }).some(c => c.id === 'c:мечтать'), 'come-across verbs are in Conjugate with the setting on');
ok((byLx[11] || []).some(c => c.id.startsWith('v:35:номер')), '«но́мер — hotel room» (L11) is the lesson 35 card');
ok((byLx[18] || []).some(c => c.id === 'v:34:предложение'), '«предложе́ние — offer» (L18) is the lesson 34 card');
const all = Object.values(CARDS).filter(c => c.t === 'v' || c.t === 'c');
const first = (q, pred) => searchCards(q, all).findIndex(pred);
ok(first('ear', c => c.id === 'v:21:ухо (pl. уши)') === 0, 'search «ear»: ухо first');
ok(first('go', c => /^v:\d+:идти/.test(c.id) || c.id === 'c:идти') < 6, 'search «go»: идти near the top');
ok(first('дай', c => c.id === 'c:дать') >= 0, 'search «дай» finds дать');
await loadDict(); ok(first('книги', c => /^v:\d+:книга/.test(c.id)) === 0, 'search «книги» finds книга');
ok(first("молоко'", c => /^v:\d+:молоко/.test(c.id)) === 0, 'search ignores an apostrophe for stress');

console.log(fails ? `${fails} of ${checks} course-table checks failed` : `course tables: all ${checks} checks passed`);
process.exit(fails ? 1 : 0);
