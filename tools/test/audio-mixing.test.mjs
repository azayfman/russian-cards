// The course must mix with a separate player even with Music mode off.
// Test the real files and routing. journeys.py additionally plays a live stream.
import './shim.mjs';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const disk = p => readFileSync(new URL('../../'+p,import.meta.url));
const speech = JSON.parse(disk('data/speech.json'));
const dir = 'audio/speech/';
const packName = i => dir+speech.packs[i]+'.mp3';
const slices = speech.packs.map(()=>[]);
for (const lang of ['ru','en']) {
  for (const [word,[i,start,end]] of Object.entries(speech[lang])) {
    assert.ok(word.trim() && Number.isInteger(i) && slices[i]);
    slices[i].push([start,end]);
  }
}
const files = readdirSync(new URL('../../'+dir, import.meta.url)).filter(f=>f.endsWith('.mp3'));
assert.deepEqual(files.sort(),speech.packs.map(f=>f+'.mp3').sort());
for (const [i,parts] of slices.entries()) {
  const bytes = disk(packName(i));
  assert.match(speech.packs[i],/^(en|ru)\d+-[a-f0-9]{16}$/);
  assert.equal(speech.packs[i].split('-')[1],createHash('sha256').update(bytes).digest('hex').slice(0,16));
  assert.ok(parts.length && parts.length<=32);
  let offset = 0;
  for (const [start,end] of parts.sort((a,b)=>a[0]-b[0])) {
    assert.equal(start,offset);
    assert.equal(bytes[start],255);
    assert.equal(bytes[start+1]&224,224);
    assert.ok(end>start && end<=bytes.length);
    offset=end;
  }
  assert.equal(offset,bytes.length);
}

// Simulate a platform that resets the category during creation and resume.
const categoryRequests=[], starts=[], decodes=[], voices=[], contexts=[], fetched=[];
const session = navigator.audioSession = new EventTarget();
session.state='inactive';
let category='auto', unsupported=false, mediaElements=0, failure='', delayed, release;
Object.defineProperty(session,'type',{
  get:()=>category,
  set:v=>{
    categoryRequests.push(v);
    if (unsupported && v==='ambient') {
      if (unsupported==='throw') throw Error('Unsupported category');
      return;
    }
    category=v;
  }
});
globalThis.matchMedia=()=>({matches:true});
globalThis.Audio=class { constructor(){mediaElements++;throw Error('Unexpected media session');} };
globalThis.speechSynthesis={
  getVoices:()=>[{lang:'ru-RU',localService:true,name:'Device'}], addEventListener(){}, cancel(){},
  speak(u) { voices.push(u.text);u.onstart();u.onend(); }
};
globalThis.SpeechSynthesisUtterance=class { constructor(text){this.text=text;} };
const tones=[];
const param=()=>({setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}});
const node=()=>({
  gain:param(),
  connect(n){this.next=n;return n;},
  disconnect(){this.next=null;}
});
function audible(n) {
  while (n && n!==contexts.at(-1).destination) n=n.next;
  return !!n;
}
globalThis.AudioContext=class extends EventTarget {
  constructor() {
    super();
    this.initial=category;
    category='auto';
    this.state='suspended';
    this.destination=node();
    this.currentTime=0;
    contexts.push(this);
  }
  async resume(){
    if (failure==='cold-resume') await delay(1450);
    if (failure==='blocked') await new Promise(resolve=>{release=resolve;});
    category='auto';this.state='running';
  }
  async suspend(){this.state='suspended';}
  async close(){this.state='closed';}
  createDynamicsCompressor(){return {...node(),threshold:{},knee:{},ratio:{},attack:{},release:{}};}
  createGain(){return node();}
  createOscillator(){return {...node(),frequency:param(),start(){tones.push(this);},stop(){}};}
  createBufferSource(){
    const ctx=this;
    return {...node(),stop(){},start(){
      starts.push(category);
      if (failure==='stuck') return;
      const end=()=>{ctx.currentTime+=this.buffer.duration;this.onended?.();};
      if (failure==='slow-start') setTimeout(end,980);
      else queueMicrotask(end);
    }};
  }
  decodeAudioData(bytes,ok,bad) {
    decodes.push(Buffer.from(bytes));
    if (failure==='decode') {
      const error=Error('Undecodable audio');
      bad(error);return Promise.reject(error);
    }
    const result={duration:.12};
    ok(result);
    return Promise.resolve(result);
  }
};

