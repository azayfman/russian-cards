import { dictionaryId } from './dictionary-ids.js';
// Course data: lessons, vocabulary, verbs, the dictionary tables and the recording index.
import { plain, norm, headword, sayClean, recKeys } from './util.js';
import { ST, S, META, save } from './store.js';

export let D = null;                    // raw course.json
export let cardVersion=0; // Invalidate derived indexes even for same-length edits.
export const CARDS = {};                // id -> card
export const byL = {};                  // lesson -> official vocabulary cards (sub-entries included)
export const byLx = {};                 // lesson -> "come across" cards (may point at official cards of other lessons)
export const byLn = {};                 // thematic unit -> news words for the DLPT (course.json "news"; off unless S.news)
export const verbHome = {};             // infinitive -> first lesson
export const byKey = {};                // normalised Russian -> [cards]
export const ALIAS = {};                // old card id -> new id: a corrected entry, or a come-across word that is now an official card
// Accept a current ID or a known historical alias, never a prototype property.
export function progressId(id) {
  if (typeof id !== 'string') return null;
  if (id.startsWith('o:')) return dictionaryId(id) ? id : null;
  for (let i=0;i<10;i++) {
    if (Object.hasOwn(CARDS,id)) return id;
    if (!Object.hasOwn(ALIAS,id)) break;
    id = ALIAS[id];
  }
  return null;
}
export let AUDIO = { w: {}, credits: [] };
let speechIndex, loadingAudio, haveRecordings = false;
export let DICT = null;
export const PRON = ['я', 'ты', 'он / она', 'мы', 'вы', 'они'], PSAY = ['я', 'ты', 'он', 'мы', 'вы', 'они'];
// Short notes for course cards that are easily taken for each other, shown with the answer. The learner's own note is separate.
export const CARD_NOTES = {
  'v:17:горячее (n.)': 'A noun: the hot main dish of a meal, as on a menu. The adjective горя́чий means hot.',
  'v:17:горячий': 'An adjective: hot. The noun горя́чее, as on a menu, means the main course.'
};
export const CUSTOM0 = 1000;            // lesson numbers from here up are the user's own decks
export const THEM0 = 101;               // thematic units are lessons 101..109
export const OR_N = 900;                // the lesson number every Dictionary word carries (js/orus.js): clear of lessons, thematic units and the user's decks
export const SRC = { or: null };        // set by js/orus.js while Dictionary mode is on: its deck, queue and wrong choices stand in for the course's
export const live = id => SRC.or ? SRC.or.has(id) : !!CARDS[id];      // a card of the deck being studied: in Dictionary mode its words only

export async function getJSON(u, timeout=30000) {
  // Release shared requests if the network stalls without reporting failure.
  const signal = globalThis.AbortSignal?.timeout?.(timeout);
  const r = await fetch(u, { signal });
  if (!r.ok) throw new Error(u + ' ' + r.status);
  return r.json();
}

// A slow or missing sound index must neither block the study screen nor
// cause an unexpected switch to the system voice. Retry just the failed
// index on the next play or download. Keep known native recordings usable.
export const audioIndexed = () => haveRecordings && !!speechIndex;
export function loadAudioIndex() {
  if (audioIndexed()) return Promise.resolve(true);
  if (!loadingAudio) {
    loadingAudio = Promise.all([
      haveRecordings || getJSON('data/audio.json',6000).then(a => {
        if (a?.w && Array.isArray(a.credits)) { AUDIO = a; haveRecordings = true; }
      }).catch(()=>{}),
      speechIndex || getJSON('data/speech.json',6000).then(a => {
        if (a?.ru && a.en && a.lessons && Array.isArray(a.packs)) speechIndex = a;
      }).catch(()=>{})
    ]).then(audioIndexed).finally(() => { loadingAudio = null; });
  }
  return loadingAudio;
}

