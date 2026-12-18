// Course data: lessons, vocabulary, verbs, the dictionary tables and the recording index.
import { plain, norm, headword, sayClean, recKeys } from './util.js';
import { ST, S } from './store.js';

export let D = null;                    // raw course.json
export const CARDS = {};                // id -> card
export const byL = {};                  // lesson -> official vocabulary cards (sub-entries included)
export const byLx = {};                 // lesson -> "come across" cards (may point at official cards of other lessons)
export const verbHome = {};             // infinitive -> first lesson
export const byKey = {};                // normalised Russian -> [cards]
export let AUDIO = { w: {}, credits: [] };
export let DICT = null;
export const PRON = ['я', 'ты', 'он / она', 'мы', 'вы', 'они'], PSAY = ['я', 'ты', 'он', 'мы', 'вы', 'они'];
export const CUSTOM0 = 1000;            // lesson numbers from here up are the user's own decks
export const THEM0 = 101;               // thematic units are lessons 101..109
export const OR_N = 900;                // the lesson number every Dictionary word carries (js/orus.js): clear of lessons, thematic units and the user's decks
export const SRC = { or: null };        // set by js/orus.js while Dictionary mode is on: its deck, queue and wrong choices stand in for the course's
export const live = id => SRC.or ? SRC.or.has(id) : !!CARDS[id];      // a card of the deck being studied: in Dictionary mode its words only

const getJSON = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };

export async function loadData() {
  const [course, audio] = await Promise.all([getJSON('data/course.json'), getJSON('data/audio.json').catch(() => ({ w: {}, credits: [] }))]);
  if (!course || !course.vocab || !course.verbs) throw new Error('bad course data');
  D = course; AUDIO = audio; indexData();
  return D;
}
export async function loadDict() { if (!DICT) DICT = await getJSON('data/dict.json').catch(() => ({ n: {}, a: {} })); return DICT; }
let SENT = null;
export async function loadSentences() { if (!SENT) SENT = await getJSON('data/sentences.json').catch(() => ({})); return SENT; }
let GRAM = null;
export async function loadGrammar() { if (!GRAM) GRAM = await getJSON('data/grammar.json').catch(() => ({ lessons: {}, ref: [] })); return GRAM; }

function put(c) { CARDS[c.id] = c; (byKey[c.key] ??= []).push(c); return c; }
export function addCustom(u) {
  const n = u.deck || CUSTOM0;
  const c = put({ id: u.id, t: 'v', n, h: n, k: 0, ru: u.ru, en: u.en, pos: u.pos || 'o', key: norm(u.ru), custom: true, ex: u.ex, exEn: u.exEn, tags: u.tags });
  (byL[n] ??= []).push(c); return c;
}
export function removeCustom(id) {
  const c = CARDS[id]; if (!c) return;
  delete CARDS[id]; byL[c.n] = (byL[c.n] || []).filter(x => x.id !== id); byKey[c.key] = (byKey[c.key] || []).filter(x => x.id !== id);
}
function indexData() {
  for (const k of Object.keys(CARDS)) delete CARDS[k];
  for (const o of [byL, byLx, verbHome, byKey]) for (const k of Object.keys(o)) delete o[k];
  // official vocabulary
  for (const n in D.vocab) D.vocab[n].forEach((r, i) => {
    const [ru, en, k, pos, x] = r; let id = 'v:' + n + ':' + plain(ru);
    if (CARDS[id]) id += '#' + i;
    const c = put({ id, t: 'v', n: +n, h: +n, k: k || 0, ru, en, pos, key: norm(ru), lem: x && x.l, g: x && x.g, vs: x && x.v });
    (byL[n] ??= []).push(c);
  });
  // "come across" words: one card per distinct word; a word that is official somewhere reuses that card
  const official = {}; for (const id in CARDS) { const c = CARDS[id]; (official[c.key] ??= c); }
  for (const n in D.extra || {}) D.extra[n].forEach(r => {
    const [ru, en, , pos, x] = r, key = norm(ru);
    let c = official[key] || CARDS['x:' + key];
    if (!c) c = put({ id: 'x:' + key, t: 'v', n: +n, h: +n, k: 2, ru, en, pos, key, lem: x && x.l, g: x && x.g, vs: x && x.v, seen: [] });
    if (c.k === 2 && !c.seen.includes(+n)) c.seen.push(+n);
    const L = (byLx[n] ??= []); if (!L.includes(c)) L.push(c);
  });
  // verbs
  for (const n in D.vl) for (const inf of D.vl[n]) verbHome[inf] ??= +n;
  for (const inf in D.verbs) {
    const vb = D.verbs[inf], h = verbHome[inf] || 0;
    put({ id: 'c:' + inf, t: 'c', n: h, h, k: 0, inf, vb, ru: vb.i, en: vb.en, pos: 'v', key: 'c:' + inf });
    vb.np.forEach((f, i) => { if (f) put({ id: 'f:' + inf + ':' + i, t: 'f', n: h, h, k: 0, inf, vb, i, f, ru: PRON[i] + ' ' + f, en: vb.en, pos: 'v', key: 'f:' + inf + ':' + i }); });
  }
  const del = new Set(ST.del); ST.custom = ST.custom.filter(u => !del.has(u.id)); ST.custom.forEach(addCustom);
}

