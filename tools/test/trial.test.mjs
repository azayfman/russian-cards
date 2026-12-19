// Follow a personal comparison through two delayed checks on a synthetic clock.
import assert from 'node:assert/strict';
import { design, arm, taskAt, checkAt, dueDay, sequence, attempts, totals, progress, mergeTrials } from '../../js/trial-model.js';
import './shim.mjs';
Object.assign(globalThis,{innerWidth:390,innerHeight:844,matchMedia:()=>({matches:false}),requestAnimationFrame(){},cancelAnimationFrame(){}});
const node={style:{setProperty(){}},dataset:{},classList:{add(){},remove(){},toggle(){},contains(){return false}},addEventListener(){},querySelector(){return node},querySelectorAll(){return []},appendChild(){}};
document.querySelector=()=>node; document.createElement=()=>node; document.body.style={};
const d=await import('../../js/data.js'); await d.loadData();
const {trialBank,allocate,trialWord}=await import('../../js/trial-bank.js');
const {META,ST,saneMeta}=await import('../../js/store.js');
const {plain}=await import('../../js/util.js');
const DAY=86400000, now=1700000000000;
let seed=42;
const random=()=> (seed=seed*16807%2147483647)/2147483647;
const bank=await trialBank(18);
const t=allocate(bank,{n:18,rubric:'  First attempt.  ',random,now});
assert(t); assert.equal(t.rubric,'First attempt.');
assert.equal(design(bank.candidates.slice(0,23),{n:18,random,now}),null);
assert.deepEqual(mergeTrials([t]),[t]);
assert.equal(new Set(t.items.map(x=>x.id)).size,24);
const keys=t.items.flatMap(x=>[x.early,x.late]).filter(Boolean);
assert.equal(new Set(keys).size,36);
const prompts=keys.flatMap(k=>bank.prompts.get(k).slice(2,4)).map(plain);
assert.equal(new Set(prompts).size,72);
const studied=new Set([...bank.examples.values()].flatMap(ex=>ex.slice(0,2).map(plain)));
assert(!prompts.some(text=>studied.has(text)));
META.trials=[t];
const again=await trialBank(18);
assert(!again.candidates.some(x=>x.cues.some(k=>keys.includes(k))));
assert.equal(dueDay(t,now+10*DAY),0);
assert.deepEqual(totals(t),[0,0]);
progress(t,5000,now+5000);
progress(t,-1000,now+5500);
assert.deepEqual(totals(t),[5000,0]);
const checkpoint=structuredClone(t);
for(let i=0;i<24;i++) {
  assert(trialWord(t.items[i]));
  assert.equal(arm(t,i),1-arm({...t,reverse:true},i));
  progress(t,25000,now+(i+1)*20000);
  assert.equal(t.index,i+1);
}
assert.deepEqual(totals(t),[240000,240000]);
assert.equal(checkAt(t,1),now+480000+DAY);
assert.equal(dueDay(t,checkAt(t,1)-1),0);
assert.equal(dueDay(t,checkAt(t,7)),7,'A missed first check must not hide day 7');
for(const day of [1,7]) {
  const at=checkAt(t,day);
  assert.equal(dueDay(t,at),day);
  const seq=sequence(t,day);
  assert.equal(seq.length,day===1?12:24);
  for(let m=0;m<2;m++) for(let k=0;k<3;k++) {
    assert.equal(seq.filter(i=>arm(t,i)===m && taskAt(i,day)===k).length,day===1?2:4);
  }
  for(const i of seq) {
    assert.equal(sequence(t,day)[0],i);
    t.responses[day+'.'+i]={at,ms:8500,result:i%2,seen:false,practiced:false,interrupted:false,shown:true,auto:null,skipped:false};
  }
  assert.equal(attempts(t,day).length,seq.length);
  if(day===7) t.ended=at;
  assert.equal(dueDay(t,at),0);
}
checkpoint.updated=now+10*DAY;
const [restored]=mergeTrials([t],[checkpoint]);
assert.deepEqual(restored.responses,t.responses);
assert.equal(restored.studied,t.studied);
assert.equal(restored.index,24);
assert.equal(restored.ended,t.ended);
const bad=structuredClone(t);
bad.items[0].id=bad.items[1].id;
assert.equal(mergeTrials([bad,{...t,items:null},{...t,n:88}]).length,0);
t.responses['7.0'].typedText='sensitive';
assert.equal(saneMeta({trials:[t]}).trials[0].responses['7.0'].typedText,undefined);
assert.equal(Object.keys(ST.cards).length,0);
assert(allocate(await trialBank(1,2),{n:1,extra:2,random,now}));
assert(allocate(await trialBank(102,101),{n:102,extra:101,random,now}));
console.log('12 balanced pairs, 36 distinct prompts, delayed checks, interrupted progress, privacy and restore passed.');
