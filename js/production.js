import { keypad } from './keyboard.js';
// One authored listening cue and open-ended task per course or review lesson.
// The signed-off result is a self-report. It never changes card scheduling.
import { $, esc, ic, ruH, shuffle } from './util.js';
import { S, META, save } from './store.js';
import { lessonLabel } from './data.js';
import { speak, stopSpeak, playBlob, replyVoices, replyAudio, noRuVoice, applySession } from './audio.js';
import { sheet, sheetHead, sheetOpen, closeSheet, toast } from './ui.js';
import { timeStep, sample } from './checkpoint.js';

let prompts, task;
const current = t => t && t===task && !!$('#replyBox');
const tell = msg => { const el=$('#replyStatus'); if (el) el.textContent=msg; };
function endTake(t,discard=false) {
  if (discard) {
    t.attempt=(t.attempt||0)+1;
    t.blob=null; t.pending=false;
  }
  clearTimeout(t.cap);
  if (t.rec && t.rec.state!=='inactive') { try { t.rec.stop(); } catch {} }
  t.stream?.getTracks().forEach(track=>track.stop());
  t.stream=null; t.rec=null;
  applySession();
}
function dispose(t) {
  if (task!==t) return;
  task=null; stopSpeak(); endTake(t,true);
  if (t.step) window.dispatchEvent(new CustomEvent('rc-closed',{detail:{today:true,kind:'reply',n:t.rated?1:0}}));
}
function counts(rs) {
  const first=rs.filter(r=>r.fresh && r.detail>=0 && r.plays===1);
  const rated=rs.filter(r=>r.rated>=0);
  const byVoice=new Map();
  for (const r of first) {
    const a=byVoice.get(r.speaker)||[0,0,0,0]; a[0]+=r.detail; a[1]++;
    if (r.rated>=0) { a[2]+=r.rated; a[3]++; }
    byVoice.set(r.speaker,a);
  }
  return `${rated.length} replies · ${rated.filter(r=>r.rated===1).length} self-rated clear${first.length ? '<br>New cues, one play<br>'+[...byVoice].map(([v,a])=>`${esc(v)} · detail ${a[0]}/${a[1]} · clear reply ${a[3]?a[2]+'/'+a[3]:'—'}`).join('<br>'):''}`;
}
// Keep a small, bounded log. Mark exposure on playback or reading, even if
// the learner leaves before answering. Never persist audio or typed drafts.
function log(t) {
  const list=META.replies??=[];
  const row={at:t.at,n:t.n,kind:t.kind,fresh:t.fresh,speaker:t.speaker,plays:t.plays,detail:t.detail,rated:t.rating};
  if (!t.saved) { list.unshift(row); t.saved=true; } else {
    const i=list.findIndex(x=>x.at===t.at && x.n===t.n); if (i>=0) list[i]=row;
  }
  list.splice(200); save();
}
export function openReply(n,step=null,kind=null) {
  if (task) return;
  const t=task={n,step,at:Date.now(),speaker:'',plays:0,detail:-1,rating:-1};
  sheet(`${sheetHead('Try in Russian','')}<section id="replyBox" class="reply-box"><p role="status">Loading Lesson ${esc(lessonLabel(n))}…</p></section>`, ()=>dispose(t), {push:!kind && sheetOpen(),keep:!!kind});
  const load=async()=>{
    try {
      prompts??=await fetch('data/prompts.json').then(r=>{ if(!r.ok) throw new Error(); return r.json(); });
      if (!Array.isArray(prompts[n])) throw Error('Missing prompt');
    } catch {
      if (current(t)) $('#replyBox').innerHTML='<p role="status">Couldn’t load this prompt. Check the connection and retry.</p><button class="btn p full" data-act="replyRetry">Try again</button><button class="btn s full" data-act="closeSheet">Back</button>';
      return;
    }
    if (!current(t)) return;
    const [title,prompt,follow,check,scenario,clip,source]=prompts[n];
    t.kind=kind || 'clip'; t.source=source;
    const native=t.kind==='clip';
    const cue=t.cue=native?clip:scenario;
    t.fresh=!(META.replies||[]).some(r=>r.n===n && r.kind===t.kind);
    const voices=replyVoices().slice(0,5);
    const prev=(META.replies||[]).filter(r=>r.n===n);
    const at=voices.length ? prev.length%voices.length : 0;
    $('#replyBox').innerHTML=`<p class="note">Lesson ${lessonLabel(n)} · Supplemental speaking practice</p>
      <h2>${esc(title)}</h2>
      <div id="replyHear" class="panel">
      <div class="seg" role="group" aria-label="Listening cue">
      <button data-act="replyCue" data-k="clip" aria-pressed="${native}" class="${native?'on':''}">Recording</button>
      <button data-act="replyCue" data-k="scenario" aria-pressed="${!native}" class="${native?'':'on'}">Scenario</button></div>
      <b>Listen for a detail</b>
      <p>${esc(cue[1])}</p>
      ${native||voices.length?`<label>Voice<select id="replyVoice" class="inp">${native?`<option value="recording" selected>${esc(source.by)} · recording</option>`:''}${voices.map((v,i)=>`<option value="${esc(v.name)}"${!native && i===at?' selected':''}>${esc(v.name)} · ${v.localService?'on device':'network possible'}</option>`).join('')}</select></label>`:''}
      <div class="frow"><button class="btn s" data-act="replyListen">${ic('speaker')}Listen</button><button class="btn s" data-act="replyListen" data-slow="1">Slow</button></div>
      <div class="grp" id="replyOpts" hidden>${shuffle([0,1,2]).map(i=>`<button class="row" data-act="replyPick" data-v="${i}">${esc(cue[i+2])}</button>`).join('')}</div>
      <button class="lnk" id="replyRead" data-act="replyRead">Read instead</button>
      <div id="replyText" hidden>${ruH(cue[0])}</div>
      ${native?`<details class="note"><summary>Recording credits</summary>
      <a href="https://tatoeba.org/en/sentences/show/${source.id}" target="_blank" rel="noopener noreferrer">Tatoeba #${source.id}</a> · audio by ${esc(source.by)} · <a href="https://creativecommons.org/${source.license==='CC BY 4.0'?'licenses/by/4.0':'publicdomain/zero/1.0'}/" target="_blank" rel="noopener noreferrer">${esc(source.license)}</a> · text by ${esc(source.author)} · <a href="https://creativecommons.org/licenses/by/2.0/fr/" target="_blank" rel="noopener noreferrer">CC BY 2.0 FR</a></details>`:''}</div>
      <p class="note" id="replyStatus" role="status">${!native && noRuVoice()?'No usable Russian voice. Read the cue to continue.':t.fresh?'New cue. Try answering after one play.':'Review cue. Try another speed or voice.'}</p>
      <section id="replyTry" hidden>
      <h3>Now make it your own</h3><p>${esc(prompt)}</p>
      <label for="replyDraft">Your answer <small>Optional</small></label>
      <textarea id="replyDraft" ${S.kbd?'data-cyrillic readonly inputmode="none"':''} class="inp" rows="3" lang="ru" autocomplete="off" autocorrect="off" spellcheck="false"></textarea>${S.kbd?keypad('padText'):''}
      <div class="frow"><button class="btn s" id="replyRec" data-act="replyRecord">${ic('mic')}Record</button>
      <button class="btn s" id="replyPlay" data-act="replyPlay" disabled>Replay</button><button class="btn s" id="replyDrop" data-act="replyDrop" disabled>Discard</button></div>
      <p class="note" id="takeNote" role="status">Up to 45 seconds. Your voice and draft stay in memory and disappear on close.</p>
      <button class="btn p full" id="replyReveal" data-act="replyReveal">Show the follow-up</button>
      <div id="replyCheck" hidden><h3>One more change</h3><p>${esc(follow)}</p><h3>Check your reply</h3><p>${esc(check)}</p>
      <p class="note">Self-assessment only. No change to card grades.</p>
      <div class="frow"><button class="btn s" data-act="replyRate" data-v="0">Needs work</button><button class="btn p" data-act="replyRate" data-v="1">Clear reply</button></div></div></section>
      ${prev.length?`<p class="note">This lesson · ${counts(prev)}</p>`:''}`;
    timeStep(step);
  };
  return load();
}
function reveal(t) {
  log(t); t.revealed=true;
  for (const btn of $('#replyHear').querySelectorAll('[data-act=replyCue]')) btn.disabled=true;
  $('#replyOpts').hidden=true; $('#replyRead').hidden=true; $('#replyText').hidden=false; $('#replyTry').hidden=false;
  tell(t.detail<0?'Reading practice · listening unassessed':(t.detail?'Correct. ':'Listen again. ')+t.cue[2]+' · '+t.plays+(t.plays===1?' play':' plays'));
  $('#replyTry h3').tabIndex=-1; $('#replyTry h3').focus();
}
function recState(t,msg) {
  if (!current(t)) return;
  $('#replyRec').textContent=t.pending?'Starting…':t.rec?'Stop':t.blob?'Record again':'Record';
  $('#replyRec').disabled=!!t.pending;
  $('#replyPlay').disabled=$('#replyDrop').disabled=!t.blob || !!t.rec || !!t.pending;
  $('#takeNote').textContent=msg;
}
async function record(t) {
  if (!current(t) || t.pending) return;
  if (t.rec) {
    t.pending=true; recState(t,'Finishing recording…'); endTake(t);
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder!=='function') {
    recState(t,'Recording is unavailable here. Speak aloud or type your reply.');
    return;
  }
  const id=t.attempt=(t.attempt||0)+1;
  const active=()=>current(t) && id===t.attempt;
  stopSpeak(); t.pending=true; recState(t,'Waiting for the microphone…');
  try {
    try { if (navigator.audioSession) navigator.audioSession.type='play-and-record'; } catch {}
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});
    if (!active() || document.hidden) {
      stream.getTracks().forEach(a=>a.stop());
      if (active()) { applySession(); t.pending=false; recState(t,'Recording cancelled.'); }
      return;
    }
    t.stream=stream;
    const rec=t.rec=new MediaRecorder(stream), chunks=[];
    rec.ondataavailable=e=>{ if (active() && e.data?.size) chunks.push(e.data); };
    rec.onstop=()=>{
      if (!active()) return;
      endTake(t); t.pending=false;
      if (chunks.length) t.blob=new Blob(chunks,{type:rec.mimeType});
      recState(t,chunks.length?'Replay your take and compare it with the cue.':'No audio captured. Try again.');
    };
    rec.onerror=()=>{
      if (!active()) return;
      endTake(t,true); recState(t,'Recording stopped. You can continue without a microphone.');
    };
    rec.start(); t.pending=false;
    t.cap=setTimeout(()=>{ if (active() && t.rec) { t.pending=true; recState(t,'Finishing recording…'); endTake(t); } },45000);
    recState(t,'Recording… Tap Stop when you finish.');
  } catch {
    if (!active()) return;
    endTake(t); t.pending=false; recState(t,'Microphone unavailable. Speak aloud or type your reply.');
  }
}
document.addEventListener('visibilitychange',()=>{
  if (document.hidden && task && (task.rec || task.pending)) {
    endTake(task,true); recState(task,'Recording cancelled when you left the app.');
  }
});
window.addEventListener('pagehide',()=>{
  if (task) {
    endTake(task,true); recState(task,'Recording discarded.');
    const d=$('#replyDraft'); if(d) d.value='';
  }
});
export const REPLY_ACT = {
  replyRetry() {
    if (!task) return;
    const t=task; task=null; prompts=null;
    return openReply(t.n,t.step,t.kind||'clip');
  },
  replyOpen(el) { return openReply(+el.dataset.n); },
  replyCue(el) {
    if (!task || task.revealed || el.dataset.k===task.kind) return;
    const t=task;
    t.token=(t.token||0)+1; task=null; stopSpeak();
    // Replace this sheet in place, preserving the lesson underneath it.
    return openReply(t.n,t.step,el.dataset.k);
  },
  async replyListen(el) {
    const t=task; if (!current(t) || t.pending || t.rec) { if (t?.rec) tell('Stop recording before listening.'); return; }
    const speaker=$('#replyVoice')?.value||'', token=t.token=(t.token||0)+1;
    tell('Playing…');
    const ok=speaker==='recording'?await replyAudio(t.n,!!el.dataset.slow):await speak(t.cue[0],{force:true,tts:true,speaker,rate:el.dataset.slow ? .72 : 1});
    if (!current(t) || token!==t.token) return;
    if (!ok) return tell('No audio played. Try again or read the cue.');
    if (t.revealed) return tell('Compare the cue with your own reply.');
    if (!t.plays) t.speaker=speaker==='recording'?t.source.by:speaker||'Device default';
    t.plays++; log(t); $('#replyOpts').hidden=false;
    tell('Choose the detail you heard. Plays · '+t.plays);
  },
  replyRead() { if (task && !task.revealed) { stopSpeak(); task.token=(task.token||0)+1; reveal(task); } },
  replyPick(el) { if (!task?.plays || task.revealed) return; stopSpeak(); task.token++; task.detail=+(+el.dataset.v===0); reveal(task); },
  replyRecord() { return record(task); },
  async replyPlay() {
    const t=task;
    if (!t?.blob || t.rec || t.pending) return;
    const token=t.token=(t.token||0)+1;
    recState(t,'Replaying your recording…');
    const ok=await playBlob(t.blob);
    if (current(t) && token===t.token && t.blob && !t.rec && !t.pending) {
      recState(t,ok?'Replay finished. Compare it with the cue.':'Couldn’t replay. Record another take or continue aloud.');
    }
  },
  replyDrop() { if (!task || task.rec || task.pending) return; stopSpeak(); task.blob=null; recState(task,'Recording discarded.'); },
  replyReveal(el) { el.hidden=true; $('#replyCheck').hidden=false; $('#replyCheck h3').tabIndex=-1; $('#replyCheck h3').focus(); },
  replyRate(el) {
    const t=task; if (!current(t) || t.rated) return;
    t.rated=true; t.rating=+el.dataset.v; log(t);
    if (t.step) { sample(t.step); t.step.done=1; t.step.res=t.rating?'Self-rated clear':'Marked for more practice'; META.td.updated=Date.now(); save(); }
    closeSheet(); if (!t.step) toast('Self-assessment saved',t.rating?'Clear reply':'Keep practicing','check');
  },
};
