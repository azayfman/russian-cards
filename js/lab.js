import { splitReading as sents } from './pronunciation.js';
import { useNeural, voiceNames } from './neural.js';
import { keypad, enterKey } from './keyboard.js';
import { cardVersion, reference } from './data.js';
import { checkSlot, progressSlot } from './progress-cache.js';
import { ownsWriter } from './writer.js';
// The Texts section: sentence drills, quick reads and reading analysis. Its progress is kept apart from the cards.
import { $, $$, esc, ic, ruH, clamp, rnd, shuffle, plain, norm, headword, dkey, dayAdd, fmtSec, fmtN, pct, studyDayNumber as dn, plural } from './util.js';
import { gradeSentence, tokens as toks, equivalent } from './grading.js';
import { trLabRow } from './translate.js';
import { S, ST, META, save, setS, logDay, idbGet, idbSet } from './store.js';
import { REV, THEM0, CUSTOM0, lessonName, CARDS, D, DICT, loadDict } from './data.js';
import { explainChoice } from './form-names.js';
import { levels, stage, moveStage, creditTyped, explain, hintKind, studyRule } from './adaptive.js';
import { track, undoTrack, lemmaCard, evidence } from './learning.js';
import { beginStep, answerStep, remaining, sample } from './checkpoint.js';
import { newCustom, newDeckId } from './browse.js';
import { sfx, hap, speak, stopSpeak, noRuVoice, voiceInfo, ruVoices } from './audio.js';
import { addXP, celebQ, streak, grantFreeze, questEvent, checkAch } from './game.js';
import { noMotion, stressPressed, pendingStart, currentAction, whileLoading, sheet, sheetUpdate, closeSheets, sheetOpen, modal, closeModal, toast, flash, confetti, pulse, sparkAt, tog, seg, sheetHead, confirmTap, leadCols } from './ui.js';
import { showCeleb, PRAISE, announce, normA } from './session.js';

export const labHooks = { refresh() { }, tab() { return ''; } };
export const QTYPES = ['Main idea', 'Detail', 'Inference', 'Cause and effect', 'Purpose', 'Tone and attitude', 'Meaning in context', 'Order and time', 'Who or what is meant', 'Numbers and amounts'];
const ROLES = [['Best answer', 'ok'], ['Near miss', 'mid'], ['Tempting, but wrong', 'no'], ['Clearly wrong', 'no']];
const nearMisses = n => plural(n, 'near miss', 'near misses');
export const LEVELS = [['x1', '1', 'Notes, signs and short messages'], ['x1p', '1+', 'Announcements, letters, simple news'], ['x2', '2', 'News reports and factual articles'], ['x2p', '2+', 'Longer reports with background and opinion'], ['x3', '3', 'Commentary, argument, implied meaning']];
// Settings arrive from storage and from imported backups, so every one is checked before it is used.
const SET_OPT = { labScope: ['cur', 'upto', 'pick'], labInput: ['choose', 'type', 'mix', 'adaptive'], labN: [20, 10, 30, 50], labEn: ['always', 'after', 'never'], labRule: ['wrong', 'always', 'never'], labQN: [10, 5, 15, 20], labQFeed: ['each', 'end'],
  labGloss: ['after', 'never', 'always'], labAskEn: ['ask', 'always', 'never'], labFont: [1, 0, 2, 3], labSrc: ['lesson', 'exam'], labLevel: LEVELS.map(l => l[0]), labLLevel: LEVELS.map(l => l[0]), labPlays: [0, 2, 1], labExamMin: [60, 45, 90, 0], labExPlays: [2, 1] };      // the first of each is the default
const SET_BOOL = { labHint: true, labTagFirst: false, labRetry: true, labSay: false, labStrike: true, labHalf: false, labTimer: false, labCount: true, labSched: true, labHear: false, labSlow: false, labDict: true, labExStress: false, labExForward: false };
function fixSet() {
  for (const k in SET_OPT) if (!SET_OPT[k].includes(S[k])) S[k] = SET_OPT[k][0];
  for (const k in SET_BOOL) if (typeof S[k] !== 'boolean') S[k] = SET_BOOL[k];
  S.labL = Array.isArray(S.labL) ? [...new Set(S.labL.filter(n => Number.isInteger(n) && n > 0))] : [];
  if (!Number.isInteger(S.labCur) || S.labCur < 0) S.labCur = 0;
}
const nn = (n, w) => n === 1 ? w : w + 's';      // the noun under a count: 1 sentence, 2 sentences
const lname = n => n >= THEM0 ? 'Thematic unit ' + (n - 100) : 'Lesson ' + n;
const lvName = k => 'Level ' + (LEVELS.find(l => l[0] === k) || ['', k])[1];
const EAR_LV = { x1: 'Short messages and announcements', x1p: 'Calls, announcements, simple news', x2: 'News reports, interviews, talks', x2p: 'Longer reports with background and opinion', x3: 'Commentary and argument, with meaning left implied' };      // what each level sounds like, for the listening screens
const TIN = 'autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"';

// ---------------------------------------------------------------- progress (its own storage key)
const KEY = 'rc3l';
const fresh = () => ({ v: 1, seen: {}, miss: {}, tag: {}, typ: {}, lis: [0, 0, 0, 0], lt: {}, pass: {}, day: {}, due: {}, changed: {}, judgments: {}, exposed:{}, choices:{}, ex: [] });      // lt: listening by kind of question, as typ is for reading
const FKEY = /^(?:[sqplh]x?\d+p?|e\d+)$/;      // sentences, quick reads, passages, listening passages, exam forms; h: the quick reads missed by ear (h18 holds q18 ids)
// A missed sentence comes back by itself: one day after the miss, then three, then seven. Right each time, and it is learned.
const IVL = [1, 3, 7];
const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const nums = (a, n) => Array.isArray(a) && a.length >= n && a.every(x => typeof x === 'number' && isFinite(x));
function sane(j) {
  const o = fresh(); if (!obj(j)) return o;
  for (const k of ['seen', 'miss']) if (obj(j[k])) for (const f in j[k]) if (typeof j[k][f] === 'string' && FKEY.test(f) && /^[\w-]*$/.test(j[k][f]) && j[k][f].length % 4 === 0) o[k][f] = j[k][f];
  if (obj(j.tag)) for (const k in j.tag) if (/^\d+:[\w.-]+$/.test(k) && nums(j.tag[k], 2)) o.tag[k] = j.tag[k].slice(0, 2);
  for (const t of ['typ', 'lt']) if (obj(j[t])) for (const k in j[t]) if (/^\d$/.test(k) && +k < QTYPES.length && nums(j[t][k], 4)) o[t][k] = j[t][k].slice(0, 4);
  if (obj(j.pass)) for (const k in j.pass) if (nums(j.pass[k], 3) && /^(?:[pl]x?\d+p?|e\d+):[\w-]{4}$/.test(k)) o.pass[k] = j.pass[k].slice(0, 5);      // best, questions, when, seconds (first reading); the last reread's best
  if (obj(j.day)) for (const k in j.day) if (/^\d{4}-\d\d-\d\d$/.test(k) && nums(j.day[k], 7)) o.day[k] = j.day[k].slice(0, 7);
  if (obj(j.due)) for (const k in j.due) if (/^s\d+:[\w-]{4}$/.test(k) && nums(j.due[k], 2) && j.due[k][1] >= 0 && j.due[k][1] < IVL.length) o.due[k] = j.due[k].slice(0, 2);
  for (const [k,t] of Object.entries(j.changed || {})) {
    const [f,id]=k.split(':');
    if (FKEY.test(f) && /^[\w-]{4}$/.test(id) && Number.isFinite(t)) o.changed[k]=t;
  }
  // Last assessment per sentence. No learner text is kept here.
  for (const [k,r] of Object.entries(j.judgments || {})) {
    if (/^s\d+:[\w-]{4}$/.test(k) && nums(r,6) && [5,6].includes(r[1]) && r.slice(2).every(x=>x===0 || x===1)) o.judgments[k]=r.slice(0,6);
  }
  for (const [k,t] of Object.entries(obj(j.exposed)?j.exposed:{}).slice(0,1500))
    if (/^(?:[pl]x?\d+p?|e\d+):[\w-]{4}$/.test(k) && Number.isFinite(t) && t>0) o.exposed[k]=t;
  for (const [k,a] of Object.entries(obj(j.choices)?j.choices:{}).slice(0,4000))
    if (/^(?:[plqh]x?\d+p?|e\d+):[\w-]{4}:\d{1,2}$/.test(k) && nums(a,4) && a.length===4 && a.every(x=>Number.isInteger(x) && x>=0 && x<=1e6)) o.choices[k]=a.slice();
  if (Array.isArray(j.ex)) o.ex = j.ex.filter(saneEx).map(cleanEx).slice(-60);
  if (nums(j.lis, 4)) o.lis = j.lis.slice(0, 4).map(x => Math.max(0, Math.round(x)));
  return o;
}
const pairs = (x, re) => obj(x) && Object.keys(x).every(k => re.test(k) && nums(x[k], 2));
const saneEx = e => obj(e) && typeof e.t === 'number' && isFinite(e.t) && typeof e.secs === 'number' && isFinite(e.secs) && (e.f === 'mix' || e.f === 'ear' || (typeof e.f === 'string' && FKEY.test(e.f))) && typeof e.est === 'string' && /^(0|x1|x1p|x2|x2p|x3)$/.test(e.est) && pairs(e.lv, /^x[123]p?$/) && pairs(e.ty, /^\d$/);
// Optional parts of a sitting: blanks, time ran out, passages repeated, and what was picked (so it can be reviewed again). A bad one is dropped, not the sitting.
// A listening sitting (f 'ear') also keeps its conditions: pl, the plays each passage was allowed; sl, slower speech was used.
const okPart = p => Array.isArray(p) && p.length === 5 && FKEY.test(p[0]) && /^[\w-]{4}$/.test(p[1]) && /^x[123]p?$/.test(p[2]) && Array.isArray(p[3]) && p[3].every(x => x === null || (Number.isInteger(x) && x >= 0 && x < 4)) && Array.isArray(p[4]) && p[4].length === p[3].length && p[4].every(o => Array.isArray(o) && o.length === 4 && [0, 1, 2, 3].every(r => o.includes(r)));
function cleanEx(e) { const o = { t: e.t, secs: e.secs, f: e.f, est: e.est, lv: e.lv, ty: e.ty }; for (const k of ['bl', 'up', 'rep', 'pl', 'sl']) if (Number.isInteger(e[k]) && e[k] > 0 && (k !== 'pl' || e[k] < 10)) o[k] = e[k]; if (Array.isArray(e.parts) && e.parts.length && e.parts.every(okPart)) o.parts=e.parts;
  if (e.forward===true) o.forward=true;
  for (const k of ['unseen','fresh','repeat','plays']) if (Number.isInteger(e[k]) && e[k]>=0 && e[k]<500) o[k]=e[k]; return o; }
// A missed sentence with no day of its own (missed before the schedule existed, or while it was switched off) is due at once.
function adopt() { const d = dn(); for (const f in LB.miss) if (f[0] === 's') for (const id of ids(LB.miss[f])) LB.due[f + ':' + id] ??= [d, 0]; }
export let LB = fresh();
// A store this version cannot read (damaged, or from a newer version) is copied aside before anything can be written over it.
let BADSTORE = false;      // then the IndexedDB copy is offered as if the store were missing
{ let raw = null; try { raw = localStorage.getItem(KEY); const j = JSON.parse(raw || 'null'); if (j && j.v === 1) LB = sane(j); else if (raw && raw !== 'null') throw 0; } catch (e) { BADSTORE = !!raw; try { if (raw && localStorage.getItem(KEY + '.bad') == null) localStorage.setItem(KEY + '.bad', raw); } catch (e2) { } } }
{ const old = Date.now() - 120 * 864e5; for (const k in LB.changed) if (LB.changed[k] < old && !(LB.miss[k.split(':')[0]] || '').includes(k.split(':')[1])) delete LB.changed[k]; }      // an answer's stamp only matters for a while; a current miss keeps its own
// Keep failed saves and practice checkpoints apart so one failed write
// cannot revive an exam the learner has already submitted.
const texts = progressSlot(KEY);
const XKEY = 'rc3x', XLKEY = 'rc3xl', PKEY = 'rc3p';
const drafts = { x:progressSlot(XKEY), xl:progressSlot(XLKEY), p:progressSlot(PKEY) };
const examSlot = lis => lis ? drafts.xl : drafts.x;
let saveT = 0, mirT = 0, SETS = {}, SAVED = JSON.stringify(LB);
function mirrorLab(now = false) {
  clearTimeout(mirT);
  const write = () => {
    mirT = 0;
    if (!ownsWriter()) return;
    const { x, xl, p } = drafts;
    idbSet('lab', JSON.stringify({ lb:SAVED, x:x.read(), p:p.read(), xl:xl.read() }));
  };
  if (now) write();
  else mirT = setTimeout(write, 4000);
}
function flushLab() {
  if (!ownsWriter()) return;
  clearTimeout(saveT);
  const j = JSON.stringify(LB);
  if (j === SAVED && !texts.failed()) return;
  if (!texts.store(j)) return;
  SAVED = j;
  mirrorLab();
}
export function verifyTexts() {
  flushLab();
  return checkSlot(texts, LB, fresh, sane);
}
export const textsReady = Promise.all([texts, ...Object.values(drafts)].map(slot => slot.ready))
  .then(async ([repaired, ...resumed]) => {
    if (!ownsWriter()) return;
    if (repaired) {
      const raw = texts.read(), j = JSON.parse(raw || 'null');
      if (j?.v === 1) {
        SAVED = raw;
        LB = sane(j);
        SETS = {};
        adopt();
      }
    } else if (texts.read() == null || BADSTORE) {
      const raw = await idbGet('lab');
      if (!ownsWriter() || (texts.read() != null && !BADSTORE)) return;
      const j = JSON.parse(raw || 'null');
      if (!obj(j)) return;
      const lb = JSON.parse(j.lb || 'null');
      if (lb?.v === 1) labImport(lb, false);
      Object.entries(drafts).forEach(([key, slot], index) => {
        if (!resumed[index] && typeof j[key] === 'string' && slot.read() == null) slot.store(j[key]);
      });
    }
    if (repaired || resumed.some(Boolean)) mirrorLab(true);
    if (labHooks.tab() === 'lab' && !LS) renderLab();
  }).catch(() => {});
const persist = () => { clearTimeout(saveT); saveT = setTimeout(flushLab, 400); };
// Another tab saved Texts progress: merge it in, so neither tab's work is lost when the other one writes next. SAVED is what storage now
// holds, so the merge is written back only when it adds something the other tab did not have.
window.addEventListener('storage', e => { if (e.key !== KEY || !e.newValue || e.newValue === SAVED) return; let j = null; try { j = JSON.parse(e.newValue); } catch (x) { } if (!obj(j) || j.v !== 1) return; SAVED = e.newValue; labImport(j, false); });
function saveOnHide() {
  if (!ownsWriter()) return;
  flushLab(); exSave(); psSave();
  if (mirT) mirrorLab(true);
}
window.addEventListener('pagehide', saveOnHide);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveOnHide(); });
const tk = (n, key) => n + ':' + key;
const ids = s => { const o = []; for (let i = 0; i + 4 <= (s || '').length; i += 4) o.push(s.slice(i, i + 4)); return o; };
adopt();
const seenOf = f => SETS['s' + f] ??= new Set(ids(LB.seen[f]));
const missOf = f => SETS['m' + f] ??= new Set(ids(LB.miss[f]));
// The string keeps the order of the last sighting: an item answered again moves to the end, so its front is always what was practised longest ago.
function markSeen(f, id) { const s = seenOf(f); if (s.has(id)) { const a = ids(LB.seen[f]).filter(x => x !== id); a.push(id); LB.seen[f] = a.join(''); return; } s.add(id); LB.seen[f] = (LB.seen[f] || '') + id; }
function setMiss(f, id, on) { const s = missOf(f);
  LB.changed[f+':'+id]=Date.now();      // every graded attempt: in a two-device merge the newest one decides
  if (on === s.has(id)) return; on ? s.add(id) : s.delete(id); LB.miss[f] = [...s].join(''); }
const today = () => LB.day[dkey()] ??= [0, 0, 0, 0, 0, 0, 0];      // sentences, right, quick reads, best, passage questions, best, seconds
export const labExport = () => JSON.parse(JSON.stringify(LB));
export function labImport(j, replace) {
  const o = sane(j); if (replace) { LB = o; exDrop(); psDrop(); } else {
    // Older backups lack timestamps. Keep their misses unless a newer attempt
    // resolved one. For newer data the same attempt owns the miss and its due time.
    const files=new Set([...Object.keys(LB.miss),...Object.keys(o.miss)]);
    for (const f in o.seen) LB.seen[f]=[...new Set([...ids(LB.seen[f]),...ids(o.seen[f])])].join('');
    for (const f of files) {
      const a=new Set(ids(LB.miss[f])), b=new Set(ids(o.miss[f])), seen=new Set(ids(LB.seen[f[0] === 'h' ? 'q' + f.slice(1) : f]));      // a listening miss belongs to a quick read
      for (const id of new Set([...a,...b])) {
        const k=f+':'+id, local=LB.changed[k]||0, remote=o.changed[k]||0;
        if (!seen.has(id)) { a.delete(id); continue; }
        if (remote>local || (!local && !remote && b.has(id))) {
          if (b.has(id)) a.add(id); else a.delete(id);
          if (o.due[k]) LB.due[k]=o.due[k]; else delete LB.due[k];
        }
      }
      LB.miss[f]=[...a].join('');
    }
    for (const [key,at] of Object.entries(o.changed)) LB.changed[key]=Math.max(at,LB.changed[key]||0);
    for (const [key,row] of Object.entries(o.judgments)) if (!LB.judgments[key] || LB.judgments[key][0] < row[0]) LB.judgments[key]=row;
    for (const [k,t] of Object.entries(o.exposed)) LB.exposed[k]=Math.max(LB.exposed[k]||0,t);
    for (const [k,a] of Object.entries(o.choices)) LB.choices[k]=a.map((x,i)=>Math.max(x,LB.choices[k]?.[i]||0));
    for (const k in o.tag) { const a = LB.tag[k]; if (!a || a[0] + a[1] < o.tag[k][0] + o.tag[k][1]) LB.tag[k] = o.tag[k]; }
    for (const t of ['typ', 'lt']) for (const k in o[t]) { const a = LB[t][k], n = x => x[0] + x[1] + x[2] + x[3]; if (!a || n(a) < n(o[t][k])) LB[t][k] = o[t][k]; }
    if (o.lis.reduce((a, b) => a + b, 0) > LB.lis.reduce((a, b) => a + b, 0)) LB.lis = o.lis;
    for (const k in o.pass) if (!LB.pass[k] || LB.pass[k][2] < o.pass[k][2]) LB.pass[k] = o.pass[k];
    for (const k in o.day) if (!LB.day[k] || LB.day[k][0] + LB.day[k][2] + LB.day[k][4] < o.day[k][0] + o.day[k][2] + o.day[k][4]) LB.day[k] = o.day[k];
    for (const k in LB.due) { const [f, id] = k.split(':'); if (!ids(LB.miss[f]).includes(id)) delete LB.due[k]; }
    const have = new Set(LB.ex.map(e => e.t)); for (const e of o.ex) if (!have.has(e.t)) LB.ex.push(e); LB.ex.sort((a, b) => a.t - b.t); LB.ex = LB.ex.slice(-60);
  }
  adopt(); SETS = {}; flushLab();
}
// A reset also clears what Texts wrote into the shared evidence: its grammar, reading and listening topics and their notebook entries.
const LABTOPIC = /^(grammar|text|ear)\|/;
export function labReset() {
  delete META.stages; META.stagesReset = Date.now(); const ev = evidence(); for (const k in ev.topics) if (LABTOPIC.test(k)) delete ev.topics[k]; ev.misses = ev.misses.filter(m => !LABTOPIC.test(m.topic || ''));
  save(); LB = fresh(); SETS = {}; flushLab(); exDrop(); psDrop(); try { localStorage.removeItem(OWNKEY); } catch (e) { }
}

// ---------------------------------------------------------------- content
let IX = null, loadingIndex = null;
const FILES = {};
// Study, Texts, search and the notebook can ask for this at the same
// time. Leave a failed index readable to callers and allow a new attempt.
export async function labIndex() {
  if (IX?.ok) return IX;
  return loadingIndex ??= reference('data/lab/index.json').then(j => {
    const ok = !!j && obj(j.s);
    IX = ok ? j : {s:{}};
    for (const k of ['q','p','l','e']) if (!obj(IX[k])) IX[k] = {};
    IX.ok = ok;
    return IX;
  }).finally(() => { loadingIndex = null; });
}
async function withIndex(open) {
  const current = currentAction(), ix = await whileLoading(labIndex(),'Loading Texts…');
  if (!current()) return;
  if (!ix.ok) return toast('Couldn’t load Texts', 'Check your connection and try again.', 'info');
  open();
}
let LOADERR = false;
function prune(name, j) {
  const pk = /^[ple]/.test(name), ok = new Set((j.items || []).map(it => pk ? it.id : it[0])); let ch = false;
  if (pk) for (const k in LB.pass) if (k.startsWith(name + ':') && !ok.has(k.slice(name.length + 1))) { delete LB.pass[k]; ch = true; }
  for (const [kind, nm] of [['seen', name], ['miss', name], ...(name[0] === 'q' ? [['miss', 'h' + name.slice(1)]] : [])]) { const cur = LB[kind][nm]; if (!cur) continue; const kept = ids(cur).filter(i => ok.has(i)).join(''); if (kept !== cur) { if (kept) LB[kind][nm] = kept; else delete LB[kind][nm]; delete SETS['m' + nm]; ch = true; } }
  if (name[0] === 's') for (const k in LB.due) if (k.startsWith(name + ':') && !ok.has(k.slice(name.length + 1))) { delete LB.due[k]; ch = true; }
  if (ch) { delete SETS['s' + name]; delete SETS['m' + name]; persist(); }
}
async function file(name) {
  if (FILES[name]) return FILES[name];
  const j = await reference(`data/lab/${name}.json`);
  if (!j || !Array.isArray(j.items)) { LOADERR = true; return null; }
  if (!FILES[name]) { FILES[name] = j; prune(name, j); }
  return FILES[name];
}
let SWEPT = false;      // once per visit, every file the reader has touched is checked against its present contents
const hashStr = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
// A file the index no longer lists (a lesson's sentences rebuilt away) takes its records with it, so no due row is left that can never clear.
const inIx = f => !!(IX[f[0] === 'h' ? 'q' : f[0]] || {})[f.slice(1)];
function dropGone() {
  if (!IX || !IX.ok) return; let ch = false; const drop = (o, k) => { delete o[k]; ch = true; };
  for (const kind of ['seen', 'miss']) for (const f in LB[kind]) if (!inIx(f)) drop(LB[kind], f);
  for (const o of [LB.due, LB.pass, LB.changed]) for (const k in o) if (!inIx(k.split(':')[0])) drop(o, k);
  if (ch) { SETS = {}; persist(); }
}
function sweep() { if (SWEPT) return; SWEPT = true; const sig = hashStr(JSON.stringify(IX)); let last = null; try { last = localStorage.getItem('rc3sw'); } catch (e) { } if (last === sig) return; dropGone(); const fs = [...new Set([...Object.keys(LB.seen), ...Object.keys(LB.miss), ...Object.keys(LB.pass).map(k => k.split(':')[0]), ...Object.keys(LB.due).map(k => k.split(':')[0])])].filter(f => (IX[f[0]] || {})[f.slice(1)]); const done = () => { try { localStorage.setItem('rc3sw', sig); } catch (e) { } }; if (!fs.length) return done(); const before = JSON.stringify([LB.seen, LB.miss, Object.keys(LB.pass).length]); Promise.all(fs.map(file)).then(results => { if (results.every(Boolean)) done(); if (JSON.stringify([LB.seen, LB.miss, Object.keys(LB.pass).length]) !== before && labHooks.tab() === 'lab' && !LS) renderLab(); }); }
export const labCur = () => S.labCur || S.cur;
const lessonKeys = kind => Object.keys(IX[kind]).filter(k => /^\d+$/.test(k)).map(Number).sort((a, b) => a - b);
function scopeLessons(kind = 's') {
  const all = lessonKeys(kind), cur = labCur(), rv = REV(cur);
  if (S.labScope === 'pick' && S.labL.length) return all.filter(n => S.labL.includes(n));      // what the learner chose, even if it has nothing of this kind
  if (S.labScope === 'upto') return all.filter(n => n <= cur);
  if (rv) return all.filter(n=>rv.includes(n));
  return all.includes(cur) ? [cur] : [];
}
function scopeText() {
  const cur = labCur(), ls = scopeLessons('s');
  if (S.labScope === 'pick' && S.labL.length) return [ls.length === 1 ? lname(ls[0]) : ls.length + ' lessons picked', 'Only the lessons you chose'];
  if (S.labScope === 'upto') return [cur === 1 ? 'Lesson 1' : 'Lessons 1–' + (cur >= THEM0 ? '38 and ' + (cur === THEM0 ? 'unit T1' : 'units T1–T' + (cur - 100)) : cur), 'Everything up to ' + lname(cur).toLowerCase() + ', mixed'];
  const one = ls.length === 1 ? ls[0] : null;
  return [one ? lname(one) + ' · ' + lessonName(one) : lname(cur), one && one !== cur ? 'The nearest lesson with sentences' : S.labCur ? 'Chosen for this section' : 'Follows your current lesson'];
}
const sTotal = n => (IX.s[n] || []).reduce((a, t) => a + t[2], 0);
const doneIn = (f, total) => Math.min(total, seenOf(f).size);
const missCount = kind => Object.keys(LB.miss).filter(f => f[0] === kind).reduce((a, f) => a + missOf(f).size, 0);
const dueKeys = () => { if (!S.labSched) return []; const d = dn(); return Object.keys(LB.due).filter(k => LB.due[k][0] <= d); };
function nextDue() { let m = Infinity; for (const k in LB.due) m = Math.min(m, LB.due[k][0]); const n = m - dn(); return !isFinite(m) ? '' : n <= 1 ? 'The next ones return tomorrow.' : `The next ones return in ${n} days.`; }
// Right again: the sentence returns after a longer gap, and after the last gap it is learned.
function schedRight(f, id) { const k = f + ':' + id, r = S.labSched && LB.due[k]; if (r && r[0] > dn()) return; if (r && r[1] + 1 < IVL.length) { LB.due[k] = [dn() + IVL[r[1] + 1], r[1] + 1]; LB.changed[k]=Date.now(); } else { delete LB.due[k]; setMiss(f, id, false); } }
async function dueItems(max, ls) { const out = [], only = ls && new Set(ls.map(n => 's' + n)); for (const k of shuffle(dueKeys())) { if (out.length >= max) break; if (only && !only.has(k.split(':')[0])) continue; const [f, id] = k.split(':'), d = await file(f), it = d && d.items.find(i => i[0] === id); if (it) out.push({ f, n: d.n, it, tag: d.tags[it[1]], due: true }); } return out; }

