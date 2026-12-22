// js/form-names.js: the name of a wrong choice and of the form the sentence needs, from the course's own tables. Fixed cases first,
// then every wrong choice of every sentence drill: no explanation may name the same form for both.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { explainChoice } from '../../js/form-names.js';
const read = f => JSON.parse(readFileSync(new URL('../../data/' + f, import.meta.url), 'utf8')), dict = read('dict.json'), verbs = read('course.json').verbs;
const say = (picked, answer, hint, sentence, tag) => explainChoice({ picked, answer, hint, sentence, tag }, dict, verbs);
const is = (args, picked, need, after = '') => assert.deepEqual((({ either, ...e }) => e)(say(...args) || {}), { picked, need, after }, args.join(' · '));
is(['биле́т', 'биле́та', 'биле́т', 'Оте́ц купи́л три {} в теа́тр.', 'num24'], 'nominative or accusative singular', 'genitive singular', 'три');
is(['сестру́', 'сестре́', 'сестра́', 'Мы говори́ли о {}.', 'o.prep'], 'accusative singular', 'prepositional singular', 'о');
is(['пригото́вить', 'гото́вить', 'гото́вить / пригото́вить', 'Он на́чал {} у́жин.', 'inf.proc'], 'perfective infinitive', 'imperfective infinitive');
is(['понима́ли', 'понима́л', 'понима́ть', 'Он не {} вопро́с.', 'past'], 'imperfective past, plural', 'imperfective past, masculine');
is(['угле́', 'углу́', 'у́гол', 'Кот сиди́т в {} и не выхо́дит.', 'loc.u'], 'prepositional singular', 'special place form in -у', 'в');
is(['по́рту', 'порт', 'порт', 'Трамва́й идёт в {}.', 'kuda'], 'dative singular', 'accusative singular', 'в');
is(['бе́лая', 'бе́лые', 'бе́лый', 'Э́ти ту́фли {}.', 'color'], 'nominative singular, feminine', 'plural form');
is(['написа́ть', 'писа́ть', 'писа́ть / написа́ть', 'Она́ зако́нчила {} письмо́.', 'inf.proc'], 'perfective infinitive', 'imperfective infinitive');
is(['чита́л', 'прочита́л', 'чита́ть / прочита́ть', 'Он уже́ {} кни́гу.', 'asp.once'], 'imperfective past, masculine', 'perfective past, masculine');
// Nothing is said without the dictionary form, about a phrase, about another verb than the pair's, or when both readings fit.
assert.equal(say('он', 'она́', '', 'Где ма́ма? {} до́ма.', 'on'), null);
assert.equal(say('но́вая ку́ртка', 'но́вую ку́ртку', 'но́вая ку́ртка', 'Я купи́л {}.', 'acc'), null);
assert.equal(say('кни́га', 'кни́ге', 'constructor', '{}', 'toString'), null);
assert.equal(say('кни́гу', 'кни́гу', 'кни́га', 'Я чита́ю {}.', 'acc'), null);
let total = 0, told = 0;
for (const f of readdirSync(new URL('../../data/lab/', import.meta.url)).filter(f => /^s\d+\.json$/.test(f))) {
  const d = read('lab/' + f);
  for (const it of d.items) for (const w of it[5]) {
    total++; const e = say(w, it[3], it[4], it[2], d.tags[it[1]][0]); if (!e) continue; told++;
    assert.ok(e.picked && e.picked !== e.need && !/undefined/.test(e.picked + e.need), `${f} ${it[0]} ${w}: ${JSON.stringify(e)}`);
  }
}
assert.ok(told / total > .55, `only ${told} of ${total} wrong choices are named`);
console.log(`form names: ${told} of ${total} wrong choices named`);
