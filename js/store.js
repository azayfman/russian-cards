import { mergeTrials } from './trial-model.js';
import { ownsWriter, staleWriter } from './writer.js';
// Settings, progress and persistence. Everything lives on the device:
// localStorage holds settings and card schedules (read synchronously at start; schedules a record at a time, see keyed()),
// IndexedDB holds the review log, a second copy of the whole state, and the copy kept for Undo (backup.js).
import { clone, dkey, DAYMS } from './util.js';

// Mobile browsers without ambient audio can take focus for a single
// button sound. Default to quiet taps there. Older backups' playSilent
// preference intentionally has no equivalent in the new settings.
function quietByDefault() {
  const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)')?.matches;
  if (!touch) return false;
  try { return !navigator.audioSession; } catch { return true; }
}
export const DEF = {
  // deck
  lessons: [18], types: { v: true, c: false, f: false }, status: 'all', cur: 18, revAll: true, extras: false, news: false, examNews:false, todayScope:'mixed', subs: true, dedupe: true,
  // look
  theme: 'stanczyk', themeRotate: 'off', themeFavorites: [], themeCycle: [], galleryView: 'grid', cardStyle: 'theme', glass: 1, textSize: 1, ruFont: 'serif', uiDensity: 'cozy', stress: true, stressTint: false, notes: true, tag: true,
  flipAnim: 'flip', stackFx: true, reduceMotion: false, focusMode: false, homeWod: true, homeProg: true, homeQuests: true, homeToday: true, todayMin: 20, homeModes: true, homeTrainers: true, homeTab: 'modes', tabLabels: true, scrim: .5, accent: 'theme', highContrast: false,
  // motion and effects
  fx: true, fxQuality: 'auto', fxFps: 60, fxIntensity: 1, fxParallax: true, fxTilt: false, fxDrift: true, fxParticles: true, fxDensity: 1, fxWarp: true, fxLight: true, fxFog: true, fxGrain: true, fxVignette: true,
  fxTouch: true, fxReact: true, fxCardTilt: true, fxButtons: true, fxTransitions: true, fxShake: true, fxSessionBg: true, fxTrail: true,
  // studying
  dir: 'ru', sessionSize: 20, order: 'shuffle', requeue: true, autoAdv: true, advMs: 900, swipe: true, swipeVert: true, tapFlip: true, revealFirst: false, fourBtn: false, showIvl: true, undo: true, keys: true,
  typeInReview: false, introNew: false, cardExtras: false, nounPictures: 'back', fcV: 2, exams: {}, showTimer: false, answerLimit: 0, timebox: 0, autoFlip: 0, bury: true, showState: true, confirmQuit: false, showExample: true,
  // scheduling
  srs: true, algo: 'fsrs', retention: .9, newPerDay: 20, revPerDay: 200, steps: '1 10', relearnSteps: '10', gradIvl: 1, easyIvl: 4, startEase: 250, easyBonus: 130, hardMult: 120, ivlMod: 100, maxIvl: 365,
  lapseMult: 0, leechN: 8, leechAct: 'tag', practiceSrs: true, newOrder: 'book', mixNew: 'mixed', matureIvl: 21, fuzz: true, revOrder: 'due',
  // typing
  typeDir: 'en', yoEqual: true, ignoreCase: true, ignorePunct: true, typo: 'en', localVoiceOnly: false, kbd: false, hints: true,
  // quizzes
  mcN: 4, mcSame: true, listenBy: 'choose', matchPairs: 6, blitzSec: 60, testN: 20, testRuEn: true, testEnRu: true, testListen: true, testMC: false, testTF: false, testLimit: 0,
  caseMode: 'choose', caseSet: 'auto', numMax: 1000, numKind: 'hear', drillN: 15,
  // sound and feel
  sfx: true, vol: .7, soundPack: 'theme', sfxUi: true, sfxAnswer: true, sfxCeleb: true, sfxKeys: true, reverb: true, ambience: false, ambKind: 'theme', ambVol: .35,
  tts: true, native: true, autoSpeak: false, rate: .9, voice: '', musicMode: quietByDefault(), haptics: true,
  // motivation
  goal: 30, xp: true, confetti: true, combo: true, celeb: true, quests: true, freeze: true, streakGoalOnly: false, praise: true,
  // hands-free
  hfFront: 3, hfBack: 3, hfEn: true, hfRepeat: 1, hfLoop: false,
  // texts: sentence drills, quick reads, analysis
  labScope: 'cur', labCur: 0, labL: [], labN: 20, labInput: 'adaptive', labEn: 'always', labHint: true, labRule: 'wrong', labTagFirst: false, labRetry: true, labSay: false, labCount: true,
  labQN: 10, labQFeed: 'each', labStrike: true, labHalf: false, labGloss: 'after', labAskEn: 'ask', labTimer: false, labFont: 1, labSrc: 'lesson', labLevel: 'x1', labLLevel: 'x1', labPlays: 0, labSlow: false, labHear: false, labSched: true, labExamMin: 60, labExForward:false, labExStress:false, labExPlays:2, labDict:true,
  // dictionary mode (js/orus.js)
  src: 'course', orBands: ['f1'], orCats: ['noun', 'verb', 'adj', 'adv', 'pron', 'prep', 'num', 'phrase', 'other'], orLevels: ['none', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'], orSkip: true, orUsed: [], orGone: [], orSt: '', orRev: true,
  // translation mode (js/translate.js)
  trDir: 'mix', trScope: 'cur', trL: [], trSec: [], trD: [1, 2, 3], trN: 10, trRule: 'always',
  // data
  backupDays: 7,
};

const LS = 'rc3', LSC = 'rc3c', LSAT = 'rc3at';      // rc3at: when localStorage last held a complete save
export const ST = { v: 3, set: {}, cards: {}, meta: {}, custom: [], del: [], decks: [] };
// META fields and who writes them: xp, ach, log, best, tot, quests, freezes, frozen, lastFreezeDay (game.js, session.js), seenTips (session.js),
// lessonTests (session.js), created, examUpdates, resetAt (store.js, main.js), cursor (session.js), evidence (learning.js), stages, stagesReset (adaptive.js), td (today.js),
// starterFreeze (game.js), sseen (drills.js: sentences seen), abc (the alphabet trainer). A field added elsewhere must be listed here, and in saneMeta when it is a number or a known shape.
const META0 = () => ({ xp: 0, ach: {}, log: {}, best: {}, tot: {}, quests: {}, freezes: 0, frozen: {}, seenTips: {}, lessonTests: {}, created: Date.now() });

function readLS(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
function rawLS(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

// ----- what saved settings and progress may hold
// A value of the wrong kind, or a choice this version does not offer, falls back to its default: a damaged or hand-made
// backup must neither stop the app from starting nor put markup on the screen (several of these values reach class names and markup).
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const num = x => typeof x === 'number' && isFinite(x);
const DAY = /^\d{4}-\d\d-\d\d$/, SAFE = /^[\w .:+,-]{0,80}$/;
export const keysOf = o => Object.keys(o).filter(k => k !== '__proto__' && k !== 'constructor' && k !== 'prototype');      // never a key that reaches a prototype
const nums = o => { const r = {}; if (isObj(o)) for (const k of keysOf(o)) if (num(o[k])) r[k] = o[k]; return r; };
const STATUSES = ['all', 'new', 'learning', 'due', 'mastered', 'prior', 'starred', 'hard', 'flagged', 'noted'];      // srs.js STATUS
export const CHOICES = {
  status: STATUSES, orSt: ['', ...STATUSES], themeRotate: ['off', 'daily', 'open'], galleryView: ['grid', 'list'], cardStyle: ['theme', 'parchment', 'glass', 'ink', 'plain'], ruFont: ['serif', 'sans', 'rubik', 'hand'],
  uiDensity: ['cozy', 'compact'], flipAnim: ['flip', 'fade', 'slide', 'none'], homeTab: ['modes', 'drills'], fxQuality: ['auto', 'low', 'med', 'high'], dir: ['ru', 'en', 'mix'], nounPictures: ['off', 'back', 'both'], order: ['shuffle', 'book', 'hard', 'due', 'weak'],
  todayScope:['mixed','lesson','exam'], algo: ['fsrs', 'sm2'], leechAct: ['tag', 'suspend'], newOrder: ['book', 'random'], mixNew: ['mixed', 'newFirst', 'revFirst'], revOrder: ['due', 'random', 'hard'], typeDir: ['en', 'ru', 'follow'], typo: ['off', 'en', 'all'],
  listenBy: ['choose', 'type'], caseMode: ['choose', 'type'], caseSet: ['auto', 'all'], labScope: ['cur', 'upto', 'pick'], labInput: ['choose', 'type', 'mix', 'adaptive'], labEn: ['always', 'after', 'never'],
  labRule: ['wrong', 'always', 'never'], labQFeed: ['each', 'end'], labGloss: ['never', 'after', 'always'], labAskEn: ['ask', 'always', 'never'], labSrc: ['lesson', 'exam'], src: ['course', 'or'], trDir: ['ru', 'en', 'mix'], trScope: ['cur', 'upto', 'pick'],
};
export function saneSet(set) {
  const o = {}; if (!isObj(set)) return o;
  for (const k of keysOf(set)) {
    const v = set[k], d = DEF[k];
    if (!Object.hasOwn(DEF,k)) {
      // Only the optional fields written by the app may cross devices.
      if ((k==='remindAt' && typeof v==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)) ||
          (['backupNag','themePickDay','storageNag'].includes(k) && typeof v==='string' && DAY.test(v)) ||
          (k==='lastBackup' && num(v) && v>=0) ||
          (k==='seen' && (typeof v==='boolean' || v===1 || v===0))) o[k]=v;
      continue;
    }
    if (Array.isArray(d)) { if (Array.isArray(v)) o[k] = v.filter(x => typeof d[0] === 'string' ? typeof x === 'string' && SAFE.test(x) : d.length ? num(x) : num(x) || (typeof x === 'string' && SAFE.test(x))); continue; }
    if (isObj(d)) {
      if (k === 'types' && isObj(v)) { o.types = {}; for (const t in DEF.types) o.types[t] = typeof v[t] === 'boolean' ? v[t] : DEF.types[t]; }
      else if (k === 'exams' && isObj(v)) { o.exams = {}; for (const n of keysOf(v)) if (/^\d+$/.test(n) && typeof v[n] === 'string' && DAY.test(v[n])) o.exams[n] = v[n]; }
      continue;
    }
    if (typeof v !== typeof d) continue;
    if (typeof v === 'number' ? isFinite(v) : typeof v !== 'string' || (CHOICES[k] ? CHOICES[k].includes(v) : k === 'voice' ? v.length <= 200 : SAFE.test(v))) o[k] = v;
  }
  return o;
}
// Rebuild checkpoints from data, never trusting nested IDs, answer maps or
// arbitrary file paths from a backup. A rejected plan leaves other progress intact.
export function saneToday(t) {
  const lesson=n=>Number.isInteger(n) && n>0 && n<=109;
  const validID=id=>typeof id==='string' && id.length<=300 && id.length>0 &&
    !['__proto__','prototype','constructor'].includes(id);
  const kinds=['cards','exam','skill','write','test','deep','hear','quick','hearq','fill','translate','reply'];
  if (!isObj(t) || typeof t.d!=='string' || !DAY.test(t.d) || !Array.isArray(t.steps) ||
      !t.steps.length || t.steps.length>30) return null;
  const plan={d:t.d,min:[10,20,30,45].includes(t.min)?t.min:20,steps:[]};
  if (Number.isInteger(t.estimate) && t.estimate>=1 && t.estimate<=45) plan.estimate=t.estimate;
  if (num(t.elapsed) && t.elapsed>=0) plan.elapsed=Math.min(86400,t.elapsed);
  if (num(t.updated)) plan.updated=Math.min(Date.now(),t.updated);
  for (const k of ['fin','notified']) if (t[k]) plan[k]=1;
  if (t.focus) {
    const f=t.focus;
    if (!lesson(f.n) || !['exam','mixed','lesson'].includes(f.mode) ||
        typeof f.label!=='string' || f.mode!=='mixed' &&
        !(Array.isArray(f.lessons) && f.lessons.length && f.lessons.length<=109 && f.lessons.every(lesson))) return null;
    plan.focus={mode:f.mode,n:f.n,label:f.label.slice(0,110),lessons:f.mode==='mixed'?null:[...f.lessons]};
  }
  for (const s of t.steps) {
    if (!isObj(s) || !kinds.includes(s.k) || typeof s.sub!=='string' ||
        (s.n!=null && !(Number.isInteger(s.n) && s.n>=1 && s.n<=500))) return null;
    const step={k:s.k,sub:s.sub.slice(0,400)};
    if (num(s.elapsed) && s.elapsed>=0) step.elapsed=Math.min(86400,s.elapsed);
    if (s.n!=null) step.n=s.n;
    if (s.done) step.done=1;
    if (step.done && s.skipped) step.skipped=1;
    if (typeof s.res==='string') step.res=s.res.slice(0,400);
    if (lesson(s.lesson)) step.lesson=s.lesson;
    if (['read','write','listen','use'].includes(s.skill)) step.skill=s.skill;
    if (s.ids!=null) {
      if (!Array.isArray(s.ids) || s.ids.length>500 || !s.ids.every(validID)) return null;
      step.ids=[...new Set(s.ids)];
      step.answers={};
      if (isObj(s.answers)) for (const id of keysOf(s.answers).slice(0,500)) {
        if (validID(id) && [0,1].includes(s.answers[id])) step.answers[id]=s.answers[id];
      }
      step.count=Object.keys(step.answers).length;
      step.correct=Object.values(step.answers).reduce((n,x)=>n+x,0);
      step.total=step.count+step.ids.filter(id=>!Object.hasOwn(step.answers,id)).length;
    }
    if (s.passage) {
      const {f,id,words,nq}=s.passage;
      if (typeof f!=='string' || !/^[pl]x?\d+p?$/.test(f) || typeof id!=='string' || !/^[\w-]{4}$/.test(id)) return null;
      step.passage={f,id,words:+words||0,nq:+nq||0};
    }
    if (Array.isArray(s.picks) && s.picks.length<=100) step.picks=s.picks.map(x=>[0,1,2,3].includes(x)?x:null);
    plan.steps.push(step);
  }
  return plan;
}
const QUESTS = ['today', 'answers', 'row', 'new', 'minutes', 'typed', 'listen', 'accuracy', 'review', 'drill', 'match', 'forms', 'mature'];      // the quest ids game.js knows
// own: this device's saved copy (fields other modules add are kept as they are). Otherwise a backup: known fields only, and
// evidence and stages are left to their own merges (learning.js, adaptive.js).
export function saneMeta(m, own) {
  const o = {}; if (!isObj(m)) return o;
  if (own) for (const k of keysOf(m)) o[k] = m[k];
  else delete o.td;
  for (const k of ['xp', 'freezes', 'created', 'resetAt', 'starterFreeze', 'stagesReset']) { delete o[k]; if (num(m[k]) && m[k] >= 0) o[k] = m[k]; }
  for (const k of ['ach', 'best', 'seenTips', 'cursor', 'examUpdates', 'sseen', 'abc']) { delete o[k]; if (isObj(m[k])) o[k] = nums(m[k]); }
  delete o.log; if (isObj(m.log)) { o.log = {}; for (const d of keysOf(m.log)) if (DAY.test(d) && isObj(m.log[d])) { const L = nums(m.log[d]); for (const f of ['n', 'c', 'xp', 't', 'nw', 'rv']) L[f] ??= 0; o.log[d] = L; } }
  delete o.frozen; if (isObj(m.frozen)) { o.frozen = {}; for (const d of keysOf(m.frozen)) if (DAY.test(d)) o.frozen[d] = 1; }
  delete o.lastFreezeDay; if (typeof m.lastFreezeDay === 'string' && DAY.test(m.lastFreezeDay)) o.lastFreezeDay = m.lastFreezeDay;
  delete o.tot; if (isObj(m.tot)) { o.tot = {}; for (const k of keysOf(m.tot)) { const v = m.tot[k]; if (num(v)) o.tot[k] = v; else if (isObj(v)) o.tot[k] = nums(v); } }
  delete o.trials;
  if (Array.isArray(m.trials)) o.trials=mergeTrials(m.trials);
  delete o.replies;
  if (Array.isArray(m.replies)) o.replies=m.replies.slice(0,200)
    .filter(r=>r && num(r.at) && Number.isInteger(r.n) && r.n>0 && r.n<=109 && typeof r.speaker==='string'
      && Number.isInteger(r.plays) && r.plays>=0 && [-1,0,1].includes(r.detail) && [-1,0,1].includes(r.rated))
    .map(r=>({at:r.at,n:r.n,kind:r.kind==='clip'?'clip':'scenario',speaker:r.speaker.slice(0,100),fresh:!!r.fresh,plays:r.plays,detail:r.detail,rated:r.rated}));
  delete o.pace;
  if (isObj(m.pace)) {
    o.pace={};
    for (const k of ['cards','exam','skill','write','test','fill','quick','hearq','deep','hear','translate','reply']) {
      const r=m.pace[k];
      if (r && Number.isInteger(r.n) && r.n>0 && r.n<=1000 && num(r.avg) && r.avg>0 && r.avg<=900 && num(r.at)) o.pace[k]={n:r.n,avg:r.avg,at:r.at};
    }
  }
  delete o.lessonTests; if (isObj(m.lessonTests)) { o.lessonTests = {}; for (const n of keysOf(m.lessonTests)) { const T = nums(m.lessonTests[n]); if (/^\d+$/.test(n) && num(T.best)) o.lessonTests[n] = T; } }
  delete o.quests; if (isObj(m.quests)) {
    o.quests = {};
    for (const d of keysOf(m.quests)) {
      const q = m.quests[d]; if (!DAY.test(d) || !isObj(q) || !Array.isArray(q.ids)) continue;
      const ids = q.ids.filter(x => Array.isArray(x) && QUESTS.includes(x[0]) && num(x[1]) && x[1] > 0).map(x => [x[0], x[1]]); if (!ids.length) continue;
      const prog = {}, done = {}; for (const [id, v] of Object.entries(nums(q.prog))) if (QUESTS.includes(id)) prog[id] = v;
      if (isObj(q.done)) for (const id of keysOf(q.done)) if (QUESTS.includes(id) && q.done[id]) done[id] = 1;
      o.quests[d] = { ids, prog, done };
    }
  }
  if (!own) for (const k of ['evidence', 'stages']) delete o[k];
  else for (const k of ['evidence', 'stages', 'td']) if (k in o && !isObj(o[k])) delete o[k];
  if (own && o.td) o.td=saneToday(o.td);
  return o;
}
// A custom card as the app makes them (browse.js newCustom): an id of its own kind, the two sides, and a deck number of its own range
// (browse.js newDeckId: from CUSTOM0 up, at random below about 2e9).
export function saneCustom(u) {
  if (!isObj(u) || typeof u.id !== 'string' || !/^u:[\w-]{1,40}$/.test(u.id) || typeof u.ru !== 'string' || typeof u.en !== 'string' || !u.ru.trim() || !u.en.trim()) return null;
  const o = { id: u.id, ru: u.ru.slice(0, 500), en: u.en.slice(0, 500), deck: Number.isInteger(u.deck) && u.deck >= 1000 && u.deck <= 2 ** 32 ? u.deck : 1000 };
  if (typeof u.ex === 'string' && u.ex) o.ex = u.ex.slice(0, 1000); if (typeof u.exEn === 'string' && u.exEn) o.exEn = u.exEn.slice(0, 1000); if (num(u.modified)) o.modified = u.modified;
  return o;
}
export const saneDeck = d => isObj(d) && Number.isInteger(d.id) && d.id >= 1001 && d.id <= 2 ** 32 && typeof d.name === 'string' && d.name.trim() ? { id: d.id, name: d.name.slice(0, 80) } : null;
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
// Saved progress that could not be read ('damaged'), or that a later version of the app wrote ('newer'), is never written over
// until restoreNewer() has looked for a good copy and set the unreadable text aside.
let loadIssue = null;
// Fill a state object from saved data in place: S and META stay the same objects that every module imported.
function fill(j, c) {
  if (isObj(j)) for (const k of ['set', 'meta', 'custom', 'del', 'decks', 'cards']) if (k in j) ST[k] = j[k];
  if (isObj(c)) ST.cards = c;
  if (!isObj(ST.cards)) ST.cards = {}; if (!isObj(ST.set)) ST.set = {}; if (!isObj(ST.meta)) ST.meta = {};      // damaged storage must not stop the app from starting
  const oldCards = !!(Object.keys(ST.set).length && !(ST.set.fcV >= 2));
  const set = Object.assign(clone(DEF), saneSet(ST.set)); if (oldCards) plainCards(set);
  if (!set.lessons.length && Array.isArray(ST.set.lessons) && ST.set.lessons.length) set.lessons = DEF.lessons.slice();
  const meta = Object.assign(META0(), saneMeta(ST.meta, true));
  // Clocks can be wrong: a review "in the future" would hide a card for years, and a learning card with no due time would never come back.
  const now = Date.now(), far = now + ((+set.maxIvl || 365) + 31) * DAYMS;
  for (const id of keysOf(ST.cards)) {
    const r = saneCard(ST.cards[id]); if (!r) { delete ST.cards[id]; continue; }
    if (r.t > now) r.t = now; if (r.m > now) r.m = now; if (r.s === 2 && r.d > far) r.d = far; if ((r.s === 1 || r.s === 3) && !(r.d >= 0)) r.d = now;
  }
  for (const k of ['custom', 'del', 'decks']) if (!Array.isArray(ST[k])) ST[k] = [];
  ST.custom = ST.custom.filter(u => isObj(u) && typeof u.id === 'string' && typeof u.ru === 'string' && typeof u.en === 'string');
  ST.del = ST.del.filter(x => typeof x === 'string'); ST.decks = ST.decks.filter(d => isObj(d) && num(d.id) && typeof d.name === 'string');
  return { set, meta };
}
// ----- maps saved a record at a time
// Keep whole copies of schedules and per-card evidence, with small journals
// carrying the changes since then. Their marks (#) prevent a stale journal
// from being applied on top of a newer whole copy. Backups remain ordinary
// self-contained objects, including when localStorage is out of space.
function keyed(key) {
  const jkey = key + 'j';
  // saved: each record as last written. The first write of a run is whole: until then what is stored is not known record by record.
  let saved = new Map(), jr = new Map(), base = '', first = true;
  const body = m => [...m].map(([id, s]) => JSON.stringify(id) + ':' + s).join(',');
  const journal = next => {
    localStorage.setItem(jkey, '{"b":' + JSON.stringify(base) + ',"r":{' + body(next) + '}}');
    jr = next;
  };
  // A lesson reset, import, ID migration or bulk change supersedes any
  // individual writes queued in this same debounce window.
  let all = false, previous;
  const ids = new Set();
  function changed(id) {
    if (!id || ids.size >= 400) all = true;
    else if (!all) ids.add(id);
  }
  function increment(map) {
    const next = new Map(jr), updates = new Map();
    for (const id of ids) {
      const value = JSON.stringify(map[id]);
      if (saved.get(id) === value) continue;
      next.set(id, value ?? '0');
      updates.set(id, value);
    }
    if (!updates.size) return true;
    if (next.size > 400) return false;
    journal(next);
    // Commit the in-memory baseline only after the write succeeds.
    for (const [id, value] of updates) {
      if (value === undefined) saved.delete(id);
      else saved.set(id, value);
    }
    return true;
  }
  const table = {
    key, jkey, changed,
    read(map=readLS(key)) {      // the whole copy as read, with its journal applied
      if (!isObj(map)) return map; base = typeof map['#'] === 'string' ? map['#'] : ''; delete map['#'];
      const j = readLS(jkey);
      if (rawLS(jkey) && (!isObj(j) || !isObj(j.r) || !j.b)) loadIssue ||= 'damaged';
      if (base && j?.b === base && isObj(j.r)) {
        for (const id of keysOf(j.r)) {
          if (j.r[id] === 0) delete map[id];
          else map[id] = j.r[id];
        }
      }
      return map;
    },
    whole() { first = true; },
    write(map) {
      if (first || all || previous !== map || (ids.size && !increment(map))) full(map);
      ids.clear(); all = false; previous = map;
    },
  };
  function full(map) {
    const now = new Map(), add = [];
    for (const id in map) { const s = JSON.stringify(map[id]); if (s === undefined) continue; now.set(id, s); if (saved.get(id) !== s) add.push(id); }
    for (const id of saved.keys()) if (!now.has(id)) add.push(id);
    if (!add.length && !first) return;
    const jr2 = new Map(jr); for (const id of add) jr2.set(id, now.has(id) ? now.get(id) : '0');
    const small = () => { journal(jr2); saved = now; };
    if (base && !first && jr2.size <= 400) return small();
    const b = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    try { localStorage.setItem(key, '{"#":' + JSON.stringify(b) + (now.size ? ',' : '') + body(now) + '}'); }
    catch (e) { if (base && !first) return small(); throw e; }      // at the storage limit a journal may still fit
    base = b; jr = new Map(); saved = now; first = false; try { localStorage.removeItem(jkey); } catch (e) { }
  }
  return table;
}
const CJ = keyed(LSC);
const evidenceTables = [
  ['cards', keyed('rc3v')],
  ['attempts', keyed('rc3a')],
  ['delayed', keyed('rc3d')],
];
const tables = [CJ, ...evidenceTables.map(([, table]) => table)];
// Another tab of the app wrote (a desktop browser; the Home Screen app has its own storage): its whole copies have marks this tab's
// journals do not name, so write whole again, and let main.js say that two copies are open.
window.addEventListener('storage', e => { if (!e.key || !/^rc3/.test(e.key)) return; for (const table of tables) table.whole(); window.dispatchEvent(new CustomEvent('rc-other-tab')); });
const evTime = e => Math.max(0, ...Object.values(isObj(e) ? e : {}).map(r => Array.isArray(r) && num(r[2]) ? r[2] : 0));
(function load() {
  const raw = rawLS(LS), rawC = rawLS(LSC), j = readLS(LS), c = CJ.read();
  if (raw && !isObj(j)) loadIssue = 'damaged'; else if (j && j.v > 3) loadIssue = 'newer'; else if (j && j.v !== 3) loadIssue = 'damaged';
  if (rawC && !isObj(c)) loadIssue ||= 'damaged';
  // Earlier builds wrote delayed results inline and per-card scores
  // separately. Only follow new tables when named by the committed rc3
  // record. Orphaned rows from a reset must not revive old progress.
  if (isObj(j?.meta)) {
    const ev = j.meta.evidence;
    for (const [field, table] of evidenceTables) {
      const linked = Array.isArray(j.evidenceTables) && j.evidenceTables.includes(field);
      if (!linked && (j.evidenceTables || field !== 'cards' || !isObj(ev))) continue;
      const rows = table.read();
      if (!isObj(rows)) {
        if (linked || rawLS(table.key)) loadIssue ||= 'damaged';
        continue;
      }
      if (!isObj(ev)) continue;
      const old = isObj(ev[field]) ? ev[field] : {};
      for (const id of keysOf(old)) {
        if (!rows[id] || evTime(old[id]) > evTime(rows[id])) rows[id] = old[id];
      }
      ev[field] = rows;
    }
  }
  if (j && j.v === 3 && !rawC && !isObj(j.cards) && Object.keys(isObj(j.meta) && isObj(j.meta.log) ? j.meta.log : {}).length) loadIssue ||= 'damaged';      // studied, yet no card schedules
  if (!raw && !rawC) fromV2 = adoptV2();
  const { set, meta } = fill(j && j.v === 3 ? j : null, c);
  ST.set = set; ST.meta = meta;
})();
export const S = ST.set, META = ST.meta;
export const storageIssue = () => loadIssue;

// Verify a local import using a fresh read of every journal. An in-memory
// merge alone cannot tell us whether the browser accepted the writes.
export function verifyProgress() {
  flush();
  if (!ready || storageFailing() || !ownsWriter() || mainDirty || cardsDirty || logBuf.size) return false;
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const rows=(a,b)=>isObj(b) && Object.keys(a).length===Object.keys(b).length &&
    keysOf(a).every(id=>same(a[id],b[id]));
  const disk=readLS(LS);
  if (disk?.v!==3 || !same(ST.custom,disk.custom) || !same(ST.decks,disk.decks) ||
      !same(ST.set,disk.set) || !same(ST.del,disk.del)) return false;
  if (!rows(ST.cards,keyed(LSC).read())) return false;
  const { meta, evidenceTables: fields } = diskMain();
  if (!same(fields, disk.evidenceTables)) return false;
  for (const [field, table] of evidenceTables) {
    if (!rows(META.evidence?.[field] || {}, keyed(table.key).read())) return false;
  }
  return same(meta,disk.meta);
}


// ----- IndexedDB (review log + mirror)
// A request that never answers (an old WebKit fault) must not hang start-up, export or sync: each gives up after a few seconds.
// A connection the system drops ("Connection to Indexed Database server lost") is opened afresh, once, at the next request.
let dbp = null;
const timed = (p, v, ms = 3000) => Promise.race([p, new Promise(r => setTimeout(() => r(v), ms))]);
function db() {
  if (dbp) return dbp;
  const p = dbp = timed(new Promise((res, rej) => {
    try {
      const r = indexedDB.open('russian-cards', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('kv'); };
      r.onsuccess = () => { const d = r.result; d.onclose = () => { if (dbp === p) dbp = null; }; res(d); }; r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  }).catch(() => null), null);
  p.then(d => { if (!d && dbp === p) dbp = null; });
  return p;
}
async function tx(run, fail) {
  for (let i = 0; i < 2; i++) {
    const d = await db(); if (!d) return fail;
    try { return await timed(new Promise((res, rej) => { try { run(d, res); } catch (e) { rej(e); } }), fail, 10000); } catch (e) { dbp = null; }
  }
  return fail;
}
export const idbGet = (k, fail) => tx((d, res) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(fail); }, fail);
export const idbSet = (k, v) => tx((d, res) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(true); t.onerror = t.onabort = () => res(false); }, false);
export const idbKeys = (prefix, fail = []) => tx((d, res) => { const q = d.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => res((q.result || []).filter(k => String(k).startsWith(prefix))); q.onerror = () => res(fail); }, fail);
export const idbDel = k => tx((d, res) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = () => res(true); t.onerror = t.onabort = () => res(false); }, false);