// ---------------------------------------------------------------- listening: the text is spoken a sentence at a time
let practice='natural';
const SP = { tok: 0, on: false, part: false, i: 0, list: [], keys: [], turn: [], plays: 0 };
// A sentence ends at . ! ? or … only where the next word starts a new one: «…», she said and a mid-sentence ellipsis stay whole.
const courseDeaf=()=>!S.native && noRuVoice();
// Dialogue uses alternating voices and a longer pause between speakers. turn: whose line a sentence belongs to (-1 for plain narration).
function spLoad(list, keys, turn) {
  spHalt(); list = list.filter(Boolean); if (!turn) { let k = -1; turn = list.map(t => { if (/^[—–]/.test(plain(t).trim())) k++; return k; }); }
  Object.assign(SP, { part: false, i: 0, list, keys: keys || [], turn, plays: 0, paid: false, started: false, heard: false, failed:false });      // heard: the voice has really spoken in this passage
}
// A passage's sentences for the player: a paragraph that opens with a dash is a speaker's line.
function spPass(P) { let k = -1; spLoad(P.ru.flat(), P.ru.flatMap((x, pi) => x.map((t, si) => pi + '.' + si)), P.ru.flatMap(x => { const d = /^[—–]/.test(plain(x[0] || '').trim()); if (d) k++; return x.map(() => d ? k : -1); })); }
let spWake = null, SPOKE = false;      // SPOKE: the reader has started a play by hand, so the voice is allowed to start by itself from now on
function wakeOn() { try { if (!spWake && navigator.wakeLock) navigator.wakeLock.request('screen').then(x => { if (SP.on && !spWake) spWake = x; else x.release(); }).catch(() => { }); } catch (e) { } }
function wakeOff() { try { spWake && spWake.release(); } catch (e) { } spWake = null; }
function spHalt() { SP.tok++; SP.pend = false; wakeOff(); if (SP.on) { SP.on = false; stopSpeak(); } }
// A second tap on Back while the first is still waiting to resume steps back again, and the play goes on.
function spJump(i) { const was = SP.on || SP.pend; spHalt(); SP.part = true; SP.i = clamp(i, 0, Math.max(0, SP.list.length - 1)); spDraw(); if (was) { SP.pend = true; const tok = SP.tok; setTimeout(() => { if (tok === SP.tok && LS) { SP.pend = false; spRun(SP.i); } }, 160); } }
document.addEventListener('visibilitychange', () => { if (document.hidden && SP.on) { spHalt(); spDraw(); } });      // the phone was locked or the app left: the play is paused, not lost
// Once the answers are in, the passage can be heard as often as wanted. A listening exam has its own rule: two plays (or one), no pausing.
const spLimit = () => !LS || LS.fin || (LS.mode === 'quick' && LS.cur && LS.cur.done) ? 0 : LS.ex ? LS.ex.plays || 0 : S.labPlays;
// A play counts only once the voice has really started: a refused voice, or a stalled download, gives the play back.
function spRefund() {
  if (SP.paid) SP.plays=Math.max(0,SP.plays-1);
  SP.paid=false; SP.failed=true; SP.part=false; SP.i=0;
  if (LS?.ex?.lis && !LS.fin) { LS.ex.hold=true; exSave(); }
  toast('Playback interrupted', 'Play refunded. Tap to try again.', 'info');
}
const completedPlays=()=>Math.max(0,SP.plays-Number(!!SP.paid));
// Permission is per reading and cannot override the global preference.
const privateReading=()=>!!LS?.own && !LS.remote;
function blockedReading() {
  if (!privateReading() || (S.native && useNeural()) || !noRuVoice(true)) return false;
  const msg='No on-device Russian voice';
  if ($('#lplt')) $('#lplt').textContent=msg;
  toast(msg,'Install a Russian voice or continue reading without audio.','info');
  return true;
}
async function spRun(from) {
  const tok = ++SP.tok; SP.on = true; SP.part = true; SP.started = false; wakeOn();      // the screen must not lock in the middle of a passage
  setTimeout(() => { if (tok === SP.tok && SP.on && !SP.started) { spHalt(); spRefund(); spDraw(); } }, S.native ? (useNeural() ? 65000 : 18000) : 5000);
  for (let i = from; i < SP.list.length; i++) {
    SP.i = i; spDraw(); const t = SP.list[i], who = SP.turn[i], next = SP.turn[i + 1]; if (S.labSlow && LS && LS.ex && !LS.fin) LS.ex.slow = 1;      // an exam heard at the slower speed says so in its result
    const mode=spLimit() || LS?.ex ? 'natural' : practice;
    let began;
    const ok=await speak(t, { force: true, tts: true, passage: true, wordByWord:mode==='words', dynamic:!!LS?.own,localOnly:privateReading(), rate: S.labSlow ? .8 : 1, pitch: who >= 0 && who % 2 ? .8 : 1, alt: who >= 0 && who % 2 === 1, max: 5000 + t.length * 260, onstart: () => { if (tok === SP.tok) { SP.started=true; began=Date.now(); spDraw(); } } });
    if (tok !== SP.tok) return;
    if (!ok) { spHalt(); spRefund(); spDraw(); return; }
    if (mode==='shadow' && began) {
      const label=$('#lplt');
      if (label) label.textContent='Your turn · repeat aloud';
      await new Promise(r=>setTimeout(r,clamp(Date.now()-began+700,1400,30000)));
      if (tok!==SP.tok) return;
    }
    await new Promise(r => setTimeout(r, next != null && next !== who ? 700 : 240)); if (tok !== SP.tok) return;
  }
  SP.on = false; SP.part = false; SP.i = 0; wakeOff();
  if (!SP.started) spRefund();
  else {
    SP.failed=false; SP.heard=true; SP.paid=false;
    if (LS?.ex?.lis && !LS.fin) {
      LS.ex.hold=false;
      expose(LS.ex.parts[LS.ex.pi]); exSave();
    }
  }
  spDraw();
}
function spToggle(auto) {
  if (SP.on) { if (spLimit() && SP.started) { toast('No pausing when plays are limited', 'As in the exam', 'info'); return; } spHalt(); sfx('tap'); if (!SP.started && SP.paid) { SP.plays = Math.max(0, SP.plays - 1); SP.paid = false; } return spDraw(); }      // a voice that never started can always be stopped, and costs no play
  if (!SP.list.length || blockedReading()) return;
  if (auto && (!SPOKE || spLimit())) return;      // the first play of a visit needs a tap, and a limited play is never spent for the reader
  if ((LS?.own ? !(S.native && useNeural()) && noRuVoice() : courseDeaf())) { if (LS?.ex?.lis && !LS.fin) LS.ex.hold=true; spDraw(); if (!auto) { toast('No Russian voice on this device', 'On an iPhone: Settings, Accessibility, Spoken Content, Voices', 'info'); sfx('err'); } return; }
  if (!SP.part) { const lim = spLimit(); if (lim && SP.plays >= lim) { toast(lim === 1 ? 'It plays once only' : 'Both plays are used', 'Answer from what you heard', 'info'); sfx('err'); return; } SP.plays++; SP.paid = true; SP.i = 0; }
  if (!auto) SPOKE = true; spRun(SP.i);
}
// After the answers: one sentence (or the few a question rests on) played on its own.
async function spOnly(ix) {
  if (spLimit() || !ix.length || blockedReading()) return; spHalt(); const tok = ++SP.tok; SP.on = true; SP.part = true;
  SP.failed=false;
  for (const i of ix) {
    SP.i=i; spDraw();
    const t=SP.list[i], ok=await speak(t,{force:true,tts:true,passage:true,dynamic:!!LS?.own,localOnly:privateReading(),
      rate:S.labSlow ? .8 : 1, max:5000+t.length*260});
    if (tok!==SP.tok) return;
    if (!ok) { SP.failed=true; toast('No audio played','Check the selected voice or continue reading.','info'); break; }
    await new Promise(r=>setTimeout(r,240));
    if (tok!==SP.tok) return;
  }
  SP.on = false; SP.part = false; SP.i = 0; spDraw();
}
// A redraw keeps the reader's place: the first sentence or question on screen stays where it was, whatever changed above it.
function keepPlace(draw) {
  const top = lbody.getBoundingClientRect().top, a = $$('.sn, .pq', lbody).find(x => x.getBoundingClientRect().bottom > top + 4), key = a && (a.dataset.s ? `.sn[data-s="${a.dataset.s}"]` : '#' + a.id), off = a ? a.getBoundingClientRect().top - top : 0, y = lbody.scrollTop;
  draw(); const b = key && $(key, lbody); if (b) lbody.scrollTop += b.getBoundingClientRect().top - lbody.getBoundingClientRect().top - off; else lbody.scrollTop = y;
}
function spDraw() {
  const b = $('#lplb'); if (!b) return; const n = SP.list.length, lim = spLimit(), left = lim ? Math.max(0, lim - SP.plays) : 0, spent = !!lim && !SP.part && !left;
  b.innerHTML = SP.on && !lim ? ic('pause') : ic(SP.on ? 'volume' : 'play', 'fill'); b.setAttribute('aria-label', SP.on ? (lim ? 'Playing' : 'Pause') : 'Play'); b.disabled = spent;      // the pause glyph is two strokes, which a filled icon would not draw
  $('#lplt').textContent = SP.on && !SP.started && useNeural() && S.native ? 'Preparing voice…' : SP.on ? `Sentence ${SP.i + 1} of ${n}` : SP.part ? `Paused at sentence ${SP.i + 1} of ${n}` : SP.failed ? 'Audio stopped · tap to retry' : spent ? 'No plays left' : SP.plays ? 'Play it again' : 'Tap to listen';
  $('#lpls').textContent = LS?.ex?.hold && !SP.on ? 'Clock paused until playback succeeds' : lim ? (left ? `${left} play${left > 1 ? 's' : ''} left` : SP.part ? 'This is the last play' : 'Answer from what you heard') : SP.plays ? `Played ${SP.plays} time${SP.plays > 1 ? 's' : ''}` : `${n} sentence${n > 1 ? 's' : ''}`;
  $('#lplf').style.width = (SP.on || SP.part ? (SP.i + (SP.on ? .5 : 0)) / Math.max(1, n) * 100 : 0) + '%';
  const k = $('#lplk'); if (k) k.disabled = SP.on || SP.part ? SP.i === 0 : !(SP.plays && !lim);      // idle after a play, Back replays the last sentence
  $$('.sn.sp', lbody).forEach(x => x.classList.remove('sp'));
  if ((SP.on || SP.part) && SP.keys[SP.i]) { const e = $(`.sn[data-s="${SP.keys[SP.i]}"]`, lbody); if (e) { e.classList.add('sp'); const a = e.getBoundingClientRect(), v = lbody.getBoundingClientRect(), pt = $('#ptext').getBoundingClientRect(); if (SP.on && !GLW && pt.bottom > v.top + 60 && pt.top < v.bottom - 60 && (a.top < v.top || a.bottom > v.bottom)) e.scrollIntoView({ block: 'nearest', behavior: noMotion() ? 'instant' : 'smooth' }); } }      // follow the voice only while the text itself is on screen
}
const practiceH=()=>spLimit() || LS?.ex ? '' : `<div class="seg speech-practice" role="group" aria-label="Listening practice">${[['natural','Natural'],['words','Word by word'],['shadow','Repeat after']].map(([mode,label])=>`<button data-act="labPractice" data-k="${mode}" class="${practice===mode?'on':''}" aria-pressed="${practice===mode}">${label}</button>`).join('')}</div>`;
const playerH = mini => `<div class="lplayer${mini ? ' mini' : ''}"><button class="lplay" id="lplb" data-act="labPlay" aria-label="Play">${ic('play', 'fill')}</button><div class="lpinfo"><b id="lplt"></b><small id="lpls"></small><div class="lpbar"><i id="lplf"></i></div></div>${spLimit() ? '' : `<button class="ibtn" id="lplk" data-act="labPlayBack" aria-label="Back one sentence" disabled>${ic('undo')}</button>`}<button class="lpsp" id="lpsp" data-act="labSpeed" aria-label="${S.labSlow ? '0.8×' : '1×'} · Slower speech" aria-pressed="${!!S.labSlow}">${S.labSlow ? '0.8×' : '1×'}</button></div>${practiceH()}`;

// ---------------------------------------------------------------- the mock exam: what it is built from, and where an unfinished one is kept
const LVK = LEVELS.map(l => l[0]);
const estName = k => k === '0' ? 'Below 1' : (LEVELS.find(l => l[0] === k) || ['', k])[1];
function exSave() { if (!ownsWriter()) return;
  const s = LS, ex = s && s.ex; if (!ex || s.fin) return; if (ex.lis) ex.parts[ex.pi].plays = completedPlays();      // the plays used on the passage on screen
  examSlot(ex.lis).store(JSON.stringify({ v: 1, form: ex.form, pi: ex.pi, forward:ex.forward, hold:ex.hold, used: Math.round(ex.used), limit: ex.limit, rep: ex.rep || 0, pl: ex.plays || 0, sl: ex.slow ? 1 : 0, t: Date.now(), parts: ex.parts.map(p => [p.f, p.P.id, p.lv, p.pick, p.ord, p.struck.map(x => [...x]), p.plays || 0, p.exposure||'']) }));
  mirrorLab();
}
function exSaved(lis) {
  try {
    const j = JSON.parse(examSlot(lis).read() || 'null');
    if (obj(j) && j.v === 1 && typeof j.form === 'string' && (lis ? j.form === 'ear' : /^(mix|e\d+)$/.test(j.form)) && typeof j.used === 'number' && j.used >= 0 && Array.isArray(j.parts) && j.parts.length && j.parts.every(p => Array.isArray(p) && typeof p[0] === 'string' && FKEY.test(p[0]) && typeof p[1] === 'string' && Array.isArray(p[3]) && Array.isArray(p[4]))) return j;
  } catch (e) { }
  return null;
}
function exDrop(lis) {
  if (lis !== true) drafts.x.store(null);
  if (lis !== false) drafts.xl.store(null);
  mirrorLab();
}
// A passage with answers not yet submitted is kept the same way, so a reload or an evicted app does not lose them (Today keeps its own).
function psSave() { if (!ownsWriter()) return;
  const s = LS; if (!s || s.mode !== 'deep' || s.ex || s.today || s.fin || (!s.pick.some(p => p != null) && !(s.listen && completedPlays()))) return;      // plays used under a limit are kept too
  drafts.p.store(JSON.stringify({ v: 1, f: s.f, id: s.P.id, listen: !!s.listen, pick: s.pick, ord: s.ord, struck: s.struck.map(x => [...x]), secs: Math.round((Date.now() - s.t0) / 1000), plays: completedPlays(), t: Date.now() }));
  mirrorLab();
}
function psSaved() { try { const j = JSON.parse(drafts.p.read() || 'null'); if (obj(j) && j.v === 1 && typeof j.f === 'string' && FKEY.test(j.f) && /^[pl]/.test(j.f) && typeof j.id === 'string' && Array.isArray(j.pick) && Array.isArray(j.ord) && j.pick.length === j.ord.length) return j; } catch (e) { } return null; }
function psDrop() { drafts.p.store(null); mirrorLab(); }
// A sitting with more than a third of its questions blank gives no level, does not use up its form, and is left out of "last time".
const exSum = e => { let b = 0, n = 0; for (const k in e.lv) { b += e.lv[k][0]; n += e.lv[k][1]; } return [b, n]; };
const exCounts = e => !(e.bl > exSum(e)[1] / 3);
const isEar = e => e.f === 'ear';      // a listening sitting
const exLast = lis => LB.ex.filter(e => exCounts(e) && !e.rep && isEar(e) === !!lis).pop();
const XWANT = { x1: 6, x1p: 6, x2: 6, x2p: 6, x3: 6 };      // questions per level on the prepared forms
// One exam put together from the passages of each level (p: to read, l: to hear), about six questions a level. A level whose passages
// are all met lends the one met longest ago, and rep counts those.
function ladder(kind) {
  const list = []; let rep = 0;
  for (const k of LVK) {
    const f = kind + k, all = IX[kind][k] || [], when = p => (LB.pass[f + ':' + p[0]] || [0, 0, 0])[2], un = all.filter(p => !LB.pass[f + ':' + p[0]]);
    const pool = un.length ? un : all.slice().sort((a, b) => when(a) - when(b)).slice(0, 1); if (!un.length && all.length) rep++;
    let q = 0; for (const p of pool) if (!q || Math.abs(q + p[4] - XWANT[k]) < Math.abs(q - XWANT[k])) { list.push([f, p[0], k]); q += p[4]; }
  }
  return { list, rep };
}
const exQs = list => list.reduce((a, [f, id, k]) => a + ((IX[f[0]][k] || []).find(p => p[0] === id) || [0, 0, 0, 0, 0])[4], 0);
const exTop = list => list.reduce((a, x) => LVK.indexOf(x[2]) > LVK.indexOf(a) ? x[2] : a, 'x1');      // the highest level an exam reaches
// Which exam comes next. Reading: a prepared form not yet taken, then one put together from the ladder, about as long as a form; only
// when most levels have run out does the form taken longest ago come back. Listening has no prepared forms: always from the passages by ear,
// climbing from level 1 to the highest level written.
function exPlan(lis) {
  if (!IX) return null;
  if (lis) { const { list, rep } = ladder('l'); return list.length ? { form: 'ear', kind: 'ear', list, rep } : null; }
  const forms = Object.keys(IX.e).sort((a, b) => a - b).map(n => 'e' + n), took = f => LB.ex.reduce((a, e) => e.f === f && exCounts(e) ? Math.max(a, e.t) : a, 0), open = forms.filter(f => !took(f));
  if (open.length) return { form: open[0], kind: 'new', left: open.length };
  const { list, rep } = ladder('p');
  if (LVK.every(k => list.some(x => x[2] === k)) && (rep < 3 || !forms.length)) return { form: 'mix', kind: 'mix', list, rep };
  if (forms.length) return { form: forms.slice().sort((a, b) => took(a) - took(b))[0], kind: 'again' };
  return list.length >= 3 ? { form: 'mix', kind: 'mix', list, rep } : null;
}

// ---------------------------------------------------------------- the Texts screen
const ring = (p, label) => { const C = 2 * Math.PI * 42; return `<div class="ring"><svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="42"/><circle class="fg" cx="50" cy="50" r="42" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - clamp(p, 0, 1))}"/></svg><b><span>${Math.round(p * 100)}%<small>${label}</small></span></b></div>`; };
export function renderLab() {
  fixSet();
  const el = $('#v-lab');
  if (!IX) {
    el.innerHTML = '<div class="top"><h1 class="ru" lang="ru">Тексты</h1><p role="status">Loading…</p></div>';
    labIndex().then(() => { if (labHooks.tab() === 'lab') renderLab(); });
    return;
  }
  const top = `<div class="top"><h1 class="ru" lang="ru">Тексты</h1><button class="ibtn" data-act="labStats" aria-label="Progress in this section">${ic('chart')}</button><button class="ibtn" data-act="labSet" aria-label="Options for this section">${ic('sliders')}</button></div>`;
  if (!IX.ok) {
    el.innerHTML = `<div class="empty"><h2>Couldn’t load Texts</h2><p>Check your connection and try again.</p><button class="btn p" data-act="labRetry">Retry Texts</button></div>`;
    return;
  }
  if (!Object.keys(IX.s).length && !Object.keys(IX.q).length && !Object.keys(IX.p).length) {
    el.innerHTML = top + '<div class="empty"><h2>Nothing here yet</h2><p>The sentences have not been added.</p></div>';
    return;
  }
  sweep();
  const sl = scopeLessons('s'), ql = scopeLessons('q'), pl = scopeLessons('p'), st = scopeText();
  const sT = sl.reduce((a, n) => a + sTotal(n), 0), sD = sl.reduce((a, n) => a + doneIn('s' + n, sTotal(n)), 0);
  const qT = ql.reduce((a, n) => a + (IX.q[n] || 0), 0), qD = ql.reduce((a, n) => a + doneIn('q' + n, IX.q[n] || 0), 0);
  const pT = pl.reduce((a, n) => a + (IX.p[n] || []).length, 0), pD = pl.reduce((a, n) => a + doneIn('p' + n, (IX.p[n] || []).length), 0);
  const xs = LEVELS.map(l => (IX.p[l[0]] || []).length), xT = xs.reduce((a, b) => a + b, 0), xD = LEVELS.reduce((a, l, i) => a + doneIn('p' + l[0], xs[i]), 0);
  const d = LB.day[dkey()], sm = missCount('s'), qm = missCount('q'), hm = missCount('h'), dueN = dueKeys().length;
  const lT = LVK.reduce((a, k) => a + (IX.l[k] || []).length, 0), lD = LVK.reduce((a, k) => a + doneIn('l' + k, (IX.l[k] || []).length), 0), sv = exSaved(), lastEx = exLast(), plan = exPlan(), canEx = !!(sv || plan), svL = exSaved(true), lastL = exLast(true), planL = exPlan(true);
  const weak = weakTags([...new Set([...lessonKeys('s').filter(n => n <= labCur()), ...sl])]).slice(0, 3);      // every lesson so far: a weak point from an earlier lesson is still a weak point
  // Two cards with one Start each (sentences, translation), then reading, listening and the exams as plain rows. The day's
  // figures and the reading profile are in the chart button at the top; the guide to the questions is a row under Reading.
  const row = (act, icon, b, small, attrs = '', on = true) => `<button class="row" data-act="${act}"${attrs}${on ? '' : ' disabled'}><i class="lead">${ic(icon)}</i><span>${b}<small>${small}</small></span>${ic('next')}</button>`;
  const exSub = (v, last, lis) => v ? `${v.parts.reduce((a, x) => a + x[3].filter(y => y != null).length, 0)} answered so far · tap to go on` : `${lis ? 'Passages by ear' : 'Unseen passages'}, level 1 to ${lis && planL ? estName(exTop(planL.list)) : '3'}${last ? ` · last time ${exEst(last) === '0' ? 'below level 1' : 'level ' + estName(exEst(last))}` : ''}`;
  el.innerHTML = top + `<button class="chip scopechip" data-act="labScope" aria-label="Lessons for this section: ${esc(st[0])}. Change them">${ic('book')}${esc(st[0])}${ic('down')}</button>
  <p class="note lesson-source">Practice texts and translations written for this app</p>
  <section class="hero lcard"><h2>Sentence drills</h2><p class="sub">Fill in the ending or the verb form · ${sT ? `${fmtN(sT - sD)} of ${fmtN(sT)} new` : 'none for this lesson yet'}</p>
   <div class="cta"><button class="btn w" data-act="labGo" data-m="fill"${sT ? '' : ' disabled'}>${ic('play', 'fill')}Start</button><button class="btn g" data-act="labTopics"${sT ? '' : ' disabled'}>Grammar points</button></div>
   <button class="lnk" data-act="labGo" data-m="fill" data-adaptive="1">Adaptive: six levels, from choosing to translating ${ic('next')}</button></section>
  ${sm ? `<div class="grp" style="margin-top:10px">${row('labGo', 'repeat', dueN ? `${dueN} missed sentence${dueN > 1 ? 's' : ''} due again` : `${sm} missed sentence${sm > 1 ? 's' : ''}`, dueN ? 'They come back after 1, 3 and 7 days' : 'Go over the ones you got wrong', ` data-m="fill" ${dueN ? 'data-due="1"' : 'data-redo="1"'}`)}</div>` : ''}
  ${trLabRow()}
  <h2 class="sec"><span>Reading</span></h2>
  <div class="grp">${row('labGo', 'zap', 'Quick read', qT ? `A short text, one question · ${qT - qD} new` : 'None for this lesson yet', ' data-m="quick"', !!qT)}${row('labPass', 'book', 'Passages', pT + xT ? `Exam-style questions · ${S.labSrc === 'exam' ? `${(IX.p[S.labLevel] || []).length - doneIn('p' + S.labLevel, (IX.p[S.labLevel] || []).length)} unread at level ${esc(estName(S.labLevel))}` : `${pT - pD} unread in your lessons`}` : 'No passages yet', '', !!(pT + xT))}${qm ? row('labGo', 'repeat', `${qm} quick read${qm > 1 ? 's' : ''} to retry`, 'Where the best answer was missed', ' data-m="quick" data-redo="1"') : ''}${row('labOwn', 'pencil', 'A text of your own', 'Paste any text, tap a word for its meaning')}${row('labGuide', 'compass', 'How to read the questions', 'What the four kinds of choice are doing')}</div>
  <h2 class="sec"><span>Listening</span></h2>
  <div class="grp">${row('labGo', 'ear', 'Quick listen', qT ? `A short text by ear, one question · ${qT - qD} new` : 'None for this lesson yet', ' data-m="quick" data-hear="1"', !!qT)}${row('labHear', 'volume', 'Passages by ear', lT ? `Text hidden until you answer · ${lT - lD} unheard` : 'No listening passages yet', '', !!lT)}${hm ? row('labGo', 'repeat', `${hm} quick listen${hm > 1 ? 's' : ''} to retry`, 'By ear again', ' data-m="quick" data-hear="1" data-redo="1"') : ''}</div>
  <h2 class="sec"><span>Mock exams</span></h2>
  <div class="grp">${row('labExam', 'award', sv ? 'Reading exam in progress' : 'Reading exam', exSub(sv, lastEx, false), '', canEx)}${row('labExam', 'ear', svL ? 'Listening exam in progress' : 'Listening exam', planL || svL ? exSub(svL, lastL, true) : 'No listening passages yet', ' data-lis="1"', !!(svL || planL))}</div>
  ${weak.length ? `<h2 class="sec"><span>Weak spots</span><button data-act="labTopics">All points</button></h2><div class="grp">${weak.map(t => tagRow(t)).join('')}</div>` : ''}`;
  leadCols(el, 2);      // a wide screen: the drills and Translation on the left, reading, listening and the exams on the right
}
function tagStats(ls) {      // every grammar point of these lessons with what has been done
  const out = []; for (const n of ls) for (const t of IX.s[n] || []) { const r = LB.tag[tk(n, t[0])] || [0, 0]; out.push({ n, key: t[0], title: t[1], total: t[2], right: r[0], wrong: r[1] }); } return out;
}
// One ranking for weak grammar points wherever Texts lists them: three answers or more, then the error rate smoothed, so a single slip
// (0 of 1) is not ranked above a habit (2 of 8): (wrong + 1) / (answers + 2).
export const weakScore = t => (t.wrong + 1) / (t.right + t.wrong + 2);
const weakTags = ls => { const seen = new Set(); return tagStats(ls).filter(t => t.right + t.wrong >= 3 && t.wrong / (t.right + t.wrong) > .2 && !seen.has(tk(t.n, t.key)) && seen.add(tk(t.n, t.key))).sort((a, b) => weakScore(b) - weakScore(a)); };
const tagRow = t => { const n = t.right + t.wrong; return `<button class="row" data-act="labGo" data-m="fill" data-tag="${esc(t.key)}" data-n="${t.n}"><span>${esc(t.title)}<small>${lname(t.n)} · ${plural(t.total, 'sentence')}${n ? ' · ' + pct(t.right, n) + '% right of ' + n : ''}${META.stages && META.stages[tk(t.n, t.key)] ? ' · adaptive level ' + META.stages[tk(t.n, t.key)][0] : ''}</small></span>${n ? `<b>${pct(t.right, n)}%</b>` : ic('next')}</button>`; };
function profileLine() {
  const t = [0, 0, 0, 0]; for (const k in LB.typ) LB.typ[k].forEach((v, i) => t[i] += v); const n = t[0] + t[1] + t[2] + t[3];
  return n ? `${pct(t[0], n)}% best answers over ${plural(n, 'question')}` : 'Appears after your first reading questions';
}

