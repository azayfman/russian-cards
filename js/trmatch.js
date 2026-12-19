// Checking a typed translation against every accepted wording.
// Pure functions, no DOM: the app (js/translate.js), the builder and the content checker (tools/tr_check.mjs) share this file.
//
// A pattern is ordinary text plus three kinds of group, each set off from the words around it by spaces:
//   [a|b|c]       exactly one of the alternatives; an empty alternative makes the group optional: [very|]
//   (a)  (a|b)   optional: one of them or nothing, the same as [a|] and [a|b|]
//   {a ; b ; c}   the parts in any order (five parts at most)
// Groups nest. Capitals, punctuation, stress marks and ё/е never matter, and a hyphen counts as a space.
// English also treats as equal: contractions and their full forms (I'm = I am, don't = do not, can't = cannot),
// number words and digits (twenty-five = 25), and British and American spellings of common words.

import { knownEnglish } from './lexicon.js';

// ---------------------------------------------------------------- normalising
const EN_FIX = { "can't": 'can not', "won't": 'will not', "shan't": 'shall not', "o'clock": 'oclock', "ma'am": 'madam', "y'all": 'you all' };
const EN_IS = new Set(['it', 'he', 'she', 'that', 'what', 'who', 'where', 'there', 'here', 'how', 'when', 'why', 'this', 'everything', 'nothing', 'something', 'everyone', 'everybody', 'someone', 'somebody', 'nobody', 'one']);
const EN_SPELL = {
  cannot: 'can not', alright: 'all right', okay: 'ok', television: 'tv', mum: 'mom', mummy: 'mommy', mommy: 'mommy', maths: 'math', grey: 'gray',
  colour: 'color', colours: 'colors', coloured: 'colored', favourite: 'favorite', favourites: 'favorites', neighbour: 'neighbor', neighbours: 'neighbors', neighbouring: 'neighboring',
  honour: 'honor', labour: 'labor', behaviour: 'behavior', humour: 'humor', flavour: 'flavor', harbour: 'harbor', rumour: 'rumor', rumours: 'rumors', armour: 'armor', armoured: 'armored',
  theatre: 'theater', theatres: 'theaters', centre: 'center', centres: 'centers', metre: 'meter', metres: 'meters', litre: 'liter', litres: 'liters', kilometre: 'kilometer', kilometres: 'kilometers',
  centimetre: 'centimeter', centimetres: 'centimeters', programme: 'program', programmes: 'programs', catalogue: 'catalog', dialogue: 'dialog', dialogues: 'dialogs',
  travelling: 'traveling', travelled: 'traveled', traveller: 'traveler', travellers: 'travelers', cancelled: 'canceled', cancelling: 'canceling', jewellery: 'jewelry',
  organise: 'organize', organised: 'organized', organises: 'organizes', organising: 'organizing', organisation: 'organization', organisations: 'organizations',
  realise: 'realize', realised: 'realized', realises: 'realizes', recognise: 'recognize', recognised: 'recognized', recognises: 'recognizes', apologise: 'apologize', apologised: 'apologized',
  analyse: 'analyze', analysed: 'analyzed', practise: 'practice', practised: 'practiced', practising: 'practicing', licence: 'license', defence: 'defense', offence: 'offense',
  tyre: 'tire', tyres: 'tires', pyjamas: 'pajamas', aeroplane: 'airplane', aeroplanes: 'airplanes', moustache: 'mustache', storey: 'story', ageing: 'aging', cheque: 'check', cheques: 'checks',
  rouble: 'ruble', roubles: 'rubles', kopek: 'kopeck', kopeks: 'kopecks', copeck: 'kopeck', copecks: 'kopecks', tsar: 'czar', tsars: 'czars',
  learnt: 'learned', dreamt: 'dreamed', spelt: 'spelled', burnt: 'burned', towards: 'toward', afterwards: 'afterward', whilst: 'while', amongst: 'among',
};
const N1 = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const N10 = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const NTY = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const NBIG = { thousand: 1e3, million: 1e6, billion: 1e9 };
const isNumWord = w => w in N1 || w in N10 || w in NTY;

