import './shim.mjs';
import assert from 'node:assert/strict';
const nodes = new Map();
const node = selector => {
  if (!nodes.has(selector)) nodes.set(selector, { style: { setProperty(){} }, dataset: {}, hidden: true, classList: {add(){},remove(){},toggle(){},contains(){return false;}}, addEventListener(){}, querySelector(){return null;}, querySelectorAll(){return [];}, focus(){}, blur(){}, setAttribute(){}, append(){}, remove(){}, prepend(){}, getBoundingClientRect(){return {width:100,height:100,top:1,left:1};} });
  return nodes.get(selector);
};
document.querySelector=node; document.body.style={}; document.createElement=()=>node('tmp');
Object.assign(globalThis,{innerWidth:390,innerHeight:844,matchMedia:()=>({matches:false}),requestAnimationFrame(){},cancelAnimationFrame(){}});
const {S, ST, META} = await import('../../js/store.js');
const {loadData, reference, CARDS, byL} = await import('../../js/data.js');
const {norm} = await import('../../js/util.js');
let voiceUsed;
globalThis.speechSynthesis={
  getVoices:()=>[{lang:'ru-RU',name:'Remote',localService:false},{lang:'ru-RU',name:'Installed',localService:true}],
  cancel(){},addEventListener(){},speak(utterance){voiceUsed=utterance.voice;utterance.onstart?.();utterance.onend();}
};
globalThis.SpeechSynthesisUtterance=class {};
const session = await import('../../js/session.js');
await loadData();
// A stalled reference must not leave every later attempt waiting on it.
{
  const disk=globalThis.fetch, timeout=AbortSignal.timeout;
  const path='data/grammar.json';
  let attempts=0, limit=0;
  try {
    AbortSignal.timeout=ms=>{ limit=ms; return AbortSignal.abort(); };
    globalThis.fetch=async (url,opts)=>{
      attempts++;
      opts.signal.throwIfAborted();
      return disk(url);
    };
    const first=reference(path);
    assert.equal(reference(path),first);
    assert.equal(await first,null);
    assert.equal(attempts,1);
    assert.equal(limit,30000);
  } finally { globalThis.fetch=disk; AbortSignal.timeout=timeout; }
  assert.ok((await reference(path)).lessons);
}
Object.assign(S,{sfx:false,haptics:false,xp:false,confetti:false,celeb:false,fx:false,reduceMotion:true,testEnRu:false,testListen:false});
const vocab=Object.values(byL).flat();
const card = word => vocab.find(c=>norm(c.ru)===word);
const cases = new Map([['там','here'],['дедушка','grandmother'],['дешевый','expensive'],['северо-восток','northwest']]);
for (const [key,wrong] of cases) assert.equal(session.checkTyped(wrong,card(key).en,false,false).ok,false,key);
assert.equal(session.checkTyped('grandfathr','grandfather',false,false).almost,true);
assert.equal(session.checkTyped('у вас нет',card('у тебя (вас) нет (+ gen.)').ru,true,true).ok,true);
for (const c of vocab) assert.ok(session.checkTyped(c.en,c.en,false,true).ok,c.en);
cases.set('только','only'); cases.set('случай','case'); cases.set('куртка','jackt');
session.startSession('test',[...cases.keys()].map(card));
const s=session.SES;
for (let i=0;i<s.total;i++) {
  const c=s.q[s.pos], key=norm(c.ru);
  node('#tin').value=cases.get(key);session.checkWrite(false);clearTimeout(s.timer);
  assert.equal(s.ans[s.pos].ok,['только','случай'].includes(key),key);
  if (i+1<s.total) session.advance(c,false);
}
assert.equal(s.right,2);assert.equal(s.wrong,5);
const srs=await import('../../js/srs.js');
const first=byL[18][0];
srs.markKnown([first.id],true);
assert.equal(srs.stat(first.id),'prior');
assert.equal(srs.matchStatus(first.id,'mastered'),false);
assert.equal(srs.matchStatus(first.id,'prior'),true);
{ const r=srs.readiness([first]); assert.ok(r>0 && r<=.2,'a word marked known counts half its expected recall, no more (srs#6): '+r); }
delete ST.cards[first.id];
session.startSession('review',[first]);
session.gradeCard(3);
await new Promise(done=>setTimeout(done,40));
const due=ST.cards[first.id].d;
assert.ok(session.SES.fin);
assert.ok(due>Date.now()+590000);
assert.equal(srs.isDue(ST.cards[first.id],due-1),false);
assert.equal(srs.isDue(ST.cards[first.id],due),true);
assert.equal(srs.reviewQueue().learn.length,0);
assert.ok(!srs.lessonQueue([18]).includes(first));
session.startSession('test',byL[18].slice(0,3),{lesson:18,exam:true,n:3,minutes:1});
const exam=session.SES;
assert.deepEqual(exam.tk.slice().sort(),['enru','listen','ruen']);
assert.ok(exam.preflight && !exam.boxEnd);
S.native=false;
await session.soundCheck('full'); await session.soundCheck('begin');
await new Promise(r=>setTimeout(r,1));
assert.ok(exam.cur.heard && exam.boxEnd);
node('#tin').value=exam.cur.ans;
session.checkWrite(false);
clearTimeout(exam.timer);
exam.boxEnd=Date.now()-1;
await new Promise(done=>setTimeout(done,320));
assert.ok(exam.fin);
assert.equal(META.lessonTests[18].last,33);
assert.equal((session.sbody.innerHTML.match(/· unanswered/g)||[]).length,2);
assert.equal((session.sbody.innerHTML.match(/0 \/ 1<\/b>/g)||[]).length,2);
console.log('Grading, vocabulary, prior knowledge, timed exam expiry and repeat timing passed.');
const {beginStep,answerStep,remaining}=await import('../../js/checkpoint.js');
const step={};beginStep(step,['a','b','c']);answerStep(step,'a',false);answerStep(step,'a',true);
assert.deepEqual(remaining(JSON.parse(JSON.stringify(step))),['b','c']);
beginStep(step,remaining(step));answerStep(step,'b',true);answerStep(step,'b',false,true);
assert.equal(step.count,1);assert.equal(step.total,3);assert.equal(step.correct,0);
const {prepSentences}=await import('../../js/drills.js');
await prepSentences();
assert.ok(vocab.filter(c=>session.hooks.exampleFor(c)).length>=1252);
assert.match(session.hooks.exampleFor(card('шуба'))[0],/шу́б/);
const {evidence, track, undoTrack, weaknesses, skillFor, mergeEvidence}=await import('../../js/learning.js');
const {stage, moveStage, explain, sentenceKey}=await import('../../js/adaptive.js');
const {prepPlan, duePractice}=await import('../../js/coach.js');
const {contrasts,pairQueue}=await import('../../js/contrast.js');
const {exchange,seal,unseal,syncSheet}=await import('../../js/sync.js');
const {labImport,labExport,LAB_ACT}=await import('../../js/lab.js');
const {mergeExamDates,setExamDate}=await import('../../js/store.js');
setExamDate(18,'2030-01-03',1);
mergeExamDates({18:'2030-01-04'},{18:2});assert.equal(S.exams[18],'2030-01-04');
setExamDate(18,'',3);
mergeExamDates({18:'2030-01-03'},{18:1});assert.equal(S.exams[18],undefined);
const oldMiss={seen:{s18:'abcd'},miss:{s18:'abcd'},due:{'s18:abcd':[20123,0]},changed:{'s18:abcd':1}};
const resolved={seen:{s18:'abcd'},miss:{s18:''},changed:{'s18:abcd':2}};
labImport(oldMiss,false);assert.ok(labExport().due['s18:abcd']);
labImport(resolved,false);assert.equal(labExport().miss.s18,'');
labImport(oldMiss,false);assert.equal(labExport().due['s18:abcd'],undefined);
assert.equal(labExport().miss.s18,'');
console.log('Newer exam dates, cleared dates and resolved sentence reviews survive merging older data.');
const [x,y]=byL[18].slice(12,14);
track(x,'read',true);
let p=track(x,'write',false,{other:y,test:true});
assert.equal(evidence().cards[x.id].read[1],1);
assert.equal(evidence().cards[x.id].write[0],0);
assert.ok(weaknesses('write',[x]).includes(x));
assert.equal(weaknesses('listen',[x]).length,0);
assert.equal(weaknesses('write',[x],true).length,0);
assert.ok(prepPlan(18).spell.includes(x));
undoTrack(p);
assert.equal(evidence().cards[x.id].write,undefined);
assert.equal(contrasts().some(g=>g.pair.includes(x)&&g.pair.includes(y)),false);
track(x,'write',false,{other:y});track(y,'write',false,{other:x});
assert.ok(contrasts().some(g=>g.count===2 && g.pair.includes(x)));
assert.equal(pairQueue(contrasts().slice(-4)).length,8);
session.startSession('learn',byL[18]);
assert.equal(session.distract(x,1,'en')[0].id,y.id);
evidence().cards[x.id].write[5]=Date.now()-100;
assert.ok(duePractice(5).items.includes(x));
const prior=structuredClone(evidence());
mergeEvidence(prior);assert.deepEqual(evidence(),prior);
const topic='18:prep';
for (let i=1;i<6;i++){
  moveStage(topic,stage(topic),true);
  assert.equal(stage(topic)[0],i);
  assert.equal(moveStage(topic,stage(topic),true),i+1);
}
assert.equal(moveStage(topic,stage(topic),false),5);
assert.equal(sentenceKey('Я купи́л шарф!'),sentenceKey('я купил шарф'));
assert.match(explain('большой город','большом городе','prep'),/Куда/);
assert.match(explain('большой город','большом городе','prep'),/горо[д]<strong>е/);
assert.equal(skillFor({mode:'review',ruSide:'back',opts:{}},x),'read');      // a self-graded English-to-Russian flip is recall, not checked production
assert.equal(skillFor({mode:'review',ruSide:'back',typedRes:{ok:true},opts:{}},x),'write');
assert.equal(skillFor({mode:'listen',opts:{}},x),'listen');
console.log('Checkpoints, examples, independent skills, pairs, adaptive progression and exam priorities passed.');
// Use a real gap from the course, then type the complete translation.
const sentence=(await (await fetch('data/lab/s18.json')).json());
const it=sentence.items.find(i=>i[4] && i[6] && i[3]!=='—');
const key='18:'+sentence.tags[it[1]][0];
META.stages[key]=[6,0,Date.now()];
await LAB_ACT.labGo({dataset:{n:18,only:it[0],adaptive:1,m:'fill'}});
node('#ltin').value=it[2].replace('{}',it[3]);
LAB_ACT.labCheck();
assert.equal(stage(key)[1],1);
assert.equal(labExport().tag[key][0],1);
console.log('Adaptive sentence accepted a complete course translation.');
const {speak}=await import('../../js/audio.js');
S.voice='Remote';
navigator.onLine=true;
await speak('Как дела?',{tts:true,force:true});
assert.equal(voiceUsed.name,'Remote');
navigator.onLine=false;
await speak('Как дела?',{tts:true,force:true});
assert.equal(voiceUsed.name,'Installed');
node('#syncId').value='';
syncSheet(()=>assert.fail('No remote data while offline'));
await node('#runSync').onclick();
assert.match(node('#syncResult').textContent,/offline/);
assert.equal(localStorage.getItem('rc-sync-device'),null);
navigator.onLine=true;
console.log('Offline voice selection and sync guard passed.');
const token='test-session',pass='for local tests only',alice='1234567890abcdef',bob='abcdef0123456789';
const sample={v:3,meta:{note:'local example'},cards:{abc:{s:2}},lab:{v:1}};
const encrypted=await seal(sample,pass);
assert.ok(!encrypted.includes('local example'));
assert.deepEqual(await unseal(encrypted,pass),sample);
const remote={id:'abcdef1234567890',public:false,files:{}};
let writes=0,merged=[];
const request=async(t,id,body)=>{
  assert.equal(t,token);
  if(body){writes++;if(!id) assert.equal(body.public,false);for(const [k,v] of Object.entries(body.files)) if(v===null) delete remote.files[k]; else remote.files[k]=v;}      // as GitHub does: a file sent as null is deleted
  return structuredClone(remote);
};
const opts={token,pass,device:alice,request,snapshot:async()=>sample,merge:async j=>merged.push(j)};
const id=await exchange(opts);assert.equal(id,remote.id);
await exchange({...opts,id,device:bob});assert.deepEqual(merged,[sample]);
assert.equal(Object.keys(remote.files).length,2);
await assert.rejects(exchange({...opts,id,pass:'a different passphrase'}),/passphrase/);
assert.equal(writes,2);
const copy=structuredClone(remote);
await assert.rejects(exchange({...opts,id,request:async(t,i,body)=>{
  if(body) throw Error('offline');
  return request(t,i);
}}),/offline/);
assert.deepEqual(remote,copy);
remote.public=true;
await assert.rejects(exchange({...opts,id}),/secret/);
assert.equal(writes,2);
// a state that grows to two parts and shrinks back to one: the second part is deleted, and the other device still reads it
remote.public=false;
const big={...sample,meta:{note:(await import('node:crypto')).randomBytes(720000).toString('base64')}};
await exchange({...opts,id,snapshot:async()=>big});assert.ok(remote.files['russian-cards-'+alice+'-1.txt'],'a large state takes two parts');
await exchange({...opts,id});assert.equal(remote.files['russian-cards-'+alice+'-1.txt'],undefined);
await exchange({...opts,id,device:bob});assert.deepEqual(merged.at(-1),sample);
console.log('Simulated two devices, encryption, wrong passphrase, interrupted upload and public Gist rejection passed.');
process.exit(0);
