// Motivation: XP and ranks, the streak (with freezes), achievements and daily quests.
import { DAYMS, dstart, dkey, dk, dayAdd, rnd } from './util.js';
import { S, META, save, logDay, ST } from './store.js';
import { LESSONS, byL } from './data.js';
import { stat } from './srs.js';

export const RANKS = [['рядово́й', 'Private', 0], ['ефре́йтор', 'Private first class', 300], ['мла́дший сержа́нт', 'Junior sergeant', 700], ['сержа́нт', 'Sergeant', 1200], ['ста́рший сержа́нт', 'Senior sergeant', 2000], ['старшина́', 'Master sergeant', 3000],
  ['пра́порщик', 'Warrant officer', 4500], ['лейтена́нт', 'Lieutenant', 6500], ['ста́рший лейтена́нт', 'Senior lieutenant', 9000], ['капита́н', 'Captain', 12500], ['майо́р', 'Major', 17000], ['подполко́вник', 'Lieutenant colonel', 23000], ['полко́вник', 'Colonel', 31000],
  ['генера́л-майо́р', 'Major general', 42000], ['генера́л-лейтена́нт', 'Lieutenant general', 56000], ['генера́л-полко́вник', 'Colonel general', 74000], ['генера́л а́рмии', 'General of the army', 98000], ['ма́ршал', 'Marshal', 130000]];
export const rankOf = xp => { let i = 0; while (i < RANKS.length - 1 && xp >= RANKS[i + 1][2]) i++; return i; };
// Shoulder-board style insignia: chevrons for the enlisted ranks, small stars for officers, large for generals.
export function insignia(i) {
  const star = (cx, cy, r) => { let p = ''; for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, q = k % 2 ? r * .45 : r; p += (k ? 'L' : 'M') + (cx + q * Math.cos(a)).toFixed(1) + ' ' + (cy + q * Math.sin(a)).toFixed(1); } return p + 'z'; };
  let d = '', fill = false;
  if (i === 0) d = 'M14 34H50';
  else if (i <= 5) { const n = Math.min(i, 4); for (let k = 0; k < n; k++) { const y = 46 - n * 5 + k * 10; d += `M14 ${y}L32 ${y - 12}L50 ${y}`; } if (i === 5) d += 'M14 54H50'; }
  else if (i === 6) { d = star(24, 32, 7) + star(40, 32, 7); fill = true; }
  else if (i <= 9) { const n = i - 6; for (let k = 0; k < n; k++) d += star(32 + (k - (n - 1) / 2) * 15, 32, 7); fill = true; if (n === 1) d = star(32, 32, 8); }
  else if (i <= 12) { const n = i - 9; for (let k = 0; k < n; k++) d += star(32 + (k - (n - 1) / 2) * 17, 32, 9.5); fill = true; }
  else if (i <= 16) { const n = i - 12; for (let k = 0; k < n; k++) d += star(32 + (k - (n - 1) / 2) * 13.5, 32, n > 3 ? 7.5 : 10); fill = true; }
  else { d = star(32, 32, 22); fill = true; }
  return `<svg viewBox="0 0 64 64" ${fill ? 'style="fill:currentColor;stroke-width:1.5"' : ''}><path d="${d}"/></svg>`;
}
export const celebQ = [];
export function addXP(n) { if (!S.xp || !n) return 0; const b = rankOf(META.xp); META.xp += n; logDay().xp += n; const a = rankOf(META.xp); if (a > b) celebQ.push({ rank: a }); return n; }