// ---------------------------------------------------------------- sheets
function scopeSheet(upd) {
  const all = lessonKeys('s'), cur = labCur();
  const html = `${sheetHead('What to work on', 'Done')}<div class="grp">${seg('labScope', 'Lessons', '', [['cur', 'One lesson'], ['upto', 'Up to it'], ['pick', 'My pick']])}
  <div class="row"><span>Lesson<small>${S.labCur ? 'Chosen for this section only' : 'Following the current lesson of your course'}</small></span><select class="inp" data-k="labCur" data-num="1" aria-label="Lesson"><option value="0"${S.labCur ? '' : ' selected'}>Follow my course (${S.cur >= THEM0 ? 'T' + (S.cur - 100) : S.cur})</option>${all.map(n => `<option value="${n}"${S.labCur === n ? ' selected' : ''}>${n >= THEM0 ? 'T' + (n - 100) : n} · ${esc(lessonName(n))}</option>`).join('')}</select></div></div>
  ${S.labScope === 'pick' ? `<div class="mod"><span>Lessons in the mix</span><button data-act="labPickAll">${all.every(n => S.labL.includes(n)) ? 'Clear' : 'Select all'}</button></div><div class="grp">${all.map(n => `<button class="row${S.labL.includes(n) ? ' on' : ''}" data-act="labPickL" data-n="${n}"><span>${lname(n)} · ${esc(lessonName(n))}<small>${doneIn('s' + n, sTotal(n))} of ${plural(sTotal(n), 'sentence')} done</small></span><i class="sw"></i></button>`).join('')}</div>` : `<p class="note">${S.labScope === 'upto' ? 'Sentences, quick reads and lesson passages are drawn from every lesson up to ' + lname(cur).toLowerCase() + '.' : 'A review lesson brings in the lessons it reviews.'}</p>`}`;
  upd ? sheetUpdate(html) : sheet(html, () => labHooks.refresh());
}
function topicsSheet() {
  const ls = scopeLessons('s'), ts = tagStats(ls); let html = `${sheetHead('Grammar points', '')}<p class="note" style="margin:-6px 4px 12px">Tap a point to drill only that. New sentences come first; nothing repeats until you have seen them all.</p>`;
  for (const n of ls) { const mine = ts.filter(t => t.n === n); if (!mine.length) continue; html += `<div class="mod"><span>${lname(n)} · ${esc(lessonName(n))}</span><button data-act="labGo" data-m="fill" data-n="${n}">All ${sTotal(n)}</button></div><div class="grp">${mine.map(tagRow).join('')}</div>`; }
  sheet(html);
}
function passSheet(upd) {
  const exam = S.labSrc === 'exam', files = exam ? [S.labLevel] : scopeLessons('p').map(String); let rows = '', n = 0, un = 0;
  const cur = labCur(), away = !exam && S.labScope === 'cur' && files.length === 1 && +files[0] !== cur && !REV(cur);      // the lesson has no passages of its own: say whose these are
  const again = [];      // read, but not every answer was the best one: offered again
  for (const k of files) for (const p of IX.p[k] || []) { const f = 'p' + k, r = LB.pass[f + ':' + p[0]]; n++; if (!r) un++; else if (missOf(f).has(p[0])) again.push([f, p[0]]); rows += `<button class="crow" data-act="labRead" data-f="${f}" data-id="${esc(p[0])}"><i class="dot ${r ? (r[0] === r[1] ? 'mature' : 'young') : ''}"></i><span><b class="ru">${r || !S.labHear ? esc(p[1]) : 'Passage ' + n}</b><small>${esc(p[3])} · ${plural(p[5], 'word')} · ${plural(p[4], 'question')}${exam ? '' : ' · ' + lname(+k).toLowerCase()}${r ? ' · ' + r[0] + ' of ' + r[1] + ' best' : ''}</small></span><span class="tg">${ic('next')}</span></button>`; }
  const lv = LEVELS.find(l => l[0] === S.labLevel) || LEVELS[0];
  // Where the reader stands on this rung of the ladder, and whether to move
  let rung = '';
  if (exam && n) {
    let b = 0, q = 0, read = 0; for (const p of IX.p[lv[0]] || []) { const r = LB.pass['p' + lv[0] + ':' + p[0]]; if (r) { read++; b += r[0]; q += r[1]; } }
    const li = LEVELS.indexOf(lv), share = q ? Math.round(100 * b / q) : 0, up = LEVELS[li + 1], down = LEVELS[li - 1];
    rung = !read ? `${plural(n, 'passage')} at this level, none read yet.` : `${read} of ${n} read, ${share}% best answers.` + (read >= 3 && share >= 70 && up && (IX.p[up[0]] || []).length ? ` You are ready to try level ${up[1]}.` : read >= 3 && share < 40 && down ? ` Level ${down[1]} would be better practice for now.` : '');
  }
  const html = `${sheetHead('Passages', '')}<p class="note" style="margin:-6px 4px 12px">Read the passage, answer every question, then compare each choice with the evidence in the text.</p>${away ? `<p class="note" style="margin:-4px 4px 12px">${esc(lname(cur))} has no passages of its own: these are from ${esc(lname(+files[0]).toLowerCase())}, the nearest${+files[0] > cur ? ', a little ahead of your lesson' : ''}.</p>` : ''}
  <div class="grp">${seg('labSrc', 'Passages', '', [['lesson', 'My lessons'], ['exam', 'Exam ladder']])}${exam ? seg('labLevel', 'Level', esc(lv[2]), LEVELS.map(l => [l[0], l[1] + ((IX.p[l[0]] || []).length ? '' : ' ·')])) : ''}${tog('labHear', 'Listen instead of reading', 'The passage is spoken and its text stays hidden until you submit')}</div>${rung ? `<p class="note" style="margin:10px 4px 0">${esc(rung)}</p>` : ''}${exam ? `<p class="note" style="margin:6px 4px 0">${Object.keys(IX.e).every(n => LB.ex.some(e => e.f === 'e' + n)) ? 'Mock exams are built from these passages now: each one read here is one fewer unseen for the exam.' : 'Once the prepared mock exams are taken, new ones are built from these passages: each one read here is one fewer unseen for them.'}${(IX.p[lv[0]] || []).length && (IX.p[lv[0]] || []).length < 8 ? ` Level ${esc(lv[1])} has only ${(IX.p[lv[0]] || []).length}.` : ''}</p>` : ''}
  ${n ? `<div class="cta" style="margin:12px 0"><button class="btn p" data-act="labRead" data-next="1"${un ? '' : ' disabled'}>${ic('play', 'fill')}${un ? 'Next unread passage' : 'All read'}</button>${again.length ? `<button class="btn s" data-act="labRead" data-f="${again[0][0]}" data-id="${esc(again[0][1])}">Read a missed one again · ${again.length}</button>` : ''}</div><div class="grp">${rows}</div>` : `<div class="empty"><h2>No passages here yet</h2><p>${exam ? 'This level has not been written yet.' : 'Try the exam ladder, or widen the lessons.'}</p></div>`}`;
  upd ? sheetUpdate(html) : sheet(html, () => labHooks.refresh());
}
// Passages written for the ear: the list never shows a title before the passage has been heard.
function hearSheet(upd) {
  const lvs = LEVELS.filter(l => (IX.l[l[0]] || []).length); if (lvs.length && !lvs.some(l => l[0] === S.labLLevel)) S.labLLevel = lvs[0][0];
  const k = S.labLLevel, f = 'l' + k, list = IX.l[k] || [], lv = LEVELS.find(l => l[0] === k) || LEVELS[0]; let rows = '', un = 0;
  const again = list.filter(p => LB.pass[f + ':' + p[0]] && missOf(f).has(p[0]));      // heard, but not every answer was the best: offered again
  list.forEach((p, i) => { const r = LB.pass[f + ':' + p[0]]; if (!r) un++; rows += `<button class="crow" data-act="labRead" data-f="${f}" data-id="${esc(p[0])}"><i class="dot ${r ? (r[0] === r[1] ? 'mature' : 'young') : ''}"></i><span><b${r ? ' class="ru"' : ''}>${r ? esc(p[1]) : 'Passage ' + (i + 1)}</b><small>${esc(p[3])} · about ${Math.max(10, Math.round(p[5] / 2.2 / 5) * 5)} seconds · ${plural(p[4], 'question')}${r ? ' · ' + r[0] + ' of ' + r[1] + ' best' : ''}</small></span><span class="tg">${ic('next')}</span></button>`; });
  const html = `${sheetHead('Passages by ear', '')}<p class="note" style="margin:-6px 4px 12px">Read the questions, listen, answer. The text and its English appear once you submit, and you can then listen again with the words in front of you.</p>
  <div class="grp">${lvs.length > 1 ? seg('labLLevel', 'Level', esc(EAR_LV[lv[0]] || lv[2]), lvs.map(l => [l[0], l[1]])) : ''}${seg('labPlays', 'Plays', 'The exam plays a passage twice', [[0, 'Any number'], [2, 'Two'], [1, 'One']])}${tog('labSlow', 'Slower speech', 'About four fifths of the usual speed')}</div>
  ${lvs.length === 1 ? `<p class="note" style="margin:10px 4px 0">${esc(lvName(lvs[0][0]))} · ${esc(EAR_LV[lvs[0][0]] || '')}</p>` : ''}${un ? '<p class="note" style="margin:10px 4px 0">The mock listening exam is built from these passages: each one heard here is one fewer unheard for it.</p>' : ''}
  ${list.length ? `<div class="cta" style="margin:12px 0"><button class="btn p" data-act="labRead" data-next="1" data-kind="l"${un ? '' : ' disabled'}>${ic('play', 'fill')}${un ? 'Next unheard passage' : 'All heard'}</button>${again.length ? `<button class="btn s" data-act="labRead" data-f="${f}" data-id="${esc(again[0][0])}">Hear a missed one again · ${again.length}</button>` : ''}</div><div class="grp">${rows}</div>` : `<div class="empty"><h2>No passages here yet</h2></div>`}
  ${courseDeaf() ? '<p class="note" style="margin:12px 4px 0">This device reports no Russian voice. On an iPhone it is added under Settings, Accessibility, Spoken Content, Voices.</p>' : !S.native && compactOnly() ? '<p class="note" style="margin:12px 4px 0">Only a compact Russian voice is installed. An enhanced one sounds far more natural, and a second voice lets dialogues change speaker: on an iPhone, Settings, Accessibility, Spoken Content, Voices, Russian.</p>' : ''}`;
  upd ? sheetUpdate(html) : sheet(html, () => labHooks.refresh());
}
// Every Russian voice on the device is a small 'compact' one: the passages sound flat, and the reader may not know a better one can be added.
const compactOnly = () => { let v = []; try { v = ruVoices() || []; } catch (e) { } return v.length > 0 && v.some(x => /compact/i.test(x.name + ' ' + (x.voiceURI || ''))) && !v.some(x => /enhanced|premium|siri/i.test(x.name + ' ' + (x.voiceURI || ''))); };
const exDate = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
// A past sitting: what kind it was, and a tap opens its result and review again.
const exTags = e => [isEar(e) ? 'listening' + (e.pl === 1 ? ', one play' : '') : e.f === 'mix' ? 'from the ladder' : 'form ' + esc(e.f.slice(1)), e.sl && 'slower speech', e.up && 'time ran out', e.rep && (e.f !== 'mix' && !isEar(e) ? 'practice repeat' : e.rep + (isEar(e) ? ' heard before' : ' read before')), !exCounts(e) && 'not enough answered'].filter(Boolean).join(' · ');
const exRow = e => { const [b, n] = exSum(e), body = `<span>${exDate(e.t)}<small>${b} of ${n} best · ${fmtSec(e.secs)} · ${exTags(e)}</small></span><b>${exCounts(e) ? estName(exEst(e)) : '—'}</b>`; return e.parts ? `<button class="row" data-act="labExPast" data-t="${e.t}">${body}</button>` : `<div class="row">${body}</div>`; };
function formatNote(saved) {
  return `<p class="note" style="margin:0 4px 10px">Short, nonadaptive practice. The band is a study guide. It cannot predict an official DLPT score.</p>
    ${saved?`<p class="note">${saved.forward?'Forward only':'Free navigation'} · saved answers and time</p>`:
      `<div class="grp">${tog('labExForward','Forward only','Complete each page to continue. You can pause and return to your current page. Earlier pages stay locked.')}</div>`}`;
}
function examSheet(upd, lis) {
  if (lis) return earSheet(upd);
  const sv = exSaved(), plan = exPlan(), nF = Object.keys(IX.e).length, past = LB.ex.filter(e => !isEar(e));
  const what = !plan ? 'Nothing is left to build an exam from.' : plan.kind === 'new' ? `${plan.left} of ${nF} prepared form${nF > 1 ? 's' : ''} still unseen. Their passages appear nowhere else in the app.` : plan.kind === 'mix' ? `You have taken every prepared form. This exam is put together from ladder passages ${plan.rep ? `you have not read yet, with ${plan.rep} you read longest ago where a level has run out` : 'you have not read yet'}.` : 'Nothing unseen is left, so this repeats the form you took longest ago. It is marked as a practice repeat.';
  const html = `${sheetHead('Mock reading exam', '')}<p class="note" style="margin:-6px 4px 12px">Passages that climb from level 1 to level 3, about thirty questions. No hints, no English and no marking until the end. Review your practice band and the reasoning behind each answer.</p>${formatNote(sv)}
  ${sv ? `<div class="panel exgo"><b>An exam is in progress</b><small>${sv.parts.reduce((a, x) => a + x[3].filter(v => v != null).length, 0)} of ${sv.parts.reduce((a, x) => a + x[3].length, 0)} answered · ${fmtSec(sv.used)} used${sv.limit ? ' of ' + fmtSec(sv.limit) : ''}</small><div class="frow"><button class="btn s" data-act="labExDrop">Discard it</button><button class="btn p" data-act="labExGo" data-resume="1">${ic('play', 'fill')}Pick it up</button></div></div>` : `<div class="grp">${seg('labExamMin', 'Time limit', 'Practice minutes per 30 questions. The clock scales with the number of questions', [[45, '45 min'], [60, '60 min'], [90, '90 min'], [0, 'None']])}${tog('labExStress', 'Show stress marks', 'Easier: real test texts have none, so the exam hides them')}</div><p class="note" style="margin:10px 4px 0">${what}</p>
  <div class="cta" style="margin:12px 0"><button class="btn p" data-act="labExGo"${plan ? '' : ' disabled'}>${ic('play', 'fill')}Start the exam</button></div>`}
  ${past.length ? `<div class="mod">Your reading exams</div><div class="grp">${past.slice().reverse().slice(0, 12).map(exRow).join('')}</div>` : ''}`;
  upd ? sheetUpdate(html) : sheet(html, () => labHooks.refresh());
}
// The listening exam: the passages by ear, each played twice (or once) with no pausing, the text hidden until it is marked.
function earSheet(upd) {
  const sv = exSaved(true), plan = exPlan(true), deaf = courseDeaf(), top = plan ? exTop(plan.list) : 'x1', nq = plan ? exQs(plan.list) : 0, past = LB.ex.filter(isEar), twice = S.labExPlays !== 1;
  const what = !plan ? 'There are no listening passages to build an exam from.' : `Put together from passages by ear ${plan.rep ? `you have not heard yet, with ${plan.rep} you heard longest ago where a level has run out` : 'you have not heard yet'}. Each one heard under Passages by ear is one fewer unheard here.`;
  const html = `${sheetHead('Mock listening exam', '')}<p class="note" style="margin:-6px 4px 12px">Passages by ear that climb from level 1 to level ${estName(top)}${nq ? `, ${plural(nq, 'question')}` : ''}. Read the questions, then listen: each passage plays ${twice ? 'twice' : 'once'} with no pausing, and its text stays hidden. No marking until the end. The timer begins after the first successful playback.</p>${formatNote(sv)}
  ${plan && top !== 'x3' ? `<p class="note" style="margin:-4px 4px 12px">No listening passages are written above level ${estName(top)} yet, so ${estName(top)} is the highest level this exam can show.</p>` : ''}
  ${sv ? `<div class="panel exgo"><b>A listening exam is in progress</b><small>${sv.parts.reduce((a, x) => a + x[3].filter(v => v != null).length, 0)} of ${sv.parts.reduce((a, x) => a + x[3].length, 0)} answered · ${fmtSec(sv.used)} used${sv.limit ? ' of ' + fmtSec(sv.limit) : ''}</small><div class="frow"><button class="btn s" data-act="labExDrop" data-lis="1">Discard it</button><button class="btn p" data-act="labExGo" data-resume="1" data-lis="1"${deaf ? ' disabled' : ''}>${ic('play', 'fill')}Pick it up</button></div></div>` : `<div class="grp">${seg('labExPlays', 'Plays', 'Choose how often each passage plays.', [[2, 'Two'], [1, 'One']])}${seg('labExamMin', 'Time limit', 'For thirty questions; it scales with the number of questions', [[45, '45 min'], [60, '60 min'], [90, '90 min'], [0, 'None']])}</div><p class="note" style="margin:10px 4px 0">${what}</p>
  <div class="cta" style="margin:12px 0"><button class="btn p" data-act="labExGo" data-lis="1"${plan && !deaf ? '' : ' disabled'}>${ic('play', 'fill')}Start the exam</button></div>`}
  ${deaf ? '<p class="note" style="margin:12px 4px 0">This device reports no Russian voice, so nothing can be heard. On an iPhone it is added under Settings, Accessibility, Spoken Content, Voices.</p>' : ''}
  ${past.length ? `<div class="mod">Your listening exams</div><div class="grp">${past.slice().reverse().slice(0, 12).map(exRow).join('')}</div>` : ''}`;
  upd ? sheetUpdate(html) : sheet(html, () => labHooks.refresh());
}
export const labRows = () => [
  seg('labInput', 'Sentence drills: answer by', 'A sentence with no dictionary form under its gap is always answered by choosing. Adaptive moves up after two correct answers on a grammar point and down after a miss. Levels 5 and 6 check the target form and the whole sentence. Dictation also requires the heard word order.', [['choose', 'Choosing'], ['type', 'Typing'], ['mix', 'Mixed'], ['adaptive','Adaptive']]),
  seg('labN', 'Sentences per round', '', [[10, '10'], [20, '20'], [30, '30'], [50, '50']]),
  seg('labEn', 'English for each sentence', 'Hiding it is harder. Aspect and motion-verb pairs always keep it: only the meaning settles which one is right', [['always', 'Always'], ['after', 'After I answer'], ['never', 'Never']]),
  tog('labHint', 'Dictionary form under the gap', 'Off leaves you to work out which word is missing'),
  seg('labRule', 'Explain the rule', '', [['wrong', 'When I miss'], ['always', 'Every time'], ['never', 'Never']]),
  tog('labTagFirst', 'Name the grammar point first', 'Shows what is being tested before you answer. Easier'),
  tog('labRetry', 'Follow up misses in this round', 'Another sentence on the same rule comes a little later. With daily review of misses off, the missed one comes back instead'),
  tog('labSay', 'Read each sentence aloud', S.musicMode ? 'Paused by Music mode in Sound' : 'After you answer'),
  seg('labQN', 'Quick reads per round', '', [[5, '5'], [10, '10'], [15, '15'], [20, '20']]),
  seg('labQFeed', 'Quick reads: show the answer', '', [['each', 'After each one'], ['end', 'At the end']]),
  tog('labStrike', 'Cross out choices', 'A small × beside each choice, to rule it out as you think'),
  tog('labHalf', 'Half a point for a near miss', 'Quick reads only. Exams give credit only for the best answer.'),
  seg('labGloss', 'Tap a word in a passage to translate it', '', [['never', 'Never'], ['after', 'After answering'], ['always', 'Any time']]),
  seg('labAskEn', 'English version after a passage', '', [['ask', 'Ask me'], ['always', 'Always'], ['never', 'Never']]),
  tog('labTimer', 'Time each passage'),
  seg('labFont', 'Passage text size', '', [[0, 'S'], [1, 'M'], [2, 'L'], [3, 'XL']]),
  tog('labCount', 'Count toward streak, goal and XP', 'Off keeps this section entirely apart from the cards'),
  tog('labSched', 'Review misses on later days', 'One day after a miss, then three, then seven. Right each time, and the sentence is learned'),
  seg('labPlays', 'Listening: plays before you answer', 'The exam plays a passage twice', [[0, 'Any number'], [2, 'Two'], [1, 'One']]),
  tog('labSlow', 'Listening: slower speech', 'About four fifths of the usual speed'),
  seg('labExamMin', 'Mock exam: time limit', 'For thirty questions; it scales with the number of questions', [[45, '45 min'], [60, '60 min'], [90, '90 min'], [0, 'None']]),
  seg('labExPlays', 'Listening exam: plays per passage', 'Choose how often each passage plays in a new mock exam.', [[2, 'Two'], [1, 'One']]),
  tog('labDict', 'Adaptive: dictation at level 5', 'Dictation tests listening and spelling as well as the grammar point. Off goes from the gap straight to translation'),
];
const SETG = [['Sentence drills', [0, 22, 1, 2, 3, 4, 5, 6, 17, 7]], ['Reading', [8, 9, 10, 11, 12, 13, 14, 15]], ['Listening', [18, 19]], ['Mock exams', [20, 21]], ['This section', [16]]];
const setSheet = () => { const r = labRows(); sheet(`${sheetHead('Texts options', 'Done')}${SETG.map(([t, ix]) => `<div class="mod">${t}</div><div class="grp">${ix.map(i => r[i]).join('')}</div>`).join('')}`, () => { if (LS && LS.redraw && (!LS.fin || LS.mode === 'deep')) LS.redraw(); else if (!LS) labHooks.refresh(); }, { push: sheetOpen() }); };
function statsSheet() {
  const t = [0, 0, 0, 0]; for (const k in LB.typ) LB.typ[k].forEach((v, i) => t[i] += v); const n = t[0] + t[1] + t[2] + t[3];
  let sr = 0, sw = 0; for (const k in LB.tag) { sr += LB.tag[k][0]; sw += LB.tag[k][1]; } const lisN = LB.lis.reduce((a, b) => a + b, 0);
  const days = []; for (let i = 13; i >= 0; i--) { const k = dkey(dayAdd(Date.now(), -i)), d = LB.day[k]; days.push([+k.slice(-2), d ? d[0] + d[2] + d[4] : 0]); } const mx = Math.max(1, ...days.map(d => d[1]));
  const byType = o => Object.keys(o).map(k => ({ k: +k, a: o[k], n: o[k].reduce((x, y) => x + y, 0) })).filter(x => x.n).sort((a, b) => a.a[0] / a.n - b.a[0] / b.n), types = byType(LB.typ), earTy = byType(LB.lt);
  const earLv = LVK.map(k => { let p = 0, b = 0, q = 0; for (const key in LB.pass) if (key.startsWith('l' + k + ':')) { p++; b += LB.pass[key][0]; q += LB.pass[key][1]; } return [k, p, b, q]; }).filter(x => x[1]);      // passages by ear, level by level: the first hearing's score
  let coach = n ? `After ${8 - n} more reading question${8 - n > 1 ? 's' : ''} this shows which kind of wrong answer catches you most.` : 'Answer some reading questions and this will show which kind of wrong answer catches you most.';
  if (n >= 8) {
    const missed = n - t[0];
    const kind = t.indexOf(Math.max(...t.slice(1)), 1);
    const advice = [
      '',
      'Compare the two closest choices. Check who did what, when it happened and which conditions applied.',
      'Look for extra claims in the answer. Does the passage support each one?',
      'Reread the sentence the question points to. Eliminate choices that contradict it.',
    ];
    coach = missed ? `${t[kind]} of ${missed} misses · ${ROLES[kind][0]}. ${advice[kind]}` :
      'Every pick so far was the best answer.';
  }
  const ix = IX || { s: {} }, tags = []; for (const ln in ix.s) for (const tg of ix.s[ln]) { const r = LB.tag[tk(ln, tg[0])]; if (r && r[0] + r[1]) tags.push({ key: tg[0], title: tg[1], n: +ln, total: tg[2], right: r[0], wrong: r[1] }); }
  tags.sort((a, b) => (b.right + b.wrong >= 3) - (a.right + a.wrong >= 3) || weakScore(b) - weakScore(a));      // the shared ranking; points with fewer than three answers come last
  sheet(`${sheetHead('Progress in Texts', '')}<div class="sgrid" style="margin-top:0"><div><b>${fmtN(sr + sw)}</b><small>${nn(sr + sw, 'sentence')}${sr + sw ? ' · ' + pct(sr, sr + sw) + '%' : ''}</small></div><div><b>${fmtN(n + lisN)}</b><small>${nn(n + lisN, 'question')}${lisN ? ' · ' + lisN + ' by ear' : ''}</small></div><div><b>${Object.keys(LB.pass).filter(k => k[0] !== 'l').length}</b><small>${nn(Object.keys(LB.pass).filter(k => k[0] !== 'l').length, 'passage')} read${earLv.length ? ' · ' + earLv.reduce((a, x) => a + x[1], 0) + ' by ear' : ''}</small></div></div>
  <div class="mod">Last 14 days</div><div class="panel"><div class="lbars" role="list">${days.map(d => `<div role="listitem" aria-label="Day ${d[0]}: ${d[1]} answer${d[1] === 1 ? '' : 's'}"><i style="height:${Math.max(3, d[1] / mx * 100)}%"${d[1] ? '' : ' class="z"'}></i><small aria-hidden="true">${d[0]}</small></div>`).join('')}</div></div>
  <div class="mod">Which answers you pick</div><div class="panel">${n ? `<div class="lsplit"><i class="ok" style="flex:${t[0]}"></i><i class="mid" style="flex:${t[1]}"></i><i class="no" style="flex:${t[2]}"></i><i class="x" style="flex:${t[3]}"></i></div><div class="legend"><span><i style="background:var(--good)"></i>${t[0]} best</span><span><i style="background:var(--warn)"></i>${nearMisses(t[1])}</span><span><i style="background:var(--bad)"></i>${t[2]} tempting</span><span><i style="background:var(--faint)"></i>${t[3]} ruled out</span></div>` : ''}<p class="note" style="margin:${n ? 12 : 0}px 0 0">${coach}</p></div>
  ${lisN ? `<div class="mod">Listening</div><div class="grp"><div class="row"><span>Best answers by ear<small>${lisN} question${lisN > 1 ? 's' : ''}, quick listens included · ${nearMisses(LB.lis[1])} · ${LB.lis[2]} tempting · ${LB.lis[3]} ruled out</small></span><b>${pct(LB.lis[0], lisN)}%</b></div>${earLv.map(([k, p, b, q]) => `<div class="row"><span>Passages by ear · ${lvName(k).toLowerCase()}<small>${p} heard · ${b} of ${q} best, first hearing</small></span><b>${pct(b, q)}%</b></div>`).join('')}${earTy.map(x => `<div class="row"><span>By ear · ${QTYPES[x.k]}<small>${x.n} question${x.n > 1 ? 's' : ''} · ${nearMisses(x.a[1])} · ${x.a[2]} tempting · ${x.a[3]} ruled out</small></span><b>${pct(x.a[0], x.n)}%</b></div>`).join('')}</div>` : ''}
  ${LB.ex.length ? `<div class="mod">Mock exams</div><div class="grp">${LB.ex.slice().reverse().slice(0, 12).map(exRow).join('')}</div>` : ''}
  ${types.length ? `<div class="mod">By kind of question, weakest first</div><div class="grp">${types.map(x => `<div class="row"><span>${QTYPES[x.k]}<small>${x.n} question${x.n > 1 ? 's' : ''} · ${nearMisses(x.a[1])} · ${x.a[2]} tempting · ${x.a[3]} ruled out</small></span><b>${pct(x.a[0], x.n)}%</b></div>`).join('')}</div>` : ''}
  ${tags.length ? `<div class="mod">Grammar points, weakest first</div><div class="grp">${tags.slice(0, 40).map(tagRow).join('')}</div>` : ''}
  <div class="mod"></div><div class="grp"><button class="row danger" data-act="labWipe"><span>Reset progress in Texts<small>Sentences seen, scores and this profile. Your cards are not touched</small></span>${ic('trash')}</button></div>`, null, { push: sheetOpen() });
}
const GUIDE = `<div class="panel lguide"><p>Read all four choices. Find the words that support your answer and check every detail.</p>
<h3><i class="ok"></i>The best answer</h3><p>The passage supports the whole answer. Sometimes you need to connect clues from different sentences.</p>
<h3><i class="mid"></i>Near miss</h3><p>One detail changes the meaning. A plan can sound like a promise, or the right time can go with the wrong event.</p>
<h3><i class="no"></i>Tempting</h3><p>Watch for a stronger word (all, never, must), a cause the text leaves open or a detail borrowed from another sentence. One unsupported piece makes the whole choice wrong.</p>
<h3><i class="x"></i>Ruled out</h3><p>The passage gives evidence against this choice.</p>
<h3>A way to work</h3><p>1. Read the question, then read or listen to the whole passage.<br>2. Put the answer in your own words before comparing choices.<br>3. When two choices seem right, find where they differ. Check that detail against the passage.<br>4. For an inference, ask which conclusion the evidence supports without adding an assumption.</p>
<h3>Words that change everything</h3><p><b class="ru">не, ни, без, кроме</b> turn a statement around. <b class="ru">только, лишь, даже, уже, ещё</b> narrow or widen it. <b class="ru">но, однако, зато</b> announce that the important part comes next; <b class="ru">хотя</b> grants a point that the rest of the sentence outweighs. <b class="ru">потому что, поэтому, из-за, благодаря</b> mark cause and result: check which side is which.</p>
<h3>By ear</h3><p>Read the questions before you press play: they tell you what to listen for. Let the passage run to the end once without stopping, then use the second play to check the one detail you are unsure of. Numbers, days, names and the small words <b class="ru">не</b> and <b class="ru">только</b> are what the questions turn on.</p>
<h3>After you answer</h3><p>Open the English version and compare it with what you thought the passage said. A wrong answer usually comes from one misread sentence, and finding that sentence teaches more than the score does.</p></div>`;

