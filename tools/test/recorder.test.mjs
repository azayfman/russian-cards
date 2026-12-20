// No microphone, no network. Hold permission across two concurrent screens,
// then simulate a failed start, a failed stop and a missing stop event.
import './shim.mjs';
import assert from 'node:assert/strict';
import { playBlob, stopSpeak } from '../../js/audio.js';
import { cancelCapture, capturing, toggleCapture } from '../../js/recorder.js';

const events=[];
const log=(owner,state,note,blob)=>events.push({owner,state,note,size:blob?.size});
const a={}, b={};
const stream=()=>{
  const track={live:true,stop(){this.live=false;}};
  return {track,getTracks:()=>[track]};
};
const first=stream(), second=stream();
const faults={};
let recorder, permit;
navigator.audioSession={type:'ambient'};
navigator.mediaDevices={getUserMedia:()=>new Promise(r=>{permit=r;})};
globalThis.MediaRecorder=class {
  state='inactive';
  constructor(){recorder=this;}
  start(){ if (faults.start) throw Error('busy'); this.state='recording'; }
  stop(){
    if (faults.stop) throw Error('closed');
    this.state='inactive';
  }
  deliver(){
    this.ondataavailable({data:new Blob(['take'])});
    this.onstop();
  }
};
const t1=toggleCapture(a,10,log);
const grantFirst=permit;
const t2=toggleCapture(b,10,log);
permit(second); await t2;
assert.equal(capturing(a),false);
assert.equal(capturing(b),true);
assert.equal(events.at(-1).state,'recording');
grantFirst(first); await t1;
assert.equal(first.track.live,false);
assert.equal(second.track.live,true);
assert.equal(navigator.audioSession.type,'play-and-record');
await toggleCapture(b,10,log);
assert.equal(second.track.live,false);
assert.equal(events.at(-1).state,'finishing');
recorder.deliver();
assert.equal(events.at(-1).size,4);
assert.equal(capturing(b),false);
assert.notEqual(navigator.audioSession.type,'play-and-record');
assert.equal(events.filter(x=>x.size).length,1);

for (const failure of ['start','stop','cancel','timeout','error']) {
  const src=stream();
  faults[failure]=true;
  const task=toggleCapture(a,10,log);
  permit(src); await task;
  if (failure==='cancel') cancelCapture(a);
  if (failure==='error') recorder.onerror();
  if (failure==='stop') await toggleCapture(a,10,log);
  if (failure==='timeout') {
    const real=globalThis.setTimeout;
    let alarm;
    try {
      globalThis.setTimeout=fn=>{alarm=fn;};
      await toggleCapture(a,10,log);
      assert.equal(src.track.live,false);
      alarm();
    } finally { globalThis.setTimeout=real; }
  }
  assert.equal(capturing(a),false,failure);
  assert.equal(src.track.live,false,failure);
  assert.notEqual(navigator.audioSession.type,'play-and-record',failure);
  recorder.deliver();
  assert.equal(events.filter(x=>x.size).length,1,'late data after '+failure);
  delete faults[failure];
}
// A hung decoder must not leave the learner waiting forever. Replaying
// after cancellation cannot play a stale clip when the decoder wakes up.
{
  const sample = new Blob(['audio'],{type:'audio/mp4'});
  const real = globalThis.setTimeout;
  let decoded, alarm, fallback=0, started=0, stopped=0;
  const soundNode = () => ({
    connect(next){ return next; }, gain:{}, threshold:{}, knee:{}, ratio:{}, attack:{}, release:{},
    start(){ started++; }, stop(){ stopped++; }
  });
  globalThis.AudioContext = class {
    state='running';
    createDynamicsCompressor=soundNode;
    createGain=soundNode;
    createBufferSource=soundNode;
    decodeAudioData(){ return new Promise(r=>{ decoded=r; }); }
  };
  globalThis.Audio = class {
    play(){ fallback++; queueMicrotask(()=>this.onended?.()); return Promise.resolve(); }
    pause(){}
  };
  const tick = () => new Promise(r=>setImmediate(r));
  try {
    globalThis.setTimeout=(fn,d,...args)=>{
      if (d===4000) { alarm=fn; return; }
      const id=real(fn,d,...args);
      id.unref();
      return id;
    };
    const first=playBlob(sample);
    await tick();
    const stale=decoded;
    stopSpeak();
    assert.equal(await first,false);
    const second=playBlob(sample);
    await tick();
    stale({duration:1});
    await tick();
    assert.equal(started,0);
    alarm();
    assert.equal(await second,true);
    assert.equal(fallback,1);
    decoded({duration:1});
    await tick();
    assert.equal(started,0);
    const third=playBlob(sample);
    await tick();
    decoded({duration:1});
    await tick();
    assert.equal(started,1);
    stopSpeak();
    assert.equal(await third,false);
    assert.equal(stopped,1);
    assert.equal(fallback,1);
  } finally { globalThis.setTimeout=real; }
}
console.log('Microphone handoff, track shutdown, late grants, capture, cancellation and decoder timeouts passed.');
