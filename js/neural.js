// This is a device install, independent of synced preferences. A version is
// playable only after every file is verified and present in Cache Storage.
import { voiceFiles } from './voice-files.js';
const root=new URL('../',import.meta.url);
const prefix='rc-voice-'+encodeURIComponent(root.pathname)+'-';
const key=prefix+voiceFiles.map(f=>f[2].slice(0,12)).join('-');
const total=voiceFiles.reduce((n,f)=>n+f[1],0);
export const voiceSize=(total/1e6).toFixed(1)+' MB';
let installed=false, enabled=false, controller, message='', progress=0;
const capable=()=>{
  try {
    return !!(globalThis.caches && globalThis.crypto?.subtle && globalThis.Worker &&
      globalThis.DecompressionStream && globalThis.WebAssembly && globalThis.BigInt64Array);
  } catch { return false; }
};
const changed=()=>document.dispatchEvent(new Event('rc-voice'));
export const voiceState=()=>({installed,enabled,message,progress,busy:!!controller,available:capable()});
export const useNeural=()=>enabled;
const url=p=>new URL(p,root).href;
async function restore() {
  try {
    if (!capable() || !await caches.has(key)) return;
    const cache=await caches.open(key);
    const present=await Promise.all(voiceFiles.map(async ([path])=>!!await cache.match(url(path))));
    if (!present.every(Boolean)) {
      message='Incomplete voice. Download again to repair it.';
    } else {
      installed=true;
      enabled=localStorage.getItem(key)!=='off';
    }
    changed();
  } catch { /* Private browsing may deny access. */ }
}
export const voiceReady=restore();

async function download(cache,[path,length,sha],offset,signal) {
  const res=await fetch(url(path),{cache:'no-store',signal});
  if (!res.ok) throw Error('Voice file unavailable');
  const bytes=new Uint8Array(length), reader=res.body.getReader();
  let at=0;
  for (;;) {
    const {done,value}=await reader.read();
    if (done) break;
    bytes.set(value,at);
    at+=value.length;
    const pct=Math.floor(99*(offset+at)/total);
    if (pct!==progress) { progress=pct; changed(); }
  }
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  if (at!==length || Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')!==sha)
    throw Error('Incorrect voice file');
  if (signal.aborted) throw Error('Canceled');
  await cache.put(url(path),new Response(bytes));
}
export async function installVoice() {
  await voiceReady;
  if (controller || installed || !capable()) return;
  controller=new AbortController();
  const {signal}=controller;
  message=''; progress=0; changed();
  const timer=setTimeout(()=>controller.abort(),300000);
  try {
    const cache=await caches.open(key);
    let offset=0;
    for (const file of voiceFiles) {
      await download(cache,file,offset,signal);
      offset+=file[1];
    }
    if (signal.aborted) throw Error('Canceled');
    localStorage.setItem(key,'on');
    installed=enabled=true;
    // Reclaim obsolete versions only once the new download succeeds.
    for (const name of await caches.keys().catch(()=>[])) if (name.startsWith(prefix) && name!==key)
      await caches.delete(name).catch(()=>{});
  } catch {
    message=signal.aborted?'Download stopped.':'Download failed. Check free space and connection, then retry.';
    await caches.delete(key).catch(()=>{});
  } finally {
    clearTimeout(timer);
    controller=null;
    changed();
  }
}
export function cancelVoiceDownload() { controller?.abort(); }
export async function setVoiceMode(mode) {
  await voiceReady;
  if (controller || !installed) return;
  release();
  message='';
  try {
    if (mode==='remove') {
      await caches.delete(key);
      installed=enabled=false;
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key,mode);
      enabled=mode==='on';
    }
  } catch { message='Could not update this voice. Check browser storage.'; }
  changed();
}

// One in-flight phrase and one warm model. Stop cancels synthesis as well
// as playback. Never hand a failed or interrupted phrase to system speech.
let worker, active, seq=0, idleTimer;
function release() {
  clearTimeout(idleTimer);
  worker?.terminate(); worker=null;
  active?.(null);
}
export function cancelSynthesis() { if (active) release(); }
export function renderVoice(text,rate) {
  if (!installed || active) return Promise.resolve(null);
  clearTimeout(idleTimer);
  return new Promise(resolve=>{
    const id=++seq;
    const timer=setTimeout(release,60000);
    active=data=>{
      clearTimeout(timer);
      active=null;
      if (worker) idleTimer=setTimeout(release,90000);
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
      w.postMessage({id,text,rate,cache:key});
    } catch { release(); }
  });
}
