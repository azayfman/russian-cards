import { $, ic } from './util.js';
import { offlineStatus, mediaChoice } from './offline.js';
// main.js fills this in: how much of its storage the progress uses, and whether the browser keeps it for good.
export const ROOM = { info: null };

const bytes = n => (+n||0).toLocaleString('en-US')+' bytes';
export function mediaSettings(lesson) {
  const saved=mediaChoice(), [audio,art]=saved.split(':');
  const select=(id,label,value,items)=>`<label class="row col"><span>${label}</span><select id="${id}" class="inp">${items.map(([k,title])=>`<option value="${k}"${k===value?' selected':''}>${title}</option>`).join('')}</select></label>`;
  return `<div class="row"><i class="lead">${ic('cloud')}</i><span id="offl">Checking offline copy…<small id="offl2"></small></span></div>
  <div class="row col" id="offParts"></div>
  ${select('offAudio','Recordings',audio,[['none','On demand'],['lesson','Lesson '+lesson],['audio','All recordings']])}
  ${select('offArt','Paintings',art,[['none','On demand'],['painting','Current painting'],['favorites','Current and favorites'],['gallery','Full gallery']])}
  <button class="row" data-act="offline"><i class="lead">${ic('download')}</i><span>Save or resume<small id="offSize">Only missing files are downloaded.</small></span></button>`;
}
function updateSize() {
  const size=$('#offSize');
  if (!size || !saved?.part) return;
  const p=saved.part;
  const left=(p.core.left||0)+(p[$('#offAudio')?.value]?.left||0)+(p[$('#offArt')?.value]?.left||0);
  size.textContent=`${bytes(left)} to save or verify. The course updates automatically. Changing the selection keeps downloaded files.`;
}
if (typeof document!=='undefined') document.addEventListener('change',e=>{ if (['offAudio','offArt'].includes(e.target?.id)) updateSize(); });
let saved = null, course = null, media = null, check = 0, room = '';
export function indicator(status, activity, online) {
  if (activity && online) {
    const {phase, done, total} = activity;
    const percent = Math.min(99, Math.floor(100 * done / Math.max(1,total)));
    return {state:'saving', icon:'download', text:phase === 'course' ? 'Saving app' : 'Downloading', percent};
  }
  if (!status && !activity) return {state:'checking', icon:'cloud', text:'Checking offline copy'};
  if (status?.ready && !activity) return {state:'ready', icon:'check', text:'Ready offline'};
  if (!activity && status?.choiceReady) return {state:'ready',icon:'check',text:'Course saved'};
  if (!activity && status?.checkFailed) return {state:'waiting', icon:'cloud', text:'Offline check paused'};
  if (!activity && status?.coursePaused) return {state:'waiting', icon:'cloud', text:'Download paused'};
  if (!activity && !status.total) return {state:'waiting', icon:'cloud', text:'Offline unavailable'};
  return {state:'waiting', icon:'cloud', text:online ? 'Offline copy pending' : 'Download paused'};
}

// Home can be rebuilt while a download is running. Reuse the last snapshot
// and change only the small indicator, leaving study controls untouched.
export function paintOffline() {
  const el = $('#home-offline');
  const progress = course || media;
  const view = indicator(saved, progress, navigator.onLine !== false);
  if (el) {
    if (el.dataset.state !== view.state) {
      el.dataset.state = view.state;
      el.querySelector('i').innerHTML = ic(view.icon);
    }
    const label = el.querySelector('[role=status]');
    if (label.textContent !== view.text) label.textContent = view.text;
    // Keep the percentage outside the live region to avoid announcing every file.
    el.querySelector('b').textContent = view.percent == null ? '' : view.percent + '%';
    el.style.setProperty('--saved', (view.percent || 0) + '%');
  }
  const a = $('#offl'), b = $('#offl2');
  if (!a || !b) return;
  if (progress && view.state === 'saving') {
    a.firstChild.textContent = (course ? 'Saving course' : 'Saving paintings and recordings') +
      ` · ${progress.saved ?? progress.done} of ${progress.files ?? progress.total}`;
  } else if (saved) {
    a.firstChild.textContent = saved.ready ? 'Everything is saved for offline use'
      : saved.checkFailed ? 'Offline check paused'
      : saved.coursePaused ? 'Course download paused'
      : !saved.total ? 'Offline copy is not active in this browser'
      : !saved.coreReady ? 'Waiting for the offline course'
      : `${saved.done} of ${saved.total} files saved for offline use`;
  }
  if (saved) {
    if (!progress && saved.choiceReady && !saved.ready) a.firstChild.textContent='Course and selected files saved';
    const detail = media ? bytes(media.left)+' remaining.'
      : saved.coreReady ? 'Lesson audio includes flashcards and course sentences. For other texts, download a voice in Settings → Voice.'
      : saved.checkFailed ? 'Tap Save or resume to check the files again.'
      : saved.coursePaused ? 'Check your connection and storage, then tap Save or resume.'
      : 'Keep the app open online. Interrupted downloads resume on reconnect.';
    b.textContent=detail+room;
    const parts=$('#offParts');
    if (parts && saved.part && !progress) {
      const titles={core:'Course and app',lesson:'Current lesson audio',audio:'All recordings',painting:'Current painting',favorites:'Current and favorites',gallery:'Full gallery'};
      parts.innerHTML=Object.entries(titles).map(([k,title])=>{
        const a=saved.part[k]; return `<span>${title} · ${a.done}/${a.total}<small>${bytes(a.bytes)} · ${a.left?bytes(a.left)+' left':'saved'}</small></span>`;
      }).join('');
      updateSize();
    }
  }
}

export async function offlineRow() {
  const id = ++check;
  const next = await offlineStatus().catch(() => ({total:0, ready:false}));
  if (id !== check) return;
  saved = next;
  // Progress has about 5 MB of browser storage (about 2.5 million characters); say how much is used, and whether the browser keeps it for good.
  const r = ROOM.info && await ROOM.info().catch(() => null);
  room = r ? ` Your progress uses ${Math.max(1, Math.round(r.used / 25e3))}% of its storage here. ${r.kept ? 'The browser keeps it for good.' : 'The browser may clear it when the phone runs short of space, so keep a backup.'}` : '';
  paintOffline();
}
window.addEventListener('rc-offline-status', () => {
  media = null;
  offlineRow();
});
window.addEventListener('rc-offline-progress', e => {
  const {done, total, start = 0} = e.detail;
  media = {left:e.detail.left,done:done - start, total:total - start, saved:done, files:total};
  paintOffline();
});
window.addEventListener('rc-course-progress', e => {
  course = e.detail;
  if (course) paintOffline();
  else offlineRow();
});
window.addEventListener('offline', () => { paintOffline(); offlineRow(); });
