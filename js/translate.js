import { beginStep, answerStep, remaining } from './checkpoint.js';
import { watchLayer } from './ui.js';
import { ownsWriter } from './writer.js';
// Translation mode: a sentence in one language, typed in the other, in both directions. An answer is right when it matches
// one of the accepted wordings (js/trmatch.js). The sentences are built into data/tr by tools/build_tr.py: an index that
// holds every sentence's id by lesson, section and difficulty, and one file per lesson. Progress has its own storage key.
import { $, $$, esc, ic, ruH, clamp, rnd, shuffle, plain, dkey, fmtSec, fmtN, pct, CUT } from './util.js';
import { S, META, save, setS, logDay, idbGet, idbSet } from './store.js';
import { D, CARDS, REV, THEM0, lessonName, lessonLabel } from './data.js';
import { sfx, hap, speak, stopSpeak, actx } from './audio.js';
import { addXP, celebQ, streak, grantFreeze } from './game.js';
import { sheet, sheetUpdate, closeSheets, sheetOpen, toast, flash, confetti, pulse, sparkAt, tog, sheetHead } from './ui.js';
import { showCeleb, PRAISE } from './session.js';
import { compile, check, samples, norm as words } from './trmatch.js';

export const TR_ACT = {};                         // data-act handlers, merged into the app's action table
export const trHooks = { refresh() { }, tab() { return ''; } };      // set by main.js: redraw the current tab, name of the current tab

// A direction is named by what is shown: r, the Russian is shown and English is typed; e, the English is shown and Russian is typed.
const DIRS = ['r', 'e'], DSHORT = { r: 'RU → EN', e: 'EN → RU' };
const dirsOf = v => v === 'ru' ? ['r'] : v === 'en' ? ['e'] : DIRS;
const dirText = () => S.trDir === 'ru' ? 'Russian → English' : S.trDir === 'en' ? 'English → Russian' : 'Both directions';
const lname = n => n >= THEM0 ? 'Thematic unit ' + (n - 100) : 'Lesson ' + n;
const TIN = 'autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"';
// Settings arrive from storage and from imported backups, so every one is checked before it is used. The first of each is the default.
const SET_OPT = { trDir: ['mix', 'ru', 'en'], trScope: ['cur', 'upto', 'pick'], trN: [10, 5, 20, 40], trRule: ['always', 'wrong', 'never'], typo: ['en', 'off', 'all'] };
function fixSet() {
  for (const k in SET_OPT) if (!SET_OPT[k].includes(S[k])) S[k] = SET_OPT[k][0];
  S.trL = Array.isArray(S.trL) ? [...new Set(S.trL.filter(n => Number.isInteger(n) && n > 0))] : [];
  S.trSec = Array.isArray(S.trSec) ? [...new Set(S.trSec.filter(x => typeof x === 'string' && /^\d{1,3}:[a-z0-9.\-]+$/.test(x)))].slice(0, 600) : [];
  const d = Array.isArray(S.trD) ? [1, 2, 3].filter(x => S.trD.includes(x)) : []; S.trD = d.length ? d : [1, 2, 3];
}

// ---------------------------------------------------------------- progress (its own storage key)
// seen: lesson + direction -> the ids answered, oldest first; due: missed sentences and the day each comes back; n: right and
// wrong answers; ok: answers the learner marked as right [lesson, direction, id, answer, sentence shown, model answer, time].
const KEY = 'rc3t', OKMAX = 500, DUEMAX = 40;
const IVL = [1, 3, 7];      // a missed sentence comes back one day after the miss, then three, then seven. Right each time, and it is learned
const fresh = () => ({ v: 1, seen: {}, due: {}, n: {}, ok: [], day: {} });
const FK = /^\d{1,3}[re]$/, DK = /^\d{1,3}[re]:[\w-]{4}$/;
const dn = (t = Date.now()) => { const d = new Date(t - CUT); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };      // the calendar day as a number
const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const nums = (a, n) => Array.isArray(a) && a.length >= n && a.slice(0, n).every(x => typeof x === 'number' && isFinite(x));
const ids = s => { const o = []; for (let i = 0; i + 4 <= (s || '').length; i += 4) o.push(s.slice(i, i + 4)); return o; };
const okRow = r => Array.isArray(r) && r.length >= 7 && Number.isInteger(r[0]) && r[0] > 0 && r[0] < 1000 && (r[1] === 'r' || r[1] === 'e') && typeof r[2] === 'string' && /^[\w-]{4}$/.test(r[2]) && [r[3], r[4], r[5]].every(x => typeof x === 'string' && x.length <= 400) && !!r[3].trim() && typeof r[6] === 'number' && isFinite(r[6]);
function sane(j) {
  const o = fresh(); if (!obj(j)) return o;
  if (obj(j.seen)) for (const f in j.seen) if (FK.test(f) && typeof j.seen[f] === 'string' && /^[\w-]*$/.test(j.seen[f]) && j.seen[f].length % 4 === 0) o.seen[f] = [...new Set(ids(j.seen[f]))].join('');
  if (obj(j.due)) for (const k in j.due) if (DK.test(k) && nums(j.due[k], 2) && Number.isInteger(j.due[k][1]) && j.due[k][1] >= 0 && j.due[k][1] < IVL.length) o.due[k] = j.due[k].slice(0, 2);
  if (obj(j.n)) for (const f in j.n) if (FK.test(f) && nums(j.n[f], 2)) o.n[f] = j.n[f].slice(0, 2).map(x => Math.max(0, Math.round(x)));
  if (Array.isArray(j.ok)) o.ok = j.ok.filter(okRow).map(r => r.slice(0, 7)).slice(-OKMAX);
  if (obj(j.day)) for (const k of Object.keys(j.day).sort().slice(-120)) if (/^\d{4}-\d\d-\d\d$/.test(k) && nums(j.day[k], 3)) o.day[k] = j.day[k].slice(0, 3);
  return o;
}
let TP = fresh();
try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && j.v === 1) TP = sane(j); } catch (e) { }
// SAVED is what storage holds: an unchanged store is never written, so an idle second tab, or a store this version cannot read,
// is not overwritten when the page is hidden.
let saveT = 0, mirT = 0, SETS = {}, OKS = null, SAVED = JSON.stringify(TP);
// A second copy in IndexedDB, as the cards and Texts keep one: if the browser clears localStorage alone, the progress comes back.
// It follows a change by a few seconds, and is written at once when the page is left.
function mirror(now) { clearTimeout(mirT); mirT = 0; if (now) idbSet('tr', SAVED); else mirT = setTimeout(() => { mirT = 0; idbSet('tr', SAVED); }, 4000); }
function flush(now) {
  if (!ownsWriter()) return;
  clearTimeout(saveT); const j = JSON.stringify(TP);
  if (j !== SAVED) { try { localStorage.setItem(KEY, j); SAVED = j; mirror(now === true); } catch (e) { window.dispatchEvent(new CustomEvent('rc-storage-full')); } }
  else if (now === true && mirT) mirror(true);
}
const persist = () => { clearTimeout(saveT); saveT = setTimeout(flush, 400); };
window.addEventListener('pagehide', () => flush(true)); document.addEventListener('visibilitychange', () => { if (document.hidden) flush(true); });
let lsGone = false; try { lsGone = localStorage.getItem(KEY) == null; } catch (e) { }
if (lsGone) idbGet('tr').then(v => {      // localStorage was cleared: bring back the copy
  let j = null; try { j = JSON.parse(v || 'null'); } catch (e) { } if (!obj(j) || j.v !== 1) return;
  trImport(j, !Object.keys(TP.seen).length && !TP.ok.length); if (!trBusy() && ['home', 'lab'].includes(trHooks.tab())) trHooks.refresh();
}).catch(() => { });
const seenOf = f => SETS[f] ??= new Set(ids(TP.seen[f]));
// A sentence answered again moves to the end of its list, so a second lap starts with the ones seen longest ago.
function markSeen(f, id) { const a = ids(TP.seen[f]).filter(x => x !== id); a.push(id); TP.seen[f] = a.join(''); seenOf(f).add(id); }
// Right again on its day: the sentence returns after a longer gap, and after the last gap it is learned.
function schedRight(k) { const r = TP.due[k]; if (!r || r[0] > dn()) return; if (r[1] + 1 < IVL.length) TP.due[k] = [dn() + IVL[r[1] + 1], r[1] + 1]; else delete TP.due[k]; }
const today = () => TP.day[dkey()] ??= [0, 0, 0];      // answers, right, seconds
const langOf = dir => dir === 'r' ? 'en' : 'ru';      // the language that is typed
const okKey = r => r[0] + r[1] + ':' + r[2] + '|' + words(langOf(r[1]), r[3]).join(' ');
// The answers marked as right, by sentence and direction, as the words the matcher compares.
function okSet(key) { if (!OKS) { OKS = new Map(); for (const r of TP.ok) { const k = r[0] + r[1] + ':' + r[2]; if (!OKS.has(k)) OKS.set(k, new Set()); OKS.get(k).add(words(langOf(r[1]), r[3]).join(' ')); } } return OKS.get(key) || NONE; }
const NONE = new Set();
function addOk(x, val) {
  const r = [x.n, x.dir, x.id, String(val).trim().slice(0, 400), (x.dir === 'r' ? plain(x.it[2]) : x.it[3]).slice(0, 400), (x.dir === 'r' ? x.it[3] : plain(x.it[2])).slice(0, 400), Date.now()];
  if (!okRow(r) || TP.ok.some(o => okKey(o) === okKey(r))) return; TP.ok.push(r); TP.ok = TP.ok.slice(-OKMAX); OKS = null;
}
export const trExport = () => JSON.parse(JSON.stringify(TP));      // what a backup carries
export function trImport(j, replace) {
  const o = sane(j);
  if (replace) TP = o; else {
    for (const f in o.seen) TP.seen[f] = [...new Set([...ids(TP.seen[f]), ...ids(o.seen[f])])].join('');
    // No time is kept with a miss, so a sentence missed in either copy stays due; where both have it, the one further along wins.
    for (const k in o.due) { const a = TP.due[k], b = o.due[k]; if (!a || b[1] > a[1] || (b[1] === a[1] && b[0] > a[0])) TP.due[k] = b; }
    for (const f in o.n) { const a = TP.n[f]; if (!a || a[0] + a[1] < o.n[f][0] + o.n[f][1]) TP.n[f] = o.n[f]; }
    for (const k in o.day) { const a = TP.day[k]; if (!a || a[0] < o.day[k][0]) TP.day[k] = o.day[k]; }
    const have = new Set(TP.ok.map(okKey)); for (const r of o.ok) if (!have.has(okKey(r))) { TP.ok.push(r); have.add(okKey(r)); }
    TP.ok.sort((a, b) => a[6] - b[6]); TP.ok = TP.ok.slice(-OKMAX);
  }
  SETS = {}; OKS = null; if (IX && IX.ok) prune(); flush();
}
export function trReset() { TP = fresh(); SETS = {}; OKS = null; flush(); }