// ----- streak
const active = k => { const L = META.log[k]; return !!L && (S.streakGoalOnly ? L.n >= S.goal : L.n > 0); };
const counts = k => active(k) || !!META.frozen[k];
// Spend freezes on missed days that sit between two active days (run when the app opens).
export function useFreezes() {
  if (!S.freeze) return 0; let used = 0; const t0 = dstart();
  // find the last active day before today
  let d = dayAdd(t0, -1), gap = [];
  for (let i = 0; i < 4; i++, d = dayAdd(d, -1)) { const k = dk(d); if (counts(k)) break; gap.push(k); if (i === 3) gap = null; }
  if (gap && gap.length && gap.length <= (META.freezes || 0) && Object.keys(META.log).some(k => active(k) && k < gap[gap.length - 1])) { for (const k of gap) { META.frozen[k] = 1; META.freezes--; used++; } save(); }
  return used;
}
export function streak() {
  let d = dstart(), n = 0; if (!counts(dk(d))) d = dayAdd(d, -1);
  while (counts(dk(d))) { if (active(dk(d))) n++; d = dayAdd(d, -1); }
  if (n > (META.best.streak || 0)) META.best.streak = n; return n;
}
export const studiedToday = () => active(dkey());
export function grantFreeze(st) { if (!S.freeze) return false; if (st > 0 && st % 7 === 0 && (META.freezes || 0) < 2 && META.lastFreezeDay !== dkey()) { META.freezes = (META.freezes || 0) + 1; META.lastFreezeDay = dkey(); save(); return true; } return false; }