const {S}=await import('../../js/store.js');
const d=await import('../../js/data.js');
const a=await import('../../js/audio.js');
const {sayEn,markedSpeech,mixAudioSession,ACU}=await import('../../js/util.js');
const {soloWord,movedForms,ABC}=await import('../../js/drill-words.js');
const jsonFetch=globalThis.fetch;
globalThis.fetch=async (url,opts)=>{
  fetched.push(url);
  if (url===delayed) await new Promise(resolve=>{release=resolve;});
  if (url===failure) return new Response(null,{status:503});
  if (url.endsWith('.json')) return jsonFetch(url,opts);
  return new Response(failure==='short'?disk(url).subarray(0,20):disk(url));
};
assert.deepEqual([S.native,S.tts,S.sfx,S.musicMode,S.hfControls],[true,true,true,false,false]);
for (const kind of ['ignore','throw']) {
  category='auto';unsupported=kind;
  mixAudioSession();
  assert.equal(category,'transient');
}
unsupported=false;
category='auto';
delayed=failure='data/speech.json';
const filesPending=d.courseFiles();
await d.loadData(filesPending,{deferAudio:true});
assert.ok(d.D && !d.audioIndexed() && release);
assert.equal(contexts.length,0,'Startup is silent');
const unavailable=a.speak('дублёнка');
assert.equal(contexts[0].initial,'ambient','Request mixing before opening the graph');
release();
assert.equal(await unavailable,false);
assert.equal(await a.speak('дом'),true,'Volunteer files still work when the speech index fails');
delayed=failure='';
assert.equal(await a.speak('дублёнка'),true);
assert.ok(d.audioIndexed());
assert.equal(fetched.filter(f=>f==='data/speech.json').length,2);
assert.equal(fetched.filter(f=>f==='data/audio.json').length,1);
await d.loadDict();

const allFiles=new Set(), allCards=new Set();
function checkWord(word,saved) {
  assert.ok(a.hasWordAudio(word),word);
  const native=a.recUrls(word);
  if (native) for(const path of native) assert.ok(saved.has(path),word);
  else assert.ok(saved.has(d.speechClip(markedSpeech(word))?.url),word);
}
for (const n of d.ALL_LESSONS()) {
  const saved=new Set(d.lessonAudio([n]));
  for(const f of saved) allFiles.add(f);
  for (const [,word] of ABC) checkWord(word,saved);
  const check = c => {
    allCards.add(c.id);
    checkWord(d.sayOf(c),saved);
    const en=sayEn(c.en);
    if (en) assert.ok(saved.has(d.speechClip(en,'en')?.url),c.id);
    if (c.t==='v') {
      const head=soloWord(c.ru);
      if (head) checkWord(head,saved);
      if (head.includes(ACU) && !head.includes('-'))
        for (const [form] of movedForms(c,head)) checkWord(form,saved);
    }
  };
  for (const c of [...(d.byL[n]||[]),...(d.byLx[n]||[]),...(d.byLn[n]||[])]) check(c);
  for (const id of [...(d.D.vl[n]||[]),...(d.D.vx?.[n]||[])]) {
    const c=d.CARDS['c:'+id];
    check(c);
    assert.ok(a.hasWordAudio(d.spokenForms(c.vb)),id);
    c.vb.np.forEach((f,i)=>{ if (f) check(d.CARDS['f:'+id+':'+i]); });
  }
}
assert.deepEqual(allCards,new Set(Object.keys(d.CARDS)));
for (const f of files) assert.ok(allFiles.has(dir+f),f);
assert.ok(a.hasNative('все') && !a.hasNative('всё') && a.hasWordAudio('всё'));
assert.deepEqual(d.speechClip('я живу'),d.speechClip('я живу́'));
assert.equal(d.speechClip('я узнаю'),null,'An ambiguous stress must not select an arbitrary clip');
assert.notDeepEqual(d.speechClip('я узнаю́'),d.speechClip('я узна́ю'));
const sentence='У Ни́ны две сестры́.';
await d.loadReadings();
const course=d.readingClip(sentence);
assert.ok(d.lessonAudio([18]).includes(course.url));
assert.equal(await a.speak(sentence,{force:true,passage:true,tts:true}),true);
assert.deepEqual(decodes.at(-1),disk(course.url).subarray(course.start,course.end));
assert.equal(await a.speak(sentence,{force:true,recordingsOnly:true}),false);
assert.deepEqual(voices,[]);
assert.equal(await a.speak('всё',{recordingsOnly:true}),false);
assert.equal(await a.speak('все',{recordingsOnly:true}),true);
assert.equal(await a.speak('sheepskin coat',{lang:'en-US'}),true);
assert.equal(await a.speak('я живу́'),true);
const first=d.speechClip('я живу́'), pack=disk(first.url);
assert.deepEqual(decodes.at(-1),pack.subarray(first.start,first.end));
const neighbor=Object.keys(speech.ru).find(t=>d.speechClip(t).url===first.url && d.speechClip(t).start===first.end);
assert.ok(neighbor);
assert.equal(await a.speak(neighbor),true);
assert.deepEqual(decodes.at(-1),pack.subarray(first.end,d.speechClip(neighbor).end));
assert.equal(fetched.filter(f=>f===first.url).length,1,'Two words share a single download');
assert.equal(contexts.length,1);
await contexts[0].suspend();
assert.equal(await a.replyAudio(18),true);
await contexts[0].close();
assert.equal(await a.speak('дом'),true);
assert.equal(contexts.length,2);

