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
export function mergeStages(rows) {
  for (const [k,v] of Object.entries(rows||{})) {
    if (!/^\d+:[a-z0-9.]+$/i.test(k) || !Array.isArray(v) || v.length!==3 || !v.every(Number.isFinite) || !levels[v[0]]) continue;
    if (stage(k)[2]<v[2]) (META.stages??={})[k]=v;
  }
}
export const sentenceKey = t => plain(t).toLowerCase().replace(/[^а-яёa-z0-9]+/gi,' ').trim();
const examples = [
  [/^(prep|kuda|gde|vna|adj\.prep|o\.prep)/,'Где? Place takes the prepositional here. Куда? A destination takes the accusative.','Мы живём в большо́м го́роде.','Мы е́дем в большо́й го́род.'],
  [/^(gen|net|gp|skolko|num|part|u$)/,'Есть introduces what is present. Нет requires the genitive of what is absent.','У меня́ есть су́мка.','У меня́ нет су́мки.'],
  [/^(asp|budu|fut)/,'The first describes the activity. The second emphasizes finishing the book.','Я чита́л кни́гу два часа́.','Я прочита́л кни́гу за два часа́.'],
  [/^(dat|nrav|give)/,'Who receives the object? The recipient takes the dative.','Э́то моя́ сестра́.','Я дал кни́гу сестре́.'],
  [/^(ins|tool)/,'Чем? The tool takes the instrumental.','Э́то ру́чка.','Я пишу́ ру́чкой.'],
  [/^(acc|obj)/,'The direct object here takes the accusative.','Э́то ку́ртка.','Я покупа́ю ку́ртку.'],
  [/^(conj|pres)/,'The ending agrees with the subject. Compare singular and plural.','Я говорю́.','Мы говори́м.'],
  [/^(past|byl)/,'In the singular, past tense agrees with gender.','Он чита́л.','Она́ чита́ла.']
];
function changes(a,b) {
  const source=plain(a), target=plain(b);
  let i=0;
  while(i<source.length && source[i]===target[i]) i++;
  const form=w=>esc(w.slice(0,i))+'<strong>'+esc(w.slice(i)||'∅')+'</strong>';
  return '<div class="form-change ru">'+form(source)+' → '+form(target)+'</div>';
}
export function explain(lemma,answer,tag) {
  const a=lemma.split(/\s+/),b=answer.split(/\s+/);
  const diff = lemma && answer!==lemma && answer!=='—' ? (a.length===b.length?a.map((word,i)=>changes(word,b[i])).join(''):changes(lemma,answer)):'';
  const pair=examples.find(t=>t[0].test(tag));
  if (!pair && !diff) return '';
  return `<details class="grammar-help"><summary>${diff?'See what changed':'Compare two sentences'}</summary>${diff}${pair?`<p>${esc(pair[1])}</p><div class="ru">${ruH(pair[2])}<br>${ruH(pair[3])}</div>`:''}</details>`;
}
