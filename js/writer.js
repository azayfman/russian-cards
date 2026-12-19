// Acquire exclusive access BEFORE evaluating modules that read or migrate
// local state. Waiting tabs never hold a stale schedule. On handoff, load a
// fresh document rather than reusing modules with state captured at import.
const lockName = 'russian-cards-progress-v3';
const lease = 'rc-writer', request = 'rc-handoff', paused = 'rc-wait';
const token = Date.now() + '-' + Math.random();
const lifetime = 15000;
let active = false, guarded = false, fallback = false, heartbeat, release;
function readLease() {
  try { return JSON.parse(localStorage.getItem(lease) || 'null'); } catch { return null; }
}
function renew() {
  localStorage.setItem(lease, JSON.stringify({token, until:Date.now()+lifetime}));
}
function suspend() {
  if (!active) return;
  active = false;
  clearInterval(heartbeat);
  if (fallback && readLease()?.token === token) {
    try { localStorage.removeItem(lease); } catch { /* expires on its own */ }
  }
  release?.();
}
export function ownsWriter() {
  if (!guarded) return true; // module-level tests, where there is no launch page
  if (active && fallback && readLease()?.token !== token) staleWriter();
  return active;
}
export function staleWriter() {
  if (!guarded || !active) return;
  suspend();
  // A suspended tab can wake after another device window has acquired its
  // expired lease. Do not send its stale snapshots to either storage tier.
  location.reload();
}
function waiting(message = 'Your progress is open in another tab.') {
  window.__rcBoot = 2;
  const panel = document.createElement('div');
  panel.className = 'writer-wait';
  panel.innerHTML = '<section class="panel"><h1>Study in one tab</h1><p role="status"></p><button class="btn p full">Use this tab</button><p>Close the other tab or move here. Moving saves completed answers and closes the other session.</p></section>';
  document.body.replaceChildren(panel);
  const note = panel.querySelector('p'), btn = panel.querySelector('button');
  note.textContent = message;
  btn.onclick = async () => {
    btn.disabled = true;
    note.textContent = 'Waiting for the other tab to save…';
    try { localStorage.setItem(request,token+'-'+Date.now()); } catch { /* manual retry still works */ }
    // Release happens after the other page's pagehide handlers flush.
    for (let i=0;i<30;i++) {
      await new Promise(resolve=>setTimeout(resolve,100));
      if (fallback) {
        const r=readLease();
        if (!r || r.until < Date.now()) return location.reload();
      } else {
        try {
          if (await navigator.locks.request(lockName,{ifAvailable:true},lock=>!!lock)) return location.reload();
        } catch { break; }
      }
    }
    note.textContent = 'Close the other window and try again. A sleeping window may take a few seconds to release its copy.';
    btn.disabled = false;
  };
  btn.focus();
}
async function start() {
  active = true;
  window.addEventListener('storage', e => {
    if (!active) return;
    if (e.key === request && e.newValue) {
      try { sessionStorage.setItem(paused,'1'); } catch { return; }
      location.reload();
    } else if ((e.key === lease && fallback && readLease()?.token !== token) || e.key === 'rc3at') staleWriter();
  });
  // Recheck before acting on an event if a background tab was frozen.
  const check = e => { if (!ownsWriter()) e.stopImmediatePropagation(); };
  for (const event of ['pointerdown','keydown','click','submit']) document.addEventListener(event, check, true);
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
  try { await import('./main.js'); }
  finally { window.addEventListener('pagehide', suspend); }
}
async function acquireLease() {
  fallback = true;
  const r = readLease();
  if (r?.token && r.until > Date.now() && r.until <= Date.now()+lifetime) return waiting();
  try { renew(); } catch { return waiting('Storage is unavailable. Allow site storage and reload to save progress.'); }
  // Let overlapping starts settle, then only the surviving owner loads data.
  await new Promise(resolve=>setTimeout(resolve,80));
  if (readLease()?.token !== token) return waiting();
  heartbeat = setInterval(() => {
    if (!ownsWriter()) return;
    try { renew(); } catch {
      // The old lease is still ours until another tab acquires it. Never
      // overwrite its new token after a failed renewal or a suspended timer.
      window.dispatchEvent(new CustomEvent('rc-storage-full'));
    }
  },4000);
  return start();
}
export async function launch() {
  guarded = true;
  let wait;
  try { wait = sessionStorage.getItem(paused); sessionStorage.removeItem(paused); } catch {}
  fallback = !navigator.locks?.request;
  if (wait) return waiting('Study moved to another tab. Your completed answers are saved.');
  if (!fallback) {
    try {
      return await navigator.locks.request(lockName,{ifAvailable:true},async lock=>{
        if (!lock) return waiting();
        const held = new Promise(resolve=>{ release = resolve; });
        await start();
        await held;
      });
    } catch (e) { if (active) throw e; }
  }
  return acquireLease();
}
