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
// The browser stores download choices locally. They do not travel with a
// backup to a phone with different storage or mobile data restrictions.
export const standalone = () => navigator.standalone === true || !!window.matchMedia?.('(display-mode: standalone)')?.matches;
// Only a full painting can replace the current background offline. A
// thumbnail alone may have been cached just by browsing the gallery.
export async function savedPaintings(ids) {
  if (navigator.onLine !== false || !supported() || !navigator.serviceWorker.controller) return null;
  const saved = new Set();
  try {
    const cache = await caches.open(ASSETS);
    // An unfiltered keys() materializes thousands of recordings in the
    // starting page. Exact lookups need no image bodies or network access.
    // Limit work in flight even when all paintings are eligible.
    for (let i=0; i<ids.length; i+=8) {
      await Promise.all(ids.slice(i,i+8).map(async id => {
        if ((await cache.keys('themes/'+id+'/bg.webp')).length) saved.add(id);
      }));
    }
  } catch { /* Leave unverified paintings in the queue for the next launch. */ }
  return saved;
}
export const mediaContext = { current:()=>({}) };
export function mediaChoice() {
  try {
    const old=localStorage.getItem('rc-media');
    if (old==='1') return 'audio:gallery';
    if (/^(none|lesson|audio):(none|painting|favorites|gallery)$/.test(old)) return old;
    return (!window.matchMedia || standalone())?'audio:painting':'none:none';
  } catch { return typeof localStorage==='undefined' && !window.matchMedia ? 'audio:gallery' : 'none:none'; }
}
export const autoMedia = () => mediaChoice()!=='none:none';
export function wantMedia(choice='audio:gallery') {
  try { localStorage.setItem('rc-media',choice); } catch {}
}
// A stable queue even when a new release changes the order of the manifest.
export function mediaGroups(lazy,{audio=[],theme='',favorites=[]}={}) {
  const lesson=new Set(audio), groups={lesson:[],audio:[],painting:[],favorites:[],gallery:[]};
  const art = new Set(Array.isArray(favorites) ? favorites : []);
  art.add(theme);
  for (const f of lazy) {
    const audio=f.startsWith('audio/');
    if (audio && lesson.has(f)) groups.lesson.push(f);
    if (f.startsWith('themes/')) {
      const id = f.split('/')[1];
      if (theme === id) groups.painting.push(f);
      if (art.has(id)) groups.favorites.push(f);
    }
    groups[audio?'audio':'gallery'].push(f);
  }
  return groups;
}
function selected(groups,choice) {
  const [audio,art]=choice.split(':');
  return [...new Set([...(audio!=='none'?groups.lesson:[]),...(audio==='audio'?groups.audio:[]),
    ...(art!=='none'?groups.painting:[]),...(art==='favorites'?groups.favorites:[]),...(art==='gallery'?groups.gallery:[])])];
}

// A saved per-lesson or art selection follows the user. Coalesce rapid
// taps in the gallery before asking the cache for the newly selected files.
export function mediaChanged(kind) {
  const [audio, art] = mediaChoice().split(':');
  if (kind === 'lesson' ? audio === 'lesson' :
      art === 'favorites' || (kind === 'painting' && art === 'painting'))
    window.dispatchEvent(new Event('rc-media-change'));
}

