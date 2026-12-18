// The Texts section: sentence drills, quick reads and reading analysis. Its progress is kept apart from the cards.
import { $, $$, esc, ic, ruH, clamp, rnd, shuffle, plain, norm, headword, dkey, dayAdd, fmtSec, fmtN, pct, CUT, debounce } from './util.js';
import { trLabRow } from './translate.js';
import { S, ST, META, save, setS, logDay, idbGet, idbSet } from './store.js';
import { REV, THEM0, CUSTOM0, lessonName, CARDS, loadDict } from './data.js';
import { levels, stage, moveStage, sentenceKey, explain, hintKind } from './adaptive.js';
import { track, undoTrack, lemmaCard, evidence } from './learning.js';
import { beginStep, answerStep, remaining } from './checkpoint.js';
import { newCustom } from './browse.js';
import { sfx, hap, speak, stopSpeak, actx, noRuVoice } from './audio.js';
import { addXP, celebQ, streak, grantFreeze, questEvent, checkAch } from './game.js';
import { sheet, sheetUpdate, closeSheets, sheetOpen, modal, closeModal, toast, flash, confetti, pulse, sparkAt, tog, seg, sheetHead } from './ui.js';
import { showCeleb, PRAISE, announce } from './session.js';

export const labHooks = { refresh() { }, tab() { return ''; } };
export const QTYPES = ['Main idea', 'Detail', 'Inference', 'Cause and effect', 'Purpose', 'Tone and attitude', 'Meaning in context', 'Order and time', 'Who or what is meant', 'Numbers and amounts'];
const ROLES = [['Best answer', 'ok'], ['True, but not the best answer', 'mid'], ['Tempting, but the text does not say it', 'no'], ['Ruled out by the text', 'no']];
export const LEVELS = [['x1', '1', 'Notes, signs and short messages'], ['x1p', '1+', 'Announcements, letters, simple news'], ['x2', '2', 'News reports and factual articles'], ['x2p', '2+', 'Longer reports with background and opinion'], ['x3', '3', 'Commentary, argument, implied meaning']];
// Settings arrive from storage and from imported backups, so every one is checked before it is used.
const SET_OPT = { labScope: ['cur', 'upto', 'pick'], labInput: ['choose', 'type', 'mix', 'adaptive'], labN: [20, 10, 30, 50], labEn: ['always', 'after', 'never'], labRule: ['wrong', 'always', 'never'], labQN: [10, 5, 15, 20], labQFeed: ['each', 'end'],
  labGloss: ['after', 'never', 'always'], labAskEn: ['ask', 'always', 'never'], labFont: [1, 0, 2, 3], labSrc: ['lesson', 'exam'], labLevel: LEVELS.map(l => l[0]), labLLevel: LEVELS.map(l => l[0]), labPlays: [0, 2, 1], labExamMin: [60, 45, 90, 0] };      // the first of each is the default
const SET_BOOL = { labHint: true, labTagFirst: false, labRetry: true, labSay: false, labStrike: true, labHalf: false, labTimer: false, labCount: true, labSched: true, labHear: false, labSlow: false };
function fixSet() {
  for (const k in SET_OPT) if (!SET_OPT[k].includes(S[k])) S[k] = SET_OPT[k][0];
  for (const k in SET_BOOL) if (typeof S[k] !== 'boolean') S[k] = SET_BOOL[k];
  S.labL = Array.isArray(S.labL) ? [...new Set(S.labL.filter(n => Number.isInteger(n) && n > 0))] : [];
  if (!Number.isInteger(S.labCur) || S.labCur < 0) S.labCur = 0;
}
const lname = n => n >= THEM0 ? 'Thematic unit ' + (n - 100) : 'Lesson ' + n;
const lvName = k => 'Level ' + (LEVELS.find(l => l[0] === k) || ['', k])[1];
const TIN = 'autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"';

// ---------------------------------------------------------------- progress (its own storage key)
const KEY = 'rc3l';
const fresh = () => ({ v: 1, seen: {}, miss: {}, tag: {}, typ: {}, lis: [0, 0, 0, 0], pass: {}, day: {}, due: {}, changed: {}, ex: [] });
const FKEY = /^(?:[sqpl]x?\d+p?|e\d+)$/;      // sentences, quick reads, passages, listening passages, exam forms
// A missed sentence comes back by itself: one day after the miss, then three, then seven. Right each time, and it is learned.
const IVL = [1, 3, 7];
const dn = (t = Date.now()) => { const d = new Date(t - CUT); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };      // the calendar day as a number
const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const nums = (a, n) => Array.isArray(a) && a.length >= n && a.every(x => typeof x === 'number' && isFinite(x));
function sane(j) {
  const o = fresh(); if (!obj(j)) return o;
  for (const k of ['seen', 'miss']) if (obj(j[k])) for (const f in j[k]) if (typeof j[k][f] === 'string' && FKEY.test(f) && /^[\w-]*$/.test(j[k][f]) && j[k][f].length % 4 === 0) o[k][f] = j[k][f];
  if (obj(j.tag)) for (const k in j.tag) if (/^\d+:[\w.-]+$/.test(k) && nums(j.tag[k], 2)) o.tag[k] = j.tag[k].slice(0, 2);
  if (obj(j.typ)) for (const k in j.typ) if (/^\d$/.test(k) && +k < QTYPES.length && nums(j.typ[k], 4)) o.typ[k] = j.typ[k].slice(0, 4);
  if (obj(j.pass)) for (const k in j.pass) if (nums(j.pass[k], 3)) o.pass[k] = j.pass[k].slice(0, 4);
  if (obj(j.day)) for (const k in j.day) if (/^\d{4}-\d\d-\d\d$/.test(k) && nums(j.day[k], 7)) o.day[k] = j.day[k].slice(0, 7);
  if (obj(j.due)) for (const k in j.due) if (/^s\d+:[\w-]{4}$/.test(k) && nums(j.due[k], 2) && j.due[k][1] >= 0 && j.due[k][1] < IVL.length) o.due[k] = j.due[k].slice(0, 2);
  for (const [k,t] of Object.entries(j.changed || {})) {
    const [f,id]=k.split(':');
    if (FKEY.test(f) && /^[\w-]{4}$/.test(id) && Number.isFinite(t)) o.changed[k]=t;
  }
  if (Array.isArray(j.ex)) o.ex = j.ex.filter(saneEx).map(cleanEx).slice(-60);
  if (nums(j.lis, 4)) o.lis = j.lis.slice(0, 4).map(x => Math.max(0, Math.round(x)));
  return o;
}
const pairs = (x, re) => obj(x) && Object.keys(x).every(k => re.test(k) && nums(x[k], 2));
const saneEx = e => obj(e) && typeof e.t === 'number' && isFinite(e.t) && typeof e.secs === 'number' && isFinite(e.secs) && (e.f === 'mix' || (typeof e.f === 'string' && FKEY.test(e.f))) && typeof e.est === 'string' && /^(0|x1|x1p|x2|x2p|x3)$/.test(e.est) && pairs(e.lv, /^x[123]p?$/) && pairs(e.ty, /^\d$/);
// Optional parts of a sitting: blanks, time ran out, passages repeated, and what was picked (so it can be reviewed again). A bad one is dropped, not the sitting.
const okPart = p => Array.isArray(p) && p.length === 5 && FKEY.test(p[0]) && /^[\w-]{4}$/.test(p[1]) && /^x[123]p?$/.test(p[2]) && Array.isArray(p[3]) && p[3].every(x => x === null || (Number.isInteger(x) && x >= 0 && x < 4)) && Array.isArray(p[4]) && p[4].length === p[3].length && p[4].every(o => Array.isArray(o) && o.length === 4 && [0, 1, 2, 3].every(r => o.includes(r)));
function cleanEx(e) { const o = { t: e.t, secs: e.secs, f: e.f, est: e.est, lv: e.lv, ty: e.ty }; for (const k of ['bl', 'up', 'rep']) if (Number.isInteger(e[k]) && e[k] > 0) o[k] = e[k]; if (Array.isArray(e.parts) && e.parts.length && e.parts.every(okPart)) o.parts = e.parts; return o; }
// A missed sentence with no day of its own (missed before the schedule existed, or while it was switched off) is due at once.
function adopt() { const d = dn(); for (const f in LB.miss) if (f[0] === 's') for (const id of ids(LB.miss[f])) LB.due[f + ':' + id] ??= [d, 0]; }
export let LB = fresh();
try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && j.v === 1) LB = sane(j); } catch (e) { }
// SAVED is what storage holds: an unchanged store is never written, so an idle second tab or an unreadable store cannot erase newer progress.
let saveT = 0, SETS = {}, SAVED = JSON.stringify(LB);
// A second copy in IndexedDB, as the cards have: if the browser clears localStorage alone, Texts progress and an unfinished exam come back.
const mirrorLab = debounce(() => { let x = null; try { x = localStorage.getItem('rc3x'); } catch (e) { } idbSet('lab', JSON.stringify({ lb: SAVED, x })); }, 4000);
function flushLab() { clearTimeout(saveT); const j = JSON.stringify(LB); if (j === SAVED) return; try { localStorage.setItem(KEY, j); SAVED = j; mirrorLab(); } catch (e) { window.dispatchEvent(new CustomEvent('rc-storage-full')); } }
if (localStorage.getItem(KEY) == null) idbGet('lab').then(v => {
  let j = null; try { j = JSON.parse(v || 'null'); } catch (e) { } if (!obj(j) || localStorage.getItem(KEY) != null) return;
  try { const lb = JSON.parse(j.lb || 'null'); if (lb && lb.v === 1) labImport(lb, !Object.keys(LB.seen).length && !Object.keys(LB.pass).length && !LB.ex.length); if (j.x && localStorage.getItem('rc3x') == null) localStorage.setItem('rc3x', j.x); } catch (e) { }
  if (labHooks.tab() === 'lab' && !LS) renderLab();
}).catch(() => { });
const persist = () => { clearTimeout(saveT); saveT = setTimeout(flushLab, 400); };
window.addEventListener('pagehide', () => { flushLab(); exSave(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) { flushLab(); exSave(); } });
const tk = (n, key) => n + ':' + key;
const ids = s => { const o = []; for (let i = 0; i + 4 <= (s || '').length; i += 4) o.push(s.slice(i, i + 4)); return o; };
adopt();
const seenOf = f => SETS['s' + f] ??= new Set(ids(LB.seen[f]));
const missOf = f => SETS['m' + f] ??= new Set(ids(LB.miss[f]));
// The string keeps the order of the last sighting: an item answered again moves to the end, so its front is always what was practised longest ago.
function markSeen(f, id) { const s = seenOf(f); if (s.has(id)) { const a = ids(LB.seen[f]).filter(x => x !== id); a.push(id); LB.seen[f] = a.join(''); return; } s.add(id); LB.seen[f] = (LB.seen[f] || '') + id; }
function setMiss(f, id, on) { const s = missOf(f);
  if (on || s.has(id)) LB.changed[f+':'+id]=Date.now();
  if (on === s.has(id)) return; on ? s.add(id) : s.delete(id); LB.miss[f] = [...s].join(''); }