// ---------------------------------------------------------------- content
let IX = null, IXP = null, IXT = 0, LOADERR = false; const FILES = {};
// The index as the mode uses it: lessons[n] = { n: sentences, secs: [[key, title, description, [ids of difficulty 1, 2, 3]]] }.
function saneIndex(j) {
  const o = { ok: false, total: 0, lessons: {} }; if (!obj(j) || !obj(j.lessons)) return o; o.ok = true;
  for (const n in j.lessons) {
    const L = j.lessons[n]; if (!/^\d{1,3}$/.test(n) || !obj(L) || !Array.isArray(L.secs)) continue;
    const secs = L.secs.filter(s => Array.isArray(s) && typeof s[0] === 'string' && typeof s[1] === 'string' && Array.isArray(s[5]) && s[5].length === 3 && s[5].every(x => typeof x === 'string' && /^[\w-]*$/.test(x))).map(s => [s[0], s[1], typeof s[2] === 'string' ? s[2] : '', s[5].map(ids)]);
    const tot = secs.reduce((a, s) => a + s[3][0].length + s[3][1].length + s[3][2].length, 0);
    if (tot) { o.lessons[+n] = { n: tot, secs }; o.total += tot; }
  }
  return o;
}
const loadIndex = () => IXP ??= fetch('data/tr/index.json').then(r => r.ok ? r.json() : null).catch(() => null).then(j => { IX = saneIndex(j); IXT = Date.now(); if (IX.ok) prune(); return IX; });
// The panels are drawn at once; the index arrives a moment later and the screen is then drawn again, once. A load that
// failed (no connection before the offline copy was made) is tried again, but not on every redraw.
let WAIT = false;
function ready() {
  if (IX && !IX.ok && Date.now() - IXT > 30e3) { IX = null; IXP = null; }
  if (!IX && !WAIT) { WAIT = true; loadIndex().then(ix => { WAIT = false; if (ix.total && !trBusy() && ['home', 'lab'].includes(trHooks.tab())) trHooks.refresh(); }); }
  return !!IX && IX.total > 0;
}
// Ids that are no longer in a lesson (its sentences were rewritten) are dropped from the progress.
function prune() {
  const have = {}, idset = n => have[n] ??= new Set(IX.lessons[n].secs.flatMap(s => s[3].flat())); let ch = false;
  for (const f in TP.seen) { const n = parseInt(f); if (!IX.lessons[n]) continue; const a = ids(TP.seen[f]), b = a.filter(i => idset(n).has(i)); if (b.length !== a.length) { if (b.length) TP.seen[f] = b.join(''); else delete TP.seen[f]; ch = true; } }
  for (const k in TP.due) { const n = parseInt(k); if (IX.lessons[n] && !idset(n).has(k.slice(-4))) { delete TP.due[k]; ch = true; } }
  if (ch) { SETS = {}; persist(); }
}
const okItem = (it, ns) => Array.isArray(it) && typeof it[0] === 'string' && Number.isInteger(it[1]) && it[1] >= 0 && it[1] < ns && typeof it[2] === 'string' && !!it[2] && typeof it[3] === 'string' && !!it[3] && Array.isArray(it[4]) && Array.isArray(it[5]);
async function file(n) {
  if (!FILES[n]) {
    const j = await fetch(`data/tr/t${n}.json`).then(r => r.ok ? r.json() : null).catch(() => null); if (!j || !Array.isArray(j.items) || !Array.isArray(j.secs)) return null;
    const by = {}; for (const it of j.items) if (okItem(it, j.secs.length)) by[it[0]] = it; FILES[n] = { n, secs: j.secs, by };
  }
  return FILES[n];
}
// The rule of a grammar point comes from the sentence drills (data/lab/s<lesson>.json), read only when a sentence needs it.
let LIX = null; const RULES = {};
async function ruleFor(n, key) {
  if (!key || /^(v\.|mix$|misc$)/.test(key)) return null;
  LIX ??= fetch('data/lab/index.json').then(r => r.ok ? r.json() : null).catch(() => null); const ix = await LIX; if (!ix) { LIX = null; return null; }
  if (!obj(ix.s) || !Array.isArray(ix.s[n]) || !ix.s[n].some(t => Array.isArray(t) && t[0] === key)) return null;
  RULES[n] ??= fetch(`data/lab/s${n}.json`).then(r => r.ok ? r.json() : null).catch(() => null); const j = await RULES[n]; if (!j) { delete RULES[n]; return null; }
  const t = (Array.isArray(j.tags) ? j.tags : []).find(t => Array.isArray(t) && t[0] === key); return t && typeof t[2] === 'string' && t[2] ? [String(t[1] || ''), t[2]] : null;
}
const mixH = t => String(t).split(/\{([^}]*)\}/).map((p, i) => i % 2 ? `<span class="ru">${ruH(p)}</span>` : esc(p)).join('');
// The cards of the lesson words a sentence practises. A card id is made as in indexData of js/data.js.
function wordCards(n, ws) {
  const out = []; if (!D || !Array.isArray(ws)) return out;
  for (const w of ws) {
    const m = /^(?:(\d+)\.)?(\d+)$/.exec(String(w)); if (!m) continue; const les = m[1] || n, rows = D.vocab[les], i = +m[2]; if (!rows || !rows[i]) continue;
    const p = plain(rows[i][0]), c = CARDS['v:' + les + ':' + p + (rows.slice(0, i).some(r => plain(r[0]) === p) ? '#' + i : '')]; if (c && !out.includes(c)) out.push(c);
  }
  return out;
}

