// The Texts tab: sentence rotation, answer checks, levels 5 and 6, the mock-exam estimate, grammar examples, the tap glossary,
// reset, and the built-in word pairs.   node tools/test/texts.test.mjs
import './shim.mjs';
import assert from 'node:assert/strict';
const nodes = new Map();
const node = sel => { if (!nodes.has(sel)) nodes.set(sel, { style: { setProperty() { } }, dataset: {}, hidden: true, classList: { add() { }, remove() { }, toggle() { }, contains() { return false; }, replace() { } }, addEventListener() { }, querySelector() { return null; }, querySelectorAll() { return []; }, focus() { }, blur() { }, setAttribute() { }, append() { }, remove() { }, getBoundingClientRect() { return { width: 100, height: 100, top: 1, left: 1, bottom: 101 }; } }); return nodes.get(sel); };
document.querySelector = node; document.body.style = {}; document.createElement = () => node('tmp');
Object.assign(globalThis, { innerWidth: 430, innerHeight: 932, matchMedia: () => ({ matches: false }), requestAnimationFrame() { }, cancelAnimationFrame() { } });
globalThis.speechSynthesis = { getVoices: () => [{ lang: 'ru-RU', name: 'Ru', localService: true }], cancel() { }, addEventListener() { }, speak(u) { u.onstart && u.onstart(); u.onend && u.onend(); } };
globalThis.SpeechSynthesisUtterance = class { };
const { S, META } = await import('../../js/store.js');
const { loadData, CARDS } = await import('../../js/data.js');
await import('../../js/session.js');
await loadData();
Object.assign(S, { sfx: false, haptics: false, xp: false, confetti: false, celeb: false, fx: false, reduceMotion: true });
const lab = await import('../../js/lab.js'), { labTest: T, judgeWhole, exLevel, exNeed, hyGloss, phraseHere, glossAt, labImport, labExport, labReset, courseCard } = lab;
const { examplePair, studyRule, explain, mergeStages, stage, hintKind } = await import('../../js/adaptive.js');
const { contrasts, pairQueue, PAIRS } = await import('../../js/contrast.js');
const { evidence } = await import('../../js/learning.js');
const json = async f => (await fetch(f)).json();
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }, eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// 1. Once everything has been seen, rounds rotate through it: four rounds of ten cover forty different sentences, with the schedule on.
S.labSched = true;
const s1 = await json('data/lab/s1.json'), pool = s1.items.map(it => ({ f: 's1', n: 1, it, tag: s1.tags[it[1]] }));
for (const x of pool) T.markSeen('s1', x.it[0]);
const seenRounds = [];
for (let r = 0; r < 4; r++) { const got = T.draw(pool, 10, x => x.tag[0]); seenRounds.push(...got.map(x => x.it[0])); for (const x of got) T.markSeen('s1', x.it[0]); }
eq(new Set(seenRounds).size, 40, 'four rounds over an exhausted lesson repeat nothing');
eq(T.lb().seen.s1.length, pool.length * 4, 'moving an id to the end keeps every id once');
// A missed sentence waits for its day when the schedule is on, and leads the round when it is off; a missed quick read always leads.
const miss = pool[50].it[0]; T.setMiss('s1', miss, true);
ok(!T.draw(pool, 10).some(x => x.it[0] === miss), 'a scheduled miss does not lead every round');
S.labSched = false; ok(T.draw(pool, 10).some(x => x.it[0] === miss), 'without the schedule a miss comes first'); S.labSched = true;
T.setMiss('s1', miss, false);

// 2. Typed answers follow the Cards rules: a full stop or quotes are ignored, е may stand for ё but not ё for е.
Object.assign(S, { ignorePunct: true, yoEqual: true });
ok(T.sameAns('кармана.', 'карма́на'), 'a trailing full stop is not wrong');
ok(T.sameAns('«кармана»', 'карма́на'), 'quotes are not wrong');
ok(T.sameAns('Кармана', 'карма́на'), 'case is not wrong');
ok(T.sameAns('ее', 'её'), 'е typed for ё passes');
ok(!T.sameAns('всё', 'все'), 'ё typed for е does not');
S.ignorePunct = false; ok(!T.sameAns('кармана.', 'карма́на'), 'with Ignore punctuation off a full stop counts'); S.ignorePunct = true;