const today = () => LB.day[dkey()] ??= [0, 0, 0, 0, 0, 0, 0];      // sentences, right, quick reads, best, passage questions, best, seconds
export const labExport = () => JSON.parse(JSON.stringify(LB));
export function labImport(j, replace) {
  const o = sane(j); if (replace) { LB = o; exDrop(); } else {
    // Older backups lack timestamps. Keep their misses unless a newer attempt
    // resolved one. For newer data the same attempt owns the miss and its due time.
    const files=new Set([...Object.keys(LB.miss),...Object.keys(o.miss)]);
    for (const f in o.seen) LB.seen[f]=[...new Set([...ids(LB.seen[f]),...ids(o.seen[f])])].join('');
    for (const f of files) {
      const a=new Set(ids(LB.miss[f])), b=new Set(ids(o.miss[f])), seen=new Set(ids(LB.seen[f]));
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
    for (const k in o.tag) { const a = LB.tag[k]; if (!a || a[0] + a[1] < o.tag[k][0] + o.tag[k][1]) LB.tag[k] = o.tag[k]; }
    for (const k in o.typ) { const a = LB.typ[k], n = x => x[0] + x[1] + x[2] + x[3]; if (!a || n(a) < n(o.typ[k])) LB.typ[k] = o.typ[k]; }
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
  save(); LB = fresh(); SETS = {}; flushLab(); exDrop(); try { localStorage.removeItem(PKEY); } catch (e) { }
}

// ---------------------------------------------------------------- content
let IX = null; const FILES = {};
export async function labIndex() { if (!IX) { const j = await fetch('data/lab/index.json').then(r => r.ok ? r.json() : null).catch(() => null); IX = j && obj(j.s) ? j : { s: {}, q: {}, p: {} }; for (const k of ['q', 'p', 'l', 'e']) if (!obj(IX[k])) IX[k] = {}; IX.ok = !!j; } return IX; }
let LOADERR = false;
function prune(name, j) {
  const pk = /^[ple]/.test(name), ok = new Set((j.items || []).map(it => pk ? it.id : it[0])); let ch = false;
  if (pk) for (const k in LB.pass) if (k.startsWith(name + ':') && !ok.has(k.slice(name.length + 1))) { delete LB.pass[k]; ch = true; }
  for (const kind of ['seen', 'miss']) { const cur = LB[kind][name]; if (!cur) continue; const kept = ids(cur).filter(i => ok.has(i)).join(''); if (kept !== cur) { if (kept) LB[kind][name] = kept; else delete LB[kind][name]; ch = true; } }
  if (name[0] === 's') for (const k in LB.due) if (k.startsWith(name + ':') && !ok.has(k.slice(name.length + 1))) { delete LB.due[k]; ch = true; }
  if (ch) { delete SETS['s' + name]; delete SETS['m' + name]; persist(); }
}
async function file(name) { if (!FILES[name]) { const j = await fetch(`data/lab/${name}.json`).then(r => r.ok ? r.json() : null).catch(() => null); if (!j || !Array.isArray(j.items)) { LOADERR = true; return null; } FILES[name] = j; prune(name, j); } return FILES[name]; }
let SWEPT = false;      // once per visit, every file the reader has touched is checked against its present contents
function sweep() { if (SWEPT) return; SWEPT = true; const fs = [...new Set([...Object.keys(LB.seen), ...Object.keys(LB.miss), ...Object.keys(LB.pass).map(k => k.split(':')[0]), ...Object.keys(LB.due).map(k => k.split(':')[0])])].filter(f => (IX[f[0]] || {})[f.slice(1)]); if (!fs.length) return; const before = JSON.stringify([LB.seen, LB.miss, Object.keys(LB.pass).length]); Promise.all(fs.map(file)).then(() => { if (JSON.stringify([LB.seen, LB.miss, Object.keys(LB.pass).length]) !== before && labHooks.tab() === 'lab' && !LS) renderLab(); }); }
export const labCur = () => S.labCur || S.cur;
const lessonKeys = kind => Object.keys(IX[kind]).filter(k => /^\d+$/.test(k)).map(Number).sort((a, b) => a - b);
function scopeLessons(kind = 's') {
  const all = lessonKeys(kind), cur = labCur(), rv = REV(cur);
  if (S.labScope === 'pick') { const p = all.filter(n => S.labL.includes(n)); if (p.length) return p; }
  if (S.labScope === 'upto') { const p = all.filter(n => n <= cur); if (p.length) return p; }
  if (rv) { const p = all.filter(n => rv.includes(n)); if (p.length) return p; }
  if (all.includes(cur)) return [cur];
  const lower = all.filter(n => n < cur); return lower.length ? [lower[lower.length - 1]] : all.slice(0, 1);
}
function scopeText() {
  const cur = labCur(), ls = scopeLessons('s');
  if (S.labScope === 'pick' && S.labL.length) return [ls.length === 1 ? lname(ls[0]) : ls.length + ' lessons picked', 'Only the lessons you chose'];
  if (S.labScope === 'upto') return ['Lessons 1–' + (cur >= THEM0 ? '38 and the thematic units' : cur), 'Everything up to ' + lname(cur).toLowerCase() + ', mixed'];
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
const SP = { tok: 0, on: false, part: false, i: 0, list: [], keys: [], turn: [], plays: 0 };
// A sentence ends at . ! ? or … only where the next word starts a new one: «…», she said and a mid-sentence ellipsis stay whole.
const sents = t => { const out = [], ws = String(t).trim().split(/\s+/); let cur = ''; ws.forEach((w, i) => { cur += (cur ? ' ' : '') + w; const nx = ws[i + 1]; if (/[.!?…]["»”)]*$/.test(w) && (nx == null || /^["«“(—–-]*[А-ЯЁA-Z0-9]/.test(nx))) { out.push(cur); cur = ''; } }); if (cur) out.push(cur); return out; };
// A conversation is read by one voice, so each change of speaker gets a longer pause and a different pitch. turn: whose line a sentence belongs to (-1 for plain narration).
function spLoad(list, keys, turn) {
  spHalt(); list = list.filter(Boolean); if (!turn) { let k = -1; turn = list.map(t => { if (/^[—–]/.test(plain(t).trim())) k++; return k; }); }
  Object.assign(SP, { part: false, i: 0, list, keys: keys || [], turn, plays: 0, paid: false, started: false });
}
let spWake = null, SPOKE = false;      // SPOKE: the reader has started a play by hand, so the voice is allowed to start by itself from now on
function wakeOn() { try { if (!spWake && navigator.wakeLock) navigator.wakeLock.request('screen').then(x => { if (SP.on && !spWake) spWake = x; else x.release(); }).catch(() => { }); } catch (e) { } }
function wakeOff() { try { spWake && spWake.release(); } catch (e) { } spWake = null; }
function spHalt() { SP.tok++; SP.pend = false; wakeOff(); if (SP.on) { SP.on = false; stopSpeak(); } }
// A second tap on Back while the first is still waiting to resume steps back again, and the play goes on.
function spJump(i) { const was = SP.on || SP.pend; spHalt(); SP.part = true; SP.i = clamp(i, 0, Math.max(0, SP.list.length - 1)); spDraw(); if (was) { SP.pend = true; const tok = SP.tok; setTimeout(() => { if (tok === SP.tok && LS) { SP.pend = false; spRun(SP.i); } }, 160); } }
document.addEventListener('visibilitychange', () => { if (document.hidden && SP.on) { spHalt(); spDraw(); } });      // the phone was locked or the app left: the play is paused, not lost
// Once the answers are in, the passage can be heard as often as wanted.
const spLimit = () => !LS || LS.fin || (LS.mode === 'quick' && LS.cur && LS.cur.done) ? 0 : S.labPlays;
// A play counts only once the voice has really started: a refused voice, or one that stays silent for five seconds, gives the play back.
function spRefund() { if (SP.paid) { SP.plays = Math.max(0, SP.plays - 1); SP.paid = false; } SP.part = false; SP.i = 0; toast('The voice did not start', 'Tap play once more', 'info'); }
async function spRun(from) {
  const tok = ++SP.tok; SP.on = true; SP.part = true; SP.started = false; wakeOn();      // the screen must not lock in the middle of a passage
  setTimeout(() => { if (tok === SP.tok && SP.on && !SP.started) { spHalt(); spRefund(); spDraw(); } }, 5000);
  for (let i = from; i < SP.list.length; i++) {
    SP.i = i; spDraw(); const t = SP.list[i], who = SP.turn[i], next = SP.turn[i + 1];
    await speak(t, { force: true, tts: true, rate: S.labSlow ? .8 : 1, pitch: who >= 0 && who % 2 ? .8 : 1, max: 5000 + t.length * 260, onstart: () => { if (tok === SP.tok) { SP.started = true; SP.paid = false; } } });
    if (tok !== SP.tok) return; await new Promise(r => setTimeout(r, next != null && next !== who ? 700 : 240)); if (tok !== SP.tok) return;
  }
  SP.on = false; SP.part = false; SP.i = 0; wakeOff();
  if (!SP.started) spRefund();
  spDraw();
}
function spToggle(auto) {
  if (SP.on) { if (spLimit() && SP.started) { toast('No pausing when plays are limited', 'As in the exam', 'info'); return; } spHalt(); sfx('tap'); if (!SP.started && SP.paid) { SP.plays = Math.max(0, SP.plays - 1); SP.paid = false; } return spDraw(); }      // a voice that never started can always be stopped, and costs no play
  if (!SP.list.length) return;
  if (auto && (!SPOKE || spLimit())) return;      // the first play of a visit needs a tap, and a limited play is never spent for the reader
  if (noRuVoice()) { if (!auto) { toast('No Russian voice on this device', 'On an iPhone: Settings, Accessibility, Spoken Content, Voices', 'info'); sfx('err'); } return; }
  if (!SP.part) { const lim = spLimit(); if (lim && SP.plays >= lim) { toast(lim === 1 ? 'It plays once only' : 'Both plays are used', 'Answer from what you heard', 'info'); sfx('err'); return; } SP.plays++; SP.paid = true; SP.i = 0; }
  if (!auto) SPOKE = true; actx(); spRun(SP.i);
}
function spDraw() {
  const b = $('#lplb'); if (!b) return; const n = SP.list.length, lim = spLimit(), left = lim ? Math.max(0, lim - SP.plays) : 0, spent = !!lim && !SP.part && !left;
  b.innerHTML = SP.on && !lim ? ic('pause') : ic(SP.on ? 'volume' : 'play', 'fill');      // the pause glyph is two strokes, which a filled icon would not draw b.setAttribute('aria-label', SP.on ? (lim ? 'Playing' : 'Pause') : 'Play'); b.disabled = spent;
  $('#lplt').textContent = SP.on ? `Sentence ${SP.i + 1} of ${n}` : SP.part ? `Paused at sentence ${SP.i + 1} of ${n}` : spent ? 'No plays left' : SP.plays ? 'Play it again' : 'Tap to listen';
  $('#lpls').textContent = lim ? (left ? `${left} play${left > 1 ? 's' : ''} left` : SP.part ? 'This is the last play' : 'Answer from what you heard') : SP.plays ? `Played ${SP.plays} time${SP.plays > 1 ? 's' : ''}` : `${n} sentence${n > 1 ? 's' : ''}`;
  $('#lplf').style.width = (SP.on || SP.part ? (SP.i + (SP.on ? .5 : 0)) / Math.max(1, n) * 100 : 0) + '%';
  const k = $('#lplk'); if (k) k.disabled = !(SP.on || SP.part) || SP.i === 0;
  $$('.sn.sp', lbody).forEach(x => x.classList.remove('sp'));
  if ((SP.on || SP.part) && SP.keys[SP.i]) { const e = $(`.sn[data-s="${SP.keys[SP.i]}"]`, lbody); if (e) { e.classList.add('sp'); const a = e.getBoundingClientRect(), v = lbody.getBoundingClientRect(), pt = $('#ptext').getBoundingClientRect(); if (SP.on && pt.bottom > v.top + 60 && pt.top < v.bottom - 60 && (a.top < v.top || a.bottom > v.bottom)) e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }      // follow the voice only while the text itself is on screen
}
const playerH = mini => `<div class="lplayer${mini ? ' mini' : ''}"><button class="lplay" id="lplb" data-act="labPlay" aria-label="Play">${ic('play', 'fill')}</button><div class="lpinfo"><b id="lplt"></b><small id="lpls"></small><div class="lpbar"><i id="lplf"></i></div></div>${spLimit() ? '' : `<button class="ibtn" id="lplk" data-act="labPlayBack" aria-label="Back one sentence" disabled>${ic('undo')}</button>`}<button class="lpsp" id="lpsp" data-act="labSpeed" aria-label="Slower speech" aria-pressed="${!!S.labSlow}">${S.labSlow ? '0.8×' : '1×'}</button></div>`;

// ---------------------------------------------------------------- the mock exam: what it is built from, and where an unfinished one is kept
const LVK = LEVELS.map(l => l[0]);
const estName = k => k === '0' ? 'Below 1' : (LEVELS.find(l => l[0] === k) || ['', k])[1];
const XKEY = 'rc3x', PKEY = 'rc3p';      // an unfinished exam; a passage with answers not yet submitted
function exSave() {
  const s = LS, ex = s && s.ex; if (!ex || s.fin) return;
  try { localStorage.setItem(XKEY, JSON.stringify({ v: 1, form: ex.form, pi: ex.pi, used: Math.round(ex.used), limit: ex.limit, rep: ex.rep || 0, t: Date.now(), parts: ex.parts.map(p => [p.f, p.P.id, p.lv, p.pick, p.ord, p.struck.map(x => [...x])]) })); } catch (e) { }
  mirrorLab();
}
function exSaved() {
  try {
    const j = JSON.parse(localStorage.getItem(XKEY) || 'null');
    if (obj(j) && j.v === 1 && typeof j.form === 'string' && /^(mix|e\d+)$/.test(j.form) && typeof j.used === 'number' && j.used >= 0 && Array.isArray(j.parts) && j.parts.length && j.parts.every(p => Array.isArray(p) && typeof p[0] === 'string' && FKEY.test(p[0]) && typeof p[1] === 'string' && Array.isArray(p[3]) && Array.isArray(p[4]))) return j;
  } catch (e) { }
  return null;
}
function exDrop() { try { localStorage.removeItem(XKEY); } catch (e) { } mirrorLab(); }
// A sitting with more than a third of its questions blank gives no level, does not use up its form, and is left out of "last time".
const exSum = e => { let b = 0, n = 0; for (const k in e.lv) { b += e.lv[k][0]; n += e.lv[k][1]; } return [b, n]; };
const exCounts = e => !(e.bl > exSum(e)[1] / 3);
const exLast = () => LB.ex.filter(e => exCounts(e) && !e.rep).pop();
const XWANT = { x1: 6, x1p: 6, x2: 7, x2p: 5, x3: 6 };      // questions per level on the prepared forms
// Which exam comes next: a prepared form not yet taken, then one put together from the ladder, about as long as a form. A level whose
// passages are all read lends the one read longest ago; only when most levels have run out does the form taken longest ago come back.
function exPlan() {
  if (!IX) return null;
  const forms = Object.keys(IX.e).sort((a, b) => a - b).map(n => 'e' + n), took = f => LB.ex.reduce((a, e) => e.f === f && exCounts(e) ? Math.max(a, e.t) : a, 0), open = forms.filter(f => !took(f));
  if (open.length) return { form: open[0], kind: 'new', left: open.length };
  const list = []; let rep = 0;
  for (const k of LVK) {
    const all = IX.p[k] || [], when = p => (LB.pass['p' + k + ':' + p[0]] || [0, 0, 0])[2], un = all.filter(p => !LB.pass['p' + k + ':' + p[0]]);
    const pool = un.length ? un : all.slice().sort((a, b) => when(a) - when(b)).slice(0, 1); if (!un.length && all.length) rep++;
    let q = 0; for (const p of pool) if (!q || Math.abs(q + p[4] - XWANT[k]) < Math.abs(q - XWANT[k])) { list.push(['p' + k, p[0], k]); q += p[4]; }
  }
  if (LVK.every(k => list.some(x => x[2] === k)) && (rep < 3 || !forms.length)) return { form: 'mix', kind: 'mix', list, rep };
  if (forms.length) return { form: forms.slice().sort((a, b) => took(a) - took(b))[0], kind: 'again' };
  return list.length >= 3 ? { form: 'mix', kind: 'mix', list, rep } : null;
}

// ---------------------------------------------------------------- the Texts screen
const ring = (p, label) => { const C = 2 * Math.PI * 42; return `<div class="ring"><svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="42"/><circle class="fg" cx="50" cy="50" r="42" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - clamp(p, 0, 1))}"/></svg><b><span>${Math.round(p * 100)}%<small>${label}</small></span></b></div>`; };
export function renderLab() {
  fixSet();
  const el = $('#v-lab');
  if (!IX) { el.innerHTML = `<div class="top"><h1 class="ru">Тексты<small>Loading…</small></h1></div>`; labIndex().then(() => { if (labHooks.tab() === 'lab') renderLab(); }); return; }
  const top = `<div class="top"><h1 class="ru">Тексты<small>Sentences, reading, listening, a mock exam</small></h1><button class="ibtn" data-act="labStats" aria-label="Progress in this section">${ic('chart')}</button><button class="ibtn" data-act="labSet" aria-label="Options for this section">${ic('sliders')}</button></div>`;
  if (!Object.keys(IX.s).length && !Object.keys(IX.q).length && !Object.keys(IX.p).length) { el.innerHTML = top + `<div class="empty"><h2>${IX.ok ? 'Nothing here yet' : 'Couldn’t load this section'}</h2><p>${IX.ok ? 'The sentences have not been added.' : 'Check the connection, then open this tab again.'}</p></div>`; if (!IX.ok) IX = null; return; }
  sweep();
  const sl = scopeLessons('s'), ql = scopeLessons('q'), pl = scopeLessons('p'), st = scopeText();
  const sT = sl.reduce((a, n) => a + sTotal(n), 0), sD = sl.reduce((a, n) => a + doneIn('s' + n, sTotal(n)), 0);
  const qT = ql.reduce((a, n) => a + (IX.q[n] || 0), 0), qD = ql.reduce((a, n) => a + doneIn('q' + n, IX.q[n] || 0), 0);
  const pT = pl.reduce((a, n) => a + (IX.p[n] || []).length, 0), pD = pl.reduce((a, n) => a + doneIn('p' + n, (IX.p[n] || []).length), 0);
  const xs = LEVELS.map(l => (IX.p[l[0]] || []).length), xT = xs.reduce((a, b) => a + b, 0), xD = LEVELS.reduce((a, l, i) => a + doneIn('p' + l[0], xs[i]), 0);
  const d = LB.day[dkey()], sm = missCount('s'), qm = missCount('q'), dueN = dueKeys().length;
  const lT = LVK.reduce((a, k) => a + (IX.l[k] || []).length, 0), lD = LVK.reduce((a, k) => a + doneIn('l' + k, (IX.l[k] || []).length), 0), sv = exSaved(), lastEx = exLast(), plan = exPlan(), canEx = !!(sv || plan);
  const weak = weakTags(sl).slice(0, 3);
  el.innerHTML = top + `<button class="panel deckrow" data-act="labScope"><div><b>${esc(st[0])}</b><small>${esc(st[1])}</small></div>${ic('sliders')}</button>
  <section class="hero" style="margin-top:12px"><div class="hgrid"><div><h2>Sentence drills</h2><p class="sub">Fill in the ending or the verb form. ${sT ? `${fmtN(sT - sD)} of ${fmtN(sT)} still new` : 'No sentences for this lesson yet'}</p></div>${ring(sT ? sD / sT : 0, 'done')}</div>
   <div class="cta"><button class="btn w" data-act="labGo" data-m="fill"${sT ? '' : ' disabled'}>${ic('play', 'fill')}Start</button><button class="btn g" data-act="labTopics"${sT ? '' : ' disabled'}>Grammar points</button></div></section>
  <button class="panel deckrow" data-act="labGo" data-m="fill" data-adaptive="1" style="margin-top:10px"><div><b>Adaptive sentences</b><small>Six levels from choosing to dictation and translation</small></div>${ic('next')}</button>
  ${trLabRow()}
  ${sm ? `<button class="panel deckrow" data-act="labGo" data-m="fill" ${dueN ? 'data-due="1"' : 'data-redo="1"'} style="margin-top:10px"><div><b>${dueN ? `${dueN} missed sentence${dueN > 1 ? 's are' : ' is'} due again` : `${sm} missed sentence${sm > 1 ? 's' : ''}`}</b><small>${dueN ? `They return after 1, 3 and 7 days until they stick${sm > dueN ? ` · ${sm - dueN} more waiting` : ''}` : S.labSched ? `${nextDue()} Tap to go over them now` : 'Go over the ones you got wrong'}</small></div>${ic('repeat')}</button>` : ''}
  <h2 class="sec"><span>Reading</span></h2>
  <div class="modes"><button class="mode" data-act="labGo" data-m="quick"${qT ? '' : ' disabled'}><i>${ic('zap')}</i><b>Quick read</b><small>${qT ? `A short text, one hard question · ${qT - qD} of ${qT} new` : 'None for this lesson yet'}</small></button>
   <button class="mode" data-act="labPass"${pT + xT ? '' : ' disabled'}><i>${ic('book')}</i><b>Analysis</b><small>${pT + xT ? `Passages with exam-style questions · ${pT + xT - pD - xD} unread` : 'No passages yet'}</small></button></div>
  ${qm ? `<button class="panel deckrow" data-act="labGo" data-m="quick" data-redo="1" style="margin-top:10px"><div><b>${qm} quick read${qm > 1 ? 's' : ''} to retry</b><small>The ones where you did not pick the best answer</small></div>${ic('repeat')}</button>` : ''}
  <h2 class="sec"><span>Listening</span></h2>
  <div class="modes"><button class="mode" data-act="labGo" data-m="quick" data-hear="1"${qT ? '' : ' disabled'}><i>${ic('ear')}</i><b>Quick listen</b><small>${qT ? `A short text by ear, one question · ${qT - qD} of ${qT} new` : 'None for this lesson yet'}</small></button>
   <button class="mode" data-act="labHear"${lT ? '' : ' disabled'}><i>${ic('volume')}</i><b>Passages by ear</b><small>${lT ? `Spoken once or more, text hidden until you answer · ${lT - lD} unheard` : 'No listening passages yet'}</small></button></div>
  <h2 class="sec"><span>Exam</span></h2>
  <button class="panel deckrow" data-act="labExam"${canEx ? '' : ' disabled'}><div><b>${sv ? 'Mock exam in progress' : 'Mock reading exam'}</b><small>${sv ? `${sv.parts.reduce((a, x) => a + x[3].filter(v => v != null).length, 0)} answered so far · tap to pick it up again` : `${plan && plan.kind === 'again' ? 'A practice repeat of a form you have taken' : 'Unseen passages from level 1 up to 3'}, marked only at the end${lastEx ? ` · last time: ${estName(lastEx.est) === 'Below 1' ? 'below level 1' : 'level ' + estName(lastEx.est)}` : ''}`}</small></div>${ic('award')}</button>
  ${d ? `<h2 class="sec"><span>Today in this section</span></h2><div class="sgrid" style="margin:0"><div><b>${d[0]}</b><small>sentences${d[0] ? ' · ' + pct(d[1], d[0]) + '%' : ''}</small></div><div><b>${d[2] + d[4]}</b><small>questions${d[2] + d[4] ? ' · ' + pct(d[3] + d[5], d[2] + d[4]) + '% best' : ''}</small></div><div><b>${Math.round(d[6] / 60)}</b><small>minutes</small></div></div>` : ''}
  ${weak.length ? `<h2 class="sec"><span>Weak spots</span><button data-act="labTopics">All points</button></h2><div class="grp">${weak.map(t => tagRow(t)).join('')}</div>` : ''}
  <h2 class="sec"><span>Know the questions</span></h2><div class="grp"><button class="row" data-act="labGuide"><i class="lead">${ic('compass')}</i><span>How to read for the best answer<small>What the four choices are doing, and how to tell them apart</small></span>${ic('next')}</button><button class="row" data-act="labStats"><i class="lead">${ic('chart')}</i><span>Your reading profile<small>${profileLine()}</small></span>${ic('next')}</button></div>`;
}
function tagStats(ls) {      // every grammar point of these lessons with what has been done
  const out = []; for (const n of ls) for (const t of IX.s[n] || []) { const r = LB.tag[tk(n, t[0])] || [0, 0]; out.push({ n, key: t[0], title: t[1], total: t[2], right: r[0], wrong: r[1] }); } return out;
}
const weakTags = ls => { const seen = new Set(); return tagStats(ls).filter(t => t.right + t.wrong >= 4 && t.wrong / (t.right + t.wrong) > .2 && !seen.has(tk(t.n, t.key)) && seen.add(tk(t.n, t.key))).sort((a, b) => b.wrong / (b.right + b.wrong) - a.wrong / (a.right + a.wrong)); };
const tagRow = t => { const n = t.right + t.wrong; return `<button class="row" data-act="labGo" data-m="fill" data-tag="${esc(t.key)}" data-n="${t.n}"><span>${esc(t.title)}<small>${lname(t.n)} · ${t.total} sentences${n ? ' · ' + pct(t.right, n) + '% right of ' + n : ''}</small></span>${n ? `<b>${pct(t.right, n)}%</b>` : ic('next')}</button>`; };
function profileLine() {
  const t = [0, 0, 0, 0]; for (const k in LB.typ) LB.typ[k].forEach((v, i) => t[i] += v); const n = t[0] + t[1] + t[2] + t[3];
  return n ? `${pct(t[0], n)}% best answers over ${n} questions` : 'Appears after your first reading questions';
}

// ---------------------------------------------------------------- sheets
function scopeSheet(upd) {
  const all = lessonKeys('s'), cur = labCur();
  const html = `${sheetHead('What to work on', 'Done')}<div class="grp">${seg('labScope', 'Lessons', '', [['cur', 'One lesson'], ['upto', 'Up to it'], ['pick', 'My pick']])}
  <div class="row"><span>Lesson<small>${S.labCur ? 'Chosen for this section only' : 'Following the current lesson of your course'}</small></span><select class="inp" data-k="labCur" data-num="1" aria-label="Lesson"><option value="0"${S.labCur ? '' : ' selected'}>Follow my course (${S.cur >= THEM0 ? 'T' + (S.cur - 100) : S.cur})</option>${all.map(n => `<option value="${n}"${S.labCur === n ? ' selected' : ''}>${n >= THEM0 ? 'T' + (n - 100) : n} · ${esc(lessonName(n))}</option>`).join('')}</select></div></div>
  ${S.labScope === 'pick' ? `<div class="mod"><span>Lessons in the mix</span><button data-act="labPickAll">${all.every(n => S.labL.includes(n)) ? 'Clear' : 'Select all'}</button></div><div class="grp">${all.map(n => `<button class="row${S.labL.includes(n) ? ' on' : ''}" data-act="labPickL" data-n="${n}"><span>${lname(n)} · ${esc(lessonName(n))}<small>${doneIn('s' + n, sTotal(n))} of ${sTotal(n)} sentences done</small></span><i class="sw"></i></button>`).join('')}</div>` : `<p class="note">${S.labScope === 'upto' ? 'Sentences, quick reads and lesson passages are drawn from every lesson up to ' + lname(cur).toLowerCase() + '.' : 'A review lesson brings in the lessons it reviews.'}</p>`}`;
  upd ? sheetUpdate(html) : sheet(html, () => labHooks.refresh());
}
function topicsSheet() {
  const ls = scopeLessons('s'), ts = tagStats(ls); let html = `${sheetHead('Grammar points', '')}<p class="note" style="margin:-6px 4px 12px">Tap a point to drill only that. New sentences come first; nothing repeats until you have seen them all.</p>`;
  for (const n of ls) { const mine = ts.filter(t => t.n === n); if (!mine.length) continue; html += `<div class="mod"><span>${lname(n)} · ${esc(lessonName(n))}</span><button data-act="labGo" data-m="fill" data-n="${n}">All ${sTotal(n)}</button></div><div class="grp">${mine.map(tagRow).join('')}</div>`; }
  sheet(html);
}
function passSheet(upd) {
  const exam = S.labSrc === 'exam', files = exam ? [S.labLevel] : scopeLessons('p').map(String); let rows = '', n = 0, un = 0;
  for (const k of files) for (const p of IX.p[k] || []) { const f = 'p' + k, r = LB.pass[f + ':' + p[0]]; n++; if (!r) un++; rows += `<button class="crow" data-act="labRead" data-f="${f}" data-id="${esc(p[0])}"><i class="dot ${r ? (r[0] === r[1] ? 'mature' : 'young') : ''}"></i><span><b class="ru">${esc(p[1])}</b><small>${esc(p[3])} · ${p[5]} words · ${p[4]} questions${exam ? '' : ' · ' + lname(+k).toLowerCase()}${r ? ' · ' + r[0] + ' of ' + r[1] + ' best' : ''}</small></span><span class="tg">${ic('next')}</span></button>`; }
  const lv = LEVELS.find(l => l[0] === S.labLevel) || LEVELS[0];
  // Where the reader stands on this rung of the ladder, and whether to move
  let rung = '';
  if (exam && n) {
    let b = 0, q = 0, read = 0; for (const p of IX.p[lv[0]] || []) { const r = LB.pass['p' + lv[0] + ':' + p[0]]; if (r) { read++; b += r[0]; q += r[1]; } }
    const li = LEVELS.indexOf(lv), share = q ? Math.round(100 * b / q) : 0, up = LEVELS[li + 1], down = LEVELS[li - 1];
    rung = !read ? `${n} passages at this level, none read yet.` : `${read} of ${n} read, ${share}% best answers.` + (read >= 3 && share >= 70 && up && (IX.p[up[0]] || []).length ? ` You are ready to try level ${up[1]}.` : read >= 3 && share < 40 && down ? ` Level ${down[1]} would be better practice for now.` : '');
  }
  const html = `${sheetHead('Analysis', '')}<p class="note" style="margin:-6px 4px 12px">Read the passage, answer every question, then see why each choice is best, weaker, tempting or wrong.</p>
  <div class="grp">${seg('labSrc', 'Passages', '', [['lesson', 'My lessons'], ['exam', 'Exam ladder']])}${exam ? seg('labLevel', 'Level', esc(lv[2]), LEVELS.map(l => [l[0], l[1] + ((IX.p[l[0]] || []).length ? '' : ' ·')])) : ''}${tog('labHear', 'Listen instead of reading', 'The passage is spoken and its text stays hidden until you submit')}</div>${rung ? `<p class="note" style="margin:10px 4px 0">${esc(rung)}</p>` : ''}
  ${n ? `<div class="cta" style="margin:12px 0"><button class="btn p" data-act="labRead" data-next="1"${un ? '' : ' disabled'}>${ic('play', 'fill')}${un ? 'Next unread passage' : 'All read'}</button></div><div class="grp">${rows}</div>` : `<div class="empty"><h2>No passages here yet</h2><p>${exam ? 'This level has not been written yet.' : 'Try the exam ladder, or widen the lessons.'}</p></div>`}`;
  upd ? sheetUpdate(html) : sheet(html, () => labHooks.refresh());
}
// Passages written for the ear: the list never shows a title before the passage has been heard.
function hearSheet(upd) {
  const lvs = LEVELS.filter(l => (IX.l[l[0]] || []).length); if (lvs.length && !lvs.some(l => l[0] === S.labLLevel)) S.labLLevel = lvs[0][0];
  const k = S.labLLevel, f = 'l' + k, list = IX.l[k] || [], lv = LEVELS.find(l => l[0] === k) || LEVELS[0]; let rows = '', un = 0;
  list.forEach((p, i) => { const r = LB.pass[f + ':' + p[0]]; if (!r) un++; rows += `<button class="crow" data-act="labRead" data-f="${f}" data-id="${esc(p[0])}"><i class="dot ${r ? (r[0] === r[1] ? 'mature' : 'young') : ''}"></i><span><b${r ? ' class="ru"' : ''}>${r ? esc(p[1]) : 'Passage ' + (i + 1)}</b><small>${esc(p[3])} · about ${Math.max(10, Math.round(p[5] / 2.2 / 5) * 5)} seconds · ${p[4]} questions${r ? ' · ' + r[0] + ' of ' + r[1] + ' best' : ''}</small></span><span class="tg">${ic('next')}</span></button>`; });
  const html = `${sheetHead('Passages by ear', '')}<p class="note" style="margin:-6px 4px 12px">Read the questions, listen, answer. The text and its English appear once you submit, and you can then listen again with the words in front of you.</p>
  <div class="grp">${lvs.length > 1 ? seg('labLLevel', 'Level', esc(lv[2]), lvs.map(l => [l[0], l[1]])) : ''}${seg('labPlays', 'Plays', 'The exam plays a passage twice', [[0, 'Any number'], [2, 'Two'], [1, 'One']])}${tog('labSlow', 'Slower speech', 'About four fifths of the usual speed')}</div>
  ${list.length ? `<div class="cta" style="margin:12px 0"><button class="btn p" data-act="labRead" data-next="1" data-kind="l"${un ? '' : ' disabled'}>${ic('play', 'fill')}${un ? 'Next unheard passage' : 'All heard'}</button></div><div class="grp">${rows}</div>` : `<div class="empty"><h2>No passages here yet</h2></div>`}
  ${noRuVoice() ? '<p class="note" style="margin:12px 4px 0">This device reports no Russian voice. On an iPhone it is added under Settings, Accessibility, Spoken Content, Voices.</p>' : ''}`;
  upd ? sheetUpdate(html) : sheet(html, () => labHooks.refresh());
}
const exDate = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
// A past sitting: what kind it was, and a tap opens its result and review again.
const exTags = e => [e.f === 'mix' ? 'from the ladder' : 'form ' + esc(e.f.slice(1)), e.up && 'time ran out', e.rep && (e.f !== 'mix' ? 'practice repeat' : e.rep + ' read before'), !exCounts(e) && 'not enough answered'].filter(Boolean).join(' · ');
const exRow = e => { const [b, n] = exSum(e), body = `<span>${exDate(e.t)}<small>${b} of ${n} best · ${fmtSec(e.secs)} · ${exTags(e)}</small></span><b>${exCounts(e) ? estName(e.est) : '—'}</b>`; return e.parts ? `<button class="row" data-act="labExPast" data-t="${e.t}">${body}</button>` : `<div class="row">${body}</div>`; };
function examSheet(upd) {
  const sv = exSaved(), plan = exPlan(), nF = Object.keys(IX.e).length;
  const what = !plan ? 'Nothing is left to build an exam from.' : plan.kind === 'new' ? `${plan.left} of ${nF} prepared form${nF > 1 ? 's' : ''} still unseen. Their passages appear nowhere else in the app.` : plan.kind === 'mix' ? `You have taken every prepared form. This exam is put together from ladder passages ${plan.rep ? `you have not read yet, with ${plan.rep} you read longest ago where a level has run out` : 'you have not read yet'}.` : 'Nothing unseen is left, so this repeats the form you took longest ago. It is marked as a practice repeat.';
  const html = `${sheetHead('Mock reading exam', '')}<p class="note" style="margin:-6px 4px 12px">Passages that climb from level 1 to level 3, about thirty questions. No hints, no English and no marking until the end. Then an estimated level, and where the points went.</p>
  ${sv ? `<div class="panel exgo"><b>An exam is in progress</b><small>${sv.parts.reduce((a, x) => a + x[3].filter(v => v != null).length, 0)} of ${sv.parts.reduce((a, x) => a + x[3].length, 0)} answered · ${fmtSec(sv.used)} used${sv.limit ? ' of ' + fmtSec(sv.limit) : ''}</small><div class="frow"><button class="btn s" data-act="labExDrop">Discard it</button><button class="btn p" data-act="labExGo" data-resume="1">${ic('play', 'fill')}Pick it up</button></div></div>` : `<div class="grp">${seg('labExamMin', 'Time limit', 'For thirty questions: 60 minutes is two a question, 90 minutes three', [[45, '45 min'], [60, '60 min'], [90, '90 min'], [0, 'None']])}</div><p class="note" style="margin:10px 4px 0">${what}</p>
  <div class="cta" style="margin:12px 0"><button class="btn p" data-act="labExGo"${plan ? '' : ' disabled'}>${ic('play', 'fill')}Start the exam</button></div>`}
  ${LB.ex.length ? `<div class="mod">Your exams</div><div class="grp">${LB.ex.slice().reverse().slice(0, 12).map(exRow).join('')}</div>` : ''}`;
  upd ? sheetUpdate(html) : sheet(html, () => labHooks.refresh());
}
export const labRows = () => [
  seg('labInput', 'Sentence drills: answer by', 'Adaptive moves up after two correct answers on a grammar point and down after a miss. Levels 5 and 6 use dictation and translation.', [['choose', 'Choosing'], ['type', 'Typing'], ['mix', 'Mixed'], ['adaptive','Adaptive']]),
  seg('labN', 'Sentences per round', '', [[10, '10'], [20, '20'], [30, '30'], [50, '50']]),
  seg('labEn', 'English for each sentence', 'Hiding it is harder: now and then only the meaning settles which form is right', [['always', 'Always'], ['after', 'After I answer'], ['never', 'Never']]),
  tog('labHint', 'Dictionary form under the gap', 'Off leaves you to work out which word is missing'),
  seg('labRule', 'Explain the rule', '', [['wrong', 'When I miss'], ['always', 'Every time'], ['never', 'Never']]),
  tog('labTagFirst', 'Name the grammar point first', 'Shows what is being tested before you answer. Easier'),
  tog('labRetry', 'Bring back missed sentences', 'Later in the same round'),
  tog('labSay', 'Read each sentence aloud', 'After you answer'),
  seg('labQN', 'Quick reads per round', '', [[5, '5'], [10, '10'], [15, '15'], [20, '20']]),
  seg('labQFeed', 'Quick reads: show the answer', '', [['each', 'After each one'], ['end', 'At the end']]),
  tog('labStrike', 'Cross out choices', 'A small × beside each choice, to rule it out as you think'),
  tog('labHalf', 'Half a point for the second-best answer', 'Exams give nothing for it'),
  seg('labGloss', 'Tap a word in a passage to translate it', '', [['never', 'Never'], ['after', 'After answering'], ['always', 'Any time']]),
  seg('labAskEn', 'English version after a passage', '', [['ask', 'Ask me'], ['always', 'Always'], ['never', 'Never']]),
  tog('labTimer', 'Time each passage'),
  seg('labFont', 'Passage text size', '', [[0, 'S'], [1, 'M'], [2, 'L'], [3, 'XL']]),
  tog('labCount', 'Count toward streak, goal and XP', 'Off keeps this section entirely apart from the cards'),
  tog('labSched', 'Bring missed sentences back later', 'One day after a miss, then three, then seven. Right each time, and the sentence is learned'),
  seg('labPlays', 'Listening: plays before you answer', 'The exam plays a passage twice', [[0, 'Any number'], [2, 'Two'], [1, 'One']]),
  tog('labSlow', 'Listening: slower speech', 'About four fifths of the usual speed'),
  seg('labExamMin', 'Mock exam: time limit', '', [[45, '45 min'], [60, '60 min'], [90, '90 min'], [0, 'None']]),
];
const setSheet = () => sheet(`${sheetHead('Texts options', 'Done')}<div class="grp">${labRows().join('')}</div>`, () => { if (LS && !LS.fin) LS.redraw && LS.redraw(); else labHooks.refresh(); }, { push: sheetOpen() });
function statsSheet() {
  const t = [0, 0, 0, 0]; for (const k in LB.typ) LB.typ[k].forEach((v, i) => t[i] += v); const n = t[0] + t[1] + t[2] + t[3];
  let sr = 0, sw = 0; for (const k in LB.tag) { sr += LB.tag[k][0]; sw += LB.tag[k][1]; } const lisN = LB.lis.reduce((a, b) => a + b, 0);
  const days = []; for (let i = 13; i >= 0; i--) { const dt = new Date(Date.now() - i * 864e5), k = dkey(dt.getTime()), d = LB.day[k]; days.push([+k.slice(-2), d ? d[0] + d[2] + d[4] : 0]); } const mx = Math.max(1, ...days.map(d => d[1]));
  const types = Object.keys(LB.typ).map(k => ({ k: +k, a: LB.typ[k], n: LB.typ[k].reduce((x, y) => x + y, 0) })).filter(x => x.n).sort((a, b) => a.a[0] / a.n - b.a[0] / b.n);
  let coach = 'Answer some reading questions and this will show which kind of wrong answer catches you most.';
  if (n >= 8) { const miss = n - t[0]; coach = !miss ? 'Every pick so far was the best answer.' : t[1] >= t[2] && t[1] >= t[3] ? 'Most of your misses are answers that are true but not the best. Before you choose, ask which option covers the whole question, not just one correct detail.' : t[2] >= t[3] ? 'Most of your misses are tempting answers that go a step further than the text. Check every word of the choice against the passage: one unsupported detail makes it wrong.' : 'Most of your misses are answers the text rules out. Slow down on the passage itself: reread the sentence the question points to before looking at the choices.'; }
  const ix = IX || { s: {} }, tags = []; for (const ln in ix.s) for (const tg of ix.s[ln]) { const r = LB.tag[tk(ln, tg[0])]; if (r && r[0] + r[1]) tags.push({ key: tg[0], title: tg[1], n: +ln, total: tg[2], right: r[0], wrong: r[1] }); }
  tags.sort((a, b) => a.right / (a.right + a.wrong) - b.right / (b.right + b.wrong));
  sheet(`${sheetHead('Progress in Texts', '')}<div class="sgrid" style="margin-top:0"><div><b>${fmtN(sr + sw)}</b><small>sentences${sr + sw ? ' · ' + pct(sr, sr + sw) + '%' : ''}</small></div><div><b>${fmtN(n + lisN)}</b><small>questions${lisN ? ' · ' + lisN + ' by ear' : ''}</small></div><div><b>${Object.keys(LB.pass).length}</b><small>passages read</small></div></div>
  <div class="mod">Last 14 days</div><div class="panel"><div class="lbars">${days.map(d => `<div><i style="height:${Math.max(3, d[1] / mx * 100)}%"${d[1] ? '' : ' class="z"'}></i><small>${d[0]}</small></div>`).join('')}</div></div>
  <div class="mod">Which answers you pick</div><div class="panel">${n ? `<div class="lsplit"><i class="ok" style="flex:${t[0]}"></i><i class="mid" style="flex:${t[1]}"></i><i class="no" style="flex:${t[2]}"></i><i class="x" style="flex:${t[3]}"></i></div><div class="legend"><span><i style="background:var(--good)"></i>${t[0]} best</span><span><i style="background:var(--warn)"></i>${t[1]} true but weaker</span><span><i style="background:var(--bad)"></i>${t[2]} tempting</span><span><i style="background:var(--faint)"></i>${t[3]} ruled out</span></div>` : ''}<p class="note" style="margin:${n ? 12 : 0}px 0 0">${coach}</p></div>
  ${lisN ? `<div class="mod">Listening</div><div class="grp"><div class="row"><span>Best answers by ear<small>${lisN} question${lisN > 1 ? 's' : ''} · ${LB.lis[1]} weaker · ${LB.lis[2]} tempting · ${LB.lis[3]} ruled out</small></span><b>${pct(LB.lis[0], lisN)}%</b></div></div>` : ''}
  ${LB.ex.length ? `<div class="mod">Mock exams</div><div class="grp">${LB.ex.slice().reverse().slice(0, 12).map(exRow).join('')}</div>` : ''}
  ${types.length ? `<div class="mod">By kind of question, weakest first</div><div class="grp">${types.map(x => `<div class="row"><span>${QTYPES[x.k]}<small>${x.n} question${x.n > 1 ? 's' : ''} · ${x.a[1]} weaker · ${x.a[2]} tempting · ${x.a[3]} ruled out</small></span><b>${pct(x.a[0], x.n)}%</b></div>`).join('')}</div>` : ''}
  ${tags.length ? `<div class="mod">Grammar points, weakest first</div><div class="grp">${tags.slice(0, 40).map(tagRow).join('')}</div>` : ''}
  <div class="mod"></div><div class="grp"><button class="row danger" data-act="labWipe"><span>Reset progress in Texts<small>Sentences seen, scores and this profile. Your cards are not touched</small></span>${ic('trash')}</button></div>`, null, { push: sheetOpen() });
}
const GUIDE = `<div class="panel lguide"><p>Every reading question here has four choices built the same way. Knowing the pattern is half the skill.</p>
<h3><i class="ok"></i>The best answer</h3><p>It answers exactly what was asked and covers the whole of it. Everything in it can be pointed to in the text.</p>
<h3><i class="mid"></i>True, but weaker</h3><p>Nothing in it is false. It is narrower, vaguer, or about a side detail. This is the one that costs the most points, because it feels right. Ask: does another choice say this and more?</p>
<h3><i class="no"></i>Tempting</h3><p>Most of it matches the text, then one piece goes further: a stronger word (all, never, must), a cause the text does not give, a detail borrowed from another sentence. One unsupported piece makes the whole choice wrong.</p>
<h3><i class="x"></i>Ruled out</h3><p>The text says otherwise. If you understood the passage you can cross it out at once, which leaves three.</p>
<h3>A way to work</h3><p>1. Read the question before the passage, so you know what to look for.<br>2. Read the whole passage once without stopping at unknown words.<br>3. Find the sentence that holds the answer and reread only that.<br>4. Cross out the choice the text rules out.<br>5. Test each remaining choice word by word against the text. Drop the one that adds something.<br>6. Between the last two, take the one that answers more of the question.</p>
<h3>Words that change everything</h3><p><b class="ru">не, ни, без, кроме</b> turn a statement around. <b class="ru">только, лишь, даже, уже, ещё</b> narrow or widen it. <b class="ru">но, однако, хотя, зато</b> announce that the important part comes next. <b class="ru">потому что, поэтому, из-за, благодаря</b> mark cause and result: check which side is which.</p>
<h3>By ear</h3><p>Read the questions before you press play: they tell you what to listen for. Let the passage run to the end once without stopping, then use the second play to check the one detail you are unsure of. Numbers, days, names and the small words <b class="ru">не</b> and <b class="ru">только</b> are what the questions turn on.</p>
<h3>After you answer</h3><p>Open the English version and compare it with what you thought the passage said. A wrong answer usually comes from one misread sentence, and finding that sentence teaches more than the score does.</p></div>`;

// ---------------------------------------------------------------- the session screen
let LS = null;
const lbody = $('#lbody'), lfoot = $('#lfoot');
const nm = v => { let t = plain(v).trim().toLowerCase().replace(/\s+/g, ' '); if (S.yoEqual) t = t.replace(/ё/g, 'е'); return t; };
const mixH = t => String(t).split(/\{([^}]*)\}/).map((p, i) => i % 2 ? `<span class="ru">${ruH(p)}</span>` : esc(p)).join('');
const isDash = a => plain(a).trim() === '—';
function gapH(it, fill, cls) { const [a, b] = it[2].split('{}'); return ruH(a) + `<span class="gap${fill == null ? '' : ' f'}${cls ? ' ' + cls : ''}"${fill == null ? ' role="img" aria-label="blank"' : ''}>${fill == null ? '' : isDash(fill) ? '∅' : ruH(fill)}</span>` + ruH(b || ''); }
const fullText = it => { const [a, b] = it[2].split('{}'); return (a + (isDash(it[3]) ? '' : it[3]) + (b || '')).replace(/\s+([.,!?;:])/g, '$1').replace(/\s+/g, ' ').trim(); };
const wordsH = (s, gl) => esc(s).replace(/[А-Яа-яЁё́]+/g, w => `<span class="w"${gl && gl[plain(w).toLowerCase().replace(/ё/g, 'е')] ? ' role="button" tabindex="0"' : ''}>${w.replace(/([а-яёА-ЯЁ])́/g, '<span class="st">$1</span>').replace(/́/g, '')}</span>`);
const kbd = () => `<div class="kbd">${['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбюё'].map(r => `<div>${[...r].map(k => `<button data-act="labKb" data-k="${k}">${k}</button>`).join('')}</div>`).join('')}<div><button data-act="labKb" data-k="-">-</button><button class="wide" data-act="labKb" data-k=" ">пробел</button><button class="wide" data-act="labKb" data-k="bs" aria-label="Delete">${ic('back')}</button></div></div>`;
function openSes(mode, extra) {
  stopSpeak(); LS = Object.assign({ mode, pos: 0, cleared: 0, total: 0, right: 0, wrong: 0, score: 0, combo: 0, best: 0, xp: 0, t0: Date.now(), last: Date.now(), missed: new Map(), wrongIds: new Set(), byTag: {}, ans: [], fin: false }, extra);
  const e = $('#lab'); e.style.height = e.style.top = e.style.bottom = ''; e.hidden = false; document.body.classList.add('in-session'); document.body.style.overflow = 'hidden'; $('#lStress').classList.toggle('on', !!S.stress); actx(); sfx('start');
}
function closeSes() {
  const s = LS; if (!s) return; clearTimeout(s.timer); clearInterval(s.clock); spHalt(); stopSpeak(); hideGloss(); $('#lcount').classList.remove('low'); if (s.firstToday) { const n = streak(); n && celebQ.unshift({ streak: n, freeze: grantFreeze(n) }); }
  LS = null; const e = $('#lab'); e.hidden = true; e.style.height = e.style.top = e.style.bottom = ''; document.body.classList.remove('in-session'); document.body.style.overflow = ''; lbody.innerHTML = ''; lfoot.innerHTML = ''; flushLab(); labHooks.refresh(); if (celebQ.length) setTimeout(showCeleb, 300);
  window.dispatchEvent(new CustomEvent('rc-closed', { detail: { kind: s.mode, today: !!(s.today || (s.opts && s.opts.today)), n: s.right + s.wrong, right: s.right } }));
}
function head() { const s = LS; if (!s) return; $('#lprog').style.width = clamp(s.cleared / Math.max(1, s.total) * 100, 0, 100) + '%'; if (s.ex) { if (!s.fin) $('#lcount').textContent = s.ex.limit ? fmtSec(Math.max(0, s.ex.limit - s.ex.used)) : s.cleared + '/' + s.total; return; } if (!(s.mode === 'deep' && S.labTimer && !s.fin)) $('#lcount').textContent = s.cleared + '/' + s.total; }
// Count one answer: the round's score, time, and (unless switched off) the day's goal, streak and XP.
function tally(ok, xp) {
  const s = LS, now = Date.now(); if (ok) { s.right++; s.combo++; s.best = Math.max(s.best, s.combo); } else { s.wrong++; s.combo = 0; }
  const secs = Math.min(90, Math.round((now - s.last) / 1000)); s.last = now; today()[6] += secs;
  if (S.labCount) { const L = logDay(); if (L.n === 0) s.firstToday = true; L.n++; if (ok) L.c++; L.t += Math.min(60, secs); META.tot.n = (META.tot.n || 0) + 1; s.xp += addXP(xp); save(); }
}
function react(ok, el) { sfx(ok ? 'good' : 'wrong', LS ? LS.combo : 0); hap(ok ? 'light' : 'bad'); pulse(ok ? .6 : -.9); flash(ok ? 'good' : 'bad'); if (ok && el) sparkAt(el, 12); }
// New items first, spread across the grammar points; once everything has been seen, missed ones and then the oldest.
function draw(pool, n, keyOf) {
  const neu = pool.filter(x => !seenOf(x.f).has(x.it[0])), groups = {}; for (const x of shuffle(neu)) (groups[keyOf ? keyOf(x) : ''] ??= []).push(x);
  const order = shuffle(Object.keys(groups)), out = []; while (out.length < n && order.some(k => groups[k].length)) for (const k of order) { if (out.length >= n) break; const x = groups[k].pop(); x && out.push(x); }
  if (out.length < n) {
    const pos = {}, old = pool.filter(x => seenOf(x.f).has(x.it[0])); for (const x of old) { const str = LB.seen[x.f] || ''; x._o = (missOf(x.f).has(x.it[0]) ? -1e6 : 0) + (pos[x.f] ??= Object.fromEntries(ids(str).map((id, i) => [id, i])))[x.it[0]]; }
    out.push(...old.sort((a, b) => a._o - b._o).slice(0, n - out.length)); if (old.length && !neu.length) LS_NOTE = 'You have seen every one of these. Starting again with the ones you missed and the oldest.';
  }
  return shuffle(out);
}
let LS_NOTE = '';

const itemId = x => x.f + ':' + x.it[0];
async function resumeRound(o, fresh) {
  const ids = remaining(o.today);
  if (!ids) { beginStep(o.today, fresh.map(itemId)); return fresh; }
  const q = [];
  for (const key of ids) {
    const [f, id] = key.split(':');
    if (!/^[sq]\d+$/.test(f)) continue;
    const d = await file(f), it = d?.items.find(t=>t[0]===id);
    if (!d) return [];
    if (it) q.push({f, n:d.n, it, tag:d.tags?.[it[1]]});
  }
  if (q.length) beginStep(o.today, q.map(itemId));
  return q;
}
// ----- sentence drills
async function startFill0(o = {}) { fixSet(); LOADERR = false;
  await labIndex(); const ls = o.n ? [o.n] : scopeLessons('s'), data = (await Promise.all(ls.map(n => file('s' + n)))).filter(Boolean); let pool = [];
  for (const d of data) for (const it of d.items) { const tag = d.tags[it[1]]; if (o.tag && tag[0] !== o.tag) continue; pool.push({ f: 's' + d.n, n: d.n, it, tag }); }
  if (o.redo) { pool = []; for (const f of Object.keys(LB.miss).filter(f => f[0] === 's')) { const d = await file(f); if (d) for (const it of d.items) if (missOf(f).has(it[0])) pool.push({ f, n: d.n, it, tag: d.tags[it[1]] }); } }
  const N = o.count || S.labN, back = o.due ? await dueItems(N) : o.redo || o.tag || o.ids ? [] : await dueItems(o.today ? Math.ceil(N / 2) : Math.max(2, Math.round(N / 4)));      // sentences whose day has come
  if (o.ids) pool=pool.filter(x=>o.ids.includes(itemId(x)));
  if (o.due) pool = back;
  if (!pool.length) { LOADERR ? toast('Couldn’t load the sentences', 'Check the connection and try again', 'info') : toast(o.due ? 'Nothing is due yet' : o.redo ? 'Nothing to go over' : 'No sentences here yet', o.due ? nextDue() : o.redo ? '' : 'Pick another lesson', 'info'); sfx('err'); return; }
  const taken = new Set(back.map(x => x.f + x.it[0])); let weak = [];
  if (o.today && !o.redo) { const wk = new Set(weakTags(ls).slice(0, 3).map(t => tk(t.n, t.key))); weak = draw(pool.filter(x => wk.has(tk(x.n, x.tag[0])) && !taken.has(x.f + x.it[0])), Math.min(Math.round(N / 3), Math.max(0, N - back.length))); for (const x of weak) taken.add(x.f + x.it[0]); }
  LS_NOTE = ''; const fresh = o.due ? shuffle(back) : o.redo ? shuffle(pool).slice(0, N) : shuffle([...back, ...weak, ...draw(pool.filter(x => !taken.has(x.f + x.it[0])), Math.max(0, N - back.length - weak.length), x => x.tag[0])]);
  const q = await resumeRound(o, fresh);
  if (!q.length) return toast('Couldn’t resume this step', 'Reconnect or start a new plan', 'info');
  closeSheets(); openSes('fill', { q, total: q.length, opts: o, redraw: () => { if (LS.cur && !LS.cur.done) showFill(true); } }); if (LS_NOTE) setTimeout(() => toast('Second lap', LS_NOTE, 'repeat'), 700); showFill();
}
function showFill(same) {
  const s = LS, typed = same && $('#ltin') ? $('#ltin').value : ''; clearTimeout(s.timer); s.go = null; head(); if (s.pos >= s.q.length) return finish();
  const x = s.q[s.pos], it = x.it, old = same && s.cur;
  const key=tk(x.n,x.tag[0]), prior=stage(key), level=old?old.level:(s.opts.adaptive||S.labInput==='adaptive')?prior[0]:0;
  const whole=level>=5;
  const choose = old ? old.choose : level ? level<=2 && it[5].length>0 :
    it[5].length > 0 && (!it[4] || isDash(it[3]) || it[5].some(isDash) || S.labInput === 'choose' || (S.labInput === 'mix' && rnd(2) === 0));
  const q = s.cur = { x, done: false, choose, key, level, prior, whole, at: old ? old.at : Date.now(), opts: old ? old.opts : choose ? shuffle([it[3], ...it[5]]) : null }, short = choose && q.opts.every(o => plain(o).length <= 13);
  const label=level ? level+'/6 · '+levels[level] : S.labTagFirst ? esc(x.tag[1]) : lname(x.n) + (x.again ? ' · once more' : x.due ? ' · back again' : '');
  const prompt=level===5 ? `<button class="chip" data-act="say" data-tts="1" data-say="${esc(fullText(it))}">${ic('speaker')}Play again</button>` : level===6 ? esc(it[6]) : gapH(it);
  const hint=level ? level===3 : S.labHint;
  lbody.innerHTML = `<div class="qcard lcard"><div class="qlabel">${label}</div><div class="lsent ru" id="lsent">${prompt}</div>${it[4] && hint ? `<div class="lhint ru">(${ruH(it[4])})</div>` : ''}${level>=3 && level<=4 && (isDash(it[3]) || it[5].some(isDash)) ? '<button class="chip" data-act="labEmpty">No word needed</button>' : ''}<div class="len" id="len"${(level?level===1:S.labEn==='always') ? '' : ' hidden'}>${esc(it[6])}</div></div>` +
    (choose ? `<div class="opts${short ? ' two' : ''}">${q.opts.map((o, i) => `<button class="opt ru" data-act="labPick" data-i="${i}"><kbd>${i + 1}</kbd><span>${isDash(o) ? '— <small>no word</small>' : ruH(o)}</span></button>`).join('')}</div>`
      : `<input class="tin ru" id="ltin" lang="ru" ${TIN} enterkeyhint="done" placeholder="${whole ? 'Type the whole sentence' : it[4] ? 'the right form' : 'the missing word'}"${S.kbd ? ' readonly inputmode="none"' : ''}>${S.kbd ? kbd() : ''}`) + '<div id="lfb" role="status" aria-live="polite"></div>';
  lfoot.innerHTML = choose ? '' : `<div class="frow"><button class="btn s" data-act="labSkip">Don’t know</button><button class="btn p" data-act="labCheck">Check</button></div>`;
  if (level===5 && !old) speak(fullText(it),{force:true,tts:true});
  if (!choose && typed) $('#ltin').value = typed;
  lbody.scrollTop = 0; if (!choose && !S.kbd) try { $('#ltin').focus({ preventScroll: true }); } catch (e) { }
}
function fillDone(val, giveUp) {
  const s = LS, q = s.cur; if (!q || q.done) return; const x = q.x, it = x.it;
  if (!giveUp && !q.choose && !String(val).trim()) { try { $('#ltin').focus(); } catch (e) { } return; }
  q.done = true; q.val = val; const accepted=[it[3], ...(it[7] || [])];
  const compare=v=>q.whole ? sentenceKey(nm(v)) : nm(v);
  const ok = q.ok = !giveUp && accepted.some(a => compare(q.whole ? fullText([null,null,it[2],a]) : a) === compare(val)), id = x.it[0], rule = S.labRule === 'always' || (S.labRule === 'wrong' && !ok);
  if (q.level && !x.again) moveStage(q.key,q.prior,ok);
  q.tracking = track(lemmaCard(x.n,it[4]), q.level===5?'listen':'use', ok, {topic:'grammar|'+x.n+'|'+x.tag[0], expected:q.whole?fullText(it):it[3], you:val, context:it[2].replace('{}','…')});
  answerStep(s.opts.today, itemId(x), ok);
  markSeen(x.f, id); (LB.tag[tk(x.n, x.tag[0])] ??= [0, 0])[ok ? 0 : 1]++; (s.byTag[x.tag[0] + '|' + x.n] ??= [x.tag[1], 0, 0])[ok ? 1 : 2]++;
  q.prevDue = LB.due[x.f + ':' + id] ? LB.due[x.f + ':' + id].slice() : null; q.wasWrong = s.wrongIds.has(x.f + id);
  if (!ok) { setMiss(x.f, id, true); s.wrongIds.add(x.f + id); s.missed.set(x.f + id, x); if (S.labSched) LB.due[x.f + ':' + id] = [dn() + IVL[0], 0]; } else if (!s.wrongIds.has(x.f + id)) schedRight(x.f, id);
  const d = today(); d[0]++; if (ok) d[1]++; tally(ok, ok ? (q.choose ? 5 : 8) : 1); persist();
  $('#lsent').innerHTML = gapH(it, it[3], ok ? 'ok' : 'no'); if (q.level || S.labEn !== 'never') $('#len').hidden = false;
  if (q.choose) $$('.opt', lbody).forEach((b, k) => { b.classList.add(nm(q.opts[k]) === nm(it[3]) ? 'ok' : q.opts[k] === val ? 'no' : 'dim'); b.disabled = true; });
  else { const inp = $('#ltin'); inp.readOnly = true; inp.classList.add(ok ? 'ok' : 'no'); try { inp.blur(); } catch (e) { } const k = $('.kbd', lbody); k && k.remove(); }
  $('#lfb').innerHTML = `<div class="res ${ok ? 'ok' : 'no'}" id="lres"><b${ok ? ' class="ru"' : ''}>${ok ? ruH(PRAISE[rnd(PRAISE.length)]) : giveUp ? 'Here it is' : 'Not quite'}</b>${ok ? '' : `<span class="ans ru">${q.whole ? ruH(fullText(it)) : isDash(it[3]) ? 'no word goes here' : ruH(it[3])}</span>`}${!ok && !giveUp && !q.choose ? `<small>You wrote: ${esc(String(val).trim())}</small>` : ''}</div>${rule ? `<div class="lrule"><b>${esc(x.tag[1])}</b>${mixH(x.tag[2])}${explain(it[4],it[3],x.tag[0])}</div>` : ''}<button class="chip lsay" data-act="say" data-say="${esc(fullText(it))}" data-tts="1">${ic('speaker')}Hear the sentence</button>`;
  react(ok, $('.lcard', lbody)); if (S.labSay) speak(fullText(it), { force: true, tts: true });
  const go = () => { if (LS !== s || s.cur !== q) return; s.go = null; x.tries = (x.tries || 0) + 1; if (!q.ok && S.labRetry && x.tries < 2) s.q.splice(Math.min(s.q.length, s.pos + 4 + rnd(3)), 0, Object.assign({}, x, { again: true })); else s.cleared++; s.pos++; showFill(); };
  if (ok && S.autoAdv && !rule && !S.labSay) { s.timer = setTimeout(go, Math.max(700, S.advMs)); lfoot.innerHTML = ''; }
  else { s.go = go; lfoot.innerHTML = `<div class="frow">${!ok && !giveUp && !q.choose ? '<button class="btn s" data-act="labOver">I was right</button>' : ''}<button class="btn p" data-act="labCont">Continue</button></div>`; if (!document.activeElement || document.activeElement.id !== 'ltin') try { $('[data-act=labCont]', lfoot).focus({ preventScroll: true }); } catch (e) { } requestAnimationFrame(() => { const r = $('#lfb'); r && r.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }); }
}
function fillOverride() {
  const s = LS, q = s && s.cur; if (!q || !q.done || q.ok || s.mode !== 'fill') return; q.ok = true; if (q.level && !q.x.again) moveStage(q.key,q.prior,true); undoTrack(q.tracking); track(lemmaCard(q.x.n,q.x.it[4]),q.tracking.skill,true,{topic:q.tracking.topic}); if (!q.x.again) { answerStep(s.opts.today, itemId(q.x), false, true); answerStep(s.opts.today, itemId(q.x), true); } const x = q.x, id = x.it[0], T = LB.tag[tk(x.n, x.tag[0])], b = s.byTag[x.tag[0] + '|' + x.n], d = today();
  T[1]--; T[0]++; b[2]--; b[1]++; d[1]++; s.wrong--; s.right++;
  if (q.wasWrong) { if (q.prevDue) LB.due[x.f + ':' + id] = q.prevDue; }      // it was missed earlier in this round: that miss stands
  else { s.missed.delete(x.f + id); s.wrongIds.delete(x.f + id); if (q.prevDue) LB.due[x.f + ':' + id] = q.prevDue; else delete LB.due[x.f + ':' + id]; schedRight(x.f, id); }
  if (S.labCount) { logDay().c++; save(); } persist();
  $('#lres').className = 'res ok'; $('#lres').innerHTML = '<b>Counted as correct</b>'; const o = $('[data-act=labOver]', lfoot); o && o.remove(); sfx('good'); hap('ok');
}

// ----- quick reads
async function startQuick0(o = {}) { fixSet(); LOADERR = false;
  await labIndex(); let pool = []; const fs = o.only ? ['q'+o.n] : o.redo ? Object.keys(LB.miss).filter(f => f[0] === 'q') : (o.type != null ? lessonKeys('q') : scopeLessons('q')).map(n => 'q' + n);
  for (const f of fs) { const d = await file(f); if (d) for (const it of d.items) if (!o.redo || missOf(f).has(it[0])) pool.push({ f, n: d.n, it }); }
  if (o.only) pool=pool.filter(x=>x.it[0]===o.only);
  if (o.type != null) pool=pool.filter(x=>String(x.it[1])===String(o.type));
  if (!pool.length) { LOADERR ? toast('Couldn’t load the texts', 'Check the connection and try again', 'info') : toast(o.redo ? 'Nothing to retry' : 'No quick reads here yet', o.redo ? '' : 'Pick another lesson', 'info'); sfx('err'); return; }
  LS_NOTE = ''; const QN = o.count || S.labQN, fresh = o.redo ? shuffle(pool).slice(0, QN) : draw(pool, QN, x => x.it[1]);
  const q = await resumeRound(o, fresh);
  if (!q.length) return toast('Couldn’t resume this step', 'Reconnect or start a new plan', 'info');
  closeSheets(); openSes('quick', { q, total: q.length, opts: o, hear: !!o.hear && !o.redo, redraw: () => { if (LS.cur && !LS.cur.done) showQuick(true); } }); if (LS_NOTE) setTimeout(() => toast('Second lap', LS_NOTE, 'repeat'), 700); showQuick();
}
const choicesH = (texts, qi, sel, struck) => `<div class="opts rdo">${texts.map((t, i) => `<div class="optw${struck && struck.has(i) ? ' struck' : ''}"><button class="opt${sel === i ? ' sel' : ''}" data-act="labPick" data-i="${i}"${qi != null ? ` data-q="${qi}"` : ''} aria-pressed="${sel === i}"><kbd>${'ABCD'[i]}</kbd><span>${esc(t)}</span></button>${S.labStrike ? `<button class="xbtn" data-act="labStrike" data-i="${i}"${qi != null ? ` data-q="${qi}"` : ''} aria-label="Cross out choice ${'ABCD'[i]}" aria-pressed="${!!(struck && struck.has(i))}">${ic('x')}</button>` : ''}</div>`).join('')}</div>`;
// The four choices once answered: what each one was, and why.
const reviewH = (choices, order, pick) => `<div class="opts rdo done">${order.map((r, i) => `<div class="optw"><div class="opt ${r === 0 ? 'ok' : pick === i ? ROLES[r][1] : 'dim'}${pick === i ? ' you' : ''}"><kbd>${'ABCD'[i]}</kbd><span>${esc(Array.isArray(choices[r]) ? choices[r][0] : choices[r])}<small class="rl r${r}">${ROLES[r][0]}${pick === i ? ' · your choice' : ''}</small>${Array.isArray(choices[r]) && choices[r][1] ? `<small class="why">${esc(choices[r][1])}</small>` : ''}</span></div></div>`).join('')}</div>`;
function showQuick(same) {
  const s = LS; clearTimeout(s.timer); s.go = null; head(); if (s.pos >= s.q.length) return finish();
  const x = s.q[s.pos], it = x.it, old = same && s.cur, q = s.cur = old || { x, done: false, order: shuffle([0, 1, 2, 3]), struck: new Set() };
  if (s.hear && !old) spLoad(sents(it[2]));
  lbody.innerHTML = `<div class="qcard rcard"><div class="qlabel">${s.hear ? 'Quick listen' : 'Quick read'} · ${lname(x.n)}</div>${s.hear ? `<div id="lhid">${playerH()}</div><div class="rtxt ru" id="lrtxt" hidden>${ruH(it[2])}</div>` : `<div class="rtxt ru">${ruH(it[2])}</div><div class="cbtns"><button data-act="say" data-say="${esc(it[2])}" data-tts="1" aria-label="Listen">${ic('speaker')}</button></div>`}</div><div class="rq">${esc(it[4])}</div><div id="lch">${choicesH(q.order.map(r => it[5][r]), null, null, q.struck)}</div><div id="lfb" role="status" aria-live="polite"></div>`;
  lfoot.innerHTML = ''; lbody.scrollTop = 0; if (s.hear) { spDraw(); if (!old) spToggle(true); }
}
function recRead(type, role, kind, hear, question, choices) {
  const answer = i => Array.isArray(choices[i]) ? choices[i][0] : choices[i];
  track(null,hear?'listen':'read',role===0,{topic:(hear?'ear|':'text|')+type,context:question,you:answer(role),expected:answer(0)});
   if (hear) LB.lis[role]++; else (LB.typ[type] ??= [0, 0, 0, 0])[role]++; const d = today(); d[kind === 'q' ? 2 : 4]++; if (!role) d[kind === 'q' ? 3 : 5]++; LS.score += role === 0 ? 1 : role === 1 && S.labHalf ? .5 : 0; tally(role === 0, role === 0 ? 12 : role === 1 ? 5 : 1); }
function quickPick(i) {
  const s = LS, q = s.cur; if (!q || q.done) return; q.done = true; const x = q.x, it = x.it, role = q.role = q.order[i];
  if (s.hear) { spHalt(); SP.part = false; SP.i = 0; }
  answerStep(s.opts.today, itemId(x), role === 0);
  markSeen(x.f, it[0]); setMiss(x.f, it[0], role !== 0); recRead(it[1], role, 'q', s.hear, it[4], it[5]); persist(); s.ans.push({ x, role, order: q.order, pick: i }); if (role) s.missed.set(x.f + it[0], x);
  const go = () => { if (LS !== s || s.cur !== q) return; s.go = null; s.cleared++; s.pos++; showQuick(); };
  if (S.labQFeed === 'end') { sfx('tap'); hap(); $$('.opt', lbody).forEach((b, k) => { b.disabled = true; if (k === i) b.classList.add('sel'); }); s.timer = setTimeout(go, 260); return; }
  $('#lch').innerHTML = reviewH(it[5], q.order, i); if (s.hear) { $('#lrtxt').hidden = false; $('#lhid').innerHTML = playerH(true); spDraw(); }
  $('#lfb').innerHTML = `<div class="lrule"><b>${QTYPES[it[1]]}</b>${esc(it[6])}</div><div class="len lenq" id="len" hidden>${esc(it[3])}</div><button class="chip lsay" data-act="labEn">${ic('text')}English</button>`;
  react(role === 0, $('.rcard', lbody)); if (role === 1) toastOnce('weaker', 'So close', 'That answer is true. Another one answers the question more fully.');
  s.go = go; lfoot.innerHTML = `<div class="frow"><button class="btn p" data-act="labCont">Continue</button></div>`; if (!document.activeElement || document.activeElement.id !== 'ltin') try { $('[data-act=labCont]', lfoot).focus({ preventScroll: true }); } catch (e) { } requestAnimationFrame(() => { const r = $('#lfb'); r && r.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
}
function toastOnce(k, a, b) { if (META.seenTips['lab' + k]) return; META.seenTips['lab' + k] = 1; save(); setTimeout(() => toast(a, b, 'bulb'), 500); }

// ----- analysis: a passage and its questions
async function startDeep0(f, id, hear, today) { fixSet();
  await labIndex(); const d = await file(f), P = d && d.items.find(p => p.id === id); if (!P) { toast('Couldn’t open that passage', 'Check the connection and try again', 'info'); sfx('err'); return; }
  { let k = -1; spLoad(P.ru.flat(), P.ru.flatMap((x, pi) => x.map((t, si) => pi + '.' + si)), P.ru.flatMap(x => { const d = /^[—–]/.test(plain(x[0] || '').trim()); if (d) k++; return x.map(() => d ? k : -1); })); }
  closeSheets(); openSes('deep', { f, P, today, listen: f[0] === 'l' || !!hear, total: P.q.length, pick: P.q.map(() => null), ord: P.q.map(() => shuffle([0, 1, 2, 3])), struck: P.q.map(() => new Set()), en: false, looked: 0, redraw: () => { if (!LS.fin) { const y = lbody.scrollTop; showPass(); lbody.scrollTop = y; } } });
  if (today?.picks?.length === P.q.length) {
    LS.pick = LS.ord.map((order, i) => order.includes(today.picks[i]) ? order.indexOf(today.picks[i]) : null);
  }
  if (S.labTimer) startClock(LS);
  showPass(); toastOnce(LS.listen ? 'hear' : 'deep', LS.listen ? 'Read the questions, then listen' : 'Answer all the questions, then submit', LS.listen ? 'The text stays hidden until you submit your answers.' : 'You can change an answer until you submit. Nothing is marked before that.');
}

// ----- the mock exam: several passages, one clock, nothing marked until the end
const mkPart = (f, P, lv) => ({ f, P, lv, pick: P.q.map(() => null), ord: P.q.map(() => shuffle([0, 1, 2, 3])), struck: P.q.map(() => new Set()), roles: null });
async function exBuild(saved) {
  await labIndex(); const parts = [];
  if (saved) {
    for (const p of saved.parts) {
      const d = await file(p[0]), P = d && d.items.find(x => x.id === p[1]); if (!P || !LVK.includes(p[2]) || p[3].length !== P.q.length || p[4].length !== P.q.length) return null;
      const part = mkPart(p[0], P, p[2]);
      part.pick = p[3].map(x => Number.isInteger(x) && x >= 0 && x < 4 ? x : null);
      part.ord = p[4].map((o, i) => Array.isArray(o) && o.length === 4 && [0, 1, 2, 3].every(r => o.includes(r)) ? o.slice() : part.ord[i]);
      part.struck = P.q.map((q, i) => new Set((Array.isArray(p[5]) && Array.isArray(p[5][i]) ? p[5][i] : []).filter(x => Number.isInteger(x) && x >= 0 && x < 4 && x !== part.pick[i])));
      parts.push(part);
    }
    const limit = Number.isFinite(saved.limit) && saved.limit > 0 ? Math.min(saved.limit, 6 * 3600) : 0;
    return { form: saved.form, parts, pi: clamp(saved.pi | 0, 0, parts.length - 1), used: Math.min(saved.used, limit || 6 * 3600), limit, rep: Number.isInteger(saved.rep) && saved.rep > 0 ? saved.rep : 0 };
  }
  const plan = exPlan(); if (!plan) return null;
  if (plan.form !== 'mix') { const d = await file(plan.form); if (!d) return null; for (const P of d.items) if (LVK.includes(P.lv)) parts.push(mkPart(plan.form, P, P.lv)); }
  else for (const [f, id, lv] of plan.list) { const d = await file(f), P = d && d.items.find(x => x.id === id); if (P) parts.push(mkPart(f, P, lv)); }
  const nq = parts.reduce((a, p) => a + p.P.q.length, 0);      // the time limit is set for thirty questions and scales with the count
  return parts.length ? { form: plan.form, parts, pi: 0, used: 0, limit: Math.round(S.labExamMin * nq / 30) * 60, rep: plan.kind === 'again' ? parts.length : plan.rep || 0 } : null;
}
async function startExam0(resume) { fixSet(); LOADERR = false;
  const saved = exSaved(); if (resume && !saved) return; if (!resume && saved) return examSheet(true);      // never start a second exam over one that is under way
  const ex = await exBuild(resume ? saved : null);
  if (!ex) { if (resume && !LOADERR) exDrop(); toast(LOADERR ? 'Couldn’t load the exam' : resume ? 'That exam can no longer be picked up' : 'No exam could be put together', LOADERR ? 'Check the connection and try again' : resume ? 'Its passages have changed since' : '', 'info'); sfx('err'); if ($('#spc .exgo')) examSheet(true); return; }
  closeSheets(); const p0 = ex.parts[ex.pi];
  openSes('deep', { ex, f: p0.f, P: p0.P, total: ex.parts.reduce((a, p) => a + p.P.q.length, 0), pick: p0.pick, ord: p0.ord, struck: p0.struck, en: false, looked: 0, redraw: () => { if (!LS.fin) { const y = lbody.scrollTop; showPass(); lbody.scrollTop = y; } } });
  spLoad([]); exClock(LS); showPass(); exSave(); toastOnce('exam', 'Nothing is marked until the end', 'Move between the passages as you like. If you leave, your answers are kept.');
}
// The clock counts only while the exam is on the screen.
function exClock(s) {
  clearInterval(s.clock); let at = Date.now(), n = 0;
  s.clock = setInterval(() => {
    if (LS !== s || s.fin) return clearInterval(s.clock); const now = Date.now(), dt = (now - at) / 1000; at = now; if (document.hidden || dt > 5) return;
    s.ex.used += dt; if (++n % 15 === 0) exSave();
    if (s.ex.limit) { const left = s.ex.limit - s.ex.used, c = $('#lcount'); c.textContent = fmtSec(Math.max(0, left)); c.classList.toggle('low', left < 300); if (left <= 0) exEnd(true); }
  }, 1000);
}
function exGo(i) {
  const s = LS, ex = s.ex, p = ex.parts[i]; ex.pi = i; Object.assign(s, { f: p.f, P: p.P, pick: p.pick, ord: p.ord, struck: p.struck, roles: p.roles });
  showPass(); lbody.scrollTop = 0; exSave();
}
function exFoot() {
  const s = LS, ex = s.ex, n = ex.parts.length, left = ex.parts.reduce((a, p) => a + p.pick.filter(x => x == null).length, 0);
  if (s.fin) { lfoot.innerHTML = `<div class="frow"><button class="btn s" data-act="labEnTog">${s.en ? 'Hide English' : 'English'}</button><button class="btn s" data-act="labExRes">Results</button><button class="btn p" data-act="labExNext"${ex.pi + 1 < n ? '' : ' disabled'}>Next</button></div>`; return; }
  s.cleared = s.total - left; head(); const last = ex.pi === n - 1;
  lfoot.innerHTML = `<div class="frow"><button class="ibtn" data-act="labExPrev" aria-label="Previous passage"${ex.pi ? '' : ' disabled'}>${ic('prev')}</button><button class="btn s" data-act="labExMap">${left ? left + ' to answer' : 'All answered'}</button><button class="btn p${last && !left ? ' ready' : ''}" data-act="${last ? 'labExEnd' : 'labExNext'}" id="lsub">${last ? 'Finish' : 'Next passage'}</button></div>`;
}
function exMap() {
  const s = LS, ex = s && s.ex; if (!ex || s.fin) return;
  sheet(`${sheetHead('The exam so far', '')}<div class="grp">${ex.parts.map((p, i) => { const a = p.pick.filter(x => x != null).length, n = p.pick.length; return `<button class="row${i === ex.pi ? ' on' : ''}" data-act="labExJump" data-i="${i}"><span>Passage ${i + 1}<small>${esc(p.P.g)} · ${a} of ${n} answered</small></span><i class="dot ${a === n ? 'mature' : a ? 'young' : ''}"></i></button>`; }).join('')}</div>
  <div class="mod"></div><div class="frow"><button class="btn p" data-act="labExEnd">Finish the exam</button></div>`);
}
function exAsk() {
  const s = LS; if (!s || !s.ex || s.fin) return; const left = s.ex.parts.reduce((a, p) => a + p.pick.filter(x => x == null).length, 0);
  modal(`<div class="insig">${ic('flag')}</div><h2>Finish the exam?</h2><p>${left ? `${left} question${left > 1 ? 's are' : ' is'} not answered and will score nothing.` : 'Every question is answered.'} After this the answers are marked and can no longer be changed.</p><button class="btn p full" data-act="labExDone">Finish and see my level</button><button class="btn s full" style="margin-top:10px" data-act="labExStay">Keep working</button>`);
}
// The highest level held: the best answer on at least 70% of its questions, and every level below it held as well.
const HOLD = .7;
function exLevel(lv) { let est = '0'; for (const k of LVK) { const r = lv[k]; if (!r || !r[1]) continue; if (r[0] / r[1] >= HOLD) est = k; else break; } return est; }
function exEnd(timeUp) {
  const s = LS, ex = s && s.ex; if (!ex || s.fin) return; closeModal(); closeSheets(); hideGloss(); s.fin = true; clearInterval(s.clock); s.secs = ex.used; s.last = Date.now(); ex.timeUp = !!timeUp;
  const lv = {}, ty = {}; let best = 0, n = 0;
  for (const p of ex.parts) {
    p.roles = p.P.q.map((Q, qi) => p.pick[qi] == null ? null : p.ord[qi][p.pick[qi]]); const b = p.roles.filter(r => r === 0).length;
    p.P.q.forEach((Q, qi) => { const r = p.roles[qi]; (lv[p.lv] ??= [0, 0])[1]++; (ty[Q[0]] ??= [0, 0])[1]++; n++; if (r === 0) { lv[p.lv][0]++; ty[Q[0]][0]++; best++; } if (r != null) recRead(Q[0], r, 'p', false, Q[1], Q[2]); });
    markSeen(p.f, p.P.id); if (p.f[0] === 'p') { LB.pass[p.f + ':' + p.P.id] = [b, p.P.q.length, Date.now(), 0]; setMiss(p.f, p.P.id, b < p.P.q.length); }
  }
  ex.res = { t: Date.now(), secs: Math.round(ex.used), f: ex.form, est: exLevel(lv), lv, ty }; ex.best = best; LB.ex.push(ex.res); LB.ex = LB.ex.slice(-60);
  const secs = Math.min(3 * 3600, Math.round(ex.used)); today()[6] += secs; if (S.labCount) { logDay().t += secs; save(); } exDrop(); flushLab();
  showExRes(); sfx('done'); hap('ok'); pulse(best / Math.max(1, n) > .5 ? 1 : -.4); if (best / Math.max(1, n) >= HOLD) confetti(120);
  if (timeUp) toast('Time is up', 'The exam was marked as it stood', 'clock');
}
function showExRes() {
  const s = LS, ex = s.ex, r = ex.res, n = s.total, lvl = LEVELS.find(l => l[0] === r.est), ans = ex.parts.flatMap(p => p.roles), c = [0, 1, 2, 3].map(x => ans.filter(a => a === x).length), blank = ans.filter(a => a == null).length;
  ex.view = 'res'; hideGloss(); $('#lprog').style.width = '100%'; const lc = $('#lcount'); lc.classList.remove('low'); lc.textContent = ex.best + '/' + n;
  const up = LVK[LVK.indexOf(r.est) + 1], upR = up && r.lv[up], near = upR && upR[0] / upR[1] >= .5;
  const types = Object.keys(r.ty).map(k => [+k, r.ty[k]]).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1]);
  lbody.innerHTML = `<div class="sum exsum"><div class="exlv"><small>Estimated reading level</small><b>${estName(r.est)}</b><span>${lvl ? esc(lvl[2]) : 'Level 1 was not held on this form'}</span></div>
  <p>${ex.best} of ${n} best answers · ${fmtSec(r.secs)}${ex.timeUp ? ' · time ran out' : ''}</p>
  <div class="missed"><h2 class="sec"><span>By level</span></h2><div class="grp">${LEVELS.filter(l => r.lv[l[0]]).map(l => { const a = r.lv[l[0]], held = a[0] / a[1] >= HOLD; return `<div class="row exrow"><span>Level ${l[1]}<small>${a[0]} of ${a[1]} best · ${held ? 'held' : 'not held'}</small></span><div class="exbar"><i class="${held ? 'ok' : 'no'}" style="width:${a[0] / a[1] * 100}%"></i><u></u></div></div>`; }).join('')}</div>
  <p class="note" style="margin:10px 4px 0">A level is held when you chose the best answer on at least 70% of its questions. Your level is the highest one held with every level under it held too.${near ? ` You are close to level ${estName(up)}.` : ''} This is an estimate from ${n} questions, not an official score.</p>
  <h2 class="sec"><span>By kind of question</span></h2><div class="grp">${types.map(([k, a]) => `<div class="row"><span>${QTYPES[k]}<small>${a[0]} of ${a[1]} best</small></span><b>${pct(a[0], a[1])}%</b></div>`).join('')}</div>
  <h2 class="sec"><span>Which answers you picked</span></h2><div class="panel"><div class="lsplit"><i class="ok" style="flex:${c[0]}"></i><i class="mid" style="flex:${c[1]}"></i><i class="no" style="flex:${c[2]}"></i><i class="x" style="flex:${c[3] + blank}"></i></div><div class="legend"><span><i style="background:var(--good)"></i>${c[0]} best</span><span><i style="background:var(--warn)"></i>${c[1]} true but weaker</span><span><i style="background:var(--bad)"></i>${c[2]} tempting</span><span><i style="background:var(--faint)"></i>${c[3]} ruled out${blank ? ' · ' + blank + ' not answered' : ''}</span></div></div>
  <h2 class="sec"><span>Go through the passages</span></h2><div class="grp">${ex.parts.map((p, i) => { const b = p.roles.filter(x => x === 0).length; return `<button class="row" data-act="labExOpen" data-i="${i}"><span><span class="ru">${ruH(p.P.t)}</span><small>${lvName(p.lv)} · ${b} of ${p.roles.length} best</small></span>${ic('next')}</button>`; }).join('')}</div></div></div>`;
  lfoot.innerHTML = `<div class="frow"><button class="btn s" data-act="labExOpen" data-i="0">Review the passages</button><button class="btn p" data-act="labQuit">Done</button></div>`; lbody.scrollTop = 0;
}
function startClock(s) { clearInterval(s.clock); s.clock = setInterval(() => { if (LS !== s || s.fin) return clearInterval(s.clock); $('#lcount').textContent = fmtSec((Date.now() - s.t0) / 1000); }, 1000); }
let STARTING = false;
const once = f => async (...a) => { if (STARTING || LS) return; STARTING = true; try { return await f(...a); } finally { STARTING = false; } };
const startFill = once(startFill0), startQuick = once(startQuick0), startDeep = once(startDeep0), startExam = once(startExam0);
const passTag = s => s.ex ? (s.fin ? lvName(s.ex.parts[s.ex.pi].lv) + ' · ' : '') + `Passage ${s.ex.pi + 1} of ${s.ex.parts.length}` : s.f[1] === 'x' ? lvName(s.f.slice(1)) : lname(+s.f.slice(1));
function qBlock(Q, qi) {
  const s = LS;
  if (!s.fin) return `<div class="pq" id="pq${qi}"><div class="pqh"><b>${qi + 1}</b><span>${esc(Q[1])}</span></div>${choicesH(s.ord[qi].map(r => Q[2][r][0]), qi, s.pick[qi], s.struck[qi])}</div>`;
  const r = s.roles[qi];
  return `<div class="pq done" id="pq${qi}"><div class="pqh"><b class="${r == null ? 'no' : ROLES[r][1]}">${qi + 1}</b><span>${esc(Q[1])}</span></div><div class="pqm"><span class="pchip">${QTYPES[Q[0]]}</span>${r == null ? '<span class="pchip">Not answered</span>' : ''}${Q[3].length ? `<button class="chip" data-act="labEv" data-q="${qi}">${ic('eye')}Show it in the text</button>` : ''}</div>${reviewH(Q[2], s.ord[qi], s.pick[qi])}</div>`;
}
function readingNav(s) {
  const errors=s.fin?s.roles.map((role,i)=>role!==0?i:-1).filter(i=>i>=0):[];
  return `<nav class="read-jumps" aria-label="Reading navigation"><button class="chip" data-act="labTop">${ic('up')}${s.listen&&!s.fin?'Audio':'Text'}</button><button class="chip" data-act="labJump">Questions</button>${errors.length?`<button class="chip" data-act="labJump" data-errors="${errors.join(',')}">Misses · ${errors.length}</button>`:''}</nav>`;
}
function showPass() {
  const s = LS, P = s.P, hid = !!s.listen && !s.fin, canGloss = !hid && !(s.ex && !s.fin) && (S.labGloss === 'always' || (s.fin && S.labGloss !== 'never')), best = s.fin ? s.roles.filter(r => r === 0).length : 0, n = P.q.length, blank = s.fin ? s.roles.filter(r => r == null).length : 0; hideGloss();
  const cnt = s.fin ? [0, 1, 2, 3].map(r => s.roles.filter(x => x === r).length) : null;
  lbody.innerHTML = `<div class="pass f${S.labFont}">${readingNav(s)}<div class="phead"><div><span class="pchip">${esc(P.g)}</span><span class="pchip">${passTag(s)}</span></div>${hid ? '<h2>Listen, then answer</h2>' : `<h2 class="ru">${wordsH(P.t)}</h2>`}${s.fin && s.en ? `<div class="pte">${esc(P.te)}</div>` : ''}</div>
  ${s.fin ? `<div class="panel pscore"><b>${best} of ${n}</b><div><span>best answers${s.secs && !s.ex ? ' · ' + fmtSec(s.secs) : ''}</span><div class="lsplit"><i class="ok" style="flex:${cnt[0]}"></i><i class="mid" style="flex:${cnt[1]}"></i><i class="no" style="flex:${cnt[2]}"></i><i class="x" style="flex:${cnt[3]}"></i></div><small>${[cnt[1] && cnt[1] + ' true but weaker', cnt[2] && cnt[2] + ' tempting', cnt[3] && cnt[3] + ' ruled out', blank && blank + ' not answered'].filter(Boolean).join(' · ') || 'Every choice was the best one'}</small></div></div>` : ''}
  ${hid ? `${playerH()}<p class="note pnote">The text appears once you submit your answers.</p>` : `${s.fin && !s.ex ? playerH(true) : ''}<div class="ptext ru${canGloss ? ' gl' : ''}" id="ptext">${P.ru.map((p, pi) => `<p>${p.map((t, si) => `<span class="sn" data-s="${pi}.${si}">${wordsH(t, canGloss && P.gl)}</span>`).join(' ')}</p>${s.fin && s.en ? `<p class="pen">${esc(P.en[pi])}</p>` : ''}`).join('')}</div>`}
  ${canGloss ? `<p class="note pnote">Tap any word to see what it means.</p>` : ''}<div class="pqs"><h2 class="sec"><span>${s.fin ? 'Your answers' : 'Questions'}</span></h2>${P.q.map(qBlock).join('')}</div></div>`;
  passFoot(); spDraw();
}
function passFoot() {
  const s = LS; if (s.ex) return exFoot(); const left = s.pick.filter(p => p == null).length; s.cleared = s.total - left; head();
  lfoot.innerHTML = s.fin ? `<div class="frow"><button class="btn s" data-act="labEnTog">${s.en ? 'Hide English' : 'English'}</button><button class="btn s" data-act="labQuit">Done</button><button class="btn p" data-act="labNextPass">Next</button></div>`
    : `<div class="frow"><button class="btn p" data-act="labSubmit" id="lsub"${left ? ' disabled' : ''}>${left ? (left === s.total ? 'Answer the ' + s.total + ' questions' : left + ' more to answer') : 'Submit answers'}</button></div>`;
}
function submitPass() {
  const s = LS, P = s && s.P; if (!s || s.ex || s.fin || s.pick.some(p => p == null)) return; s.fin = true; clearInterval(s.clock); spHalt(); SP.part = false; SP.i = 0; s.secs = (Date.now() - s.t0) / 1000; s.last = Date.now();
  s.roles = P.q.map((Q, qi) => s.ord[qi][s.pick[qi]]); const best = s.roles.filter(r => r === 0).length;
  markSeen(s.f, P.id); setMiss(s.f, P.id, best < P.q.length); P.q.forEach((Q, qi) => recRead(Q[0], s.roles[qi], 'p', s.listen, Q[1], Q[2])); LB.pass[s.f + ':' + P.id] = [best, P.q.length, Date.now(), Math.round(s.secs)]; today()[6] += Math.min(1500, Math.round(s.secs)); if (S.labCount) logDay().t += Math.min(1500, Math.round(s.secs)); persist();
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
const hasWord = ru => { const k = plain(ru).toLowerCase(); return ST.custom.some(u => plain(u.ru).toLowerCase() === k); };
function hideGloss() { const g = $('#lgl'); if (g) g.hidden = true; GLW = null; }
lbody.addEventListener('scroll', hideGloss, { passive: true });
lbody.addEventListener('click', e => {
  const w = e.target.closest('.w'), s = LS; hideGloss(); if (!w || !s || s.mode !== 'deep' || !w.closest('.gl')) return;
  const k = plain(w.textContent).toLowerCase().replace(/ё/g, 'е'), raw = s.P.gl[k]; $$('.w.on', lbody).forEach(x => x.classList.remove('on')); if (!raw) return;
  const m = /^([а-яё -]+): (.*)$/i.exec(raw), g = $('#lgl'), r = w.getBoundingClientRect(), sn = w.closest('.sn'), at = sn && sn.dataset.s ? sn.dataset.s.split('.') : null;
  const word = m ? m[1] : plain(w.textContent).toLowerCase(), mean = m ? m[2] : raw, have = hasWord(word);
  g.innerHTML = `<b class="ru">${esc(word)}</b>${esc(mean)}<button class="glsave" data-act="labSave"${have ? ' disabled' : ''}>${have ? 'In my cards' : ic('plus') + 'My cards'}</button>`; g.hidden = false; w.classList.add('on');
  GLW = { ru: word, en: mean, ex: at && s.P.ru[+at[0]] ? s.P.ru[+at[0]][+at[1]] || '' : '' };
  const gw = Math.min(innerWidth - 24, 300); g.style.maxWidth = gw + 'px'; const b = g.getBoundingClientRect(); g.style.left = clamp(r.left + r.width / 2 - b.width / 2, 12, innerWidth - b.width - 12) + 'px'; g.style.top = (r.top - b.height - 8 < 60 ? r.bottom + 8 : r.top - b.height - 8) + 'px';
  if (!s.fin) s.looked++; sfx('tap'); hap(); clearTimeout(glT); glT = setTimeout(() => { hideGloss(); w.classList.remove('on'); }, 8000);
});

// ----- the end of a round
function finish() {
  const s = LS; if (!s || s.fin) return; s.fin = true; s.go = null; clearTimeout(s.timer); spHalt(); stopSpeak(); const tot = s.right + s.wrong, dur = (Date.now() - s.t0) / 1000, fill = s.mode === 'fill';
  const acc = tot ? Math.round((fill ? s.right : s.score) / tot * 100) : 0, C = 2 * Math.PI * 62; $('#lprog').style.width = '100%'; flushLab();
  let detail = '';
  if (fill) {
    const tags = Object.values(s.byTag).sort((a, b) => a[1] / (a[1] + a[2]) - b[1] / (b[1] + b[2]));
    detail = `${tags.length > 1 ? `<div class="missed"><h2 class="sec"><span>By grammar point</span></h2><div class="grp">${tags.map(t => `<div class="row"><span>${esc(t[0])}</span><b>${t[1]} / ${t[1] + t[2]}</b></div>`).join('')}</div></div>` : ''}${s.missed.size ? `<div class="missed"><h2 class="sec"><span>To go over again</span></h2><div class="grp">${[...s.missed.values()].map(x => `<div class="phr open"><div class="ru">${gapH(x.it, x.it[3], 'ok')}</div><button class="spk" data-act="say" data-say="${esc(fullText(x.it))}" data-tts="1" aria-label="Listen">${ic('speaker')}</button><div class="en">${esc(x.it[6])} · ${esc(x.tag[1])}</div></div>`).join('')}</div></div>` : ''}`;
  } else {
    const c = [0, 1, 2, 3].map(r => s.ans.filter(a => a.role === r).length);
    detail = `<div class="missed"><div class="panel"><div class="lsplit"><i class="ok" style="flex:${c[0]}"></i><i class="mid" style="flex:${c[1]}"></i><i class="no" style="flex:${c[2]}"></i><i class="x" style="flex:${c[3]}"></i></div><div class="legend"><span><i style="background:var(--good)"></i>${c[0]} best</span><span><i style="background:var(--warn)"></i>${c[1]} true but weaker</span><span><i style="background:var(--bad)"></i>${c[2]} tempting</span><span><i style="background:var(--faint)"></i>${c[3]} ruled out</span></div></div>
    <h2 class="sec"><span>Every question</span></h2>${s.ans.map((a, i) => { const it = a.x.it; return `<details class="lrev"${a.role && S.labQFeed === 'end' ? ' open' : ''}><summary><i class="${ROLES[a.role][1]}">${ic(a.role ? 'x' : 'check')}</i><span>${esc(it[4])}</span>${ic('down')}</summary><div class="rtxt ru sm">${ruH(it[2])}</div><div class="len lenq">${esc(it[3])}</div>${reviewH(it[5], a.order, a.pick)}<div class="lrule"><b>${QTYPES[it[1]]}</b>${esc(it[6])}</div></details>`; }).join('')}</div>`;
  }
  lbody.innerHTML = `<div class="sum">${tot ? `<div class="sumring"><svg viewBox="0 0 150 150"><circle class="bg" cx="75" cy="75" r="62"/><circle class="fg" cx="75" cy="75" r="62" stroke-dasharray="${C}" stroke-dashoffset="${C}" id="lring"/></svg><b>${acc}%</b></div>` : ''}<h2>${!tot ? 'Round ended' : acc === 100 ? 'Flawless' : acc >= 85 ? 'Great work' : acc >= 60 ? 'Good effort' : 'Keep at it'}</h2><p>${tot} ${fill ? 'sentence' : 'question'}${tot === 1 ? '' : 's'} · ${fmtSec(dur)}</p>
  <div class="sgrid"><div><b>${fill ? s.right : s.ans.filter(a => !a.role).length}</b><small>${fill ? 'right' : 'best answers'}</small></div><div><b>${s.best}</b><small>best run</small></div><div><b>+${s.xp}</b><small>XP earned</small></div></div>${detail}</div>`;
  lbody.scrollTop = 0; requestAnimationFrame(() => requestAnimationFrame(() => { const r = $('#lring'); if (r) r.style.strokeDashoffset = C * (1 - acc / 100); }));
  lfoot.innerHTML = `<div class="frow" style="flex-wrap:wrap">${s.missed.size && fill ? `<button class="btn s" data-act="labRedo">Redo ${s.missed.size} missed</button>` : ''}<button class="btn s" data-act="labQuit">Done</button><button class="btn p" data-act="labMore">${fill ? 'More sentences' : 'More'}</button></div>`;
  if (tot) { sfx('done'); hap('ok'); pulse(1); if (acc >= 80 && tot >= 5) confetti(acc === 100 ? 160 : 90); }
}
function menu() {
  const s = LS; if (!s) return; const keys = s.ex ? [15, 10] : s.listen ? [18, 19, 12, 13, 15, 10] : s.hear ? [9, 10, 11, 18, 19] : { fill: [0, 2, 3, 4, 5, 6, 7, 17], quick: [9, 10, 11], deep: [12, 13, 14, 15, 10] }[s.mode], rows = labRows();
  sheet(`${sheetHead('Options', 'Done')}<div class="grp">${keys.map(i => rows[i]).join('')}${tog('stress', 'Stress marks', 'Mark the stressed vowel')}${tog('sfx', 'Sound effects')}${tog('haptics', 'Haptic taps')}</div><div class="mod"></div><div class="frow"><button class="btn s danger" data-act="labEnd">${s.ex && !s.fin ? 'Leave the exam (answers are kept)' : 'End this round'}</button></div>`, () => { if (LS && !LS.fin && LS.redraw) LS.redraw(); });
}

// ---------------------------------------------------------------- taps
export const LAB_ACT = {
  labScope() { fixSet(); scopeSheet(); }, labTopics() { labIndex().then(topicsSheet); }, labPass() { fixSet(); labIndex().then(() => passSheet()); }, labStats() { labIndex().then(statsSheet); }, labSet() { fixSet(); setSheet(); },
  labGuide() { sheet(`${sheetHead('Reading for the best answer', '')}${GUIDE}`, null, { push: sheetOpen() }); },
  labPickL(el) { const n = +el.dataset.n, set = new Set(S.labL); set.has(n) ? set.delete(n) : set.add(n); setS('labL', [...set]); sfx(set.has(n) ? 'on' : 'off'); hap(); scopeSheet(true); },
  labPickAll() { const all = lessonKeys('s'); setS('labL', all.every(n => S.labL.includes(n)) ? [] : all); sfx('seg'); hap(); scopeSheet(true); },
  labGo(el) { const d = el.dataset, o = { only:d.only, ids:d.only?['s'+d.n+':'+d.only]:null, count:d.only?1:0, adaptive: !!d.adaptive, redo: !!d.redo, due: !!d.due, hear: !!d.hear, type:d.type, tag: d.tag || null, n: d.n ? +d.n : 0 }; return d.m === 'quick' ? startQuick(o) : startFill(o); },
  labRead(el) { fixSet(); const d = el.dataset; if (d.next) { const kind = d.kind === 'l' ? 'l' : 'p', fs = kind === 'l' ? [S.labLLevel] : S.labSrc === 'exam' ? [S.labLevel] : scopeLessons('p').map(String); for (const k of fs) { const u = (IX[kind][k] || []).find(p => !LB.pass[kind + k + ':' + p[0]]); if (u) return startDeep(kind + k, u[0], kind === 'p' && S.labHear); } return; } startDeep(d.f, d.id, d.f[0] === 'p' && S.labHear); },
  labHear() { fixSet(); labIndex().then(() => hearSheet()); }, labExam() { fixSet(); labIndex().then(() => examSheet()); },
  labExGo(el) { startExam(!!el.dataset.resume); },
  labExDrop(el) { if (!el.dataset.armed) { el.dataset.armed = 1; el.textContent = 'Tap again to discard'; sfx('err'); hap('bad'); setTimeout(() => { if (el.isConnected) { delete el.dataset.armed; el.textContent = 'Discard it'; } }, 3500); return; } exDrop(); sfx('del'); examSheet(true); },
  labExPrev() { const s = LS; if (s && s.ex && s.ex.pi > 0) { sfx('tap'); exGo(s.ex.pi - 1); } }, labExNext() { const s = LS; if (s && s.ex && s.ex.pi + 1 < s.ex.parts.length) { sfx('tap'); exGo(s.ex.pi + 1); } },
  labExMap() { exMap(); }, labExJump(el) { closeSheets(); const s = LS; if (s && s.ex) exGo(clamp(+el.dataset.i | 0, 0, s.ex.parts.length - 1)); },
  labExEnd() { closeSheets(); exAsk(); }, labExDone() { exEnd(false); }, labExStay() { closeModal(); sfx('tap'); },
  labExRes() { if (LS && LS.ex && LS.fin) { sfx('tap'); showExRes(); } }, labExOpen(el) { const s = LS; if (s && s.ex && s.fin) { sfx('open'); s.ex.view = 'rev'; exGo(clamp(+el.dataset.i | 0, 0, s.ex.parts.length - 1)); } },
  labPlay() { spToggle(); }, labPlayBack() { if (SP.i > 0 && (SP.on || SP.part)) { sfx('tap'); spJump(SP.i - 1); } },
  labSpeed() { setS('labSlow', !S.labSlow); sfx(S.labSlow ? 'on' : 'off'); hap(); const b = $('#lpsp'); if (b) { b.textContent = S.labSlow ? '0.8×' : '1×'; b.setAttribute('aria-pressed', !!S.labSlow); } if (SP.on && !spLimit()) spJump(SP.i); },      // under a limit the new speed starts with the next sentence
  labWipe(el) { if (!el.dataset.armed) { el.dataset.armed = 1; el.querySelector('small').textContent = 'Tap again to erase it'; sfx('err'); hap('bad'); setTimeout(() => { delete el.dataset.armed; }, 3500); return; } labReset(); closeSheets(); toast('Texts progress reset', '', 'check'); labHooks.refresh(); },
  labQuit() {
    const s = LS; if (!s) return;
    if (s.ex && !s.fin) { if (!s.quitArmed) { s.quitArmed = true; toast('Leave the exam?', 'Tap × again. Your answers are kept and the clock stops', 'info'); sfx('err'); setTimeout(() => { if (LS === s) s.quitArmed = false; }, 3500); return; } exSave(); sfx('close'); return closeSes(); }
    if (s.mode === 'deep' && !s.fin && s.pick.some(p => p != null) && !s.quitArmed) { s.quitArmed = true; toast('Leave this passage?', s.today ? 'Tap × again. Resume from Today' : 'Tap × again. Your answers will not be kept', 'info'); sfx('err'); setTimeout(() => { if (LS === s) s.quitArmed = false; }, 3500); return; }
    sfx('close'); if (!s.fin && s.mode !== 'deep' && s.right + s.wrong > 0) finish(); else closeSes();
  },
  labEnd() { closeSheets(); if (LS) LS.quitArmed = true; LAB_ACT.labQuit(); }, labMenu() { menu(); },
  labStress() { setS('stress', !S.stress); document.body.classList.toggle('stress-on', !!S.stress); $('#lStress').classList.toggle('on', !!S.stress); $('#qStress').classList.toggle('on', !!S.stress); sfx(S.stress ? 'on' : 'off'); hap(); },
  labPick(el) {
    const s = LS; if (!s || s.fin) return; const i = +el.dataset.i;
    if (s.mode === 'fill') return fillDone(s.cur.opts[i], false); if (s.mode === 'quick') return quickPick(i);
    const qi = +el.dataset.q; if (s.pick[qi] === i) return; s.pick[qi] = i; s.lastQuestion=qi; if (s.today) { if (META.td) META.td.updated=Date.now(); s.today.picks = s.pick.map((v,j)=>v == null ? null : s.ord[j][v]); save(); } s.struck[qi].delete(i); sfx('seg'); hap(); $$('#pq' + qi + ' .opt').forEach((b, k) => { b.classList.toggle('sel', k === i); b.setAttribute('aria-pressed', k === i); }); const ow = $$('#pq' + qi + ' .optw')[i]; ow.classList.remove('struck'); const xb = $('.xbtn', ow); xb && xb.setAttribute('aria-pressed', 'false'); passFoot(); exSave();
    if (s.pick.every(p => p != null)) { const b = $('#lsub'); b && b.classList.add('ready'); }
  },
  labStrike(el) { const s = LS; if (!s || s.fin || (s.cur && s.cur.done)) return; const i = +el.dataset.i, set = s.mode === 'deep' ? s.struck[+el.dataset.q] : s.cur.struck; if (s.mode === 'deep' && s.pick[+el.dataset.q] === i) return; set.has(i) ? set.delete(i) : set.add(i); el.closest('.optw').classList.toggle('struck', set.has(i)); el.setAttribute('aria-pressed', set.has(i)); sfx(set.has(i) ? 'untile' : 'tile'); hap(); },
  labEmpty() { fillDone('—',false); },
  labCheck() { const i = $('#ltin'); i && fillDone(i.value, false); }, labSkip() { if (LS && LS.cur && Date.now() - (LS.cur.at || 0) < 400) return; fillDone('', true); },      // a second tap meant for Continue must not give up the next sentence
  labOver() { fillOverride(); },
  labCont() { const s = LS; if (s && s.go) { const g = s.go; s.go = null; sfx('tap'); g(); } },
  labKb(el) { const inp = $('#ltin'), k = el.dataset.k; if (!inp || (LS.cur && LS.cur.done)) return; if (k === 'bs') { inp.value = inp.value.slice(0, -1); sfx('del'); } else { inp.value += k; sfx('key'); } hap(); },
  labEn() { const e = $('#len'); if (e) { e.hidden = !e.hidden; sfx('flip'); } },
  labJump(el) {
    const s=LS;
    let i=s.lastQuestion ?? Math.max(0,s.pick.findIndex(v=>v==null));
    if (el.dataset.errors) {
      const misses=el.dataset.errors.split(',').map(Number);
      i=misses[((s.missCursor??-1)+1)%misses.length];s.missCursor=misses.indexOf(i);
    }
    $('#pq'+i)?.scrollIntoView({block:'start',behavior:S.focusMode||S.reduceMotion?'instant':'smooth'});
  },
  labTop() {
    const first=$$('.pq',lbody).findIndex(q=>q.getBoundingClientRect().bottom>lbody.getBoundingClientRect().top+60);
    if(first>=0 && $('.pqs',lbody)?.getBoundingClientRect().top<lbody.getBoundingClientRect().bottom) LS.lastQuestion=first;
    lbody.scrollTo({ top: 0, behavior: 'smooth' }); sfx('tap'); },
  labSubmit() { submitPass(); },
  labEnYes() { closeModal(); if (!LS) return; LS.en = true; sfx('open'); showPass(); lbody.scrollTop = 0; }, labEnNo() { closeModal(); if (!LS) return; LS.en = false; sfx('tap'); showPass(); $('#pq'+Math.max(0,LS.roles.findIndex(r=>r!==0)))?.scrollIntoView({block:'start'}); },
  labEnTog() { const s = LS; if (!s || !s.fin) return; s.en = !s.en; sfx('flip'); const y = lbody.scrollTop; showPass(); lbody.scrollTop = y; },
  labEv(el) { const s = LS; if (!s) return; s.lastQuestion=+el.dataset.q; const Q = s.P.q[+el.dataset.q]; $$('.sn.ev', lbody).forEach(x => x.classList.remove('ev')); let first = null; for (const [p, i] of Q[3]) { const n = $(`.sn[data-s="${p}.${i}"]`, lbody); if (n) { n.classList.add('ev'); first ??= n; } } if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' }); sfx('flip'); hap(); },
  labNextPass() { nextPass(); },
  labSave(el) {      // the word that was tapped becomes a card of the reader's own
    const g = GLW; if (!g || el.disabled) return;
    let deck = ST.decks.find(d => d.name === READ_DECK); if (!deck) { deck = { id: Math.max(CUSTOM0, ...ST.decks.map(d => d.id)) + 1, name: READ_DECK }; ST.decks.push(deck); }
    const u = newCustom(g.ru, g.en, deck.id, g.ex); if (!u) { toast('That word could not be saved', '', 'info'); sfx('err'); return; }
    save(); el.disabled = true; el.textContent = 'In my cards'; sfx('good'); hap('ok'); toast('Saved to your cards', `In the deck «${READ_DECK}», with its sentence`, 'check'); clearTimeout(glT); glT = setTimeout(() => { hideGloss(); $$('.w.on', lbody).forEach(x => x.classList.remove('on')); }, 1600);
  },
  labMore() { const s = LS; if (!s) return; const o = Object.assign({}, s.opts, { redo: false, today: false, only: null, ids: null, count: 0 }), m = s.mode; closeSes(); m === 'quick' ? startQuick(o) : startFill(o); },
  labRedo() { const s = LS; if (!s) return; const xs = shuffle([...s.missed.values()]); closeSes(); openSes('fill', { q: xs.map(x => Object.assign({}, x, { again: false, tries: 0 })), total: xs.length, opts: { redo: true, adaptive: s.opts.adaptive }, redraw: () => { if (LS.cur && !LS.cur.done) showFill(true); } }); showFill(); },
};
labHooks.pass = () => LAB_ACT.labPass();
// settings changed from inside a sheet of this section
export function labOnSet(k) {
  if (k === 'labScope' || k === 'labCur') { if ($('#spc [data-k=labCur]')) scopeSheet(true); }
  if ((k === 'labSrc' || k === 'labLevel') && $('#spc [data-k=labSrc]')) passSheet(true);
  if (k === 'labLLevel' && $('#spc [data-k=labLLevel]')) hearSheet(true);
  if (k === 'labSched' && S.labSched) { adopt(); persist(); }
  if (k === 'labSlow') { const b = $('#lpsp'); if (b) { b.textContent = S.labSlow ? '0.8×' : '1×'; b.setAttribute('aria-pressed', !!S.labSlow); } }
  if (k === 'labTimer' && LS && LS.mode === 'deep' && !LS.ex && !LS.fin) { clearInterval(LS.clock); if (S.labTimer) startClock(LS); head(); }
}
export async function grammarStats(lessons) { await labIndex(); return tagStats(lessons || lessonKeys('s')); }
export const questionName = k => QTYPES[k] || 'Comprehension';
export const labBusy = () => !!LS || STARTING;
// ---------------------------------------------------------------- for the Today session on the Study screen
export async function labToday() {
  fixSet(); await labIndex(); if (!IX.ok) { IX = null; return null; }
  const sl = scopeLessons('s'), ql = scopeLessons('q'), next = (kind, keys) => { for (const k of keys) { const u = (IX[kind][k] || []).find(p => !LB.pass[kind + k + ':' + p[0]]); if (u) return { f: kind + k, id: u[0], words: u[5], nq: u[4] }; } return null; };
  return { sent: sl.reduce((a, n) => a + sTotal(n), 0), due: dueKeys().length, weak: weakTags(sl).slice(0, 3).map(t => t.title), quick: ql.reduce((a, n) => a + (IX.q[n] || 0), 0), pass: next('p', [...scopeLessons('p').map(String), S.labLevel]), hear: next('l', [S.labLLevel, ...LVK]) };
}
export function labStart(kind, o = {}) {
  if (kind === 'fill') startFill({ count: o.n, today: o.step }); else if (kind === 'quick' || kind === 'hearq') startQuick({ count: o.n, hear: kind === 'hearq', today: o.step }); else if (kind === 'deep' || kind === 'hear') startDeep(o.f, o.id, kind === 'hear', o.step);
}
document.addEventListener('keydown', e => {
  const s = LS; if (!s || sheetOpen() || !$('#modal').hidden) return; const k = e.key, inField = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if (k === 'Escape') return LAB_ACT.labQuit();
  if (k === 'Enter') {
    if (e.repeat) return e.preventDefault();      // a held key must not check an answer and skip past its feedback
    const b = e.target.closest && e.target.closest('button'); if (b && !b.classList.contains('opt') && b.dataset.act !== 'labCont') return;      // a focused button does its own job
    if (s.go && !s.fin) { e.preventDefault(); return LAB_ACT.labCont(); } if (inField && e.target.id === 'ltin') { e.preventDefault(); return LAB_ACT.labCheck(); }
  }
  if ((k === 'Enter' || k === ' ') && e.target.classList && e.target.classList.contains('w') && e.target.tabIndex === 0) { e.preventDefault(); return e.target.click(); }
  if (inField || !S.keys || e.metaKey || e.ctrlKey || e.altKey || s.fin || s.mode === 'deep' || !s.cur || s.cur.done) return;
  const i = '1234'.includes(k) ? +k - 1 : 'abcd'.indexOf(k.toLowerCase()), b = $$('.opt', lbody)[i]; if (i >= 0 && b) LAB_ACT.labPick(b);
});
if (window.visualViewport) { const vv = visualViewport, f = () => { const e = $('#lab'); if (!LS) { e.style.height = e.style.top = e.style.bottom = ''; return; } e.style.height = vv.height + 'px'; e.style.top = vv.offsetTop + 'px'; e.style.bottom = 'auto'; }; vv.addEventListener('resize', f); vv.addEventListener('scroll', f); }
