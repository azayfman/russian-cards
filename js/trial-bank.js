// Build comparisons from the same lesson links used by translation practice.
import { byL, REV, CARDS, progressId, reference } from './data.js';
import { META, ST } from './store.js';
import { hooks } from './session.js';
import { prepSentences } from './drills.js';
import { plain, shuffle } from './util.js';
import { trExport } from './translate.js';
import { design } from './trial-model.js';

const files=new Map();
async function material(n) {
  if (!files.has(n)) files.set(n,reference('data/tr/t'+n+'.json').then(j=>{
    if (!Array.isArray(j?.items)) {
      files.delete(n);
      throw Error('Course prompt unavailable');
    }
    return j;
  }));
  return files.get(n);
}
export function seenPrompts() {
  const seen=new Set();
  for (const [group,ids] of Object.entries(trExport().seen)) {
    for (let i=0;i+4<=ids.length;i+=4) seen.add(parseInt(group)+':'+ids.slice(i,i+4));
  }
  return seen;
}
export function subsequentPractice(item,started) {
  const id=progressId(item.id);
  return ST.cards[id]?.t>started ||
    Object.values(META.evidence?.cards?.[id]||{}).some(r=>r[2]>started);
}
export async function trialBank(n,extra=0) {
  const lessons=[...new Set([...(REV(n)||[n]),...(extra?REV(extra)||[extra]:[])])]
    .filter(k=>Object.hasOwn(byL,k));
  if (!lessons.length) throw Error('Select a course lesson');
  const [texts]=await Promise.all([Promise.all(lessons.map(material)),prepSentences()]);
  const prompts=new Map(), candidates=[], examples=new Map(), words=new Set();
  for (const k of lessons) for (const c of byL[k]) {
    const ex=hooks.exampleFor(c);
    if (ex?.[0]) examples.set(c.id,ex);
  }
  const covered=new Set([...examples.values()].flatMap(ex=>[plain(ex[0]),plain(ex[1]||'')]));
  const seen=seenPrompts();
  for (const t of META.trials||[]) for (const x of t.items) {
    seen.add(x.early); seen.add(x.late);
  }
  // Two rows or two lessons may reuse a sentence under different IDs.
  for (const {n:k,items} of texts) for (const row of items) {
    if (seen.has(k+':'+row[0])) { covered.add(plain(row[2])); covered.add(plain(row[3])); }
  }
  for (const {n:k,items} of texts) {
    const linked=new Map();
    for (const row of items) {
      const key=k+':'+row[0];
      prompts.set(key,row);
      const ru=plain(row[2]), en=plain(row[3]);
      if (!row[8]?.length || covered.has(ru) || covered.has(en)) continue;
      covered.add(ru); covered.add(en);
      for (const link of row[8]||[]) {
        const [lesson,index]=String(link).includes('.')?String(link).split('.'):[k,link];
        if (+lesson!==k) continue;
        if (!linked.has(+index)) linked.set(+index,[]);
        linked.get(+index).push(key);
      }
    }
    for (const [i,c] of byL[k].entries()) {
      const s=ST.cards[c.id], cues=linked.get(i);
      if (!cues || s?.su || !examples.has(c.id) || words.has(c.key)) continue;
      words.add(c.key);
      const familiarity=s?.s===2 && !s.r ? 3 : s?.s===2 ? 2 :
        s?.s || META.evidence?.cards?.[c.id] ? 1 : 0;
      const difficulty=plain(c.ru).replace(/\(.*?\)/g,'').trim().length+
        Math.min(10,s?.l||0)+Number(c.k===1)*2;
      candidates.push({id:c.id,pos:c.pos||'',familiarity,difficulty,cues:shuffle(cues)});
    }
  }
  return {prompts,examples,candidates};
}
export function allocate(bank,config) {
  const {candidates}=bank;
  if (candidates.length<24) return null;
  // Shared prompts may make a matching impossible for one order.
  for (let k=0;k<6;k++) {
    const t=design(candidates,config);
    if (t) return t;
  }
  return null;
}
export const trialWord=item=>CARDS[progressId(item.id)];
