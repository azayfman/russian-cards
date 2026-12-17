// Offline copy: the service worker keeps the app itself; this module fills in paintings and recordings in the background.
const ASSETS = 'rc-assets-v1';
let MAN = null;
async function manifest() { if (!MAN) MAN = await fetch('data/assets.json').then(r => r.json()).catch(() => null); return MAN; }
const dev = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !/[?&]sw=1/.test(location.search);

export function registerSW(toast) {
  if (!('serviceWorker' in navigator) || dev()) return;
  const had = !!navigator.serviceWorker.controller; let pending = false;
  navigator.serviceWorker.register('sw.js').then(reg => { const check = () => reg.update().catch(() => { }); setInterval(check, 3600e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); }); }).catch(() => { });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had || pending) return; pending = true; toast && toast('Update ready', 'It will load the next time you open the app', 'download'); });
  // reload into the new version when the app comes back to the foreground and nothing is in progress
  document.addEventListener('visibilitychange', () => { if (pending && !document.hidden && ['ses', 'lab', 'sheet', 'modal'].every(id => document.getElementById(id).hidden)) location.reload(); });
  const start = () => { if (navigator.onLine && !(navigator.connection && navigator.connection.saveData)) downloadAll().catch(() => { }); };
  if (navigator.serviceWorker.controller) setTimeout(start, 6000); else navigator.serviceWorker.ready.then(() => setTimeout(start, 8000));
  window.addEventListener('online', () => setTimeout(start, 3000));
}
export async function offlineStatus() {
  const m = await manifest(); if (!m || !('caches' in window) || dev()) return { total: 0, done: 0, bytes: 0 };
  const keys = await caches.keys(); const have = new Set();
  for (const k of keys) if (k.startsWith('rc-')) for (const r of await (await caches.open(k)).keys()) have.add(new URL(r.url).pathname);
  const base = new URL('.', location.href).pathname, all = m.core.concat(m.lazy); let done = 0; for (const f of all) if (have.has(base + f) || (f === './' && have.has(base))) done++;
  return { total: all.length, done, bytes: m.bytes || 0 };
}
let running = null;
export function downloadAll(progress) {
  if (running) return running;
  running = (async () => {
    const m = await manifest(); if (!m || !('caches' in window)) return { done: 0, failed: 0 };
    const cache = await caches.open(ASSETS), base = new URL('.', location.href).pathname, have = new Set((await cache.keys()).map(r => new URL(r.url).pathname));
    // a painting or recording whose file changed gets fetched again
    const old = await cache.match('__hashes').then(r => r ? r.json() : {}).catch(() => ({})), hashes = m.hashes || {};
    const todo = m.lazy.filter(f => !have.has(base + f) || (hashes[f] && old[f] && old[f] !== hashes[f]));
    let done = m.lazy.length - todo.length, failed = 0, i = 0; const total = m.lazy.length;
    const worker = async () => { while (i < todo.length) { const f = todo[i++]; try { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw 0; await cache.put(f, r); done++; } catch (e) { failed++; } if (progress && (done + failed) % 5 === 0) progress(done, total); } };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if (!failed) await cache.put('__hashes', new Response(JSON.stringify(hashes), { headers: { 'content-type': 'application/json' } }));
    progress && progress(done, total); return { done, failed, total };
  })().finally(() => { running = null; });
  return running;
}
