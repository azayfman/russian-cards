import { cardVersion } from './data.js';
// Evidence from answers, separate from the card's spaced repetition schedule.
// A row is [correct, attempts, last attempt, last miss, run, next practice, test hits, test attempts].
import { META, ST, save } from './store.js';
import { CARDS, byL, progressId } from './data.js';
import { norm, headword, dayAdd, dkey } from './util.js';

export const skills = { read:'Recognition', write:'Production', listen:'Listening', use:'Application' };
export function evidence() {
  const db = META.evidence ??= {};
  // A partial local save may have intact topics and a missing row table.
  for (const k of ['cards','topics','pairs']) {
    if (!db[k] || typeof db[k] !== 'object' || Array.isArray(db[k])) db[k] = {};
  }
  if (!Array.isArray(db.misses)) db.misses = [];
  return db;
}
const fresh = () => [0,0,0,0,0,0,0,0];
// The run that clears a weakness counts spaced successes only: one once the row is due (10 minutes after a miss, then a study day, two, four later),
// so three right answers within minutes no longer clear a word. weak: an answer that shows little counts as an attempt, never toward the run.
// Past the three that clear it the gaps keep doubling (8, 16, 32, 64 days, then 120 at most): the rows are a light schedule per skill
// (coach.js productionWords brings words back to be typed with them).
const update = (old, good, at, test, weak) => {
  const row = old ? [...old] : fresh(), counts = good && !weak && (!old || old[5] <= at);
  row[0] += +good; row[1]++; row[2] = at;
  if (!good) { row[3] = at; row[4] = 0; row[5] = at + 600000; }
  else if (counts) { row[4]++; row[5] = dayAdd(at, Math.min(row[4] > 5 ? 120 : 30, 2 ** (row[4]-1))); }
  if (test) { row[6] += +good; row[7]++; }
  return row;
};
// A 50/50 Blitz tap and a Match pair that elimination can find. Their right answers leave the word's skill row as it was (a guess is no
// evidence of recognition), and their slips are no word pair; a miss still counts.
const WEAK = new Set(['Blitz','Match']);
// A recording or cursive model is compared by the learner. Reading
// handwriting (script) is a separate, automatically checked task.
export const selfRatedDrill = mode => mode==='speak' || mode==='scriptw';
// Which skill an answer shows about the word. null: the answer is about its trainer only.
// Those stay under their trainer's topic (Weak spots) and in Recent misses, not in the word's skill rows.
export function skillFor(s, c) {
  if (selfRatedDrill(s.mode)) return null;
  const q = s.cur || {};
  if (s.opts?.skill && (s.opts.skill!=='use' || q.kind==='case')) return s.opts.skill;
  if (s.mode==='contrast') return 'use';
  if (['stress','gender','spell','build','dictation','alphabet'].includes(s.mode)) return null;
  if (s.mode==='listen' || q.sec==='listen') return 'listen';
  if (c.t!=='v' || ['cases','agree','past','pairs','cloze','numbers'].includes(s.mode)) return 'use';
  // A flip the learner grades shows recognition, whichever side is in front; only a typed and checked Russian answer shows production.
  if (s.mode==='cards' || s.mode==='review') return s.ruSide==='back' && s.typedRes ? 'write' : 'read';
  return q.ruAns && !q.opts ? 'write' : 'read';
}
// The card for a sentence's base form: the item's own lesson first, then the nearest earlier lesson, then the nearest later one.
let LEM = null, LEMN = -1;
export function lemmaCard(n, lemma) {
  if (!lemma) return null;
  const key = norm(lemma), own = byL[n]?.find(c=>norm(headword(c.ru))===key); if (own) return own;
  const size = cardVersion;
  if (!LEM || LEMN !== size) { LEM = new Map(); LEMN = size; for (const list of Object.values(byL)) for (const c of list) if (c.ru) { const k = norm(headword(c.ru)); LEM.has(k) ? LEM.get(k).push(c) : LEM.set(k,[c]); } }
  const far = c => c.n <= n ? n - c.n : 1000 + c.n - n;
  return (LEM.get(key) || []).filter(c=>CARDS[c.id]).sort((a,b)=>far(a)-far(b))[0] || null;
}
export const pairKey = (a,b) => JSON.stringify([a,b].sort());
// A word pair is [mix-ups, last mix-up, clean run, next practice]. Three spaced clean answers in a pair round retire it; a new mix-up brings it back.
// One-off slips fade after 30 days, and the store keeps at most 200 pairs.
function prunePairs(pairs, at) {
  for (const [k,r] of Object.entries(pairs)) if (r[0] < 2 && at - r[1] > 30*864e5) delete pairs[k];
  const keys = Object.keys(pairs); if (keys.length <= 200) return;
  keys.sort((a,b)=>pairs[b][0]-pairs[a][0] || pairs[b][1]-pairs[a][1]).slice(200).forEach(k=>delete pairs[k]);
}
// The eight-field scheduling row remains compatible with old clients.
// Extra counts start when first observed. Never infer how older answers
// were obtained. [initial independent result (-1 if unknown), independent
// hits, independent tries, assisted, retries, self-ratings, last update,
// earlier hits, earlier attempts].
function countAttempt(db, previous, id, skill, at, ok, assisted, retry, self) {
  const stats = (db.attempts ??= {})[id] ??= {};
  previous.attempt = {old: stats[skill]};
  const r = stats[skill] ? [...stats[skill]] : [-1,0,0,0,0,0,0,previous.card?.[0]||0,previous.card?.[1]||0];
  if (retry) r[4]++;
  else if (self) r[5]++;
  else if (assisted) r[3]++;
  else {
    if (!previous.card) r[0] = +ok;
    r[1] += +ok;
    r[2]++;
  }
  r[6] = at;
  stats[skill] = r;
}

export function track(c, skill, ok, {topic, test, other, you, expected, context, aided=false, retry=false, self=false} = {}) {
  const db = evidence(), id = c && CARDS[c.id] ? c.id : null, at = Date.now(), weak = WEAK.has(context);
  const assisted = aided || retry || self || weak;
  const previous = { id:skill ? id : null, skill, topic, card:skill && id && db.cards[id]?.[skill], group:topic && db.topics[topic] };
  if (id && skill && !(weak && ok)) {
    const row = db.cards[id] ??= {};
    const last=row[skill]?.[2];
    countAttempt(db, previous, id, skill, at, ok, assisted, retry, self);
    if (!assisted && last && at-last >= 18*3600e3 && dkey(last)!==dkey(at)) {
      const delayed = (db.delayed ??= {})[id] ??= {};
      const old=delayed[skill];
      previous.delay={old};
      delayed[skill]=[(old?.[0]||0)+Number(ok),(old?.[1]||0)+1,at];
    }
    row[skill] = update(row[skill],ok,at,test,assisted);
  }
  if (topic) db.topics[topic] = update(db.topics[topic],ok,at,test,weak);
  const pair = id && other && !weak && CARDS[other.id] && other.id!==id && c.t==='v' && other.t==='v' ? pairKey(id,other.id) : null;
  if (!ok) {
    const entry = { at, id, skill, topic, you:String(you || '').slice(0,160), expected:String(expected || '').slice(0,160), context:String(context || '').slice(0,180) };
    previous.misses = db.misses;
    db.misses = [entry,...db.misses].slice(0,100);
    // The words missed under each trainer topic, newest first, so a weak-spot round finds them after the shared log has moved on.
    // Grammar points and Texts questions reopen their own drills and need no list, which keeps this small.
    if (id && topic && !/^(grammar|text|ear)\|/.test(topic)) { const t = db.tids ??= {}; previous.tids = [topic,t[topic]]; t[topic] = [id,...(t[topic] || []).filter(x=>x!==id)].slice(0,15); }
    if (pair) {
      previous.pair=pair; previous.pairValue=db.pairs[pair];
      db.pairs[pair] = [(db.pairs[pair]?.[0] || 0)+1,at,0,at+600000];
      prunePairs(db.pairs,at);
    }
  } else if (id && topic && db.tids?.[topic]?.includes(id)) {
    // Right once since: no longer a miss that the trainer's next round starts with (session.js startSession).
    const t = db.tids; previous.tids = [topic,t[topic]]; t[topic] = t[topic].filter(x=>x!==id); if (!t[topic].length) delete t[topic];
  }
  if (ok && pair && db.pairs[pair] && !assisted && (db.pairs[pair][3] || 0) <= at) {
    const r = db.pairs[pair], run = (r[2] || 0)+1;
    previous.pair=pair; previous.pairValue=r;
    if (run >= 3) delete db.pairs[pair]; else db.pairs[pair] = [r[0],r[1],run,dayAdd(at,2 ** (run-1))];
  }
  save('skill',previous.id);
  return previous;
}
// 'Not a mix-up': a pair the learner dismisses is dropped (a slip of the thumb, two words that both fit). A new mix-up brings it back.
export function forgetPair(key) { const db = evidence(); if (!db.pairs[key]) return false; delete db.pairs[key]; save(); return true; }
export function undoTrack(p) {
  if (!p) return;
  const db=evidence();
  const restore=(obj,k,v)=>{ if (v) obj[k]=v; else delete obj[k]; };
  if (p.id && db.cards[p.id]) {
    restore(db.cards[p.id],p.skill,p.card);
    if (!Object.keys(db.cards[p.id]).length) delete db.cards[p.id];
  }
  if (p.attempt && db.attempts?.[p.id]) {
    restore(db.attempts[p.id],p.skill,p.attempt.old);
    if (!Object.keys(db.attempts[p.id]).length) delete db.attempts[p.id];
    if (!Object.keys(db.attempts).length) delete db.attempts;
  }
  if (p.delay && db.delayed?.[p.id]) {
    restore(db.delayed[p.id],p.skill,p.delay.old);
    if (!Object.keys(db.delayed[p.id]).length) delete db.delayed[p.id];
    if (!Object.keys(db.delayed).length) delete db.delayed;
  }
  if (p.topic) restore(db.topics,p.topic,p.group);
  if (p.pair) restore(db.pairs,p.pair,p.pairValue);
  if (p.tids) restore(db.tids ??= {},p.tids[0],p.tids[1]);
  if (p.misses) db.misses=p.misses;
  save('skill',p.id);
}
// Aggregate only the supplied cards. Dates are the last measured
// attempt for this skill, never the time its panel was opened.
export function skillCoverage(cards, key, db=evidence()) {
  const c = {words:0, tried:0, today:0, last:0, first:0, firstHits:0,
    independent:0, hits:0, helped:0, retries:0, self:0, earlier:0,
    delayed:0, delayedHits:0, delayedAt:0};
  const day = dkey();
  for (const {id} of cards) {
    if (ST.cards[id]?.su) continue;
    c.words++;
    const row = db.cards[id]?.[key];
    if (!row?.[1]) continue;
    c.tried++;
    c.last = Math.max(c.last, row[2]);
    if (dkey(row[2]) === day) c.today++;
    const stats = db.attempts?.[id]?.[key], delay = db.delayed?.[id]?.[key];
    if (stats) {
      const [first, hits, independent, helped, retries, self] = stats;
      if (first >= 0) { c.first++; c.firstHits += first; }
      c.hits += hits; c.independent += independent; c.helped += helped;
      c.retries += retries; c.self += self;
      c.earlier += Math.max(0, row[1] - independent - helped - retries - self);
    } else c.earlier += row[1];
    if (delay) {
      c.delayedHits += delay[0]; c.delayed += delay[1];
      c.delayedAt = Math.max(c.delayedAt, delay[2]);
    }
  }
  return c;
}

// Retain earlier skill evidence. Exclude new retries, hints and self-ratings
// when weighting the measured skill portion of the preparation estimate.
export function measuredSkill(db, id, key) {
  const row = db.cards[id]?.[key];
  if (!row?.[1]) return 0;
  const stats = db.attempts?.[id]?.[key];
  if (!stats) return score(row);
  const [,hits, independent,,,,,olderHits,older] = stats;
  return independent + older ? (hits + olderHits) / (independent + older) : 0;
}
export const score = r => r?.[1] ? r[0]/r[1] : 0;
export function skillSummary(cards, skill) {
  const rows=cards.map(c=>evidence().cards[c.id]?.[skill]).filter(Boolean);
  return rows.reduce(([a,b],r)=>[a+r[0],b+r[1]],[0,0]);
}
export function weaknesses(skill, cards, dueOnly=false) {
  const db=evidence().cards, now=Date.now();
  const rank = c => { const r=db[c.id][skill]; return (r[5]>now ? 2 : 0)+score(r); };
  return cards.filter(c=>{
    const r=db[c.id]?.[skill];
    return !ST.cards[c.id]?.su && r && r[3] && r[4]<3 && (!dueOnly || r[5]<=now);
  }).sort((a,b)=>rank(a)-rank(b) || db[b.id][skill][3]-db[a.id][skill][3]);
}
export function mergeEvidence(j) {
  if (!j || typeof j!=='object') return;
  const db=evidence();
  const mergeRows=(out, rows) => {
    for (const [key,r] of Object.entries(rows || {})) {
      if (key in Object.prototype || !Array.isArray(r) || r.length!==8 || !r.every(Number.isFinite)) continue;
      if (!out[key] || r[2]>out[key][2]) out[key]=r;
    }
  };
  for (const [id,rows] of Object.entries(j.cards || {})) {
    const key = progressId(id);
    if (!key || !rows || typeof rows !== 'object') continue;
    const clean = {};
    for (const skill of Object.keys(skills)) if (Object.hasOwn(rows,skill)) clean[skill] = rows[skill];
    const into = db.cards[key] || {};
    mergeRows(into,clean);
    if (Object.keys(into).length) db.cards[key] = into;
  }
  for (const [table,size,time] of [['delayed',3,2], ['attempts',9,6]]) {
    for (const [id,rows] of Object.entries(j[table] || {})) {
      const key = progressId(id);
      if (!key || !db.cards[key]) continue;
      for (const [skill,r] of Object.entries(rows || {})) {
        if (!Object.hasOwn(skills,skill) || !db.cards[key][skill] ||
            !Array.isArray(r) || r.length !== size || !r.every(Number.isSafeInteger) ||
            r.slice(1).some(n => n < 0)) continue;
        if (table === 'delayed' ? r[0] < 0 || r[0] > r[1] || !r[1] :
            ![-1,0,1].includes(r[0]) || r[1] > r[2] || (r[0] >= 0 && !r[2]) || r[7] > r[8]) continue;
        const target = (db[table] ??= {})[key] ??= {};
        if (!target[skill] || target[skill][time] < r[time]) target[skill] = r;
      }
    }
  }
  mergeRows(db.topics,j.topics);
  for (const [k,r] of Object.entries(j.pairs || {})) {
    if (!k.startsWith('[') || !Array.isArray(r) || r.length!==4 || !r.every(Number.isFinite)) continue;
    let ids; try { ids=JSON.parse(k); } catch { continue; }
    if (!Array.isArray(ids) || ids.length!==2 || !ids.every(progressId)) continue;
    const key = pairKey(...ids.map(progressId));
    if (!db.pairs[key] || r[1]>db.pairs[key][1]) db.pairs[key]=r;
  }
  for (const [k,ids] of Object.entries(j.tids || {})) if (!(k in Object.prototype) && Array.isArray(ids)) { const t = db.tids ??= {}; t[k] = [...new Set([...(t[k] || []),...ids.map(progressId).filter(Boolean)])].slice(0,15); }
  if (Array.isArray(j.misses)) db.misses=[...new Map([...db.misses,...j.misses].filter(m=>Number.isFinite(m?.at) && (m.id == null || !!progressId(m.id))).map(m=>m.id ? {...m, id:progressId(m.id)} : m).map(m=>[m.at+'|'+m.id+'|'+m.topic+'|'+m.context,m])).values()].sort((a,b)=>b.at-a.at).slice(0,100);
}