// ---------------------------------------------------------------- the session screen
let LS = null;
const lbody = $('#lbody'), lfoot = $('#lfoot');
// Typed answers follow the Cards rules (punctuation and quotes ignored when the setting says so). Case never matters here.
const nmY = v => normA(String(v), true, false, true).toLowerCase().replace(/\s+/g, ' ').trim();
const nm = v => { const t = nmY(v); return S.yoEqual ? t.replace(/ё/g, 'е') : t; };
// е typed for ё passes when the setting allows it; ё typed for е does not: все and всё are different words.
const sameAns = (val, ans) => { const v = nmY(val), a = nmY(ans); return v === a || (S.yoEqual && v === a.replace(/ё/g, 'е')); };
const mixH = t => String(t).split(/\{([^}]*)\}/).map((p, i) => i % 2 ? `<span class="ru">${ruH(p)}</span>` : esc(p)).join('');
const isDash = a => plain(a).trim() === '—';
function gapH(it, fill, cls) { const [a, b] = it[2].split('{}'); return ruH(a) + `<span class="gap${fill == null ? '' : ' f'}${cls ? ' ' + cls : ''}"${fill == null ? ' role="img" aria-label="blank"' : ''}>${fill == null ? '' : isDash(fill) ? '∅' : ruH(fill)}</span>` + ruH(b || ''); }
const fullText = it => { const [a, b] = it[2].split('{}'); return (a + (isDash(it[3]) ? '' : it[3]) + (b || '')).replace(/\s+([.,!?;:])/g, '$1').replace(/\s+/g, ' ').trim(); };
// ----- tap-to-translate. A hyphenated word is one word: из-за is 'because of', not из 'from' and за 'behind'. A phrase gloss
// ('детский сад: kindergarten') is shown only where the phrase stands, its words in a row (inflected); elsewhere the word falls back
// to a course word of that form, or has no gloss, rather than a wrong one. Keys are tried with ё, then with ё read as е.
const WRE = /[А-Яа-яЁё́]+(?:-[А-Яа-яЁё́]+)*/g;
const HY = { 'из-за': 'because of; from behind', 'из-под': 'from under', 'по-прежнему': 'as before; still', 'по-моему': 'in my opinion', 'по-твоему': 'in your opinion', 'по-вашему': 'in your opinion', 'по-нашему': 'in our opinion', 'по-своему': 'in one’s own way', 'по-другому': 'differently', 'по-разному': 'in different ways', 'по-новому': 'in a new way', 'по-старому': 'the old way, as before', 'по-настоящему': 'really, properly', 'по-русски': 'in Russian', 'по-английски': 'in English', 'по-немецки': 'in German', 'по-французски': 'in French', 'по-испански': 'in Spanish', 'по-китайски': 'in Chinese', 'по-арабски': 'in Arabic', 'во-первых': 'firstly', 'во-вторых': 'secondly', 'в-третьих': 'thirdly', 'всё-таки': 'all the same, still', 'все-таки': 'all the same, still', 'кое-что': 'something', 'кое-где': 'here and there', 'кое-как': 'somehow, carelessly', 'кое-кто': 'some people', 'чуть-чуть': 'a little', 'вот-вот': 'any moment now', 'еле-еле': 'barely', 'давным-давно': 'long, long ago', 'шеф-повар': 'head chef', 'вагон-ресторан': 'dining car', 'фитнес-клуб': 'fitness club', 'бизнес-ланч': 'business lunch', 'мастер-класс': 'master class', 'пресс-релиз': 'press release', 'интернет-магазин': 'online store', 'город-побратим': 'twin city', 'северо-запад': 'northwest', 'юго-запад': 'southwest', 'северо-восток': 'northeast', 'юго-восток': 'southeast' };
const HYF = { 'бизнес-ланча': 'бизнес-ланч', 'бизнес-ланчем': 'бизнес-ланч', 'городов-побратимов': 'город-побратим', 'города-побратима': 'город-побратим', 'города-побратимы': 'город-побратим', 'шеф-повара': 'шеф-повар', 'вагоне-ресторане': 'вагон-ресторан', 'вагон-ресторане': 'вагон-ресторан', 'мастер-класса': 'мастер-класс', 'мастер-классы': 'мастер-класс', 'фитнес-клубе': 'фитнес-клуб', 'северо-западе': 'северо-запад', 'юго-западе': 'юго-запад', 'северо-востоке': 'северо-восток', 'юго-востоке': 'юго-восток' };
const SOME = { кто: 'someone', кого: 'someone', кому: 'someone', кем: 'someone', ком: 'someone', что: 'something', чего: 'something', чему: 'something', чем: 'something', где: 'somewhere', куда: 'somewhere', откуда: 'from somewhere', когда: 'once, at some time', как: 'somehow', почему: 'for some reason', зачем: 'for some reason', сколько: 'some, a few' };
const ANY = { someone: 'anyone', something: 'anything', somewhere: 'anywhere', 'from somewhere': 'from anywhere', 'once, at some time': 'ever, at any time', somehow: 'in any way', 'some, some kind of': 'any', 'someone’s': 'anyone’s', 'some, a few': 'any' };
const NUMS = { один: 'one', одна: 'one', два: 'two', две: 'two', три: 'three', четыре: 'four', пять: 'five', шесть: 'six', семь: 'seven', восемь: 'eight', девять: 'nine', десять: 'ten', день: 'a day', год: 'a year', неделя: 'a week', час: 'an hour' };
const glKey = w => plain(w).toLowerCase();
const glAt = (P, pi, si) => { const o = P.gs && P.gs[pi + '.' + si]; return o ? { ...P.gl, ...o } : P.gl; };      // the builder's glosses for this sentence where they differ from the passage's ('' for none)
const glGet = (gl, w) => { const k = glKey(w); return gl[k] ?? gl[k.replace(/ё/g, 'е')]; };
const glMean = g => { const m = /^([^:]+): (.*)$/.exec(g || ''); return m ? m[2] : g; };
export function hyGloss(gl, w) {
  const k = glKey(w).replace(/ё/g, 'е'), whole = HYF[k] || k, [a, ...rest] = k.split('-'), b = rest.join('-');
  if (HY[whole] || HY[k]) return whole + ': ' + (HY[whole] || HY[k]);
  if (/^(то|нибудь|либо)$/.test(b)) { const some = SOME[a] || (/^как(ой|ая|ое|ие|ого|ому|им|ом|ую|их|ими)$/.test(a) ? 'some, some kind of' : /^ч(ей|ья|ье|ьи|ьего|ьей|ьему|ьим|ьих|ью)$/.test(a) ? 'someone’s' : ''); if (some) return k + ': ' + (b === 'то' ? some : ANY[some] || some); }
  if (NUMS[a] && NUMS[b]) return k + ': ' + NUMS[a] + ' or ' + NUMS[b].replace(/^an? /, '');
  if (a === 'по' && /(ому|ему)$/.test(b)) { const g = glGet(gl, b); if (g) return k + ': in a … way (' + (/^[^:]+: /.test(g) ? g : b + ': ' + g) + ')'; }
  for (const p of [a, ...rest]) { const g = glGet(gl, p); if (g && glKey(g).replace(/ё/g, 'е').startsWith(whole + ':')) return g; }      // a part carries the whole compound's gloss
  if (a === 'по' || /^(то|нибудь|либо|ка|таки)$/.test(b)) return null;      // never the meaning of по or of a particle on its own
  const gs = [a, ...rest].map(p => glGet(gl, p)).filter(Boolean); return gs.length ? k + ': ' + gs.map(glMean).join(' + ') : null;
}
// Does the phrase of a phrase gloss stand here, its words in a row around token i? Inflected forms count: a long word may change its last two letters.
const stemEq = (t, p) => p.length <= 2 ? t === p : p.length === 3 ? t.startsWith(p) : (() => { let n = 0; while (n < t.length && t[n] === p[n]) n++; return n >= Math.max(3, p.length - 2); })();
export function phraseHere(toks, i, phrase) {
  const pw = glKey(phrase).replace(/ё/g, 'е').split(/\s+/).filter(Boolean), tw = toks.map(t => glKey(t).replace(/ё/g, 'е'));
  for (let s = i - pw.length + 1; s <= i; s++) if (s >= 0 && s + pw.length <= tw.length && pw.every((p, j) => stemEq(tw[s + j], p))) return true;
  // Looser, as the builder places them: the phrase inflected (превзошёл ожидания), in another order (тишину соблюдать) or with up to two
  // words between (посадил меня за руль). Every word of three letters or more shares a stem with a word nearby (all but its last 3 letters, 4 from 7 letters on, 5 for -овать), the short ones match exactly,
  // and the word tapped is one of the phrase's. A phrase of small words only (и то) must stand in a row.
  if (pw.every(p => p.length <= 2)) return false;
  const lo = Math.max(0, i - pw.length - 2), near = tw.slice(lo, i + pw.length + 3), pre = (t, p) => { let k = 0; while (k < t.length && k < p.length && t[k] === p[k]) k++; return k >= Math.max(3, p.length - (/[ое]вать(ся)?$/.test(p) ? 5 : p.length >= 7 ? 4 : 3)); };      // a long word changes more at its end, an -овать verb most (тре́бовать → тре́бует)
  const has = (t, p) => p.length <= 2 ? t === p : pre(t, p);
  return pw.every(p => near.some(t => has(t, p))) && pw.some(p => has(tw[i], p));
}
const stressHead = ru => String(ru).split(/\s*(?:\/|,|;|\(|\[|\+| – | - )\s*/)[0].trim();      // a card's first word, stress marks kept
let FORMS = null;      // a word form -> [stressed headword, English], from the dictionary tables and the course words: the fallback for a stray phrase gloss
function formsIndex() {
  if (FORMS || !DICT_READY) return FORMS; FORMS = new Map(); const en = new Map(); for (const c of Object.values(CARDS)) if (c.t === 'v' && !c.custom) { const h = norm(headword(c.ru)); if (!en.has(h)) en.set(h, [stressHead(c.ru), c.en]); }
  const put = (f, lem) => { const e = en.get(norm(lem)); if (e && f) { const k = norm(f); if (!FORMS.has(k)) FORMS.set(k, e); } };
  for (const [lem, r] of Object.entries(DICT_READY.n || {})) [...(r[3] || []), ...(r[4] || [])].forEach(f => put(f, lem));
  for (const [lem, r] of Object.entries(DICT_READY.a || {})) (r[2] || []).flat().forEach(f => put(f, lem));
  for (const vb of Object.values((D && D.verbs) || {})) for (const f of [vb.i, ...(vb.np || []), ...(vb.pa || []), ...(vb.im || [])]) if (f && vb.i && vb.en) { const k = norm(f); if (!FORMS.has(k)) FORMS.set(k, [vb.i, vb.en]); }
  for (const [h, e] of en) if (!FORMS.has(h)) FORMS.set(h, e);
  return FORMS;
}
let DICT_READY = null; const dictSoon = () => { if (!DICT_READY) loadDict().then(d => { DICT_READY = d || { n: {}, a: {} }; FORMS = null; }).catch(() => { }); };
// The gloss for token i of a sentence, or null.
export function glossAt(gl, toks, i) {
  const w = toks[i]; if (!gl) return null; let g = glGet(gl, w);
  if (w.includes('-') && !g) return hyGloss(gl, w);
  const m = /^([а-яё́ -]+): (.*)$/i.exec(g || '');
  if (m && /\s/.test(m[1].trim()) && !phraseHere(toks, i, m[1])) { const f = formsIndex() && FORMS.get(norm(w)); return f ? f[0] + ': ' + f[1] : null; }
  return g || null;
}
// A text of the learner's own: a class handout or a news item, pasted, split into sentences, and every word looked up in the course's
// words, the dictionary tables, the verb tables and the personal pronouns, with the same tap glossary and 'My cards' as a passage.
const OWNKEY = 'rc3o';
const PRONS = { меня: 'я: me', мне: 'я: (to) me', мной: 'я: (by) me', тебя: 'ты: you', тебе: 'ты: (to) you', тобой: 'ты: (by) you', его: 'он: him, it; his', ему: 'он: (to) him', ним: 'он: him', нём: 'он: him, it', ней: 'она: her', её: 'она: her; hers', ее: 'она: her; hers', ей: 'она: (to) her', нас: 'мы: us', нам: 'мы: (to) us', нами: 'мы: (by) us', вас: 'вы: you', вам: 'вы: (to) you', вами: 'вы: (by) you', их: 'они: them; their', им: 'они: (to) them', ими: 'они: (by) them', них: 'они: them' };
export function ownGl(text) {
  const gl = {}, F = formsIndex() || new Map();
  for (const w of new Set((String(text).match(WRE) || []).map(glKey))) { const f = F.get(norm(w)), p = PRONS[w]; if (p) gl[w] = p; else if (f) gl[w] = norm(f[0]) === norm(w) ? f[1] : plain(f[0]).toLowerCase() + ': ' + f[1]; }
  return gl;
}
async function startOwn0(current, input) {
  fixSet();
  const text=input?.value.trim().slice(0,6000);
  if (!text) { toast('Paste a text first','','info'); return; }
  const keep=$('#ownKeep').checked, remote=!S.localVoiceOnly && !!$('#ownRemote')?.checked;
  DICT_READY=(await loadDict().catch(()=>null)) || {n:{},a:{}}; FORMS=null;
  if (!current() || !input.isConnected || input!==$('#ownt') || !ownsWriter() || !sheetOpen() || $('#sheet').classList.contains('out')) return;
  if (text!==input.value.trim().slice(0,6000) || keep!==$('#ownKeep').checked ||
      remote!==(!S.localVoiceOnly && !!$('#ownRemote')?.checked)) return;
  try {
    if (keep) localStorage.setItem(OWNKEY,text);
    else localStorage.removeItem(OWNKEY);
  } catch { toast('Couldn’t update saved text','Check your browser storage.','info'); }
  const ru = text.split(/\n+/).map(p => sents(p.trim())).filter(p => p.length), P = { id: 'own', t: '', g: 'Your text', te: '', ru, en: [], gl: ownGl(text), q: [] };
  spLoad(ru.flat(), ru.flatMap((x, pi) => x.map((t, si) => pi + '.' + si)));
  closeSheets(); openSes('deep', { f: 'own', P, own: true, remote, fin: true, total: 0, pick: [], ord: [], struck: [], roles: [], en: false, looked: 0, redraw: () => keepPlace(showPass) }); showPass();
}
function ownSheet() {
  let t = ''; try { t = localStorage.getItem(OWNKEY) || ''; } catch (e) { }
  sheet(`${sheetHead('A text of your own','')}
    <p class="note">Tap a word in the text for a translation. Words you add to My cards include their sentence and can appear in backups and sync.</p>
    <textarea class="ownt ru" id="ownt" lang="ru" rows="6" maxlength="6000" ${TIN} placeholder="Вставьте текст сюда" aria-label="Your text">${esc(t)}</textarea>
    <label class="own-choice"><input type="checkbox" id="ownKeep"><span>Remember this text on this device<small>${t?'Reading without this option removes the saved copy.':'Leave off to read without saving.'}</small></span></label>
    ${S.localVoiceOnly?'':`<label class="own-choice"><input type="checkbox" id="ownRemote"><span>Allow network speech for this reading<small>The voice provider may receive what you play. This resets with each text.</small></span></label>`}
    <p class="note">On-device speech · ${esc(S.native && useNeural() ? voiceNames() : voiceInfo(true))}</p>
    <div class="cta" style="margin:12px 0"><button class="btn p" data-act="labOwnGo">${ic('book')}Read it</button>
    ${t?'<button class="btn s" data-act="labOwnClear">Forget saved text</button>':''}</div>`,()=>labHooks.refresh());
}
// ----- into English: after a passage, one paragraph rendered in English, or the whole summed up, then the course's own English beside it.
// What a rendering most often loses is a name or a number, so those in the model are listed, each marked when the learner's version has it.
const NUMW = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }, NUMX = { hundred: 100, thousand: 1e3, million: 1e6 };
const NUMRE = new RegExp(`\\d[\\d,]*(?:\\.\\d+)?|\\b(?:${Object.keys(NUMW).join('|')})(?:[- ](?:${Object.keys(NUMW).join('|')}|hundred|thousand|million)\\b)*`, 'gi');
// The numbers in an English text, in digits or in words: 'two hundred', 'twenty-four', '1,500' and '1500' are all found.
export function enNums(t) {
  const out = new Set(); for (const m of String(t).matchAll(/\d[\d,]*(?:\.\d+)?/g)) out.add(+m[0].replace(/,/g, ''));
  let cur = 0, tot = 0, any = false; const end = () => { if (any) out.add(tot + cur); cur = tot = 0; any = false; };
  for (const w of String(t).toLowerCase().match(/[a-z]+|[^a-z\s-]/g) || []) {
    if (w in NUMW) { const goOn = !any || (cur === 0 && tot > 0) || (cur > 0 && cur % 100 === 0) || (cur % 100 >= 20 && cur % 10 === 0 && NUMW[w] < 10); if (!goOn) end(); cur += NUMW[w]; any = true; }      // twenty four, two hundred five, three thousand twenty
    else if (w in NUMX && any) { if (w === 'hundred') cur *= 100; else { tot += cur * NUMX[w]; cur = 0; } }
    else if (!(w === 'and' && any)) end();
  }
  end(); return out;
}
const isNum = f => /\d/.test(f) || NUMW[String(f).toLowerCase().split(/[- ]/)[0]] != null;
// Names and numbers in the model: a capitalized word that does not open a sentence (a run of them is one name), and every number but a lone 'one'.
export function enFacts(t) {
  t = String(t); const out = [], seen = new Set(), add = (s, k) => { if (!seen.has(k)) { seen.add(k); out.push(s); } };
  for (const m of t.matchAll(NUMRE)) { const v = [...enNums(m[0])][0]; if (v != null && !/^one$/i.test(m[0])) add(m[0], 'n' + v); }
  for (const m of t.matchAll(/[A-Z][\w’'-]*(?:\s+[A-Z][\w’'-]*)*/g)) { const before = t.slice(0, m.index).trimEnd(), lead = !before || /[.!?:"“«(—–]$/.test(before), name = (lead ? m[0].split(/\s+/).slice(1).join(' ') : m[0]).replace(/[’']s$/, ''); if (name && !/^I(?:[’'][a-z]+)?$/.test(name) && !isNum(name)) add(name, 'w' + name.toLowerCase()); }      // not I, I'm, I've
  return out;
}
export const hasFact = (mine, f) => isNum(f) ? [...enNums(f)].every(n => enNums(mine).has(n)) : String(mine).toLowerCase().includes(f.toLowerCase().slice(0, Math.max(4, f.length - 2)));
let REN = null;      // { P, pi: a paragraph, or -1 for a summary of the whole, mine: what was written, done }
function renSheet(upd) {
  const r = REN, P = r.P, all = r.pi < 0, ru = all ? P.ru.map(p => p.join(' ')) : [P.ru[r.pi].join(' ')], model = all ? P.en.join(' ') : P.en[r.pi] || '', main = P.q.find(Q => Q[0] === 0);
  const tabs = `<div class="seg" role="group" aria-label="What to put into English">${P.ru.map((_, i) => `<button class="${r.pi === i ? 'on' : ''}" data-act="labRenPick" data-i="${i}" aria-pressed="${r.pi === i}">${P.ru.length > 1 ? '¶ ' + (i + 1) : 'The text'}</button>`).join('')}${P.ru.length > 1 || LS && LS.listen ? `<button class="${all ? 'on' : ''}" data-act="labRenPick" data-i="-1" aria-pressed="${all}">Sum it up</button>` : ''}</div>`;
  let body;
  if (!r.done) body = `<p class="note" style="margin:10px 4px">${all ? 'Say in two or three English sentences what the passage is about and what it reports.' : 'Write this paragraph in plain English. Meaning matters, not word order.'}</p>${all && LS && LS.listen ? '' : `<div class="panel rtxt ru sm">${ru.map(p => `<p>${ruH(p)}</p>`).join('')}</div>`}
    <textarea class="ownt" id="rent" lang="en" rows="6" ${TIN} spellcheck="true" placeholder="${all ? 'In short, the passage says…' : 'Your English'}" aria-label="Your English">${esc(r.mine || '')}</textarea><div class="cta" style="margin:12px 0"><button class="btn p" data-act="labRenCheck">${ic('check')}Compare with the model</button></div>`;
  else { const facts = enFacts(model); body = `<div class="mod">Yours</div><div class="panel"><p>${esc(r.mine) || '<i>Nothing written</i>'}</p></div><div class="mod">The course's English</div><div class="panel"><p>${esc(model)}</p></div>
    ${facts.length ? `<div class="mod">Names and numbers in it</div><div class="grp">${facts.map(f => { const got = hasFact(r.mine, f); return `<div class="row"><span>${esc(f)}<small>${got ? 'In yours' : 'Not found in yours: check it'}</small></span>${ic(got ? 'check' : 'x')}</div>`; }).join('')}</div>` : ''}
    ${all && main ? `<div class="mod">The main point</div><div class="panel"><p>${esc(main[2][0][0])}</p></div>` : ''}
    <p class="note" style="margin:10px 4px">Compare the two sentence by sentence: a fact that is missing or changed in yours usually goes back to one word or ending read wrong.</p>
    <div class="cta" style="margin:12px 0"><button class="btn s" data-act="labRenPick" data-i="${r.pi}">Try it again</button>${!all && r.pi + 1 < P.ru.length ? `<button class="btn p" data-act="labRenPick" data-i="${r.pi + 1}">Next paragraph</button>` : `<button class="btn p" data-act="labRenDone">Done</button>`}</div>`; }
  const html = `${sheetHead('Put it into English', '')}${tabs}${body}`;
  upd ? sheetUpdate(html) : sheet(html, () => { REN = null; }, { push: sheetOpen() });
}
const wordsH = (s, gl) => { const toks = String(s).match(WRE) || []; let i = 0; return esc(s).replace(WRE, w => { const g = gl ? glossAt(gl, toks, i) : null; i++; return `<span class="w"${g ? ` role="button" tabindex="0" data-g="${esc(g)}"` : ''}>${w.replace(/([а-яёА-ЯЁ])́/g, '<span class="st">$1</span>').replace(/́/g, '')}</span>`; }); };
const kbd = () => keypad('labKb');
function openSes(mode, extra) {
  stopSpeak(); LS = Object.assign({ mode, pos: 0, cleared: 0, total: 0, right: 0, wrong: 0, score: 0, combo: 0, best: 0, xp: 0, t0: Date.now(), last: Date.now(), missed: new Map(), wrongIds: new Set(), byTag: {}, ans: [], fin: false }, extra);
  const e = $('#lab'); e.style.height = e.style.top = e.style.bottom = ''; e.hidden = false; document.body.classList.add('in-session'); document.body.style.overflow = 'hidden'; stressPressed(); sfx('start');
}
// A streak or goal celebration waits while 'More' or 'Redo' opens the next round, and shows when that one closes.
function celebLater() { if (LS) return; if (labBusy()) return setTimeout(celebLater, 300); if (celebQ.length) showCeleb(); }
function closeSes() {
  const s = LS; if (!s) return; clearTimeout(s.timer); clearInterval(s.clock); spHalt(); stopSpeak(); hideGloss(); exCond(false); $('#lcount').classList.remove('low'); if (s.firstToday) { const n = streak(); n && celebQ.unshift({ streak: n, freeze: grantFreeze(n) }); }
  if (s.own) {
    spLoad([]); $('#lgl').textContent='';
  }
  LS = null; const e = $('#lab'); e.hidden = true; e.style.height = e.style.top = e.style.bottom = ''; document.body.classList.remove('in-session'); document.body.style.overflow = ''; lbody.innerHTML = ''; lfoot.innerHTML = ''; flushLab(); labHooks.refresh(); if (celebQ.length) setTimeout(celebLater, 300);
  window.dispatchEvent(new CustomEvent('rc-closed', { detail: { kind: s.mode, today: !!(s.today || (s.opts && s.opts.today)), n: s.right + s.wrong, right: s.right } }));
}
function head() { const s = LS; if (!s) return; $('#lprog').style.width = clamp(s.cleared / Math.max(1, s.total) * 100, 0, 100) + '%'; if (s.ex) { if (!s.fin) $('#lcount').textContent = fmtSec(s.ex.limit ? Math.max(0, s.ex.limit - s.ex.used) : s.ex.used); return; } if (s.mode === 'deep' && s.fin && s.roles) $('#lcount').textContent = s.roles.filter(r => r === 0).length + '/' + s.total; else if (!(s.mode === 'deep' && S.labTimer && !s.fin)) $('#lcount').textContent = s.cleared + '/' + s.total; }      // a submitted passage shows its score
// Count one answer: the round's score, time, and (unless switched off) the day's goal, streak and XP.
// The daily goal, the day's orders and achievements move with Texts answers as they do with cards (session.js record()).
function tally(ok, xp, hear) {
  const s = LS, now = Date.now(); if (ok) { s.right++; s.combo++; s.best = Math.max(s.best, s.combo); } else { s.wrong++; s.combo = 0; }
  const secs = Math.min(90, Math.round((now - s.last) / 1000)); s.last = now; today()[6] += secs;
  if (!S.labCount) return;
  const L = logDay(); if (L.n === 0) s.firstToday = true; L.n++; if (ok) L.c++; L.t += Math.min(60, secs); META.tot.n = (META.tot.n || 0) + 1; s.xp += addXP(xp);
  const fin = [...questEvent('answers'), ...questEvent('minutes', Math.floor(L.t / 60), true)]; if (ok) { fin.push(...questEvent('row', s.combo, true)); if (hear) fin.push(...questEvent('listen')); }
  if (L.n === S.goal) { if (S.celeb && !celebQ.some(x => x.goal)) celebQ.push({ goal: S.goal }); setTimeout(() => { toast('Daily goal reached', S.goal + ' answers today', 'check'); sfx('goal'); confetti(120); }, 450); }
  save(); announce(checkAch(false)); if (fin.length) setTimeout(() => { toast('Quest complete', fin.join(' · '), 'target'); sfx('quest'); }, 900);
}
function react(ok, el) { sfx(ok ? 'good' : 'wrong', LS ? LS.combo : 0); hap(ok ? 'light' : 'bad'); pulse(ok ? .6 : -.9); flash(ok ? 'good' : 'bad'); if (ok && el) sparkAt(el, 12); }
// New items first, spread across the grammar points; once everything has been seen, missed ones and then the ones practised longest ago
// (markSeen keeps LB.seen in order of the last answer). A missed sentence waits for its day when the schedule is on: it comes back through dueItems.
function draw(pool, n, keyOf) {
  const neu = pool.filter(x => !seenOf(x.f).has(x.it[0])), groups = {}; for (const x of shuffle(neu)) (groups[keyOf ? keyOf(x) : ''] ??= []).push(x);
  const order = shuffle(Object.keys(groups)), out = []; while (out.length < n && order.some(k => groups[k].length)) for (const k of order) { if (out.length >= n) break; const x = groups[k].pop(); x && out.push(x); }
  if (out.length < n) {
    const pos = {}, old = pool.filter(x => seenOf(x.f).has(x.it[0])); for (const x of old) { const str = LB.seen[x.f] || ''; x._o = (missOf(x.f).has(x.it[0]) && !(x.f[0] === 's' && S.labSched) ? -1e6 : 0) + (pos[x.f] ??= Object.fromEntries(ids(str).map((id, i) => [id, i])))[x.it[0]]; }
    out.push(...old.sort((a, b) => a._o - b._o).slice(0, n - out.length)); if (old.length && !neu.length) LS_NOTE = 'You have seen every one of these. Starting again with the ones you missed and the oldest.';
  }
  return shuffle(out);
}
let LS_NOTE = '';

const itemId = x => x.f + ':' + x.it[0];
async function resumeRound(o, fresh, current) {
  const ids = remaining(o.today);
  if (!ids) return fresh;
  const q = [];
  for (const key of ids) {
    const [f, id] = key.split(':');
    if (!/^[sq]\d+$/.test(f)) continue;
    const d = await file(f), it = d?.items.find(t=>t[0]===id);
    if (!current() || !d) return [];
    if (it) q.push({f, n:d.n, it, tag:d.tags?.[it[1]]});
  }
  return q;
}
// ----- sentence drills
async function startFill0(current, o = {}) { fixSet(); LOADERR = false; loadDict().catch(() => { });      // the word tables name the form of a wrong choice; the round does not wait for them
  await labIndex();
  if (!current()) return;
  if (!IX.ok) { toast('Couldn’t load the texts', 'Check the connection and try again', 'info'); return; }
  const ls = o.lessons ? lessonKeys('s').filter(n=>o.lessons.includes(n)) : o.n ? [o.n] : scopeLessons('s'), data = (await Promise.all(ls.map(n => file('s' + n)))).filter(Boolean); let pool = [];
  for (const d of data) for (const it of d.items) { const tag = d.tags[it[1]]; if (o.tag && tag[0] !== o.tag) continue; pool.push({ f: 's' + d.n, n: d.n, it, tag }); }
  if (o.redo) { pool = []; for (const f of Object.keys(LB.miss).filter(f => f[0] === 's')) { const d = await file(f); if (d) for (const it of d.items) if (missOf(f).has(it[0])) pool.push({ f, n: d.n, it, tag: d.tags[it[1]] }); } }
  const chosen = o.lessons || o.n || S.labScope !== 'cur' || S.labCur ? ls : null;      // lessons the learner picked keep other lessons' due sentences out; following the course, every due sentence may come back
  const N = o.count || S.labN, back = o.due ? await dueItems(N) : o.redo || o.tag || o.ids ? [] : await dueItems(o.today ? Math.ceil(N / 2) : Math.max(2, Math.round(N / 4)), chosen);      // sentences whose day has come
  if (!current()) return;
  if (o.ids) pool=pool.filter(x=>o.ids.includes(itemId(x)));
  if (o.due) pool = back;
  if (!pool.length) { LOADERR ? toast('Couldn’t load the sentences', 'Check the connection and try again', 'info') : toast(o.due ? 'Nothing is due yet' : o.redo ? 'Nothing to go over' : 'No sentences here yet', o.due ? nextDue() : o.redo ? '' : 'Pick another lesson', 'info'); sfx('err'); return; }
  const taken = new Set(back.map(x => x.f + x.it[0])); let weak = [];
  if (o.today && !o.redo) { const wk = new Set(weakTags(ls).slice(0, 3).map(t => tk(t.n, t.key))); weak = draw(pool.filter(x => wk.has(tk(x.n, x.tag[0])) && !taken.has(x.f + x.it[0])), Math.min(Math.round(N / 3), Math.max(0, N - back.length))); for (const x of weak) taken.add(x.f + x.it[0]); }
  LS_NOTE = ''; const fresh = o.due ? shuffle(back) : o.redo ? shuffle(pool).slice(0, N) : shuffle([...back, ...weak, ...draw(pool.filter(x => !taken.has(x.f + x.it[0])), Math.max(0, N - back.length - weak.length), x => x.tag[0])]);
  const q = await resumeRound(o, fresh, current);
  if (!current()) return;
  if (q.length) beginStep(o.today, q.map(itemId)); if (o.ids) LS_NOTE = '';      // one sentence opened from Search is not a lap
  if (!q.length) return toast('Couldn’t resume this step', 'Reconnect or start a new plan', 'info');
  closeSheets(); openSes('fill', { q, total: q.length, opts: o, redraw: () => { if (LS.cur && !LS.cur.done) showFill(true); } }); if (LS_NOTE) setTimeout(() => toast('Second lap', LS_NOTE, 'repeat'), 700); showFill();
}
function showFill(same) {
  const s = LS, typed = same && $('#ltin') ? $('#ltin').value : ''; clearTimeout(s.timer); s.go = null; head(); if (s.pos >= s.q.length) return finish();
  const x = s.q[s.pos], it = x.it, old = same && s.cur;
  const key=tk(x.n,x.tag[0]), prior=stage(key), level=old?old.level:(s.opts.adaptive||S.labInput==='adaptive')?prior[0]:0;
  const noDict = level===5 && S.labDict === false, deaf = level===5 && (noDict || courseDeaf() || old?.fallback), whole=level>=5 && !deaf;      // no Russian voice, or dictation switched off: level 5 is asked as a gap, and the level is not lost for it
  // What settles the answer must stay on screen. A meaning hint (English, a number, an arrow) is always shown; an aspect or motion pair
  // keeps its English, since both members often fit the grammar; levels 3 and 4 keep the English, 3 also the dictionary form.
  const hk = hintKind(it[4]), hint = !!it[4] && !whole && (hk==='mean' || (level ? level===3 : S.labHint)), en = !whole && (level ? level!==2 || hk==='pair' : S.labEn==='always' || hk==='pair');
  const choose = old ? old.choose : level ? level<=2 && it[5].length>0 :
    it[5].length > 0 && (!it[4] || isDash(it[3]) || it[5].some(isDash) || S.labInput === 'choose' || (S.labInput === 'mix' && rnd(2) === 0));
  const q = s.cur = { x, done: false, choose, key, level, prior, whole, fallback:!!deaf, heard:!!old?.heard, at: old ? old.at : Date.now(), opts: old ? old.opts : choose ? shuffle([it[3], ...it[5]]) : null }, short = choose && q.opts.every(o => plain(o).length <= 11);
  const label=level ? level+'/6 · '+(deaf ? 'Fill the gap · ' + (noDict ? 'dictation is off' : 'dictation unavailable · no listening grade') : levels[level]) + (x.follow ? ' · same rule' : '') : S.labTagFirst ? esc(x.tag[1]) : lname(x.n) + (x.again ? ' · once more' : x.follow ? ' · same rule, new sentence' : x.due ? ' · back again' : '');
  const prompt=whole && level===5 ? `<button class="chip" data-act="labDictPlay">${ic('speaker')}Play again</button>` : level===6 ? esc(it[6]) : gapH(it);
  lbody.innerHTML = `<div class="qcard lcard"><div class="qlabel">${label}</div><div class="lsent ru" id="lsent">${prompt}</div>${hint ? `<div class="lhint ru">(${ruH(it[4])})</div>` : ''}${level>=3 && !whole && (isDash(it[3]) || it[5].some(isDash)) ? '<button class="chip" data-act="labEmpty">No word needed</button>' : ''}<div class="len" id="len"${en ? '' : ' hidden'}>${esc(it[6])}</div></div>` +
    (choose ? `<div class="opts${short ? ' two' : ''}">${q.opts.map((o, i) => `<button class="opt ru" data-act="labPick" data-i="${i}"><kbd>${i + 1}</kbd><span>${isDash(o) ? '— <small>no word</small>' : ruH(o)}</span></button>`).join('')}</div>`
      : `<input class="tin ru" id="ltin" lang="ru" ${TIN} enterkeyhint="done" placeholder="${whole ? 'Type the whole sentence' : hint ? 'the right form' : 'the missing word'}"${S.kbd ? ' readonly inputmode="none"' : ''}>${S.kbd ? kbd() : ''}`) + '<div id="lfb" role="status" aria-live="polite"></div>';
  lfoot.innerHTML = choose ? '' : `<div class="frow"><button class="btn s" data-act="labSkip">Don’t know</button><button class="btn p" data-act="labCheck">Check</button></div>`;
  s.shown = Date.now();      // a tap meant for the screen before this one is ignored for a moment
  if (whole && level===5 && !q.heard) dictPlay();
  if (!choose && typed) $('#ltin').value = typed;
  lbody.scrollTop = 0; if (!choose && !S.kbd) try { $('#ltin').focus({ preventScroll: true }); } catch (e) { }
}
async function dictPlay() {
  const s=LS, q=s?.cur;
  if (!q?.whole || q.level!==5 || q.done) return;
  const attempt=q.attempt=(q.attempt||0)+1;
  const buttons=$$('#lfoot button');
  if (!q.heard) buttons.forEach(b=>b.disabled=true);
  const ok=await speak(fullText(q.x.it),{force:true,tts:true});
  if (LS!==s || s.cur!==q || q.done || attempt!==q.attempt) return;
  q.heard=ok || q.heard;
  if (q.heard) { buttons.forEach(b=>b.disabled=false); return; }
  q.fallback=true;
  const field=$('#ltin'); if (field) field.value='';
  showFill(true);
}
export const judgeWhole = (value, choices, dictation = false) => gradeSentence(value, choices, { yo:S.yoEqual, dictation });
const tokEq = (u,e) => equivalent(u,e,S.yoEqual);
// The learner's sentence with the words the course's version does not have underlined.
function wordDiff(val, model) { const left = toks(model); return String(val).trim().split(/\s+/).map(w => { const t = toks(w)[0], k = t == null ? -1 : left.findIndex(x => tokEq(t, x)); if (k >= 0) { left.splice(k, 1); return esc(w); } return t == null ? esc(w) : `<u>${esc(w)}</u>`; }).join(' '); }
// What was picked and what the sentence needs, named from the word tables: '' when they cannot say.
function whyNot(x, val, choose) {
  const it = x.it, e = DICT && explainChoice({ picked: val, answer: it[3], hint: it[4], sentence: it[2], tag: x.tag[0] }, DICT, D.verbs); if (!e) return '';
  const w = t => `<span class="ru">${ruH(t)}</span>`, needs = !e.need ? '' : ` ${!e.after ? 'This sentence needs' : e.either ? `Here ${w(e.after.toLowerCase())} takes` : `After ${w(e.after.toLowerCase())} you need`} the ${esc(e.need)}.`;
  return `<small class="lwhy">You ${choose ? 'picked' : 'wrote'} ${w(String(val).trim())}: ${esc(e.picked)}.${needs}</small>`;
}
// Another sentence on the rule just missed: one not in this round, new if there is one. A sentence missed before waits for its own day.
function follower(x) {
  const s = LS, d = FILES[x.f]; if (!d || !S.labSched || s.opts.redo || s.opts.ids) return null;
  const inRound = new Set(s.q.filter(y => y.f === x.f).map(y => y.it[0])), seen = seenOf(x.f), pool = d.items.filter(it => it[1] === x.it[1] && !inRound.has(it[0]) && !missOf(x.f).has(it[0]));
  const it = shuffle(pool.filter(it => !seen.has(it[0])))[0] || shuffle(pool)[0]; return it ? { f: x.f, n: x.n, it, tag: x.tag, follow: true } : null;
}
function fillDone(val, giveUp) {
  const s = LS, q = s?.cur; if (!q || q.done || q.whole && q.level===5 && !q.heard) return; const x = q.x, it = x.it;
  if (!giveUp && !q.choose && !String(val).trim()) { try { $('#ltin').focus(); } catch (e) { } return; }
  q.done = true; q.val = val; const accepted=[it[3], ...(it[7] || [])];
  let ok, form = false, how = '';
  if (q.whole) {      // at level 6 every sentence of the lesson with the same English is accepted too
    const cands = accepted.map(a => [fullText([null, null, it[2], a]), a]); if (q.level === 6) for (const o of (FILES[x.f] || {}).items || []) if (o !== it && o[6] === it[6]) cands.push([fullText(o), o[3]]);
    const j = q.assessment = judgeWhole(giveUp ? '' : val, cands, q.level === 5);
    LB.judgments[itemId(x)] = [Date.now(), q.level, +j.form, +j.meaning, +j.dictation, 0]; ok = j.ok; form = j.form; how = j.how; q.model = j.model;
  } else ok = !giveUp && accepted.some(a => sameAns(val, a));
  q.ok = ok; const gram = q.gram = ok, first = !x.again, id = x.it[0], rule = S.labRule === 'always' || (S.labRule === 'wrong' && !ok);      // gram: the grammar point itself was right
  q.combo = s.combo;
  if (q.level && first && (!q.fallback || S.labDict===false) && (ok || !form)) { const nx = moveStage(q.key,q.prior,ok); if (nx !== q.prior[0]) setTimeout(() => toast(nx > q.prior[0] ? 'Up to level ' + nx : 'Back to level ' + nx, levels[nx] + ' · ' + x.tag[1], nx > q.prior[0] ? 'up' : 'info'), 500); }      // a slip elsewhere in a dictated or translated sentence neither lifts nor drops the point
  else if (!q.level && first && ok && !q.choose && it[4] && !isDash(it[3])) { const was = stage(q.key)[0], nx = creditTyped(q.key); if (nx > was) setTimeout(() => toast('Adaptive: up to level ' + nx, levels[nx] + ' · ' + x.tag[1], 'up'), 500); }      // typed forms in an ordinary round count toward the adaptive level too
  q.tracking = S.labCount ? track(lemmaCard(x.n,it[4]), q.level===5 && q.whole?'listen':'use', gram, {aided:!!q.choose, retry:!first, topic:'grammar|'+x.n+'|'+x.tag[0], expected:q.whole?fullText(it):it[3], you:val, context:it[2].replace('{}','…')}) : null;      // switched off, Texts stays apart from the cards
  answerStep(s.opts.today, itemId(x), ok);
  markSeen(x.f, id); if (first) { (LB.tag[tk(x.n, x.tag[0])] ??= [0, 0])[gram ? 0 : 1]++; (s.byTag[x.tag[0] + '|' + x.n] ??= [x.tag[1], 0, 0])[gram ? 1 : 2]++; }      // a retry is not fresh evidence about the point
  q.prevDue = LB.due[x.f + ':' + id] ? LB.due[x.f + ':' + id].slice() : null; q.wasWrong = s.wrongIds.has(x.f + id);
  if (!gram) { setMiss(x.f, id, true); s.wrongIds.add(x.f + id); s.missed.set(x.f + id, x); if (S.labSched) LB.due[x.f + ':' + id] = [dn() + IVL[0], 0]; } else if (!s.wrongIds.has(x.f + id)) schedRight(x.f, id);
  const d = today(); if (first) { d[0]++; if (ok) d[1]++; if (x.follow) { if (ok) s.f1 = (s.f1 || 0) + 1; } else { s.n1 = (s.n1 || 0) + 1; if (ok) s.r1 = (s.r1 || 0) + 1; } } tally(ok, ok ? (q.choose ? 5 : 8) : 1); persist();      // n1, r1: the round's first attempts, which its score is made of; f1: follow-up sentences got right, outside that score
  $('#lsent').innerHTML = gapH(it, it[3], gram ? 'ok' : 'no'); if (q.level || S.labEn !== 'never') $('#len').hidden = false;
  if (q.choose) $$('.opt', lbody).forEach((b, k) => { b.classList.add(nm(q.opts[k]) === nm(it[3]) ? 'ok' : q.opts[k] === val ? 'no' : 'dim'); b.disabled = true; });
  else { const inp = $('#ltin'); inp.readOnly = true; inp.classList.add(ok ? 'ok' : 'no'); try { inp.blur(); } catch (e) { } const k = $('.kbd', lbody); k && k.remove(); }
  const model = q.whole ? ruH(q.model || fullText(it)) : isDash(it[3]) ? 'no word goes here' : ruH(it[3]), mine = q.whole ? wordDiff(val, q.model) : esc(String(val).trim());
  const note = how === 'order' ? `<small>Another accepted order · <span class="ru">${model}</span></small>` : '';
  const hint = !ok && !giveUp && q.assessment ? `<small>${esc(q.assessment.hint)}</small>` : '';
  const why = ok || giveUp || q.whole ? '' : whyNot(x, val, q.choose);
  $('#lfb').innerHTML = `<div class="res ${ok ? 'ok' : 'no'}" id="lres"><b${ok ? ' class="ru"' : ''}>${ok ? ruH(PRAISE[rnd(PRAISE.length)]) : giveUp ? 'Here it is' : form ? 'Target form found · retry the sentence' : 'Not quite'}</b>${hint}${ok ? note : `<span class="ans ru">${model}</span>`}${why || (!ok && !giveUp && !q.choose ? `<small>You wrote: <span class="ru">${mine}</span></small>` : '')}</div>${rule ? `<div class="lrule"><b>${esc(x.tag[1])}</b>${mixH(studyRule(x.tag[0],x.n,x.tag[2]))}${explain(it[4],it[3],x.tag[0],x.n)}</div>` : ''}<button class="chip lsay" data-act="say" data-say="${esc(fullText(it))}" data-tts="1">${ic('speaker')}Hear the sentence</button>${!ok && x.n < THEM0 ? `<button class="chip lsay" data-act="grammar" data-n="${x.n}">${ic('book')}${lname(x.n)} grammar</button>` : ''}`;
  react(ok, $('.lcard', lbody)); if (S.labSay && !S.musicMode) setTimeout(() => { if (LS === s && s.cur === q) speak(fullText(it), { force: true, tts: true, automatic: true }); }, S.sfx && S.sfxAnswer !== false ? 380 : 0);      // the sentence waits for the answer sound to ring out
  // After a miss another sentence on the same rule comes one or two sentences later: getting it right takes the rule, not the memory of
  // the answer. The missed one returns on its own day. With no other sentence to ask, or no return days, it comes back in this round
  // itself, with at least three others in between; near the end it waits in the summary.
  const go = () => { if (LS !== s || s.cur !== q) return; s.go = null; x.tries = (x.tries || 0) + 1;
    const next = !q.gram && S.labRetry && !x.again && !x.follow ? follower(x) : null;
    if (next) s.q.splice(Math.min(s.q.length, s.pos + 2 + rnd(2)), 0, next);
    else if (!q.gram && S.labRetry && !x.follow && x.tries < 2 && s.q.length - s.pos - 1 >= 3) s.q.splice(Math.min(s.q.length, s.pos + 4 + rnd(3)), 0, Object.assign({}, x, { again: true }));
    else s.cleared++; s.pos++; showFill(); };
  if (ok && S.autoAdv && !rule && (!S.labSay || S.musicMode) && !note) { s.timer = setTimeout(go, Math.max(700, S.advMs)); lfoot.innerHTML = ''; }
  else { s.go = go; lfoot.innerHTML = `<div class="frow">${!ok && !giveUp && !q.choose ? '<button class="btn s" data-act="labOver">I was right</button>' : ''}<button class="btn p" data-act="labCont">Continue</button></div>`; if (!document.activeElement || document.activeElement.id !== 'ltin') try { $('[data-act=labCont]', lfoot).focus({ preventScroll: true }); } catch (e) { } requestAnimationFrame(() => { const r = $('#lfb'); r && r.scrollIntoView({ block: 'nearest', behavior: noMotion() ? 'instant' : 'smooth' }); }); }
}
// 'I was right': the answer is scored as a right typed one after all, with its XP, its place in the run and green marking.
function fillOverride() {
  const s = LS, q = s && s.cur; if (!q || !q.done || q.ok || s.mode !== 'fill') return; q.ok = true; const x = q.x, id = x.it[0], first = !x.again, d = today();
  if (q.assessment && LB.judgments[itemId(x)]) LB.judgments[itemId(x)][5] = 1;
  if (q.level && first && (!q.fallback || S.labDict===false)) moveStage(q.key,q.prior,true); else if (!q.level && first && x.it[4]) creditTyped(q.key);
  if (q.tracking) { undoTrack(q.tracking); track(lemmaCard(x.n,x.it[4]),q.tracking.skill,true,{topic:q.tracking.topic,aided:true}); }
  if (first) { answerStep(s.opts.today, itemId(x), false, true); answerStep(s.opts.today, itemId(x), true); }
  if (first && !q.gram) { const T = LB.tag[tk(x.n, x.tag[0])], b = s.byTag[x.tag[0] + '|' + x.n]; T[1]--; T[0]++; b[2]--; b[1]++; }
  if (first) { d[1]++; const k = x.follow ? 'f1' : 'r1'; s[k] = (s[k] || 0) + 1; } s.wrong--; s.right++; s.combo = (q.combo || 0) + 1; s.best = Math.max(s.best, s.combo);
  if (!q.gram) {
    if (q.wasWrong) { if (q.prevDue) LB.due[x.f + ':' + id] = q.prevDue; }      // it was missed earlier in this round: that miss stands
    else { s.missed.delete(x.f + id); s.wrongIds.delete(x.f + id); if (q.prevDue) LB.due[x.f + ':' + id] = q.prevDue; else delete LB.due[x.f + ':' + id]; schedRight(x.f, id); }
  }
  q.gram = true; if (S.labCount) { logDay().c++; s.xp += addXP(7); save(); } persist();      // a wrong typed answer earned 1 XP, a right one 8
  $('#lres').className = 'res ok'; $('#lres').innerHTML = '<b>Counted as correct</b>'; for (const e of $$('#lsent .gap, #ltin', lbody)) e.classList.replace('no', 'ok'); const o = $('[data-act=labOver]', lfoot); o && o.remove(); sfx('good'); hap('ok');
}

// ----- quick reads
// A quick read that works by ear: no digits, whose case the voice would have to guess (1703 году, № 3), and an explanation that does not
// point to the page (a colon, quotation marks, a capital letter).
export const earOk = it => !/\d|№/.test(it[2]) && !/colon|quotation|in quotes|bracket|capital|\bdash\b|written|spell|punctuation|comma|italic/i.test(it[6] || '');
async function startQuick0(current, o = {}) { fixSet(); LOADERR = false;
  await labIndex();
  if (!current()) return;
  if (!IX.ok) { toast('Couldn’t load the texts', 'Check the connection and try again', 'info'); return; }
  let pool = []; const mk = f => o.hear ? 'h' + f.slice(1) : f;      // quick listens keep their own misses (h18), retried by ear
  const fs = o.only ? ['q'+o.n] : o.redo ? Object.keys(LB.miss).filter(f => f[0] === (o.hear ? 'h' : 'q')).map(f => 'q' + f.slice(1)) : (o.lessons ? lessonKeys('q').filter(n=>o.lessons.includes(n)) : o.type != null ? scopeLessons('q') : scopeLessons('q')).map(n => 'q' + n);
  const load = async fs => { const out = []; (await Promise.all(fs.map(file))).forEach((d, i) => { if (d) for (const it of d.items) if (!o.redo || missOf(mk(fs[i])).has(it[0])) out.push({ f: fs[i], n: d.n, it }); }); return out; };
  pool = await load(fs);
  if (!current()) return;
  if (o.only) pool=pool.filter(x=>x.it[0]===o.only);
  if (o.hear && !o.redo && !o.only) { const fit = pool.filter(x => earOk(x.it)); if (fit.length) pool = fit; }      // by ear, only texts that work when heard
  if (o.type != null) {      // one kind of question: within the selected lessons
    pool=pool.filter(x=>String(x.it[1])===String(o.type));
    // A missing question type is an empty selection, never implicit permission to jump ahead.
  }
  if (!pool.length) { LOADERR ? toast('Couldn’t load the texts', 'Check the connection and try again', 'info') : toast(o.redo ? 'Nothing to retry' : 'No quick reads here yet', o.redo ? '' : 'Pick another lesson', 'info'); sfx('err'); return; }
  LS_NOTE = ''; const QN = o.count || S.labQN, fresh = o.redo ? shuffle(pool).slice(0, QN) : draw(pool, QN, x => x.it[1]);
  const q = await resumeRound(o, fresh, current);
  if (!current()) return;
  if (q.length) beginStep(o.today, q.map(itemId));
  if (!q.length) return toast('Couldn’t resume this step', 'Reconnect or start a new plan', 'info');
  const deaf = !!o.hear && courseDeaf(); if (deaf) setTimeout(() => toast('No Russian voice on this device', 'These texts are shown to read instead', 'info'), 700);      // nothing could be heard, so nothing is counted as listening
  closeSheets(); openSes('quick', { q, total: q.length, opts: o, hear: !!o.hear && !deaf, redraw: () => { if (LS.cur && !LS.cur.done) showQuick(true); } }); if (LS_NOTE) setTimeout(() => toast('Second lap', LS_NOTE, 'repeat'), 700); showQuick();
}
const choicesH = (texts, qi, sel, struck) => `<div class="opts rdo">${texts.map((t, i) => `<div class="optw${struck && struck.has(i) ? ' struck' : ''}"><button class="opt${sel === i ? ' sel' : ''}" data-act="labPick" data-i="${i}"${qi != null ? ` data-q="${qi}"` : ''} aria-pressed="${sel === i}"><kbd>${'ABCD'[i]}</kbd><span>${esc(t)}</span></button>${S.labStrike ? `<button class="xbtn" data-act="labStrike" data-i="${i}"${qi != null ? ` data-q="${qi}"` : ''} aria-label="Cross out choice ${'ABCD'[i]}" aria-pressed="${!!(struck && struck.has(i))}">${ic('x')}</button>` : ''}</div>`).join('')}</div>`;
// The four choices once answered: what each one was, and why.
const reviewH = (choices, order, pick) => `<div class="opts rdo done">${order.map((r, i) => `<div class="optw"><div class="opt ${r === 0 ? 'ok' : pick === i ? ROLES[r][1] : 'dim'}${pick === i ? ' you' : ''}"><kbd>${'ABCD'[i]}</kbd><span>${esc(Array.isArray(choices[r]) ? choices[r][0] : choices[r])}<small class="rl r${r}">${ROLES[r][0]}${pick === i ? ' · your choice' : ''}</small>${Array.isArray(choices[r]) && choices[r][1] ? `<small class="why">${esc(choices[r][1])}</small>` : ''}</span></div></div>`).join('')}</div>`;
function showQuick(same) {
  const s = LS; clearTimeout(s.timer); s.go = null; head(); if (s.pos >= s.q.length) return finish();
  const x = s.q[s.pos], it = x.it, old = same && s.cur, q = s.cur = old || { x, done: false, order: shuffle([0, 1, 2, 3]), struck: new Set() };
  if (s.hear && !old) spLoad(sents(it[2]));
  lbody.innerHTML = `<div class="qcard rcard"><div class="qlabel">${s.hear ? 'Quick listen' : 'Quick read'} · ${lname(x.n)}</div>${s.hear ? `<div id="lhid">${playerH()}</div><div class="rtxt ru" id="lrtxt" hidden>${ruH(it[2])}</div>` : `<div class="rtxt ru">${ruH(it[2])}</div><div class="cbtns"><button data-act="say" data-say="${esc(it[2])}" data-tts="1" aria-label="Listen">${ic('speaker')}</button></div>`}</div><div class="rq">${esc(it[4])}</div><div id="lch">${choicesH(q.order.map(r => it[5][r]), null, null, q.struck)}</div><div id="lfb" role="status" aria-live="polite"></div>`;
  lfoot.innerHTML = ''; lbody.scrollTop = 0; s.shown = Date.now(); if (q.sel != null) quickSel(q.sel, true); if (s.hear) { spDraw(); if (!old) spToggle(true); }
}
// A quick read is one hard question: the first tap only selects, and Check or a second tap on the same choice answers it.
function quickSel(i, redraw) {
  const s = LS, q = s && s.cur; if (!q || q.done || q.struck.has(i)) return;      // a crossed-out choice takes no tap until it is restored
  if (s.hear && !SP.heard) { toast('Listen first', 'Tap play, then answer from what you heard', 'info'); sfx('err'); return; }      // an answer with nothing heard is not listening
  if (q.sel === i && !redraw) return quickPick(i);
  q.sel = i; if (!redraw) { sfx('seg'); hap(); }
  $$('#lch .opt').forEach((b, k) => { b.classList.toggle('sel', k === i); b.setAttribute('aria-pressed', k === i); });
  lfoot.innerHTML = `<div class="frow"><button class="btn p ready" data-act="labQCheck">Check</button></div>`;
}
// again: a passage read before. Its answers are remembered, so they are not evidence about reading: no profile, no notebook, little XP.
function expose(p) {
  if (p.exposure) return;
  const key=p.f+':'+p.P.id;
  p.exposure=LB.exposed[key] || LB.pass[key] || ids(LB.seen[p.f]).includes(p.P.id) ? 'repeat':'new';
  LB.exposed[key]=Date.now();
  persist();
}
// Counts refer to roles in the authoring file, independent of the shuffled
// screen order. Record one choice per question when the answers are submitted.
function recordChoice(f,id,index,role) {
  if (role==null || !FKEY.test(f) || !/^[\w-]{4}$/.test(id)) return;
  const key=`${f}:${id}:${index}`;
  const a=LB.choices[key]??=[0,0,0,0]; a[role]=Math.min(1e6,a[role]+1);
}
function recRead(type, role, kind, hear, question, choices, again) {
  const answer = i => Array.isArray(choices[i]) ? choices[i][0] : choices[i];
  if (S.labCount && !again) track(null,hear?'listen':'read',role===0,{topic:(hear?'ear|':'text|')+type,context:question,you:answer(role),expected:answer(0)});
  if (!again) { if (hear) { LB.lis[role]++; (LB.lt[type] ??= [0, 0, 0, 0])[role]++; } else (LB.typ[type] ??= [0, 0, 0, 0])[role]++; }
  const d = today(); d[kind === 'q' ? 2 : 4]++; if (!role) d[kind === 'q' ? 3 : 5]++; LS.score += role === 0 ? 1 : role === 1 && S.labHalf ? .5 : 0; tally(role === 0, again ? (role === 0 ? 2 : 0) : role === 0 ? 12 : role === 1 ? 5 : 1, hear); }
function quickPick(i) {
  const s = LS, q = s.cur; if (!q || q.done) return; q.done = true; const x = q.x, it = x.it, role = q.role = q.order[i];
  if (s.hear) { spHalt(); SP.part = false; SP.i = 0; }
  answerStep(s.opts.today, itemId(x), role === 0);
  recordChoice(s.hear?'h'+x.f.slice(1):x.f,it[0],0,role);
  markSeen(x.f, it[0]); setMiss(s.hear ? 'h' + x.f.slice(1) : x.f, it[0], role !== 0); recRead(it[1], role, 'q', s.hear, it[4], it[5]); persist(); s.ans.push({ x, role, order: q.order, pick: i }); if (role) s.missed.set(x.f + it[0], x);      // a miss by ear comes back by ear
  const go = () => { if (LS !== s || s.cur !== q) return; s.go = null; s.cleared++; s.pos++; showQuick(); };
  if (S.labQFeed === 'end') { sfx('tap'); hap(); $$('.opt', lbody).forEach((b, k) => { b.disabled = true; if (k === i) b.classList.add('sel'); }); s.timer = setTimeout(go, 260); return; }
  $('#lch').innerHTML = reviewH(it[5], q.order, i); if (s.hear) { $('#lrtxt').hidden = false; $('#lhid').innerHTML = playerH(true); spDraw(); }
  $('#lfb').innerHTML = `<div class="lrule"><b>${QTYPES[it[1]]}</b>${esc(it[6])}</div><div class="len lenq" id="len" hidden>${esc(it[3])}</div><button class="chip lsay" data-act="labEn">${ic('text')}English</button>`;
  react(role === 0, $('.rcard', lbody)); if (role === 1) toastOnce('weaker', 'Near miss', 'Find the detail that changes the meaning.');
  s.go = go; lfoot.innerHTML = `<div class="frow"><button class="btn p" data-act="labCont">Continue</button></div>`; if (!document.activeElement || document.activeElement.id !== 'ltin') try { $('[data-act=labCont]', lfoot).focus({ preventScroll: true }); } catch (e) { } requestAnimationFrame(() => { const r = $('#lfb'); r && r.scrollIntoView({ block: 'nearest', behavior: noMotion() ? 'instant' : 'smooth' }); });
}
function toastOnce(k, a, b) {
  const s=LS, key='lab'+k;
  if (META.seenTips[key]) return;
  setTimeout(()=>{
    if (LS!==s || !s || s.fin || META.seenTips[key]) return;
    META.seenTips[key]=1; save(); toast(a,b,'bulb');
  },500);
}

// ----- analysis: a passage and its questions
async function startDeep0(current, f, id, hear, today) { fixSet(); dictSoon();
  await labIndex();
  if (!current()) return;
  if (!IX.ok) { toast('Couldn’t load the texts', 'Check the connection and try again', 'info'); return; }
  const d = await file(f), P = d && d.items.find(p => p.id === id);
  if (!current()) return;
  if (!P) { toast('Couldn’t open that passage', 'Check the connection and try again', 'info'); sfx('err'); return; }
  spPass(P);
  closeSheets(); openSes('deep', { f, P, today, listen: f[0] === 'l' || !!hear, total: P.q.length, pick: P.q.map(() => null), ord: P.q.map(() => shuffle([0, 1, 2, 3])), struck: P.q.map(() => new Set()), en: false, looked: 0, redraw: () => keepPlace(showPass) });
  if (today?.picks?.length === P.q.length) {
    LS.pick = LS.ord.map((order, i) => order.includes(today.picks[i]) ? order.indexOf(today.picks[i]) : null);
  }
  const sv = !today && psSaved();      // the same passage left unfinished: its answers, choice order, crossings-out, time and plays come back
  if (sv && sv.f === f && sv.id === id && sv.pick.length === P.q.length) {
    const okOrd = o => Array.isArray(o) && o.length === 4 && [0, 1, 2, 3].every(r => o.includes(r));
    LS.ord = LS.ord.map((o, i) => okOrd(sv.ord[i]) ? sv.ord[i].slice() : o); LS.pick = sv.pick.map(x => Number.isInteger(x) && x >= 0 && x < 4 ? x : null);
    LS.struck = LS.struck.map((x, i) => new Set((Array.isArray(sv.struck) && Array.isArray(sv.struck[i]) ? sv.struck[i] : []).filter(r => Number.isInteger(r) && r >= 0 && r < 4 && r !== LS.pick[i])));
    if (Number.isFinite(sv.secs) && sv.secs > 0) LS.t0 = Date.now() - Math.min(sv.secs, 6 * 3600) * 1000; if (Number.isInteger(sv.plays) && sv.plays > 0) { SP.plays = Math.min(sv.plays, 9); SP.heard = true; }
  }
  if (S.labTimer) startClock(LS);
  showPass(); toastOnce(LS.listen ? 'hear' : 'deep', LS.listen ? 'Read the questions, then listen' : 'Answer all the questions, then submit', LS.listen ? 'The text stays hidden until you submit your answers.' : 'You can change an answer until you submit. Nothing is marked before that.');
}

// ----- the mock exam: several passages, one clock, nothing marked until the end
const mkPart = (f, P, lv) => ({ f, P, lv, pick: P.q.map(() => null), ord: P.q.map(() => shuffle([0, 1, 2, 3])), struck: P.q.map(() => new Set()), roles: null, plays: 0 });      // plays: used so far, in a listening exam
async function exBuild(saved, lis, current) {
  await labIndex();
  if (!current()) return null;
  if (!IX.ok) { LOADERR = true; return null; }
  const parts = [];
  if (saved) {
    for (const p of saved.parts) {
      if (!current()) return null;
      const d = await file(p[0]), P = d && d.items.find(x => x.id === p[1]); if (!P || !LVK.includes(p[2]) || p[3].length !== P.q.length || p[4].length !== P.q.length) return null;
      const part = mkPart(p[0], P, p[2]);
      part.pick = p[3].map(x => Number.isInteger(x) && x >= 0 && x < 4 ? x : null);
      part.ord = p[4].map((o, i) => Array.isArray(o) && o.length === 4 && [0, 1, 2, 3].every(r => o.includes(r)) ? o.slice() : part.ord[i]);
      part.struck = P.q.map((q, i) => new Set((Array.isArray(p[5]) && Array.isArray(p[5][i]) ? p[5][i] : []).filter(x => Number.isInteger(x) && x >= 0 && x < 4 && x !== part.pick[i])));
      if (['new','repeat'].includes(p[7])) part.exposure=p[7];
      if (lis) part.plays = clamp(Number.isInteger(p[6]) ? p[6] : 0, 0, 9);
      parts.push(part);
    }
    const limit = Number.isFinite(saved.limit) && saved.limit > 0 ? Math.min(saved.limit, 6 * 3600) : 0;
    return { form: saved.form, forward:saved.forward===true, hold:lis && saved.hold===true, lis: !!lis, plays: lis ? (saved.pl === 1 ? 1 : 2) : 0, slow: lis && saved.sl === 1, parts, pi: clamp(saved.pi | 0, 0, parts.length - 1), used: Math.min(saved.used, limit || 6 * 3600), limit, rep: Number.isInteger(saved.rep) && saved.rep > 0 ? saved.rep : 0 };
  }
  const plan = exPlan(lis); if (!plan) return null;
  if (!plan.list) { const d = await file(plan.form); if (!d) return null; for (const P of d.items) if (LVK.includes(P.lv)) parts.push(mkPart(plan.form, P, P.lv)); }
  else for (const [f, id, lv] of plan.list) { if (!current()) return null; const d = await file(f), P = d && d.items.find(x => x.id === id); if (P) parts.push(mkPart(f, P, lv)); }
  const nq = parts.reduce((a, p) => a + p.P.q.length, 0);      // the time limit is set for thirty questions and scales with the count
  return parts.length ? { form: plan.form, forward:!!S.labExForward, hold:lis, lis: !!lis, plays: lis ? S.labExPlays : 0, parts, pi: 0, used: 0, limit: Math.round(S.labExamMin * nq / 30) * 60, rep: plan.kind === 'again' ? parts.length : plan.rep || 0 } : null;
}
async function startExam0(current, resume, lis) { fixSet(); LOADERR = false; lis = !!lis;
  const saved = exSaved(lis); if (resume && !saved) return; if (!resume && saved) return examSheet(true, lis);      // never start a second exam over one that is under way
  if (lis && courseDeaf()) { toast('No Russian voice on this device', 'On an iPhone: Settings, Accessibility, Spoken Content, Voices', 'info'); sfx('err'); return; }      // nothing could be heard
  const ex = await exBuild(resume ? saved : null, lis, current);
  if (!current()) return;
  if (!ex) { if (resume && !LOADERR) exDrop(lis); toast(LOADERR ? 'Couldn’t load the exam' : resume ? 'That exam can no longer be picked up' : 'No exam could be put together', LOADERR ? 'Check the connection and try again' : resume ? 'Its passages have changed since' : '', 'info'); sfx('err'); if ($('#spc .exgo')) examSheet(true, lis); return; }
  closeSheets(); const p0 = ex.parts[ex.pi];
  openSes('deep', { ex, f: p0.f, P: p0.P, listen: lis, total: ex.parts.reduce((a, p) => a + p.P.q.length, 0), pick: p0.pick, ord: p0.ord, struck: p0.struck, en: false, looked: 0, redraw: () => { if (!LS.fin) { const y = lbody.scrollTop; showPass(); lbody.scrollTop = y; } } });
  exCond(true); exSp(p0); if (!lis) expose(p0); exClock(LS); showPass(); exSave();
  if (lis) toastOnce('lexam', ex.plays === 1 ? 'Each passage plays once' : 'Each passage plays twice', 'Read its questions first, then tap play. Nothing is marked until the end; if you leave, your answers and plays are kept.');
  else if (ex.forward) toast('Forward-only practice','Answer each page before moving on. Previous pages are locked.','info');
  else toastOnce('exam', 'Nothing is marked until the end', 'Move between the passages as you like. If you leave, your answers are kept.');
}
// The player holds the passage on screen: in a listening exam, with the plays it has used; in a reading exam, nothing.
function exSp(p) { if (!LS || !LS.ex || !LS.ex.lis) return spLoad([]); spPass(p.P); if (!LS.fin) { SP.plays = p.plays || 0; SP.heard = SP.plays > 0; LS.ex.hold=!SP.heard; } }
// Exam conditions: real test texts carry no stress marks, so they are hidden (and their switch with them) until the answers are marked.
function exCond(on) { on = !!on && !S.labExStress; $('#lab').classList.toggle('nost', on); const b = $('#lStress'); if (b) b.hidden = on; }      // 'Show stress marks' on the exam sheet makes it easier, and keeps them
// A past sitting opened again from the history: its result and every passage with the answers given, read only.
async function exReopen(current, t) {
  const e = LB.ex.find(x => x.t === t); if (!e || !e.parts) return; await labIndex(); const parts = [];
  for (const [f, id, lv, pick, ord] of e.parts) {
    if (!current()) return;
    const d = await file(f), P = d && d.items.find(x => x.id === id);
    if (!current()) return;
    if (!P || P.q.length !== pick.length) { toast(LOADERR ? 'Couldn’t load that exam' : 'That exam can no longer be opened', LOADERR ? 'Check the connection and try again' : 'Its passages have changed since', 'info'); sfx('err'); return; }
    const p = mkPart(f, P, lv); p.pick = pick.slice(); p.ord = ord.map(o => o.slice()); p.roles = P.q.map((Q, qi) => p.pick[qi] == null ? null : p.ord[qi][p.pick[qi]]); parts.push(p);
  }
  const ex = { form: e.f, lis: isEar(e), plays: e.pl || 0, slow: !!e.sl, parts, pi: 0, used: e.secs, limit: 0, rep: e.rep || 0, res: e, timeUp: !!e.up, past: true }; ex.best = parts.reduce((a, p) => a + p.roles.filter(r => r === 0).length, 0);
  closeSheets(); const p0 = parts[0];
  openSes('deep', { ex, f: p0.f, P: p0.P, listen: ex.lis, total: parts.reduce((a, p) => a + p.P.q.length, 0), pick: p0.pick, ord: p0.ord, struck: p0.struck, roles: p0.roles, fin: true, en: false, looked: 0, redraw: () => { const y = lbody.scrollTop; ex.view === 'res' ? showExRes() : showPass(); lbody.scrollTop = y; } });
  spLoad([]); showExRes();
}// The clock counts only while the exam is on the screen.
function exClock(s) {
  clearInterval(s.clock); let at = Date.now(), n = 0;
  s.clock = setInterval(() => {
    if (LS !== s || s.fin) return clearInterval(s.clock); const now = Date.now(), dt = (now - at) / 1000; at = now; if (document.hidden || s.ex.hold || dt > 5) return;
    s.ex.used += dt; if (++n % 15 === 0) exSave();
    const c = $('#lcount');
    if (s.ex.limit) {      // a warning at ten and at two minutes left, so the end does not arrive unannounced in the middle of a question
      const left = s.ex.limit - s.ex.used; c.textContent = fmtSec(Math.max(0, left)); c.classList.toggle('low', left < 300);
      for (const m of [600, 120]) if (left <= m && s.ex.limit > m + 60 && !(s.warned ??= {})[m]) { s.warned[m] = 1; toast(m / 60 + ' minutes left', 'When time runs out the exam is marked as it stands', 'clock'); hap('bad'); }
      if (left <= 0) exEnd(true);
    } else c.textContent = fmtSec(s.ex.used);      // with no limit, the time used
  }, 1000);
}
// Back on a passage begun before, the screen opens at its first unanswered question (or at the one asked for); a fresh one at the top.
function exGo(i, at) {
  const s = LS, ex = s.ex, p = ex.parts[i];
  if (!p) return;
  if (ex.forward && !s.fin) {
    if (i!==ex.pi+1 || s.pick.some(x=>x==null)) {
      toast('Finish this passage first','Forward-only practice locks each page when you leave it.','info'); return;
    }
  }
  if (!ex.lis && !s.fin) expose(p);
  if (ex.lis && !s.fin) ex.parts[ex.pi].plays = completedPlays();      // leaving a passage before the end does not count as hearing it
  ex.pi = i; exSp(p); Object.assign(s, { f: p.f, P: p.P, pick: p.pick, ord: p.ord, struck: p.struck, roles: p.roles, lastQuestion: undefined, missCursor: undefined, readAt: undefined });      // the Questions chip starts afresh on each passage
  showPass(); lbody.scrollTop = 0; const k = at != null ? at : !s.fin && p.pick.some(x => x != null) ? p.pick.findIndex(x => x == null) : -1, e = k >= 0 && $('#pq' + k, lbody); if (e) e.scrollIntoView({ block: 'start' }); exSave();
}
function exFoot() {
  const s = LS, ex = s.ex, n = ex.parts.length, left = ex.parts.reduce((a, p) => a + p.pick.filter(x => x == null).length, 0);
  if (s.fin) { lfoot.innerHTML = `<div class="frow"><button class="ibtn" data-act="labExPrev" aria-label="Previous passage"${ex.pi ? '' : ' disabled'}>${ic('prev')}</button><button class="btn s" data-act="labEnTog">${s.en ? 'Hide English' : 'English'}</button><button class="btn s" data-act="labExRes">Results</button><button class="btn p" data-act="labExNext"${ex.pi + 1 < n ? '' : ' disabled'}>Next</button></div>`; return; }
  s.cleared = s.total - left; head(); const last = ex.pi === n - 1;
  if (ex.forward) {
    const open=s.pick.filter(x=>x==null).length;
    lfoot.innerHTML=`<p class="note" role="status">Forward only · ${open?plural(open,'question')+' left on this page':'Page complete'}</p><div class="frow"><button class="btn p" id="lsub" data-act="${last?'labExEnd':'labExNext'}"${open?' disabled':''}>${last?'Finish':'Lock and continue'}</button></div>`;
    return;
  }
  lfoot.innerHTML = `<div class="frow"><button class="ibtn" data-act="labExPrev" aria-label="Previous passage"${ex.pi ? '' : ' disabled'}>${ic('prev')}</button><button class="btn s" data-act="labExMap">${left ? left + ' to answer' : 'All answered'}</button><button class="btn p${last && !left ? ' ready' : ''}" data-act="${last ? 'labExEnd' : 'labExNext'}" id="lsub">${last ? 'Finish' : 'Next passage'}</button></div>`;
}
function exMap() {
  const s = LS, ex = s && s.ex; if (!ex || s.fin || ex.forward) return;
  sheet(`${sheetHead('The exam so far', '')}<div class="grp">${ex.parts.map((p, i) => { const a = p.pick.filter(x => x != null).length, n = p.pick.length; const pl = ex.lis ? (i === ex.pi ? SP.plays : p.plays) : 0; return `<button class="row${i === ex.pi ? ' on' : ''}" data-act="labExJump" data-i="${i}"><span>Passage ${i + 1}<small>${esc(p.P.g)} · ${a} of ${n} answered${ex.lis ? ` · ${pl ? `played ${pl} of ${ex.plays}` : 'not played yet'}` : ''}</small></span><i class="dot ${a === n ? 'mature' : a ? 'young' : ''}"></i></button>`; }).join('')}</div>
  <div class="mod"></div><div class="frow">${ex.parts.some(p => p.pick.some(x => x == null)) ? '<button class="btn s" data-act="labExFirst">First unanswered</button>' : ''}<button class="btn p" data-act="labExEnd">Finish the exam</button></div>`);
}
function exAsk() {
  const s = LS; if (!s || !s.ex || s.fin) return; const left = s.ex.parts.reduce((a, p) => a + p.pick.filter(x => x == null).length, 0);
  modal(`<div class="insig">${ic('flag')}</div><h2>Finish the exam?</h2><p>${left ? `${left} question${left > 1 ? 's are' : ' is'} not answered and will score nothing.` : 'Every question is answered.'} After this the answers are marked and can no longer be changed.</p><button class="btn p full" data-act="labExDone">Finish and see my level</button>${left ? '<button class="btn s full" style="margin-top:10px" data-act="labExFirst">Go to the first unanswered</button>' : ''}<button class="btn s full" style="margin-top:10px" data-act="labExStay">Keep working</button>`);
}
// The level estimate. A level is held when the best answer was chosen on two thirds of its questions (4 of 6) and on 70% of all the
// questions up to it. One level that is not held is passed over when the two above it are held and four answers in five so far were
// best: one slip on a six-question level must not sink a strong sitting, while a reader who misses a whole level stops there. Half or
// more right overall is never 'Below 1'. lo and hi: the range one or two answers could move the estimate within.
const HOLD = 2 / 3, POOL = .7, SKIP = .8;
export const exNeed = n => Math.ceil(n * HOLD - 1e-9);
export function exLevel(lv) {
  const ks = LVK.filter(k => lv[k] && lv[k][1]), st = {}, sum = to => ks.slice(0, to).reduce((a, k) => [a[0] + lv[k][0], a[1] + lv[k][1]], [0, 0]);
  const holds = i => { const r = lv[ks[i]], [b, n] = sum(i + 1); return r[0] >= exNeed(r[1]) && b / n >= POOL - 1e-9; };
  let est = '0', skip = '', stop = false;
  ks.forEach((k, i) => {
    if (stop) { st[k] = holds(i) ? 'held' : 'no'; return; }
    if (holds(i)) { est = k; st[k] = 'held'; return; }
    const [b, n] = sum(i + 3); if (!skip && i + 2 < ks.length && holds(i + 1) && holds(i + 2) && b / n >= SKIP) { skip = k; st[k] = 'skip'; return; }
    st[k] = 'no'; stop = true;
  });
  const [tb, tn] = sum(ks.length), low = est === '0' && tn > 0 && tb / tn >= .5; if (low) est = 'x1';
  const i = LVK.indexOf(est), up = LVK[i + 1], ur = up && lv[up], hi = ur && ur[1] && ur[0] / ur[1] >= .5 ? up : est;
  const lo = est !== '0' && (skip || low || lv[est][0] === exNeed(lv[est][1])) ? LVK[i - 1] || '0' : est;
  return { est, skip, low, st, lo, hi };
}
const exEst = e => exLevel(e.lv).est;      // past sittings are read with today's rule
// Only what was sat is recorded: a passage with no answer stays unread, and a sitting keeps its blanks, its picks and how it ended.
function exEnd(timeUp) {
  const s = LS, ex = s && s.ex; if (!ex || s.fin) return; if (ex.lis) ex.parts[ex.pi].plays = completedPlays(); closeModal(); closeSheets(); hideGloss(); spHalt(); SP.part = false; SP.i = 0; s.fin = true; clearInterval(s.clock); s.secs = ex.used; s.last = Date.now(); ex.timeUp = !!timeUp; exCond(false);
  const lv = {}, ty = {}, prev = exLast(ex.lis); let best = 0, n = 0, bl = 0;
  for (const p of ex.parts) {      // a passage met before (read on the ladder, heard by ear) is no fresh evidence; nor is a prepared form taken again
    p.roles = p.P.q.map((Q, qi) => p.pick[qi] == null ? null : p.ord[qi][p.pick[qi]]); const b = p.roles.filter(r => r === 0).length, k = p.f + ':' + p.P.id, read = /^[pl]/.test(p.f) && LB.pass[k], again = p.exposure==='repeat' || (ex.form === 'mix' || ex.lis ? !!read : !!ex.rep);
    p.P.q.forEach((Q, qi) => { const r = p.roles[qi]; recordChoice(p.f,p.P.id,qi,r); (lv[p.lv] ??= [0, 0])[1]++; (ty[Q[0]] ??= [0, 0])[1]++; n++; if (r == null) bl++; if (r === 0) { lv[p.lv][0]++; ty[Q[0]][0]++; best++; } if (r != null) recRead(Q[0], r, 'p', !!ex.lis, Q[1], Q[2], again); });
    if (!p.roles.some(r => r != null)) continue;
    markSeen(p.f, p.P.id); if (/^[pl]/.test(p.f)) { LB.pass[k] = read ? [read[0], read[1], Date.now(), read[3], b] : [b, p.P.q.length, Date.now(), 0]; setMiss(p.f, p.P.id, b < p.P.q.length); }
  }
  const L = exLevel(lv);
  ex.res = { t: Date.now(), secs: Math.round(ex.used), f: ex.form, est: L.est, lv, ty, parts: ex.parts.map(p => [p.f, p.P.id, p.lv, p.pick.slice(), p.ord.map(o => o.slice())]) };
  ex.res.forward=!!ex.forward;
  ex.res.fresh=ex.parts.filter(p=>p.exposure==='new').length;
  ex.res.repeat=ex.parts.filter(p=>p.exposure==='repeat').length;
  ex.res.unseen=ex.parts.length-ex.res.fresh-ex.res.repeat;
  if (ex.lis) ex.res.plays=ex.parts.reduce((sum,p)=>sum+(p.plays||0),0);
  if (bl) ex.res.bl = bl; if (timeUp) ex.res.up = 1; if (ex.rep) ex.res.rep = ex.rep; if (ex.lis) { ex.res.pl = ex.plays; if (ex.slow) ex.res.sl = 1; }
  ex.best = best; LB.ex.push(ex.res); LB.ex = LB.ex.slice(-60);
  const secs = Math.min(3 * 3600, Math.round(ex.used)); today()[6] += secs; if (S.labCount) { logDay().t += secs; save(); } exDrop(!!ex.lis); flushLab();
  showExRes(); sfx('done'); hap('ok'); pulse(best / Math.max(1, n) > .5 ? 1 : -.4);
  if (exCounts(ex.res) && !ex.rep && L.est !== '0' && !L.low && (!prev || LVK.indexOf(L.est) >= LVK.indexOf(exEst(prev)))) confetti(120);      // for the level, not the raw score
  if (timeUp) toast('Time is up', 'The exam was marked as it stood', 'clock');
}
function showExRes() {
  const s = LS, ex = s.ex, r = ex.res, n = s.total, L = exLevel(r.lv), counts = exCounts(r), lvl = LEVELS.find(l => l[0] === L.est), ans = ex.parts.flatMap(p => p.roles), c = [0, 1, 2, 3].map(x => ans.filter(a => a === x).length), blank = ans.filter(a => a == null).length;
  ex.view = 'res'; hideGloss(); spHalt(); $('#lprog').style.width = '100%'; const lc = $('#lcount'); lc.classList.remove('low'); lc.textContent = ex.best + '/' + n;
  const types = Object.keys(r.ty).map(k => [+k, r.ty[k]]).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1]);
  const genres = new Map();
  for (const part of ex.parts) {
    const key = part.P.g || 'Other';
    const totals = genres.get(key) || {best:0, questions:0};
    totals.best += part.roles.filter(x => x === 0).length;
    totals.questions += part.roles.length;
    genres.set(key, totals);
  }
  const STATE = { held: ['held', 'ok'], skip: ['passed over: the two levels above were held', 'mid'], no: ['not held', 'no'] };
  const why = !counts ? `More than a third of the questions were left blank, so this sitting gives no level${ex.form !== 'mix' && !ex.lis && !ex.rep ? ' and the form stays unused' : ''}.` : L.low ? 'No level was held, but half or more of all the answers were best, so the estimate stays at level 1.' : L.skip ? `An uneven profile: ${lvName(L.skip).toLowerCase()} was not held, but the two levels above it were, with four answers in five best so far.` : '';
  const hist = LB.ex.filter(e => exCounts(e) && !e.rep && e.t <= r.t && isEar(e) === !!ex.lis).slice(-3).map(e => estName(exEst(e)));
  const top = LVK.filter(k => r.lv[k]).pop() || 'x1', capped = ex.lis && top !== 'x3';      // a listening exam reaches only as high as the passages written for the ear
  const tags = [ex.lis && ex.plays === 1 && 'one play each', ex.slow && 'slower speech', ex.timeUp && 'time ran out', ex.rep && (ex.form !== 'mix' && !ex.lis ? 'a practice repeat of a form taken before' : ex.rep + ' passage' + (ex.rep > 1 ? 's' : '') + (ex.lis ? ' heard before' : ' read before')), blank && blank + ' not answered'].filter(Boolean);
  lbody.innerHTML = `<div class="sum exsum"><div class="exlv"><small>${ex.lis ? 'Listening' : 'Reading'} practice band</small><b>${counts ? estName(L.est) : '—'}</b><span>${!counts ? 'Not enough answered to estimate' : (lvl ? esc(ex.lis ? EAR_LV[lvl[0]] : lvl[2]) : (ex.lis ? 'Level 1 was not held in this sitting' : 'Level 1 was not held on this form')) + (L.lo !== L.hi ? ` · practice range ${estName(L.lo)} to ${estName(L.hi)}` : '')}</span></div>
  <p class="note">Practice band only. This short exercise does not predict a DLPT score.</p>
  <p class="note">${r.forward?'Forward only':'Free navigation'}${Number.isInteger(r.fresh)?` · ${r.fresh} new texts · ${r.repeat} repeated · ${r.unseen} unopened`:''}${ex.lis && Number.isInteger(r.plays)?` · ${r.plays} complete plays`:''}</p>
  <p>${ex.best} of ${n} best answers · ${fmtSec(r.secs)}${tags.length ? ' · ' + tags.join(' · ') : ''}</p>${why ? `<p class="note" style="margin:6px 4px 0">${esc(why)}</p>` : ''}
  <div class="missed"><h2 class="sec"><span>By level</span></h2><div class="grp">${LEVELS.filter(l => r.lv[l[0]]).map(l => { const a = r.lv[l[0]], st = STATE[L.st[l[0]]] || STATE.no; return `<div class="row exrow"><span>Level ${l[1]}<small>${a[0]} of ${a[1]} best · needs ${exNeed(a[1])} · ${st[0]}</small></span><div class="exbar"><i class="${st[1]}" style="width:${a[0] / a[1] * 100}%"></i><u></u></div></div>`; }).join('')}</div>
  <p class="note" style="margin:10px 4px 0">A level is held when you chose the best answer on two thirds of its questions and on 70% of all the questions up to it. The practice band is the highest level held with the levels under it held too, though one weak level is passed over when the two above it are held and four answers in five were best.${counts && L.hi !== L.est ? ` You are close to level ${estName(L.hi)}.` : ''}${capped ? ` This exam went up to level ${estName(top)}, the highest written for the ear so far, so it cannot show a higher level.` : ''} This is an estimate from ${plural(n, 'question')}, not an official score.${hist.length > 1 ? ` Your last sittings: ${hist.join(' · ')}.` : ''}</p>
  <h2 class="sec"><span>By kind of question</span></h2><div class="grp">${types.map(([k, a]) => `<div class="row"><span>${QTYPES[k]}<small>${a[0]} of ${a[1]} best</small></span><b>${pct(a[0], a[1])}%</b></div>`).join('')}</div>
  <h2 class="sec"><span>By genre</span></h2><div class="grp genres">${[...genres].map(([genre, a]) => `<div class="row"><span>${esc(genre)}<small>${a.best} of ${a.questions} best</small></span><b>${pct(a.best, a.questions)}%</b></div>`).join('')}</div>
  <h2 class="sec"><span>Which answers you picked</span></h2><div class="panel"><div class="lsplit"><i class="ok" style="flex:${c[0]}"></i><i class="mid" style="flex:${c[1]}"></i><i class="no" style="flex:${c[2]}"></i><i class="x" style="flex:${c[3] + blank}"></i></div><div class="legend"><span><i style="background:var(--good)"></i>${c[0]} best</span><span><i style="background:var(--warn)"></i>${nearMisses(c[1])}</span><span><i style="background:var(--bad)"></i>${c[2]} tempting</span><span><i style="background:var(--faint)"></i>${c[3]} ruled out${blank ? ' · ' + blank + ' not answered' : ''}</span></div></div>
  <h2 class="sec"><span>Go through the passages</span></h2><div class="grp">${ex.parts.map((p, i) => { const b = p.roles.filter(x => x === 0).length; return `<button class="row" data-act="labExOpen" data-i="${i}"><span><span class="ru">${ruH(p.P.t)}</span><small>${lvName(p.lv)} · ${b} of ${p.roles.length} best</small></span>${ic('next')}</button>`; }).join('')}</div></div></div>`;
  lfoot.innerHTML = `<div class="frow"><button class="btn s" data-act="labExOpen" data-i="0">Review the passages</button><button class="btn p" data-act="labQuit">Done</button></div>`; lbody.scrollTop = 0;
}
function startClock(s) { clearInterval(s.clock); $('#lcount').textContent = fmtSec((Date.now() - s.t0) / 1000); s.clock = setInterval(() => { if (LS !== s || s.fin) return clearInterval(s.clock); $('#lcount').textContent = fmtSec((Date.now() - s.t0) / 1000); }, 1000); }
const {busy:labBusy, wrap:once} = pendingStart(() => LS);
export { labBusy };
const startFill = once(startFill0), startQuick = once(startQuick0), startDeep = once(startDeep0), startExam = once(startExam0), exPast = once(exReopen), startOwn = once(startOwn0);
const passTag = s => s.own ? 'Tap a word for its meaning' : s.ex ? (s.fin ? lvName(s.ex.parts[s.ex.pi].lv) + ' · ' : '') + `Passage ${s.ex.pi + 1} of ${s.ex.parts.length}` : s.f[1] === 'x' ? lvName(s.f.slice(1)) : lname(+s.f.slice(1));
function qBlock(Q, qi) {
  const s = LS;
  if (!s.fin) return `<div class="pq" id="pq${qi}"><div class="pqh"><b>${qi + 1}</b><span>${esc(Q[1])}</span></div>${choicesH(s.ord[qi].map(r => Q[2][r][0]), qi, s.pick[qi], s.struck[qi])}</div>`;
  const r = s.roles[qi];
  return `<div class="pq done" id="pq${qi}"><div class="pqh"><b class="${r == null ? 'no' : ROLES[r][1]}">${qi + 1}</b><span>${esc(Q[1])}</span></div><div class="pqm"><span class="pchip">${QTYPES[Q[0]]}</span>${r == null ? '<span class="pchip">Not answered</span>' : ''}${Q[3].length ? `<button class="chip" data-act="labEv" data-q="${qi}">${ic('eye')}Show it in the text</button>` : ''}${Q[3].length && SP.list.length && (!s.ex || s.ex.lis) ? `<button class="chip" data-act="labEvSay" data-q="${qi}">${ic('speaker')}Hear it</button>` : ''}</div>${reviewH(Q[2], s.ord[qi], s.pick[qi])}</div>`;
}
function readingNav(s) {
  if (s.own) return '';
  const errors=s.fin?s.roles.map((role,i)=>role!==0?i:-1).filter(i=>i>=0):[];
  return `<nav class="read-jumps" aria-label="Reading navigation"><button class="chip" data-act="labTop">${ic('up')}${s.listen&&!s.fin?'Audio':'Text'}</button><button class="chip" data-act="labJump">Questions</button>${errors.length?`<button class="chip" data-act="labJump" data-errors="${errors.join(',')}">Misses · ${errors.length}</button>`:''}</nav>`;
}
function showPass() {
  hideGloss();
  const s = LS, P = s.P, hid = !!s.listen && !s.fin, canGloss = s.own || !hid && !(s.ex && !s.fin) && (S.labGloss === 'always' || (s.fin && S.labGloss !== 'never')), best = s.fin ? s.roles.filter(r => r === 0).length : 0, n = P.q.length, blank = s.fin ? s.roles.filter(r => r == null).length : 0; hideGloss();
  const cnt = s.fin ? [0, 1, 2, 3].map(r => s.roles.filter(x => x === r).length) : null;
  lbody.innerHTML = `<div class="pass f${S.labFont}">${readingNav(s)}<div class="pl"><div class="phead"><div><span class="pchip">${esc(P.g)}</span><span class="pchip">${passTag(s)}</span></div>${hid ? '<h2>Listen, then answer</h2>' : `<h2 class="ru${canGloss ? ' gl' : ''}">${wordsH(P.t, canGloss && P.gl)}</h2>`}${s.fin && s.en ? `<div class="pte">${esc(P.te)}</div>` : ''}</div>
  ${s.fin && !s.own ? `<div class="panel pscore"><b>${best} of ${n}</b><div><span>best answers${s.secs && !s.ex ? ' · ' + fmtSec(s.secs) : ''}</span><div class="lsplit"><i class="ok" style="flex:${cnt[0]}"></i><i class="mid" style="flex:${cnt[1]}"></i><i class="no" style="flex:${cnt[2]}"></i><i class="x" style="flex:${cnt[3]}"></i></div><small>${[cnt[1] && nearMisses(cnt[1]), cnt[2] && cnt[2] + ' tempting', cnt[3] && cnt[3] + ' ruled out', blank && blank + ' not answered'].filter(Boolean).join(' · ') || 'Every choice was the best one'}</small></div></div>${P.en && P.en.length ? `<div class="lren"><button class="chip" data-act="labRen">${ic('text')}${s.listen ? 'Sum it up in English' : 'Put it into English'}</button></div>` : ''}` : ''}
  ${hid ? `${playerH()}<p class="note pnote">${s.ex ? 'The text appears once the exam is marked.' : 'The text appears once you submit your answers.'}</p>` : `${s.fin && (!s.ex || s.ex.lis) ? playerH(true) : ''}<div class="ptext ru${canGloss ? ' gl' : ''}" id="ptext">${P.ru.map((p, pi) => `<p>${p.map((t, si) => `<span class="sn" data-s="${pi}.${si}">${wordsH(t, canGloss && glAt(P, pi, si))}</span>`).join(' ')}</p>${s.fin && s.en ? `<p class="pen">${esc(P.en[pi])}</p>` : ''}`).join('')}</div>`}
  ${s.own ? `<p class="note pnote">${s.remote?'Network voice allowed for this reading':'On-device speech only'} · ${esc(S.native && useNeural() ? voiceNames() : voiceInfo(!s.remote))}</p>` : ''}
  ${canGloss ? `<p class="note pnote">Tap any word to see what it means.</p>` : ''}</div>${s.own ? '' : `<div class="pqs"><h2 class="sec"><span>${s.fin ? 'Your answers' : 'Questions'}</span></h2>${P.q.map(qBlock).join('')}</div>`}</div>`;
  passFoot(); spDraw();
}
function passFoot() {
  const s = LS; if (s.ex) return exFoot(); if (s.own) { $('#lcount').textContent = ''; lfoot.innerHTML = `<div class="frow"><button class="btn s" data-act="labOwn">Another text</button><button class="btn p" data-act="labQuit">Done</button></div>`; return; }
  const left = s.pick.filter(p => p == null).length; s.cleared = s.total - left; head();
  lfoot.innerHTML = s.fin ? `<div class="frow"><button class="btn s" data-act="labEnTog">${s.en ? 'Hide English' : 'English'}</button><button class="btn s" data-act="labQuit">Done</button><button class="btn p" data-act="labNextPass">Next</button></div>`
    : `<div class="frow"><button class="btn p" data-act="labSubmit" id="lsub"${left ? ' disabled' : ''}>${left ? (left === s.total ? 'Answer the ' + s.total + ' questions' : left + ' more to answer') : 'Submit answers'}</button></div>`;
}
function submitPass() {
  const s = LS, P = s && s.P; if (!s || s.ex || s.fin || s.pick.some(p => p == null)) return; s.fin = true; clearInterval(s.clock); spHalt(); SP.part = false; SP.i = 0; s.secs = (Date.now() - s.t0) / 1000; s.last = Date.now();
  s.roles = P.q.map((Q, qi) => s.ord[qi][s.pick[qi]]); const best = s.roles.filter(r => r === 0).length, k = s.f + ':' + P.id, prev = LB.pass[k];
  // A reread keeps the first score, which the ladder advice and the profile rest on; the reread's own score is kept beside it.
  s.roles.forEach((r,i)=>recordChoice(s.f,P.id,i,r));
  markSeen(s.f, P.id); setMiss(s.f, P.id, best < P.q.length); P.q.forEach((Q, qi) => recRead(Q[0], s.roles[qi], 'p', s.listen, Q[1], Q[2], !!prev)); LB.pass[k] = prev ? [prev[0], prev[1], Date.now(), prev[3], best] : [best, P.q.length, Date.now(), Math.round(s.secs)]; today()[6] += Math.min(1500, Math.round(s.secs)); if (S.labCount) logDay().t += Math.min(1500, Math.round(s.secs)); persist(); psDrop();
  if (s.today && !s.today.done) { sample(s.today); s.today.done = 1; s.today.res = `${best} of ${P.q.length} right`; if (META.td) META.td.updated = Date.now(); save(); }      // Today's step is done at Submit: closing the app now cannot ask for it again
  sfx('done'); hap('ok'); pulse(best / P.q.length > .5 ? 1 : -.4); if (best === P.q.length) confetti(120); $('#lcount').textContent = best + '/' + P.q.length;
  if (S.labAskEn === 'ask') { s.en = false; showPass(); lbody.scrollTop = 0; modal(`<div class="insig">${ic('book')}</div><h2>${best} of ${P.q.length} best answers</h2><p>${s.listen ? 'See what was said, with its English beside it? Comparing it with what you heard' : 'Read the passage in English now? Comparing it with what you understood'} shows exactly where a wrong answer came from.</p><button class="btn p full" data-act="labEnYes">Review it in English</button><button class="btn s full" style="margin-top:10px" data-act="labEnNo">Not now, show my answers</button>`); }
  else { s.en = S.labAskEn === 'always'; showPass(); lbody.scrollTop = 0; }
}
function nextPass() {
  const s = LS; if (!s || s.ex) return; const kind = s.f[0], k = s.f.slice(1), list = IX[kind][k] || [], un = list.filter(p => !LB.pass[s.f + ':' + p[0]]), f = s.f, hear = kind === 'p' && s.listen;
  let nx = un[0]; if (!nx && kind === 'p' && !/^x/.test(k)) for (const n of scopeLessons('p')) { const u = (IX.p[n] || []).find(p => !LB.pass['p' + n + ':' + p[0]]); if (u) { closeSes(); return startDeep('p' + n, u[0], hear); } }
  if (!nx) { closeSes(); toast(kind === 'l' ? 'No unheard passages left at this level' : 'No unread passages left here', kind === 'l' ? 'Choose another level' : 'Choose another level or lesson', 'check'); return kind === 'l' ? LAB_ACT.labHear() : labHooks.pass(); }
  closeSes(); startDeep(f, nx[0], hear);
}
let glT = 0, GLW = null;
const READ_DECK = 'From my reading';
// Saving a word never duplicates a course card or one of the learner's own, and keeps its stress: a gloss lemma takes it from the
// dictionary tables, a word with no lemma keeps the passage's own spelling, in lower case unless it is a name inside the sentence.
let COURSE = null, COURSE_N = -1;
export function courseCard(ru) {
  const n = cardVersion; if (n !== COURSE_N) { COURSE = new Map(); COURSE_N = n; for (const c of Object.values(CARDS)) if (c.t === 'v' && !c.custom && !c.o && c.k !== 2) { const h = norm(headword(c.ru)); if (!COURSE.has(h)) COURSE.set(h, c); } }
  return COURSE.get(norm(ru)) || null;
}
const hasWord = ru => { const k = norm(ru); return ST.custom.some(u => norm(headword(u.ru)) === k || norm(u.ru) === k); };
const lemmaStressed = l => { const d = DICT_READY, k = plain(l).toLowerCase(), n = d && d.n && (d.n[k] || d.n[k.replace(/ё/g, 'е')]), a = d && d.a && (d.a[k] || d.a[k.replace(/ё/g, 'е')]); const v = D && D.verbs && D.verbs[k]; return (n && n[3] && n[3][0]) || (a && a[2] && a[2][0] && a[2][0][0]) || (v && v.i) || l; };
function hideGloss(restore=false) {
  const g=$('#lgl'), word=GLW?.source;
  clearTimeout(glT);
  if (g) g.hidden=true;
  GLW=null;
  word?.classList.remove('on');
  word?.removeAttribute('aria-controls');
  if (restore && word?.isConnected) word.focus({preventScroll:true});
}
// Follow the word through a pending scroll or mobile reflow. Dismissing
// on every scroll could lose Save before a tap or keyboard press landed.
function positionGloss() {
  if (!GLW) return;
  const w=GLW.source, g=$('#lgl'), r=w.getBoundingClientRect();
  const page=lbody.getBoundingClientRect(), bounds=$('#lab').getBoundingClientRect();
  const pane=w.closest('.pl')?.getBoundingClientRect() || page;
  if (!w.isConnected || r.bottom<Math.max(page.top,pane.top) || r.top>Math.min(page.bottom,pane.bottom)) return hideGloss();
  g.style.maxWidth=Math.min(bounds.width-24,300)+'px';
  g.style.maxHeight=Math.max(60,bounds.height-24)+'px';
  const b=g.getBoundingClientRect(), above=r.top-bounds.top-b.height-8;
  const y=above<12 ? r.bottom-bounds.top+8 : above;
  g.style.left=clamp(r.left-bounds.left+(r.width-b.width)/2,12,bounds.width-b.width-12)+'px';
  g.style.top=clamp(y,12,bounds.height-b.height-12)+'px';
}
// The passage pane scrolls independently on wider screens. Scroll events do not bubble.
lbody.addEventListener('scroll',positionGloss,{passive:true,capture:true});
window.addEventListener('resize',positionGloss);
lbody.addEventListener('click', e => {
  const w = e.target.closest('.w'), s = LS; hideGloss(); if (!s || s.mode !== 'deep') return;
  const sn0 = e.target.closest('.sn'); if (s.fin && (!s.ex || s.ex.lis) && sn0 && SP.list.length && !(w && w.dataset.g && w.closest('.gl'))) { const i = SP.keys.indexOf(sn0.dataset.s); if (i >= 0) spOnly([i]); return; }      // after answering, a sentence with no word to look up plays on its own
  if (!w || !w.closest('.gl')) return;
  const raw = w.dataset.g; $$('.w.on', lbody).forEach(x => x.classList.remove('on')); if (!raw) return;
  const m = /^([а-яё́ -]+): (.*)$/i.exec(raw), g = $('#lgl'), sn = w.closest('.sn'), at = sn && sn.dataset.s ? sn.dataset.s.split('.') : null, sent = at && s.P.ru[+at[0]] ? s.P.ru[+at[0]][+at[1]] || '' : '';
  const ti = sn ? $$('.w', sn).indexOf(w) : -1, tok = (sent.match(WRE) || [])[ti] || w.textContent, surf = ti > 0 && /^[А-ЯЁ]/.test(tok) ? tok : tok.toLowerCase();
  const word = m ? lemmaStressed(m[1].trim()) : surf, mean = m ? m[2] : raw, cc = courseCard(m ? m[1] : surf), have = !cc && hasWord(word);
  g.innerHTML = `<b class="ru">${ruH(word)}</b>${esc(mean)}${cc ? `<span class="glsave in">In the course · ${esc(lname(cc.n))}</span>` : `<button class="glsave" data-act="labSave"${have ? ' disabled' : ''}>${have ? 'In my cards' : ic('plus') + 'My cards'}</button>`}`; g.hidden = false; w.classList.add('on');
  // WebKit can dispatch a keyboard activation before it has scrolled the
  // focused word into view, especially just after jumping to evidence.
  if (!e.detail) w.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  GLW = { ru: word, en: mean, ex: sent, source:w };
  w.setAttribute('aria-controls','lgl');
  g.scrollTop=0;
  positionGloss();
  if (!s.fin) s.looked++;
  sfx('tap'); hap();
  if (e.detail) glT=setTimeout(()=>{ if (!g.contains(document.activeElement)) hideGloss(); },8000);
  else g.querySelector('button:enabled')?.focus({preventScroll:true});
});

