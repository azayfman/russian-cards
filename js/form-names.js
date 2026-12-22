// Says which form of a word was picked in a sentence drill, and which one the sentence needs. Pure functions over the course's
// own tables: a word the tables lack, or a reading that is not certain, gives null or a shorter answer, never a guess.
const CASES = ['nominative', 'genitive', 'dative', 'accusative', 'instrumental', 'prepositional'];
const PERSON = ['я', 'ты', 'он / она', 'мы', 'вы', 'они'], PAST = ['masculine', 'feminine', 'neuter', 'plural'], GENDER = { m: 'masculine', f: 'feminine', n: 'neuter' };
// Nouns whose place form after в and на ends in a stressed -у: в углу́, на мосту́. The tables hold it only as the dative.
const PLACE_U = new Set('аэропорт берег бой бок глаз год дон край крым лёд лес лоб мост нос плен пол полк порт пост рот ряд сад снег строй тыл угол шкаф'.split(' '));
const clean = w => String(w ?? '').normalize('NFC').toLowerCase().trim(), bare = w => clean(w).replace(/\u0301/g, '');
// The stress tells сестры́ from сёстры and руки́ from ру́ки; a word written without it matches either.
const same = (a, b) => { const x = clean(a), y = clean(b); return bare(x) === bare(y) && (x === y || !x.includes('\u0301') || !y.includes('\u0301')); };
const has = (cell, w) => String(cell || '').split(/\s*[\/,;]\s*/).some(f => f && same(f, w));
const or = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' or ' + xs[xs.length - 1];

export function readings(word, lemmas, dict, verbs) {
  const out = []; if (!bare(word) || /\s/.test(clean(word))) return out;
  const own = (o, k) => o && Object.hasOwn(o, k) ? o[k] : null;
  for (const lem of lemmas) {
    const n = own(dict?.n, lem), a = own(dict?.a, lem), v = own(verbs, lem);
    if (n && !a) [n[3], n[4]].forEach((row, i) => (row || []).forEach((f, c) => { if (has(f, word)) out.push({ k: 'n', num: i ? 'pl' : 'sg', c }); if (!i && c === 2 && PLACE_U.has(lem) && bare(f) === bare(word) && /([ую]\u0301|^[^\u0301]+)$/.test(clean(word))) out.push({ k: 'n', num: 'sg', c: 5, u: true }); }));
    if (a) {
      (a[2] || []).forEach((row, i) => (row || []).forEach((f, c) => { if (!has(f, word)) return; const g = 'mfnp'[i], num = g === 'p' ? 'pl' : 'sg'; out.push({ k: 'a', g, num, c }); if (c === 1 && (g === 'm' || g === 'p')) out.push({ k: 'a', g, num, c: 3, animate: true }); }));
      (a[1] || []).forEach((f, i) => { if (has(f, word)) out.push({ k: 's', p: i }); });
    }
    if (v) {
      const add = (t, p) => out.push({ k: 'v', asp: lem === 'быть' ? '' : v.a, t: t === 'np' ? (lem === 'быть' || v.a === 'pf' ? 'future' : v.a === 'both' ? 'present or future' : 'present') : t, p });
      if (has(v.i, word)) add('infinitive', 0);
      for (const [t, row] of [['np', v.np], ['past', v.pa], ['command', v.im]]) (row || []).forEach((f, i) => { if (has(f, word)) add(t, i); });
    }
  }
  const seen = new Set(); return out.filter(r => !seen.has(slot(r)) && seen.add(slot(r)));
}
const slot = r => [r.k, r.asp, r.t, r.g, r.num, r.c, r.u, r.p].join('|');

// «dative or prepositional singular», «genitive singular, masculine or neuter», «perfective future, the я form»
export function formName(rs) {
  const parts = [];
  for (const num of ['sg', 'pl']) {
    const word = num === 'sg' ? 'singular' : 'plural', cs = rs.filter(r => r.k === 'n' && r.num === num).map(r => r.u ? '' : CASES[r.c]).filter(Boolean);
    if (cs.length) parts.push(or(cs) + ' ' + word); if (num === 'sg' && rs.some(r => r.u)) parts.push('special place form in -у');
    const adj = rs.filter(r => r.k === 'a' && r.num === num), sets = new Map();
    for (const g of new Set(adj.map(r => r.g))) { const mine = adj.filter(r => r.g === g), key = or(mine.filter(r => !(r.animate && mine.some(x => x.c === 1))).map(r => CASES[r.c])); sets.set(key, [...(sets.get(key) || []), g]); }
    for (const [key, gs] of sets) parts.push(key + ' ' + word + (num === 'sg' ? ', ' + or(gs.map(g => GENDER[g])) : ''));
  }
  const short = rs.filter(r => r.k === 's'); if (short.length) parts.push(short[0].p === 2 ? 'adverb or short neuter form' : 'short form, ' + or(short.map(r => PAST[r.p])));
  for (const r of rs) if (r.k === 'v') {
    const asp = r.asp === 'pf' ? 'perfective ' : r.asp === 'impf' && r.t !== 'present' ? 'imperfective ' : '';
    parts.push(asp + r.t + (r.t === 'infinitive' ? '' : r.t === 'past' ? ', ' + PAST[r.p] : r.t === 'command' ? (r.p ? ' with -те' : ' to one friend') : ', the ' + PERSON[r.p] + ' form'));
  }
  return parts.join(', or ');
}