// ----- achievements
export const ACH = [
  ['first', 'First step', 'Answer your first card', 'check', s => s.n >= 1], ['r100', 'Warming up', '100 answers', 'bolt', s => s.n >= 100], ['r1000', 'Thousand strong', '1,000 answers', 'bolt', s => s.n >= 1000], ['r5000', 'Machine', '5,000 answers', 'bolt', s => s.n >= 5000], ['r20000', 'Relentless', '20,000 answers', 'bolt', s => s.n >= 20000],
  ['s3', 'Three in a row', '3-day streak', 'flame', s => s.streak >= 3], ['s7', 'Full week', '7-day streak', 'flame', s => s.streak >= 7], ['s14', 'Fortnight', '14-day streak', 'flame', s => s.streak >= 14], ['s30', 'Iron habit', '30-day streak', 'flame', s => s.streak >= 30], ['s100', 'Centurion', '100-day streak', 'flame', s => s.streak >= 100], ['s365', 'A year of Russian', '365-day streak', 'flame', s => s.streak >= 365],
  ['l50', 'Getting started', 'Study 50 different cards', 'cards', s => s.seen >= 50], ['l300', 'Deep in', 'Study 300 different cards', 'cards', s => s.seen >= 300], ['l1000', 'Wide vocabulary', 'Study 1,000 different cards', 'cards', s => s.seen >= 1000], ['l2500', 'The whole course', 'Study 2,500 different cards', 'cards', s => s.seen >= 2500],
  ['m25', 'It sticks', 'Master 25 cards', 'star', s => s.mature >= 25], ['m200', 'Solid ground', 'Master 200 cards', 'star', s => s.mature >= 200], ['m800', 'Walking dictionary', 'Master 800 cards', 'star', s => s.mature >= 800], ['m2000', 'Polyglot', 'Master 2,000 cards', 'star', s => s.mature >= 2000],
  ['c10', 'On a roll', '10 correct in a row', 'flame', s => s.combo >= 10], ['c25', 'Unstoppable', '25 correct in a row', 'flame', s => s.combo >= 25], ['c50', 'Flawless', '50 correct in a row', 'flame', s => s.combo >= 50], ['c100', 'Untouchable', '100 correct in a row', 'flame', s => s.combo >= 100],
  ['perfect', 'Perfect round', 'Finish 10+ cards with no mistakes', 'trophy', s => s.perfect], ['goal', 'Goal met', 'Reach your daily goal', 'check', s => s.goalDays >= 1], ['goal7', 'Reliable', 'Reach your daily goal on 7 days', 'check', s => s.goalDays >= 7], ['goal30', 'Dependable', 'Reach your daily goal on 30 days', 'check', s => s.goalDays >= 30],
  ['typed100', 'Scribe', 'Type 100 correct answers', 'pencil', s => s.typed >= 100], ['typed1000', 'Chronicler', 'Type 1,000 correct answers', 'pencil', s => s.typed >= 1000], ['forms100', 'Conjugator', '100 correct verb forms', 'list', s => s.forms >= 100], ['forms1000', 'Grammarian', '1,000 correct verb forms', 'list', s => s.forms >= 1000],
  ['match', 'Quick hands', 'Clear a match board in under 30 s', 'grid', s => s.matchFast], ['blitz', 'Lightning', 'Score 25 in a blitz', 'bolt', s => s.blitz >= 25], ['blitz50', 'Thunderbolt', 'Score 50 in a blitz', 'bolt', s => s.blitz >= 50],
  ['lesson', 'Lesson cleared', 'Study every word of one lesson', 'clip', s => s.lessonSeen >= 1], ['lesson5', 'Five lessons', 'Study every word of five lessons', 'clip', s => s.lessonSeen >= 5], ['lessonM', 'Lesson mastered', 'Master every word of one lesson', 'trophy', s => s.lessonMature >= 1], ['lessonM10', 'Ten lessons mastered', 'Master every word of ten lessons', 'crown', s => s.lessonMature >= 10],
  ['test', 'Class test', 'Pass a lesson test with 80% or more', 'award', s => s.testsPassed >= 1], ['testA', 'Top marks', 'Score 100% on a lesson test', 'award', s => s.testsPerfect >= 1], ['test10', 'Examined', 'Pass 10 lesson tests', 'award', s => s.testsPassed >= 10],
  ['modes', 'Explorer', 'Try 10 different study modes', 'eye', s => s.modes >= 10], ['night', 'Night shift', 'Study after 10 pm', 'moon', s => s.night], ['early', 'Reveille', 'Study before 7 am', 'sun', s => s.early],
  ['quest', 'Orders received', 'Finish a daily quest', 'target', s => s.quests >= 1], ['quest50', 'Mission after mission', 'Finish 50 daily quests', 'target', s => s.quests >= 50], ['allq', 'Clean sweep', 'Finish all three quests in one day', 'shield', s => s.questDays >= 1],
  ['stress', 'Good ear', '50 correct in the stress trainer', 'music', s => s.stress >= 50], ['cases', 'Case closed', '100 correct case forms', 'puzzle', s => s.cases >= 100], ['numbers', 'Counting house', '100 correct numbers', 'hash', s => s.numbers >= 100], ['speak', 'Out loud', 'Record yourself 25 times', 'mic', s => s.spoken >= 25],
  ['themes', 'Curator', 'Try 10 painting themes', 'palette', s => s.themes >= 10], ['grammar', 'Reader', 'Read 10 grammar notes', 'book', s => s.grammar >= 10], ['own', 'In your own words', 'Add 10 cards of your own', 'plus', s => s.own >= 10], ['hour', 'An hour well spent', 'Study 60 minutes in one day', 'clock', s => s.maxMin >= 60],
];
export function achStats(full) {
  const T = META.tot, s = { n: T.n || 0, streak: streak(), combo: META.best.combo || 0, typed: T.typed || 0, forms: T.forms || 0, perfect: T.perfect, matchFast: T.matchFast, blitz: META.best.blitz || 0, night: T.night, early: T.early, modes: Object.keys(T.modes || {}).length,
    goalDays: 0, maxMin: 0, seen: -1, mature: -1, lessonSeen: T.lessonSeen || 0, lessonMature: T.lessonMature || 0, testsPassed: T.testsPassed || 0, testsPerfect: T.testsPerfect || 0, quests: T.quests || 0, questDays: T.questDays || 0, stress: T.stress || 0, cases: T.cases || 0, numbers: T.numbers || 0, spoken: T.spoken || 0,
    themes: Object.keys(T.themes || {}).length, grammar: Object.keys(T.grammar || {}).length, own: ST.custom.length };
  for (const L of Object.values(META.log)) { if (L.n >= S.goal) s.goalDays++; if ((L.t || 0) / 60 > s.maxMin) s.maxMin = (L.t || 0) / 60; }
  if (full) {
    let seen = 0, mat = 0; for (const id in ST.cards) { const c = ST.cards[id]; if (c.s && c.r > 0) { seen++; if (c.s === 2 && c.i >= S.matureIvl) mat++; } } s.seen = seen; s.mature = mat;
    let ls = 0, lm = 0; for (const n of LESSONS()) { const L = byL[n]; if (!L || !L.length) continue; let a = true, b = true; for (const c of L) { const k = stat(c.id); if (k === 'new' || !ST.cards[c.id].r) { a = b = false; break; } if (k !== 'mature') b = false; } if (a) ls++; if (b) lm++; }
    s.lessonSeen = T.lessonSeen = ls; s.lessonMature = T.lessonMature = lm;
  }
  return s;
}
export function checkAch(full) {
  const s = achStats(full), got = [];
  for (const a of ACH) { if (META.ach[a[0]]) continue; let ok = false; try { ok = !!a[4](s); } catch (e) { } if (ok && (s.seen >= 0 || !/^[lm]\d/.test(a[0]))) { META.ach[a[0]] = Date.now(); got.push(a); } }
  if (got.length) save(); return got;
}