export const LESSONS = () => Object.keys(D.vocab).map(Number).sort((a, b) => a - b);
export const ALL_LESSONS = () => D.mods.flatMap(m => m[1]);
export const REV = n => (D.lessons[n] || {}).rev;
export const customDecks = () => [{ id: CUSTOM0, name: 'My cards' }, ...ST.decks];
export const isCustom = n => n >= CUSTOM0;
export const lessonLabel = n => n === OR_N ? 'D' : isCustom(n) ? '★' : n >= THEM0 ? 'T' + (n - 100) : String(n);
export const lessonShort = n => n === OR_N ? 'Dictionary' : isCustom(n) ? 'mine' : n >= THEM0 ? 'T' + (n - 100) : 'L' + n;
export function lessonName(n) { if (n === OR_N) return 'Dictionary'; if (isCustom(n)) { const d = customDecks().find(d => d.id === n); return d ? d.name : 'My cards'; } return (D.lessons[n] || {}).en || 'Lesson ' + n; }
export const lessonRu = n => (D.lessons[n] || {}).ru || '';
export const modOf = n => D.mods.findIndex(m => m[1].includes(n));
export const hasVocab = n => !!(byL[n] && byL[n].length);

// Cards of a selection. sel = {lessons, types, status, extras, subs}; anything left out falls back to the settings.
export function deckCards(sel, opts = {}) {
  sel = sel || {};
  if (SRC.or && !sel.lessons) return SRC.or.deck(sel, opts);      // Dictionary mode: "the deck" is the Dictionary's, unless lessons are named
  const lessons = sel.lessons || S.lessons, types = sel.types || S.types, extras = sel.extras ?? S.extras, subs = sel.subs ?? S.subs;
  const out = [], seen = new Set(), seenKey = new Map(), seenVerb = new Set();
  const add = c => { if (seen.has(c.id)) return; if (S.dedupe && c.t === 'v') { const p = seenKey.get(c.key); if (p && p === c.en) return; seenKey.set(c.key, c.en); } seen.add(c.id); out.push(c); };
  const ls = [...lessons].sort((a, b) => a - b);
  for (const n of ls) {
    if (types.v) for (const c of byL[n] || []) { if (c.k === 1 && !subs) continue; add(c); }
    if ((types.c || types.f) && D.vl[n]) for (const inf of D.vl[n]) {
      if (seenVerb.has(inf)) continue; seenVerb.add(inf);
      if (types.c) add(CARDS['c:' + inf]);
      if (types.f) for (let i = 0; i < 6; i++) { const c = CARDS['f:' + inf + ':' + i]; c && add(c); }
    }
  }
  if (types.v && extras) for (const n of ls) for (const c of byLx[n] || []) add(c);
  return opts.filter ? out.filter(opts.filter) : out;
}
export const lessonCards = (n, types) => deckCards({ lessons: [n], types: types || S.types });
export const lessonAll = n => deckCards({ lessons: [n], types: { v: true, c: false, f: false }, extras: true, subs: true });

// ----- text of a card
export const ruOf = c => c.t === 'c' ? c.vb.i : c.t === 'f' ? PRON[c.i] + ' ' + c.f : c.ru;
export const sayOf = c => c.t === 'v' ? c.ru : c.t === 'c' ? c.vb.i : PSAY[c.i] + ' ' + c.f;
export const tense = c => c.inf === 'быть' || c.vb.a === 'pf' ? 'future' : 'present';
export const posName = p => ({ n: 'noun', v: 'verb', a: 'adjective', p: 'phrase', '#': 'number', o: 'word', d: 'adverb' }[p] || 'word');
export const genderName = g => ({ m: 'masculine', f: 'feminine', n: 'neuter' }[g] || '');

// ----- recordings
export function audioFor(text) {
  const k = (recKeys(text, k => !!AUDIO.w[k]) || [])[0]; const a = k && AUDIO.w[k];      // the first form's recording when a pair is played form by form
  return a ? 'audio/w/' + a[0] + '.mp3' : null;
}
export const audioCount = () => Object.keys(AUDIO.w).length;
export const audioFiles = () => Object.values(AUDIO.w).map(a => 'audio/w/' + a[0] + '.mp3');

// ----- search
export function searchCards(q, pool) {
  const nq = norm(q).trim(); if (!nq) return pool;
  return pool.filter(c => norm(c.ru).includes(nq) || c.en.toLowerCase().includes(nq) || (c.t !== 'v' && c.vb && [...c.vb.np, ...c.vb.pa].some(f => f && norm(f).includes(nq))));
}
export const dictNoun = c => DICT && c.lem ? DICT.n[c.lem] : null;
export const dictAdj = c => DICT && c.lem ? DICT.a[c.lem] : null;
export { headword };
