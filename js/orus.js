// Dictionary mode: the whole OpenRussian word list (data/or/, built by tools/build_or.py) as a second deck beside the course,
// switched on and off by frequency band, kind of word and level.
// A word is an ordinary vocabulary card: id 'o:' + its OpenRussian id, lesson number OR_N, progress in ST.cards. So the
// study modes, the scheduler, backups and sync need no special cases.
// Two things keep the course exactly as it was. The words hang off CARDS only while the mode is on, and as its prototype
// (attach), so CARDS[id] finds them but nothing that lists the course's cards ever sees them. And the few places that work
// on "the deck" without naming lessons ask SRC.or (data.js) for it: the deck, the daily queue, wrong choices, statistics.
// In Course mode the word list loads only when the word vault is opened. The index (2.6 KB) says how many words any choice holds; the words themselves come
// in twelve files by frequency, read only when a choice needs them. Data: OpenRussian.org, CC BY-SA 4.0.
import { $, esc, ic, ruH, norm, plain, clamp, rnd, shuffle, dkey, dstart, fmtN, fmtSec, debounce, headword, plural } from './util.js';
import { ST, S, META, save, flush, logDay } from './store.js';
import { CARDS, cardVersion, OR_N, SRC, getJSON } from './data.js';
import { stat, matchStatus, STATUS, hardness, recallNow, reviewQueue, customQueue, patchCard, markKnown, resetCards } from './srs.js';
import { sheet, sheetUpdate, cardActions, bulkCards, closeSheet, closeSheets, sheetHead, sheetOpen, toast, confirmTap, tog, currentTheme } from './ui.js';
import { sfx, hap, speak } from './audio.js';
import { SES, hooks, MODE_INFO, startSession, tinAttr } from './session.js';
import { DRILLS } from './drills.js';
import { streak, rankOf, RANKS, insignia, todayQuests } from './game.js';
import { paintOffline } from './offline-ui.js';

let IX = null, ixP = null;            // data/or/index.json, once it has been asked for
const ORC = {};                       // id -> card, for every word file that is loaded
const CH = [];                        // file number -> its cards, most common first
const PEND = {};                      // file number -> the fetch in flight
const FAILED = new Set();             // files that could not be read this time (offline before they were saved)
let NL = 0, BUSY = 0, RUN = 0;        // words loaded; loads in progress; the latest loading run (an older one stops)
const isO = id => id.charCodeAt(0) === 111 && id.charCodeAt(1) === 58;      // 'o:'