// ----- saving
// localStorage holds everything as of the time in rc3at. A write the browser refuses (the storage limit) leaves the change marked
// unsaved, to be tried again, and puts the whole state into IndexedDB at once, stamped with the time of the change it holds,
// so the next start takes that copy (restoreNewer). Nothing is written before restoreNewer has looked: that could bury a newer copy.
let cardsDirty = false, mainDirty = false, saveT = 0, retryT = 0, chg = 0, failing = false;
let ready = typeof indexedDB === 'undefined' && !loadIssue;
setTimeout(() => { if (!ready && !loadIssue) { ready = true; flush(); } }, 15000)?.unref?.();      // start-up never got that far: save as before
function storageEvent(ok) { if (ok === !failing) return; failing = !ok; window.dispatchEvent(new CustomEvent(ok ? 'rc-storage-ok' : 'rc-storage-full')); }
export const storageFailing = () => failing;
export function save(what, id) {
  if (what === 'cards' || what === 'both') {
    cardsDirty = true;
    CJ.changed(what === 'cards' ? id : undefined);
  }
  if (what === 'skill' || what === 'both') {
    for (const [,table] of evidenceTables) table.changed(what === 'skill' ? id : undefined);
  }
  if (what !== 'cards') mainDirty = true;
  chg = Math.max(Date.now(), chg + 1, (+revision || 0) + 1);
  clearTimeout(saveT); saveT = setTimeout(flush, 350);
}
let revision = rawLS(LSAT);
export function flush() {
  clearTimeout(saveT);
  if (!ownsWriter()) return;
  if (revision !== rawLS(LSAT)) { staleWriter(); return; }
  if (!ready) { if (mainDirty || cardsDirty) saveT = setTimeout(flush, 1000); return; }
  const dirty = mainDirty || cardsDirty; let ok = true;
  if (cardsDirty) try { CJ.write(ST.cards); cardsDirty = false; } catch (e) { ok = false; }
  if (mainDirty) try { writeMain(); mainDirty = false; } catch (e) { ok = false; }
  if (dirty && ok) {
    try { localStorage.setItem(LSAT, String(chg)); revision = String(chg); }
    catch (e) { ok = false; mainDirty = true; }
  }
  if (dirty) {
    if (ok) mirror(); else { mirrorNow(); clearTimeout(retryT); retryT = setTimeout(() => { if (mainDirty || cardsDirty) flush(); }, 30000); }
    storageEvent(ok);
  }
  flushLog();
}
// Never remove rows from the live object, even briefly. Backup, sync
// and the recovery mirror must always see all the answers together.
function diskMain() {
  const { cards, ...rest } = ST;
  const ev = META.evidence;
  const fields = [];
  if (isObj(ev)) {
    const evidence = {...ev};
    for (const [field] of evidenceTables) {
      if (isObj(evidence[field])) fields.push(field);
      delete evidence[field];
    }
    rest.meta = {...META,evidence};
  }
  return {...rest, evidenceTables: fields};
}
const emptyRows = {};
function writeMain() {
  const ev = META.evidence;
  for (const [field,table] of evidenceTables) {
    table.write(isObj(ev?.[field]) ? ev[field] : emptyRows);
  }
  localStorage.setItem(LS, JSON.stringify(diskMain()));
}
// The second copy in IndexedDB: the whole state, the parts other modules register here (Texts and Translation progress) and the
// time of the change it holds. While localStorage takes every write it is a spare, so it is written at most every 30 s (4 s after
// the first change); at once after a refused write, and on hide. Each copy stringifies the whole state (about 1 M characters for
// a year of vocabulary, 2.7 M with every card type), which had been done about 4 s after nearly every answer.
export const MIRROR = {};
let mirrorT = 0, mirrored = -1, mirrorLast = 0;
export function mirrorNow() {
  clearTimeout(mirrorT); mirrorT = 0; mirrorLast = Date.now(); if (!ready || !ownsWriter() || revision !== rawLS(LSAT)) return Promise.resolve(false);
  let s; try { const parts = {}; for (const k in MIRROR) try { parts[k] = MIRROR[k](); } catch (e) { } s = JSON.stringify({ ...ST, at: chg, parts }); } catch (e) { return Promise.resolve(false); }
  const at = mirrored = chg; return idbSet('state', s).then(ok => { if (!ok && mirrored === at) mirrored = -1; return ok; });
}
function mirror() { if (!mirrorT) mirrorT = setTimeout(mirrorNow, Math.max(4000, 30000 - (Date.now() - mirrorLast))); }
const onHide = () => { flush(); if (chg && chg !== mirrored) mirrorNow(); };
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
// Take a saved state into memory in place (S and META stay the objects every module holds).
function adoptState(j) {
  const S0 = ST.set, M0 = ST.meta, { set, meta } = fill(j);
  ST.set = S0; ST.meta = M0;
  for (const k in S0) delete S0[k]; Object.assign(S0, set);
  for (const k in M0) delete M0[k]; Object.assign(M0, meta);
}
// Start-up: take the IndexedDB copy when localStorage lost the state, could not be read, or holds an older state than the copy
// (a write the browser refused). Saved text that could not be read and has no good copy is kept in IndexedDB before anything is
// written over it. Returns { how: 'empty' | 'damaged' | 'newer' | null, issue, parts } (parts: what main.js merges back).
export async function restoreNewer() {
  let out = { how: null, issue: loadIssue, parts: null };
  if (loadIssue === 'newer') return out;      // a later version of the app wrote this: nothing is written until the update arrives
  try {
    const lsAt = +rawLS(LSAT) || 0, empty = !rawLS(LS) && !rawLS(LSC); let j = null;
    const s = await idbGet('state'); if (typeof s === 'string') try { j = JSON.parse(s); } catch (e) { }
    // Custom vocabulary, settings, practice results and deliberate resets
    // can all be valid saves before (or without) a single graded card.
    const good = isObj(j) && j.v === 3 && isObj(j.cards) && isObj(j.meta) &&
      (Object.keys(j.cards).length || Object.keys(isObj(j.meta.log) ? j.meta.log : {}).length ||
        (num(j.at) && j.at > 0 && isObj(j.set) && Array.isArray(j.custom) && Array.isArray(j.decks)));
    const how = !good ? null : empty ? 'empty' : loadIssue === 'damaged' ? 'damaged' : num(j.at) && j.at > lsAt ? 'newer' : null;
    if (how) { adoptState(j); chg = Math.max(Date.now(), num(j.at) ? j.at : 0, lsAt + 1); mainDirty = cardsDirty = true; }
    else if (loadIssue === 'damaged') { const bad = {}; for (const k of [LS, ...tables.flatMap(t => [t.key,t.jkey])]) bad[k] = rawLS(k); await idbSet('bad:' + Date.now(), JSON.stringify(bad)); }
    out = { how, issue: loadIssue, parts: how && isObj(j.parts) ? j.parts : null };
  } catch (e) { }
  loadIssue = null; ready = true; if (mainDirty || cardsDirty) flush();
  return out;
}
// Characters each saved key takes (localStorage counts about two bytes a character; Safari allows about 5 MB in all).
export function storageUse() { const o = {}; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^rc/.test(k)) o[k] = (localStorage.getItem(k) || '').length; } } catch (e) { } return o; }

