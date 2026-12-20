// Shared by the trainers and the offline speech builder.
import { plain, norm, ACU, vowelCount } from './util.js';
import { D, DICT, PSAY } from './data.js';

// The one word a spelling, stress or gender question asks: a one-word card or the first verb of an aspect pair, with a bracketed -ся kept
// («устра́ивать(ся)» -> «устра́иваться»); '' for a phrase or a list, whose English means more than its first word («Спаси́бо, непло́хо», «ходи́ть – идти́ на рыба́лку»).
export function soloWord(ru) {
  const s = ru.replace(/([а-яё́])\((с[яь])\)/gi, '$1$2').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\+\s*[A-Za-z.]+/g, ' ').replace(/[A-Za-z.!?…:«»"]+/g, ' ');
  const parts = s.split(/\s*(?:\/|,|;|–| - )\s*/).map(p => p.trim()).filter(p => /[а-яё]/i.test(p) && !p.startsWith('-')), w = parts[0] || '';      // «-ая, -ое» are endings, not words
  if (!/^[а-яёА-ЯЁ́-]+$/.test(w) || parts.some(p => /\s/.test(p))) return '';
  if (parts.length > 1 && !s.includes('/') && parts.some(p => norm(p).slice(0, 2) !== norm(w).slice(0, 2))) return '';      // «мой, моя́, моё» are one word; «тут, там» are two
  return w;
}

export const CASES = [['Nominative', 'кто? что?'], ['Genitive', 'кого́? чего́?'], ['Dative', 'кому́? чему́?'], ['Accusative', 'кого́? что?'], ['Instrumental', 'кем? чем?'], ['Prepositional', 'о ком? о чём?']];

const sylOf = w => { const i = w.indexOf(ACU); return i < 0 ? -1 : vowelCount(w.slice(0, i)); };
// Stress that moves: forms whose stress falls on another syllable than the headword's (го́род -> города́, рука́ -> ру́ку, писа́ть -> пи́шет, поня́ть -> по́нял).
export function movedForms(c, w) {
  const out = [], base = sylOf(w), add = (f, tag) => { f = String(f || '').split('//')[0].trim(); if (/^[а-яё́]+$/i.test(f) && f.split(ACU).length === 2 && vowelCount(f) >= 2 && sylOf(f) !== base && !out.some(x => x[0] === f)) out.push([f, tag]); };
  const d = DICT && c.lem && DICT.n[c.lem];
  if (d && c.pos === 'n') { d[3].forEach((f, i) => add(f, CASES[i][0].toLowerCase() + ' singular')); d[4].forEach((f, i) => add(f, CASES[i][0].toLowerCase() + ' plural')); }
  const vb = c.pos === 'v' && (D.verbs[plain(w)] || D.verbs[norm(w)]);
  if (vb) { vb.np.forEach((f, i) => add(f, PSAY[i] + ' · ' + (vb.a === 'pf' ? 'future' : vb.a === 'both' ? 'present or future' : 'present'))); vb.pa.forEach((f, i) => add(f, ['он', 'она́', 'оно́', 'они́'][i] + ' · past')); }
  return out;
}

export const ABC = [['А', 'а', 'a', 'a in father'], ['Б', 'бэ', 'b', 'b in bed'], ['В', 'вэ', 'v', 'v in van'], ['Г', 'гэ', 'g', 'g in go'], ['Д', 'дэ', 'd', 'd in dog'], ['Е', 'е', 'ye', 'ye in yes; after a consonant it softens it (нет); unstressed, close to и'], ['Ё', 'ё', 'yo', 'yo in yonder; always stressed'], ['Ж', 'жэ', 'zh', 's in measure'], ['З', 'зэ', 'z', 'z in zoo'], ['И', 'и', 'ee', 'ee in meet'], ['Й', 'и кра́ткое', 'y', 'y in boy'],
['К', 'ка', 'k', 'k in kit'], ['Л', 'эль', 'l', 'hard л like the l in full (tongue back); soft ль like the l in million'], ['М', 'эм', 'm', 'm in map'], ['Н', 'эн', 'n', 'n in no'], ['О', 'о', 'o', 'o in more; “a” when unstressed'], ['П', 'пэ', 'p', 'p in pot'], ['Р', 'эр', 'r', 'rolled r'], ['С', 'эс', 's', 's in sun'], ['Т', 'тэ', 't', 't in top'], ['У', 'у', 'oo', 'oo in boot'], ['Ф', 'эф', 'f', 'f in fun'],
['Х', 'ха', 'kh', 'ch in Scottish loch'], ['Ц', 'цэ', 'ts', 'ts in cats'], ['Ч', 'че', 'ch', 'ch in chair'], ['Ш', 'ша', 'sh', 'sh in shut, tongue back'], ['Щ', 'ща', 'shch', 'long soft sh'], ['Ъ', 'твёрдый знак', '—', 'hard sign: no sound of its own; keeps the y-sound of е, ё, ю, я after it (съесть)'], ['Ы', 'ы', 'y', 'like i in bit, tongue pulled back'], ['Ь', 'мя́гкий знак', '—', 'soft sign: softens the consonant before it; before a vowel it adds a y-sound (семья́)'], ['Э', 'э', 'e', 'e in bet'], ['Ю', 'ю', 'yu', 'you; after a consonant it softens it (люблю́)'], ['Я', 'я', 'ya', 'ya in yard; after a consonant it softens it (мя́со); unstressed, close to и']];