// ---------------------------------------------------------------- words
// The answer side: the first wording of each sense, four senses at most, nothing twice, and not longer than a card can hold.
// "to be; to exist (there is, there are)" -> "to be, to exist (there is, there are)". The card sheet shows every wording.
const firstPart = s => { let d = 0; for (let i = 0; i < s.length; i++) { const ch = s[i]; if (ch === '(') d++; else if (ch === ')') d = Math.max(0, d - 1); else if (ch === ',' && !d) return s.slice(0, i).trim(); } return s.trim(); };
// A definition in brackets ("orchestra (a large group of musicians who …)") is for the card sheet; a short note stays. Two senses that
// differ only by a note ("to seem; to seem (to be)") are one.
const longNote = s => s.replace(/\s*\([^()]{58,}\)/g, '').trim() || s, bare = s => s.replace(/\s*\([^()]*\)/g, '').trim().toLowerCase();
export function gloss(tr) {
  tr = String(tr);
  // Most entries have one sense. Avoid a split, a Set and a second
  // normalized copy when there are no other senses to compare.
  if (!tr.includes('; ')) {
    const p = tr.includes(',') ? firstPart(tr) : tr.trim();
    return p.length >= 60 && p.includes('(') ? longNote(p) : p;
  }
  const out = [], seen = new Set(); let len = 0;
  for (const s of tr.split('; ')) { const p = longNote(firstPart(s)), k = bare(p) || p.toLowerCase(); if (!p || seen.has(k)) continue; if (out.length && len + p.length > 62) break; seen.add(k); out.push(p); len += p.length + 2; if (out.length === 4) break; }
  return out.join(', ');
}
const POS = { noun: 'n', verb: 'v', adj: 'a', part: 'a', adv: 'd', num: '#', phrase: 'p' };      // the other kinds are plain words to the study modes
const KIND = { noun: 'Noun', verb: 'Verb', adj: 'Adjective', part: 'Participle', adv: 'Adverb', pron: 'Pronoun', prep: 'Preposition', num: 'Numeral', phrase: 'Phrase', other: 'Conjunction, particle or other word' };
// The index is checked whole, since every screen of the mode adds up its counts: one that is not what build_or.py writes
// keeps the Dictionary closed (Course mode stays on) instead of breaking the Study screen.
const isRow = (x, n) => Array.isArray(x) && x.length >= n, isCount = x => Number.isFinite(x) && x >= 0;
function goodIndex(j) {
  if (!j || ![j.chunks, j.grid, j.bands, j.cats, j.levels].every(Array.isArray) || !j.chunks.length || !j.bands.length || !j.cats.length || !j.levels.length) return false;
  if (!j.chunks.every(c => isRow(c, 4) && typeof c[0] === 'string' && /^[\w-]+\.json$/.test(c[0]) && isCount(c[1]) && isCount(c[2]))) return false;
  if (!j.bands.every(b => isRow(b, 4) && typeof b[0] === 'string' && isCount(b[2]) && isCount(b[3])) || !j.cats.every(c => isRow(c, 2) && typeof c[0] === 'string') || !j.levels.every(l => isRow(l, 1) && typeof l[0] === 'string')) return false;
  if (j.grid.length !== j.cats.length || !j.grid.every(g => Array.isArray(g) && g.length === j.bands.length && g.every(r => Array.isArray(r) && r.length === j.levels.length && r.every(isCount)))) return false;
  if (!isCount(j.total)) j.total = j.chunks.reduce((n, c) => n + (isCount(c[3]) ? c[3] : 0), 0);
  return true;
}
function loadIndex() {
  return ixP ??= getJSON('data/or/index.json').then(j => { if (!goodIndex(j)) throw new Error('bad dictionary index'); IX = j; return j; }).catch(e => { ixP = null; throw e; });
}
// One file of words becomes cards. A row is [id, rank, ru, en, cat, level, x, partner] (see tools/build_or.py).
async function register(i, rows) {
  if (!Array.isArray(rows)) throw new Error('bad dictionary file');
  const a = [], pos = IX.cats.map(c => POS[c[0]] || 'o'), noun = IX.cats.findIndex(c => c[0] === 'noun'), bands = IX.bands; let b = 0;
  let until = performance.now()+12;
  for (const r of rows) {
    // The largest files contain thousands of definitions. Let taps and
    // painting run during parsing, but publish only complete chunks.
    if ((a.length & 255) === 0 && performance.now() >= until) {
      if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
      else await new Promise(resolve => setTimeout(resolve,0));
      until=performance.now()+12;
    }
    if (!Array.isArray(r) || !Number.isInteger(r[0]) || typeof r[2] !== 'string' || !r[2].trim() || typeof r[3] !== 'string' || !r[3].trim() || !Number.isFinite(r[1])) continue;      // a card needs both sides
    if (r[7] != null && typeof r[7] !== 'string') r[7] = '';
    while (b < bands.length - 1 && r[1] > bands[b][3]) b++;
    const c = { id: 'o:' + r[0], t: 'v', n: OR_N, h: OR_N, k: 0, ru: r[2], en: gloss(r[3]), pos: pos[r[4]] || 'o', key: norm(r[2]), alt: r[3], o: r, b, ch: i };
    if (r[4] === noun && (r[6] === 'm' || r[6] === 'f' || r[6] === 'n')) c.g = r[6];
    a.push(c);
  }
  const cards=a.filter(c => {
    if (ORC[c.id]) return false;
    ORC[c.id] = c;
    return true;
  });
  CH[i] = cards; NL += cards.length; FAILED.delete(i); KEYS = null;
}
// Read one file. Never throws: without a network the service worker answers from its saved copy, and a file that is
// not there yet simply leaves the deck as it was.
function loadChunk(i) {
  if (CH[i]) return Promise.resolve(true);
  return PEND[i] ??= getJSON('data/or/' + IX.chunks[i][0]).then(async j => { await register(i, j && j.w); return true; }).catch(() => { FAILED.add(i); return false; }).finally(() => { delete PEND[i]; });
}
const used = () => (Array.isArray(S.orUsed) ? S.orUsed : []).filter(i => Number.isInteger(i) && i >= 0);
// Which switches of a group are on, in the order of the index.
const onIn = (k, list) => { const on = new Set(Array.isArray(S[k]) ? S[k] : []); return IX[list].map(x => on.has(x[0])); };
// How many words the three groups of switches allow, straight from the index: no word file is needed for it.
export function orCount() {
  if (!IX) return 0; const B = onIn('orBands', 'bands'), C = onIn('orCats', 'cats'), L = onIn('orLevels', 'levels'); let n = 0;
  IX.grid.forEach((g, c) => { if (C[c]) g.forEach((row, b) => { if (B[b]) row.forEach((x, l) => { if (L[l]) n += x; }); }); });
  return n;
}
// The files the chosen bands live in, and with them the files that hold words already started (they still come up for review).
function needSel() { if (!orCount()) return []; const B = onIn('orBands', 'bands'), out = []; IX.chunks.forEach((c, i) => { if (IX.bands.some((b, k) => B[k] && b[2] <= c[2] && b[3] >= c[1])) out.push(i); }); return out; }
function needed() { const out = new Set(needSel()); if (S.orRev && S.srs) for (const i of used()) if (IX.chunks[i]) out.add(i); return [...out].sort((a, b) => a - b); }
// Load what is needed, most common words first. The screen is redrawn when the first file arrives and when the last one has.
let LAST = Promise.resolve();
const ensure = () => LAST = load();
export const orSettled = () => LAST;      // resolves when the loading in progress has ended (for tests and timing)
async function load() {
  if (!IX) return; const my = ++RUN, todo = needed().filter(i => !CH[i]); if (!todo.length) { paint(); return find(); }
  BUSY++; let first = true;
  try { for (const i of todo) { if (my !== RUN) break; const ok = await loadChunk(i); if (ok && first && my === RUN) { first = false; paint(true); } } }
  finally { BUSY--; }
  if (my === RUN) { paint(); await find(); }
}
// Started words whose file was never noted (progress that came by sync, or from a session the phone ended) are looked for
// once a run in the files not read yet, so that they still come back for review; their files are noted for next time.
// A started word that no file holds (the word list has changed since) is remembered once every file has been read, so that it
// does not make each later start read all 7.7 MB again.
let FOUND = false;
const lost = () => Object.keys(ST.cards).filter(id => isO(id) && ST.cards[id].s && !ORC[id]);
async function find() {
  const gone = new Set(Array.isArray(S.orGone) ? S.orGone : []);
  if (FOUND || !(S.orRev && S.srs) || !lost().some(id => !gone.has(id))) return; FOUND = true;
  BUSY++; try { for (let i = 0; i < IX.chunks.length; i++) if (!CH[i]) await loadChunk(i); } finally { BUSY--; }
  if (IX.chunks.every((c, i) => CH[i])) { S.orGone = lost(); save(); }
  noteUsed(); paint();
}
// Bring what is on screen up to date after words have arrived: the deck sheet's total in place, and the screen under any
// sheet as well (a sheet that is sliding shut, or one that does not redraw the screen when it closes, would leave it stale).
function paint(early) {
  if (!SRC.or) return;
  const t = $('#orTotal'); if (t && sheetOpen() && !$('#sheet').classList.contains('out')) t.innerHTML = totalLine();
  if (SES) return;
  const c = $('#v-cards'), h = $('#v-home'), p = $('#v-stats');
  if (c && !c.hidden) { if (!early) orRows(); } else if ((h && !h.hidden) || (p && !p.hidden && !early)) hooks.refresh();
}
// Words that are in the course already: its vocabulary as printed, the headword of each entry («звезда́ (pl. звёзды)» is
// звезда), and its verbs. The user's own cards count too. Every word of an entry that teaches two («наве́рно / наве́рное»,
// «нуль, ноль») counts, not only the first.
let CK = null, CKN = -1;
function courseKeys() {
  if (CK && CKN === cardVersion) return CK; CK = new Set(); CKN = cardVersion;
  for (const c of Object.values(CARDS)) { if (c.t === 'v') { CK.add(c.key); for (const p of plain(c.ru).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').split(/\s*(?:\/|,|;|–| - )\s*/)) { const h = norm(headword(p)); if (h) CK.add(h); } } else if (c.t === 'c') CK.add(norm(c.inf)); }
  return CK;
}
// The deck: the loaded words that the switches allow, most common first. It is rebuilt only when the choice, the loaded
// files or the user's own cards change; every card of the current deck carries its stamp (dk) and its place (di).
let GEN = 0, DECK = [], DKEY = '', SKIPPED = 0, BN = [];
function deck() {
  if (!IX) return [];
  const key = [S.orBands, S.orCats, S.orLevels, S.orSkip ? cardVersion : -1, NL].join('|'); if (key === DKEY) return DECK;
  const B = onIn('orBands', 'bands'), C = onIn('orCats', 'cats'), L = onIn('orLevels', 'levels'), ck = S.orSkip ? courseKeys() : null, out = [], bn = IX.bands.map(() => 0); let skipped = 0; GEN++;
  for (const a of CH) if (a) for (const c of a) {
    const r = c.o; if (!B[c.b] || !C[r[4]] || !L[r[5]]) continue;
    if (ck && ck.has(c.key)) { skipped++; continue; }
    c.dk = GEN; c.di = out.length; out.push(c); bn[c.b]++;
  }
  DKEY = key; DECK = out; SKIPPED = skipped; BN = bn; GLOSS.clear(); return out;
}
let ALL = [], ALLN = -1;
const allLoaded = () => { if (ALLN !== NL) { ALL = []; for (const a of CH) if (a) for (const c of a) ALL.push(c); ALLN = NL; } return ALL; };
const started = () => { const out = []; for (const id in ST.cards) { if (!isO(id)) continue; const c = ORC[id]; if (c && !ST.cards[id].su) out.push(c); } return out; };
// Remember which files hold words that have been started, so that their reviews come back after the choice has moved on.
// A new word put first in today's new words ('Due today' on its card sheet sets nx, srs.js reschedule) counts for today.
function noteUsed() {
  if (!IX) return; const u = new Set(used()), n = u.size, t0 = dstart();
  for (const id in ST.cards) { if (!isO(id) || !(ST.cards[id].s || ST.cards[id].nx >= t0)) continue; const c = ORC[id]; if (c) u.add(c.ch); }
  if (u.size !== n) { S.orUsed = [...u].sort((a, b) => a - b); save(); }
}

// ---------------------------------------------------------------- what the rest of the app asks for (SRC.or)
// Today's queue, as srs.js builds it for the course, without walking the whole deck: started words come from the progress
// records, new words from the front of the deck (most common first, whatever the course's own order is). A new word asked
// for today on its card sheet (nx, as srs.js does for the course) comes first, from the deck or not.
function queue(now, L) {
  const d = deck(), t0 = dstart(now), learn = [], other = S.orRev && S.srs, asked = []; let rev = [], nextDue = Infinity, taken = 0, extra = 0;
  for (const id in ST.cards) {
    if (!isO(id)) continue; const c = ORC[id]; if (!c) continue; const s = ST.cards[id], mine = c.dk === GEN;
    if (mine && (s.s || s.su)) taken++;
    if (!s.s && !s.su && s.nx >= t0) { asked.push(c); if (!mine) extra++; }
    if (!s.s || s.su || !(mine || other)) continue;
    if (!S.srs) { if (s.s !== 2) learn.push(c); }
    else if (s.s === 2) { if (dstart(s.d) <= t0) rev.push(c); }
    else if (s.d <= now) learn.push(c);
    else nextDue = Math.min(nextDue, s.d);
  }
  if (S.revOrder === 'random') rev = shuffle(rev); else if (S.revOrder === 'hard') rev.sort((a, b) => hardness(b) - hardness(a)); else rev.sort((a, b) => ST.cards[a.id].d - ST.cards[b.id].d);
  // The day's limits count Dictionary words only (session.js keeps them apart), so the course and the Dictionary do not use up each other's
  const revCap = S.srs ? Math.max(0, S.revPerDay - (+L.orv || 0)) : 1e9, newCap = S.srs ? Math.max(0, S.newPerDay + (+L.oxn || 0) - (+L.onw || 0)) : 1e9, nw = [];
  for (const c of asked) if (nw.length < newCap) nw.push(c);
  for (let i = 0; i < d.length && nw.length < newCap; i++) { const s = ST.cards[d[i].id]; if (!s || (!s.s && !s.su && !(s.nx >= t0))) nw.push(d[i]); }
  return { learn, nextDue, rev: rev.slice(0, revCap), nw, revAll: rev.length, newAll: Math.max(0, d.length - taken) + extra };
}
// Wrong choices for a question come from words about as common as the ones being asked, a few hundred at most:
// the study modes look through this list for every question.
function pool(q, old) {
  const mine=[];
  for (const c of q) {
    if (c?.n===OR_N && ORC[c.id]) mine.push(c);
    if (mine.length===400) break;
  }
  if (!mine.length) return old; // A course lesson keeps its own pool.
  const d = deck(), out = new Set(mine); let lo = Infinity, hi = -1;
  for (const c of mine) if (c.dk === GEN) { lo = Math.min(lo, c.di); hi = Math.max(hi, c.di); }
  if (hi < 0) { lo = 0; hi = 0; } lo = Math.max(0, lo - 150); hi = Math.min(d.length - 1, hi + 150); const span = hi - lo + 1;
  if (span <= 400) for (let i = lo; i <= hi; i++) out.add(d[i]); else for (let k = 0; k < 1600 && out.size < mine.length + 400; k++) out.add(d[lo + rnd(span)]);
  return [...out];
}
// Typing the Russian: the aspect partner of a verb, or another word of the deck with exactly the same meaning, is right too.
const GLOSS = new Map();
function syn(c) {
  const out = []; if (!c.o) return out;
  if (c.o[7]) for (const w of c.o[7].split(', ')) out.push({ id: 'o~' + w, t: 'v', ru: w, en: c.en });
  // Only a typed answer which misses the expected Russian needs this
  // lookup. Cache the requested meanings rather than indexing every gloss
  // on first load. Changing the deck invalidates the cache in deck().
  const words=deck(), key=c.en.toLowerCase();
  let matches=GLOSS.get(key);
  if (!matches) {
    matches=words.filter(x=>x.en.length===c.en.length && x.en.toLowerCase()===key);
    GLOSS.set(key,matches);
  }
  for (const x of matches) if (x!==c && x.key!==c.key) out.push(x);
  return out;
}
// Words that match a search, best first: the word itself, then words that begin with it, then the rest, each most common first.
function search(q, cs) {
  const nq = norm(q).trim(); if (!nq) return cs; const a = [], b = [], c = [];
  if (/[а-я]/.test(nq)) { for (const x of cs) { const i = x.key.indexOf(nq); if (i >= 0) (x.key === nq ? a : i === 0 ? b : c).push(x); } }
  else {
    const safe = nq.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), any = new RegExp(safe, 'i'), word = new RegExp('(?:^|[^a-z])' + safe + '(?:$|[^a-z])', 'i');
    // A translation in its own right (including a synonym or infinitive)
    // outranks a mention in a longer gloss, e.g. "home" finds дом first.
    const meaning = new RegExp('(?:^|[,;] )(?:to )?' + safe + '(?=[,;]|$)', 'i');
    for (const x of cs) if (any.test(x.alt)) (meaning.test(x.alt) ? a : word.test(x.alt) ? b : c).push(x);
  }
  return a.concat(b, c);
}
// Share files and in-flight requests with Dictionary mode. Reading the vault
// never attaches ORC to the course or changes the learner's word selection.
export const vaultReady = () => !!IX && NL === IX.total;
export const vaultMatches = q => search(q, allLoaded());
export const vaultWord = id => ORC[id];
export async function loadVault(current, progress) {
  try { await loadIndex(); } catch { return false; }
  for (let i = 0; i < IX.chunks.length && current(); i++) {
    if (CH[i]) continue;
    progress?.(NL, IX.total);
    await loadChunk(i);
  }
  return vaultReady();
}
// A partial Fisher–Yates draw gives the same uniform order as a full
// shuffle. Check only as many words as a short round needs. A miss stays
// first only if the word still belongs to the deck and passes all filters.
function drawRound(size, accept, misses) {
  const words=deck(), selected=[];
  const priority=new Set(misses || []);
  for (const id of shuffle([...priority])) {
    const c=ORC[id];
    if (c && c.dk===GEN && accept(c)) selected.push(c);
    if (selected.length>=size) return selected;
  }
  const pool=words.slice();
  while (pool.length && selected.length<size) {
    const i=rnd(pool.length), c=pool[i];
    pool[i]=pool[pool.length-1]; pool.pop();
    if (!priority.has(c.id) && accept(c)) selected.push(c);
  }
  return selected;
}
const HOOK = {
  deck(sel, opts) { if (sel && sel.types && !sel.types.v) return []; const d = deck(); return opts && opts.filter ? d.filter(opts.filter) : d; },      // the cached list itself: callers only read it
  queue, pool, syn, started, drawRound,
  has: id => isO(id) && !!ORC[id],
  find: vaultMatches,  // The search drawer formats only the visible page.
  all() { const out = []; for (const id in ST.cards) if (isO(id)) out.push({ id }); return out; },      // enough for counting by status
  total: () => IX.total,
};
function attach() { Object.setPrototypeOf(CARDS, ORC); SRC.or = HOOK; DKEY = ''; }
function leave() { if (!SRC.or) return; noteUsed(); Object.setPrototypeOf(CARDS, Object.prototype); SRC.or = null; RUN++; }
async function enter() { try { await loadIndex(); } catch (e) { return false; } attach(); return true; }
// True while the Dictionary is the deck. Settings can be replaced under the app (a backup, "restore defaults"): follow them.
export function orOn() { if (SRC.or && S.src !== 'or') leave(); return !!SRC.or; }
// The course's "only include" filter is not the Dictionary's: it is put aside while the Dictionary is on.
function setSrc(v) { if (v === 'or') { if (S.src !== 'or') { S.orSt = S.status; S.status = 'all'; } S.src = 'or'; } else { if (S.src === 'or') { S.status = S.orSt || 'all'; S.orSt = ''; } S.src = 'course'; } save(); }
function resync() {
  // An import may switch a course profile to the Dictionary. Track the
  // index load as part of the same request as the selected word chunks.
  if (S.src === 'or' && !SRC.or) LAST=enter().then(ok=>{
    if (S.src!=='or') { leave(); return; }
    if (!ok) { setSrc('course'); hooks.refresh(); return; }
    const pending=ensure(); hooks.refresh(); return pending;
  });
  else if (S.src !== 'or') leave();
  else { DKEY = ''; ensure(); }
}

// ---------------------------------------------------------------- hooks wired into main.js
export async function orBoot() {
  const base = hooks.openDeck; hooks.openDeck = () => orOn() ? openDeck() : base();      // "no cards for this mode" leads to the deck of the mode that is on
  if (S.src !== 'or') return;
  if (!(await enter())) { setSrc('course'); return; }
  const need = needSel().concat(needed()); if (need.length) await loadChunk(need[0]);      // the first screen waits for the commonest words of the deck only
  ensure();
}
export const orExport = () => { noteUsed(); return { v: 1, used: used() }; };
export function orImport(j, replace) {
  if (j && Array.isArray(j.used)) S.orUsed = [...new Set([...(replace ? [] : used()), ...j.used.filter(i => Number.isInteger(i) && i >= 0)])].sort((a, b) => a - b);
  resync();
}
export function orReset() { if (!Object.keys(ST.cards).some(isO)) { S.orUsed = []; S.orGone = []; } resync(); }
try { window.addEventListener('rc-closed', noteUsed); } catch (e) { }
// A word scheduled from its card sheet outside the chosen bands must come back after the app is closed: its file is noted then.
try { const keep = () => { noteUsed(); flush(); }; document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); }); window.addEventListener('pagehide', keep); } catch (e) { }

