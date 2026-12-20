// Course-wide regressions from the December grading and reliability review.
// Exercise public selectors, graders and checkpoints with synthetic progress.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const read=f=>JSON.parse(readFileSync(join(root,'data', f+'.json'),'utf8'));
await import('./shim.mjs');
Object.assign(globalThis,{innerWidth:390,innerHeight:844,matchMedia:()=>({matches:false}),requestAnimationFrame(){},cancelAnimationFrame(){}});
const nd={style:{setProperty(){}},dataset:{},classList:{add(){},remove(){},toggle(){},contains(){return false}},addEventListener(){},querySelector(){return null},querySelectorAll(){return []},setAttribute(){},focus(){}};
document.querySelector=()=>nd; document.createElement=()=>nd; document.body.style={};
const moduleFor=name=>import('../../js/'+name+'.js');
const d=await moduleFor('data'); await d.loadData();
const {S,ST,META}=await moduleFor('store');
const {track}=await moduleFor('learning');
const srs=await moduleFor('srs');
{
  const {achStats}=await moduleFor('game');
  const [a,b,c]=d.byL[18];
  const {maxIvl,matureIvl}=S;
  Object.assign(S,{maxIvl:14,matureIvl:21});
  ST.cards[a.id]={s:2,r:4,i:14};
  ST.cards[b.id]={s:2,r:0,i:40};
  ST.cards[c.id]={s:2,r:4,i:21,su:1};
  assert.equal(srs.longInterval(),14);
  assert.equal(srs.counts([a,b,c]).mature,1);
  assert.equal(achStats(true).mature,1,'a capped interval counts once, prior and suspended cards stay separate');
  assert.equal(srs.matchStatus(a.id,'mastered'),true,'old saved filter name still works');
  assert.equal(srs.matchStatus(b.id,'mastered'),false);
  Object.assign(S,{maxIvl,matureIvl});
  for (const x of [a,b,c]) delete ST.cards[x.id];
}
const {calendarKey,dayAdd,plain}=await moduleFor('util');
const {prepSentences}=await moduleFor('drills');await prepSentences();
const {hooks}=await moduleFor('session');
const today=await moduleFor('today'), coach=await moduleFor('coach');
const {hasNative}=await moduleFor('audio');
let failures=0;
function want(name,pass,details=''){
  console.log((pass?'PASS   ':'REVIEW ')+name+(details?'  •  '+details:''));
  if(!pass)failures++;
}
const rows=[], cross=new Map(), counts={};
for(const n of d.LESSONS()){
  const links = new Set();
  for(const row of read('tr/t'+n).items){
    for(const ref of row[8]||[]){
      const [ln,ix]=String(ref).includes('.')?String(ref).split('.'):[n,ref];
      if(+ln===n)links.add(+ix);
    }
  }
  for(const [ix,c] of d.byL[n].entries()){
    const ex=hooks.exampleFor(c),rec=hasNative(d.sayOf(c));
    rows.push({ex,rec,local:links.has(ix),n,c});
    const key=JSON.stringify([n,c.ru,c.en]);
    if(cross.has(key))console.log('Duplicate listing to compare with the book:',n,c.ru,'at zero-based rows',cross.get(key),ix);
    cross.set(key,ix);
  }
}
for(const [label,r] of Object.entries({All:rows,Numbered:rows.filter(x=>x.n<100),Thematic:rows.filter(x=>x.n>=101)})){
  counts[label]={rows:r.length,examples:r.filter(x=>x.ex).length,recorded:r.filter(x=>x.rec).length,
   neither:r.filter(x=>!x.ex&&!x.rec).length,linked:r.filter(x=>x.local).length};
}
console.table(counts);
want('Each row has a same-lesson translation reference',rows.every(x=>x.local));
want('The L6 example for всё distinguishes everything from everyone',rows.some(x=>x.n===6&&x.c.ru.startsWith('всё')&&x.ex?.[0].toLowerCase().includes('всё')));
const {judgeWhole,labToday}=await moduleFor('lab'), {examCards}=await moduleFor('views');
const {check,compile}=await moduleFor('trmatch');
const lesson=18;
let seed=63;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function sample(name,n) {
 const vals=Array.from({length:30},()=>{
   const ids=today.todayCards(n).map(c=>c.id);
   assert.equal(new Set(ids).size,ids.length);
   return ids.length;
 });
 want(name,vals.every(v=>v===n),'asked '+n+', got '+Math.min(...vals)+'–'+Math.max(...vals)+', mean '+(vals.reduce((a,b)=>a+b)/vals.length).toFixed(1));
}
Object.assign(S,{lessons:[lesson],cur:lesson,newOrder:'random'});
sample('Random L18',20);
S.lessons=d.LESSONS().filter(n=>n<100); sample('Random across numbered lessons',20);
Object.assign(S,{lessons:[lesson],newOrder:'book'}); sample('Book order L18 control',20);
const material={sent:true,quick:true,due:0,weak:[],pass:{words:100,nq:4},hear:{nq:4}};
const plans=()=>[10,20,30,45].map(m=>today.planMinutes(today.plan(m,material)));
console.log('Plan minutes, requested 10 / 20 / 30 / 45, sample with every resource type:',plans().join(' / '));
const minutes=[10,20,30,45];
for (const [i,estimate] of plans().entries()) {
  assert.ok(estimate>=.9*minutes[i] && estimate<=minutes[i],`${estimate} min of ${minutes[i]} with all resources`);
}
S.exams={18:calendarKey(Date.now(),1)};
for (const avg of [2,19,33,75,180]) {
  META.pace=Object.fromEntries(['cards','exam','test','quick','hearq','hear','deep','fill','translate','write','skill','reply'].map(k=>[k,{n:8,avg}]));
  for (const mode of ['lesson','exam','mixed']) for (const m of minutes) {
    const p=today.plan(m,{...material,sent:3,quick:4},{mode,n:lesson,lessons:mode==='mixed'?null:[lesson]});
    assert.ok(today.planMinutes(p)<=m,`${mode} exceeds its ${m} min budget at ${avg} s`);
    assert.ok(p.every(s=>s.n>0 && (!s.ids || s.ids.length===s.n)), 'each step matches its advertised size');
    assert.ok((p.find(s=>s.k==='fill')?.n||0)<=3);
    assert.ok(p.filter(s=>['quick','hearq'].includes(s.k)).reduce((a,s)=>a+s.n,0)<=4);
  }
}
delete META.pace;
const cs=coach.prepPlan(18).cs;
for(const c of cs)track(c,'read',true);
const p=coach.prepPlan(18,1);
want('Count each word only once in the remaining word quota',p.left===cs.length,cs.length+' recognized, '+p.left+' remaining');
for (const days of [0,1,3]) {
  const base=coach.prepPlan(18,days);
  assert.equal(base.left,52);
  assert.equal(base.writingCount,52);
  assert.equal(base.untested,52);
  assert.equal(base.quota,days===3?18:52);
}
plans();
console.log('Preparation index with one recognition success per word and no schedule:',Math.round(1000*srs.readiness(cs))/10+'%');
for(const c of cs)for(const k of ['read','listen','write'])track(c,k,true,{test:true});
console.log('After one correct test response per tested skill per word, still no schedule:',Math.round(1000*srs.readiness(cs))/10+'%');
const first=cs[0];srs.markKnown([first.id],false);srs.applySrs(first.id,3,dayAdd(Date.now(),21));
S.exams={};S.lessons=d.LESSONS();
for(const x of rows.slice(0,500))ST.cards[x.c.id]={s:2,i:5,d:Date.now()-10000,r:4,t:Date.now()-86400000*5};
srs.reviewQueue();sample('500 same-day reviews due with daily cap 200',25);
const groups=d.ALL_LESSONS();
assert.equal(groups.length,47);
const sameIds=cs=>cs.map(c=>c.id).sort();
const suspended=d.byL[18][0];
ST.cards[suspended.id]={s:0,su:1};
let pools=0;
for (const subs of [true,false]) for(const examNews of [true,false]) for (const n of groups) {
 Object.assign(S,{subs,examNews,news:false,extras:false});
 const wanted=sameIds(d.examCards(n,examNews));
 for (const news of [true,false]) for (const extras of [true,false]) {
   Object.assign(S,{news,extras});
   assert.deepEqual(sameIds(examCards(n)),wanted);
   assert.deepEqual(sameIds(coach.prepPlan(n).cs),wanted);
   assert.ok(!wanted.includes(suspended.id));
   pools++;
 }
}
Object.assign(S,{news:false,extras:false,examNews:false,subs:true});
const early=[];
for(let n=1;n<=6;n++){S.cur=n;S.lessons=[n];const pass=(await labToday()).pass;if(pass&&pass.f!=='p'+n)early.push('L'+n+' → '+pass.f);}
want('Default early readings stay inside the current lesson',early.length===0,early.join(', '));
const m=new Map();
for(const n of d.LESSONS())for(const [id,,template,target] of read('lab/s'+n).items){
 const full=plain(template.replace('{}',target==='—'?'':target)),gap=plain(target);
 if(!/[а-яё]/i.test(gap))continue;
 for(const [key,pattern,value] of [['Remove не',/(^| )не /i,'$1'],['два → пять',/(^| )два /i,'$1пять '],['три → четыре',/(^| )три /i,'$1четыре ']]){
  if(!pattern.test(template))continue;
  const attempt=full.replace(pattern,value); if(attempt===full)continue;
  if(!m.has(key))m.set(key,[0,0]);
  const stats=m.get(key);stats[1]++;if(judgeWhole(attempt,[[full,gap]]).ok)stats[0]++;
 }
}
for(const [label,[ok,n]] of m)want('Changed text needs a second check — '+label,ok===0,ok+' / '+n+' received ok=true');
const item=read('tr/t1').items.find(x=>x[0]==='zT5A');
if(item){
 const cp=compile('en',item[3],item[5]);
 want('Canonical English translation control',check(cp,'Is this a house?',{typo:true}).ok);
 want('Catch house → horse in English practice',!check(cp,'Is this a horse?',{typo:true}).ok);
 want('Strict translation control rejects horse',!check(cp,'Is this a horse?',{typo:false}).ok);
}