// 3. Levels 5 and 6 distinguish target form from sentence meaning and dictation.
const C = [['У бра́та нет рабо́ты.', 'рабо́ты']];
eq(judgeWhole('у брата нет работы', C).how, 'same', 'the same sentence');
eq(judgeWhole('Работы у брата нет.', C).how, 'order', 'another word order is right');
ok(!judgeWhole('У моего брата нет работы.', C).ok, 'an unreviewed addition needs a second check');
eq(judgeWhole('У моего брата нет работы.', C).how, 'form', '…and says the sentence differs');
ok(!judgeWhole('У брата нет работа.', C).ok && !judgeWhole('У брата нет работа.', C).form, 'a wrong form is wrong');
const lone = judgeWhole('работы', C); ok(!lone.ok && lone.form, 'the form alone is not a sentence, and is not a grammar miss either');
ok(!judgeWhole('У меня есть брат.', [['У меня́ брат.', '—']]).ok, 'a word where none goes is wrong, whatever else matches');
ok(judgeWhole('Брат у меня.', [['У меня́ брат.', '—']]).ok, '…and the right words in another order are right');
ok(judgeWhole('Это старый стол', [['Вот ста́рый стол.', 'ста́рый'], ['Э́то ста́рый стол.', 'ста́рый']]).how === 'same', 'every sentence with the same English is accepted');

// 4. Adaptive levels keep what settles the answer: hint kinds.
eq(hintKind('arrived'), 'mean'); eq(hintKind('писа́ть / написа́ть'), 'pair'); eq(hintKind('кни́га'), 'lemma'); eq(hintKind('2'), 'mean'); n += 4;

// 5. The mock-exam estimate tolerates one weak level and never says Below 1 for half right or better.
const L28 = exLevel({ x1: [4, 6], x1p: [6, 6], x2: [7, 7], x2p: [5, 5], x3: [6, 6] });
eq([L28.est, L28.skip], ['x3', 'x1'], '28 of 30 with both slips on level 1 is level 3, uneven');
eq(exLevel({ x1: [3, 6], x1p: [3, 6], x2: [4, 7], x2p: [2, 5], x3: [3, 6] }).est, 'x1', 'half right is never Below 1');
ok(exLevel({ x1: [3, 6], x1p: [3, 6], x2: [4, 7], x2p: [2, 5], x3: [3, 6] }).low, '…and is marked as such');
eq(exLevel({ x1: [2, 6], x1p: [1, 6], x2: [2, 7], x2p: [1, 5], x3: [2, 6] }).est, '0', 'a guesser is Below 1');
eq(exLevel({ x1: [6, 6], x1p: [2, 6], x2: [6, 6], x2p: [2, 6], x3: [6, 6] }).est, 'x1', 'a whole weak level stops the climb when the next two are not both held');
eq(exLevel({ x1: [6, 6], x1p: [6, 6], x2: [4, 6], x2p: [1, 6], x3: [0, 6] }).est, 'x2', 'four of six holds a level');
eq([exNeed(6), exNeed(7), exNeed(5)], [4, 5, 4], 'what each level needs');
const L2 = exLevel({ x1: [6, 6], x1p: [6, 6], x2: [4, 6], x2p: [3, 6], x3: [0, 6] }); eq([L2.lo, L2.hi], ['x1p', 'x2p'], 'a bare hold with half the next level gives a range');

// 6. Grammar examples are matched to the exact point.
const {form:countForm}=await import('../../js/numbers.js');
for (const [n,noun] of [[12,'лет'],[21,'год'],[22,'го́да'],[25,'лет'],[112,'лет']])
  eq(countForm(n,'год','го́да','лет'),noun,'age after '+n);