// A rejected first installation may leave a registration with no live
// worker. Settings must be able to start it again without closing the app.
let resumeInstall, coursePaused = false;
export let reloading = false;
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
    downloadAll(mediaChoice()).then(result => { if (result.failed || result.courseFailed) later(); }, later);
  }
  // Retry the first installation once while this app is visible. Then
  // wait for a reconnect, return to the app or an explicit Save or resume.
  let installer, installTimer, retried = false;
  const course = detail => window.dispatchEvent(new CustomEvent('rc-course-progress', {detail}));
  function failedInstall() {
    registration = null;
    if (!sw.controller) {
      if (retried || navigator.onLine === false) coursePaused = true;
      else {
        retried = true;
        installTimer = setTimeout(() => {
          if (!document.hidden && !sw.controller) check();
        }, 3000);
      }
    }
    course(null);
  }
  function check() {
    if (navigator.onLine === false) return;
    sync();
    if (checking || installer?.state === 'installing') return;
    clearTimeout(installTimer);
    coursePaused = false;
    checking = (async () => {
      if (!registration || !(registration.active || registration.waiting || registration.installing)) {
        registration = await sw.register('sw.js', {updateViaCache:'none'});
        watch(registration);
      }
      if (registration?.active && !registration.installing) await registration.update();
    })().catch(failedInstall).finally(() => { checking = null; });
  }
  resumeInstall = check;
  // Watch from registration, including failures before the first progress
  // message. An update can also be discovered by another page.
  function track(worker) {
    if (!worker || worker === installer) return;
    installer = worker;
    function changed() {
      if (installer !== worker) return;
      if (worker.state === 'installed' && sw.controller) ready();
      if (worker.state === 'redundant' || worker.state === 'activated') {
        installer = null;
        if (worker.state === 'redundant') failedInstall();
        else course(null);
      }
    }
    worker.addEventListener('statechange', changed);
    changed();
  }
  sw.addEventListener('message', e => {
    if (e.data?.type !== 'rc-course' || e.source?.state !== 'installing') return;
    track(e.source);
    course({phase:'course',done:e.data.done,total:e.data.total});
  });
  // A new build waits (sw.js) until this page asks for it, at a moment it can reload: never under a session, an exam or a dialog.
  let asked = false;
  const ready = () => { if (pending) return; pending = true; toast?.('Update ready', 'It loads the next time you come back to the app', 'download'); };
  const watched = new WeakSet();
  function watch(reg) {
    if (reg.waiting && sw.controller) ready();
    track(reg.installing);
    if (watched.has(reg)) return;
    watched.add(reg);
    reg.addEventListener?.('updatefound', () => track(reg.installing));
  }
  const idle = () => ['ses','lab','trs','sheet','modal','gaze'].every(id => document.getElementById(id)?.hidden !== false);
  let hiddenAt = 0;      // a glance at another app (a dictionary, a message) is not 'coming back': the update waits for a real absence
  const reload = () => { window.dispatchEvent(new Event('rc-reload')); location.reload(); };
  sw.addEventListener('controllerchange', () => {
    clearTimeout(installTimer);
    coursePaused = false;
    installer = null;
    course(null);
    notify();
    sync();
    if (asked) return reload();
    if (!had) return;
    ready();      // a worker of an older build took over by itself: reload at the next safe moment
  });
  // An installed app may resume without loading a new document.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (pending && idle() && Date.now() - hiddenAt > 30000) {
      reloading = true;
      const w = registration && registration.waiting;
      if (w) { asked = true; w.postMessage('rc-skip'); setTimeout(() => { if (asked) reload(); }, 4000); } else reload();
      return;
    }
    check();
  });
  window.addEventListener('pageshow', e => { if (e.persisted) check(); });
  window.addEventListener('online', check);
  let changed;
  window.addEventListener('rc-media-change', () => {
    clearTimeout(changed);
    changed = setTimeout(() => {
      if (navigator.onLine === false || !sw.controller) notify();
      else sync();
    }, 300);
  });
  setInterval(() => { if (!document.hidden) check(); }, 3600e3);
  check();
}

