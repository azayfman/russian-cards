// Settings, progress and persistence. Everything lives on the device:
// localStorage holds settings and card schedules (read synchronously at start),
// IndexedDB holds the review log and a second copy of the whole state.
import { clone, dkey, debounce } from './util.js';

export const DEF = {
  // deck
  lessons: [18], types: { v: true, c: false, f: false }, status: 'all', cur: 18, revAll: true, extras: false, subs: true, dedupe: true,
  // look
  theme: 'stanczyk', themeRotate: 'off', themeFavorites: [], themeCycle: [], galleryView: 'grid', cardStyle: 'theme', glass: 1, textSize: 1, ruFont: 'serif', uiDensity: 'cozy', stress: true, stressTint: false, notes: true, tag: true,
  flipAnim: 'flip', stackFx: true, reduceMotion: false, focusMode: false, homeWod: true, homeProg: true, homeQuests: true, homeToday: true, todayMin: 20, homeModes: true, homeTrainers: true, homeTab: 'modes', tabLabels: true, scrim: .5, accent: 'theme', highContrast: false,
  // motion and effects
  fx: true, fxQuality: 'auto', fxFps: 60, fxIntensity: 1, fxParallax: true, fxTilt: false, fxDrift: true, fxParticles: true, fxDensity: 1, fxWarp: true, fxLight: true, fxFog: true, fxGrain: true, fxVignette: true,
  fxTouch: true, fxReact: true, fxCardTilt: true, fxButtons: true, fxTransitions: true, fxShake: true, fxSessionBg: true, fxTrail: true,
  // studying
  dir: 'ru', sessionSize: 20, order: 'shuffle', requeue: true, autoAdv: true, advMs: 900, swipe: true, swipeVert: true, tapFlip: true, revealFirst: false, fourBtn: false, showIvl: true, undo: true, keys: true,
  typeInReview: false, introNew: false, cardExtras: false, fcV: 2, exams: {}, showTimer: false, answerLimit: 0, timebox: 0, autoFlip: 0, bury: true, showState: true, confirmQuit: false, showExample: true, autoExample: false,
  // scheduling
  srs: true, algo: 'fsrs', retention: .9, newPerDay: 20, revPerDay: 200, steps: '1 10', relearnSteps: '10', gradIvl: 1, easyIvl: 4, startEase: 250, easyBonus: 130, hardMult: 120, ivlMod: 100, maxIvl: 365,
  lapseMult: 0, leechN: 8, leechAct: 'tag', practiceSrs: true, newOrder: 'book', mixNew: 'mixed', matureIvl: 21, fuzz: true, revOrder: 'due',
  // typing
  typeDir: 'en', yoEqual: true, ignoreCase: true, ignorePunct: true, typo: 'en', kbd: false, hints: true,
  // quizzes
  mcN: 4, mcSame: true, listenBy: 'choose', matchPairs: 6, blitzSec: 60, testN: 20, testRuEn: true, testEnRu: true, testListen: true, testMC: false, testTF: false, testLimit: 0,
  caseMode: 'choose', caseSet: 'auto', numMax: 1000, numKind: 'hear', drillN: 15,
  // sound and feel
  sfx: true, vol: .7, soundPack: 'theme', sfxUi: true, sfxAnswer: true, sfxCeleb: true, sfxKeys: true, reverb: true, ambience: false, ambKind: 'theme', ambVol: .35,
  tts: true, native: true, autoSpeak: false, rate: .9, voice: '', playSilent: true, haptics: true,
  // motivation
  goal: 30, xp: true, confetti: true, combo: true, celeb: true, quests: true, freeze: true, streakGoalOnly: false, praise: true,
  // hands-free
  hfFront: 3, hfBack: 3, hfEn: true, hfRepeat: 1, hfLoop: false,
  // texts: sentence drills, quick reads, analysis
  labScope: 'cur', labCur: 0, labL: [], labN: 20, labInput: 'choose', labEn: 'always', labHint: true, labRule: 'wrong', labTagFirst: false, labRetry: true, labSay: false, labCount: true,
  labQN: 10, labQFeed: 'each', labStrike: true, labHalf: false, labGloss: 'after', labAskEn: 'ask', labTimer: false, labFont: 1, labSrc: 'lesson', labLevel: 'x1', labLLevel: 'x1', labPlays: 0, labSlow: false, labHear: false, labSched: true, labExamMin: 60,
  // dictionary mode (js/orus.js)
  src: 'course', orBands: ['f1'], orCats: ['noun', 'verb', 'adj', 'adv', 'pron', 'prep', 'num', 'phrase', 'other'], orLevels: ['none', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'], orSkip: true, orUsed: [], orSt: '', orRev: true,
  // translation mode (js/translate.js)
  trDir: 'mix', trScope: 'cur', trL: [], trSec: [], trD: [1, 2, 3], trN: 10, trRule: 'always',
  // data
  backupDays: 7,
};

const LS = 'rc3', LSC = 'rc3c';
export const ST = { v: 3, set: {}, cards: {}, meta: {}, custom: [], del: [], decks: [] };
const META0 = () => ({ xp: 0, ach: {}, log: {}, best: {}, tot: {}, quests: {}, freezes: 0, frozen: {}, seenTips: {}, lessonTests: {}, created: Date.now() });

function readLS(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
// The first version of this app kept its data under another key, with the same card ids. If that is all this device has,
// its progress is carried over once; the old copy is left where it is.
let fromV2 = false;
function adoptV2() {
  const o = readLS('rfc2'); if (!o || o.v !== 2 || !o.cards || typeof o.cards !== 'object' || !Object.keys(o.cards).length) return false;
  ST.cards = o.cards; const m = o.meta;
  if (m && typeof m === 'object') {
    ST.meta = {}; if (typeof m.xp === 'number' && m.xp >= 0) ST.meta.xp = m.xp;
    if (m.log && typeof m.log === 'object' && !Array.isArray(m.log)) { ST.meta.log = {}; for (const k in m.log) { const L = m.log[k]; if (/^\d{4}-\d\d-\d\d$/.test(k) && L && typeof L === 'object') ST.meta.log[k] = { n: +L.n || 0, c: +L.c || 0, xp: +L.xp || 0, t: +L.t || 0, nw: +L.nw || 0, rv: +L.rv || 0 }; } }
  }
  if (Array.isArray(o.custom)) ST.custom = o.custom.filter(u => u && typeof u.id === 'string' && typeof u.ru === 'string' && typeof u.en === 'string').map(u => ({ id: u.id, ru: u.ru, en: u.en }));
  return true;
}
// Flashcards as of version 2: Russian on one side, English on the other, tap to turn, swipe to answer, Back to redo.
// Settings saved before that (or brought in with an old backup) are moved to it once; every one can be changed back.
export function plainCards(set) { Object.assign(set, { dir: 'ru', tapFlip: true, swipe: true, undo: true, introNew: false, fourBtn: false, revealFirst: false, cardExtras: false, fcV: 2 }); return set; }
(function load() {
  const j = readLS(LS), c = readLS(LSC);
  if (j && j.v === 3) { Object.assign(ST, j); }
  if (c && typeof c === 'object') ST.cards = c;
  else if (!j) fromV2 = adoptV2();
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  if (!isObj(ST.cards)) ST.cards = {}; if (!isObj(ST.set)) ST.set = {}; if (!isObj(ST.meta)) ST.meta = {};      // damaged storage must not stop the app from starting
  for (const id in ST.cards) if (!saneCard(ST.cards[id])) delete ST.cards[id];
  const oldCards = !!(ST.set && typeof ST.set === 'object' && Object.keys(ST.set).length && !(ST.set.fcV >= 2));
  ST.set = Object.assign(clone(DEF), ST.set); if (oldCards) plainCards(ST.set);
  ST.set.types = Object.assign({}, DEF.types, ST.set.types);
  ST.meta = Object.assign(META0(), ST.meta); { const m0 = META0(); for (const k in m0) if (isObj(m0[k]) && !isObj(ST.meta[k])) ST.meta[k] = m0[k]; }
  for (const k of ['custom', 'del', 'decks']) if (!Array.isArray(ST[k])) ST[k] = [];
})();
export const S = ST.set, META = ST.meta;

// ----- IndexedDB (review log + mirror)
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    try {
      const r = indexedDB.open('russian-cards', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('kv'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  }).catch(() => null);
  return dbp;
}
export async function idbGet(k) { const d = await db(); if (!d) return undefined; return new Promise(res => { try { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); } catch (e) { res(undefined); } }); }
export async function idbSet(k, v) { const d = await db(); if (!d) return false; return new Promise(res => { try { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(true); t.onerror = t.onabort = () => res(false); } catch (e) { res(false); } }); }
export async function idbKeys(prefix) { const d = await db(); if (!d) return []; return new Promise(res => { try { const q = d.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => res((q.result || []).filter(k => String(k).startsWith(prefix))); q.onerror = () => res([]); } catch (e) { res([]); } }); }
export async function idbDel(k) { const d = await db(); if (!d) return; return new Promise(res => { try { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = t.onerror = () => res(); } catch (e) { res(); } }); }

// ----- saving
let cardsDirty = false, mainDirty = false, saveT = 0, quotaWarned = false;
export function save(what) { if (what === 'cards') cardsDirty = true; else if (what === 'both') cardsDirty = mainDirty = true; else mainDirty = true; clearTimeout(saveT); saveT = setTimeout(flush, 350); }
export function flush() {
  clearTimeout(saveT);
  try {
    if (mainDirty) { const { cards, ...rest } = ST; localStorage.setItem(LS, JSON.stringify(rest)); }
    if (cardsDirty) localStorage.setItem(LSC, JSON.stringify(ST.cards));
  } catch (e) { if (!quotaWarned) { quotaWarned = true; window.dispatchEvent(new CustomEvent('rc-storage-full')); } }
  if (mainDirty || cardsDirty) mirror();
  mainDirty = cardsDirty = false; flushLog();
}
const mirror = debounce(() => { idbSet('state', JSON.stringify(ST)); }, 4000);
export function setExamDate(n, date, at = Date.now()) {
  if (date) S.exams[n] = date; else delete S.exams[n];
  (META.examUpdates ??= {})[n] = at;
  save();
}
export function mergeExamDates(exams, updated) {
  for (const n of new Set([...Object.keys(exams||{}), ...Object.keys(updated||{})])) {
    if (!/^\d+$/.test(n)) continue;
    const date = exams?.[n], at = updated?.[n] ?? 0, local = META.examUpdates?.[n] ?? 0;
    if (!Number.isFinite(at) || (date && !/^\d{4}-\d\d-\d\d$/.test(date))) continue;
    if (at > local || (!local && !S.exams[n] && date)) setExamDate(n,date,at);
  }
}
export function setS(k, v) { S[k] = v; save(); }
// If localStorage was wiped but IndexedDB survived, bring the state back.
export async function restoreIfEmpty() {
  if (localStorage.getItem(LS)) return false;
  const s = await idbGet('state'); if (!s) return false;
  try { const j = JSON.parse(s); if (j && j.v === 3 && j.cards && Object.keys(j.cards).length) { localStorage.setItem(LS, JSON.stringify({ ...j, cards: undefined })); localStorage.setItem(LSC, JSON.stringify(j.cards)); return true; } } catch (e) { }
  return false;
}

// ----- review log: one IndexedDB entry per study day, rows of [time, cardId, grade, stateBefore, intervalAfter(days), answerMs, mode]
const logBuf = {}; let logLoaded = {};
export function logReview(row) { const k = dkey(row[0]); (logBuf[k] ??= []).push(row); }
// A backup or sync may run while the previous background write is still pending.
let logWrites = Promise.resolve();
function flushLog() {
  if (Object.keys(logBuf).length) logWrites = logWrites.then(writeLog);
  return logWrites;
}
async function writeLog() {
  for (const k of Object.keys(logBuf)) {
    const add = logBuf[k]; delete logBuf[k]; if (!add.length) continue;
    const cur = logLoaded[k] || (await idbGet('log:' + k)) || [];
    const all = cur.concat(add); logLoaded[k] = all; await idbSet('log:' + k, all);
  }
}
export async function readLog(days) {
  await flushLog();
  const keys = (await idbKeys('log:')).sort(); const out = [];
  for (const k of (days ? keys.slice(-days) : keys)) { const rows = logLoaded[k.slice(4)] || (await idbGet(k)) || []; logLoaded[k.slice(4)] = rows; for (const r of rows) out.push(r); }
  return out;
}
export function popLog(id) { const k = dkey(); const b = logBuf[k]; if (b && b.length && b[b.length - 1][1] === id) { b.pop(); return; } const l = logLoaded[k]; if (l && l.length && l[l.length - 1][1] === id) { l.pop(); idbSet('log:' + k, l); } }
export async function clearLog() { await flushLog(); for (const k of await idbKeys('log:')) await idbDel(k); logLoaded = {}; for (const k in logBuf) delete logBuf[k]; }
// A card record as the app expects it: numbers where numbers belong, known flags only. Null for anything that is not a record.
export function saneCard(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r) || typeof r.s !== 'number' || !isFinite(r.s)) return null;
  for (const k of ['d', 'i', 'e', 'r', 'l', 'p', 't', 'm', 'S', 'D', 'lg']) if (k in r && (typeof r[k] !== 'number' || !isFinite(r[k]))) delete r[k];
  if (r.fl != null && ![1, 2, 3, 4].includes(r.fl)) delete r.fl; if (r.no != null && typeof r.no !== 'string') delete r.no; return r;
}
export async function importLog(rows) { await flushLog(); const by = {}; for (const r of rows || []) if (Array.isArray(r) && typeof r[0] === 'number') (by[dkey(r[0])] ??= []).push(r); for (const k in by) { const cur = (await idbGet('log:' + k)) || []; const seen = new Set(cur.map(r => r[0] + '|' + r[1])); const all = cur.concat(by[k].filter(r => !seen.has(r[0] + '|' + r[1]))).sort((a, b) => a[0] - b[0]); logLoaded[k] = all; await idbSet('log:' + k, all); } }

export function resetSettings(keep) { const k = {}; for (const x of keep || []) k[x] = S[x]; for (const x in S) delete S[x]; Object.assign(S, clone(DEF), k); save(); }
export function resetMeta() { const m = META0(); for (const k in META) delete META[k]; Object.assign(META, m); save(); }
export const logDay = (k = dkey()) => META.log[k] ??= { n: 0, c: 0, xp: 0, t: 0, nw: 0, rv: 0 };

if (fromV2) setTimeout(() => { try { save('both'); flush(); } catch (e) { } }, 0);
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { }
