// Evidence from answers, separate from the card's spaced repetition schedule.
// A row is [correct, attempts, last attempt, last miss, run, next practice, test hits, test attempts].
import { META, ST, save } from './store.js';
import { CARDS, byL } from './data.js';
import { norm, headword, DAYMS } from './util.js';

export const skills = { read:'Recognition', write:'Production', listen:'Listening', use:'Application' };
export const evidence = () => META.evidence ??= { cards:{}, topics:{}, pairs:{}, misses:[] };
const fresh = () => [0,0,0,0,0,0,0,0];
const update = (old, good, at, test) => {
  const row = old ? [...old] : fresh();
  row[0] += +good; row[1]++; row[2] = at;
  if (!good) row[3] = at;
  row[4] = good ? row[4]+1 : 0;
  row[5] = at + (good ? DAYMS * Math.min(30, 2 ** (row[4]-1)) : 600000);
  if (test) { row[6] += +good; row[7]++; }
  return row;
};
export function skillFor(s, c) {
  const q = s.cur || {};
  if (s.opts?.skill && (s.opts.skill!=='use' || q.kind==='case')) return s.opts.skill;
  if (s.mode==='contrast') return 'use';
  if (s.mode==='listen' || s.mode==='dictation' || q.sec==='listen') return 'listen';
  if (['spell','speak'].includes(s.mode)) return 'write';
  if (c.t!=='v' || ['gender','stress','cases','agree','past','pairs','cloze','build','numbers'].includes(s.mode)) return 'use';
  if (s.mode==='cards' || s.mode==='review') return s.ruSide==='back' ? 'write' : 'read';
  return q.ruAns && !q.opts ? 'write' : 'read';
}
export const lemmaCard = (n, lemma) => lemma && byL[n]?.find(c=>norm(headword(c.ru))===norm(lemma));
export const pairKey = (a,b) => JSON.stringify([a,b].sort());
export function track(c, skill, ok, {topic, test, other, you, expected, context} = {}) {
  const db = evidence(), id = c && CARDS[c.id] ? c.id : null, at = Date.now();
  const previous = { id, skill, topic, card:id && db.cards[id]?.[skill], group:topic && db.topics[topic] };
  if (id) {
    const row = db.cards[id] ??= {};
    row[skill] = update(row[skill],ok,at,test);
  }
  if (topic) db.topics[topic] = update(db.topics[topic],ok,at,test);
  if (!ok) {
    const entry = { at, id, skill, topic, you:String(you || '').slice(0,160), expected:String(expected || '').slice(0,160), context:String(context || '').slice(0,180) };
    previous.misses = db.misses;
    db.misses = [entry,...db.misses].slice(0,100);
    if (id && other && CARDS[other.id] && other.id!==id && c.t==='v' && other.t==='v') {
      const key=pairKey(id,other.id);
      previous.pair=key; previous.pairValue=db.pairs[key];
      db.pairs[key] = [(db.pairs[key]?.[0] || 0)+1,at];
    }
  }
  save();
  return previous;
}
export function undoTrack(p) {
  if (!p) return;
  const db=evidence();
  const restore=(obj,k,v)=>{ if (v) obj[k]=v; else delete obj[k]; };
  if (p.id && db.cards[p.id]) {
    restore(db.cards[p.id],p.skill,p.card);
    if (!Object.keys(db.cards[p.id]).length) delete db.cards[p.id];
  }
  if (p.topic) restore(db.topics,p.topic,p.group);
  if (p.pair) restore(db.pairs,p.pair,p.pairValue);
  if (p.misses) db.misses=p.misses;
  save();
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
  for (const [id,rows] of Object.entries(j.cards || {})) if (Object.hasOwn(CARDS,id)) mergeRows(db.cards[id]??={},rows);
  mergeRows(db.topics,j.topics);
  for (const [k,r] of Object.entries(j.pairs || {})) if (k.startsWith('[') && Array.isArray(r) && r.every(Number.isFinite) && r[0]>(db.pairs[k]?.[0]||0)) db.pairs[k]=r;
  if (Array.isArray(j.misses)) db.misses=[...new Map([...db.misses,...j.misses].filter(m=>Number.isFinite(m?.at)).map(m=>[m.at+'|'+m.id+'|'+m.topic+'|'+m.context,m])).values()].sort((a,b)=>b.at-a.at).slice(0,100);
}
