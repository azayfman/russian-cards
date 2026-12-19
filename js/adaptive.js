import { form } from './numbers.js';
import { META, save, S } from './store.js';
import { esc, plain, ruH } from './util.js';

export const levels = ['', 'Choose with English', 'Choose in Russian', 'Type the form', 'Fill the gap', 'Dictation', 'Translate into Russian'];
export const stage = key => META.stages?.[key] || [1,0,0];
export function moveStage(key, prior, ok) {
  const [level,run] = prior, advance = ok && run>=1;
  let next = Math.max(1, Math.min(6, level + (advance?1:ok?0:-1)));
  if (next === 5 && S.labDict === false && level !== 5) next = level < 5 ? 6 : 4;      // with dictation switched off the ladder goes from the gap straight to translation
  (META.stages ??= {})[key]=[next,advance||!ok?0:run+1,Date.now()];
  save();
  return next;
}
// An ordinary typed answer (not the adaptive ladder) is what level 3 asks: two right ones lift a point below it to level 3. A miss there moves nothing.
export function creditTyped(key) {
  const [level, run] = stage(key); if (level >= 3) return level;
  const r = run + 1, next = r >= 2 ? 3 : level; (META.stages ??= {})[key] = [next, r >= 2 ? 0 : r, Date.now()]; save(); return next;
}
// A reset on this device wins over older levels that come back from a backup or another device.
export function mergeStages(rows) {
  for (const [k,v] of Object.entries(rows||{})) {
    if (!/^\d+:[a-z0-9.]+$/i.test(k) || !Array.isArray(v) || v.length!==3 || !v.every(Number.isFinite) || !levels[v[0]]) continue;
    if (v[2]<=(META.stagesReset||0)) continue;
    if (stage(k)[2]<v[2]) (META.stages??={})[k]=v;
  }
}
export const sentenceKey = t => plain(t).toLowerCase().replace(/[^а-яёa-z0-9]+/gi,' ').trim();
// What the hint under a gap carries: a pair of verbs ('impf / pf'), a meaning (English, a number, an arrow), or the dictionary form.
export const hintKind = h => !h ? '' : / \/ /.test(h) ? 'pair' : /[A-Za-z0-9→≈]/.test(h) ? 'mean' : 'lemma';

