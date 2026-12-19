// No microphone, no network. Hold permission across two concurrent screens,
// then simulate a failed start, a failed stop and a missing stop event.
import './shim.mjs';
import assert from 'node:assert/strict';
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
console.log('Microphone handoff, track shutdown, stale grants, capture failures and timeouts passed.');
