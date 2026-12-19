// Tests for the translation matcher (js/trmatch.js).    node tools/test/trmatch.test.mjs
import { norm, parse, compile, accepts, check, count, samples, nearest } from '../../js/trmatch.js';

let fails = 0, n = 0;
const eq = (got, want, what) => { n++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) { fails++; console.log(`FAIL ${what}\n   got  ${g}\n   want ${w}`); } };
const yes = (v, what) => eq(!!v, true, what), no = (v, what) => eq(!!v, false, what);
const throws = (f, what) => { n++; try { f(); fails++; console.log('FAIL should throw: ' + what); } catch (e) { } };

// ----- normalising
eq(norm('en', "I'm reading; you DON'T."), ['i', 'am', 'reading', 'you', 'do', 'not'], 'contractions');
eq(norm('en', "He can't, she cannot, they won't"), ['he', 'can', 'not', 'she', 'can', 'not', 'they', 'will', 'not'], 'can not');
eq(norm('en', "It's John's book. Let's go! The students' room"), ['it', 'is', 'johns', 'book', 'let', 'us', 'go', 'the', 'students', 'room'], "'s");
eq(norm('en', 'twenty-five, a hundred and two, three thousand'), ['25', '102', '3000'], 'numbers');
eq(norm('en', 'I have one brother and two sisters'), ['i', 'have', '1', 'brother', 'and', '2', 'sisters'], 'small numbers keep "and"');
eq(norm('en', 'nineteen eighty-four'), ['19', '84'], 'two numbers side by side');
eq(norm('en', '1,500 rubles at 7:30 p.m.'), ['1500', 'rubles', 'at', '7', '30', 'pm'], 'digits, time, a.m.');
eq(norm('en', 'My favourite colour is grey'), ['my', 'favorite', 'color', 'is', 'gray'], 'British spelling');
eq(norm('en', 'Five roubles and ten kopeks'), ['5', 'rubles', 'and', '10', 'kopecks'], 'rouble = ruble');
eq(norm('en', '“Okay,” she said — it’s alright.'), ['ok', 'she', 'said', 'it', 'is', 'all', 'right'], 'typographic quotes');
eq(norm('ru', 'Ещё по-ру́сски, пожа́луйста!'), ['еще', 'по', 'русски', 'пожалуйста'], 'ru: ё, stress, hyphen');
eq(norm('ru', 'Кто-то — мой брат?'), ['кто', 'то', 'мой', 'брат'], 'ru dash');
eq(norm('ru', 'cтол'), ['стол'], 'Latin c in a Russian word');
eq(norm('ru', ''), [], 'empty');

// ----- patterns
const c1 = compile('en', 'I am reading an interesting book.', ['I [am reading|read] [an|the] interesting book (now)']);
yes(accepts(c1, "I'm reading the interesting book"), 'alt + contraction');
yes(accepts(c1, 'i read an interesting book now!'), 'optional');
no(accepts(c1, 'I am reading interesting book'), 'missing article');
no(accepts(c1, 'I am reading an interesting book book'), 'extra word');
eq(count(parse('en', 'I [am reading|read] [an|the] interesting book (now)')), 8, 'count');

const c2 = compile('ru', 'Вчера я купил новую куртку.', ['{вчера ; [я|] [купил|купила] ; [новую|] куртку}']);
yes(accepts(c2, 'Я купила куртку вчера'), 'perm');
yes(accepts(c2, 'куртку купил вчера'), 'perm with dropped pronoun');
yes(accepts(c2, 'Вчера я купил новую куртку'), 'canonical');
no(accepts(c2, 'Вчера я купил новая куртка'), 'wrong case');
no(accepts(c2, 'Вчера купил я куртку'), 'order inside a part is fixed');

const c3 = compile('ru', 'Ты читаешь?', ['[Ты читаешь|Вы читаете] (сейчас|теперь)']);
yes(accepts(c3, 'вы читаете теперь?'), '( a | b )');
yes(accepts(c3, 'Ты читаешь'), 'optional group left out');
no(accepts(c3, 'Ты читаете'), 'mixed forms');

