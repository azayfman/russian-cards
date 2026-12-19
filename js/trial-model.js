// Optional, within-learner comparison. The unit of allocation is a matched
// pair. Each pair has one word in each method and the same delayed task.
// Practice and assessment are independent of the spaced repetition queue.
const DAY=86400000;
export const METHODS=['Cards','In context'];
export const TASKS=['Write Russian','Understand Russian','Speak Russian'];
export const arm=(t,i)=>(i+Math.floor(i/2)+Number(t.reverse))%2;
export const taskAt=(i,day)=>(Math.floor(i/2)+(day===7?1:0))%3;
export const checkAt=(t,day)=>t.studied+day*DAY;
export const dueDay=(t,now=Date.now())=>!t.studied || t.ended ? 0 :
  now>=checkAt(t,7) ? 7 : now>=checkAt(t,1) && attempts(t,1).length<12 ? 1 : 0;
export const attempts=(t,day)=>Object.entries(t.responses)
  .filter(([key,r])=>key.startsWith(day+'.') && r.result!=null)
  .map(([k,r])=>({...r,i:Number(k.split('.')[1])}));
export const trialPrompt=(t,i,day)=>day===1?t.items[i].early:t.items[i].late;
export function sequence(t,day) {
  // Mix arms without revealing assignment. Day one's six pairs have two
  // pairs per task. The other six pairs are first tested on day seven.
  return Array.from({length:24},(_,i)=>(i*7+day*5)%24)
    .filter(i=>trialPrompt(t,i,day) && t.responses[day+'.'+i]?.result==null);
}
export function progress(t,ms,now=Date.now()) {
  if (t.studied || t.ended || !Number.isFinite(ms) || ms<=0) return;
  t.ms=Math.min(t.ms+Math.round(ms),t.duration*1000);
  if (t.ms===t.duration*1000) {
    t.index++; t.ms=0;
    if (t.index===24) t.studied=now;
  }
  t.updated=now;
}
export function totals(t) {
  const spent=[0,0];
  for (let i=0;i<t.index;i++) spent[arm(t,i)]+=t.duration*1000;
  if (t.index<24) spent[arm(t,t.index)]+=t.ms;
  return spent;
}
const order=(a,b)=>a.familiarity-b.familiarity || a.difficulty-b.difficulty || a.tie-b.tie;

// Candidates supply unseen IDs from same-lesson translation links. Never
// use the same sentence twice, including a sentence linked to several words.
export function design(candidates,{n,extra=0,duration=20,reverse=false,rubric='',random=Math.random,now=Date.now()}) {
  const used=new Set(), chosen=[];
  let early=0;
  const cardPool=candidates.filter(x=>x.cues.length).map(x=>({...x,tie:random()}));
  function pair(count) {
    const enough=x=>x.cues.filter(u=>!used.has(u)).length>=count;
    const pool=cardPool.filter(x=>!chosen.includes(x) && enough(x)).sort(order);
    let closest=Infinity, best;
    for (let i=0;i<pool.length;i++) for (let j=i+1;j<pool.length;j++) {
      const a=pool[i], b=pool[j];
      const distance=Math.abs(a.familiarity-b.familiarity)*24 + Math.abs(a.difficulty-b.difficulty) +
        (a.pos===b.pos?0:3) + random()*.35;
      if (distance>=closest) continue;
      const distinct=new Set([...a.cues,...b.cues].filter(id=>!used.has(id)));
      if (distinct.size>=2*count) { closest=distance; best=[a,b]; }
    }
    if (!best) return null;
    if (random()<.5) best.reverse();
    const [a,b]=best;
    const available=x=>x.cues.filter(id=>!used.has(id));
    const first=available(a).sort((x,y)=>+b.cues.includes(x)-b.cues.includes(y)).slice(0,count);
    first.forEach(id=>used.add(id));
    const second=available(b).slice(0,count);
    second.forEach(id=>used.add(id));
    chosen.push(a,b);
    return best.map((x,i)=>{
      const list=i?second:first;
      return {id:x.id,late:list[0],early:list[1]||'',familiarity:x.familiarity,difficulty:x.difficulty};
    });
  }
  const sets=[];
  for (;early<6;early++) {
    const block=pair(2);
    if (!block) return null;
    sets.push(block);
  }
  const items=[];
  for (let k=0;k<6;k++) {
    const block=pair(1);
    if (!block) return null;
    items.push(...sets[k],...block);
  }
  return {id:String(now)+'-'+Math.floor(random()*1e9),n,extra,duration,reverse,rubric:rubric.trim().slice(0,600),
    created:now,updated:now,items,index:0,ms:0,studied:0,ended:0,responses:{}};
}