// ----- daily quests
const QP = [
  ['answers', n => `Answer ${n} cards`, [20, 30, 40, 60], 'cards'], ['row', n => `Get ${n} right in a row`, [8, 10, 15], 'flame'], ['new', n => `Learn ${n} new cards`, [5, 10, 15], 'plus'], ['minutes', n => `Study for ${n} minutes`, [5, 10, 15], 'clock'],
  ['typed', n => `Type ${n} correct answers`, [8, 12, 20], 'pencil'], ['listen', n => `Answer ${n} listening questions`, [8, 12], 'ear'], ['accuracy', () => 'Finish a session of 10+ at 90% or better', [1], 'target'], ['review', () => 'Clear every review that is due', [1], 'check'],
  ['drill', n => `Finish ${n} trainer round${n > 1 ? 's' : ''}`, [1, 2], 'puzzle'], ['match', () => 'Clear a match board', [1], 'grid'], ['forms', n => `Get ${n} verb forms right`, [8, 12], 'list'], ['mature', n => `Master ${n} card${n > 1 ? 's' : ''}`, [1, 3], 'star'],
];
function seedRand(seed) { let x = 0; for (const ch of seed) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }
export function todayQuests() {
  const k = dkey(); let q = META.quests[k];
  if (!q) {
    const r = seedRand(k + 'q'), pool = QP.slice(), ids = [];
    while (ids.length < 3 && pool.length) { const i = Math.floor(r() * pool.length), [id, , opts] = pool.splice(i, 1)[0]; ids.push([id, opts[Math.floor(r() * opts.length)]]); }
    q = META.quests[k] = { ids, prog: {}, done: {} };
    for (const old of Object.keys(META.quests)) if (old < dk(dayAdd(dstart(), -14))) delete META.quests[old];
  }
  return q.ids.map(([id, goal]) => { const d = QP.find(x => x[0] === id); return { id, goal, label: d[1](goal), icon: d[3], prog: Math.min(goal, q.prog[id] || 0), done: !!q.done[id] }; });
}
// Report progress toward quests. kind is a quest id; n adds to it (or sets it when abs is true). Returns the quests just finished.
export function questEvent(kind, n = 1, abs = false) {
  if (!S.quests) return []; const k = dkey(); todayQuests(); const q = META.quests[k], fin = [];
  for (const [id, goal] of q.ids) {
    if (id !== kind || q.done[id]) continue; q.prog[id] = abs ? Math.max(q.prog[id] || 0, n) : (q.prog[id] || 0) + n;
    if (q.prog[id] >= goal) { q.done[id] = 1; META.tot.quests = (META.tot.quests || 0) + 1; addXP(30); fin.push(QP.find(x => x[0] === id)[1](goal)); if (q.ids.every(x => q.done[x[0]])) { META.tot.questDays = (META.tot.questDays || 0) + 1; addXP(40); fin.push('All three quests'); } }
  }
  if (fin.length) save(); return fin;
}