const words = s => new Set(s.split(' '));
const BEFORE = [
  [words('у до после из изо от ото без безо для около кроме вместо возле вокруг среди против нет много мало немного сколько несколько'), r => r.c === 1],
  [words('к ко'), r => r.c === 2], [words('про через сквозь'), r => r.c === 3], [words('над надо между'), r => r.c === 4], [words('о об обо при'), r => r.c === 5],
  [words('в во на'), r => r.c === 3 || r.c === 5], [words('за под подо'), r => r.c === 3 || r.c === 4], [words('с со'), r => r.c === 1 || r.c === 3 || r.c === 4],
  [words('два две три четыре полтора полторы'), r => r.k === 'n' && r.c === 1 && r.num === 'sg'],
  [words('пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать двадцать тридцать сорок пятьдесят шестьдесят семьдесят восемьдесят девяносто сто двести триста четыреста пятьсот шестьсот семьсот восемьсот девятьсот'), r => r.c === 1 && r.num === 'pl']
];
const TAG = [
  [/^(acc|za\.acc$|put\.acc$)/, r => r.c === 3], [/^((gen|gp)[.\d]|(net|netpron|netpast|part|skolko|amount)$)/, r => r.c === 1], [/^dat[.\d]/, r => r.c === 2],
  [/^(prep([.\d]|$)|o\.prep$|loc\.u$)/, r => r.c === 5], [/^(ins\.|inst[.\d]|s\.ins$|tool$|place\.ins$)/, r => r.c === 4], [/^pl(\.irr)?$/, r => r.num === 'pl'],
  [/^imp(\.|$)/, r => r.t === 'command'], [/^conj|\.conj$/, r => r.k === 'v' && r.t !== 'command' && r.t !== 'infinitive' && r.t !== 'past']
];
// What the answer's place in the sentence settles: the word right before the gap, then the grammar point. A clue that fits no
// reading of the answer is left out.
function needed(rs, before, tag) {
  const m = /([а-яё\u0301]+) +$/i.exec(before.normalize('NFC')); let after = '';
  const near = m && BEFORE.find(([set]) => set.has(bare(m[1]))), hit = near ? rs.filter(near[1]) : [];
  if (hit.length) { rs = hit; after = m[1]; }
  for (const [re, fits] of TAG) if (re.test(tag)) { const kept = rs.filter(fits); if (kept.length) rs = kept; }
  return { rs, after };
}
// The verbs of a hint, the partner of each, and what the hint itself says of a verb the table lacks. An aspect pair is written
// imperfective / perfective; a perfective that is its partner with a prefix (чита́ть / прочита́ть) has its partner's forms.
function verbRows(hint, lemmas, verbs) {
  const own = l => verbs && Object.hasOwn(verbs, l) ? verbs[l] : null, rows = {}; for (const l of lemmas) if (own(l)) rows[l] = own(l);
  const pair = hint.split(/\s*\/\s*/), [a, b] = pair.map(bare), A = own(a), B = own(b);
  if (pair.length !== 2 || ![a, b].every(l => /(ть|ти|чь)(ся|сь)?$/.test(l)) || A && A.a !== 'impf' || B && B.a !== 'pf') return rows;
  if (!A) rows[a] = { a: 'impf', i: pair[0] };
  if (!B) { const pre = b.endsWith(a) ? b.slice(0, -a.length) : '', add = r => (r || []).map(f => f && pre + f); rows[b] = pre && A ? { a: 'pf', i: pair[1], np: add(A.np), pa: add(A.pa), im: add(A.im) } : { a: 'pf', i: pair[1] }; }
  return rows;
}
// {picked, need, after, either}: the picked form by name; the needed one by name when only one reading is left, else what sets it apart,
// or ''; and the word before the gap that asks for it (either: it can take another case too). null when the picked word cannot be told from the answer this way.
export function explainChoice({ picked, answer, hint, sentence, tag }, dict, verbs) {
  if (!hint || /[A-Za-z0-9→≈]/.test(hint)) return null;
  const lemmas = new Set(hint.split(/\s*\/\s*/).map(bare).filter(Boolean)); for (const l of [...lemmas]) if (verbs && Object.hasOwn(verbs, l) && verbs[l].p) lemmas.add(verbs[l].p);
  const rows = verbRows(hint, lemmas, verbs), all = readings(answer, lemmas, dict, rows), mine = readings(picked, lemmas, dict, rows); if (!all.length || !mine.length) return null;
  const { rs, after } = needed(all, String(sentence).split('{}')[0], tag), want = new Set(rs.map(slot)); if (mine.some(r => want.has(slot(r)))) return null;
  let need = '';
  if (rs.length === 1) need = formName(rs);
  else {
    const one = k => { const v = new Set(rs.map(r => r[k])); return v.size === 1 ? [...v][0] : null; }, num = one('num'), g = one('g');
    if (g && g !== 'p' && !mine.some(r => r.g === g)) need = GENDER[g] + ' form'; else if (num && !mine.some(r => r.num === num)) need = (num === 'pl' ? 'plural' : 'singular') + ' form';
  }
  return { picked: formName(mine), need, after, either: /^(во?|на|за|подо?|со?)$/.test(bare(after)) };
}