// Start both downloads alongside device recovery. Only index cards after
// recovery, since indexing also includes the learner’s saved cards.
let readings, loadingReadings;
export function loadReadings() {
  if (readings) return Promise.resolve(true);
  return loadingReadings ||= getJSON('data/readings.json',10000).then(index=>{
    if (index?.lines && index.lessons && Array.isArray(index.packs)) readings=index;
    return !!readings;
  }).catch(()=>false).finally(()=>{ loadingReadings=null; });
}
const readingPath=i=>'audio/reading/'+readings.packs[i]+'.mp3';
export function readingClip(line) {
  const key=String(line).normalize('NFC').trim().replace(/\s+/g,' ');
  const entry=readings?.lines[key];
  if (!Array.isArray(entry)) return null;
  const [i,start,end,voice='denis']=entry;
  return {url:readingPath(i),start,end,voice};
}
export function courseFiles() {
  loadReadings();
  loadAudioIndex();
  return getJSON('data/course.json');
}
export async function loadData(files = courseFiles(), {deferAudio=false} = {}) {
  const course = await files;
  if (!course || !course.vocab || !course.verbs) throw new Error('bad course data');
  D = course; indexData();
  if (!deferAudio) await loadAudioIndex();
  return D;
}
// Deduplicate a cold download across search, drills and lesson menus.
// A rejected request is forgotten immediately, so the next tap can retry.
const reading = new Map();
export function reference(path) {
  if (!reading.has(path)) {
    reading.set(path,getJSON(path).catch(()=>null).finally(()=>reading.delete(path)));
  }
  return reading.get(path);
}
let SENT = null, GRAM = null;
export async function loadDict() {
  if (!DICT) DICT = await reference('data/dict.json');
  return DICT || { n:{}, a:{} };
}
export async function loadSentences() {
  if (!SENT) SENT = await reference('data/sentences.json');
  return SENT || {};
}
export async function loadGrammar() {
  if (!GRAM) GRAM = await reference('data/grammar.json');
  return GRAM || { lessons:{}, ref:[] };
}