const validTime=x=>Number.isSafeInteger(x)&&x>=0&&x<864e13;
const map=x=>x && typeof x==='object' && !Array.isArray(x);
const validLesson=x=>Number.isInteger(x) && ((x>=1 && x<=38) || (x>=101 && x<=109));
function clean(t) {
  if (!map(t) || typeof t.id!=='string' || !/^\d{1,16}-\d{1,9}$/.test(t.id) ||
    !validLesson(t.n) || ![20,30,45].includes(t.duration) || typeof t.rubric!=='string' ||
    ![t.created,t.updated,t.studied,t.ended].every(validTime) || !Array.isArray(t.items) || t.items.length!==24 ||
    !Number.isInteger(t.index) || t.index<0 || t.index>24 || !!t.studied!==(t.index===24) ||
    !Number.isInteger(t.ms) || t.ms<0 || t.ms>=1000*t.duration || !map(t.responses)) return null;
  const items=[], prompts=new Set();
  for (const x of t.items) {
    if (!map(x) || typeof x.id!=='string' || !/^v:\d+:.{1,250}$/.test(x.id) ||
        ![0,1,2,3].includes(x.familiarity) || !Number.isInteger(x.difficulty) || x.difficulty<0 || x.difficulty>500 ||
        typeof x.early!=='string' || !!x.early!==(items.length%4<2)) return null;
    for (const id of x.early ? [x.late,x.early] : [x.late]) {
      if (typeof id!=='string' || !/^\d{1,3}:[\w-]{4}$/.test(id) || prompts.has(id)) return null;
      prompts.add(id);
    }
    items.push({id:x.id,early:x.early,late:x.late,difficulty:x.difficulty,familiarity:x.familiarity});
  }
  if (new Set(items.map(x=>x.id)).size!==24) return null;
  const responses={};
  for (const [k,r] of Object.entries(t.responses)) {
    if (!/^[17]\.(?:[0-9]|1\d|2[0-3])$/.test(k) || !map(r) || !validTime(r.at) ||
        ![null,0,1].includes(r.result) || !validTime(r.ms) || !t.studied) continue;
    const [day,i]=k.split('.').map(Number);
    if (!trialPrompt(t,i,day)) continue;
    responses[k]={at:r.at,ms:Math.min(r.ms,864e5),result:r.result,seen:!!r.seen,
      practiced:!!r.practiced,interrupted:!!r.interrupted,shown:!!r.shown,
      auto:[0,1].includes(r.auto)?r.auto:null,skipped:!!r.skipped};
  }
  return {id:t.id,n:t.n,extra:validLesson(t.extra)?t.extra:0,created:t.created,updated:t.updated,duration:t.duration,reverse:!!t.reverse,
    rubric:t.rubric.slice(0,600),index:t.index,ms:t.ms,studied:t.studied,ended:t.ended,items,responses};
}
export function mergeTrials(...sources) {
  const index=new Map();
  for (const source of sources) if (Array.isArray(source)) for (const item of source.slice(0,16)) {
    const t=clean(item); if (!t) continue;
    const old=index.get(t.id);
    if (old) {
      const later=t.updated>=old.updated?t:old, other=later===old?t:old;
      for (const [k,r] of Object.entries(other.responses)) {
        const prior=later.responses[k];
        if (!prior || (r.result!=null && (prior.result==null || r.at<prior.at))) later.responses[k]=r;
      }
      // A stale device can have a later wall clock. Never roll back
      // the timed study cursor or a submitted response from another copy.
      if (other.index>later.index || (other.index===later.index && other.ms>later.ms)) {
        later.index=other.index; later.ms=other.ms; later.studied=other.studied;
      }
      later.ended=later.ended||other.ended;
      index.set(t.id,later);
    } else index.set(t.id,t);
  }
  return [...index.values()].sort((a,b)=>b.created-a.created).slice(0,12);
}