// ----- the end of a round
function finish() {
  const s = LS; if (!s || s.fin) return; s.fin = true; s.go = null; clearTimeout(s.timer); spHalt(); stopSpeak(); const fill = s.mode === 'fill', tot = fill ? s.n1 || 0 : s.right + s.wrong, dur = (Date.now() - s.t0) / 1000, fixed = fill ? s.right - (s.r1 || 0) - (s.f1 || 0) : 0;      // a sentence drill is scored on first attempts; one put right when it came back is said apart
  const acc = tot ? Math.round((fill ? s.r1 || 0 : s.score) / tot * 100) : 0, C = 2 * Math.PI * 62; $('#lprog').style.width = '100%'; flushLab();
  let detail = '';
  if (fill) {
    const tags = Object.entries(s.byTag).map(([k, t]) => [...t, ...k.split('|')]).sort((a, b) => a[1] / (a[1] + a[2]) - b[1] / (b[1] + b[2])), drill = t => `data-act="labGo" data-m="fill" data-tag="${esc(t[3])}" data-n="${t[4]}"${s.opts.adaptive ? ' data-adaptive="1"' : ''}`, weak = tags[0] && tags[0][2] ? tags[0] : null, early = s.opts.redo && !s.opts.due && S.labSched && Object.keys(LB.due).length;
    detail = `${fixed > 0 ? `<p class="note">${plural(fixed, 'sentence')} put right when ${fixed > 1 ? 'they' : 'it'} came back in the round.</p>` : ''}${s.f1 ? `<p class="note">${plural(s.f1, 'new sentence')} right on a rule you had just missed.</p>` : ''}${weak ? `<div class="grp" style="margin-top:14px"><button class="row" ${drill(weak)}><span>Practice your weakest point<small>${esc(weak[0])} · ${lname(+weak[4])}</small></span>${ic('next')}</button></div>` : ''}${early ? `<p class="note">Going over them early does not move their return: each comes back on its own day to check it has stuck. ${esc(nextDue())}</p>` : ''}${tags.length > 1 ? `<div class="missed"><h2 class="sec"><span>By grammar point</span></h2><div class="grp">${tags.map(t => `<button class="row" ${drill(t)}><span>${esc(t[0])}</span><b>${t[1]} / ${t[1] + t[2]}</b></button>`).join('')}</div></div>` : ''}${s.missed.size ? `<div class="missed"><h2 class="sec"><span>To go over again</span></h2><div class="grp">${[...s.missed.values()].map(x => `<div class="phr open"><div class="ru">${gapH(x.it, x.it[3], 'ok')}</div><button class="spk" data-act="say" data-say="${esc(fullText(x.it))}" data-tts="1" aria-label="Listen">${ic('speaker')}</button><div class="en">${esc(x.it[6])} · ${esc(x.tag[1])}</div></div>`).join('')}</div></div>` : ''}`;
  } else {
    const c = [0, 1, 2, 3].map(r => s.ans.filter(a => a.role === r).length);
    detail = `<div class="missed"><div class="panel"><div class="lsplit"><i class="ok" style="flex:${c[0]}"></i><i class="mid" style="flex:${c[1]}"></i><i class="no" style="flex:${c[2]}"></i><i class="x" style="flex:${c[3]}"></i></div><div class="legend"><span><i style="background:var(--good)"></i>${c[0]} best</span><span><i style="background:var(--warn)"></i>${nearMisses(c[1])}</span><span><i style="background:var(--bad)"></i>${c[2]} tempting</span><span><i style="background:var(--faint)"></i>${c[3]} ruled out</span></div></div>
    <h2 class="sec"><span>Every question</span></h2>${s.ans.map((a, i) => { const it = a.x.it; return `<details class="lrev"${a.role && S.labQFeed === 'end' ? ' open' : ''}><summary><i class="${ROLES[a.role][1]}">${ic(a.role ? 'x' : 'check')}</i><span>${esc(it[4])}</span>${ic('down')}</summary><div class="rtxt ru sm">${ruH(it[2])}</div><div class="len lenq">${esc(it[3])}</div>${reviewH(it[5], a.order, a.pick)}<div class="lrule"><b>${QTYPES[it[1]]}</b>${esc(it[6])}</div></details>`; }).join('')}</div>`;
  }
  lbody.innerHTML = `<div class="sum">${tot ? `<div class="sumring"><svg viewBox="0 0 150 150"><circle class="bg" cx="75" cy="75" r="62"/><circle class="fg" cx="75" cy="75" r="62" stroke-dasharray="${C}" stroke-dashoffset="${C}" id="lring"/></svg><b>${acc}%</b></div>` : ''}<h2>${!tot ? 'Round ended' : acc === 100 ? 'Flawless' : acc >= 85 ? 'Great work' : acc >= 60 ? 'Good effort' : 'Keep at it'}</h2><p>${tot} ${fill ? 'sentence' : 'question'}${tot === 1 ? '' : 's'} · ${fmtSec(dur)}</p>
  <div class="sgrid"><div><b>${fill ? s.r1 || 0 : s.ans.filter(a => !a.role).length}</b><small>${fill ? 'right' : 'best answers'}</small></div><div><b>${s.best}</b><small>best run</small></div><div><b>+${s.xp}</b><small>XP earned</small></div></div>${detail}</div>`;
  lbody.scrollTop = 0; requestAnimationFrame(() => requestAnimationFrame(() => { const r = $('#lring'); if (r) r.style.strokeDashoffset = C * (1 - acc / 100); }));
  lfoot.innerHTML = `<div class="frow" style="flex-wrap:wrap">${s.missed.size && fill ? `<button class="btn s" data-act="labRedo">Redo ${s.missed.size} missed</button>` : ''}<button class="btn s" data-act="labQuit">Done</button><button class="btn p" data-act="labMore">${fill ? 'More sentences' : 'More'}</button></div>`;
  if (tot) { sfx('done'); hap('ok'); pulse(1); if (acc >= 80 && tot >= 5) confetti(acc === 100 ? 160 : 90); }
}
function menu() {
  const s = LS; if (!s) return; const keys = s.ex ? [15, 10] : s.listen ? [18, 19, 12, 13, 15, 10] : s.hear ? [9, 10, 11, 18, 19] : { fill: [0, 22, 2, 3, 4, 5, 6, 7, 17], quick: [9, 10, 11], deep: [12, 13, 14, 15, 10] }[s.mode], rows = labRows();
  sheet(`${sheetHead('Options', 'Done')}<div class="grp">${keys.map(i => rows[i]).join('')}${s.ex && !s.fin ? '' : tog('stress', 'Stress marks', 'Mark the stressed vowel')}${tog('sfx', 'Sound effects', S.musicMode ? 'Muted by Music mode in Sound' : '')}${tog('haptics', 'Haptic taps')}</div>${s.mode === 'deep' && !s.own ? `<div class="grp" style="margin-top:10px"><button class="row" data-act="labGuide"><span>Reading for the best answer</span>${ic('next')}</button></div>` : ''}<div class="mod"></div><div class="frow"><button class="btn s danger" data-act="labEnd">${s.ex && !s.fin ? 'Leave the exam (answers are kept)' : 'End this round'}</button></div>`, () => { if (LS && LS.redraw && (!LS.fin || (LS.mode === 'deep' && !(LS.ex && LS.ex.view === 'res')))) LS.redraw(); });
}