// ---------------------------------------------------------------- Study screen
function deckTitle() {
  const b = IX.bands, on = onIn('orBands', 'bands').map((x, i) => x ? i : -1).filter(i => i >= 0);
  if (!on.length || !orCount()) return 'No words chosen'; const lo = on[0], hi = on[on.length - 1];
  if (on.length === b.length) return 'The whole dictionary';
  if (hi - lo + 1 !== on.length) return on.length + ' frequency bands';
  return !lo ? 'Top ' + fmtN(b[hi][3]) : hi === b.length - 1 ? 'Words past ' + fmtN(b[lo][2] - 1) : 'Words ' + fmtN(b[lo][2]) + ' to ' + fmtN(b[hi][3]);
}
function deckSub(n) {
  const C = onIn('orCats', 'cats'), L = onIn('orLevels', 'levels'), cn = C.filter(Boolean).length, ln = L.filter(Boolean).length, part = IX.cats.findIndex(c => c[0] === 'part');
  const kinds = cn === C.length ? 'Every kind of word' : cn === C.length - 1 && !C[part] ? 'Every kind but participles' : cn <= 2 ? IX.cats.filter((c, i) => C[i]).map(c => c[1]).join(', ') : cn + ' kinds of word';
  const lv = ln === L.length ? '' : ln <= 3 ? IX.levels.filter((x, i) => L[i]).map(x => x[0] === 'none' ? 'no level' : x[0]).join(', ') : ln + ' levels';
  return [kinds, lv, fmtN(n) + (n === 1 ? ' word' : ' words')].filter(Boolean).join(' · ');
}
// Course | Dictionary, on the Study screen of both.
export const orSwitch = () => { const on = orOn(); return `<div class="seg orsrc" role="group" aria-label="What to study"><button class="${on ? '' : 'on'}" data-act="orSrc" data-v="course" aria-pressed="${!on}">Course</button><button class="${on ? 'on' : ''}" data-act="orSrc" data-v="or" aria-pressed="${on}">Dictionary</button></div>`; };
// Trainers that need the course's own tables and sentences stay in Course mode.
const NO_DRILL = new Set(['cases', 'agree', 'verbs', 'past', 'pairs', 'cloze', 'build', 'dictation']);
// Progress by frequency band, in place of the course's progress by lesson.
function bandRows(pctOnly) {
  const d = deck(), by = IX.bands.map(() => ({ new: 0, learning: 0, young: 0, mature: 0, prior: 0, susp: 0 }));
  for (const id in ST.cards) { if (!isO(id)) continue; const c = ORC[id]; if (c && c.dk === GEN) by[c.b][stat(id)]++; }
  return d.length ? IX.bands.map((b, i) => { const n = BN[i], o = by[i]; return n ? `<div class="lprow"><b>${i + 1}</b><div>${esc(b[1])}<div class="seg3"><i class="m" style="width:${o.mature / n * 100}%"></i><i class="y" style="width:${o.young / n * 100}%"></i><i class="l" style="width:${o.learning / n * 100}%"></i></div></div><small>${pctOnly ? Math.round((o.mature + o.young) / n * 100) + '%' : fmtN(o.mature + o.young) + '/' + fmtN(n)}</small></div>` : ''; }).join('') : '';
}
let WOD = { id: null, open: false };
// The Study screen while the Dictionary is the deck. It follows renderHome (views.js) panel by panel; what belongs to the
// course alone (Today, exam countdowns, the mistake and exam links, lesson progress, eight trainers) is left out.
export function orHome() {
  const el = $('#v-home'), L = logDay(), st = streak(), rk = rankOf(META.xp), R = RANKS[rk], nx = RANKS[rk + 1], d = deck(), q = reviewQueue(), due = q.learn.length + q.rev.length, nw = q.nw.length, tot = due + nw, C = 2 * Math.PI * 42, h = new Date().getHours();
  const hello = h >= 4 && h < 12 ? 'До́брое у́тро!' : h >= 12 && h < 17 ? 'До́брый день!' : h >= 17 ? 'До́брый ве́чер!' : 'Здра́вствуйте!';      // as the course's Study screen greets (views.js)
  const choose = `<button class="btn w" data-act="orDeck">Choose words</button>`, anyway = `<button class="btn g" data-act="start" data-m="cards">Practice anyway</button>`;
  let hd, sub, cta; const miss = needSel().filter(i => !CH[i]), wait = pending(miss);
  // Words of the choice whose file could not be read (offline before it was saved): the deck row says how many are not here.
  const gap = !wait && miss.length ? Math.max(0, orCount() - d.length - SKIPPED) : 0;
  if (!d.length && !due) {
    if (!orCount()) { hd = 'Choose your words'; sub = 'Nothing is switched on in the Dictionary deck.'; cta = choose; }
    else if (wait) { hd = 'Opening the dictionary'; sub = 'Loading…'; cta = ''; }
    else if (miss.length) { hd = 'Not saved here yet'; sub = 'These words are kept on this device the next time the app is opened online.'; cta = `<button class="btn w" data-act="orRetry">Try again</button>`; }
    else { hd = 'Nothing new here'; sub = 'Every word of this choice is in your course already.'; cta = choose; }
  }
  else if (tot) { hd = fmtN(tot) + ' card' + (tot > 1 ? 's' : '') + ' ready'; sub = S.srs ? `${fmtN(due)} to review · ${fmtN(nw)} new` : `${fmtN(tot)} still to learn in this deck`; cta = `<button class="btn w" data-act="start" data-m="review">${ic('play', 'fill')}${S.srs ? 'Start review' : 'Study now'}</button>`;
    if (S.srs && q.revAll > q.rev.length) sub += ` · ${fmtN(q.revAll)} due in all, about ${plural(Math.ceil(q.revAll / Math.max(1, S.revPerDay)), 'day')} at ${fmtN(S.revPerDay)} a day`; }      // the daily cap hides a backlog; say how big it is
  else { hd = 'All caught up'; sub = S.srs ? (q.newAll ? 'Reviews are done. More new words unlock tomorrow.' : 'Nothing is due right now.') : 'You know every word in this deck.'; cta = (S.srs && q.newAll ? `<button class="btn w" data-act="orMoreNew">Learn 10 more</button>` : '') + (S.srs && q.newAll ? anyway : anyway.replace('btn g', 'btn w')); }
  window.dispatchEvent(new CustomEvent('rc-next-due', { detail: q.nextDue }));
  // While learning steps wait, the day's new words can still be raised: a session that has just ended lands here.
  if (Number.isFinite(q.nextDue)) {
    const nd = new Date(q.nextDue), today = dkey(q.nextDue) === dkey(), when = (today ? '' : nd.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ', ') + nd.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (!tot) { hd = 'A short break'; cta = (S.srs && q.newAll ? `<button class="btn g" data-act="orMoreNew">Learn 10 more</button>` : '') + anyway; }
    sub = (tot ? sub + ' · ' : '') + 'Next repeat ' + (today ? 'at ' : 'on ') + when;
  }
  let wod = null; if (d.length) { let x = 0; for (const ch of dkey()) x = (x * 31 + ch.charCodeAt(0)) >>> 0; wod = d[x % d.length]; if (WOD.id !== wod.id) WOD = { id: wod.id, open: false }; }
  const rows = S.homeProg ? bandRows() : '', quests = S.quests ? todayQuests() : [], th = currentTheme(), drills = DRILLS.filter(m => !NO_DRILL.has(m[0]));
  el.innerHTML = `<div class="top"><h1 class="ru">Русский<small class="ru">${ruH(hello)}</small></h1><button class="ibtn" data-act="globalSearch" aria-label="Search">${ic('search')}</button><button class="ibtn" data-act="themes" aria-label="Themes">${ic('palette')}</button><button class="pill fire${L.n ? '' : ' off'}" data-act="tab" data-v="stats" aria-label="${st}-day streak">${ic('flame', 'fill')}${st}</button></div>
  <section class="hero"><div class="hgrid"><div><h2>${hd}</h2><p class="sub">${sub}</p><div id="home-offline"><i aria-hidden="true"></i><span role="status" aria-atomic="true"></span><b></b></div></div><div class="ring"><svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="42"/><circle class="fg" id="hring" cx="50" cy="50" r="42" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg><b><span>${L.n}<small>of ${S.goal} today</small></span></b></div></div>${cta ? `<div class="cta">${cta}</div>` : ''}</section>
  <div class="study-tools"><button class="chip" data-act="focusMode" aria-pressed="${!!S.focusMode}">${ic(S.focusMode ? 'check' : 'eye')}${S.focusMode ? 'Focus on' : 'Focus'}</button></div>
  ${S.xp ? `<button class="panel xp" data-act="tab" data-v="stats" style="margin-top:12px"><span class="chev">${insignia(rk)}</span><div style="flex:1;min-width:0"><div class="rk ru">${ruH(R[0])}<small>${R[1]} · ${fmtN(META.xp)} XP${nx ? ' · ' + fmtN(nx[2] - META.xp) + ' to ' + nx[1].toLowerCase() : ''}</small></div><div class="bar" style="margin-top:7px"><i style="width:${nx ? clamp((META.xp - R[2]) / (nx[2] - R[2]) * 100, 2, 100) : 100}%"></i></div></div></button>` : ''}
  ${quests.length && S.homeQuests ? `<h2 class="sec"><span>Today’s orders</span><span style="flex:none;text-transform:none;letter-spacing:0;font-weight:600">${quests.filter(x => x.done).length} of 3</span></h2><div class="panel">${quests.map(x => `<div class="quest${x.done ? ' done' : ''}"><i>${ic(x.done ? 'check' : x.icon)}</i><div><b>${esc(x.label)}</b><div class="bar"><i style="width:${x.prog / x.goal * 100}%"></i></div></div><em>${x.done ? '+30 XP' : x.prog + '/' + x.goal}</em></div>`).join('')}</div>` : ''}
  <h2 class="sec"><span>Your deck</span><button data-act="orDeck">Change</button></h2>
  ${orSwitch()}
  <button class="panel deckrow" data-act="orDeck"><div><b>${esc(deckTitle())}</b><small>${esc(deckSub(d.length))}${BUSY ? ' · loading…' : gap ? ' · ' + fmtN(gap) + ' not on this device yet' : ''}${SKIPPED ? ' · ' + fmtN(SKIPPED) + ' already in your course left out' : ''}</small></div>${ic('sliders')}</button>
  <p class="note">Today’s plan, exam prep, lesson progress and the verb, case and sentence trainers use the course’s own lessons and tables. They are in Course.</p>
  ${S.homeModes || S.homeTrainers ? `<h2 class="sec"><span>Practice</span><button data-act="custom">Custom study</button></h2>${S.homeModes && S.homeTrainers ? `<div class="seg" style="margin-bottom:10px"><button class="${S.homeTab !== 'drills' ? 'on' : ''}" data-act="homeTab" data-v="modes">Study modes</button><button class="${S.homeTab === 'drills' ? 'on' : ''}" data-act="homeTab" data-v="drills">Trainers</button></div>` : ''}
  ${S.homeModes && (S.homeTab !== 'drills' || !S.homeTrainers) ? `<div class="modes">${MODE_INFO.map(m => { let t = m[2]; if (m[0] === 'match' && META.best['m' + S.matchPairs] != null) t = 'Best ' + fmtSec(META.best['m' + S.matchPairs]); if (m[0] === 'blitz' && META.best['b' + S.blitzSec]) t = 'High score ' + META.best['b' + S.blitzSec]; return `<button class="mode" data-act="start" data-m="${m[0]}"><i>${ic(m[3])}</i><b>${m[1]}</b><small>${t}</small></button>`; }).join('')}</div>` : `<div class="modes three">${drills.map(m => `<button class="mode" data-act="start" data-m="${m[0]}"><i>${ic(m[3])}</i><b>${m[1]}</b><small>${m[2]}</small></button>`).join('')}</div>`}` : ''}
  ${wod && S.homeWod ? `<h2 class="sec"><span>Word of the day</span></h2><button class="panel wod" data-act="orWod"><div><div class="w ru">${ruH(wod.ru)}</div><div class="m">${WOD.open ? esc(wod.en) : 'Tap to see what it means'}</div></div><span class="ibtn ghost">${ic('speaker')}</span></button>` : ''}
  ${rows ? `<h2 class="sec"><span>Dictionary progress</span><button data-act="tab" data-v="stats">Progress</button></h2><div class="panel lp">${rows}</div>` : ''}
  <button class="chip" data-act="gaze" style="display:flex;margin:22px auto 0;opacity:.9">${ic('eye')}${esc(th.name)} · ${esc(th.artist)}${th.year ? ', ' + th.year : ''}</button>`;
  paintOffline();      // the offline indicator in the hero, as on the course's Study screen
  requestAnimationFrame(() => requestAnimationFrame(() => { const r = $('#hring'); if (r) r.style.strokeDashoffset = C * (1 - clamp(L.n / S.goal, 0, 1)); }));
}
// Custom study, on the Dictionary's words. Cramming a lesson is the course's; previewing is done here (the course's way
// of removing repeats would take minutes over a deck this size).
export function orCustomSheet() {
  const n = k => customQueue(k).length;
  sheet(`${sheetHead('Custom study')}<p class="note" style="margin:-6px 4px 12px">Extra sessions outside the daily queue, on Dictionary words. Answers here do not push due cards further away unless you get them wrong.</p>
  <div class="grp">
   <button class="row" data-act="cstudy" data-q="forgot"><i class="lead">${ic('undo')}</i><span>Forgotten today<small>${plural(n('forgot'), 'card')} you missed</small></span>${ic('next')}</button>
   <button class="row" data-act="cstudy" data-q="today"><i class="lead">${ic('repeat')}</i><span>Everything from today<small>${n('today')} cards, once more</small></span>${ic('next')}</button>
   <button class="row" data-act="cstudy" data-q="ahead"><i class="lead">${ic('calendar')}</i><span>Review ahead<small>${plural(n('ahead'), 'card')} due in the next two days</small></span>${ic('next')}</button>
   <button class="row" data-act="cstudy" data-q="weak"><i class="lead">${ic('target')}</i><span>Weakest memories<small>The 30 cards you are most likely to have forgotten</small></span>${ic('next')}</button>
   <button class="row" data-act="cstudy" data-q="leech"><i class="lead">${ic('flag')}</i><span>Trouble cards<small>${plural(n('leech'), 'card')} with three or more lapses</small></span>${ic('next')}</button>
   <button class="row" data-act="cstudy" data-q="starred"><i class="lead">${ic('star')}</i><span>Starred<small>${n('starred')} cards</small></span>${ic('next')}</button>
   <button class="row" data-act="orPreview"><i class="lead">${ic('eye')}</i><span>Preview new words<small>Look through the next 30 without scheduling them</small></span>${ic('next')}</button>
  </div>`);
}

