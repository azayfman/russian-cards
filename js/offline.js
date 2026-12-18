// Offline copy: the service worker keeps the app itself; this module fills in paintings and recordings in the background.
const ASSETS = 'rc-assets-v1';
let MAN = null;
async function manifest() { if (!MAN) MAN = await fetch('data/assets.json').then(r => r.json()).catch(() => null); return MAN; }
const dev = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !/[?&]sw=1/.test(location.search);

export function registerSW(toast) {
  if (!('serviceWorker' in navigator) || dev()) return;
  const had = !!navigator.serviceWorker.controller; let pending = false;
  navigator.serviceWorker.register('sw.js').then(reg => { const check = () => reg.update().catch(() => { }); setInterval(check, 3600e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); }); }).catch(() => { });
  navigator.serviceWorker.addEventListener('controllerchange', () => { MAN = null; window.dispatchEvent(new CustomEvent('rc-offline-status')); if (!had || pending) return; pending = true; toast && toast('Update ready', 'It will load the next time you open the app', 'download'); });
  // reload into the new version when the app comes back to the foreground and nothing is in progress
  document.addEventListener('visibilitychange', () => { if (pending && !document.hidden && ['ses', 'lab', 'sheet', 'modal'].every(id => document.getElementById(id).hidden)) location.reload(); });
  const start = () => { if (navigator.onLine && !(navigator.connection && navigator.connection.saveData)) downloadAll().catch(() => { }); };
  if (navigator.serviceWorker.controller) setTimeout(start, 6000); else navigator.serviceWorker.ready.then(() => setTimeout(start, 8000));
  window.addEventListener('online', () => setTimeout(start, 3000));
}
// Only the active build and the shared media cache can serve this copy offline.
// A partial install, stale cache or absent worker must never count as ready.
const paths = async name => {
  if (!await caches.has(name)) return new Set();
  return new Set((await (await caches.open(name)).keys()).map(r=>new URL(r.url).pathname));
};
export async function offlineStatus() {
  const enabled = 'caches' in window && 'serviceWorker' in navigator && !dev();
  const m = enabled && await manifest();
  if (!m) return { total:0, done:0, bytes:0, ready:false };
  const [core, media] = await Promise.all([paths('rc-core-' + m.ver), paths(ASSETS)]);
  const count = (files, saved) => files.filter(f=>saved.has(new URL(f, location.href).pathname)).length;
  const files = [...m.core, 'data/assets.json'];
  const coreDone = count(files, core), mediaDone = count(m.lazy, media);
  const coreReady = !!navigator.serviceWorker.controller && coreDone===files.length;
  return { total:files.length+m.lazy.length, done:coreDone+mediaDone, bytes:m.bytes,
    coreReady, ready:coreReady && mediaDone===m.lazy.length };
}
let running = null;
// Both the Settings view and a manual download can join a background save.
export function downloadAll() {
  if (running) return running;
  running = (async () => {
    const m = await manifest();
    if (!m || !('caches' in window) || !('serviceWorker' in navigator) || dev()) throw Error('Offline cache unavailable');
    const cache = await caches.open(ASSETS), base = new URL('.', location.href).pathname, have = new Set((await cache.keys()).map(r => new URL(r.url).pathname));
    // a painting or recording whose file changed gets fetched again
    const old = await cache.match('__hashes').then(r => r ? r.json() : {}).catch(() => ({})), hashes = m.hashes || {};
    const todo = m.lazy.filter(f => !have.has(base + f) || (hashes[f] && old[f] && old[f] !== hashes[f]));
    let done = m.lazy.length - todo.length, failed = 0, i = 0; const total = m.lazy.length;
    const progress = () => window.dispatchEvent(new CustomEvent('rc-offline-progress', { detail:{done,total} }));
    const worker = async () => {
      while (i < todo.length && navigator.onLine!==false) {
        const f = todo[i++];
        try {
          const r = await fetch(f, {cache:'no-cache'});
          if (!r.ok) throw Error('Download failed');
          await cache.put(f,r);
          done++;
        } catch { failed++; }
        if ((done+failed)%10===0) progress();
      }
    };
    if (todo.length) progress();
    await Promise.all([worker(), worker(), worker(), worker()]);
    failed = total-done;
    if (!failed) await cache.put('__hashes', new Response(JSON.stringify(hashes), { headers: { 'content-type': 'application/json' } }));
    return { done, failed, total };
  })().finally(() => {
    running = null;
    window.dispatchEvent(new CustomEvent('rc-offline-status'));
  });
  return running;
}
