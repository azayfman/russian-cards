import { mergeGuide } from './guide-plan.js';
import { deferHandoff, ownsWriter } from './writer.js';
import { mergeTrials } from './trial-model.js';
import { dictionaryId } from './dictionary-ids.js';
// Backups and sync: checking a file before anything in it is used, merging it record by record, and the copy kept before a
// step that replaces or erases progress (so it can be undone). No screen code here: main.js and sync.js ask and report.
import { dkey, clone } from './util.js';
import { ST, S, META, DEF, save, flush, verifyProgress, saneToday, saneSet, saneMeta, saneCard, saneCustom, saneDeck, keysOf, clearLog, importLog, trimLog, readLog, resetMeta, plainCards, mergeExamDates, idbGet, idbSet, idbDel } from './store.js';
import { D, addCustom, unindexCustoms, dropCustoms, migrateIds } from './data.js';
import { resetCards } from './srs.js';
import { mergeEvidence } from './learning.js';
import { mergeStages } from './adaptive.js';
import { labImport, labReset, labExport, verifyTexts } from './lab.js';
import { trImport, trReset, trExport, verifyTranslation } from './translate.js';
import { orImport, orReset, orExport } from './orus.js';
import { iconImport, iconClear, iconExport } from './appicon.js';
import { THEMES } from './themes.js';

const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const num = x => typeof x === 'number' && isFinite(x);

// ----- reading a file
// { j } for a backup this app can use, or { error: 'json' | 'kind' | 'newer' }.
export function parseBackup(txt) {
  let j; try { j = typeof txt === 'string' ? JSON.parse(txt) : txt; } catch (e) { return { error: 'json' }; }
  if (!obj(j) || !obj(j.cards)) return { error: 'kind' };
  if (num(j.v) && j.v > 3) return { error: 'newer' };
  if (j.v !== 3 && j.v !== 2) return { error: 'kind' };
  return { j: cleanBackup(j) };
}
// Only what this app writes, each value of the kind it expects. Strings that reach the screen are checked here or escaped where drawn.
export function cleanBackup(j) {
  const now = Date.now(), m = obj(j.meta) ? j.meta : {}, o = { v: 3, cards: {}, custom: [], decks: [], del: [] };
  for (const id of keysOf(j.cards)) { if (id.length > 200 || (id.startsWith('o:') && !dictionaryId(id))) continue; const r = saneCard(clone(j.cards[id])); if (!r) continue; if (r.m > now) r.m = now; if (r.t > now) r.t = now; o.cards[id] = r; }
  o.set = obj(j.set) ? saneSet(j.set) : null;
  o.meta = saneMeta(m, false);
  if (obj(m.evidence)) o.evidence = m.evidence;      // learning.js mergeEvidence checks each row
  if (obj(m.stages)) o.stages = m.stages;            // adaptive.js mergeStages checks each row
  if (obj(m.td)) o.td = saneToday(m.td);
  for (const [group,clean] of [['custom',saneCustom],['decks',saneDeck]]) {
    const seen = new Set();
    for (const value of Array.isArray(j[group]) ? j[group] : []) {
      const item = clean(value);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      o[group].push(item);
    }
  }
  o.del = (Array.isArray(j.del) ? j.del : []).filter(x => typeof x === 'string' && /^u:/.test(x));
  o.exams = (o.set && o.set.exams) || saneSet({ exams: j.exams }).exams || {};
  if (Array.isArray(j.revlog)) o.revlog = j.revlog;   // store.js importLog checks each row
  for (const k of ['lab', 'tr', 'or']) if (obj(j[k])) o[k] = j[k];      // each module checks its own
  if (typeof j.icon === 'string' || j.icon === null) o.icon = j.icon;  // appicon.js accepts only a PNG data URL
  if (typeof j.exported === 'string' && !isNaN(Date.parse(j.exported))) o.exported = j.exported;
  return o;
}
// What a backup holds, and what this device holds, for the confirmation.
export function describe(j) {
  const cards = Object.values(j.cards || {}).filter(r => r.s > 0).length, days = Object.keys(j.meta?.log || {}).filter(k => j.meta.log[k].n > 0).length;
  return { cards, custom: (j.custom || []).length, days, reviews: Array.isArray(j.revlog) ? j.revlog.length : null, xp: j.meta?.xp || 0, exported: j.exported ? new Date(j.exported) : null };
}
export const describeHere = () => describe({ cards: ST.cards, custom: ST.custom, meta: META });
export const hasProgress = () => Object.values(ST.cards).some(r => r.s > 0 || r.no || r.ref || r.st) || ST.custom.length > 0 || !!META.trials?.length || !!META.replies?.length || META.xp > 0;

