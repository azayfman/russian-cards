import { META, save } from './store.js';
import { esc, plain, ruH } from './util.js';

export const levels = ['', 'Choose with English', 'Choose in Russian', 'Type the form', 'Fill the gap', 'Dictation', 'Translate into Russian'];
export const stage = key => META.stages?.[key] || [1,0,0];
export function moveStage(key, prior, ok) {
  const [level,run] = prior, advance = ok && run>=1;
  const next = Math.max(1, Math.min(6, level + (advance?1:ok?0:-1)));
  (META.stages ??= {})[key]=[next,advance||!ok?0:run+1,Date.now()];
  save();
  return next;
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
const EX = {
  place:['Где? Place takes the prepositional here. Куда? A destination takes the accusative.','Мы живём в большо́м го́роде.','Мы е́дем в большо́й го́род.'],
  net:['Есть introduces what is present. Нет requires the genitive of what is absent.','У меня́ есть су́мка.','У меня́ нет су́мки.'],
  amount:['After много, мало, несколько and сколько a noun takes the genitive: plural if you can count it, singular if you cannot.','У нас мно́го книг.','У нас ма́ло вре́мени.'],
  num:['After два, три and четыре the noun takes the genitive singular. From пять on it takes the genitive plural.','Сейча́с два часа́.','Сейча́с пять часо́в.'],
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
  under:['Над, под, перед, за, между and рядом с take the instrumental.','Э́то стол.','Ла́мпа виси́т над столо́м.'],
  acc:['The direct object here takes the accusative.','Э́то ку́ртка.','Я покупа́ю ку́ртку.'],
  time:['How long, or how often: the accusative, with no preposition.','Э́то была́ хоро́шая неде́ля.','Я был там одну́ неде́лю.'],
  conj:['The ending agrees with the subject. Compare singular and plural.','Я говорю́.','Мы говори́м.'],
  past:['In the singular, past tense agrees with gender.','Он чита́л.','Она́ чита́ла.'],
  gender:['Он stands for a masculine noun, она for a feminine one, оно for a neuter one.','Где стол? — Он здесь.','Где кни́га? — Она́ здесь.'],
  dates:['Which date it is: the nominative. On a date: the genitive.','Сего́дня пя́тое ма́я.','Мы прие́хали пя́того ма́я.'],
  about:['О and the prepositional: what you talk or think about.','Э́то моя́ семья́.','Я ду́маю о семье́.']
};
const TAGS = {};
const put = (pair, keys) => keys.split(' ').forEach(k => TAGS[k] = pair);
put('place','prep prep6 prep14 prep.mil prep.food kuda.gde gde kuda gde.kuda kuda3 vna adj.prep place13 loc.u rooms put.acc storony otpusk gosti');
put('net','net netpron netpast u upron u.est est8');
put('amount','skolko amount gp.ov gp.ej gp.zero gp.adj gp37 gp.mil gp101 gp102 gp103 gp104 gp105 gp106 gp107 gp108 gp109 coll.gen');
put('num','num24 num5 chas age.let raz money poltora.n num109');
put('part','part'); put('of','gen.of');
put('genprep','gen.do gen.posle gen.iz gen.prep iz s ot u.okolo bez.dlya vmesto near vokrug');
put('asp','asp.past asp16 asp.dur asp.za asp.once asp21 asp22 asp23 asp26 asp27 asp29 asp30 asp32 asp33 asp34 asp35 asp37 asp38 asp101 asp102 asp103 asp104 asp105 asp106 asp107 asp108 asp109 when.asp came.asp bring.asp pref.asp');
put('fut','budu fut.pf'); put('inf','inf.proc inf.once'); put('imp','imp.do imp.dont');
put('dat','dat.m dat.f dat.pron dat.pl dat.pl.adj'); put('who','nrav.who nado nuzhen.dat udalos prishlos age.who'); put('agree','nrav nrav.verb'); put('k','k');
put('tool','tool'); put('with','s.ins my.s ins.pron'); put('pred','inst.pred'); put('under','place.ins');
put('acc','acc acc.adj acc9 acc13 acc.obj acc.food acc.pl acc.pron'); put('time','acc.time ves kazhd');
put('conj','conj conj1 conj2 conj8 conj9 conj11 conj12 conj13 conj16 conj21 conj23 conj24 conj26 conj27 conj29 conj30 conj32 conj33 conj34 conj35 conj37 conj38 conj101 conj102 conj103 conj104 conj105 conj106 conj107 conj108 conj109 conj.impf conj.pf pres14 zhit rabotat idti give moch.conj budu.conj pos.conj came.conj bring.conj carry.conj refl.conj motion.pres pref.pres pref.fut');
put('past','past byl past.pf refl.past poiti.past carry.past past104 rod');
put('gender','gender on on3'); put('dates','dates'); put('about','o.prep');
TAGS['9:skolko'] = '';      // lesson 9 drills много and мало as adverbs, with no noun after them
export const examplePair = (tag, n) => EX[(n != null && (n + ':' + tag) in TAGS) ? TAGS[n + ':' + tag] : TAGS[tag]] || null;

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