// Two sentences that show a grammar point. Each point names its pair explicitly: a prefix match gave 'gender' the genitive and 'dates' the dative.
// Use the same noun forms as the Numbers trainer. The last two digits matter
// even when the last digit by itself would suggest another case.
const countRule='When counting, check the last two digits first. Endings 11–14 take the genitive plural. Otherwise use nominative singular after 1, genitive singular after 2–4 and genitive plural after 0 or 5–9.';
const countNouns={
  chas:['час','часа́','часо́в'], money:['рубль','рубля́','рубле́й'], 'age.let':['год','го́да','лет'],
  raz:['раз','ра́за','раз'], num109:['проце́нт','проце́нта','проце́нтов'], num24:['кни́га','кни́ги','книг'], num5:['дом','до́ма','домо́в']
};
const countNotes={
  money:' The same pattern gives {копе́йка}, {копе́йки}, {копе́ек}.',
  raz:' Also {мно́го раз}, {ско́лько раз}.',
  num5:' Compare {пять челове́к} with {мно́го люде́й}.',
  num109:' Compare {полтора́ проце́нта}, {в два ра́за}, {в пять раз}.'
};
const EX = {
  place:['Где? With в or на, location takes the prepositional. Куда? A destination takes the accusative with в or на, or the dative with к.','Мы живём в большо́м го́роде.','Мы е́дем в большо́й го́род.'],
  net:['Есть introduces what is present. Нет requires the genitive of what is absent.','У меня́ есть су́мка.','У меня́ нет су́мки.'],
  amount:['After много, мало, несколько and сколько a noun takes the genitive: plural if you can count it, singular if you cannot.','У нас мно́го книг.','У нас ма́ло вре́мени.'],
  num:[countRule,'Сейча́с два часа́.','Сейча́с пять часо́в.'],
  half:['Полтора with masculine and neuter nouns and полторы with feminine nouns take the genitive singular when counting.','Я ждал полтора́ часа́.','Она́ ждала́ полторы́ неде́ли.'],
  locative:['For location, some masculine nouns take a stressed -у or -ю after в or на. A destination still takes the accusative.','Мы гуля́ем в лесу́.','Мы идём в лес.'],
  move:['Где? For location behind or under something, use за or под with the instrumental. Куда? For movement to that position, use the accusative.','Ко́шка спит под столо́м.','Ко́шка пры́гнула под стол.'],
  part:['After a container or a measure (стакан, бутылка, пачка) the contents take the genitive.','Я пью молоко́.','Я хочу́ стака́н молока́.'],
  of:['Of what, or whose: the second noun takes the genitive.','Э́то ро́та.','Э́то команди́р ро́ты.'],
  genprep:['After до, после, из, от, у, около, без and для the noun takes the genitive.','Э́то рабо́та.','По́сле рабо́ты я иду́ домо́й.'],
  asp:['The first describes the activity. The second emphasizes finishing the book.','Я чита́л кни́гу два часа́.','Я прочита́л кни́гу за два часа́.'],
  fut:['Бу́ду with an imperfective infinitive describes the activity. The perfective future promises one finished result.','За́втра я бу́ду писа́ть пи́сьма.','За́втра я напишу́ письмо́ бра́ту.'],
  inf:['After начинать, кончать and любить: the imperfective. For one result you want: the perfective.','Я начина́ю чита́ть.','Я хочу́ прочита́ть э́ту кни́гу.'],
  imp:['Asking for one action: usually the perfective. Asking someone not to do it: the imperfective.','Закро́йте окно́, пожа́луйста.','Не закрыва́йте окно́.'],
  dat:['Who receives the object? The recipient takes the dative.','Э́то моя́ сестра́.','Я дал кни́гу сестре́.'],
  who:['With нравится, надо, нужно and удалось the person is in the dative.','Я люблю́ му́зыку.','Мне нра́вится му́зыка.'],
  agree:['The verb agrees with what is liked, not with the person.','Мне нра́вится э́та кни́га.','Мне нра́вятся э́ти кни́ги.'],
  k:['Going to a place: в or на. Going to a person: к and the dative.','Я иду́ в банк.','Я иду́ к врачу́.'],
  tool:['Чем? The tool takes the instrumental.','Э́то ру́чка.','Я пишу́ ру́чкой.'],
  with:['С and the instrumental: together with someone.','Я иду́ в кино́.','Я иду́ в кино́ с дру́гом.'],
  pred:['After стать, быть (past and future), являться and оказаться the noun takes the instrumental.','Он хиру́рг.','Он стал хиру́ргом.'],
  under:['For location, use the instrumental with над, под, перед, за, между and рядом с. For a destination, под and за take the accusative.','Э́то стол.','Ла́мпа виси́т над столо́м.'],
  acc:['The direct object here takes the accusative.','Э́то ку́ртка.','Я покупа́ю ку́ртку.'],
  time:['How long, or how often: the accusative, with no preposition.','Э́то была́ хоро́шая неде́ля.','Я был там одну́ неде́лю.'],
  conj:['The ending agrees with the subject. Compare singular and plural.','Я говорю́.','Мы говори́м.'],
  past:['In the singular, past tense agrees with gender.','Он чита́л.','Она́ чита́ла.'],
  gender:['Он stands for a masculine noun, она for a feminine one, оно for a neuter one.','Где стол? — Он здесь.','Где кни́га? — Она́ здесь.'],
  dates:['Which date it is: the nominative. On a date: the genitive.','Сего́дня пя́тое ма́я.','Мы прие́хали пя́того ма́я.'],
  about:['О and the prepositional: what you talk or think about.','Э́то моя́ семья́.','Я ду́маю о семье́.'],
  home:['Где? — дома, здесь, там. Куда? — домой, сюда, туда.','Я сейча́с до́ма.','Я иду́ домо́й.'],
  motion:['Идти, ехать, лететь: one trip in one direction, under way. Ходить, ездить, летать: there and back, or again and again.','Сейча́с я иду́ в магази́н.','Я ча́сто хожу́ в магази́н.'],
  refl:['Without -ся the verb takes an object. With -ся it does not: the action stays with the subject.','Я начина́ю уро́к.','Уро́к начина́ется.'],
  learn:['Учить takes an object: what you learn, or whom you teach. Учиться: to study somewhere, or, with an infinitive, to learn how.','Я учу́ но́вые слова́.','Я учу́сь в шко́ле.'],
  can:['Мочь: something allows it, or does not. Уметь: you have learned how.','Сего́дня я не могу́ пла́вать: вода́ холо́дная.','Я уме́ю пла́вать.'],
  pos:['Лежать: lying flat. Стоять: standing upright. Висеть: hanging.','Кни́га лежи́т на столе́.','Ла́мпа виси́т над столо́м.'],
  putv:['Положить: to lay flat. Поставить: to stand upright. Повесить: to hang.','Я положи́л кни́гу на стол.','Я поста́вил ва́зу на стол.'],
  genadj:['The adjective takes the case of its noun: after до, от, у, нет and the like, the genitive.','Э́то но́вый дом.','Мы живём недалеко́ от но́вого до́ма.'],
  kot:['Который takes the gender and number of the noun it stands for, and the case its own clause needs.','Э́то друг, кото́рый живёт в Москве́.','Э́то друг, кото́рого я давно́ зна́ю.'],
  cmp:['Than: чем and the nominative, or the genitive with no чем.','Брат вы́ше, чем я.','Брат вы́ше меня́.'],
  zhen:['Жениться на and the prepositional, of a man. Выйти замуж за and the accusative, of a woman.','Ива́н жени́лся на Ма́ше.','Ма́ша вы́шла за́муж за Ива́на.'],
  izza:['Из-за and the genitive: the cause of something bad. Благодаря and the dative: the cause of something good.','Мы опозда́ли из-за дождя́.','Мы успе́ли благодаря́ дру́гу.'],
  svoj:['Свой points back to the subject of its own clause. Его, её and их point to someone else.','Ива́н чита́ет свою́ кни́гу.','Ива́н чита́ет его́ кни́гу.'],
  tonib:['-то: one particular person or thing the speaker does not name. -нибудь: any one at all, in a question, a request or the future.','Кто́-то звони́л тебе́.','Тебе́ кто́-нибудь звони́л?'],
  chtoby:['Что reports a fact. Чтобы states what someone wants done, with the past tense when someone else is to act.','Он сказа́л, что брат пришёл.','Он сказа́л, что́бы брат пришёл.'],
  pa:['An active participle stands for который and a verb.','Челове́к, кото́рый чита́ет газе́ту, — мой брат.','Челове́к, чита́ющий газе́ту, — мой брат.'],
  pp:['A short passive participle is the predicate. A long one describes a noun and agrees with it.','Догово́р подпи́сан.','Догово́р, подпи́санный вчера́, уже́ де́йствует.'],
  ger:['An imperfective gerund: while doing. A perfective gerund: having done, before the main action.','Чита́я газе́ту, он пил ко́фе.','Прочита́в газе́ту, он пошёл на рабо́ту.']
};
const TAGS = {};
const put = (pair, keys) => keys.split(' ').forEach(k => TAGS[k] = pair);
put('place','prep prep6 prep14 prep.mil prep.food kuda.gde gde kuda gde.kuda kuda3 vna adj.prep place13 rooms put.acc storony otpusk gosti');
put('net','net netpron netpast upron u.est est8');
put('amount','skolko amount gp.ov gp.ej gp.zero gp.adj gp37 gp.mil gp101 gp102 gp103 gp104 gp105 gp106 gp107 gp108 gp109 coll.gen');
put('num',Object.keys(countNouns).join(' '));
put('half','poltora.n'); put('locative','loc.u'); put('move','24:kuda.gde');
put('part','part'); put('of','gen.of');
put('genprep','gen.do gen.posle gen.iz gen.prep iz s ot u u.okolo bez.dlya vmesto near vokrug');      // u: у + genitive, who has it
put('asp','asp.past asp16 asp.dur asp.za asp.once asp21 asp22 asp23 asp26 asp27 asp29 asp30 asp32 asp33 asp34 asp35 asp37 asp38 asp101 asp102 asp103 asp104 asp105 asp106 asp107 asp108 asp109 when.asp came.asp bring.asp pref.asp');
put('fut','budu fut.pf'); put('inf','inf.proc inf.once'); put('imp','imp.do imp.dont');
put('dat','dat.m dat.f dat.pron dat.pl dat.pl.adj'); put('who','nrav.who nado nuzhen.dat udalos prishlos age.who'); put('agree','nrav nrav.verb'); put('k','k');
put('tool','tool'); put('with','s.ins my.s ins.pron'); put('pred','inst.pred'); put('under','place.ins');
put('acc','acc acc.adj acc9 acc13 acc.obj acc.food acc.pl acc.pron'); put('time','acc.time ves kazhd');
put('conj','conj conj1 conj2 conj8 conj9 conj11 conj12 conj13 conj16 conj21 conj23 conj24 conj26 conj27 conj29 conj30 conj32 conj33 conj34 conj35 conj37 conj38 conj101 conj102 conj103 conj104 conj105 conj106 conj107 conj108 conj109 conj.impf conj.pf pres14 zhit rabotat idti give moch.conj budu.conj pos.conj came.conj bring.conj carry.conj refl.conj motion.pres pref.pres pref.fut');
put('past','past byl past.pf refl.past poiti.past carry.past past104 rod');
put('gender','gender on on3'); put('dates','dates'); put('about','o.prep');
put('home','doma zdes tam3 zdes3'); put('motion','hodit ezdit letat plavat begat nosit vodit'); put('refl','refl.choice recip'); put('learn','uchit'); put('can','moch.umet');
put('pos','pos.sg pos.pl'); put('genadj','gen.adj gen.adj.m gen.adj.f'); put('kot','kot.nom kot.case kot101'); put('cmp','cmp.gen comp.gen');
put('zhen','zhen.case zhen'); put('izza','izza izza.case'); put('svoj','svoj svoj.ego svoj102'); put('tonib','to.nibud'); put('chtoby','chtoby.past chto.chtoby');
put('pa','pa.pres pa.past'); put('pp','pp.pres pp.past short short.long part101 part103 part104 part105 part106 part107 part108 part109'); put('ger','va.impf va.pf va.pair');
TAGS['9:skolko'] = '';      // lesson 9 drills много and мало as adverbs, with no noun after them
TAGS['24:put'] = 'putv'; TAGS['35:put'] = '';      // the same key: положить / поставить in lesson 24, the noun путь in lesson 35
TAGS['22:zhen'] = '';      // lesson 22's zhen is женат / замужем, the short forms, not the verbs
TAGS['30:ot'] = '';      // lesson 30's ot mixes лекарство от (genitive), болеть чем (instrumental) and жаловаться на (accusative): no one pair fits
export const examplePair = (tag, n) => EX[(n != null && (n + ':' + tag) in TAGS) ? TAGS[n + ':' + tag] : TAGS[tag]] || null;

// The exercise and translation views share this explanation, including the
// lesson-specific distinction between в/на (L9) and за/под (L24).
export function studyRule(tag,n,lessonRule) {
  if (Object.hasOwn(countNouns,tag)) {
    const examples=[21,22,25,112].map(i=>`{${i} ${form(i,...countNouns[tag])}}`);
    return countRule+' '+examples.join(', ')+'.'+(countNotes[tag]||'');
  }
  if (['gde.kuda','kuda.gde'].includes(tag)) {
    const [rule,a,b]=examplePair(tag,n);
    return `${rule} {${a}} {${b}}`;
  }
  return lessonRule;
}

const common = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i; };
function changes(a,b) {
  const source=plain(a), target=plain(b), i=common(source,target);
  const form=w=>esc(w.slice(0,i))+'<strong>'+esc(w.slice(i)||'∅')+'</strong>';
  return '<div class="form-change ru">'+form(source)+' → '+form(target)+'</div>';
}
// The change from the dictionary form to the answer. A pair hint is compared through the member the answer comes from;
// a meaning hint (English, a number, an arrow) and a different word altogether have nothing to show.
function formDiff(lemma, answer) {
  if (!lemma || !answer || answer===lemma || answer==='—' || hintKind(lemma)==='mean') return '';
  const lower = w => plain(w).toLowerCase(), b = answer.split(/\s+/);
  const from = lemma.split(/\s*\/\s*/).map(m => m.trim()).filter(Boolean).sort((x, y) => common(lower(y), lower(answer)) - common(lower(x), lower(answer)))[0], a = from.split(/\s+/);
  if (a.length===b.length) return a.every((w,i)=>common(lower(w),lower(b[i]))>=2) ? a.map((w,i)=>changes(w,b[i])).join('') : '';
  return common(lower(from),lower(answer))>=2 ? changes(from,answer) : '';
}
export function explain(lemma,answer,tag,n) {
  const diff = formDiff(lemma, answer), pair = examplePair(tag, n);
  if (!pair && !diff) return '';
  return `<details class="grammar-help"><summary>${diff?'See what changed':'Compare two sentences'}</summary>${diff}${pair?`<p>${esc(pair[0])}</p><div class="ru">${ruH(pair[1])}<br>${ruH(pair[2])}</div>`:''}</details>`;
}