assert.equal(failures,0);
assert.ok(rows.every(r=>r.ex),'every vocabulary sense shows an example');
for(const stats of m.values()) assert.ok(stats[1]>70);
assert.equal(m.size,3);
const {checkTyped}=await moduleFor('session');
S.typo='en';
for (const [a,b] of [['horse','house'],['shirt','skirt'],['skirt','shirt']]) assert.equal(checkTyped(a,b,false,false).ok,false);
assert.equal(checkTyped('houes','house',false,false).almost,true);
assert.equal(checkTyped('houes','house',false,true).ok,false);
const {audioPaper,testOutcome}=await moduleFor('assessment');
for (const right of [0,1,19,20]) {
 const result=testOutcome({right,wrong:0,total:20});
 assert.equal(result.scored,right===20);
 assert.equal(result.status,right===20?'submitted':'abandoned');
 assert.equal(testOutcome({right,wrong:0,total:20,expired:true}).status,'expired');
}
const kinds=[...Array(6).fill('listen'),...Array(14).fill('ruen')];
const paper=audioPaper(cs.slice(0,20),kinds,()=>false,'written');
assert.equal(paper.length,14);
assert.ok(paper.every(x=>x.kind==='ruen'));
const playable=new Set(cs.slice(4,10));
const audio=audioPaper(cs.slice(0,20),kinds,c=>playable.has(c),'recorded');
assert.equal(new Set(audio.map(a=>a.card.id)).size,20);
assert.equal(audio.filter(a=>a.kind==='listen' && playable.has(a.card)).length,6);
const {evidence,undoTrack,mergeEvidence,skillCoverage}=await moduleFor('learning');
const db=evidence();
const target=cs.at(-1);
const at=Date.now;
try {
 let t=at(); Date.now=()=>t;
 track(target,'write',true);
 t+=86400000;
 track(target,'write',true,{aided:true});
 track(target,'write',true);
 assert.ok(!db.delayed?.[target.id]?.write);
 t+=86400000;
 const snap=track(target,'write',false);
 assert.deepEqual(db.delayed[target.id].write,[0,1,t]);
 undoTrack(snap);
 assert.ok(!db.delayed?.[target.id]?.write);
 track(target,'write',false); track(target,'write',true);
 assert.deepEqual(db.delayed[target.id].write,[0,1,t]);
 // No credit for first-attempt recall after the model, a redo, a
 // self-rating or a spelling prompt. A real delayed check still counts.
 META.evidence={cards:{},topics:{},pairs:{},misses:[]};
 const c=d.byL[1][0], old=d.byL[1][1], now=Date.now();
 delete ST.cards[c.id]; delete ST.cards[old.id];
 const summary=()=>skillCoverage([c],'read');
 track(c,'read',false);
 assert.equal(summary().first,1);
 assert.equal(summary().firstHits,0);
 t+=86400000;
 track(c,'read',true,{self:true});
 assert.equal(evidence().cards[c.id].read[4],0);
 t+=86400000;
 track(c,'read',true,{aided:true});
 track(c,'read',true,{retry:true});
 assert.equal(evidence().cards[c.id].read[4],0);
 assert.equal(srs.preparation([c]).estimate,0);
 assert.equal(summary().delayed,0);
 t+=86400000;
 const saved=track(c,'read',true);
 assert.deepEqual(summary(),{words:1,tried:1,today:1,last:t,first:1,firstHits:0,
   independent:2,hits:1,helped:1,retries:1,self:1,earlier:0,delayed:1,delayedHits:1,delayedAt:t});
 assert.match(coach.coverage([c]),/1\/1 delayed first attempts correct/);
 assert.match(coach.skillPanel(c),/1 self-rated/);
 assert.equal(srs.preparation([c]).skills,1/6);
 undoTrack(saved);
 assert.equal(summary().hits,0);
 assert.equal(summary().last,t-86400000);
 assert.equal(summary().today,0);
 assert.equal(summary().delayed,0);
 const original=[2,3,now,now,0,now,0,0];
 mergeEvidence({cards:{[old.id]:{read:original}}});
 const before=srs.readiness([old]);
 track(old,'read',true,{retry:true});
 assert.equal(srs.readiness([old]),before,'a retry does not replace historical evidence');
 assert.equal(skillCoverage([old],'read').earlier,3);
 assert.equal(skillCoverage([old],'read').first,0);
 assert.match(coach.coverage([old]),/3 older answers/);
 const past=structuredClone(evidence());
 META.evidence={cards:{},topics:{},pairs:{},misses:[]};
 mergeEvidence(past);
 assert.deepEqual(evidence(),past,'skill breakdown travels with an older eight-value row');
 const broken={attempts:{[c.id]:{read:[1,4,0,1,1,1,t+100,0,0]}},delayed:{[c.id]:{read:[2,0,t+100]}}};
 mergeEvidence(broken);
 assert.deepEqual(evidence(),past,'impossible counts ignored');
} finally { Date.now=at; }
console.log('Passed',pools,'pool comparisons,',rows.length,'examples,', [...m.values()].reduce((sum,x)=>sum+x[1],0),'altered sentences, audio exclusions and delayed-grade checks');
process.exit(0);