// ----- review log: one IndexedDB entry per study day, rows of [time, cardId, grade, stateBefore, intervalAfter(days), answerMs, mode]
// Append and undo share one queue. An undo can arrive while the first
// transaction is reading the previous day or writing the last answer.
const logBuf = new Map(), logLoaded = new Map();
const unreadable = Symbol('unreadable log');
let logWrites = Promise.resolve();
function queueLog(k, op) {
  if (!logBuf.has(k)) logBuf.set(k, []);
  logBuf.get(k).push(op);
}
export function logReview(row) { queueLog(dkey(row[0]), { row }); }
export function popLog(id, k = dkey(), at) {
  queueLog(k, { id, at });
  flushLog();
}
function applyLog(rows, ops) {
  if (!ops?.length) return rows;
  const next = rows.slice();
  for (const {row,id,at} of ops) {
    if (row) next.push(row);
    else {
      for (let i = next.length - 1; i >= 0; i--) {
        if (next[i][1] === id && (at == null || next[i][0] === at)) {
          next.splice(i, 1);
          break;
        }
      }
    }
  }
  return next;
}
async function logDayRows(k) {
  if (logLoaded.has(k)) return logLoaded.get(k);
  const rows = await idbGet('log:' + k, unreadable);
  if (rows !== undefined && !Array.isArray(rows)) throw Error('Review history could not be read.');
  logLoaded.set(k, rows || []);
  return logLoaded.get(k);
}
async function logDays() {
  const keys = await idbKeys('log:', null);
  if (!keys) throw Error('Review history is unavailable. Check storage before retrying.');
  return [...new Set([...keys.map(key => key.slice(4)), ...logBuf.keys()])].sort();
}
function flushLog() {
  if (logBuf.size) logWrites = logWrites.then(writeLog);
  return logWrites;
}
async function writeLog() {
  try {
    for (const [k, ops] of logBuf) {
      if (!ownsWriter()) return;
      const count = ops.length;
      const rows = applyLog(await logDayRows(k), ops.slice(0, count));
      if (!ownsWriter()) return;
      if (!await idbSet('log:' + k, rows)) throw Error('History write failed');
      logLoaded.set(k, rows);
      ops.splice(0, count);
      if (!ops.length) logBuf.delete(k);
    }
  } catch {
    // Keep refused changes in memory for a later retry and for export.
    storageEvent(false);
  }
}
export async function readLog(days) {
  await flushLog();
  const keys = await logDays(), out = [];
  for (const k of (days ? keys.slice(-days) : keys)) {
    for (const r of applyLog(await logDayRows(k), logBuf.get(k))) out.push(r);
  }
  return out;
}
export async function clearLog() {
  await flushLog();
  try {
    for (const k of await logDays()) {
      if (!ownsWriter() || !await idbDel('log:' + k)) return false;
      logLoaded.delete(k);
      logBuf.delete(k);
    }
    logLoaded.clear();
    return true;
  } catch { return false; }
}
// A card record as the app expects it: numbers where numbers belong, known flags only. Null for anything that is not a record.
// ft holds when each note, star, flag or suspension was last set (srs.js patchCard); rs when the schedule was last reset.
export function saneCard(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r) || typeof r.s !== 'number' || !isFinite(r.s)) return null;
  for (const k of ['d', 'i', 'e', 'r', 'l', 'p', 't', 'm', 'S', 'D', 'lg', 'rs']) if (k in r && (typeof r[k] !== 'number' || !isFinite(r[k]))) delete r[k];
  if (typeof r.ref==='string') r.ref=r.ref.slice(0,180); else delete r.ref;
  if (r.fl != null && ![1, 2, 3, 4].includes(r.fl)) delete r.fl; if (r.no != null && typeof r.no !== 'string') delete r.no;
  for (const k of ['st', 'su', 'le']) if (k in r && r[k] !== 1) { if (r[k]) r[k] = 1; else delete r[k]; }
  if ('ft' in r) { const f = nums(r.ft); if (Object.keys(f).length) r.ft = f; else delete r.ft; }
  for (const k of keysOf(r)) if (r[k] && typeof r[k] === 'object' && k !== 'ft') delete r[k];
  return r;
}
// A review-log row: a time, a card id and a few numbers or short strings.
const saneRow = r => Array.isArray(r) && r.length <= 12 && num(r[0]) && typeof r[1] === 'string' && r[1].length <= 300 && r.every(x => x == null || num(x) || (typeof x === 'string' && x.length <= 300));
export async function importLog(rows, after = 0) {
  await flushLog();
  const by = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!saneRow(row) || !Number.isFinite(new Date(row[0]).getTime()) || row[0] < after) continue;
    const day = dkey(row[0]);
    if (!by.has(day)) by.set(day, []);
    by.get(day).push(row);
  }
  try {
    for (const [k, incoming] of by) {
      const cur = await logDayRows(k);
      const stamp = r => r[0] + '|' + r[1], seen = new Set(cur.map(stamp));
      const add = [];
      for (const row of incoming) {
        if (seen.has(stamp(row))) continue;
        seen.add(stamp(row));
        add.push(row);
      }
      if (!add.length) continue;
      const all = cur.concat(add).sort((a,b) => a[0] - b[0]);
      if (!ownsWriter() || !await idbSet('log:' + k, all)) return false;
      logLoaded.set(k, all);
      if (JSON.stringify(await idbGet('log:' + k)) !== JSON.stringify(all)) return false;
    }
    return !logBuf.size;
  } catch { return false; }
}
// Drop history from before a reset on another device.
export async function trimLog(before) {
  await flushLog();
  if (logBuf.size) return false;
  try {
    for (const k of await logDays()) {
      const rows = await logDayRows(k), keep = rows.filter(r => r[0] >= before);
      if (keep.length === rows.length) continue;
      if (!ownsWriter()) return false;
      if (keep.length) {
        if (!await idbSet('log:' + k, keep)) return false;
        logLoaded.set(k, keep);
      } else {
        if (!await idbDel('log:' + k)) return false;
        logLoaded.delete(k);
      }
    }
    return true;
  } catch { return false; }
}

export function resetSettings(keep) { const k = {}; for (const x of keep || []) k[x] = S[x]; for (const x in S) delete S[x]; Object.assign(S, clone(DEF), k); save(); }
export function resetMeta() { const m = META0(); for (const k in META) delete META[k]; Object.assign(META, m); save('skill'); }
// z: the time-zone offset when today's log was started, so a streak survives a flight east (game.js).
export const logDay = (k = dkey()) => META.log[k] ??= Object.assign({ n: 0, c: 0, xp: 0, t: 0, nw: 0, rv: 0 }, k === dkey() ? { z: new Date().getTimezoneOffset() } : null);

if (fromV2) setTimeout(() => { try { save('both'); flush(); } catch (e) { } }, 0);
window.addEventListener('pagehide', onHide);
document.addEventListener('visibilitychange', () => { if (document.hidden) onHide(); });
// Ask that the browser keep this site's storage; main.js asks again from a tap, where Safari is more willing, and shows the answer.
export const persisted = () => { try { return navigator.storage && navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(false); } catch (e) { return Promise.resolve(false); } };
export const persist = () => { try { return navigator.storage && navigator.storage.persist ? navigator.storage.persist() : Promise.resolve(false); } catch (e) { return Promise.resolve(false); } };
persist();