// ---------------------------------------------------------------- the chosen range
const lessonsAll = () => Object.keys(IX.lessons).map(Number).sort((a, b) => a - b);
function scopeLessons() {
  const all = lessonsAll(), cur = S.cur, rv = D ? REV(cur) : null;
  if (S.trScope === 'pick') { const p = all.filter(n => S.trL.includes(n)); if (p.length) return p; }
  if (S.trScope === 'upto') { const p = all.filter(n => n <= cur); if (p.length) return p; }
  if (rv) { const p = all.filter(n => rv.includes(n)); if (p.length) return p; }      // a review lesson brings in the lessons it reviews
  if (all.includes(cur)) return [cur];
  const lower = all.filter(n => n < cur); return lower.length ? [lower[lower.length - 1]] : all.slice(0, 1);
}
function rangeText(ls) {
  // A run is named by its two ends when it leaves out no lesson that has sentences: review lessons have none, so "up to lesson 38" reads 1–38.
  const all = lessonsAll(), a = ls.filter(n => n < THEM0), t = ls.filter(n => n >= THEM0), run = (x, o = 0) => x.length > 2 && all.filter(n => n >= x[0] && n <= x[x.length - 1]).length === x.length ? (x[0] - o) + '–' + (x[x.length - 1] - o) : x.map(n => n - o).join(', ');
  return [a.length ? (a.length > 1 ? 'Lessons ' : 'Lesson ') + run(a) : '', t.length ? (t.length > 1 ? 'Thematic units ' : 'Thematic unit ') + run(t, 100) : ''].filter(Boolean).join(' and ');
}
function scopeText() { const ls = scopeLessons(); return ls.length === 1 ? lname(ls[0]) + ' · ' + lessonName(ls[0]) : ls.length > 8 && S.trScope === 'pick' ? ls.length + ' lessons picked' : rangeText(ls); }
// The sections picked by hand that belong to the chosen lessons; null when none do, and then every section is used.
function secPicks(ls) { const ok = new Set(); for (const k of S.trSec) { const n = parseInt(k), key = k.slice(k.indexOf(':') + 1); if (ls.includes(n) && IX.lessons[n].secs.some(s => s[0] === key)) ok.add(k); } return ok.size ? ok : null; }
// Every sentence of the chosen range as { n, s (section), d (difficulty), id }, read from the index alone.
function pool(ls = scopeLessons(), course = false) {
  const pk = course ? null : secPicks(ls), out = [];
  for (const n of ls) IX.lessons[n].secs.forEach((sc, s) => { if (pk && !pk.has(n + ':' + sc[0])) return; for (const d of course ? [1, 2, 3] : S.trD) for (const id of sc[3][d - 1]) out.push({ n, s, d, id }); });
  return out;
}
function scopeStats() { const pl = pool(), dirs = dirsOf(S.trDir); let neu = 0; for (const x of pl) for (const d of dirs) if (!seenOf(x.n + d).has(x.id)) neu++; return { sent: pl.length, total: pl.length * dirs.length, fresh: neu }; }
const dueKeys = () => { const d = dn(); return Object.keys(TP.due).filter(k => TP.due[k][0] <= d && (!IX || IX.lessons[parseInt(k)])); };
function nextDue() { let m = Infinity; for (const k in TP.due) m = Math.min(m, TP.due[k][0]); const n = m - dn(); return !isFinite(m) ? '' : n <= 1 ? 'The next ones return tomorrow.' : `The next ones return in ${n} days.`; }

// ---------------------------------------------------------------- what a round holds
// Sentences whose day has come, then new ones spread across the sections, and once everything has been seen the missed ones
// and those seen longest ago. Nothing repeats before the whole range has been seen in that direction: when the new ones do
// not fill a round, the old ones that make it up stand after them. With both directions mixed, a sentence is asked one way
// in a round, never both.
let NOTE = '';
function locate(n, id) { const L = IX.lessons[n]; if (L) for (let s = 0; s < L.secs.length; s++) for (let d = 0; d < 3; d++) if (L.secs[s][3][d].includes(id)) return { n, s, d: d + 1, id }; return null; }
// only: the lessons a round may take them from (lessons picked by hand keep the others' due sentences out).
function dueItems(max, dirs, only) {
  const out = [], one = new Set();      // a sentence due both ways comes back one way in a round: the other way would only repeat what was just shown
  for (const k of shuffle(dueKeys())) { if (out.length >= max) break; const dir = k[k.indexOf(':') - 1], sk = parseInt(k) + ':' + k.slice(-4); if (!dirs.includes(dir) || one.has(sk) || (only && !only.includes(parseInt(k)))) continue; const x = locate(parseInt(k), k.slice(-4)); if (x) { one.add(sk); out.push({ ...x, dir, due: true }); } }
  return out;
}
function draw(pl, N, dirs, taken = new Set()) {
  const out = [], sk = x => x.n + ':' + x.id, groups = {}, cnt = { r: 0, e: 0 }; let left = 0; NOTE = '';
  for (const x of shuffle(pl)) { const un = dirs.filter(d => !seenOf(x.n + d).has(x.id)); left += un.length; if (un.length && !taken.has(sk(x))) (groups[x.n + ':' + x.s] ??= []).push([x, un]); }
  const order = shuffle(Object.keys(groups)), neu = left;
  for (const k of order) groups[k].sort((a, b) => a[1].length - b[1].length);      // a sentence new both ways goes first, so the last new ones are never two halves of one sentence
  while (out.length < N && order.some(k => groups[k].length)) for (const k of order) {
    if (out.length >= N) break; const g = groups[k].pop(); if (!g) continue;
    const [x, un] = g, dir = un.length === 1 ? un[0] : cnt.r < cnt.e ? 'r' : cnt.e < cnt.r ? 'e' : un[rnd(2)];      // new both ways: keep the round balanced
    cnt[dir]++; left--; taken.add(sk(x)); out.push({ ...x, dir });
  }
  if (out.length < N && !left) {      // every new one is in: the round is made up with old ones, which stand after them
    // A missed sentence goes first only once its day has come: until then it waits, or every round of the lap would be the same misses.
    const pos = {}, old = [], day = dn(), back = k => !!TP.due[k] && TP.due[k][0] <= day;
    for (const x of pl) {
      if (taken.has(sk(x))) continue; let b = null;
      for (const d of dirs) { const f = x.n + d; if (!seenOf(f).has(x.id)) continue; const o = (back(f + ':' + x.id) ? -1e6 : 0) + (pos[f] ??= Object.fromEntries(ids(TP.seen[f]).map((id, i) => [id, i])))[x.id]; if (!b || o < b.o) b = { ...x, dir: d, o }; }
      if (b) old.push(b);
    }
    if (old.length && !neu) NOTE = 'You have seen every one of these. Starting again with the ones seen longest ago.';
    return [...shuffle(out), ...shuffle(old.sort((a, b) => a.o - b.o).slice(0, N - out.length).map(x => Object.assign(x, { lap: true })))];
  }
  return shuffle(out);
}
function plan(o = {}) {
  if (o.due) return shuffle(dueItems(DUEMAX, DIRS));
  const dirs = dirsOf(S.trDir), N = o.count || S.trN, ls = scopeLessons(), pl = pool(ls); if (!pl.length) return [];
  const back = dueItems(Math.max(2, Math.round(N / 4)), dirs, S.trScope === 'pick' ? ls : null), taken = new Set(back.map(x => x.n + ':' + x.id)), got = draw(pl, Math.max(0, N - back.length), dirs, taken);
  return [...shuffle([...back, ...got.filter(x => !x.lap)]), ...got.filter(x => x.lap)];
}
// The chosen sentences with their text: only the lessons that a round draws from are loaded.
async function resolve(list) {
  const fs = {}, out = []; LOADERR = false;
  await Promise.all([...new Set(list.map(x => x.n))].map(async n => { fs[n] = await file(n); if (!fs[n]) LOADERR = true; }));
  for (const x of list) { const F = fs[x.n], it = F && F.by[x.id]; if (it) out.push({ ...x, it, sec: Array.isArray(F.secs[it[1]]) ? F.secs[it[1]] : ['', '', ''] }); }
  return out;
}