// ---------------------------------------------------------------- the deck sheet
// Files of the choice that are not read yet are "loading" until a read has actually failed: a choice that has just been made
// must not flash the offline message while its files are still on the way.
const pending = miss => miss.length && (BUSY || !miss.some(i => FAILED.has(i)));
function totalLine() {
  const n = orCount(), miss = needSel().filter(i => !CH[i]), d = deck();
  if (!n) return 'No words chosen';
  if (pending(miss)) return fmtN(n) + ' words · Loading…';
  if (miss.length) return `${fmtN(d.length)} of ${fmtN(n)} words are ready. The others are kept on this device the next time the app is opened online. <button data-act="orRetry">Try again</button>`;
  return fmtN(d.length) + (d.length === 1 ? ' word chosen' : ' words chosen') + (SKIPPED ? ' · ' + fmtN(SKIPPED) + ' already in your course left out' : '');
}
// The words one switch holds within what the other two groups allow: what it adds when it is turned on, or takes away when off.
function chipN(list, j) {
  const B = onIn('orBands', 'bands'), C = onIn('orCats', 'cats'), L = onIn('orLevels', 'levels'); let n = 0;
  IX.grid.forEach((g, c) => { if (list === 'cats' ? c === j : C[c]) g.forEach((row, b) => { if (list === 'bands' ? b === j : B[b]) row.forEach((x, l) => { if (list === 'levels' ? l === j : L[l]) n += x; }); }); });
  return n;
}
function deckHtml() {
  const group = (k, list, name) => { const on = onIn(k, list), all = on.every(Boolean); return `<div class="mod"><span>${name}</span><button data-act="orAllOf" data-g="${k}" data-l="${list}">${all ? 'Clear' : 'All'}</button></div><div class="quick">${IX[list].map((x, i) => `<button class="chip orchip${on[i] ? ' on' : ''}" data-act="orTog" data-g="${k}" data-v="${esc(x[0])}" aria-pressed="${on[i]}">${esc(list === 'levels' ? (x[0] === 'none' ? 'No level' : x[0]) : x[1])}<small>${fmtN(chipN(list, i))}</small></button>`).join('')}</div>`; };
  return `${sheetHead('Dictionary deck', 'Done')}<p class="note ortotal" id="orTotal" style="margin:-6px 4px 10px">${totalLine()}</p>
  <div class="quick"><button class="chip" data-act="orQuick" data-q="1000">Top 1,000</button><button class="chip" data-act="orQuick" data-q="5000">Top 5,000</button><button class="chip" data-act="orQuick" data-q="all">Everything</button></div>
  ${group('orBands', 'bands', 'How common')}${group('orCats', 'cats', 'Kind of word')}${group('orLevels', 'levels', 'Level')}
  <div class="mod">Your course</div><div class="grp"><button class="row${S.orSkip ? ' on' : ''}" data-act="orSkip" role="switch" aria-checked="${!!S.orSkip}"><span>Leave out words that are already in my course<small>A word your lessons or your own cards teach is not asked twice</small></span><i class="sw"></i></button></div>
  <div class="mod">Review</div><div class="grp">${tog('orRev', 'Keep reviewing words I switch off', 'Words you have started still come up when they are due. New words only come from what is switched on')}</div>
  <p class="note">${fmtN(IX.total)} words in order of how often they are used, from OpenRussian.org (CC BY-SA 4.0). New words arrive most common first. The number on a switch counts its words within the rest of your choice. “No level” means the word has no CEFR level in that list: most rarer words have none.</p>`;
}
function openDeck() { if (!IX) return; sheet(deckHtml(), () => { noteUsed(); save(); ensure(); hooks.refresh(); }); ensure(); }
function deckUpd() { save(); ensure(); if ($('#orTotal')) sheetUpdate(deckHtml()); }

