// Opt-in sync. Each device writes only its own file(s), so simultaneous
// clients can't overwrite each other's contributions. Credentials stay in the form.
import { $, esc } from './util.js';
import { sheet, sheetHead, toast } from './ui.js';
import { ST, readLog, flush } from './store.js';
import { labExport } from './lab.js';
import { trExport } from './translate.js';
import { orExport } from './orus.js';

const encoder=new TextEncoder(), decoder=new TextDecoder();
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
const b64=a=>{
  let s='';
  for(let i=0;i<a.length;i+=8192) s+=String.fromCharCode(...a.subarray(i,i+8192));
  return btoa(s);
};
const un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function keyFor(pass,salt){
  const k=await crypto.subtle.importKey('raw',encoder.encode(pass),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function transform(data,stream) {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
}
export async function seal(snapshot,pass) {
  const salt=bytes(16), iv=bytes(12), zip=typeof CompressionStream!=='undefined';
  let raw=encoder.encode(JSON.stringify(snapshot));
  if(zip) raw=await transform(raw,new CompressionStream('gzip'));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await keyFor(pass,salt),raw);
  return JSON.stringify({v:1,salt:b64(salt),iv:b64(iv),zip,data:b64(new Uint8Array(data))});
}
export async function unseal(payload,pass) {
  const x=JSON.parse(payload);
  if (x.v!==1) throw Error('Unsupported sync version.');
  let raw;
  try { raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(x.iv)},await keyFor(pass,un64(x.salt)),un64(x.data)); }
  catch { throw Error('Check the passphrase and Gist ID. No upload was made.'); }
  if (x.zip) raw=await transform(raw,new DecompressionStream('gzip'));
  const state=JSON.parse(decoder.decode(raw));
  if (state?.v!==3 || !state.cards || !state.meta || !state.lab) throw Error('Incomplete sync data.');
  return state;
}
// The Gist ID, also from a pasted Gist address (its last part).
export const gistId=v=>{const m=/([a-f0-9]{16,64})\/?(?:[?#].*)?$/i.exec(v.trim());return m?m[1]:v.trim();};
const STATUS={401:'GitHub did not accept the token: it may have expired. Make a new one.',403:'The token may lack Gists permission, or GitHub asks to wait a while. Check the token, then try later.',404:'No Gist with this ID for this token. Check the ID, and that the token belongs to the same GitHub account.'};
async function gist(token,id,body) {
  if (id && !/^[a-f0-9]{16,64}$/i.test(id)) throw Error('That is not a Gist ID. Paste the ID or the Gist’s address.');
  let res;
  try { res=await fetch('https://api.github.com/gists'+(id?'/'+id:''),{
    method:body?(id?'PATCH':'POST'):'GET',credentials:'omit',cache:'no-store',redirect:'error',
    headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000)
  }); } catch(e) { throw Error(e&&e.name==='TimeoutError'?'GitHub did not answer within 30 seconds. Try again on a better connection.':'GitHub could not be reached. Check the connection and try again.'); }
  if (!res.ok) throw Error(STATUS[res.status]||'GitHub returned '+res.status+'. Check the token, Gist permissions and ID.');
  return res.json();
}
const partName=(device,i)=>'russian-cards-'+device+'-'+i+'.txt';
export async function exchange({token,pass,id,device,snapshot,merge,request=gist}) {
  if(!token || pass===token || pass.length<14 || !/^[a-f0-9]{16}$/.test(device)) throw Error('Enter a token and a separate passphrase of 14 or more characters.');
  const files={}, old={};
  if(id){
    const remote=await request(token,id);
    if (remote.public!==false || remote.truncated) throw Error('Only complete, secret sync Gists are supported.');
    const senders=new Set();
    for(const [name,file] of Object.entries(remote.files)){
      const m=/^russian-cards-([a-f0-9]{16})-(\d+)\.txt$/.exec(name);
      if (!m || file.truncated || !file.content) throw Error('This Gist contains unrelated or incomplete data. No upload was made.');
      senders.add(m[1]);old[name]=file.content;
    }
    if(!senders.size) throw Error('No study data found.');
    // This device's own file is opened only to check the passphrase, and only when no other device's file has done that already:
    // each opening costs a slow key derivation (600,000 rounds).
    const states=[], read=sender=>{ let content=''; for(let i=0;old[partName(sender,i)];i++) content+=old[partName(sender,i)]; return unseal(content,pass); };
    for (const sender of senders) if (sender!==device) states.push(await read(sender));
    if (!states.length && senders.has(device)) await read(device);
    for (const state of states) await merge(state);
  }
  const encrypted=await seal(await snapshot(),pass);
  for(let offset=0,i=0;offset<encrypted.length;offset+=700000,i++)
    files[partName(device,i)]={content:encrypted.slice(offset,offset+700000)};
  for(const name of Object.keys(old)) if(name.startsWith('russian-cards-'+device+'-') && !files[name]) files[name]=null;
  const result=await request(token,id,id?{files}:{description:'Russian study progress',public:false,files});
  return result.id;
}
// The review history travels for the last year only: the app reads 60 days of it, and the full history stays on each device and in its backups.
const LOG_DAYS = 366;
async function snapshot() {
  flush();
  const {cards,custom,meta,decks,del}=ST, from=Date.now()-LOG_DAYS*864e5;
  return {v:3,cards,custom,meta,decks,del,lab:labExport(),tr:trExport(),or:orExport(),revlog:(await readLog()).filter(r=>r[0]>=from),exams:ST.set.exams};      // or: which Dictionary files hold the words studied, so the other device loads them
}
let busy=false;
export const syncing = () => busy;
export function syncSheet(merge) {
  const id=localStorage.getItem('rc-sync-id')||'', last=localStorage.getItem('rc-sync-date');
  sheet(sheetHead('Sync devices')+`<p class="note">Optional · Your study progress, history, notes and personal cards are encrypted on this device and sent to a secret GitHub Gist. Your painting, sound settings and icon stay local.</p>
    <form id="syncForm" autocomplete="on"><input type="text" name="username" autocomplete="username" value="Russian study sync" hidden aria-hidden="true">
    <div class="grp sync-form">
    <label>Gist ID<input id="syncId" class="inp" placeholder="Leave blank on the first device" value="${esc(id)}" autocapitalize="none"></label>
    <label>GitHub token<input id="syncToken" class="inp" type="password" autocomplete="off" placeholder="Gists read and write only"></label>
    <label>Sync passphrase<input id="syncPass" class="inp" type="password" name="password" autocomplete="current-password" placeholder="At least 14 characters"></label>
    <label id="syncAgainL">The passphrase again<input id="syncAgain" class="inp" type="password" autocomplete="new-password" placeholder="A typo here would lock you out"></label></div>
    <p class="note">Use a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">fine-grained GitHub token</a> with Gists read and write access. Use a separate, unique passphrase and save it safely. The app saves neither secret. A lost passphrase cannot be recovered.</p>
    <p class="note">On another device, enter the same Gist ID and passphrase. Sync before and after studying. For each card the schedule with the most recent real review wins, and notes, stars and flags keep the latest change from either side. Daily totals and XP keep the larger of the two. Test dates travel; study settings stay on each device. Keep a local backup.</p>
    <button class="btn p full" id="runSync" type="submit"></button></form>
    <p class="note" id="syncResult" role="status">${last?'Last sync · '+esc(new Date(+last).toLocaleString()):'Sync is off until you choose to upload.'}</p>`,null,{push:true});
  const run=$('#runSync'),result=$('#syncResult'),field=$('#syncId'),key=$('#syncPass'),auth=$('#syncToken');
  // Retain the originating form. A learner can close the sheet or open
  // another one while the network request is in flight.
  const again=$('#syncAgain'), repeat=$('#syncAgainL');
  const inputs=[field,key,auth,again,run];
  const lock=state=>{for (const input of inputs) input.disabled=state;};
  let uploaded='';
  // The fields sit in a form so the phone's password manager can offer to keep the passphrase (the app itself keeps neither secret).
  const form=$('#syncForm'); if (form && form.addEventListener) form.addEventListener('submit',e=>e.preventDefault());
  if (busy) { lock(true); result.textContent='Syncing…'; }      // reopened while a sync still runs: say so, rather than a button that does nothing
  // A new Gist is sealed with the passphrase typed now, and a typo could never be undone: it is typed twice then.
  const label=()=>{run.textContent=field.value.trim()?'Merge and sync now':'Create secret Gist and upload';repeat.hidden=!!field.value.trim();key.autocomplete=field.value.trim()?'current-password':'new-password';};
  field.oninput=label;label();
  run.onclick=async()=>{
    if (busy) return;
    if (navigator.onLine===false) {
      result.textContent='You’re offline. Your progress stays on this device. Reconnect when you want to sync.';
      return;
    }
    if (!field.value.trim() && key.value!==again.value) {result.textContent='The two passphrases are not the same. Type them again.';return;}
    busy=true;lock(true);result.textContent='Syncing…';
    const got={devices:0,cards:0,reset:false};
    try {
      let device=localStorage.getItem('rc-sync-device');
      if (!device) {device=Array.from(bytes(8),x=>x.toString(16).padStart(2,'0')).join('');localStorage.setItem('rc-sync-device',device);}
      const synced=await exchange({token:auth.value.trim(),pass:key.value,id:gistId(field.value),device,snapshot,merge:async s=>{const o=await merge(s);got.devices++;got.cards+=o?.cards||0;if(o?.reset)got.reset=true;}});
      uploaded=field.value=synced;label();
      localStorage.setItem('rc-sync-id',synced);localStorage.setItem('rc-sync-date',Date.now());
      const from=got.devices?`Merged ${got.devices} other device${got.devices>1?'s':''}: ${got.cards} card record${got.cards===1?'':'s'} changed here${got.reset?', and a reset of all progress made there':''}.`:'No other device has synced to this Gist yet.';
      key.value=auth.value=again.value='';result.textContent='Synced. '+from+' Copy the Gist ID above to your other device.';toast('Progress synced',from,'check');
    } catch(e) {const part=got.devices?' Progress from the other device was already merged here; only the upload failed.':'';result.textContent='Sync stopped. '+e.message+part;if(!run.isConnected) toast('Sync stopped','Open Sync devices to try again','info');}
    finally {
      busy=false;
      lock(false);
      const live=$('#syncForm'), out=$('#syncResult'), visibleId=$('#syncId');
      if (live && live!==form) {
        for (const input of live.querySelectorAll('input,button')) input.disabled=false;
        if (uploaded && visibleId) {
          visibleId.value=uploaded;
          visibleId.oninput?.();
        }
        if (out) out.textContent=result.textContent;
      }
    }
  };
}