// ---------------------------------------------------------------- taps
export const LAB_ACT = {
  async labRetry(el) {
    el.disabled=true; el.textContent='Loading…';
    await labIndex();
    if (labHooks.tab()==='lab') renderLab();
  },
  labScope() { fixSet(); scopeSheet(); },
  labTopics() { return withIndex(topicsSheet); },
  labPass() { fixSet(); return withIndex(passSheet); },
  labStats() { return withIndex(statsSheet); },
  labSet() { fixSet(); setSheet(); },
  labGuide() { sheet(`${sheetHead('Reading for the best answer', '')}${GUIDE}`, null, { push: sheetOpen() }); },
  labPickL(el) { const n = +el.dataset.n, set = new Set(S.labL); set.has(n) ? set.delete(n) : set.add(n); setS('labL', [...set]); sfx(set.has(n) ? 'on' : 'off'); hap(); scopeSheet(true); },
  labPickAll() { const all = lessonKeys('s'); setS('labL', all.every(n => S.labL.includes(n)) ? [] : all); sfx('seg'); hap(); scopeSheet(true); },
  labGo(el) { const d = el.dataset, o = { only:d.only, ids:d.only?['s'+d.n+':'+d.only]:null, count:d.only?1:0, adaptive: !!d.adaptive, redo: !!d.redo, due: !!d.due, hear: !!d.hear, type:d.type, tag: d.tag || null, n: d.n ? +d.n : 0 }; if (LS?.fin) closeSes(); return d.m === 'quick' ? startQuick(o) : startFill(o); },
  labRead(el) { fixSet(); const d = el.dataset; if (d.next) { const kind = d.kind === 'l' ? 'l' : 'p', fs = kind === 'l' ? [S.labLLevel] : S.labSrc === 'exam' ? [S.labLevel] : scopeLessons('p').map(String); for (const k of fs) { const u = (IX[kind][k] || []).find(p => !LB.pass[kind + k + ':' + p[0]]); if (u) return startDeep(kind + k, u[0], kind === 'p' && S.labHear); } return; } startDeep(d.f, d.id, d.f[0] === 'p' && S.labHear); },
  labRen() { const s = LS; if (!s || !s.fin || s.own || !s.P || !(s.P.en || []).length) return; REN = { P: s.P, pi: s.listen ? -1 : 0, mine: '', done: false }; sfx('open'); renSheet(); },      // a passage heard is summed up; one read is put into English a paragraph at a time
  labRenPick(el) { if (!REN) return; const i = clamp(+el.dataset.i | 0, -1, REN.P.ru.length - 1); if (i !== REN.pi) REN.mine = ''; REN.pi = i; REN.done = false; sfx('seg'); renSheet(true); },      // the same one again keeps what was written, to be revised
  labRenCheck() { if (!REN) return; const t = $('#rent'); REN.mine = String(t ? t.value : '').trim().slice(0, 4000); if (!REN.mine) { toast('Write your English first', '', 'info'); sfx('err'); return; } REN.done = true; sfx('flip'); hap(); renSheet(true); },
  labRenDone() { REN = null; sfx('tap'); closeSheets(); },
  labOwn() { if (LS && LS.own) LAB_ACT.labQuit(); ownSheet(); }, labOwnGo() { startOwn($('#ownt')); },
  labOwnClear() {
    const draft=$('#ownt'), keep=$('#ownKeep');
    try {
      if (draft.value===localStorage.getItem(OWNKEY)) draft.value='';
      localStorage.removeItem(OWNKEY);
    } catch { toast('Couldn’t clear saved text','Check your browser storage.','info'); return; }
    keep.checked=false;
    keep.closest('label').querySelector('small').textContent='Leave off to read without saving.';
    $('[data-act=labOwnClear]').remove();
    draft.focus(); toast('Saved text removed','','check');
  },
  labHear() { fixSet(); return withIndex(hearSheet); }, labExam(el) { fixSet(); const lis = !!(el && el.dataset && el.dataset.lis); return withIndex(() => examSheet(false, lis)); },
  labExGo(el) { startExam(!!el.dataset.resume, !!el.dataset.lis); }, labExPast(el) { sfx('open'); exPast(+el.dataset.t); },
  labExDrop(el) {
    confirmTap(el, () => {
      const lis = !!el.dataset.lis;
      exDrop(lis); sfx('del'); examSheet(true, lis);
    }, 'discard this saved exam');
  },
  labExPrev() { const s = LS; if (s && s.ex && s.ex.pi > 0) { sfx('tap'); exGo(s.ex.pi - 1); } }, labExNext() { const s = LS; if (s && s.ex && s.ex.pi + 1 < s.ex.parts.length) { sfx('tap'); exGo(s.ex.pi + 1); } },
  labExMap() { exMap(); }, labExJump(el) { closeSheets(); const s = LS; if (s && s.ex) exGo(clamp(+el.dataset.i | 0, 0, s.ex.parts.length - 1)); },
  labExEnd() { closeSheets(); exAsk(); }, labExFirst() { closeModal(); closeSheets(); const s = LS; if (!s || !s.ex || s.fin) return; const i = s.ex.parts.findIndex(p => p.pick.some(x => x == null)); if (i >= 0) { sfx('tap'); exGo(i, s.ex.parts[i].pick.findIndex(x => x == null)); } }, labExDone() { exEnd(false); }, labExStay() { closeModal(); sfx('tap'); },
  labExRes() { if (LS && LS.ex && LS.fin) { sfx('tap'); showExRes(); } }, labExOpen(el) { const s = LS; if (s && s.ex && s.fin) { sfx('open'); s.ex.view = 'rev'; exGo(clamp(+el.dataset.i | 0, 0, s.ex.parts.length - 1)); } },
  labPlay() { spToggle(); }, labPlayBack() { if (SP.on || SP.part) { if (SP.i > 0) { sfx('tap'); spJump(SP.i - 1); } } else if (SP.plays && !spLimit() && SP.list.length) { sfx('tap'); spOnly([SP.list.length - 1]); } },
  labPractice(el) {
    if (spLimit() || LS?.ex) return;
    practice=el.dataset.k;
    for (const btn of el.parentNode.querySelectorAll('button')) {
      btn.classList.toggle('on',btn===el);
      btn.setAttribute('aria-pressed',String(btn===el));
    }
    if (SP.on) spJump(SP.i);
  },
  labSpeed() { setS('labSlow', !S.labSlow); sfx(S.labSlow ? 'on' : 'off'); hap(); const b = $('#lpsp'); if (b) { b.textContent = S.labSlow ? '0.8×' : '1×'; b.setAttribute('aria-pressed', !!S.labSlow); b.setAttribute('aria-label', b.textContent+' · Slower speech'); } if (SP.on && !spLimit()) spJump(SP.i); },      // under a limit the new speed starts with the next sentence
  labWipe(el) { confirmTap(el, () => { labReset(); closeSheets(); toast('Texts progress reset', '', 'check'); labHooks.refresh(); }, 'erase it'); },      // ui.js's arm-then-confirm: a quick double tap does not erase
  labQuit() {
    const s = LS; if (!s) return;
    if (s.ex && !s.fin) { if (!s.quitArmed) { s.quitArmed = true; toast('Leave the exam?', 'Tap × again. Your answers are kept and the clock stops', 'info'); sfx('err'); setTimeout(() => { if (LS === s) s.quitArmed = false; }, 3500); return; } exSave(); sfx('close'); return closeSes(); }
    if (s.mode === 'deep' && !s.fin && s.pick.some(p => p != null) && !s.quitArmed) { s.quitArmed = true; toast('Leave this passage?', s.today ? 'Tap × again. Resume from Today' : 'Tap × again. Your answers are kept: open it again to go on', 'info'); sfx('err'); setTimeout(() => { if (LS === s) s.quitArmed = false; }, 3500); return; }
    if (s.mode === 'deep' && !s.fin) psSave();
    sfx('close'); if (!s.fin && s.mode !== 'deep' && s.right + s.wrong > 0) finish(); else closeSes();
  },
  labEnd() { closeSheets(); if (LS) LS.quitArmed = true; LAB_ACT.labQuit(); }, labMenu() { menu(); },
  labStress() { setS('stress', !S.stress); stressPressed(); sfx(S.stress ? 'on' : 'off'); hap(); },
  labPick(el) {
    const s = LS; if (!s || s.fin) return; const i = +el.dataset.i;
    if (s.mode === 'fill') return fillDone(s.cur.opts[i], false); if (s.mode === 'quick') return quickSel(i);
    const qi = +el.dataset.q; if (s.pick[qi] === i) return; if (s.listen && !SP.heard) { toast('Listen first', 'Tap play, then answer from what you heard', 'info'); sfx('err'); return; } s.pick[qi] = i; s.lastQuestion=qi; if (s.today) { if (META.td) META.td.updated=Date.now(); s.today.picks = s.pick.map((v,j)=>v == null ? null : s.ord[j][v]); save(); } s.struck[qi].delete(i); sfx('seg'); hap(); $$('#pq' + qi + ' .opt').forEach((b, k) => { b.classList.toggle('sel', k === i); b.setAttribute('aria-pressed', k === i); }); const ow = $$('#pq' + qi + ' .optw')[i]; ow.classList.remove('struck'); const xb = $('.xbtn', ow); xb && xb.setAttribute('aria-pressed', 'false'); passFoot(); exSave(); psSave();
    if (s.pick.every(p => p != null)) { const b = $('#lsub'); b && b.classList.add('ready'); }
  },
  labQCheck() { const s = LS, q = s && s.cur; if (s && s.mode === 'quick' && q && !q.done && q.sel != null) quickPick(q.sel); },
  labStrike(el) { const s = LS; if (!s || s.fin || (s.cur && s.cur.done)) return; const i = +el.dataset.i, set = s.mode === 'deep' ? s.struck[+el.dataset.q] : s.cur.struck; if (s.mode === 'deep' && s.pick[+el.dataset.q] === i) return; if (s.mode === 'quick' && s.cur.sel === i) { s.cur.sel = null; el.closest('.optw').querySelector('.opt').classList.remove('sel'); lfoot.innerHTML = ''; } set.has(i) ? set.delete(i) : set.add(i); el.closest('.optw').classList.toggle('struck', set.has(i)); el.setAttribute('aria-pressed', set.has(i)); sfx(set.has(i) ? 'untile' : 'tile'); hap(); },
  labDictPlay() { return dictPlay(); },
  labEmpty() { fillDone('—',false); },
  labCheck() { const i = $('#ltin'); i && fillDone(i.value, false); }, labSkip() { fillDone('', true); },
  labOver() { fillOverride(); },
  labCont() { const s = LS; if (s && s.go) { const g = s.go; s.go = null; sfx('tap'); g(); } },
  labKb(el) { if (LS && !LS.cur?.done) enterKey($('#ltin'),el.dataset.k); },
  labEn() { const e = $('#len'); if (e) { e.hidden = !e.hidden; sfx('flip'); } },
  labJump(el) {
    const s=LS;
    let i=s.lastQuestion ?? Math.max(0,s.pick.findIndex(v=>v==null)); if (!$('#pq'+i, lbody)) i=0;
    const top=lbody.getBoundingClientRect().top, rd=$$('.sn',lbody).find(x=>x.getBoundingClientRect().bottom>top+4); if (rd && rd.getBoundingClientRect().top<lbody.getBoundingClientRect().bottom) s.readAt=rd.dataset.s;      // the Text chip comes back here
    if (el.dataset.errors) {
      const misses=el.dataset.errors.split(',').map(Number);
      i=misses[((s.missCursor??-1)+1)%misses.length];s.missCursor=misses.indexOf(i);
    }
    $('#pq'+i)?.scrollIntoView({block:'start',behavior: noMotion() ? 'instant' : 'smooth'});
  },
  labTop() {
    const first=$$('.pq',lbody).findIndex(q=>q.getBoundingClientRect().bottom>lbody.getBoundingClientRect().top+60);
    if(first>=0 && $('.pqs',lbody)?.getBoundingClientRect().top<lbody.getBoundingClientRect().bottom) LS.lastQuestion=first;
    const back = LS.readAt && $(`.sn[data-s="${LS.readAt}"]`, lbody);      // back to where the reading stopped, not to the top of a long text
    back ? back.scrollIntoView({ block: 'start', behavior: noMotion() ? 'instant' : 'smooth' }) : lbody.scrollTo({ top: 0, behavior: noMotion() ? 'instant' : 'smooth' }); sfx('tap'); },
  labSubmit() { submitPass(); },
  labEnYes() { closeModal(); if (!LS) return; LS.en = true; sfx('open'); showPass(); lbody.scrollTop = 0; }, labEnNo() { closeModal(); if (!LS) return; LS.en = false; sfx('tap'); showPass(); $('#pq'+Math.max(0,LS.roles.findIndex(r=>r!==0)))?.scrollIntoView({block:'start'}); },
  labEnTog() { const s = LS; if (!s || !s.fin) return; s.en = !s.en; sfx('flip'); keepPlace(showPass); },
  labEv(el) { const s = LS; if (!s) return; s.lastQuestion=+el.dataset.q; const Q = s.P.q[+el.dataset.q]; $$('.sn.ev', lbody).forEach(x => x.classList.remove('ev')); let first = null; for (const [p, i] of Q[3]) { const n = $(`.sn[data-s="${p}.${i}"]`, lbody); if (n) { n.classList.add('ev'); first ??= n; } } if (first) first.scrollIntoView({ block: 'center', behavior: noMotion() ? 'instant' : 'smooth' }); sfx('flip'); hap(); },
  labEvSay(el) { const s = LS; if (!s || !s.fin) return; const Q = s.P.q[+el.dataset.q]; LAB_ACT.labEv(el); spOnly(Q[3].map(([p, i]) => SP.keys.indexOf(p + '.' + i)).filter(i => i >= 0)); },      // the sentences a question rests on, heard again
  labNextPass() { nextPass(); },
  labSave(el) {      // the word that was tapped becomes a card of the reader's own
    const g = GLW; if (!g || el.disabled) return;
    let deck = ST.decks.find(d => d.name === READ_DECK); if (!deck) { deck = { id: newDeckId(), name: READ_DECK }; ST.decks.push(deck); }
    const u = newCustom(g.ru, g.en, deck.id, g.ex); if (!u) { toast('That word could not be saved', '', 'info'); sfx('err'); return; }
    save(); el.disabled = true; el.textContent = 'In my cards'; sfx('good'); hap('ok'); toast('Saved to your cards', `In the deck «${READ_DECK}», with its sentence`, 'check'); clearTimeout(glT); glT = setTimeout(() => hideGloss(!document.activeElement || document.activeElement===document.body || document.activeElement===el),1600);
  },
  labMore() { const s = LS; if (!s) return; const o = Object.assign({}, s.opts, { redo: false, due: false, today: false, only: null, ids: null, count: 0 }), m = s.mode; closeSes(); m === 'quick' ? startQuick(o) : startFill(o); },      // after the due round, More is an ordinary round
  labRedo() { const s = LS; if (!s) return; const xs = shuffle([...s.missed.values()]); closeSes(); openSes('fill', { q: xs.map(x => Object.assign({}, x, { again: false, follow: false, tries: 0 })), total: xs.length, opts: { redo: true, adaptive: s.opts.adaptive }, redraw: () => { if (LS.cur && !LS.cur.done) showFill(true); } }); showFill(); },
};
labHooks.pass = () => LAB_ACT.labPass();
// settings changed from inside a sheet of this section
export function labOnSet(k) {
  if (k === 'labScope' || k === 'labCur') { if ($('#spc [data-k=labCur]')) scopeSheet(true); }
  if ((k === 'labSrc' || k === 'labLevel') && $('#spc [data-k=labSrc]')) passSheet(true);
  if (k === 'labLLevel' && $('#spc [data-k=labLLevel]')) hearSheet(true);
  // Texts settings has the same two controls. Refresh the exam description
  // only when the learner is actually on the mock listening exam screen.
  if (k === 'labExPlays' && $('#spc [data-act=labExGo][data-lis="1"]')) earSheet(true);
  if (k === 'labSched' && S.labSched) { adopt(); persist(); }
  if (k === 'labSlow') { const b = $('#lpsp'); if (b) { b.textContent = S.labSlow ? '0.8×' : '1×'; b.setAttribute('aria-pressed', !!S.labSlow); b.setAttribute('aria-label', b.textContent+' · Slower speech'); } }
  if (k === 'labTimer' && LS && LS.mode === 'deep' && !LS.ex && !LS.fin) { clearInterval(LS.clock); if (S.labTimer) startClock(LS); head(); }
}
export async function grammarStats(lessons) { await labIndex(); return tagStats(lessons || lessonKeys('s')); }
export const questionName = k => QTYPES[k] || 'Comprehension';
export const labTest = { draw, markSeen, setMiss, sameAns, nm, sents, flushLab, lb: () => LB, dict: d => { DICT_READY = d; FORMS = null; }, exPlan, exSaved, ls: () => LS, sp: () => SP, ix: () => IX, fill: () => showFill(), dropGone, unIx: () => { IX = null; for (const k in FILES) delete FILES[k]; } };      // the inner pieces the Texts tests check
// ---------------------------------------------------------------- for the Today session on the Study screen
export async function labToday(lessons = null) {
  fixSet(); if (!(await labIndex()).ok) return null;
  const selected = k => lessons ? lessonKeys(k).filter(n=>lessons.includes(n)) : scopeLessons(k);
  const sl = selected('s'), ql = selected('q'), next = (kind, keys) => { for (const k of keys) { const u = (IX[kind][k] || []).find(p => !LB.pass[kind + k + ':' + p[0]]); if (u) return { f: kind + k, id: u[0], words: u[5], nq: u[4] }; } return null; };
  return { sent: sl.reduce((a, n) => a + sTotal(n), 0), due: dueKeys().filter(k=>!lessons || sl.includes(parseInt(k.slice(1)))).length, weak: weakTags(sl).slice(0, 3).map(t => t.title), quick: ql.reduce((a, n) => a + (IX.q[n] || 0), 0), canHear: !courseDeaf(), pass: next('p', selected('p').map(String)), hear: courseDeaf() || lessons || S.todayScope!=='mixed' ? null : next('l', [S.labLLevel, ...LVK]) };      // no listening step on a device that cannot speak Russian
}
export function labStart(kind, o = {}) {
  if (kind === 'fill') startFill({ count: o.n, lessons:o.lessons, today: o.step }); else if (kind === 'quick' || kind === 'hearq') startQuick({ count: o.n, lessons:o.lessons, hear: kind === 'hearq', today: o.step }); else if (kind === 'deep' || kind === 'hear') startDeep(o.f, o.id, kind === 'hear', o.step);
}
document.addEventListener('keydown', e => {
  const s = LS; if (!s || sheetOpen() || !$('#modal').hidden || e.isComposing) return; const k = e.key, inField = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if (k==='Escape' && GLW) { e.preventDefault(); return hideGloss(true); }
  if (k === 'Escape') return LAB_ACT.labQuit();
  if (k === 'Enter') {
    if (e.repeat) return e.preventDefault();      // a held key must not check an answer and skip past its feedback
    const b = e.target.closest && e.target.closest('button'); if (b && !b.classList.contains('opt') && b.dataset.act !== 'labCont') return;      // a focused button does its own job
    if (s.go && !s.fin) { e.preventDefault(); return LAB_ACT.labCont(); } if (inField && e.target.id === 'ltin') { e.preventDefault(); return LAB_ACT.labCheck(); }
    if (s.mode === 'quick' && s.cur && !s.cur.done && s.cur.sel != null) { e.preventDefault(); return LAB_ACT.labQCheck(); }      // a selected quick-read choice is checked with Enter
  }
  if ((k === 'Enter' || k === ' ') && e.target.classList && e.target.classList.contains('w') && e.target.tabIndex === 0) { e.preventDefault(); return e.target.click(); }
  if (e.repeat || inField || !S.keys || e.metaKey || e.ctrlKey || e.altKey || s.fin || s.mode === 'deep' || !s.cur || s.cur.done) return;
  const i = '1234'.includes(k) ? +k - 1 : 'abcd'.indexOf(k.toLowerCase()), b = $$('.opt', lbody)[i]; if (i >= 0 && b) LAB_ACT.labPick(b);
});
if (window.visualViewport) { const vv = visualViewport, f = () => { const e = $('#lab'); if (!LS) { e.style.height = e.style.top = e.style.bottom = ''; return; } e.style.height = vv.height + 'px'; e.style.top = vv.offsetTop + 'px'; e.style.bottom = 'auto'; }; vv.addEventListener('resize', f); vv.addEventListener('scroll', f); }