const path = file => new URL(file, location.href).pathname;
const paths = async cache => new Set((await cache.keys()).map(r => new URL(r.url).pathname));
// Home, Settings and automatic downloads can start together. Share one
// scan in the service worker. A busy worker can take several seconds. If
// it times out, don't launch another scan in a page that may be closing.
let reading;
function workerInventory() {
  const sw = navigator.serviceWorker.controller;
  if (!sw?.postMessage || typeof MessageChannel === 'undefined') return null;
  if (reading?.worker === sw) return reading.promise;
  const current = {worker:sw};
  current.promise = new Promise((resolve,reject) => {
    const {port1,port2} = new MessageChannel();
    function finish(data) {
      clearTimeout(timer);
      port1.close();
      if (data?.manifest && sw === navigator.serviceWorker.controller) resolve(data);
      else reject(Error('Offline file check interrupted'));
    }
    const timer = setTimeout(() => finish(null), 20000);
    port1.onmessage = e => finish(e.data);
    port1.onmessageerror = () => finish(null);
    try { sw.postMessage('rc-inventory', [port2]); } catch { finish(null); }
  }).finally(() => { if (reading === current) reading = null; });
  reading = current;
  return current.promise;
}
async function inventory(cache, m, snapshot) {
  const saved = snapshot ? new Set(snapshot.media) : await paths(cache);
  const hashes = snapshot ? {...snapshot.hashes}
    : await cache.match('__hashes').then(r => r ? r.json() : {}).catch(() => ({}));
  const todo = m.lazy.filter(f => !saved.has(path(f)) || hashes[f] !== m.hashes[f]);
  return {saved, hashes, todo};
}
// The build that is running, as its worker says (sw.js answers __ver). A newer file list that reached this page from the network
// must not make the running copy look unsaved.
const running_ = () => fetch('__ver').then(r => r.ok ? r.text() : '').then(v => /^\d{4}\.\d/.test(v) ? v.trim() : '').catch(() => '');
export async function offlineStatus() {
  let snapshot;
  try { snapshot = supported() && await workerInventory(); }
  catch { return {total:0, done:0, bytes:0, ready:false, checkFailed:true}; }
  const m = snapshot?.manifest || supported() && await manifest().catch(() => null);
  if (!m) return {total:0, done:0, bytes:0, ready:false, coursePaused};
  const run = snapshot ? m.ver : navigator.serviceWorker.controller ? await running_() : '', newer = !!run && run !== m.ver;
  const name = 'rc-core-' + (newer ? run : m.ver);
  const files = [...m.core, 'data/assets.json'];
  const core = snapshot ? new Set(snapshot.core) : await caches.has(name) ? await paths(await caches.open(name)) : new Set();
  const coreDone = newer ? (core.size ? files.length : 0) : files.filter(f => core.has(path(f))).length;
  const coreReady = !!navigator.serviceWorker.controller && coreDone === files.length;
  const {todo} = await inventory(snapshot ? null : await caches.open(ASSETS), m, snapshot);
  let context;
  try { context = await mediaContext.current(); }
  catch { return {total:0, done:0, bytes:0, ready:false, checkFailed:true}; }
  const missing=new Set(todo), groups=mediaGroups(m.lazy,context);
  const stats=(fs,need)=>({total:fs.length,done:fs.length-need.length,bytes:fs.reduce((a,k)=>a+(m.sizes?.[k]||0),0),
    left:need.reduce((a,k)=>a+(m.sizes?.[k]||0),0)});
  const part={core:stats(m.core.slice(1),coreReady?[]:m.core.slice(1).filter(f=>!core.has(path(f))))};
  for (const [k,fs] of Object.entries(groups)) part[k]=stats(fs,fs.filter(f=>missing.has(f)));
  const required=selected(groups,mediaChoice());
  return {part,coursePaused,choiceReady:coreReady && !required.some(f=>missing.has(f)),total:files.length + m.lazy.length, done:coreDone + m.lazy.length - todo.length,
    bytes:m.bytes, coreReady, ready:coreReady && !todo.length, newer};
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
  const timeout = setTimeout(() => controller.abort(), file.startsWith('themes/') ? 120000 : 30000);
  try {
    const res = await fetch(file, {cache:'no-store', signal:controller.signal});      // the timer runs to the end of the body: a painting on a slow line gets longer
    if (!await matches(res.clone(), hash)) throw Error('Incomplete download');
    await cache.put(file, res);
  } finally { clearTimeout(timeout); }
}

