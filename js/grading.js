// Decisions shared by the adaptive trainer, dictation and translation checks.
// A grammar span is useful feedback. Only a verified sentence earns a hit.
import { plain } from './util.js';

export const tokens = value => plain(value).normalize('NFC').toLowerCase().match(/[а-яёa-z0-9]+/g) || [];
export const equivalent = (word, expected, yo) => word === expected ||
  !!(yo && word && expected && word.length === expected.length &&
     [...word].every((ch, i) => ch === expected[i] || ch === 'е' && expected[i] === 'ё'));

const equal = (a,b,yo) => a.length === b.length && a.every((w,i) => equivalent(w,b[i],yo));
const sequence = (a,b,yo) => b.length > 0 && a.some((_,i) => b.every((w,j) => equivalent(a[i+j],w,yo)));
const number = /^(?:[0-9]+|один|одна|одно|одни|одн[оауеы].+|дв[ае]|дву.+|три|тр[её]х|тр[её]м|тремя|четыр.+|пят.+|шест.+|семь.*|восем.+|девят.+|десят.+|[а-яё]+(?:надцать|дцать|десят|сот)|сто|тысяч.+|миллион.*)$/;
const negative = /^(?:не|нет|ни|без|никто|никого|ничего|никогда|нельзя|нигде|никому|ничто|некому|никак)$/;
const time = /^(?:сегодня|вчера|завтра|послезавтра|позавчера|утром|вечером|ночью|днём|днем)$/;

// Allow a time adverb at either edge and fronting a complete possession
// complement. A freely shuffled bag can reverse the actor or move a negation.
function otherOrder(v,e,yo) {
  if (v.length !== e.length || e.length < 2) return false;
  if (time.test(e[0]) && equal(v,e.slice(1).concat(e[0]),yo)) return true;
  if (time.test(e.at(-1)) && equal(v,[e.at(-1),...e.slice(0,-1)],yo)) return true;
  if (e[0] === 'у' && e.length >= 3) {
    const pos = ['нет','есть','был','была','были','было','будет','будут'].includes(e[2]) ? 3 : 2;
    if (pos < e.length && !e.slice(pos).some(w => negative.test(w) || w === 'у') &&
        equal(v,e.slice(pos).concat(e.slice(0,pos)),yo)) return true;
  }
  return false;
}

export function gradeSentence(value, choices, { yo = true, dictation = false } = {}) {
  const v = tokens(value);
  let best, rank = -1;
  for (const [model,gap] of choices) {
    const e = tokens(model), g = tokens(gap);
    const exact = v.length > 0 && equal(v,e,yo);
    const reordered = otherOrder(v,e,yo);
    const form = exact || reordered || sequence(v,g,yo);
    const meaning = exact || reordered;
    const ok = dictation ? exact : meaning;
    const score = exact ? 4 : reordered ? 3 : form ? 2 : 1;
    if (score <= rank) continue;
    const changed = re => !equal(v.filter(w=>re.test(w)),e.filter(w=>re.test(w)),yo);
    const hint = ok ? '' : reordered ? 'For dictation, keep the order you heard.'
      : changed(negative) ? 'Check whether the action is affirmed or denied.'
      : changed(number) ? 'Check the number and the ending of the word it counts.'
      : form ? 'Check who did what, the details and the word order.' : 'Check the target form in the whole sentence.';
    best = { ok, form, meaning, dictation:exact, how:exact?'same':reordered?'order':form?'form':'', model, hint };
    rank = score;
    if (exact) break;
  }
  return best;
}
