// In-memory microphone capture shared by Speak and Try in Russian.
// A permission request can outlive its card or screen. A late grant only
// stops its own tracks. It must never release or deliver a newer take.
import { recordingSession, stopSpeak } from './audio.js';

let active;

function stopTracks(stream) {
  try { stream?.getTracks().forEach(track=>track.stop()); } catch {}
}

function update(r, state, note, blob=null) {
  r.state=state;
  r.change(r.owner,state,note,blob);
}

function release(r) {
  clearTimeout(r.timer);
  const current = active===r;
  if (current) active=null;
  stopTracks(r.stream);
  try { if (r.rec && r.rec.state!=='inactive') r.rec.stop(); } catch {}
  if (current && r.stream) recordingSession(false);
}

export function cancelCapture(owner, note) {
  const r=active;
  if (!r || r.owner!==owner) return;
  release(r);
  if (note) update(r,'',note);
}
function leave() {
  if (active) cancelCapture(active.owner,'Recording cancelled when you left the screen.');
}
document.addEventListener('visibilitychange',()=>{ if (document.hidden) leave(); });
window.addEventListener('pagehide',leave);

function finish(r) {
  if (active!==r || r.state!=='recording') return;
  clearTimeout(r.timer);
  update(r,'finishing','Finishing recording…');
  // A broken recorder should not leave Stop stuck or the microphone on.
  r.timer=setTimeout(()=>{
    if (active===r) cancelCapture(r.owner,'No recording received. Try again.');
  },3000);
  try {
    if (r.rec.state!=='inactive') r.rec.stop();
    stopTracks(r.stream);
    if (active===r) recordingSession(false);
  } catch {
    if (active===r) cancelCapture(r.owner,'Recording failed. Try again.');
  }
}

export const capturing = owner => !!active && active.owner===owner;
export async function toggleCapture(owner,seconds,change) {
  if (capturing(owner)) return finish(active);
  leave();
  if (typeof MediaRecorder!=='function' || !navigator.mediaDevices?.getUserMedia) {
    change(owner,'','Recording unavailable on this device.');
    return;
  }
  stopSpeak();
  const r=active={owner,change};
  update(r,'waiting','Waiting for the microphone…');
  try {
    r.stream=await navigator.mediaDevices.getUserMedia({audio:true});
    if (active!==r) { stopTracks(r.stream); return; }
    if (document.hidden) return leave();
    recordingSession(true);
    const type=MediaRecorder.isTypeSupported &&
      ['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
    const rec=r.rec=type ? new MediaRecorder(r.stream,{mimeType:type}) : new MediaRecorder(r.stream);
    const chunks=[];
    rec.ondataavailable=e=>{ if (active===r && e.data?.size) chunks.push(e.data); };
    rec.onerror=()=>{ if (active===r) cancelCapture(owner,'Recording stopped. Try again.'); };
    rec.onstop=()=>{
      if (active!==r) return;
      release(r);
      if (!chunks.length) return update(r,'','No audio captured. Try again.');
      const blob=new Blob(chunks,{type:rec.mimeType || chunks[0].type || 'audio/mp4'});
      update(r,'','Replay your take and compare it with the cue.',blob);
    };
    rec.start();
    if (active!==r) return;
    r.timer=setTimeout(()=>finish(r),seconds*1000);
    update(r,'recording','Recording… Tap Stop when you finish.');
  } catch {
    if (active===r) cancelCapture(owner,r.stream ? 'Recording could not start. Try again.' : 'Microphone unavailable. Check your browser permissions.');
  }
}