// A browser can evict an individual course file without changing the worker.
// Check for gaps even on days when there is no new release.
async function repairCourse(m, controller, snapshot) {
  if (!controller || controller !== navigator.serviceWorker.controller || !m.coreHashes || navigator.onLine === false) return;
  const name = 'rc-core-' + m.ver;
  if (!await caches.has(name)) return;
  const cache = await caches.open(name);
  const saved = snapshot ? new Set(snapshot.core) : await paths(cache);
  for (const [file, hash] of Object.entries(m.coreHashes)) {
    if (controller !== navigator.serviceWorker.controller || navigator.onLine === false) return;
    if (!saved.has(path(file))) await saveFile(cache, file, hash);
  }
  if (!saved.has(path('./'))) await cache.put('./', await cache.match('index.html'));
}

async function downloadPass(choice) {
  const controller = navigator.serviceWorker.controller;
  const snapshot = await workerInventory();
  const m = snapshot?.manifest || await manifest();
  let courseFailed = false;
  try { await repairCourse(m, controller, snapshot); } catch { courseFailed = true; }
  const cache = await caches.open(ASSETS);
  const {saved, hashes, todo:missing} = await inventory(cache, m, snapshot);
  const needs=new Set(missing), files=selected(mediaGroups(m.lazy,await mediaContext.current()),choice);
  const todo=files.filter(f=>needs.has(f)), total=files.length, start=total-todo.length;
  let done=start, i=0, quota=false;
  let left=todo.reduce((a,k)=>a+(m.sizes?.[k]||0),0);
  const progress = () => window.dispatchEvent(new CustomEvent('rc-offline-progress', {detail:{done,total,start,left,choice}}));
  let writing=Promise.resolve();
  function persist() {
    writing=writing.then(()=>cache.put('__hashes',new Response(JSON.stringify(hashes),{headers:{'Content-Type':'application/json'}}))).catch(e=>{ if (e.name==='QuotaExceededError') quota=true; });
    return writing;
  }
  async function worker() {
    while (i < todo.length && !quota && choice===requested && navigator.onLine !== false && controller === navigator.serviceWorker.controller) {
      const f = todo[i++], expected = m.hashes[f];
      try {
        if (!saved.has(path(f)) || !await matches(await cache.match(f), expected)) {
          await saveFile(cache, f, expected);
        }
        hashes[f] = expected;
        done++; left-=m.sizes?.[f]||0;
        if ((done-start)%64===0) await persist();
        if ((done - start) % Math.max(1, Math.floor(todo.length / 100)) === 0) progress();
      } catch (e) { if (e.name==='QuotaExceededError') quota=true; }
    }
  }
  if (todo.length) {
    progress();
    await Promise.all(Array.from({length:4}, worker));
    await persist();
  }
  // Paintings and recordings this build no longer uses are let go, so a phone does not keep every file ever shipped. Only when the
  // list is the running build's own (a newer list may drop files the running build still shows).
  try {
    if (controller && controller === navigator.serviceWorker.controller && await running_() === m.ver) {
      // Reuse the list from before this pass. Newly saved files are
      // necessarily in the manifest. Never prune another app's cache rows.
      const keep = new Set(m.lazy.map(path));
      const audio = path('audio/'), paintings = path('themes/');
      for (const p of saved) {
        if (controller !== navigator.serviceWorker.controller) break;
        if (!keep.has(p) && (p.startsWith(audio) || p.startsWith(paintings))) await cache.delete(p);
      }
    }
  } catch { }
  return {done, failed:total - done, total, left, quota, courseFailed};
}

// Settings and all automatic triggers share one set of downloads.
let running = null, queued = false, requested;
export function downloadAll(choice='audio:gallery') {
  if (!navigator.serviceWorker?.controller) resumeInstall?.();
  if (running) {
    if (choice!==requested) { requested=choice; queued=true; }
    return running;
  }
  requested=choice;
  running = (async () => {
    if (!supported()) throw Error('Offline cache unavailable');
    let result;
    do {
      queued = false;
      result = await downloadPass(requested);
    } while (queued && navigator.onLine !== false);
    return result;
  })().finally(() => {
    // The next status check must see files added during this pass.
    reading = null;
    running = null;
    notify();
  });
  return running;
}