// ---------------------------------------------------------------- marking
// The accepted wordings of the side that is typed. A pattern that does not compile is left out; the sentence itself always counts.
function sideOf(x) {
  if (x.cp) return x.cp; const lang = langOf(x.dir), canon = x.dir === 'r' ? x.it[3] : x.it[2], pats = (x.dir === 'r' ? x.it[5] : x.it[4]).filter(p => typeof p === 'string');
  try { x.cp = compile(lang, canon, pats); } catch (e) { const good = pats.filter(p => { try { compile(lang, '', [p]); return true; } catch (e2) { return false; } }); try { x.cp = compile(lang, canon, good); } catch (e3) { x.cp = compile(lang, canon, []); } }
  return x.cp;
}
// The most words an accepted wording can have: every word of a pattern is one token of its tree.
const most = n => n.t === 'tok' ? 1 : n.t === 'alt' ? Math.max(0, ...n.c.map(most)) : n.c.reduce((a, c) => a + most(c), 0);
function judge(x, val) {
  const lang = langOf(x.dir), w = words(lang, val);
  if (okSet(x.n + x.dir + ':' + x.id).has(w.join(' '))) return { ok: true, exact: true, typos: 0, best: val, mine: true };
  try {
    const cp = sideOf(x), typo = S.typo === 'all' || (S.typo === 'en' && lang === 'en'), cut = (cp.most ??= Math.max(0, ...cp.asts.map(most))) + 3;
    // An answer with more words than any accepted wording cannot be right, slips or not. The search for the closest wording
    // grows with the cube of the answer's length (a pasted paragraph froze the screen for seconds), so only its start is searched.
    if (w.length > cut) { const r = check(cp, w.slice(0, cut).join(' '), { typo }); return { ok: false, exact: false, typos: 0, errs: (r.errs || 0) + w.length - cut, best: r.best }; }
    return check(cp, val, { typo });
  } catch (e) { return { ok: false, exact: false, typos: 0, errs: 1, best: '' }; }
}
// A typed answer as its words, each with what the matcher compares it as, so a word that differs can be marked where it stands.
function tokens(lang, text) {
  const out = [];
  for (const w of String(text).trim().split(/\s+/).filter(Boolean)) { const k = words(lang, w); if (!k.length && out.length) out[out.length - 1].raw += ' ' + w; else out.push({ raw: w, k }); }
  return out.flatMap(x => x.k).join(' ') === words(lang, text).join(' ') ? out : words(lang, text).map(k => ({ raw: k, k: [k] }));      // a number written over several words is compared as one
}
function unmatched(a, b) {      // which words of a and of b have no partner in the other (longest common run of words)
  const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ua = new Array(n).fill(true), ub = new Array(m).fill(true); let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] === b[j]) { ua[i++] = false; ub[j++] = false; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  return [ua, ub];
}
// [the answer with its wrong words marked, the accepted wording with the words the answer lacks marked]
function diffH(lang, you, best) {
  const A = tokens(lang, you), B = tokens(lang, best), fa = A.flatMap((x, i) => x.k.map(k => [k, i])), fb = B.flatMap((x, i) => x.k.map(k => [k, i]));
  const [ua, ub] = unmatched(fa.map(x => x[0]), fb.map(x => x[0])), offA = new Set(fa.filter((x, i) => ua[i]).map(x => x[1])), offB = new Set(fb.filter((x, i) => ub[i]).map(x => x[1]));
  const h = (T, off, cls) => T.map((x, i) => { const t = lang === 'ru' ? ruH(x.raw) : esc(x.raw); return off.has(i) ? `<i class="${cls}">${t}</i>` : t; }).join(' ');
  return [h(A, offA, 'trx'), h(B, offB, 'trm')];
}
const countText = n => n < 1e6 ? fmtN(n) : 'over a million';
function alsoList(x, skip) {
  const cp = sideOf(x), lang = cp.lang, no = new Set(skip.filter(Boolean).map(t => words(lang, t).join(' ')));
  let out = []; try { out = samples(cp, 9).filter(t => !no.has(words(lang, t).join(' '))).slice(0, 6); } catch (e) { }
  return out;
}

