import { $, ic } from './util.js';
import { offlineStatus, autoMedia } from './offline.js';
// main.js fills this in: how much of its storage the progress uses, and whether the browser keeps it for good.
export const ROOM = { info: null };

let saved = null, course = null, media = null, check = 0, room = '';
export function indicator(status, activity, online) {
  if (activity && online) {
    const {phase, done, total} = activity;
    const percent = Math.min(99, Math.floor(100 * done / total));
    return {state:'saving', icon:'download', text:phase === 'course' ? 'Saving app' : 'Downloading', percent};
  }
  if (!status && !activity) return {state:'checking', icon:'cloud', text:'Checking offline copy'};
  if (status?.ready && !activity) return {state:'ready', icon:'check', text:'Ready offline'};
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
      : !saved.total ? 'Offline copy is not active in this browser'
      : !saved.coreReady ? 'Waiting for the offline course'
      : `${saved.done} of ${saved.total} files saved for offline use`;
  }
  if (saved) b.textContent = (saved.coreReady
    ? `${(saved.bytes/1048576).toFixed(0)} MB including paintings and recordings.${saved.ready || autoMedia() ? '' : ' In a browser tab they download only when you tap the row below; the Home Screen app saves them by itself.'} For offline dictation and listening, install a Russian voice on this device.`
    : 'Keep the app open online. Downloads resume automatically when you reconnect.') + room;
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
  media = {done:done - start, total:total - start, saved:done, files:total};
  paintOffline();
});
window.addEventListener('rc-course-progress', e => {
  course = e.detail;
  if (course) paintOffline();
  else offlineRow();
});
window.addEventListener('offline', () => { paintOffline(); offlineRow(); });