for (const noun of ['21 год','22 го́да','25 лет','112 лет']) ok(studyRule('age.let',21,'').includes(noun),noun);
ok(studyRule('num24',18,'').includes('11–14'),'two does not include twelve');
ok(studyRule('num5',27,'').includes('22 до́ма'),'twenty-two does not take genitive plural');
ok(studyRule('kuda.gde',9,'').includes('в or на'),'location with в / на');
ok(studyRule('kuda.gde',24,'').includes('под столо́м'),'location under');
ok(studyRule('kuda.gde',24,'').includes('под стол.'),'movement under');
ok(examplePair('loc.u',12)[1].includes('в лесу́'),'the special locative');
ok(examplePair('poltora.n',19)[2].includes('полторы́'),'feminine one and a half');
const ex = (t, l) => (examplePair(t, l) || [])[1] || null;
ok(!/нет/.test(ex('gender', 2) || ''), 'gender does not get нет + genitive');
ok(/Он здесь/.test(ex('gender', 2)), 'gender gets он / она');
ok(/пя́т/.test(ex('dates', 21)), 'dates get dates, not the dative');
eq(ex('conj.words', 14), null, 'conjunctions get no verb-ending pair');
ok(/неде́л/.test(examplePair('acc.time', 19)[2]), 'acc.time gets the accusative of time');
ok(/хиру́рг/.test(ex('inst.pred', 106)), 'inst.pred gets the predicate instrumental, not the tool');
ok(/Догово́р/.test(ex('part105', 105)), 'participles get a participle pair');
eq(ex('skolko', 9), null, 'lesson 9 много/мало has no noun after it');
ok(/книг/.test(examplePair('skolko', 18)[1]), 'lesson 18 сколько + genitive does');
eq(ex('put', 35), null, 'путь in lesson 35 is not положить');
ok(!/See what changed/.test(explain('arrived', 'пришёл', 'came.m', 24)), 'a meaning hint gives no letter diff');
ok(/писа<strong>л/.test(explain('писа́ть / написа́ть', 'писал', 'asp.past', 14)), 'a pair hint is compared through the member the answer comes from');
ok(/взя<strong>л/.test(explain('брать / взять', 'взял', 'asp26', 26)), '…брать / взять → взял');
ok(/Куда/.test(explain('большой город', 'большом городе', 'prep', 5)), 'the prepositional pair still shows');

// 7. The tap glossary: hyphenated words are one word, and a phrase gloss stands only where its phrase does.
eq(hyGloss({}, 'из-за'), 'из-за: because of; from behind'); eq(hyGloss({}, 'кто-то'), 'кто-то: someone'); eq(hyGloss({}, 'когда-нибудь'), 'когда-нибудь: ever, at any time');
eq(hyGloss({}, 'по-прежнему'), 'по-прежнему: as before; still'); eq(hyGloss({}, 'два-три'), 'два-три: two or three'); eq(hyGloss({}, 'бизнес-ланча'), 'бизнес-ланч: business lunch'); n += 6;
eq(hyGloss({ то: 'then' }, 'чего-то'), 'чего-то: something', 'never the то of «then»');
eq(hyGloss({ повар: 'шеф-повар: head chef' }, 'шеф-повар'), 'шеф-повар: head chef');
ok(phraseHere(['в', 'детском', 'саду'], 2, 'детский сад'), 'an inflected phrase is found');
ok(!phraseHere(['мы', 'гуляли', 'в', 'саду'], 3, 'детский сад'), 'a stray word is not the phrase');
ok(!phraseHere(['и', 'это', 'то'], 0, 'и то'), 'a phrase of small words must stand in a row');
eq(glossAt({ сад: 'детский сад: kindergarten' }, ['мы', 'гуляли', 'в', 'сад'], 3), null, 'a phrase gloss does not spread to the word alone');
eq(glossAt({ сад: 'детский сад: kindergarten', детский: 'детский сад: kindergarten' }, ['детский', 'сад'], 1), 'детский сад: kindergarten');
eq(glossAt({ всё: 'everything', все: 'everybody, all' }, ['всё'], 0), 'everything', 'a key with ё is read as written first');
eq(glossAt({ ребенок: 'child' }, ['ребёнок'], 0), 'child', '…and as е when the builder folded it');
ok(courseCard('суббота') && courseCard('суббота').n === 8, 'a course word is found for «In the course»');

// A text of one's own: its words are looked up in the course's words, the dictionary tables, the verb tables and the pronouns.
T.dict(await json('data/dict.json'));
const og = lab.ownGl('Мой брат живёт в большом городе. Я его вижу каждый день.');
ok(/^жить: to live/.test(og['живёт']), 'a verb form finds its verb'); ok(/^город: /.test(og['городе']), 'a noun form finds its noun'); ok(/^он: /.test(og['его']), 'a pronoun form finds its pronoun'); ok(/^видеть: /.test(og['вижу']), 'вижу is видеть');
eq(glossAt(og, ['Мой', 'брат', 'живёт'], 2), og['живёт'], 'and the tap glossary reads it');

// 8. Listening splits sentences where a new one starts, not after «…» or a mid-sentence ellipsis.
eq(T.sents('«Ты придёшь?» — спросил он. Я не знаю… может быть, приду.'), ['«Ты придёшь?» — спросил он.', 'Я не знаю… может быть, приду.']); n++;