// ---------------------------------------------------------------- the session screen (built here, not in index.html)
let TS = null, STARTING = false, root = null, body = null, foot = null;
function ui() {
  if (root) return; root = document.createElement('div'); root.id = 'trs'; root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Translation: practice session');
  root.innerHTML = `<div class="sh"><button class="ibtn ghost" data-act="trQuit" aria-label="Close">${ic('x')}</button><div class="sbar"><i id="trprog"></i></div><span class="scount" id="trcount"></span><button class="ibtn stbtn" data-act="trStress" id="trStress" aria-label="слово · Stress marks" aria-pressed="true"><span lang="ru">сл<b>о</b>во</span></button><button class="ibtn ghost" data-act="trMenu" aria-label="Options">${ic('more')}</button></div><div class="sbody" id="trbody"></div><div class="sfoot" id="trfoot"></div>`;
  const sh = $('#sheet'); sh && sh.parentNode ? sh.parentNode.insertBefore(root, sh) : document.body.append(root); body = $('#trbody'); foot = $('#trfoot'); watchLayer(root);
  // Taps inside the session are handled here, so the app's own handler does not add its tap sound to the session's sounds.
  root.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (!el || el.disabled) return; const f = TR_ACT[el.dataset.act]; if (f) { e.stopPropagation(); f(el, e); } });
  root.addEventListener('input', e => { if (e.target.id === 'trin') grow(e.target); });
}
const grow = t => { t.style.height = 'auto'; t.style.height = Math.min(132, t.scrollHeight + 4) + 'px'; };      // the field grows with the answer, up to five lines
// The screen is sized to what the keyboard leaves free, so the answer field and its buttons stay above it.
function fit() { const vv = window.visualViewport; if (!vv || !root) return; if (!TS) { root.style.height = root.style.top = root.style.bottom = ''; return; } root.style.height = vv.height + 'px'; root.style.top = vv.offsetTop + 'px'; root.style.bottom = 'auto'; }
if (window.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); }
function openSes(extra) {
  ui(); stopSpeak(); TS = Object.assign({ pos: 0, cleared: 0, total: 0, right: 0, wrong: 0, combo: 0, best: 0, xp: 0, t0: Date.now(), last: Date.now(), missed: new Map(), wrongIds: new Set(), fin: false, opts: {} }, extra);
  root.style.height = root.style.top = root.style.bottom = ''; root.hidden = false; document.body.classList.add('in-session'); document.body.style.overflow = 'hidden'; $('#trStress').classList.toggle('on', !!S.stress); $('#trStress').setAttribute('aria-pressed', String(!!S.stress)); actx(); sfx('start'); fit();
}
// next: another round follows at once ("Again", "Missed only"). A streak earned in this one is then shown when that one ends:
// shown now, it would cover the new round and take the keys meant for its first answer.
function closeSes(next) {
  const s = TS; if (!s) return; stopSpeak(); if (s.firstToday) { const n = streak(); n && celebQ.unshift({ streak: n, freeze: grantFreeze(n) }); }
  TS = null; root.hidden = true; root.style.height = root.style.top = root.style.bottom = ''; document.body.classList.remove('in-session'); document.body.style.overflow = ''; body.innerHTML = ''; foot.innerHTML = ''; flush(); trHooks.refresh();
  if (s.opts.today) window.dispatchEvent(new CustomEvent('rc-closed',{detail:{today:true,kind:'translate',n:s.right+s.wrong,right:s.right}}));
  if (celebQ.length && !next) setTimeout(showCeleb, 300);
}
function head() { const s = TS; if (!s) return; $('#trprog').style.width = clamp(s.cleared / Math.max(1, s.total) * 100, 0, 100) + '%'; $('#trcount').textContent = s.cleared + '/' + s.total; }
// Count one answer: the round's score, and (unless Texts is kept apart from the cards) the day's goal, streak and XP, as a sentence drill does.
function tally(ok, xp) {
  const s = TS, now = Date.now(); if (ok) { s.right++; s.combo++; s.best = Math.max(s.best, s.combo); } else { s.wrong++; s.combo = 0; }
  const secs = Math.min(90, Math.round((now - s.last) / 1000)), d = today(); s.last = now; d[0]++; if (ok) d[1]++; d[2] += secs;
  if (S.labCount !== false) { const L = logDay(); if (L.n === 0) s.firstToday = true; L.n++; if (ok) L.c++; L.t += Math.min(60, secs); META.tot.n = (META.tot.n || 0) + 1; s.xp += addXP(xp); save(); }
}
function react(ok, el) { sfx(ok ? 'good' : 'wrong', TS ? TS.combo : 0); hap(ok ? 'light' : 'bad'); pulse(ok ? .6 : -.9); flash(ok ? 'good' : 'bad'); if (ok && el) sparkAt(el, 12); }
const kbd = () => `<div class="kbd">${['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбюё'].map(r => `<div>${[...r].map(k => `<button data-act="trKb" data-k="${k}">${k}</button>`).join('')}</div>`).join('')}<div><button data-act="trKb" data-k="-">-</button><button class="wide" data-act="trKb" data-k=" ">пробел</button><button class="wide" data-act="trKb" data-k="bs" aria-label="Delete">${ic('back')}</button></div></div>`;
function show() {
  const s = TS; s.go = null; head(); if (s.pos >= s.q.length) return finish();
  const x = s.q[s.pos], it = x.it, ru = x.dir === 'r', pad = !ru && S.kbd; s.cur = { x, done: false, at: Date.now() };
  body.innerHTML = `<div class="qcard trcard"><div class="qlabel">${esc(lname(x.n) + (x.sec[1] ? ' · ' + x.sec[1] : ''))}${x.again ? ' · once more' : x.due ? ' · back again' : ''}</div><div class="trq${ru ? ' ru' : ''}" id="trq">${ru ? ruH(it[2]) : esc(it[3])}</div>${!ru && it[7] ? `<div class="trnote">${esc(it[7])}</div>` : ''}
   <div class="trto">${ic('pencil')}${ru ? 'Type it in English' : 'Type it in Russian'}</div>${ru ? `<div class="cbtns"><button data-act="trSay" aria-label="Listen">${ic('speaker')}</button></div>` : ''}</div><div id="trfb" role="status" aria-live="polite"></div>`;
  foot.innerHTML = `<textarea class="tin trin${ru ? '' : ' ru'}" id="trin" rows="1" maxlength="400" lang="${ru ? 'en' : 'ru'}" ${TIN} enterkeyhint="done" aria-label="${ru ? 'Your translation into English' : 'Your translation into Russian'}" placeholder="${ru ? 'In English' : 'По-русски'}"${pad ? ' readonly inputmode="none"' : ''}></textarea>${pad ? kbd() : ''}<div class="frow"><button class="btn s" data-act="trSkip">I don’t know</button><button class="btn p" data-act="trCheck">Check</button></div>`;
  body.scrollTop = 0; if (!pad) try { $('#trin').focus({ preventScroll: true }); } catch (e) { }
  if (ru && S.autoSpeak) speak(it[2], { tts: true });
}
function mark(val, giveUp) {
  const s = TS, q = s && s.cur; if (!q || q.done || s.fin) return; const x = q.x, it = x.it, ru = x.dir === 'r', lang = langOf(x.dir), f = x.n + x.dir, key = f + ':' + x.id;
  val = String(val || '').replace(/\s+/g, ' ').trim();
  if (!giveUp && !words(lang, val).length) { try { $('#trin').focus(); } catch (e) { } return; }
  const res = giveUp ? { ok: false, best: '' } : judge(x, val), ok = q.ok = !!res.ok; q.done = true; q.val = val; q.gaveUp = !!giveUp; q.t1 = Date.now();
  markSeen(f, x.id); (TP.n[f] ??= [0, 0])[ok ? 0 : 1]++;
  q.prevDue = TP.due[key] ? TP.due[key].slice() : null; q.wasWrong = s.wrongIds.has(key);
  if (!ok) { s.wrongIds.add(key); s.missed.set(key, Object.assign({}, x, { you: giveUp ? '' : val })); TP.due[key] = [dn() + IVL[0], 0]; } else if (!q.wasWrong) schedRight(key);
  answerStep(s.opts.today, key, ok);
  tally(ok, ok ? 10 : 1); persist();
  const canon = ru ? it[3] : it[2], model = ru ? esc(it[3]) : ruH(it[2]), rc = ru ? '' : ' ru', same = (a, b) => words(lang, a).join(' ') === words(lang, b).join(' '), best = res.best || canon;
  let h;
  if (ok && res.exact) h = `<div class="res ok" id="trres"><b class="ru">${ruH(PRAISE[rnd(PRAISE.length)])}</b><span class="ans${rc}">${model}</span>${same(val, canon) ? '' : `<small>${res.mine ? 'You marked your wording as right earlier' : 'Your wording is accepted too'}: ${esc(val)}</small>`}</div>`;
  else if (ok) { const [ya, yb] = diffH(lang, val, best); h = `<div class="res al" id="trres"><b>Right, apart from ${res.typos > 1 ? 'slips of a letter' : 'a slip of a letter'}</b><span class="ans${rc}">${yb}</span><small>You wrote: ${ya}</small>${same(best, canon) ? '' : `<small>Model answer: ${model}</small>`}</div>`; }
  else if (giveUp) h = `<div class="res no" id="trres"><b>Here it is</b><span class="ans${rc}">${model}</span></div>`;
  else { const [ya, yb] = diffH(lang, val, best); h = `<div class="res no trno" id="trres"><b>Not quite</b><div class="trl"><small>You wrote</small><span class="tryou${rc}">${ya}</span></div><div class="trl"><small>Closest accepted answer</small><span class="ans${rc}">${yb}</span></div>${same(best, canon) ? '' : `<div class="trl"><small>Model answer</small><span class="${rc.trim()}">${model}</span></div>`}</div>`; }
  const also = alsoList(x, [canon, best, val]), n = sideOf(x).n, ws = wordCards(x.n, it[8]);
  if (also.length) h += `<details class="lrev tralso"${giveUp ? ' open' : ''}><summary><span>Also accepted${n > also.length + 2 ? `<small>${also.length} of ${countText(n)} wordings</small>` : ''}</span>${ic('down')}</summary><ul class="${rc.trim()}">${also.map(a => `<li>${ru ? esc(a) : ruH(a)}</li>`).join('')}</ul></details>`;
  h += '<div id="trrule"></div>';
  if (ws.length) h += `<div class="trw"><small>${ws.length > 1 ? 'Words of the lesson' : 'Word of the lesson'}</small><div class="trchips">${ws.map(c => `<button class="chip ru" data-act="card" data-id="${esc(c.id)}">${ruH(c.ru)}</button>`).join('')}</div></div>`;
  h += `<button class="chip lsay" data-act="trSay">${ic('speaker')}Hear the sentence</button>`;
  $('#trfb').innerHTML = h;
  // A sentence that was missed comes back once at the end of the round.
  const go = () => { if (TS !== s || s.cur !== q) return; s.go = null; if (!q.ok && !x.again) s.q.push(Object.assign({}, x, { again: true, due: false })); else s.cleared++; s.pos++; show(); };
  s.go = go; foot.innerHTML = `<div class="frow">${!ok && !giveUp ? '<button class="btn s" data-act="trOver">I was right</button>' : ''}<button class="btn p" data-act="trCont">Continue</button></div>`;
  try { $('[data-act=trCont]', foot).focus({ preventScroll: true }); } catch (e) { }
  requestAnimationFrame(() => { const r = $('#trres'); r && r.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
  react(ok, $('.trcard', body)); if (S.labSay) setTimeout(() => { if (TS === s && s.cur === q) speak(it[2], { force: true, tts: true }); }, S.sfx && S.sfxAnswer !== false ? 380 : 0);      // the sentence waits for the answer sound to ring out
  if (!ru && (S.trRule === 'always' || (S.trRule === 'wrong' && !ok))) ruleFor(x.n, x.sec[0]).then(r => { const e = $('#trrule'); if (r && e && TS === s && s.cur === q) e.innerHTML = `<div class="lrule"><b>${esc(r[0])}</b>${mixH(r[1])}</div>`; }).catch(() => { });
}
// "I was right": the answer counts as correct, and is kept so that the same answer is accepted for this sentence from now on.
function override() {
  const s = TS, q = s && s.cur; if (!q || !q.done || q.ok || q.gaveUp) return; q.ok = true; const x = q.x, f = x.n + x.dir, key = f + ':' + x.id, T = TP.n[f], d = today();
  if (T) { T[1] = Math.max(0, T[1] - 1); T[0]++; } d[1]++; s.wrong = Math.max(0, s.wrong - 1); s.right++;
  if (q.wasWrong) { if (q.prevDue) TP.due[key] = q.prevDue; }      // it was missed earlier in this round: that miss stands
  else { s.missed.delete(key); s.wrongIds.delete(key); if (q.prevDue) TP.due[key] = q.prevDue; else delete TP.due[key]; schedRight(key); }
  if (!q.wasWrong) { answerStep(s.opts.today,key,false,true); answerStep(s.opts.today,key,true); }
  addOk(x, q.val); if (S.labCount !== false) { logDay().c++; save(); } persist();
  const r = $('#trres'), ru = x.dir === 'e'; if (r) { r.className = 'res ok'; r.innerHTML = `<b>Counted as correct</b><span class="ans${ru ? ' ru' : ''}">${ru ? ruH(q.val) : esc(q.val)}</span><small>This answer will be accepted for this sentence from now on.</small><small>Model answer: ${ru ? ruH(x.it[2]) : esc(x.it[3])}</small>`; }      // the answer that now counts stays in view
  const o = $('[data-act=trOver]', foot); o && o.remove(); try { $('[data-act=trCont]', foot).focus({ preventScroll: true }); } catch (e) { } sfx('good'); hap('ok');      // the tapped button is gone: Continue takes the focus
}
const missRow = x => `<div class="phr open trmiss"><div class="ru">${ruH(x.it[2])}</div><button class="spk" data-act="trSay" data-say="${esc(x.it[2])}" aria-label="Listen">${ic('speaker')}</button><div class="en">${esc(x.it[3])}<small>${DSHORT[x.dir]}${x.you ? ' · you wrote: ' + esc(x.you) : ''}</small></div></div>`;
function finish() {
  const s = TS; if (!s || s.fin) return; s.fin = true; s.go = null; stopSpeak(); const tot = s.right + s.wrong, dur = (Date.now() - s.t0) / 1000, acc = tot ? Math.round(s.right / tot * 100) : 0, C = 2 * Math.PI * 62, miss = [...s.missed.values()];
  $('#trprog').style.width = '100%'; flush();
  body.innerHTML = `<div class="sum">${tot ? `<div class="sumring"><svg viewBox="0 0 150 150"><circle class="bg" cx="75" cy="75" r="62"/><circle class="fg" cx="75" cy="75" r="62" stroke-dasharray="${C}" stroke-dashoffset="${C}" id="trring"/></svg><b>${acc}%</b></div>` : ''}<h2>${!tot ? 'Round ended' : acc === 100 ? 'Flawless' : acc >= 85 ? 'Great work' : acc >= 60 ? 'Good effort' : 'Keep at it'}</h2><p>${tot} answer${tot === 1 ? '' : 's'} · ${fmtSec(dur)}</p>
  <div class="sgrid"><div><b>${s.right}</b><small>right</small></div><div><b>${s.best}</b><small>best run</small></div><div><b>+${s.xp}</b><small>XP earned</small></div></div>
  ${miss.length ? `<div class="missed"><h2 class="sec"><span>To go over again</span></h2><div class="grp">${miss.map(missRow).join('')}</div><p class="note">Each one comes back by itself: tomorrow, then after three days, then after seven, until you get it right.</p></div>` : ''}</div>`;
  body.scrollTop = 0; requestAnimationFrame(() => requestAnimationFrame(() => { const r = $('#trring'); if (r) r.style.strokeDashoffset = C * (1 - acc / 100); }));
  foot.innerHTML = s.opts.today ? `<button class="btn p full" data-act="trQuit">Back to Today</button>` : `<div class="frow" style="flex-wrap:wrap">${miss.length ? '<button class="btn s" data-act="trRedo">Missed only</button>' : ''}<button class="btn s" data-act="trQuit">Done</button><button class="btn p" data-act="trMore">Again</button></div>`;
  if (tot) { sfx('done'); hap('ok'); pulse(1); if (acc >= 80 && tot >= 5) confetti(acc === 100 ? 160 : 90); }
}
async function start0(o = {}) {
  fixSet(); await loadIndex();
  if (!IX.total) { toast(IX.ok ? 'No translation sentences yet' : 'Couldn’t load the sentences', IX.ok ? '' : 'Check the connection and try again', 'info'); sfx('err'); return; }
  let list;
  if (o.today) {
    const ls=o.lessons.filter(n=>IX.lessons[n]), left=remaining(o.today), all=pool(ls,true);
    list=left ? all.filter(x=>left.includes(x.n+'e:'+x.id)).map(x=>({...x,dir:'e'})) : draw(all, o.today.n, ['e']);
  } else list=plan(o);
  if (!list.length) { toast(o.due ? 'Nothing is due yet' : 'No sentences match these choices', o.due ? nextDue() : 'Choose other lessons, sections or difficulty', 'info'); sfx('err'); return; }
  const note = o.due ? '' : NOTE, q = await resolve(list);
  if (!q.length) { toast('Couldn’t load the sentences', 'Check the connection and try again', 'info'); sfx('err'); return; }
  if (o.today) {
    if (list.length !== q.length) { toast('Part of the lesson is unavailable', 'Reconnect to resume this step', 'info'); return; }
    beginStep(o.today, q.map(x=>x.n+'e:'+x.id));
  }
  closeSheets(); openSes({ q, total: q.length, opts: o }); if (note) setTimeout(() => toast('Second lap', note, 'repeat'), 700); show();
}
const start = async o => { if (STARTING || TS) return; STARTING = true; try { return await start0(o); } finally { STARTING = false; } };
export const translateToday = (today, lessons) => start({today, lessons});
export const trBusy = () => !!TS || STARTING;      // true while a translation session is on screen

// ---------------------------------------------------------------- the panels on the Study and Texts screens
const freshText = st => st.total ? `${fmtN(st.fresh)} of ${fmtN(st.total)} still new` : 'nothing matches the choices made';
export function trLabRow() {      // the Texts screen, after the sentence drills
  try {
    if (!ready()) return ''; fixSet(); const st = scopeStats(), due = dueKeys().length, C = 2 * Math.PI * 42, p = st.total ? 1 - st.fresh / st.total : 0;
    return `<section class="hero trhero lcard"><h2>Translation</h2><p class="sub">Type the whole sentence in the other language · ${freshText(st)}</p>
    <div class="cta"><button class="btn w" data-act="trGo"${st.sent ? '' : ' disabled'}>${ic('play', 'fill')}Start</button>${due ? `<button class="btn g" data-act="trGo" data-due="1">${ic('repeat')}${due} due</button>` : ''}<button class="btn g" data-act="trSetup" aria-label="Choose lessons and direction">${due ? ic('sliders') : 'Choose'}</button></div>
    <button class="lnk" data-act="trSetup">${esc(scopeText())} · ${dirText()} · ${S.trN} a round ${ic('next')}</button></section>`;
  } catch (e) { return ''; }
}
export function trHome() {      // the Study screen, after the practice modes
  try {
    if (!ready()) return ''; fixSet(); const st = scopeStats(), due = dueKeys().length;
    return `<h2 class="sec"><span>Translation</span><button data-act="trSetup">Options</button></h2><button class="panel deckrow" data-act="${st.sent ? 'trGo' : 'trSetup'}"><div><b>${esc(scopeText())}</b><small>${dirText()} · ${freshText(st)}${due ? ` · ${due} due again` : ''}</small></div>${ic('play', 'fill')}</button>`;
  } catch (e) { return ''; }
}

// ---------------------------------------------------------------- sheets
const segT = (k, l, d, opts) => `<div class="row col"><span>${l}${d ? `<small>${d}</small>` : ''}</span><div class="seg">${opts.map(o => `<button class="${S[k] === o[0] ? 'on' : ''}" data-act="trSet" data-k="${k}" data-v="${o[0]}"${typeof o[0] === 'number' ? ' data-num="1"' : ''}>${o[1]}</button>`).join('')}</div></div>`;
const typoRow = () => segT('typo', 'Forgive small typos', 'Off is strict. A different English course word always needs another try.', [['off', 'Never'], ['en', 'In English'], ['all', 'Always']]);
function progRow(n) {
  const L = IX.lessons[n];
  return `<div class="row col trprow"><span>${lname(n)} · ${esc(lessonName(n))}<small>${L.n} sentence${L.n > 1 ? 's' : ''} in ${L.secs.length} section${L.secs.length > 1 ? 's' : ''}</small></span>${DIRS.map(d => { const k = Math.min(L.n, seenOf(n + d).size), r = TP.n[n + d]; return `<div class="trbar"><small>${DSHORT[d]}</small><div class="bar"><i style="width:${k / L.n * 100}%"></i></div><em>${k}/${L.n}${r && r[0] + r[1] ? ' · ' + pct(r[0], r[0] + r[1]) + '%' : ''}</em></div>`; }).join('')}</div>`;
}
function setupSheet(upd) {
  fixSet(); const ls = scopeLessons(), st = scopeStats(), all = lessonsAll(), due = dueKeys().length, pk = secPicks(ls), nsec = ls.reduce((a, n) => a + IX.lessons[n].secs.length, 0), cur = S.cur, d = TP.day[dkey()];
  let chips = '';
  if (S.trScope === 'pick') {
    const mods = (D ? D.mods : []).map(m => [m[0], m[1].filter(n => IX.lessons[n])]), rest = all.filter(n => !mods.some(m => m[1].includes(n))); if (rest.length) mods.push(['Other lessons', rest]);
    mods.forEach((m, i) => { if (m[1].length) chips += `<div class="mod"><span>${esc(m[0])}</span><button data-act="trMod" data-ls="${m[1].join(',')}">${m[1].every(n => S.trL.includes(n)) ? 'Clear' : 'All'}</button></div><div class="trchips">${m[1].map(n => `<button class="chip${S.trL.includes(n) ? ' on' : ''}" data-act="trLes" data-n="${n}" aria-pressed="${S.trL.includes(n)}" aria-label="${lname(n)}">${lessonLabel(n)}</button>`).join('')}</div>`; });
    if (!S.trL.some(n => IX.lessons[n])) chips += `<p class="note">Nothing is picked yet, so ${esc(scopeText())} is used.</p>`;
  }
  const html = `<div id="trsetup">${sheetHead('Translation', 'Done')}
  <div class="panel trgo"><b>${esc(scopeText())}</b><small>${st.sent ? `${fmtN(st.sent)} sentence${st.sent > 1 ? 's' : ''}${S.trDir === 'mix' ? ', each in both directions' : ''} · ${freshText(st)}` : 'No sentences match these choices'}${d && d[0] ? ` · today ${d[0]} answered, ${pct(d[1], d[0])}% right` : ''}</small>
   <div class="frow"><button class="btn p" data-act="trGo"${st.sent ? '' : ' disabled'}>${ic('play', 'fill')}Start</button>${due ? `<button class="btn s" data-act="trGo" data-due="1">${ic('repeat')}${due} due again</button>` : ''}</div></div>
  <div class="mod">What to translate</div>
  <div class="grp">${segT('trDir', 'Direction', S.trDir === 'ru' ? 'You read Russian and type English' : S.trDir === 'en' ? 'You read English and type Russian' : 'Both ways, mixed in one round', [['ru', 'RU → EN'], ['en', 'EN → RU'], ['mix', 'Both']])}
   ${segT('trScope', 'Lessons', S.trScope === 'pick' ? 'Only the lessons you choose below' : S.trScope === 'upto' ? 'Everything up to your current lesson, mixed' : 'Follows the current lesson of your course', [['cur', cur >= THEM0 ? 'Unit T' + (cur - 100) : 'Lesson ' + cur], ['upto', 'Up to it'], ['pick', 'My pick']])}</div>${chips}
  <div class="grp" style="margin-top:12px"><button class="row" data-act="trSecs"><span>Sections<small>${pk ? `${pk.size} of ${nsec} picked` : `All ${nsec} grammar points and themes`}</small></span>${ic('next')}</button>
   <div class="row col"><span>Difficulty<small>1 short and simple · 2 a full sentence · 3 long or complex</small></span><div class="seg">${[1, 2, 3].map(x => `<button class="${S.trD.includes(x) ? 'on' : ''}" data-act="trDiff" data-d="${x}" aria-pressed="${S.trD.includes(x)}">${x}</button>`).join('')}</div></div>
   ${segT('trN', 'Sentences per round', '', [[5, '5'], [10, '10'], [20, '20'], [40, '40']])}${typoRow()}</div>
  <div class="mod">Progress by lesson</div><div class="grp">${ls.map(progRow).join('')}</div>
  <div class="mod"></div><div class="grp"><button class="row" data-act="trOks"><i class="lead">${ic('check')}</i><span>Answers I marked as right<small>${TP.ok.length ? `${TP.ok.length} kept on this device. Open the list to copy it` : 'None yet. Tap “I was right” when a correct answer is turned down'}</small></span>${ic('next')}</button>
   <button class="row danger" data-act="trWipe"><span>Reset translation progress<small>Sentences seen, the ones due back and the answers you marked as right</small></span>${ic('trash')}</button></div></div>`;
  upd ? sheetUpdate(html) : sheet(html, () => { if (!trBusy()) trHooks.refresh(); });
}
function secSheet(upd) {
  const ls = scopeLessons(), pk = secPicks(ls);
  const html = `<div id="trsecs">${sheetHead('Sections', 'Done')}<p class="note" style="margin:-6px 4px 12px">${pk ? 'Only the sections switched on are used.' : 'Every section is used. Switch some on to practice only those.'}</p>${pk ? '<div class="frow"><button class="btn s sm" style="flex:1" data-act="trSecAll">Use every section</button></div>' : ''}
  ${ls.map(n => { const L = IX.lessons[n], on = L.secs.every(sc => pk && pk.has(n + ':' + sc[0])); return `<div class="mod"><span>${lname(n)} · ${esc(lessonName(n))}</span><button data-act="trSecL" data-n="${n}">${on ? 'Clear' : 'All'}</button></div><div class="grp">${L.secs.map(sc => { const k = n + ':' + sc[0], is = !!pk && pk.has(k), tot = sc[3][0].length + sc[3][1].length + sc[3][2].length; return `<button class="row${is ? ' on' : ''}" data-act="trSec" data-k="${esc(k)}" role="switch" aria-checked="${is}"><span>${esc(sc[1])}<small>${esc(sc[2])}${sc[2] ? ' · ' : ''}${tot} sentence${tot > 1 ? 's' : ''}</small></span><i class="sw"></i></button>`; }).join('')}</div>`; }).join('')}</div>`;
  upd ? sheetUpdate(html) : sheet(html, null, { push: sheetOpen() });
}
// The answers marked as right, newest first, with a text copy of the list for whoever keeps the sentences.
const okText = () => TP.ok.slice().reverse().map(r => `${lname(r[0])} · ${DSHORT[r[1]]}\n  Sentence: ${r[4]}\n  Model:    ${r[5]}\n  Accepted: ${r[3]}`).join('\n\n');
function okSheet(upd) {
  const n = TP.ok.length;
  const html = `<div id="troks">${sheetHead('Answers I marked as right', '')}<p class="note" style="margin:-6px 4px 12px">${n ? 'Each of these is accepted for its sentence on this device. Copy the list to pass it on, so the sentences can be improved.' : 'When a correct answer is turned down, tap “I was right”. The answer is kept here and accepted from then on.'}</p>
  ${n ? `<div class="frow"><button class="btn p" data-act="trOkCopy">${ic('copy')}Copy the list</button></div><textarea class="inp" id="trokta" readonly hidden style="margin-top:10px;min-height:160px;font-size:16px;line-height:1.25">${esc(okText())}</textarea>
  <div class="grp" style="margin-top:12px">${TP.ok.map((r, i) => `<div class="row trok"><span><b${r[1] === 'e' ? ' class="ru"' : ''}>${esc(r[3])}</b><small>${lname(r[0])} · ${DSHORT[r[1]]} · ${esc(r[4])}</small><small>Model answer: ${esc(r[5])}</small></span><button class="ibtn ghost" data-act="trOkDel" data-i="${i}" aria-label="Forget this answer">${ic('trash')}</button></div>`).reverse().join('')}</div>` : ''}</div>`;
  upd ? sheetUpdate(html) : sheet(html, null, { push: sheetOpen() });
}
function menu() {
  if (!TS) return;
  sheet(`<div id="trmenu">${sheetHead('Options', 'Done')}<div class="grp">${typoRow()}${segT('trRule', 'Explain the grammar point', 'After an English → Russian sentence that practices one', [['always', 'Every time'], ['wrong', 'When I miss'], ['never', 'Never']])}${tog('labSay', 'Read each sentence aloud', 'After you answer')}${tog('stress', 'Stress marks', 'Mark the stressed vowel')}${tog('sfx', 'Sound effects')}${tog('haptics', 'Haptic taps')}</div><div class="mod"></div><div class="frow"><button class="btn s danger" data-act="trEnd">End this round</button></div></div>`, () => { const b = $('#trStress'); if (b) { b.classList.toggle('on', !!S.stress); b.setAttribute('aria-pressed', String(!!S.stress)); } });
}
// A sheet that was left for another one comes back as it was drawn: bring its numbers up to date.
window.addEventListener('rc-sheet-back', () => { if (IX && $('#spc #trsetup')) setupSheet(true); });
const redraw = () => { if ($('#spc #trsecs')) secSheet(true); else if ($('#spc #trsetup')) setupSheet(true); };

// ---------------------------------------------------------------- taps
Object.assign(TR_ACT, {
  trSetup() { fixSet(); loadIndex().then(ix => { if (!ix.total) { toast(ix.ok ? 'No translation sentences yet' : 'Couldn’t load the sentences', ix.ok ? '' : 'Check the connection and try again', 'info'); sfx('err'); return; } setupSheet(); }); },
  trGo(el) { return start({ due: !!(el && el.dataset.due) }); },
  trSet(el) { const k = el.dataset.k; if (!SET_OPT[k]) return; setS(k, el.dataset.num ? +el.dataset.v : el.dataset.v); fixSet(); $$('button', el.parentNode).forEach(b => b.classList.toggle('on', b === el)); sfx('seg'); hap(); redraw(); },
  trLes(el) { const n = +el.dataset.n, set = new Set(S.trL); set.has(n) ? set.delete(n) : set.add(n); setS('trL', [...set]); sfx(set.has(n) ? 'on' : 'off'); hap(); redraw(); },
  trMod(el) { const ls = el.dataset.ls.split(',').map(Number), set = new Set(S.trL), all = ls.every(n => set.has(n)); ls.forEach(n => all ? set.delete(n) : set.add(n)); setS('trL', [...set]); sfx('seg'); hap(); redraw(); },
  trDiff(el) { const d = +el.dataset.d, set = new Set(S.trD); set.has(d) ? set.delete(d) : set.add(d); if (!set.size) { sfx('err'); hap('bad'); return; } setS('trD', [1, 2, 3].filter(x => set.has(x))); sfx(set.has(d) ? 'on' : 'off'); hap(); redraw(); },      // one difficulty always stays in
  trSecs() { fixSet(); secSheet(); },
  trSec(el) { const k = el.dataset.k, set = new Set(S.trSec); set.has(k) ? set.delete(k) : set.add(k); setS('trSec', [...set]); sfx(set.has(k) ? 'on' : 'off'); hap(); redraw(); },
  trSecL(el) { const n = +el.dataset.n, ks = IX.lessons[n].secs.map(sc => n + ':' + sc[0]), set = new Set(S.trSec), all = ks.every(k => set.has(k)); ks.forEach(k => all ? set.delete(k) : set.add(k)); setS('trSec', [...set]); sfx('seg'); hap(); redraw(); },
  trSecAll() { const ls = scopeLessons(); setS('trSec', S.trSec.filter(k => !ls.includes(parseInt(k)))); sfx('seg'); hap(); redraw(); },
  trOks() { okSheet(); },
  trOkCopy() { const t = $('#trokta'), text = okText(), show = () => { if (t) { t.hidden = false; t.select(); } toast('Select all and copy', '', 'info'); }; try { navigator.clipboard.writeText(text).then(() => toast('Copied', TP.ok.length + ' answer' + (TP.ok.length > 1 ? 's' : ''), 'check'), show); } catch (e) { show(); } },
  trOkDel(el) { const i = +el.dataset.i; if (!TP.ok[i]) return; TP.ok.splice(i, 1); OKS = null; flush(); sfx('del'); hap(); okSheet(true); },
  // Two taps erase, and a quick double tap counts as one: the second must come after the warning could be read.
  trWipe(el) { const sm = el.querySelector('small'), at = +el.dataset.armed || 0; if (!at) { const was = sm.textContent; el.dataset.armed = Date.now(); sm.textContent = 'Tap again to erase it'; sfx('err'); hap('bad'); setTimeout(() => { delete el.dataset.armed; sm.textContent = was; }, 3500); return; } if (Date.now() - at < 600) return; trReset(); closeSheets(); toast('Translation progress reset', '', 'check'); trHooks.refresh(); },
  // in a round
  trCheck() { const i = $('#trin'); i && mark(i.value, false); },
  trSkip() { if (TS && TS.cur && Date.now() - TS.cur.at < 400) return; mark('', true); },      // a second tap meant for Continue must not give up the next sentence
  trCont() { const s = TS; if (s && s.go && !(Date.now() - s.cur.t1 < 350)) { const g = s.go; s.go = null; sfx('tap'); g(); } },      // the second tap of a double tap on Check or I don’t know must not skip the answer
  trOver() { override(); },
  trSay(el) { const t = (el && el.dataset.say) || (TS && TS.cur && TS.cur.x.it[2]); if (t) speak(t, { force: true, tts: true }); hap(); },
  trKb(el) { const inp = $('#trin'), k = el.dataset.k; if (!inp || !TS || !TS.cur || TS.cur.done) return; if (k === 'bs') { inp.value = inp.value.slice(0, -1); sfx('del'); } else if (inp.value.length < 400) { inp.value += k; sfx('key'); } grow(inp); hap(); },      // a value set by code fires no input event, so the field is grown here
  trStress() { setS('stress', !S.stress); document.body.classList.toggle('stress-on', !!S.stress); for (const id of ['#trStress', '#lStress', '#qStress']) { const b = $(id); if (b) { b.classList.toggle('on', !!S.stress); b.setAttribute('aria-pressed', String(!!S.stress)); } } sfx(S.stress ? 'on' : 'off'); hap(); },
  trMenu() { menu(); },
  trQuit() { const s = TS; if (!s) return; sfx('close'); if (!s.fin && s.right + s.wrong > 0) finish(); else closeSes(); },
  trEnd() { closeSheets(); TR_ACT.trQuit(); },
  trMore() { const s = TS; if (!s) return; closeSes(true); return start({}).then(() => { if (!TS && celebQ.length) setTimeout(showCeleb, 300); }); },      // no new round: the streak is shown now
  trRedo() { const s = TS; if (!s || !s.missed.size) return; const xs = shuffle([...s.missed.values()]).map(x => Object.assign({}, x, { again: false, due: false })); closeSes(true); openSes({ q: xs, total: xs.length, opts: { redo: true } }); show(); },
});
document.addEventListener('keydown', e => {
  const s = TS; if (!s || sheetOpen() || !$('#modal').hidden) return; const k = e.key;
  if (k === 'Escape') return TR_ACT.trQuit();
  if (k !== 'Enter') return;
  if (e.repeat) return e.preventDefault();      // a held key must not check an answer and skip past its feedback
  const b = e.target.closest && e.target.closest('button'); if (b && b.dataset.act !== 'trCont') return;      // a focused button does its own job
  if (s.go && !s.fin) { e.preventDefault(); return TR_ACT.trCont(); }
  if (e.target.id === 'trin') { e.preventDefault(); return TR_ACT.trCheck(); }      // Enter checks; it never starts a new line
});
// For tools/test/translate.test.mjs.
export const trTest = { store: () => TP, state: () => TS, index: loadIndex, flush, saneIndex, file, fixSet, pool, draw, plan, resolve, dueKeys, markSeen, schedRight, sideOf, judge, addOk, sane, dn, wordCards, scopeLessons, scopeText, secPicks, start, mark, override, diffH, IVL };