// An unavailable clip never falls through to a media element or a device
// voice. The next tap retries instead of reusing a bad download.
for(const [word,kind] of [['Познако́мьтесь','http'],['до́ску','short'],['бэ','decode']]){
  const url=d.speechClip(word).url;
  failure=kind==='http'?url:kind;
  assert.equal(await a.speak(word),false);
  failure='';
  assert.equal(await a.speak(word),true);
  assert.equal(fetched.filter(f=>f===url).length,2);
}
let count=starts.length;
delayed=a.recUrls('а́вгуст')[0];release=null;
const late=a.speak('а́вгуст');
await delay(0);
assert.ok(release);
a.stopSpeak();
release();
assert.equal(await late,false);
delayed='';
assert.equal(starts.length,count,'Canceled fetch cannot play on the next card');
function interrupt(state) {
  session.state=state;
  session.dispatchEvent(new Event('statechange'));
}
Object.assign(S,{soundPack:'court',reverb:false});
a.sfx('good');
const beforeCall=tones.length;
assert.ok(beforeCall>1 && tones.every(audible));
assert.equal(await a.speak('дублёнка',{onstart(){interrupt('interrupted');}}),false);
assert.ok(!tones.some(audible),'A call must discard the whole scheduled fanfare');
count=starts.length;
assert.equal(await a.speak('дом',{force:true}),false);
assert.equal(starts.length,count);
interrupt('inactive');
a.sfx('tap');
assert.ok(tones.length===beforeCall+1 && audible(tones.at(-1)));
assert.ok(!tones.slice(0,beforeCall).some(audible),'No old sounds after the next gesture');
await contexts.at(-1).suspend();
failure='blocked';
a.sfx('good');
interrupt('interrupted');
interrupt('inactive');
release();
await delay(0);
assert.equal(tones.length,beforeCall+1,'A pending resume must not play stale effects');
const stuck=contexts.at(-1);
await stuck.suspend();
failure='cold-resume';
assert.equal(await a.speak('дом'),true,'The first word waits for a slow device resume');
failure='slow-start';
assert.equal(await a.speak('дом'),true,'A cold output device can take longer than the word to start');
assert.equal(stuck,contexts.at(-1));
failure='stuck';
assert.equal(await a.speak('дом'),false,'A stalled clock cannot count as heard');
failure='';
assert.equal(stuck.state,'closed');
assert.equal(await a.speak('дом'),true,'The next tap should recover without a page reload');
assert.notEqual(stuck,contexts.at(-1));
a.sfx('good');
assert.ok(audible(tones.at(-1)));
S.musicMode=true;
a.applySession();
assert.ok(!tones.some(audible),'Quiet mode also stops long effects');
assert.equal(await a.speak('дом'),false);
assert.equal(await a.speak('дом',{force:true,automatic:true}),false);
assert.equal(await a.speak('дом',{force:true}),true);
assert.ok(starts.length>5 && starts.every(v=>v==='ambient'));
assert.ok(categoryRequests.every(v=>v==='ambient'||v==='transient'));
assert.deepEqual([mediaElements,voices],[0,[]]);
S.musicMode=false;
S.native=false;
assert.equal(await a.speak('дом'),true);
assert.deepEqual(voices,['дом'],'Explicit device voice preference is honored');
console.log('Default mixed audio, interruptions, retries and lesson coverage for',allCards.size,'cards and',files.length,'speech packs passed.');