// ---------------------------------------------------------------- Cards tab
const OB = { q: '', scope: 'deck', cat: 'all', status: 'all', sort: 'freq', limit: 60 };
const SORTS = [['freq', 'Most common first'], ['az', 'А → Я'], ['due', 'Due soonest'], ['hard', 'Most lapses'], ['recall', 'Weakest recall'], ['new', 'Recently studied']];
// Alphabetical browsing usually needs only 60 of nearly 90,000 entries.
// Sort just the first letters needed for this page. Never mutate the
// shared frequency list, and preserve frequency order for ties.
const bySpelling = (a,b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
export function alphabeticalPage(words, limit=words.length) {
  if (limit<=0) return [];
  if (words.length < 3000 || limit >= words.length / 2)
    return words.slice().sort(bySpelling).slice(0,limit);
  const letters = new Map();
  for (const c of words) {
    const initial=c.key.charAt(0);
    let bucket=letters.get(initial);
    if (!bucket) letters.set(initial,bucket=[]);
    bucket.push(c);
  }
  const page=[];
  for (const initial of [...letters.keys()].sort()) {
    for (const c of letters.get(initial).sort(bySpelling)) {
      page.push(c);
      if (page.length === limit) return page;
    }
  }
  return page;
}
// Only cards with a record can differ in these orders: they are sorted and put ahead of the rest, which stay most common first.
function sorted(cs,limit=cs.length) {
  const st = c => ST.cards[c.id], front = (has, cmp) => { const a = [], b = []; for (const c of cs) (has(c) ? a : b).push(c); return a.sort(cmp).concat(b); };
  if (OB.sort === 'az') return alphabeticalPage(cs,limit);
  if (OB.sort === 'due') return front(c => st(c)?.s, (a, b) => st(a).d - st(b).d);
  if (OB.sort === 'hard') return front(c => st(c)?.l > 0, (a, b) => st(b).l - st(a).l);
  if (OB.sort === 'recall') return front(c => recallNow(c.id) != null, (a, b) => recallNow(a.id) - recallNow(b.id));
  if (OB.sort === 'new') return front(c => st(c)?.t > 0, (a, b) => st(b).t - st(a).t);
  return cs;
}
function obList(scope = OB.scope) {
  let cs = scope === 'all' ? allLoaded() : deck();
  if (OB.cat !== 'all') { const ci = IX.cats.findIndex(c => c[0] === OB.cat); cs = cs.filter(c => c.o[4] === ci); }
  if (OB.status !== 'all') cs = cs.filter(c => matchStatus(c.id, OB.status));
  if (OB.q.trim()) cs = search(OB.q, cs);
  return cs;
}
const orow = c => { const s = ST.cards[c.id]; return `<button class="crow" data-act="card" data-id="${esc(c.id)}"><i class="dot ${stat(c.id)}"></i><span><b class="ru">${ruH(c.ru)}</b><small>${esc(c.en)}</small></span><span class="tg">${s && s.st ? ic('star') : ''}#${fmtN(c.o[1])}</span></button>`; };
let searchRequest=0, fullSearch=null;
function matches() {
  let cs = obList();
  const fallback = !cs.length && !!OB.q.trim() && OB.scope !== 'all';
  if (fallback) cs = obList('all');
  return {cs, wide: fallback && cs.length > 0};
}
export function orRows() {
  const el = $('#orlist'); if (!el || !IX) return;
  const {cs, wide} = matches();
  const cnt = $('#orcount'); if (cnt) cnt.textContent = fmtN(cs.length) + (cs.length === 1 ? ' word' : ' words') + (wide ? ' · from every loaded word' : '') + (BUSY ? ' · loading…' : '');
  // The whole dictionary is offered while a search looks through less than all of it: words not read yet, or only the deck.
  // With every word read, an empty list has already looked through all of them (above), so there is nothing wider to offer.
  const loading=fullSearch && fullSearch.field===$('#orq') && fullSearch.id===searchRequest;
  const rest = IX.total - NL, wider = !!OB.q.trim() && (rest > 0 || (OB.scope !== 'all' && !wide && cs.length > 0 && deck().length < NL));
  el.innerHTML = (cs.length ? `<div class="grp">${sorted(cs,OB.limit).slice(0, OB.limit).map(orow).join('')}</div>${cs.length > OB.limit ? `<button class="btn s full" style="margin-top:10px" data-act="orMore">Show more (${fmtN(cs.length - OB.limit)} left)</button>` : ''}`
    : `<div class="empty"><h2>No words match</h2><p>${OB.q.trim() ? (wider ? 'Try another spelling, or search the whole dictionary.' : 'Try another spelling.') : 'Try a different filter, or switch more words on in the deck.'}</p></div>`)
    + (wider ? `<button class="btn s full" style="margin-top:10px" data-act="orAll" id="orAllBtn"${loading?' disabled':''}>${loading?'Loading…':'Search the whole dictionary'}</button><p class="note">${rest > 0 ? `Reads the other ${fmtN(rest)} words from this device and looks through them too.` : 'Looks through every word of the dictionary, not only your deck.'}</p>` : '');
}
const lazyRows = debounce(orRows, 140);
const selH = (id, label, v, opts) => `<select class="inp" id="${id}" aria-label="${label}">${opts.map(o => `<option value="${esc(o[0])}"${String(v) === String(o[0]) ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
// The Cards tab while the Dictionary is the deck: the chosen words a page at a time, most common first.
export function orCards(sections = '') {
  const el = $('#v-cards');
  el.innerHTML = `<div class="top"><h1 class="ru">Cards<small id="orcount"></small></h1><button class="ibtn" data-act="orBulk" aria-label="Actions for these words">${ic('more')}</button></div>
  ${sections}
  <div class="search">${ic('search')}<input class="inp" id="orq" type="search" placeholder="Search Russian or English" value="${esc(OB.q)}" ${tinAttr}></div>
  <div class="filters">${selH('orScope', 'Which words', OB.scope, [['deck', 'My words'], ['all', 'Every loaded word']])}${selH('orCat', 'Kind of word', OB.cat, [['all', 'All kinds'], ...IX.cats.map(c => [c[0], c[0] === 'other' ? 'Other words' : c[1]])])}${selH('orStat', 'Status', OB.status, [...STATUS, ['susp', 'Suspended']].map(s => [s[0], s[0] === 'all' ? 'Any status' : s[1]]))}</div>
  <div class="scroll" style="margin-bottom:10px">${SORTS.map(s => `<button class="chip${OB.sort === s[0] ? ' on' : ''}" data-act="orSort" data-v="${s[0]}">${s[1]}</button>`).join('')}</div>
  <div class="legend" style="margin:0 2px 10px"><span><i style="background:color-mix(in srgb,var(--ink) 22%,transparent)"></i>New</span><span><i style="background:var(--learn)"></i>Learning</span><span><i style="background:var(--young)"></i>Short interval</span><span><i style="background:var(--good)"></i>Long interval</span><span><i class="dot prior"></i>Previously known</span><span>#  place by frequency</span></div><div id="orlist"></div>`; orRows();
}
try {
  document.addEventListener('input', e => { const t = e.target; if (t && t.id === 'orq') { searchRequest++; OB.q = t.value; OB.limit = 60; lazyRows(); } });
  document.addEventListener('change', e => { const t = e.target, k = t && { orScope: 'scope', orCat: 'cat', orStat: 'status' }[t.id]; if (k) { searchRequest++; OB[k] = t.value; OB.limit = 60; orRows(); } });
} catch (e) { }
// Writing a record for every word of a long list would fill the phone's storage: bulk changes stop at this many words.
const BULK_MAX = 5000;
function bulkSheet() {
  const {cs, wide} = matches(), n = cs.length;
  if (!n) return toast('No matching words', 'Change the filters or edit your search first.', 'info');
  const canAdd = n <= BULK_MAX;
  cardActions(cs, `${sheetHead(fmtN(n) + (n === 1 ? ' word shown' : ' words shown'))}
  ${wide ? '<p class="note">Matches include words outside your deck.</p>' : ''}
  ${canAdd ? '' : `<p class="note">Narrow the list to ${fmtN(BULK_MAX)} words or fewer to mark, star or suspend them.</p>`}
  <div class="grp" data-card-actions>
  <button class="row" data-act="orBulkDo" data-b="study"><i class="lead">${ic('play')}</i><span>Study these now<small>${n > 200 ? 'Opens the first 200 as flashcards' : 'Opens them as flashcards'}</small></span>${ic('next')}</button>
  <button class="row" data-act="orBulkDo" data-b="test"><i class="lead">${ic('clip')}</i><span>Test me on these<small>${plural(Math.min(n, S.testN), 'question')}</small></span>${ic('next')}</button>
  ${canAdd ? `<button class="row" data-act="orBulkDo" data-b="known" data-confirm="1"><i class="lead">${ic('check')}</i><span>Mark all as known<small>Reviews are spread over the coming weeks</small></span>${ic('next')}</button>
  <button class="row" data-act="orBulkDo" data-b="star"><i class="lead">${ic('star')}</i><span>Star all</span>${ic('next')}</button>
  <button class="row" data-act="orBulkDo" data-b="susp"><i class="lead">${ic('noeye')}</i><span>Suspend all<small>Suspended cards never come up</small></span>${ic('next')}</button>` : ''}
  <button class="row" data-act="orBulkDo" data-b="unstar"><i class="lead">${ic('star')}</i><span>Remove stars</span>${ic('next')}</button>
  <button class="row" data-act="orBulkDo" data-b="unsusp"><i class="lead">${ic('eye')}</i><span>Unsuspend all</span>${ic('next')}</button>
  <button class="row danger" data-act="orBulkDo" data-b="reset" data-confirm="1"><i class="lead">${ic('undo')}</i><span>Reset their progress<small>They become new cards again</small></span>${ic('next')}</button></div>
  <p class="note">To save the deck as text, use Settings → Offline and data → Export the current deck as text.</p>`, () => hooks.refresh());
}

// ---------------------------------------------------------------- one word (called from the card sheet in browse.js)
let KEYS = null;
const byWord = w => { if (!KEYS) { KEYS = new Map(); for (const c of allLoaded()) if (!KEYS.has(c.key)) KEYS.set(c.key, c); } return KEYS.get(norm(w)); };
export function orCardInfo(c, reference = false) {
  const r = c.o; if (!r || !IX) return ''; const cat = (IX.cats[r[4]] || [])[0], lv = (IX.levels[r[5]] || [])[0], x = r[6];
  const rows = [['Place by frequency', '#' + fmtN(r[1])], ['Level', !lv || lv === 'none' ? 'none given' : lv], ['Kind of word', KIND[cat] || 'Word']];
  if (cat === 'noun' && x) rows.push(['Gender', { m: 'masculine', f: 'feminine', n: 'neuter', c: 'common (he or she)' }[x] || x]);
  if (cat === 'verb' && x) rows.push(['Aspect', { i: 'imperfective', p: 'perfective', b: 'both' }[x] || x]);
  const partners = r[7] ? r[7].split(', ').map(w => { const p = byWord(w); return p ? `<button class="vlink ru" ${reference ? 'data-sact="vaultWord"' : 'data-act="card"'} data-id="${esc(p.id)}">${ruH(p.ru)}</button>` : `<span class="ru">${esc(w)}</span>`; }).join(' ') : '';
  const details = `<div class="mod">Dictionary</div><div class="panel"><div class="kv">${rows.map(x => `<span>${x[0]}</span><b>${esc(x[1])}</b>`).join('')}</div>${partners ? `<div class="cjh">Aspect partner</div><div class="orpart">${partners}</div>` : ''}</div>`;
  const meanings = `<div class="mod">Every meaning</div><div class="panel"><ol class="orsenses">${r[3].split('; ').map(s => `<li>${esc(s)}</li>`).join('')}</ol><p class="note" style="margin:10px 0 0">From OpenRussian.org, CC BY-SA 4.0.</p></div>`;
  return reference ? meanings + details : details + meanings;
}

// ---------------------------------------------------------------- statistics (called from stats.js)
export const orBandRows = () => IX && SRC.or ? bandRows(true) : '';

// ---------------------------------------------------------------- taps
let SWITCHING = false;
export const OR_ACT = {
  async orSrc(el) {
    // Never under an open session (the switch can still take keyboard focus there): its words would stop being cards, and the
    // rest of its answers would not be saved.
    const to = el.dataset.v === 'or'; if (to === orOn() || SWITCHING || SES) return; sfx('seg'); hap();
    if (el.closest && el.closest('#sheet')) closeSheets();      // switched from the deck drawer: the screen changes under it
    if (!to) { leave(); setSrc('course'); return hooks.refresh(); }
    SWITCHING = true; el.textContent = 'Opening…'; setSrc('or'); const ok = await enter(); SWITCHING = false;
    if (!ok) { setSrc('course'); toast('The dictionary is not on this device yet', 'Open the app online once and it is saved for good', 'info'); return hooks.refresh(); }
    Object.assign(OB, { q: '', scope: 'deck', cat: 'all', status: 'all', sort: 'freq', limit: 60 }); ensure(); hooks.refresh();
  },
  orDeck() { openDeck(); },
  orMoreNew() { const L = logDay(); L.oxn = (+L.oxn || 0) + 10; save(); startSession('review'); },      // the course's "Learn 10 more" raises the course's limit, this one the Dictionary's
  orTog(el) { const k = el.dataset.g, v = el.dataset.v, a = new Set(Array.isArray(S[k]) ? S[k] : []); a.has(v) ? a.delete(v) : a.add(v); S[k] = [...a]; sfx(a.has(v) ? 'on' : 'off'); hap(); deckUpd(); },
  orAllOf(el) { const k = el.dataset.g, all = IX[el.dataset.l].map(x => x[0]); S[k] = onIn(k, el.dataset.l).every(Boolean) ? [] : all; sfx('seg'); hap(); deckUpd(); },
  orQuick(el) {
    const q = el.dataset.q, top = +q; S.orBands = IX.bands.filter(b => q === 'all' || b[3] <= top).map(b => b[0]);
    S.orCats = IX.cats.map(c => c[0]).filter(c => q === 'all' || c !== 'part'); S.orLevels = IX.levels.map(l => l[0]); sfx('seg'); hap(); deckUpd();
  },
  orSkip() { S.orSkip = !S.orSkip; sfx(S.orSkip ? 'on' : 'off'); hap(); deckUpd(); },
  orRetry() { FAILED.clear(); sfx('tap'); const t = $('#orTotal'); if (t && sheetOpen()) t.textContent = fmtN(orCount()) + ' words · Loading…'; ensure(); },
  orWod() { const c = ORC[WOD.id]; if (!c) return; WOD.open = !WOD.open; speak(c.ru, { force: true, automatic: true }); hap(); const m = $('.wod .m'); if (m) m.textContent = WOD.open ? c.en : 'Tap to see what it means'; },
  orPreview() { const cs = []; for (const c of deck()) { const s = ST.cards[c.id]; if (!s || (!s.s && !s.su)) { cs.push(c); if (cs.length === 30) break; } } if (!cs.length) { toast('Nothing to study there', '', 'info'); sfx('err'); return; } closeSheets(); startSession('cards', cs, { noSrs: true }); },
  orSort(el) { OB.sort = el.dataset.v; OB.limit = 60; for (const b of document.querySelectorAll('[data-act=orSort]')) b.classList.toggle('on', b === el); sfx('seg'); hap(); orRows(); },
  orMore() { OB.limit += 100; orRows(); },
  async orAll(el) {
    if (el.disabled) return;
    const task = fullSearch = {id:++searchRequest,field:$('#orq')};
    // The list (and hence this button) can be redrawn for the same search.
    // The field survives that redraw, but is replaced on a new Cards view.
    const current=()=>SRC.or && task.id===searchRequest && task.field===$('#orq') && !$('#v-cards')?.hidden;
    el.disabled = true;
    el.textContent='Loading…';
    const count=$('#orcount');
    if (count && !count.textContent.includes('loading')) count.textContent+=' · loading…';
    const tick = setInterval(() => {
      const button=$('#orAllBtn');
      if (button && current()) button.textContent='Loading… ' + fmtN(NL) + ' of ' + fmtN(IX.total) + ' words';
    }, 200);
    FAILED.clear(); BUSY++;
    try {
      await loadVault(current);
    } finally { BUSY--; clearInterval(tick); if (fullSearch===task) fullSearch=null; }
    // Typing again or leaving this page wins over an older search.
    if (!current()) { if (SRC.or && !BUSY) paint(); return; }
    OB.scope = 'all'; OB.limit = 60; const s = $('#orScope'); if (s) s.value = 'all'; orRows();
    if (NL < IX.total) toast('Part of the dictionary is not on this device yet', 'It is saved the next time the app is opened online', 'info');
  },
  orBulk() { bulkSheet(); },
  orBulkDo(el) {
    const cs = bulkCards(el); if (!cs.length) return;
    const b = el.dataset.b, run = () => {
      if (b === 'study') { closeSheets(); return startSession('cards', sorted(cs, 200).slice(0, 200)); } if (b === 'test') { closeSheets(); return startSession('test', cs); }
      const writes = b === 'known' || b === 'star' || b === 'susp'; if (writes && cs.length > BULK_MAX) { toast('That is ' + fmtN(cs.length) + ' words', 'Narrow the list to ' + fmtN(BULK_MAX) + ' or fewer first', 'info'); sfx('err'); return; }
      const ids = cs.map(c => c.id); let n = ids.length;
      if (b === 'known') markKnown(ids, true); else if (b === 'reset') { n = ids.filter(id => ST.cards[id]).length; resetCards(ids); }
      else { n = 0; for (const id of ids) { const s = ST.cards[id]; if (b === 'star' ? !s?.st : b === 'unstar' ? s?.st : b === 'susp' ? !s?.su : s?.su) { patchCard(id, b === 'star' ? { st: 1 } : b === 'unstar' ? { st: null } : b === 'susp' ? { su: 1 } : { su: null }); n++; } } }
      noteUsed(); closeSheet(); toast('Done', fmtN(n) + (n === 1 ? ' card updated' : ' cards updated'), 'check'); sfx('good');
    }; el.dataset.confirm ? confirmTap(el, run) : run();
  },
};