function put(c) { cardVersion++; CARDS[c.id] = c; (byKey[c.key] ??= []).push(c); return c; }
export function addCustom(u) {
  const n = u.deck || CUSTOM0;
  const c = put({ id: u.id, t: 'v', n, h: n, k: 0, ru: u.ru, en: u.en, pos: u.pos || 'o', key: norm(u.ru), custom: true, ex: u.ex, exEn: u.exEn, tags: u.tags });
  (byL[n] ??= []).push(c); return c;
}
export const removeCustom = id => unindexCustoms(new Set([id]));
// Removing a large deck filters each affected lesson only once.
export function unindexCustoms(ids) {
  const lessons = new Set(), keys = new Set();
  for (const id of ids) {
    const c = CARDS[id]; if (!c?.custom) continue;
    cardVersion++; delete CARDS[id];
    lessons.add(c.n); keys.add(c.key);
  }
  const keep = c => !ids.has(c.id);
  for (const n of lessons) byL[n] = byL[n].filter(keep);
  for (const key of keys) byKey[key] = byKey[key].filter(keep);
}
// Deletions arrive from a local action or a merged backup. A stale device
// can send a schedule even when this device no longer has the card.
export function dropCustoms(ids) {
  const del = new Set([...ids].filter(id => typeof id === 'string' && id.startsWith('u:')));
  if (!del.size) return 0;
  const before = ST.custom.length;
  ST.custom = ST.custom.filter(u => !del.has(u.id));
  unindexCustoms(del);
  for (const id of del) delete ST.cards[id];
  const ev = META.evidence;
  if (ev && typeof ev === 'object') {
    for (const id of del) for (const table of ['cards','attempts','delayed']) {
      if (ev[table]) delete ev[table][id];
    }
    if (Array.isArray(ev.misses)) ev.misses = ev.misses.filter(m => !del.has(m?.id));
    for (const k in ev.pairs || {}) { try { if (JSON.parse(k).some(x => del.has(x))) delete ev.pairs[k]; } catch { } }
    for (const t in ev.tids || {}) if (Array.isArray(ev.tids[t])) ev.tids[t] = ev.tids[t].filter(x => !del.has(x));
  }
  return before - ST.custom.length;
}
// Words of an English gloss that say what it means (not «the», «to», «smth»): two glosses that share one name the same sense.
const STOPW = new Set('the and for with from one its his her not also very smb smth someone something about into out off etc'.split(' '));
const glossWords = en => new Set((String(en).toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').match(/[a-z]{3,}/g) || []).filter(w => !STOPW.has(w)));
const sameSense = (a, b) => { const A = glossWords(a); for (const w of glossWords(b)) if (A.has(w)) return true; return false; };
function indexData() {
  for (const k of Object.keys(CARDS)) delete CARDS[k];
  for (const o of [byL, byLx, byLn, verbHome, byKey, ALIAS]) for (const k of Object.keys(o)) delete o[k];
  Object.assign(ALIAS, D.alias || {});
  // official vocabulary
  for (const n in D.vocab) D.vocab[n].forEach((r, i) => {
    const [ru, en, k, pos, x] = r; let id = 'v:' + n + ':' + plain(ru);
    if (CARDS[id]) id += '#' + i;
    const c = put({ id, t: 'v', n: +n, h: +n, k: k || 0, ru, en, pos, key: norm(ru), lem: x && x.l, g: x && x.g, vs: x && x.v, ex: x && x.ex && x.ex[0], exEn: x && x.ex && x.ex[1] });
    (byL[n] ??= []).push(c);
  });
  // "come across" words: one card per distinct word. A word that is official somewhere reuses that card: the one with the same
  // Russian, or else the same headword («вре́мя» is «вре́мя (neut.)»), and of those the one whose English shares a word with the row's
  // («но́мер — hotel room» is the lesson 35 card, not «но́мер — number»). A row with no such card is a card of its own.
  const official = {}, byHead = {};
  for (const id in CARDS) { const c = CARDS[id]; (official[c.key] ??= []).push(c); (byHead[norm(headword(c.ru))] ??= []).push(c); }
  const officialFor = (key, ru, en) => { const same = official[key] || [], all = [...same, ...(byHead[norm(headword(ru))] || []).filter(c => !same.includes(c))]; return all.find(c => sameSense(c.en, en)) || same[0]; };
  for (const n in D.extra || {}) D.extra[n].forEach(r => {
    const [ru, en, , pos, x] = r, key = norm(ru);
    let c = officialFor(key, ru, en) || CARDS['x:' + key];
    if (!c) c = put({ id: 'x:' + key, t: 'v', n: +n, h: +n, k: 2, ru, en, pos, key, lem: x && x.l, g: x && x.g, vs: x && x.v, seen: [] });
    else if (c.k !== 2) ALIAS['x:' + key] ??= c.id;                  // a come-across card of an earlier build: its progress goes to the official card
    if (c.k === 2 && !c.seen.includes(+n)) c.seen.push(+n);
    const L = (byLx[n] ??= []); if (!L.includes(c)) L.push(c);
  });
  // news words (written for this app, for the DLPT): made like the come-across words, and marked so the card can say what it is
  for (const n in D.news || {}) D.news[n].forEach(r => {
    const [ru, en, , pos, x] = r, key = norm(ru);
    let c = officialFor(key, ru, en) || CARDS['x:' + key];
    if (!c) c = put({ id: 'x:' + key, t: 'v', n: +n, h: +n, k: 2, ru, en, pos, key, lem: x && x.l, g: x && x.g, vs: x && x.v, seen: [], news: true });
    if (c.k === 2 && !c.seen.includes(+n)) c.seen.push(+n);
    const L = (byLn[n] ??= []); if (!L.includes(c)) L.push(c);
  });
  // verbs: at home in the first lesson that lists them, or else the first "come across" list that names them
  for (const n in D.vl) for (const inf of D.vl[n]) verbHome[inf] ??= +n;
  for (const n in D.vx || {}) for (const inf of D.vx[n]) verbHome[inf] ??= +n;
  for (const inf in D.verbs) {
    const vb = D.verbs[inf], h = verbHome[inf] || 0;
    put({ id: 'c:' + inf, t: 'c', n: h, h, k: 0, inf, vb, ru: vb.i, en: vb.en, pos: 'v', key: 'c:' + inf });
    vb.np.forEach((f, i) => { if (f) put({ id: 'f:' + inf + ':' + i, t: 'f', n: h, h, k: 0, inf, vb, i, f, ru: PRON[i] + ' ' + f, en: vb.en, pos: 'v', key: 'f:' + inf + ':' + i }); });
  }
  const del = new Set(ST.del); ST.custom = ST.custom.filter(u => !del.has(u.id)); ST.custom.forEach(addCustom);
  migrateIds();
}
// Progress saved under an old card id moves to the new one, unless the new card has progress of its own. Called after loading
// the course and after a backup or sync brings in saved data.
export function migrateIds() {
  const ev = META.evidence; let moved = 0;
  for (const o in ALIAS) {
    let n = ALIAS[o]; for (let i = 0; i < 9 && ALIAS[n] && !CARDS[n]; i++) n = ALIAS[n];      // an alias of an alias
    if (CARDS[o] || !CARDS[n]) continue;
    if (ST.cards[o]) { if (!ST.cards[n]) ST.cards[n] = ST.cards[o]; delete ST.cards[o]; moved++; }
    for (const [key,time] of [['cards',2], ['attempts',6], ['delayed',2]]) {
      const table = ev?.[key];
      if (!table?.[o]) continue;
      const into = table[n] ??= {};
      for (const [skill,row] of Object.entries(table[o])) {
        if (!Object.hasOwn(into,skill) || into[skill][time] < row[time]) into[skill] = row;
      }
      delete table[o]; moved++;
    }
  }
  if (moved) save('both');
  return moved;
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
  const lessons = sel.lessons || S.lessons, types = sel.types || S.types, extras = sel.extras ?? S.extras, subs = sel.subs ?? S.subs, news = sel.news ?? S.news;
  const out = [], seen = new Set(), seenKey = new Map(), seenVerb = new Set();
  const add = c => { if (seen.has(c.id)) return; if (S.dedupe && c.t === 'v') { const p = seenKey.get(c.key); if (p && p === c.en) return; seenKey.set(c.key, c.en); } seen.add(c.id); out.push(c); };
  const ls = [...lessons].sort((a, b) => a - b);
  for (const n of ls) {
    if (types.v) for (const c of byL[n] || []) { if (c.k === 1 && !subs) continue; add(c); }
    if (types.c || types.f) for (const inf of [...(D.vl[n] || []), ...(extras && D.vx ? D.vx[n] || [] : [])]) {      // verbs met only in "come across" lists with them
      if (seenVerb.has(inf)) continue; seenVerb.add(inf);
      if (types.c) add(CARDS['c:' + inf]);
      if (types.f) for (let i = 0; i < 6; i++) { const c = CARDS['f:' + inf + ':' + i]; c && add(c); }
    }
    if (types.v && extras) for (const c of byLx[n] || []) { if (c.k === 1 && !subs) continue; add(c); }      // each lesson's "come across" words right after its own
    if (types.v && news) for (const c of byLn[n] || []) add(c);      // a thematic unit's news words, when the learner has asked for them
  }
  return opts.filter ? out.filter(opts.filter) : out;
}
// Only the explicit test setting expands course tests. The deck's news and
// extra-word switches apply to free practice, not to a classroom paper.
export const examCards = (n, news = S.examNews) => deckCards({
  lessons: REV(n) || [n], types: { v:true }, extras:false, news:!!news
}, {filter:c=>!ST.cards[c.id]?.su});
export const lessonCards = (n, types) => deckCards({ lessons: [n], types: types || S.types });
export const lessonAll = n => deckCards({ lessons: [n], types: { v: true, c: false, f: false }, extras: true, subs: true });

// ----- text of a card
export const ruOf = c => c.t === 'c' ? c.vb.i : c.t === 'f' ? PRON[c.i] + ' ' + c.f : c.ru;
export const sayOf = c => c.t === 'v' ? c.ru : c.t === 'c' ? c.vb.i : PSAY[c.i] + ' ' + c.f;
export const spokenForms = vb => vb.np.map((f, i) => f && PSAY[i] + ' ' + f).filter(Boolean).join(', ');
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

// Synthetic speech is separate from credited recordings. Each pack
// contains independent MP3 streams. Decode just the requested byte range.
// Dictionary and search results sometimes omit stress. Only reuse a
// single unambiguous pronunciation. Never discard ё or a marked stress.
let unmarked;
function unstressedEntry(line) {
  if (!speechIndex || line.includes('́')) return null;
  if (!unmarked) {
    unmarked = new Map();
    for (const [text,entry] of Object.entries(speechIndex.ru)) {
      const key = plain(text).toLowerCase();
      unmarked.set(key,unmarked.has(key) ? null : entry);
    }
  }
  return unmarked.get(line.toLowerCase());
}
const speechPath = i => 'audio/speech/' + speechIndex.packs[i] + '.mp3';
export function lessonAudio(lessons) {
  const files = new Set();
  // The alphabet is available in every lesson.
  for (const n of [0, ...lessons]) {
    for (const i of readings?.lessons[n] || []) files.add(readingPath(i));
    const index = speechIndex?.lessons?.[n];
    if (!index) continue;
    for (const id of index.native) files.add('audio/w/' + id + '.mp3');
    for (const i of index.packs) files.add(speechPath(i));
  }
  return [...files];
}
export function speechClip(line, lang = 'ru') {
  const entry = speechIndex?.[lang]?.[line] ?? (lang === 'ru' ? unstressedEntry(line) : null);
  if (!Array.isArray(entry)) return null;
  const [i, start, end] = entry;
  return {url:speechPath(i), start, end};
}

// ----- search
// Best matches first: the headword itself or a form of it (a verb's, or a noun's or adjective's once dict.json is loaded: «книги»),
// then a whole English meaning («ear» is ухо before ясный), a headword that starts with the query, a whole English word,
// and last any substring. Ties keep the list's order. An apostrophe typed for stress («молоко'») is ignored.
const FORMS_OF = new WeakMap();
function formsOf(c) {
  let f = FORMS_OF.get(c); if (f) return f;
  const d = c.t !== 'v' && c.vb ? [...c.vb.np, ...c.vb.pa, ...(c.vb.im || [])] : DICT && c.lem ? (DICT.n[c.lem] ? [...DICT.n[c.lem][3], ...DICT.n[c.lem][4]] : DICT.a[c.lem] ? DICT.a[c.lem][2].flat() : []) : [];
  f = new Set(d.filter(Boolean).map(norm)); if (DICT || c.t !== 'v') FORMS_OF.set(c, f); return f;
}
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// English typed in another form than the gloss: books → book, studies → study, wrote → write, children → child.
const EN_IRR = { went: 'go', gone: 'go', wrote: 'write', written: 'write', ate: 'eat', eaten: 'eat', bought: 'buy', saw: 'see', seen: 'see', took: 'take', taken: 'take', gave: 'give', given: 'give', came: 'come', did: 'do', done: 'do', made: 'make', said: 'say', told: 'tell', thought: 'think', knew: 'know', known: 'know', got: 'get', found: 'find', left: 'leave', felt: 'feel', brought: 'bring', began: 'begin', begun: 'begin', spoke: 'speak', spoken: 'speak', ran: 'run', sat: 'sit', stood: 'stand', slept: 'sleep', drank: 'drink', drunk: 'drink', sang: 'sing', swam: 'swim', flew: 'fly', drove: 'drive', rode: 'ride', wore: 'wear', met: 'meet', sent: 'send', spent: 'spend', paid: 'pay', sold: 'sell', taught: 'teach', caught: 'catch', fought: 'fight', understood: 'understand', forgot: 'forget', lost: 'lose', won: 'win', kept: 'keep', built: 'build', fell: 'fall', heard: 'hear', held: 'hold', meant: 'mean', chose: 'choose', broke: 'break', woke: 'wake', grew: 'grow', drew: 'draw', threw: 'throw', children: 'child', men: 'man', women: 'woman', people: 'person', feet: 'foot', teeth: 'tooth', mice: 'mouse', was: 'be', were: 'be', is: 'be', are: 'be', am: 'be', has: 'have', had: 'have' };
export function enForms(w) {
  const out = new Set(); if (!/^[a-z]+$/.test(w)) return []; if (EN_IRR[w]) out.add(EN_IRR[w]);
  if (w.length > 3) {
    if (/ies$/.test(w)) out.add(w.slice(0, -3) + 'y'); else if (/(s|x|z|ch|sh)es$/.test(w)) out.add(w.slice(0, -2)); if (/[^s]s$/.test(w)) out.add(w.slice(0, -1));
    if (/ied$/.test(w)) out.add(w.slice(0, -3) + 'y'); else if (/ed$/.test(w)) { out.add(w.slice(0, -2)); out.add(w.slice(0, -1)); if (/(.)\1ed$/.test(w)) out.add(w.slice(0, -3)); }
    if (/ing$/.test(w)) { const b = w.slice(0, -3); out.add(b); out.add(b + 'e'); if (/(.)\1$/.test(b)) out.add(b.slice(0, -1)); }
  }
  out.delete(w); return [...out].filter(x => x.length > 1);
}
// Case forms of the personal pronouns, which are not cards of their own, lead to the pronoun: нам → мы (dat.).
const PRO_RAW = { меня: ['я', 'gen., acc.'], мне: ['я', 'dat., prep.'], мной: ['я', 'instr.'], тебя: ['ты', 'gen., acc.'], тебе: ['ты', 'dat., prep.'], тобой: ['ты', 'instr.'], него: ['он', 'gen., acc. after a preposition'], ему: ['он', 'dat.'], нему: ['он', 'dat. after a preposition'], ним: ['он', 'instr. after a preposition'], нём: ['он', 'prep.'], неё: ['она', 'gen., acc. after a preposition'], ей: ['она', 'dat., instr.'], ней: ['она', 'dat., instr., prep. after a preposition'], ею: ['она', 'instr.'], нами: ['мы', 'instr.'], нам: ['мы', 'dat.'], вам: ['вы', 'dat.'], вами: ['вы', 'instr.'], них: ['они', 'gen., acc., prep. after a preposition'], ими: ['они', 'instr.'], ними: ['они', 'instr. after a preposition'], им: ['он', 'instr.; они dat.'], себе: ['себя', 'dat., prep.'], собой: ['себя', 'instr.'] };
let PRO = null;
export const proForm = w => { if (!PRO) { PRO = {}; for (const k in PRO_RAW) PRO[norm(k)] = PRO_RAW[k]; } return PRO[w] || null; };
export function searchCards(q, pool) {
  const nq = norm(q).replace(/['’`]/g, '').replace(/\s+/g, ' ').trim(); if (!nq) return pool;
  const bare = nq.replace(/^to /, ''), word = new RegExp('(^|[^a-z])' + reEsc(nq) + '($|[^a-z])');
  const pro = proForm(nq), alts = enForms(bare), altRe = alts.map(a => new RegExp('(^|[^a-z])' + reEsc(a) + '($|[^a-z])'));
  const score = c => {
    const ru = norm(c.ru), h = norm(headword(c.ru)), en = c.en.toLowerCase(), fs = formsOf(c), gl = en.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').split(/[,;/]/).map(m => m.trim().replace(/^to /, ''));
    if (h === nq || ru === nq || fs.has(nq)) return 6;
    if (gl.includes(bare) || (pro && pro[0] === h)) return 5;
    if (alts.length && gl.some(m => alts.includes(m))) return 4.5;
    if (h.startsWith(nq)) return 4;
    if (word.test(en)) return 3;
    if (altRe.some(r => r.test(en))) return 2.5;
    if (ru.includes(nq) || [...fs].some(f => f.includes(nq))) return 2;
    return en.includes(nq) ? 1 : 0;
  };
  return pool.map((c, i) => [score(c), i, c]).filter(x => x[0]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(x => x[2]);
}
export const dictNoun = c => DICT && c.lem ? DICT.n[c.lem] : null;
export const dictAdj = c => DICT && c.lem ? DICT.a[c.lem] : null;
export { headword };