// 9. Reset clears what Texts wrote into the shared evidence, and older levels do not come back from a sync.
const ev = evidence(); ev.topics['grammar|18|net'] = { n: 1 }; ev.topics['text|3'] = { n: 1 }; ev.topics['card|x'] = { n: 1 }; ev.misses.push({ topic: 'ear|2' }, { topic: 'card|x' });
META.stages = { '18:net': [4, 0, Date.now() - 1000] };
labReset();
ok(!ev.topics['grammar|18|net'] && !ev.topics['text|3'] && ev.topics['card|x'], 'grammar, reading and listening topics go, the cards stay');
ok(!ev.misses.some(m => /^(grammar|text|ear)\|/.test(m.topic || '')) && ev.misses.some(m => m.topic === 'card|x'), 'their notebook entries go');
mergeStages({ '18:net': [5, 0, Date.now() - 500] }); eq(stage('18:net')[0], 1, 'a level from before the reset does not return');
mergeStages({ '18:net': [5, 0, Date.now() + 1000] }); eq(stage('18:net')[0], 5, 'a newer one does');

// 10. A past sitting keeps its parts, so it can be reopened; a bad part list is dropped, not the sitting.
const part = ['e1', 'abcd', 'x1', [0, null, 2], [[0, 1, 2, 3], [1, 0, 2, 3], [3, 2, 1, 0]]];
labImport({ v: 1, ex: [{ t: 1, secs: 60, f: 'e1', est: 'x1', lv: { x1: [1, 3] }, ty: { 1: [1, 3] }, bl: 1, rep: 2, parts: [part] }, { t: 2, secs: 60, f: 'e2', est: '0', lv: { x1: [0, 3] }, ty: {}, parts: [['e2', 'abcd', 'x1', [5], [[0]]]] }] }, true);
const X = labExport().ex; eq(X[0].parts, [part], 'parts survive'); eq([X[0].bl, X[0].rep], [1, 2], 'blanks and repeats survive'); ok(X[1] && !X[1].parts, 'a broken part list is dropped, the sitting kept');

// A right answer on this device, after the other device's miss, wins the merge.
labImport({ v: 1 }, true); T.markSeen('q1', 'Hq21'); T.setMiss('q1', 'Hq21', false);
labImport({ v: 1, seen: { q1: 'Hq21' }, miss: { q1: 'Hq21' }, changed: { 'q1:Hq21': Date.now() - 864e5 } }, false);
eq(labExport().miss.q1 || '', '', 'an older miss from another device does not come back');

// 11. Word pairs: the built-in ones are course words, gated by lesson; a pair of the learner's own is asked by meaning.
for (const [ln, words, why, ss] of PAIRS) { ok(ss.every(s => s[0].split('___').length === 2 && (s[1] === 0 || s[1] === 1) && s[2] && s[3] && s[2] !== s[3]), words.join('/') + ': well-formed sentences'); ok(ss.some(s => s[1] === 0) && ss.some(s => s[1] === 1), words.join('/') + ': sentences for both words'); }
S.cur = 38; const all = contrasts().filter(p => p.sentences); eq(all.length, PAIRS.length, 'every built-in pair finds its course cards');
ok(all.every(p => p.pair.every(c => c.n <= p.n)), 'each word is taught by its pair\'s lesson');
S.cur = 10; ok(contrasts().every(p => !p.sentences || p.n <= 10), 'pairs wait for their lesson');
S.cur = 38;
const pq = pairQueue(all.slice(0, 3)); ok(pq.length === 6 && pq.every(x => x.contrast.opts.includes(x.contrast.answer) && x.contrast.built), 'two built-in questions a pair');
ev.pairs = { [JSON.stringify(['v:11:ходить / идти', 'v:9:идти'])]: [3, 0], [JSON.stringify(['v:14:слышать', 'v:9:слушать'])]: [2, 0] };
const mine = contrasts(); ok(!mine.some(p => !p.sentences && p.words.some(w => /идти/.test(w))), 'one verb in two cards is not a pair');
eq(mine.find(p => p.sentences && p.words[0] === 'слы́шать').count, 2, 'a built-in pair takes over the same personal pair');
const a = Object.values(CARDS).find(c => c.id === 'v:23:прошлый'), b = Object.values(CARDS).find(c => c.id === 'v:13:последний');
ok(a && b, "the two test cards exist"); if (a && b) { ev.pairs = { [JSON.stringify([a.id, b.id])]: [1, 0] }; S.cur = 15; const p = contrasts().find(x => !x.sentences); ok(p && pairQueue([p]).every(x => /^Which word means/.test(x.contrast.context) && x.contrast.other), 'a personal pair is asked by meaning, as a real mix-up'); }

console.log(`texts: all ${n} checks passed`);