const c4 = compile('en', 'There are 25 students in the class.', ['[There are|We have] [twenty-five|25] [students|cadets] in [the|our] class']);
yes(accepts(c4, 'There are twenty five students in our class.'), 'number words');
yes(accepts(c4, 'we have 25 cadets in the class'), 'digits');

// nesting
const c5 = compile('en', 'My brother lives in Moscow.', ['[My [older|] brother|He] lives in Moscow']);
yes(accepts(c5, 'my older brother lives in moscow'), 'nested');
yes(accepts(c5, 'He lives in Moscow'), 'nested alt');

// errors
throws(() => parse('en', 'I [am|are'), 'unclosed');
throws(() => parse('en', 'book[s|]'), 'glued group');
throws(() => parse('en', '[a|b]c'), 'glued after');
throws(() => parse('en', 'a | b'), 'pipe outside');
throws(() => parse('en', '{a}'), 'perm of one');
throws(() => parse('en', '[only]'), 'alt of one');

// ----- nearest and typos
for (const [lang, expected, change] of [
  ['en', 'I saw a house', 'I saw a horse'],
  ['en', 'I saw a shirt', 'I saw a skirt'],
  ['en', 'The expenses', 'The expense'],
  ['en', 'Class 12345', 'Class 12346'],
  ['ru', 'У меня книга', 'У меня книгу'],
  ['ru', 'Я положил книгу', 'Я положил книга'],
  ['ru', 'Ты покупаешь', 'Ты покупает'],
  ['ru', 'Он купил рубашку', 'Он купил рубашки'],
  ['ru', 'Можно', 'Нужно'],
  ['ru', 'Он меняет', 'Он теряет'],
  ['ru', 'Я читаю', 'Я считаю'],
  ['ru', 'Он учится', 'Он учиться'],
  ['ru', 'Это важно', 'Это неважно']
]) no(check(compile(lang, expected, []), change, {typo:true}).ok, 'protect '+change+' vs '+expected);
yes(check(compile('en', 'This is a house', []), 'This is a houes', {typo:true}).ok, 'transposed last two letters cost one');
yes(check(compile('ru', 'У меня книга', []), 'У меня кнзга', {typo:true}).ok, 'isolated Russian typo inside word');
no(check(compile('en', 'The teacher', []), 'The teachre', {typo:false}).ok, 'strict check never forgives a slip');
const r1 = check(c1, 'I am reading an intresting book', { typo: true });
eq([r1.ok, r1.exact, r1.typos], [true, false, 1], 'typo accepted when allowed');
const r2 = check(c1, 'I am reading an intresting book', {});
eq([r2.ok, r2.errs], [false, 1], 'typo rejected when not allowed');
const r3 = check(c1, 'I am reading a interesting book', { typo: true });
eq([r3.ok, r3.errs], [false, 1], 'a short word is never a typo');
const r4 = check(c2, 'Вчера я купила новую куртка', {});
eq([r4.ok, r4.errs, r4.best], [false, 1, 'вчера я купила новую куртку'], 'nearest keeps the answer\'s own choices');
const r5 = nearest(c1, 'I read the interesting book now', {});
eq([r5.errs, r5.best], [0, 'I read the interesting book now'], 'nearest of an accepted answer');
const r6 = check(c1, '', {});
eq([r6.ok, r6.empty], [false, true], 'empty answer');
const r7 = check(c1, 'I am reading', {});
eq([r7.ok, r7.errs], [false, 3], 'missing words counted');

// samples are accepted by their own pattern
for (const cp of [c1, c2, c3, c4, c5]) for (const s of samples(cp, 12)) yes(accepts(cp, s), 'sample accepted: ' + s);

console.log(fails ? `${fails} of ${n} checks FAILED` : `all ${n} matcher checks passed`);
process.exit(fails ? 1 : 0);
