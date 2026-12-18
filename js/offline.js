// The active worker pins the course and its manifest to the same release.
// Always read through it again after a resume or an update.
const ASSETS = 'rc-assets-v1';
const dev = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !/[?&]sw=1/.test(location.search);
const supported = () => 'serviceWorker' in navigator && 'caches' in window && !dev();
async function manifest() {
  const r = await fetch('data/assets.json');
  if (!r.ok) throw Error('Offline file list unavailable');
  return r.json();
}
const notify = () => window.dispatchEvent(new CustomEvent('rc-offline-status'));

export function registerSW(toast) {
  if (!supported()) return;
  const sw = navigator.serviceWorker, had = !!sw.controller;
  let registration, checking, pending = false, retry;
  function sync(allowRetry = true) {
    if (!sw.controller || navigator.onLine === false) return;
    clearTimeout(retry);
    // A reconnect or worker switch during a download needs one more pass.
    if (running) queued = true;
    const later = () => {
      if (allowRetry && navigator.onLine !== false && !document.hidden) {
        clearTimeout(retry);
        retry = setTimeout(() => sync(false), 30000);
      }
    };
    downloadAll().then(result => { if (result.failed || result.courseFailed) later(); }, later);
  }
  function check() {
    if (navigator.onLine === false) return;
    sync();
    if (checking) return;
    checking = (async () => {
      registration ||= await sw.register('sw.js', {updateViaCache:'none'});
      if (registration.active && !registration.installing) await registration.update();
    })().catch(() => { registration = null; }).finally(() => { checking = null; });
  }
  // A new worker stages the course before it can control this page.
  let installer;
  const course = detail => window.dispatchEvent(new CustomEvent('rc-course-progress', {detail}));
  sw.addEventListener('message', e => {
    if (e.data?.type !== 'rc-course' || e.source?.state !== 'installing') return;
    if (installer !== e.source) {
      installer = e.source;
      installer.addEventListener('statechange', () => {
        if (installer === e.source && ['redundant','activated'].includes(installer.state)) {
          installer = null;
          course(null);
        }
      });
    }
    course({phase:'course',done:e.data.done,total:e.data.total});
  });
  sw.addEventListener('controllerchange', () => {
    installer = null;
    course(null);
    notify();
    sync();
    if (!had || pending) return;
    pending = true;
    toast?.('Update ready', 'It will load the next time you open the app', 'download');
  });
  // An installed app may resume without loading a new document. Don't reload
  // a study session, exam or open dialog to apply an update.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (pending && ['ses','lab','sheet','modal'].every(id => document.getElementById(id).hidden)) {
      location.reload();
      return;
    }
    check();
  });
  window.addEventListener('pageshow', e => { if (e.persisted) check(); });
  window.addEventListener('online', check);
  setInterval(() => { if (!document.hidden) check(); }, 3600e3);
  check();
}

const path = file => new URL(file, location.href).pathname;
const paths = async cache => new Set((await cache.keys()).map(r => new URL(r.url).pathname));
async function inventory(cache, m) {
  const saved = await paths(cache);
  const hashes = await cache.match('__hashes').then(r => r ? r.json() : {}).catch(() => ({}));
  const todo = m.lazy.filter(f => !saved.has(path(f)) || hashes[f] !== m.hashes[f]);
  return {saved, hashes, todo};
}
export async function offlineStatus() {
  const m = supported() && await manifest().catch(() => null);
  if (!m) return {total:0, done:0, bytes:0, ready:false};
  const name = 'rc-core-' + m.ver;
  const files = [...m.core, 'data/assets.json'];
  const core = await caches.has(name) ? await paths(await caches.open(name)) : new Set();
  const coreDone = files.filter(f => core.has(path(f))).length;
  const coreReady = !!navigator.serviceWorker.controller && coreDone === files.length;
  const {todo} = await inventory(await caches.open(ASSETS), m);
  return {total:files.length + m.lazy.length, done:coreDone + m.lazy.length - todo.length,
    bytes:m.bytes, coreReady, ready:coreReady && !todo.length};
}

// Older installs have no recording fingerprints. Verify their saved bytes
// locally once so upgrading doesn't transfer the entire library again.
async function matches(response, expected) {
  if (!response || response.status !== 200) return false;
  const hash = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
  return Array.from(new Uint8Array(hash, 0, 8), b => b.toString(16).padStart(2,'0')).join('') === expected;
}
async function saveFile(cache, file, hash) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(file, {cache:'no-store', signal:controller.signal});
    if (!await matches(res.clone(), hash)) throw Error('Incomplete download');
    await cache.put(file, res);
  } finally { clearTimeout(timeout); }
}

// A browser can evict an individual course file without changing the worker.
// Check for gaps even on days when there is no new release.
async function repairCourse(m, controller) {
  if (!controller || !m.coreHashes || navigator.onLine === false) return;
  const name = 'rc-core-' + m.ver;
  if (!await caches.has(name)) return;
  const cache = await caches.open(name);
  const saved = await paths(cache);
  for (const [file, hash] of Object.entries(m.coreHashes)) {
    if (controller !== navigator.serviceWorker.controller || navigator.onLine === false) return;
    if (!saved.has(path(file))) await saveFile(cache, file, hash);
  }
  if (!saved.has(path('./'))) await cache.put('./', await cache.match('index.html'));
}

async function downloadPass() {
  const controller = navigator.serviceWorker.controller;
  const m = await manifest();
  let courseFailed = false;
  try { await repairCourse(m, controller); } catch { courseFailed = true; }
  const cache = await caches.open(ASSETS);
  const {saved, hashes, todo} = await inventory(cache, m);
  const total = m.lazy.length;
  const start = total - todo.length;
  let done = start, i = 0;
  const progress = () => window.dispatchEvent(new CustomEvent('rc-offline-progress', {detail:{done,total,start}}));
  async function worker() {
    while (i < todo.length && navigator.onLine !== false && controller === navigator.serviceWorker.controller) {
      const f = todo[i++], expected = m.hashes[f];
      try {
        if (!saved.has(path(f)) || !await matches(await cache.match(f), expected)) {
          await saveFile(cache, f, expected);
        }
        hashes[f] = expected;
        done++;
        if ((done - start) % Math.max(1, Math.floor(todo.length / 100)) === 0) progress();
      } catch { /* Keep the previous file and retry only unfinished work. */ }
    }
  }
  if (todo.length) {
    progress();
    await Promise.all(Array.from({length:4}, worker));
    await cache.put('__hashes', new Response(JSON.stringify(hashes), {headers:{'Content-Type':'application/json'}}));
  }
  return {done, failed:total - done, total, courseFailed};
}

// Settings and all automatic triggers share one set of downloads.
let running = null, queued = false;
export function downloadAll() {
  if (running) return running;
  running = (async () => {
    if (!supported()) throw Error('Offline cache unavailable');
    let result;
    do {
      queued = false;
      result = await downloadPass();
    } while (queued && navigator.onLine !== false);
    return result;
  })().finally(() => { running = null; notify(); });
  return running;
}
