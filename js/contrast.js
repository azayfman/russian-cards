import { $, $$, esc, ic, ruH, shuffle, norm, plain, headword } from './util.js';
import { CARDS } from './data.js';
import { ST, S } from './store.js';
import { evidence, forgetPair } from './learning.js';
import { sheet, sheetHead, closeSheets, sheetUpdate, toast } from './ui.js';
import { sfx } from './audio.js';
import { MODES, hooks, startSession, SES, sbody, sfoot, optsHtml, afterAnswer } from './session.js';

// Built-in pairs the course teaches, each shown once its later word has been taught: [lesson, the two words as the course lists them,
// a one-line rule, sentences]. A sentence names the two forms offered, both fitting the same slot, and which one is right (0 or 1).
export const PAIRS = [
  [9, ['где', 'куда́'], 'Где asks where something is. Куда asks where to, with a verb of motion.', [['___ ты живёшь?', 0, 'Где', 'Куда́'], ['___ ты идёшь?', 1, 'Где', 'Куда́'], ['___ моя́ кни́га?', 0, 'Где', 'Куда́'], ['___ вы е́дете ле́том?', 1, 'Где', 'Куда́']]],
  [7, ['учи́ть', 'изуча́ть'], 'Учи́ть: to learn by heart, or to teach someone. Изуча́ть: to study a subject or a question in depth.', [['Ве́чером я ___ но́вые слова́.', 0, 'учу́', 'изуча́ю'], ['Учёные ___ ко́смос.', 1, 'у́чат', 'изуча́ют'], ['Мать ___ сы́на чита́ть.', 0, 'у́чит', 'изуча́ет'], ['Врачи́ ___ э́ту боле́знь.', 1, 'у́чат', 'изуча́ют']]],
  [11, ['идти́', 'ходи́ть'], 'Идти́: one trip under way, in one direction. Ходи́ть: there and back, or again and again.', [['Сейча́с я ___ домо́й.', 0, 'иду́', 'хожу́'], ['Ка́ждый день я ___ в парк.', 1, 'иду́', 'хожу́'], ['Смотри́, куда́ ___ э́тот челове́к?', 0, 'идёт', 'хо́дит'], ['Мой брат ча́сто ___ в кино́.', 1, 'идёт', 'хо́дит']]],
  [11, ['говори́ть', 'расска́зывать'], 'Говори́ть: to speak, to talk. Расска́зывать: to tell a story, or tell about something at length.', [['Он хорошо́ ___ по-ру́сски.', 0, 'говори́т', 'расска́зывает'], ['Ба́бушка ___ де́тям ска́зку.', 1, 'говори́т', 'расска́зывает'], ['Мы ___ по телефо́ну.', 0, 'говори́м', 'расска́зываем'], ['Учи́тель ___ интере́сную исто́рию.', 1, 'говори́т', 'расска́зывает']]],
  [12, ['е́хать', 'е́здить'], 'Е́хать: one trip by vehicle under way. Е́здить: there and back, or regularly.', [['Мы сейча́с ___ на рабо́ту на авто́бусе.', 0, 'е́дем', 'е́здим'], ['Ка́ждое ле́то мы ___ на мо́ре.', 1, 'е́дем', 'е́здим'], ['Куда́ вы ___ за́втра у́тром?', 0, 'е́дете', 'е́здите'], ['Он ча́сто ___ в Москву́.', 1, 'е́дет', 'е́здит']]],
  [14, ['слы́шать', 'слу́шать'], 'Слы́шать: the sound reaches you. Слу́шать: you pay attention to it.', [['Говори́те гро́мче, я вас пло́хо ___.', 0, 'слы́шу', 'слу́шаю'], ['Ве́чером я ___ му́зыку.', 1, 'слы́шу', 'слу́шаю'], ['Из-за шу́ма я переста́л ___ твой го́лос.', 0, 'слы́шать', 'слу́шать'], ['На уро́ке ну́жно внима́тельно ___ учи́теля.', 1, 'слы́шать', 'слу́шать']]],
  [14, ['ви́деть', 'смотре́ть'], 'Ви́деть: something reaches your eyes. Смотре́ть: you watch or look on purpose.', [['Без очко́в я пло́хо ___.', 0, 'ви́жу', 'смотрю́'], ['Ве́чером мы ___ телеви́зор.', 1, 'ви́дим', 'смо́трим'], ['Вчера́ я ___ твоего́ бра́та в магази́не.', 0, 'ви́дел', 'смотре́л'], ['Мы ___ футбо́л по телеви́зору.', 1, 'ви́дим', 'смо́трим']]],
  [16, ['начина́ть', 'начина́ться'], 'Начина́ть: someone starts something. Начина́ться: something starts, with no object.', [['Преподава́тель ___ уро́к в де́вять.', 0, 'начина́ет', 'начина́ется'], ['Уро́к ___ в де́вять.', 1, 'начина́ет', 'начина́ется'], ['Я ___ рабо́ту в во́семь.', 0, 'начина́ю', 'начина́юсь'], ['Фильм ___ че́рез час.', 1, 'начина́ет', 'начина́ется']]],
  [16, ['открыва́ть', 'открыва́ться'], 'Открыва́ть: someone opens something. Открыва́ться: something opens, with no object.', [['Продаве́ц ___ магази́н в де́сять.', 0, 'открыва́ет', 'открыва́ется'], ['Магази́н ___ в де́сять.', 1, 'открыва́ет', 'открыва́ется'], ['Он ___ окно́.', 0, 'открыва́ет', 'открыва́ется'], ['Ба́нк ___ в во́семь утра́.', 1, 'открыва́ет', 'открыва́ется']]],
  [18, ['спра́шивать', 'проси́ть'], 'Спра́шивать: to ask a question. Проси́ть: to ask for something, or ask someone to do it.', [['Студе́нт ___ преподава́теля о те́сте.', 0, 'спра́шивает', 'про́сит'], ['Он ___ меня́ помо́чь.', 1, 'спра́шивает', 'про́сит'], ['Я ___, где вокза́л.', 0, 'спра́шиваю', 'прошу́'], ['Я ___ вас говори́ть ме́дленнее.', 1, 'спра́шиваю', 'прошу́']]],
  [19, ['лежа́ть', 'стоя́ть'], 'Лежа́ть: lying flat. Стоя́ть: standing upright.', [['Кни́га ___ на столе́.', 0, 'лежи́т', 'стои́т'], ['Ва́за ___ на окне́.', 1, 'лежи́т', 'стои́т'], ['Ключи́ ___ в су́мке.', 0, 'лежа́т', 'стоя́т'], ['Маши́на ___ у до́ма.', 1, 'лежи́т', 'стои́т']]],
  [21, ['по́мнить', 'вспомина́ть'], 'По́мнить: to keep something in memory. Вспомина́ть: to call it back to mind.', [['Я хорошо́ ___ э́тот день.', 0, 'по́мню', 'вспомина́ю'], ['Ста́рый солда́т ча́сто ___ войну́.', 1, 'по́мнит', 'вспомина́ет'], ['Ты ___ мой телефо́н?', 0, 'по́мнишь', 'вспомина́ешь'], ['Мы ча́сто ___ на́ше де́тство.', 1, 'по́мним', 'вспомина́ем']]],
  [22, ['жени́ться', 'вы́йти за́муж'], 'Жени́ться на + Prep.: said of a man. Вы́йти за́муж за + Acc.: said of a woman.', [['Ива́н хо́чет ___ на Ма́ше.', 0, 'жени́ться', 'вы́йти за́муж'], ['Ма́ша хо́чет ___ за Ива́на.', 1, 'жени́ться', 'вы́йти за́муж'], ['Когда́ ты ___ на Ле́не?', 0, 'же́нишься', 'вы́йдешь за́муж'], ['Моя́ сестра́ ско́ро ___ за врача́.', 1, 'же́нится', 'вы́йдет за́муж']]],
  [23, ['знать', 'уме́ть'], 'Знать takes a fact or a person. Уме́ть with an infinitive is a skill you have learned.', [['Ты ___ а́дрес шко́лы?', 0, 'зна́ешь', 'уме́ешь'], ['Ты ___ пла́вать?', 1, 'зна́ешь', 'уме́ешь'], ['Я не ___ его́ бра́та.', 0, 'зна́ю', 'уме́ю'], ['Моя́ сестра́ хорошо́ ___ гото́вить.', 1, 'зна́ет', 'уме́ет']]],
  [23, ['мочь', 'уме́ть'], 'Мочь: something allows it, or does not, now. Уме́ть: you have learned how.', [['Сего́дня я не ___ прийти́: я рабо́таю.', 0, 'могу́', 'уме́ю'], ['Я не ___ води́ть маши́ну: я никогда́ не учи́лся.', 1, 'могу́', 'уме́ю'], ['Ты ___ мне помо́чь сейча́с?', 0, 'мо́жешь', 'уме́ешь'], ['Я ___ пла́вать, но сего́дня вода́ холо́дная.', 1, 'могу́', 'уме́ю']]],
  [23, ['учи́ться', 'занима́ться'], 'Учи́ться: to be a student somewhere. Занима́ться: to do one’s studying (at home, in the library), or to go in for something.', [['Мой брат ___ в университе́те.', 0, 'у́чится', 'занима́ется'], ['Ве́чером я ___ в библиоте́ке.', 1, 'учу́сь', 'занима́юсь'], ['Где ты ___? — В шко́ле.', 0, 'у́чишься', 'занима́ешься'], ['Она́ ___ спо́ртом.', 1, 'у́чится', 'занима́ется']]],
  [23, ['после́дний', 'про́шлый'], 'После́дний: the last of a series, the final one. Про́шлый: the one before this one.', [['Э́то ___ авто́бус сего́дня.', 0, 'после́дний', 'про́шлый'], ['В ___ году́ я жил в Ки́еве.', 1, 'после́днем', 'про́шлом'], ['Дека́брь — ___ ме́сяц го́да.', 0, 'после́дний', 'про́шлый'], ['На ___ неде́ле мы бы́ли в теа́тре.', 1, 'после́дней', 'про́шлой']]],
  [23, ['сле́дующий', 'бу́дущий'], 'Сле́дующий: the next one in a row. Бу́дущий: still to come, in the future.', [['Выходи́те на ___ остано́вке.', 0, 'сле́дующей', 'бу́дущей'], ['Он её ___ муж.', 1, 'сле́дующий', 'бу́дущий'], ['Отве́тьте на ___ вопро́с.', 0, 'сле́дующий', 'бу́дущий'], ['Мы говори́ли о ___ на́шей страны́.', 1, 'сле́дующем', 'бу́дущем']]],
  [24, ['класть', 'ста́вить'], 'Класть: to lay something flat. Ста́вить: to stand something upright.', [['Я ___ кни́гу на стол.', 0, 'кладу́', 'ста́влю'], ['Она́ ___ ва́зу на окно́.', 1, 'кладёт', 'ста́вит'], ['Куда́ ___ ключи́?', 0, 'класть', 'ста́вить'], ['Не на́до ___ буты́лку на пол.', 1, 'класть', 'ста́вить']]],
  [24, ['то́же', 'та́кже'], 'То́же: the same as someone else (me too). Та́кже: something more, in addition.', [['Ты студе́нт? Я ___ студе́нт.', 0, 'то́же', 'та́кже'], ['Он говори́т по-ру́сски, а ___ по-англи́йски.', 1, 'то́же', 'та́кже'], ['Ма́ма уста́ла, па́па ___ уста́л.', 0, 'то́же', 'та́кже'], ['Мы купи́ли хлеб, а ___ молоко́.', 1, 'то́же', 'та́кже']]],
  [26, ['люби́ть', 'нра́виться'], 'Люби́ть: the one who loves is the subject. Нра́виться: what is liked is the subject, and the person is in the dative.', [['Я ___ чита́ть.', 0, 'люблю́', 'нра́вится'], ['Мне ___ э́тот го́род.', 1, 'люблю́', 'нра́вится'], ['Моя́ сестра́ ___ ко́шек.', 0, 'лю́бит', 'нра́вится'], ['Тебе́ ___ на́ша кварти́ра?', 1, 'лю́бишь', 'нра́вится']]],
  [28, ['сиде́ть', 'сади́ться'], 'Сиде́ть: to be sitting (где? the prepositional). Сади́ться: to sit down (куда? the accusative).', [['Он ___ за столо́м и рабо́тает.', 0, 'сиди́т', 'сади́тся'], ['Ка́ждый ве́чер он ___ в кре́сло и чита́ет.', 1, 'сиди́т', 'сади́тся'], ['Де́ти ___ в кла́ссе.', 0, 'сидя́т', 'садя́тся'], ['Пассажи́ры ___ в авто́бус.', 1, 'сидя́т', 'садя́тся']]],
  [32, ['нести́', 'носи́ть'], 'Нести́: carrying one load now, in one direction. Носи́ть: carrying often, there and back, or wearing.', [['Сейча́с я ___ су́мку домо́й.', 0, 'несу́', 'ношу́'], ['Он всегда́ ___ очки́.', 1, 'несёт', 'но́сит'], ['Куда́ ты сейча́с ___ э́ти кни́ги?', 0, 'несёшь', 'но́сишь'], ['Зимо́й она́ ___ шу́бу.', 1, 'несёт', 'но́сит']]],
  [32, ['вести́', 'води́ть'], 'Вести́: leading someone on one trip now. Води́ть: regularly, or driving a car.', [['Сейча́с оте́ц ___ дочь к врачу́.', 0, 'ведёт', 'во́дит'], ['Ка́ждый день мать ___ сы́на в шко́лу.', 1, 'ведёт', 'во́дит'], ['Куда́ ты нас ___?', 0, 'ведёшь', 'во́дишь'], ['Ты уме́ешь ___ маши́ну?', 1, 'вести́', 'води́ть']]]
];
const vocab = () => Object.values(CARDS).filter(c => c.t === 'v' && !c.custom);
const heads = c => plain(c.ru).split('/').map(x => norm(headword(x))).filter(Boolean);      // 'ходи́ть / идти́' has two words in it
const stH = s => esc(s).replace(/([аеёиоуыэюяАЕЁИОУЫЭЮЯ])\u0301/g, '<span class="st">$1</span>').replace(/\u0301/g, '');      // a rule's Russian words with their stress shown the app's way
const reach = () => { const n = S.cur || 0; return n >= 101 ? 99 : n; };      // thematic units come after the course's 38 lessons
// The course card a built-in word belongs to: one whose own first word it is, else one whose text starts with it ('выходи́ть / вы́йти за́муж').
const cardOf = (w, n, cards) => cards.find(c => c.n <= n && norm(headword(c.ru)) === norm(w)) || cards.find(c => c.n <= n && plain(c.ru).split('/').some(m => norm(m).trim().startsWith(norm(w))));
const headS = c => String(c.ru).split(/\s*(?:\/|,|;|\(|\[|\+| – | - )\s*/)[0].trim();      // a card's first word, stress marks kept
export function contrasts() {
  const cards = vocab(), max = reach(), built = [];
  for (const [n, words, why, sentences] of PAIRS) { if (n > max) continue; const pair = words.map(w => cardOf(w, n, cards)); if (pair.some(c => !c)) continue; built.push({ n, words, pair, why, sentences, count: 0 }); }
  built.sort((a, b) => a.n - b.n);
  const personal = [];
  for (const [key, [count]] of Object.entries(evidence().pairs).sort((a, b) => b[1][0] - a[1][0])) {
    let ids; try { ids = JSON.parse(key); } catch { continue; }
    if (!Array.isArray(ids) || ids.length !== 2) continue;
    const pair = ids.map(id => CARDS[id]);
    if (pair.some(c => !c || ST.cards[c.id]?.su) || pair[0].en === pair[1].en || norm(pair[0].ru) === norm(pair[1].ru)) continue;
    const [a, b] = pair.map(heads); if (a.some(x => b.includes(x))) continue;      // one word in two cards (учи́ться + Inf. / в + Prep.): not a pair to tell apart
    const same = built.find(p => p.words.every(w => [...a, ...b].includes(norm(w)))); if (same) { same.count += count; continue; }      // a built-in pair already covers it
    personal.push({ count, words: pair.map(headS), pair, why: '', key });      // key: the evidence entry, so 'Not a mix-up' can drop it
  }
  return [...personal, ...built];
}
// Built-in pairs are asked in their own sentences, two of them a round, one for each word. A pair of the learner's own is asked by
// meaning: which of the two words means this? A gap made from a card's example would often take both words, or neither form.
export function pairQueue(groups) {
  return shuffle(groups.flatMap(({ words, pair, sentences, why }) => {
    if (sentences) return [0, 1].map(i => { const s = shuffle(sentences.filter(x => x[1] === i))[0]; return { ...pair[i], contrast: { built: true, opts: [s[2], s[3]], answer: s[2 + i], context: s[0], why, full: s[0].replace('___', s[2 + i]) } }; });
    return pair.map((c, i) => ({ ...c, contrast: { opts: words, answer: words[i], context: 'Which word means «' + c.en + '»?', why: '', other: pair[1 - i], both: pair } }));
  }));
}
// After a pair of the learner's own: both words side by side, each with its meaning and its own example.
const compareH = both => `<div class="cmp">${both.map(c => { const ex = hooks.exampleFor(c); return `<div><b class="ru">${ruH(headS(c))}</b><small>${esc(c.en)}</small>${ex ? `<span class="ru">${ruH(ex[0])}</span>${ex[1] ? `<small>${esc(ex[1])}</small>` : ''}` : ''}</div>`; }).join('')}</div>`;
MODES.contrast = {
  noSrs: true, noRequeue: true,
  show(c) {
    const x = c.contrast;
    const q = SES.cur = { base: c, kind: 'v', label: 'Words I confuse', ans: x.answer, ruAns: true, opts: shuffle(x.opts.slice()), other: x.built ? null : x.other, say: x.full || null };      // a miss in a built-in sentence is not a mix-up of two cards
    sbody.innerHTML = `<div class="qcard"><div class="qlabel">${x.built ? 'Which word fits?' : 'Which word is it?'}</div><div class="q-main ${x.built ? 'ru ' : ''}sm">${x.built ? ruH(x.context) : esc(x.context)}</div></div>${optsHtml(q)}<div id="contrastResult" role="status"></div>`;
    sfoot.innerHTML = '';
    q.onPick = (i, ok) => {
      $$('.opt', sbody).forEach((b, k) => { b.disabled = true; b.classList.add(q.opts[k] === x.answer ? 'ok' : i === k ? 'no' : 'dim'); });
      $('#contrastResult').innerHTML = `<div class="res ${ok ? 'ok' : 'no'}"><b class="ru">${ruH(x.full || x.answer)}</b>${x.why ? `<small>${stH(x.why)}</small>` : ''}</div>${x.both ? compareH(x.both) : ''}${x.full ? `<button class="chip lsay" data-act="say" data-say="${esc(x.full)}" data-tts="1">${ic('speaker')}Hear the sentence</button>` : ''}`;
      afterAnswer(q, ok, { stay: true, srs: false });
    };
  }
};
// A pair of the learner's own has a 'Not a mix-up' button beside it: a slip that was never a confusion leaves the list (a later real one brings it back).
function confHtml() {
  const sets = contrasts(), next = PAIRS.map(p => p[0]).filter(n => n > reach()).sort((a, b) => a - b)[0];
  const body = (p, i) => `<span><span class="ru">${ruH(p.words.join(' ↔ '))}</span><small>${p.sentences ? stH(p.why) : esc(p.pair.map(c => c.en).join(' · '))}${p.count ? ' · ' + p.count + ' mix-up' + (p.count === 1 ? '' : 's') : ''}</small></span>`;
  return sheetHead('Words I confuse') + `<p class="note">Mix-ups from your answers come first, then pairs the course teaches, each once its lesson is reached. Each pair has its rule after you answer.</p>
      ${sets.length ? `<button class="btn p full" data-act="pairRound">Practice a mix</button>
      <div class="mod">Pairs</div><div class="grp">${sets.map((p, i) => p.key ? `<div class="row prow"><button class="pmain" data-act="pairRound" data-i="${i}">${body(p, i)}</button><button class="chip" data-act="pairForget" data-k="${esc(p.key)}" aria-label="${esc(p.words.join(' and '))}: not a mix-up">Not a mix-up</button></div>` : `<button class="row" data-act="pairRound" data-i="${i}">${body(p, i)}</button>`).join('')}</div>` : ''}
      ${next ? `<p class="note">${sets.length ? 'More pairs open' : 'Pairs open'} as the lessons teach them: the next with Lesson ${next}.</p>` : ''}`;
}
export const CONTRAST_ACT = {
  confusions() { sheet(confHtml(), null, { push: true }); },
  pairForget(el) { if (!forgetPair(el.dataset.k)) return; sfx('del'); toast('Taken off the list', 'A real mix-up later brings it back', 'check'); sheetUpdate(confHtml()); },
  pairRound(el) {
    const all = contrasts(); if (!all.length) return; const groups = el.dataset.i != null ? [all[+el.dataset.i]].filter(Boolean) : all.slice(0, 8);
    closeSheets(); startSession('contrast', pairQueue(groups), { noSrs: true });
  }
};