function enWords(tokens) {
  const out = [];
  for (let t of tokens) {
    t = t.replace(/^'+|'+$/g, '');                                   // quotation marks, and the apostrophe of students'
    if (!t) continue;
    if (t.includes("'")) {
      let m;
      if (EN_FIX[t]) { out.push(...EN_FIX[t].split(' ')); continue; }
      if ((m = /^(.+)n't$/.exec(t))) { out.push(m[1], 'not'); continue; }
      if ((m = /^(.+)'(re|ve|ll|d|m|s)$/.exec(t))) {
        const b = m[1].replace(/'/g, ''), e = m[2];
        if (e === 're') { out.push(b, 'are'); continue; }
        if (e === 've') { out.push(b, 'have'); continue; }
        if (e === 'll') { out.push(b, 'will'); continue; }
        if (e === 'd') { out.push(b, 'would'); continue; }
        if (e === 'm') { out.push(b, 'am'); continue; }
        if (b === 'let') { out.push('let', 'us'); continue; }
        if (EN_IS.has(b)) { out.push(b, 'is'); continue; }
        out.push(b + 's'); continue;                                 // a possessive: John's = Johns
      }
      t = t.replace(/'/g, '');
    }
    const s = EN_SPELL[t];
    if (s) out.push(...s.split(' ')); else out.push(t);
  }
  return out;
}
// "twenty five" -> "25", "a hundred and two" -> "102". A run stops where English would start a new number.
function readNum(t, i) {
  let j = i, total = 0, cur = 0, last = '', seen = false;
  if ((t[j] === 'a' || t[j] === 'an') && (t[j + 1] === 'hundred' || t[j + 1] in NBIG)) { cur = 1; last = 'u'; j++; }
  for (; j < t.length; j++) {
    const w = t[j];
    if (w in N1) { if (last === 'u' || last === 'teen') break; cur += N1[w]; last = 'u'; seen = true; }
    else if (w in N10) { if (last === 'u' || last === 'teen' || last === 'ty') break; cur += N10[w]; last = 'teen'; seen = true; }
    else if (w in NTY) { if (last === 'u' || last === 'teen' || last === 'ty') break; cur += NTY[w]; last = 'ty'; seen = true; }
    else if (w === 'hundred') { if (last !== 'u' || cur < 1 || cur > 9) break; cur *= 100; last = 'h'; seen = true; }
    else if (w in NBIG) { if (!cur || last === 'big') break; total += cur * NBIG[w]; cur = 0; last = 'big'; seen = true; }
    else if (w === 'and') { if ((last !== 'h' && last !== 'big') || !isNumWord(t[j + 1])) break; }
    else break;
  }
  if (!seen) return null;
  while (j > i && t[j - 1] === 'and') j--;
  return { v: total + cur, next: j };
}
function enNumbers(t) {
  const out = [];
  for (let i = 0; i < t.length;) { const r = readNum(t, i); if (r && r.next > i) { out.push(String(r.v)); i = r.next; } else out.push(t[i++]); }
  return out;
}
const LAT = { a: 'а', e: 'е', o: 'о', p: 'р', c: 'с', x: 'х', y: 'у' };        // a Latin letter typed inside a Russian word
const ruWord = t => /[а-я]/.test(t) && /[aeopcxy]/.test(t) ? t.replace(/[aeopcxy]/g, ch => LAT[ch]) : t;

// The words of a sentence as the checker compares them. lang is 'en' or 'ru'.
export function norm(lang, s) {
  s = String(s ?? '').replace(/[\u0300\u0301]/g, '').normalize('NFC').toLowerCase().replace(/ё/g, 'е')
    .replace(/[’‘ʼ`´]/g, "'").replace(/(\d),(?=\d{3}(?!\d))/g, '$1').replace(/(\d)[.:](?=\d)/g, '$1 ');
  if (lang === 'en') s = s.replace(/\./g, '');                        // a.m. = am, U.S. = US, Mr. = Mr
  const t = s.replace(lang === 'en' ? /[^a-z0-9'\u00e0-\u024f\u0430-\u044f]+/g : /[^a-z0-9\u0430-\u044f]+/g, ' ').trim().split(' ').filter(Boolean);
  return lang === 'en' ? enNumbers(enWords(t)) : t.map(ruWord);
}

// ---------------------------------------------------------------- patterns
let NID = 0;
const node = (t, c) => ({ t, c, id: ++NID });
// One word of a pattern: k is what is compared, raw is what is shown (empty for the second half of "don't" = do + not).
function litNodes(lang, raw) {
  const words = raw.trim().split(/\s+/).filter(Boolean), whole = norm(lang, raw), out = [];
  let per = [];
  for (const w of words) { const n = norm(lang, w); n.forEach((k, i) => per.push({ k, raw: i ? '' : w })); if (!n.length && per.length) per[per.length - 1].raw += ' ' + w; }
  if (per.map(x => x.k).join(' ') !== whole.join(' ')) per = whole.map((k, i) => ({ k, raw: i ? '' : raw.trim() }));      // a number that spans words
  for (const p of per) out.push({ t: 'tok', k: p.k, raw: p.raw, id: ++NID });
  return out;
}
// Parse one pattern. Throws an Error with a plain message when the pattern is malformed.
export function parse(lang, src) {
  const s = String(src); let i = 0;
  const CLOSE = { '[': ']', '(': ')', '{': '}' };
  function seq(stop) {                                             // reads until one of the characters in stop (not consumed)
    const c = []; let buf = '';
    const flush = () => { if (buf.trim()) c.push(...litNodes(lang, buf)); buf = ''; };
    while (i < s.length) {
      const ch = s[i];
      if (stop.includes(ch)) break;
      if (ch === '[' || ch === '(' || ch === '{') {
        if (buf && !/\s$/.test(buf)) throw new Error(`put a space before "${ch}" (near "${s.slice(Math.max(0, i - 12), i + 6)}")`);
        flush(); i++;
        const stops = ch === '[' ? '|]' : ch === '(' ? '|)' : ';}', parts = [seq(stops)];
        while (i < s.length && s[i] !== CLOSE[ch]) { i++; parts.push(seq(stops)); }
        if (s[i] !== CLOSE[ch]) throw new Error(`"${ch}" is never closed`);
        i++;
        if (i < s.length && !/[\s\]\)\}\|;.,!?:…"»]/.test(s[i])) throw new Error(`put a space after "${CLOSE[ch]}" (near "${s.slice(Math.max(0, i - 12), i + 6)}")`);
        if (ch === '(') c.push(node('alt', [...parts, node('seq', [])]));              // (a) and (a|b): one of them, or nothing
        else if (ch === '[') { if (parts.length < 2) throw new Error('[ ] needs at least two alternatives separated by |; use ( ) for an optional part'); c.push(node('alt', parts)); }
        else { if (parts.length < 2) throw new Error('{ } needs at least two parts separated by ;'); if (parts.length > 5) throw new Error('{ } takes five parts at most'); if (parts.some(p => !p.c.length)) throw new Error('{ } has an empty part'); c.push(node('perm', parts)); }
        continue;
      }
      if (ch === ']' || ch === ')' || ch === '}') throw new Error(`"${ch}" without an opening bracket`);
      if (ch === '|') throw new Error('"|" outside [ ]');
      buf += ch; i++;
    }
    flush();
    return node('seq', c);
  }
  const ast = seq('');
  if (i < s.length) throw new Error(`unexpected "${s[i]}"`);
  return ast;
}
const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function perms(a) { if (a.length <= 1) return [a]; const out = []; a.forEach((x, i) => { for (const p of perms(a.filter((_, j) => j !== i))) out.push([x, ...p]); }); return out; }
function rx(n) {
  if (n.t === 'tok') return ' ' + esc(n.k);
  if (n.t === 'seq') return n.c.map(rx).join('');
  if (n.t === 'alt') return '(?:' + n.c.map(rx).join('|') + ')';
  const parts = n.c.map(rx); return '(?:' + perms(parts).map(p => p.join('')).join('|') + ')';
}
// How many different wordings a pattern accepts (an upper bound: two paths may spell the same sentence).
export function count(n) {
  if (n.t === 'tok') return 1;
  if (n.t === 'seq') return n.c.reduce((a, c) => a * count(c), 1);
  if (n.t === 'alt') return n.c.reduce((a, c) => a + count(c), 0);
  let f = 1; for (let i = 2; i <= n.c.length; i++) f *= i; return n.c.reduce((a, c) => a * count(c), f);
}
// One wording, chosen by pick(n) -> index below n. Returns the raw words.
function one(n, pick, out) {
  if (n.t === 'tok') { if (n.raw) out.push(n.raw); }
  else if (n.t === 'seq') n.c.forEach(c => one(c, pick, out));
  else if (n.t === 'alt') one(n.c[pick(n.c.length)], pick, out);
  else { const order = n.c.map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = pick(i + 1);[order[i], order[j]] = [order[j], order[i]]; } order.forEach(i => one(n.c[i], pick, out)); }
  return out;
}

// Compile the accepted wordings of one side of an item: the sentence itself and its patterns.
// Returns { lang, asts, re, n } or throws the first pattern error.
export function compile(lang, canonical, patterns) {
  const asts = [];
  if (canonical != null && String(canonical).trim()) asts.push(node('seq', litNodes(lang, String(canonical))));
  for (const p of patterns || []) if (String(p).trim()) asts.push(parse(lang, p));
  return { lang, asts, re: new RegExp('^(?:' + asts.map(rx).join('|') + ')$'), n: asts.reduce((a, x) => a + count(x), 0) };
}
export const accepts = (cp, answer) => cp.re.test(norm(cp.lang, answer).map(t => ' ' + t).join(''));
// k wordings picked at random (rnd() in [0,1)), as readable text; duplicates removed.
export function samples(cp, k, rnd = Math.random) {
  const seen = new Set(), out = [];
  for (let i = 0; i < k * 6 && out.length < k; i++) { const a = cp.asts[Math.floor(rnd() * cp.asts.length)], s = one(a, n => Math.floor(rnd() * n), []).join(' '); const key = norm(cp.lang, s).join(' '); if (!seen.has(key)) { seen.add(key); out.push(s); } }
  return out;
}

// ---------------------------------------------------------------- the nearest accepted wording
function lev(a, b) {
  if (a === b) return 0; if (Math.abs(a.length - b.length) > 2) return 9;
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? p[j - 1] : 9); p = c; }
  return p[b.length];
}
const TYPO = 1 / 64;                                               // a slip costs almost nothing, so the count of real mistakes stays a whole number
function slip(x, y) { if (knownEnglish(x) || x === y+'s' || y === x+'s' || /\d/.test(y) || /\d/.test(x)) return false; const lim = y.length >= 9 ? 2 : y.length >= 5 ? 1 : 0; return lim > 0 && lev(x, y) <= lim; }
// The accepted wording closest to the answer. Returns { errs, typos, best } where errs counts whole words wrong, missing or
// extra, typos counts words with a slip of a letter (only looked for when opts.typo), and best is that wording as text.
export function nearest(cp, answer, opts = {}) {
  const a = norm(cp.lang, answer), L = a.length, memo = new Map();
  const sub = (x, y) => x === y ? 0 : opts.typo && slip(x, y) ? TYPO : 1;
  const expand = n => n.x || (n.x = node('alt', perms(n.c).map(p => node('seq', p))));
  function best(n, i, j) {
    let m = memo.get(n.id); if (!m) memo.set(n.id, m = new Map());
    const key = i * (L + 1) + j; let r = m.get(key); if (r) return r;
    if (n.t === 'tok') {
      if (j === i) r = { c: 1, o: n.raw ? [n.raw] : [] };
      else { let b = 9; for (let k = i; k < j; k++) b = Math.min(b, sub(a[k], n.k)); r = { c: b + (j - i - 1), o: n.raw ? [n.raw] : [] }; }
    } else if (n.t === 'alt' || n.t === 'perm') {
      const kids = n.t === 'perm' ? expand(n).c : n.c; r = null;
      for (const c of kids) { const x = best(c, i, j); if (!r || x.c < r.c) r = x; }
    } else {
      if (!n.c.length) r = { c: j - i, o: [] };
      else {
        let row = new Map([[i, { c: 0, o: [] }]]);                 // position reached -> cheapest way to get there
        n.c.forEach((c, ci) => {
          const next = new Map(), lastKid = ci === n.c.length - 1;
          for (const [from, f] of row) for (let to = lastKid ? j : from; to <= j; to++) { const x = best(c, from, to), cost = f.c + x.c, cur = next.get(to); if (!cur || cost < cur.c) next.set(to, { c: cost, o: f.o.concat(x.o) }); }
          row = next;
        });
        r = row.get(j);
      }
    }
    m.set(key, r); return r;
  }
  let top = null;
  for (const ast of cp.asts) { const x = best(ast, 0, L); if (!top || x.c < top.c) top = x; }
  const errs = Math.floor(top.c + 1e-9), typos = Math.round((top.c - errs) / TYPO);
  return { errs, typos, best: top.o.join(' ') };
}
// Mark an answer. Returns { ok, exact, typos, best }: exact when a pattern accepts it as typed; ok with typos > 0 when it
// only differs by slips of a letter (and opts.typo allows them); best is the closest accepted wording either way.
export function check(cp, answer, opts = {}) {
  if (!norm(cp.lang, answer).length) return { ok: false, exact: false, typos: 0, best: nearest(cp, '', {}).best, empty: true };
  if (accepts(cp, answer)) return { ok: true, exact: true, typos: 0, best: nearest(cp, answer, {}).best };
  const n = nearest(cp, answer, opts);
  return { ok: !!opts.typo && n.errs === 0 && n.typos > 0 && n.typos <= (opts.maxTypos || 2), exact: false, typos: n.typos, errs: n.errs, best: n.best };
}
