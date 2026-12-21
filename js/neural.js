// This is a device install, independent of synced preferences. A version is
// playable only after every file is verified and present in Cache Storage.
import { speakers, voiceIds } from './voice-choice.js';
import { key, prefix, shared, models, url, cacheURL } from './voice-storage.js';

const states=Object.fromEntries(voiceIds.map(id=>[id,{installed:false,enabled:false,message:'',progress:0}]));
const pref=id=>id==='denis'?key:key+'-'+id;
const anyInstalled=()=>voiceIds.some(id=>states[id].installed);
export const enabledVoices=()=>voiceIds.filter(id=>states[id].enabled);
export const useNeural=()=>voiceIds.some(id=>states[id].enabled);
export const voiceNames=()=>enabledVoices().map(id=>speakers[id].name).join(', ');
export const voiceSize=id=>((models[id][1]+(anyInstalled()?0:shared.reduce((n,f)=>n+f[1],0)))/1e6).toFixed(1)+' MB';
let controller, downloading;
const capable=()=>{
  try {
    return !!(globalThis.caches && globalThis.crypto?.subtle && globalThis.Worker &&
      globalThis.DecompressionStream && globalThis.WebAssembly && globalThis.BigInt64Array);
  } catch { return false; }
};
const changed=(id=null)=>document.dispatchEvent(new CustomEvent('rc-voice',{detail:id}));
export const voiceState=(id='denis')=>({...states[id],busy:downloading===id,locked:!!downloading,available:capable()});
async function restore() {
  try {
    if (!capable() || !await caches.has(key)) return;
    const cache=await caches.open(key);
    const present=async file=>!!await cache.match(cacheURL(file));
    const complete=(await Promise.all(shared.map(present))).every(Boolean);
    for (const id of voiceIds) {
      const state=states[id];
      if (complete && await present(models[id])) {
        state.installed=true;
        state.enabled=localStorage.getItem(pref(id))!=='off';
      } else if (localStorage.getItem(pref(id))) {
        state.message='Incomplete voice. Download again to repair it.';
      }
    }
    changed();
  } catch { /* Private browsing may deny access. */ }
}
export const voiceReady=restore();

async function download(cache,file,offset,total,signal,id) {
  const [,length,sha]=file, state=states[id];
  const res=await fetch(url(file),{cache:'no-store',signal});
  if (!res.ok) throw Error('Voice file unavailable');
  const bytes=new Uint8Array(length), reader=res.body.getReader();
  let at=0;
  for (;;) {
    const {done,value}=await reader.read();
    if (done) break;
    bytes.set(value,at);
    at+=value.length;
    const pct=Math.floor(99*(offset+at)/total);
    if (pct!==state.progress) { state.progress=pct; changed(id); }
  }
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  if (at!==length || Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')!==sha)
    throw Error('Incorrect voice file');
  if (signal.aborted) throw Error('Canceled');
  await cache.put(cacheURL(file),new Response(bytes));
}
export async function installVoice(id='denis') {
  await voiceReady;
  const state=states[id];
  if (downloading || !voiceIds.includes(id) || state.installed || !capable()) return;
  downloading=id;
  controller=new AbortController();
  const {signal}=controller;
  state.message=''; state.progress=0; changed();
  const timer=setTimeout(()=>controller.abort(),300000);
  let cache;
  try {
    cache=await caches.open(key);
    const paths=new Set((await cache.keys()).map(req=>req.url));
    const files=[...shared.filter(f=>!paths.has(cacheURL(f))),models[id]];
    const total=files.reduce((n,f)=>n+f[1],0);
    let offset=0;
    for (const file of files) {
      await download(cache,file,offset,total,signal,id);
      offset+=file[1];
    }
    if (signal.aborted) throw Error('Canceled');
    localStorage.setItem(pref(id),'on');
    state.installed=state.enabled=true;
    // Reclaim obsolete versions only once the new download succeeds.
    for (const name of await caches.keys().catch(()=>[])) if (name.startsWith(prefix) && name!==key)
      await caches.delete(name).catch(()=>{});
  } catch {
    state.message=signal.aborted?'Download stopped.':'Download failed. Check free space and connection, then retry.';
    if (cache) await cache.delete(cacheURL(models[id])).catch(()=>{});
    if (!anyInstalled()) await caches.delete(key).catch(()=>{});
  } finally {
    clearTimeout(timer);
    controller=downloading=null;
    changed();
  }
}
export function cancelVoiceDownload(id=downloading) { if (id===downloading) controller?.abort(); }
export async function setVoiceMode(mode,id='denis') {
  await voiceReady;
  const state=states[id];
  if (downloading || !state?.installed || !['on','off','remove'].includes(mode)) return;
  release();
  state.message='';
  try {
    if (mode==='remove') {
      const cache=await caches.open(key);
      await cache.delete(cacheURL(models[id]));
      state.installed=state.enabled=false;
      localStorage.removeItem(pref(id));
      if (!anyInstalled()) await caches.delete(key);
    } else {
      localStorage.setItem(pref(id),mode);
      state.enabled=mode==='on';
    }
  } catch { state.message='Could not update this voice. Check browser storage.'; }
  changed();
}

// One in-flight phrase and one warm model. Stop cancels synthesis as well
// as playback. Never hand a failed or interrupted phrase to system speech.
let worker, active, seq=0, idleTimer;
// A few recent phrases for instant replays. Cap memory at 4 MiB and
// discard the audio along with the worker after inactivity.
const replay=new Map();
function release() {
  clearTimeout(idleTimer);
  replay.clear();
  worker?.terminate(); worker=null;
  active?.(null);
}
export function cancelSynthesis() { if (active) release(); }
export function renderVoice(text,rate,voice='denis') {
  if (!states[voice]?.installed || active) return Promise.resolve(null);
  clearTimeout(idleTimer);
  const clip=voice+'|'+rate+'|'+text;
  if (replay.has(clip)) {
    idleTimer=setTimeout(release,90000);
    return Promise.resolve(replay.get(clip));
  }
  return new Promise(resolve=>{
    const id=++seq;
    const timer=setTimeout(release,60000);
    active=data=>{
      clearTimeout(timer);
      active=null;
      if (worker) idleTimer=setTimeout(release,90000);
      if (data) {
        replay.set(clip,data);
        let size=0;
        for (const samples of replay.values()) size+=samples.byteLength;
        while (size>4*1024*1024) {
          const oldest=replay.keys().next().value;
          size-=replay.get(oldest).byteLength;
          replay.delete(oldest);
        }
      }
      resolve(data);
    };
    try {
      const w=worker ||= new Worker(new URL('./voice-worker.js',import.meta.url),{type:'module'});
      w.onerror=w.onmessageerror=()=>{ if (worker===w) release(); };
      w.onmessage=({data})=>{
        if (worker!==w || data.id!==id) return;
        if (data.error || !data.data) release();
        else active?.(data.data);
      };
      w.postMessage({id,text,rate,voice});
    } catch { release(); }
  });
}