// ----- one card from two devices
const SCHED = ['s', 'd', 'i', 'e', 'r', 'l', 'p', 'S', 'D', 't', 'lg', 'le', 'rs'], NOTES = ['no', 'ref', 'st', 'fl', 'su'];
// How much a record's schedule counts, and when it was made. Reviews and resets are real ([2, time]); "mark as known" and a
// card moved by hand without a review are guesses ([1, time]); a record that only carries a note or a star has no schedule ([0]).
const weight = c => c.r > 0 ? [2, Math.max(c.t || c.m || 0, c.rs || 0)] : c.rs ? [2, c.rs] : c.s ? [1, c.t || c.m || 0] : [0, 0];
function schedFirst(a, b) {
  const x = weight(a), y = weight(b);
  if (x[0] !== y[0]) return x[0] > y[0];
  if (x[1] !== y[1]) return x[1] > y[1];
  if ((a.r || 0) !== (b.r || 0)) return (a.r || 0) > (b.r || 0);
  return (a.m || 0) >= (b.m || 0);
}
// The schedule comes whole from the record whose schedule counts more (a real review beats "mark as known" whatever the dates);
// each note, star, flag and suspension comes from the side that set it last (ft), so a note typed on one device and a review
// done on the other both survive. Records from before ft existed keep a note or flag that only one side has.
export function mergeCard(a, b) {
  const first = schedFirst(a, b) ? a : b, out = {};
  for (const k in first) if (!NOTES.includes(k) && k !== 'ft' && k !== 'm') out[k] = first[k];
  for (const k of SCHED) if (!(k in first)) delete out[k];
  const ft = {};
  for (const f of NOTES) {
    const fa = a.ft?.[f], fb = b.ft?.[f];
    let src;
    if (fa == null && fb == null) src = a[f] == null ? b : b[f] == null ? a : (a.m || 0) >= (b.m || 0) ? a : b;
    else src = (fa ?? (a[f] != null ? a.m || 0 : -1)) >= (fb ?? (b[f] != null ? b.m || 0 : -1)) ? a : b;
    if (src[f] != null) out[f] = src[f];
    const t = Math.max(fa ?? -1, fb ?? -1); if (t >= 0) ft[f] = t;
  }
  if (Object.keys(ft).length) out.ft = ft;
  out.m = Math.max(a.m || 0, b.m || 0);
  return out;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const when = c => weight(c)[1];

// ----- merging a whole backup or another device's state
// replace: this device ends up holding the backup and nothing else. Otherwise records are merged one by one.
// A "Reset all progress" on any device (META.resetAt) wins over everything older: older records, days and counters from a
// device that has not seen the reset are left out, and a reset seen for the first time is applied here too.
// Returns what changed, for the message.
// settings: also take the backup's settings (a merge onto a phone with no progress of its own yet).
export async function mergeInto(j, { replace = false, settings = false } = {}) {
  const out = { cards: 0, custom: 0, decks: 0, removed: 0, reset: false, history:true };
  const m = j.meta || {}, localReset = replace ? 0 : META.resetAt || 0, remoteReset = m.resetAt || 0;
  if (replace) {
    ST.cards = {}; unindexCustoms(new Set(ST.custom.map(u=>u.id))); ST.custom.length = 0; ST.decks.length = 0; ST.del = [];
    resetMeta(); Object.assign(META, clone(m)); out.history = await clearLog();
  } else if (remoteReset > localReset) { out.history = await resetHere(remoteReset); out.reset = true; }
  const R = Math.max(localReset, remoteReset), stale = !replace && remoteReset < R;      // stale: the other side has not seen the latest reset
  for (const id in j.cards) {
    let r = j.cards[id]; const l = ST.cards[id];
    if (stale && when(r) < R) { const x = { s: 0, m: r.m }; for (const f of NOTES) if (r[f] != null) x[f] = r[f]; if (r.ft) x.ft = r.ft; r = x; }      // keep its notes, not its old schedule
    const next = l ? mergeCard(l, r) : r;
    if (!l || !same(l, next)) { ST.cards[id] = next; out.cards++; }
  }
  if (!stale) mergeCounters(m, replace);
  else for (const k in m.log || {}) if (k >= dkey(R) && (!META.log[k] || m.log[k].n > META.log[k].n)) META.log[k] = m.log[k];
  if ((replace || settings) && j.set) {
    const set = j.set; for (const k in S) delete S[k]; Object.assign(S, clone(DEF), set); S.types = Object.assign({}, DEF.types, set.types); if (!(set.fcV >= 2)) plainCards(S);
    if (!THEMES.some(t => t.id === S.theme)) S.theme = DEF.theme;
    if (replace) S.lastBackup = j.exported ? Math.min(Date.now(), Date.parse(j.exported)) : Date.now();      // this device now holds what the file holds
  }
  if (!replace) mergeExamDates(j.exams, m.examUpdates);
  if (j.td && j.td.d === dkey() && (!META.td || META.td.d !== dkey() || (j.td.updated || 0) > (META.td.updated || 0))) META.td = j.td;
  // Own decks: every device numbers its first deck 1001, so a number taken here by a deck of another name gets the deck of
  // that name here, or a new number, and the incoming cards follow it.
  const deckMap = new Map();
  for (const d of j.decks || []) {
    const here = ST.decks.find(x => x.id === d.id), byName = ST.decks.find(x => x.name === d.name);
    if (here && here.name === d.name) continue;
    if (byName) { deckMap.set(d.id, byName.id); continue; }
    if (!here) { ST.decks.push({ ...d }); out.decks++; continue; }
    const id = Math.max(1000, ...ST.decks.map(x => x.id)) + 1; ST.decks.push({ id, name: d.name }); deckMap.set(d.id, id); out.decks++;
  }
  const del = new Set([...(ST.del || []), ...(j.del || [])]); ST.del = [...del];
  out.removed = dropCustoms(del);
  const existing = new Map(ST.custom.map(u => [u.id,u])), changed = new Set();
  for (const c of j.custom || []) {
    if (del.has(c.id)) continue;
    const u = { ...c, deck: deckMap.get(c.deck) ?? c.deck }, prev = existing.get(u.id);
    if (!prev) {
      ST.custom.push(u);
      existing.set(u.id,u);
      if (!replace && !S.lessons.includes(u.deck)) S.lessons.push(u.deck);
      changed.add(u.id);
      out.custom++;
    } else if ((u.modified || 0) > (prev.modified || 0)) {
      // Newer edits may clear an example. Missing fields must not reappear.
      delete prev.ex; delete prev.exEn;
      Object.assign(prev, u);
      changed.add(u.id);
    }
  }
  if (D) {
    unindexCustoms(changed);
    for (const id of changed) addCustom(existing.get(id));
  }
  if (j.revlog && !await importLog(j.revlog, stale ? R : 0)) out.history = false;
  if (replace) delete META.evidence;
  if (!stale) { mergeEvidence(j.evidence); mergeStages(j.stages); }
  if (!stale) {
    if (j.lab) labImport(j.lab, replace); else if (replace) labReset();
    if (j.tr) trImport(j.tr, replace); else if (replace) trReset();
  }
  if (j.or) orImport(j.or, replace); else if (replace) orReset();
  if (typeof j.icon === 'string') await iconImport(j.icon, !replace); else if (replace && j.icon === null) iconClear();      // the app icon travels with a backup; merging keeps an icon this device already has
  if (D) migrateIds();      // a backup or another device may hold progress under a card's old id
  save('both'); flush();
  return out;
}
// Counters cannot be split by device, so two devices' totals keep the larger (Sync says so); a whole backup brings its own.
function mergeCounters(m, replace) {
  for (const k of ['ach', 'log', 'best', 'tot', 'quests', 'frozen', 'seenTips', 'lessonTests']) if (!obj(META[k])) META[k] = {};
  if (replace) return;
  if (m.trials) META.trials=mergeTrials(META.trials,m.trials);
  if (m.replies) {
    const all=new Map();
    for (const r of [...META.replies||[],...m.replies]) {
      const key=r.at+'/'+r.n, a=all.get(key);
      if (!a || r.rated>a.rated || (a.rated<0 && (r.detail>a.detail || r.plays>a.plays))) all.set(key,r);
    }
    META.replies=[...all.values()].sort((a,b)=>b.at-a.at).slice(0,200);
  }
  if (m.guide) META.guide=mergeGuide(META.guide,m.guide);
  for (const [k,r] of Object.entries(m.pace||{})) if (r.at>(META.pace?.[k]?.at||0)) (META.pace??={})[k]=r;
  META.xp = Math.max(META.xp || 0, m.xp || 0);
  for (const k in m.ach || {}) META.ach[k] = Math.min(META.ach[k] || 9e15, m.ach[k]);
  for (const k in m.log || {}) { const a = META.log[k], b = m.log[k]; if (!a || b.n > (a.n || 0)) META.log[k] = b; }
  for (const k in m.best || {}) { const a = META.best[k], b = m.best[k]; META.best[k] = a == null ? b : /^m\d/.test(k) ? Math.min(a, b) : Math.max(a, b); }
  for (const k in m.tot || {}) { const a = META.tot[k], b = m.tot[k]; if (typeof b === 'number') META.tot[k] = Math.max(typeof a === 'number' ? a : 0, b); else META.tot[k] = Object.assign({}, b, obj(a) ? a : null); }
  Object.assign(META.frozen, m.frozen || {});
  for (const [id, test] of Object.entries(m.lessonTests || {})) { const prev = META.lessonTests[id]; META.lessonTests[id] = { ...(!prev || (test.at || 0) > (prev.at || 0) ? test : prev), best: Math.max(test.best, prev?.best || 0) }; }
  META.freezes = Math.max(META.freezes || 0, m.freezes || 0);
}
// Apply a reset of all progress made on another device: every schedule from before it goes, notes and stars stay.
async function resetHere(at) {
  const ids = Object.keys(ST.cards).filter(id => { const w = weight(ST.cards[id]); return w[0] > 0 && w[1] < at; });
  resetCards(ids); for (const id of ids) ST.cards[id].rs = at;      // the time of that reset, not now: reviews made there since must still win
  const keep = {}; for (const k in META.log) if (k >= dkey(at)) keep[k] = META.log[k];
  const exams = META.examUpdates; resetMeta(); META.log = keep; if (exams) META.examUpdates = exams; META.resetAt = at;
  const history = await trimLog(at); labReset(); trReset(); orReset();
  return history;
}

// ----- the copy kept before a destructive step
// Verification applies to progress on this device, never to an imported
// timestamp or another device's sync. It does not certify the media cache.
const RESTORE_KEY='rc-restore-checked';
export function lastRestore() {
  try {
    const r=JSON.parse(localStorage.getItem(RESTORE_KEY));
    return r && num(r.at) && r.at>0 && r.at<=Date.now() && Number.isInteger(r.cards) && r.cards>=0 ? r : null;
  } catch { return null; }
}
export function savedProgress(result) {
  return result?.history !== false && verifyProgress() && verifyTexts() && verifyTranslation();
}
export function checkRestore(replace=false, result) {
  try {
    // Rendering the restored day can initialize an empty activity log or
    // new daily goals. Include those changes before the independent read.
    save('both');
    if (!savedProgress(result)) return false;
    const detail={ at:Date.now(), cards:Object.keys(ST.cards).length, replace };
    localStorage.setItem(RESTORE_KEY,JSON.stringify(detail));
    return lastRestore()?.at===detail.at;
  } catch { return false; }
}
export async function fullState() {
  let revlog = null; try { revlog = await readLog(); } catch (e) { }      // null: it could not be read (main.js says so)
  return { ...ST, set:saneSet(ST.set), revlog, lab: labExport(), tr: trExport(), or: orExport(), icon: iconExport(), exported: new Date().toISOString() };
}
// Serialize writes to the one Undo slot. A dismissed confirmation must
// leave both the learner's progress and the previous recovery copy intact.
// A second import may open before a canceled IndexedDB write finishes.
let undoQueue = Promise.resolve();
export function keepUndo(label, data, current = () => true) {
  const release = deferHandoff();
  const write = async () => {
    if (!current() || !ownsWriter()) return false;
    data ??= await fullState();
    if (!current() || data.revlog === null) return false;
    const unavailable = {};
    const previous = await idbGet('undo', unavailable);
    if (!current() || !ownsWriter() || previous === unavailable) return false;
    const saved = await idbSet('undo', JSON.stringify({ label, at: Date.now(), data }));
    if (saved && !current() && ownsWriter()) {
      const restored = previous == null ? await idbDel('undo') : await idbSet('undo', previous);
      if (!restored) window.dispatchEvent(new Event('rc-storage-full'));
      return false;
    }
    return saved;
  };
  undoQueue = undoQueue.then(write).catch(() => false).finally(release);
  return undoQueue;
}
export async function readUndo() {
  try {
    await undoQueue;
    const u = JSON.parse(await idbGet('undo') || 'null');
    return obj(u) && obj(u.data) && num(u.at) ? u : null;
  } catch { return null; }
}
export async function undoLast(begin = () => true) {
  const u = await readUndo();
  if (!u) return null;
  const p = parseBackup(u.data);
  if (!p.j || !begin()) return null;
  u.result = await mergeInto(p.j, { replace: true });
  return u;
}
// "Reset all progress": schedules, counters, the review log and Texts progress go; notes, stars, flags and suspensions stay.
// The time is kept (META.resetAt) so that a sync does not bring the old progress back from another device.
export async function resetAllProgress() {
  const now = Date.now(); resetCards(Object.keys(ST.cards));
  resetMeta(); META.resetAt = now;
  const cleared = await clearLog();
  labReset(); trReset(); orReset(); save('both'); flush();
  return cleared && savedProgress();
}
