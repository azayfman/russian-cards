// Run the generated worker with a file-backed install and a disconnected fetch.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const url = new URL('https://example.invalid/russian-cards/');
const read = path => readFileSync(new URL('../../' + path, import.meta.url));
const manifest = JSON.parse(read('data/assets.json'));
const listeners = {}, entries = new Map();
class LocalRequest extends Request {
  constructor(path, opts) { super(new URL(path, url), opts); }
}
const key = request => new URL(request.url || request, url).pathname;
function fileCache(files) {
  return {
    async keys() { return [...files.keys()].map(path => new LocalRequest(path)); },
    async delete(path) { return files.delete(key(path)); },
    async put(path, response) {
      files.set(key(path), Buffer.from(await response.arrayBuffer()));
    },
    async match(path, opts) {
      assert.ok(!opts?.ignoreSearch, 'use the exact cache index');
      if (new URL(path.url || path,url).search) return undefined;
      const bytes = files.get(key(path));
      return bytes ? new Response(bytes) : undefined;
    }
  };
}
const mediaFiles = new Map(), media = fileCache(mediaFiles);
const previous = new Map([
  [key('js/main.js'), Buffer.from('old build')],
  [key('css/gallery.css'), read('css/gallery.css')]
]);
const store = new Map([['rc-assets-v1',media],['rc-core-' + manifest.ver,fileCache(entries)],
  ['rc-core-stale',fileCache(previous)]]);
const caches = {
  open: async name => store.get(name),
  has: async name => store.has(name),
  delete: async name => { removed.push(name); store.delete(name); },
  keys: async () => [...store.keys(),'other-app']
};
const coreDownloads = [], installProgress = [];
let manifestAttempts = 0, restoreManifest = false;
// Keep the mock fetch's pending request reachable until it aborts. Node
// links the controller to Request.signal weakly. With no real network
// operation to retain the request, collection can leave this promise pending.
let stalledRequest;
const failures = new Map([
  ['js/main.js', () => new Response('busy', {status:503})],
  ['js/session.js', () => new Response('incomplete')],
  ['js/lab.js', () => { throw Error('connection reset'); }],
  ['js/audio.js', request => new Promise((_,reject) => {
    stalledRequest=request;
    request.signal.addEventListener('abort', () => reject(Error('stalled')), {once:true});
  })]
]);
let active = false, installed = false, incomplete = true, removed = [];
runInNewContext(read('sw.js').toString(), {
  self: { addEventListener: (k, handler) => listeners[k] = handler,
    skipWaiting() { installed = true; }, registration:{scope:url.href}, clients: {
      async matchAll() { return [{url:url.href, postMessage:m => installProgress.push(m)}]; },
      claim() { active = true; }
    } },
  location: url, URL, Request: LocalRequest, Response, crypto, caches, AbortController, clearTimeout,
  setTimeout: (fn,ms) => setTimeout(fn,ms===45000 ? 60 : 1),
  fetch: async request => {
    if (active && !restoreManifest) throw Error('offline');
    assert.equal(request.cache,'reload');
    assert.ok(key(request).startsWith(url.pathname));
    const path = key(request).slice(url.pathname.length);
    if (incomplete) { manifestAttempts++; return new Response('old release'); }
    const fail = failures.get(path);
    if (fail) {
      failures.delete(path);
      return fail(request);
    }
    coreDownloads.push(path);
    return new Response(read(path));
  }
});
const send = name => new Promise(resolve => listeners[name]({waitUntil:resolve}));
await assert.rejects(send('install'), /Incomplete release/);
assert.equal(installed,false);
assert.equal(manifestAttempts,2,'limit retries of a persistent failure');
assert.ok(store.has('rc-core-stale'));
assert.equal(previous.get(key('js/main.js')).toString(), 'old build');
incomplete = false;
await send('install');
assert.equal(installed,false,'an update waits until the page asks for it');      // platform: the page sends rc-skip when it can reload
listeners.message({data:'rc-skip'});
assert.ok(installed);
assert.equal(installProgress[0].done,0);
assert.equal(installProgress.at(-1).done,installProgress.at(-1).total);
assert.ok(coreDownloads.includes('js/main.js'));
assert.ok(!coreDownloads.includes('css/gallery.css'), 'reuse unchanged course files');
assert.equal(coreDownloads.length, manifest.core.length - 1);
assert.ok(stalledRequest?.signal.aborted,'the worker timed out the stalled request before retrying');
assert.equal(failures.size,0,'recover from a failed transfer, bad body, HTTP 503 and stalled request');
await send('activate');
assert.ok(active);
assert.deepEqual(removed,['rc-core-stale']);
const get = (path, options) => {
  let result;
  listeners.fetch({ request:new LocalRequest(path,options), respondWith:r => result=r });
  return result;
};
for (const file of [...manifest.core,'data/assets.json']) {
  const res = await get(file+'?offline=1');
  assert.equal(res.status,200,file);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), read(file==='./'?'index.html':file), file);
}
for (const file of ['js/sync.js','js/progress-cache.js','js/learning.js','js/checkpoint.js','js/adaptive.js','js/coach.js','js/contrast.js','js/search.js','css/study.css','data/examples.json']) {
  assert.ok(manifest.core.includes(file), file);
}
assert.equal(await (await get('__ver')).text(),manifest.ver);
assert.equal((await get('unknown.json')).status,503);
assert.equal(get('https://api.github.com/gists/example'), undefined);
assert.equal(get('/other-project/index.html'), undefined, 'other apps on the same origin must use their own files');
console.log('Offline worker returned all '+entries.size+' core files and bypassed external requests.');

// Run the app's downloader too. Interrupt a recording, resume, then disconnect.
const recording = manifest.lazy.find(f => f.endsWith('.mp3'));
let interrupt = true, truncated = false;
const downloads = [], progress = [];
const client = { onLine:true, serviceWorker:{ controller:{} } };
Object.defineProperty(globalThis,'navigator',{value:client,configurable:true});
Object.assign(globalThis, {
  window:globalThis, location:url, caches,
  dispatchEvent: evt => { if (evt.type==='rc-offline-progress') progress.push(evt.detail.done); },
  fetch: async (path, opts) => {
    if (path==='data/assets.json' || path==='__ver') return get(path);
    assert.equal(opts.cache,'no-store');
    downloads.push(path);
    if (truncated && path===recording) return new Response('incomplete');
    if (!client.onLine || (interrupt && path===recording)) throw Error('offline');
    return new Response(read(path));
  }
});
const { offlineStatus, downloadAll, registerSW, mediaGroups, savedPaintings } = await import('../../js/offline.js');
// A saved thumbnail alone cannot rotate offline. Fetch only keys for the
// eligible backgrounds, even when the audio library is already on disk.
assert.equal(await savedPaintings(['abbey']),null);
client.onLine=false;
const allKeys=media.keys, lookedUp=[];
media.keys=async path=>{
  lookedUp.push(path);
  return path==='themes/abbey/bg.webp' ? [new LocalRequest(path)] : [];
};
const offlineArt=await savedPaintings(['abbey','acrobats']);
assert.deepEqual([...offlineArt],['abbey']);
assert.deepEqual(lookedUp,['themes/abbey/bg.webp','themes/acrobats/bg.webp']);
media.keys=async()=>{throw Error('interrupted');};
assert.equal((await savedPaintings(['abbey'])).size,0);
media.keys=allKeys;
client.onLine=true;
const art = mediaGroups(['themes/one/bg.webp', 'themes/two/bg.webp', 'themes/three/bg.webp', 'audio/a.mp3'],
  {theme:'one', favorites:['two', 'two', 'one', 'absent'], audio:['audio/a.mp3']});
assert.deepEqual(art.painting, ['themes/one/bg.webp']);
assert.deepEqual(art.favorites, ['themes/one/bg.webp', 'themes/two/bg.webp']);
assert.equal(art.gallery.length,3);
assert.deepEqual(art.lesson, ['audio/a.mp3']);
assert.equal((await offlineStatus()).coreReady,true);
assert.equal((await offlineStatus()).ready,false);
// A fresh worker can report the whole inventory without any cache or
// network work in the closing page. An older worker uses the path above.
let snapshots = 0;
client.serviceWorker.controller.postMessage = (data, ports) => {
  assert.equal(data, 'rc-inventory');
  snapshots++;
  listeners.message({data, ports, source:{url:url.href}, waitUntil:task=>task});
};
mediaFiles.set('/other-project/file.mp3', Buffer.from('unrelated'));
let snapshot;
await new Promise(resolve => listeners.message({data:'rc-inventory', source:{url:url.href},
  ports:[{postMessage(data){snapshot=data;}}], waitUntil:resolve}));
assert.ok(snapshot.core.includes(key('js/main.js')));
assert.equal(snapshot.media.includes('/other-project/file.mp3'), false);
mediaFiles.set(key('themes/retired/bg.webp'), Buffer.from('obsolete'));
const savedFetch = globalThis.fetch;
globalThis.fetch = () => { throw Error('No fetch needed for worker snapshot'); };
const [homeStatus, settingsStatus] = await Promise.all([offlineStatus(),offlineStatus()]);
assert.equal(homeStatus.coreReady, true);
assert.deepEqual(homeStatus,settingsStatus);
assert.equal(snapshots, 1);
entries.delete(key('data/assets.json'));
assert.equal((await offlineStatus()).checkFailed,true,'an evicted manifest cannot confirm readiness');
restoreManifest=true;
try { assert.equal((await offlineStatus()).coreReady,true); }
finally { restoreManifest=false; }
assert.deepEqual(entries.get(key('data/assets.json')),read('data/assets.json'));
snapshots=0;
// A delayed response or lost worker must not start a second page-side
// scan. WebKit can report a fatal context error if the user reloads then.
const realPost=client.serviceWorker.controller.postMessage, realTimer=globalThis.setTimeout;
let expire, reply;
client.serviceWorker.controller.postMessage = (data, [port]) => { reply=value=>port.postMessage(value); };
globalThis.setTimeout=(fn,ms)=>{ expire=fn; return realTimer(fn,ms); };
try {
  const slow=offlineStatus();
  reply(snapshot);
  assert.ok((await slow).coreReady);
  const missing=offlineStatus();
  expire();
  assert.equal((await missing).checkFailed,true);
  const failed=downloadAll();
  expire();
  await assert.rejects(failed,/Offline file check interrupted/);
  const changed=offlineStatus(), previousController=client.serviceWorker.controller;
  client.serviceWorker.controller={};
  reply(snapshot);
  assert.equal((await changed).checkFailed,true);
  client.serviceWorker.controller=previousController;
} finally {
  globalThis.setTimeout=realTimer;
  client.serviceWorker.controller.postMessage=realPost;
  globalThis.fetch=savedFetch;
}
const originalKeys=media.keys;
let mediaScans=0;
media.keys = () => { mediaScans++; return originalKeys(); };
const running = downloadAll();
assert.equal(downloadAll(),running);
assert.equal((await running).failed,1);
assert.equal(snapshots,1,'download uses a current worker inventory');
assert.equal(mediaScans,1,'no second scan for pruning at page close');
assert.ok(!mediaFiles.has(key('themes/retired/bg.webp')));
assert.ok(mediaFiles.has('/other-project/file.mp3'));
mediaFiles.delete('/other-project/file.mp3');
media.keys=originalKeys;
assert.ok(progress.length>1 && progress.at(-1)>progress[0]);
assert.equal((await offlineStatus()).ready,false);
client.onLine=false;
assert.equal((await downloadAll()).failed,1);
assert.equal(downloads.length,manifest.lazy.length);
client.onLine=true;
interrupt=false;
assert.equal((await downloadAll()).failed,0);
assert.deepEqual(downloads.slice(manifest.lazy.length),[recording]);
client.onLine=false;
const state = await offlineStatus();
assert.ok(state.ready);
assert.equal(state.done,entries.size+manifest.lazy.length);
for (const file of manifest.lazy) {
  const response = await get(file);
  assert.equal(response.status,200,file);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),read(file),file);
}
const partial = await get(recording+'?v=2',{headers:{Range:'bytes=4-63'}});
assert.deepEqual(Buffer.from(await (await get(recording+'?lang=ru')).arrayBuffer()),read(recording));
assert.equal(partial.status,206);
assert.deepEqual(Buffer.from(await partial.arrayBuffer()),read(recording).subarray(4,64));
assert.equal((await get(recording,{headers:{Range:'bytes=99999999-'}})).status,416);
client.serviceWorker.controller=null;
assert.equal((await offlineStatus()).ready,false);
client.serviceWorker.controller={};
entries.delete(key('data/examples.json'));
assert.equal((await offlineStatus()).ready,false);
console.log('Verified '+manifest.lazy.length+' cached media files, audio ranges, download recovery and incomplete-copy warnings.');

// Exercise the automatic triggers without touching a download button.
const sw = client.serviceWorker, events = {};
const listen = (key, handler) => { events[key] = handler; };
let updates = 0, alerts = 0, completed;
const reg = { active:{}, async update() { updates++; } };
sw.addEventListener = listen;
sw.register = async (path, opts) => {
  assert.equal(path,'sw.js');
  assert.equal(opts.updateViaCache,'none');
  return reg;
};
client.connection = {saveData:true};
Object.assign(globalThis, {
  addEventListener: listen,
  document:{hidden:false, addEventListener:listen, getElementById:id => ({hidden:id!=='ses'})},
  setInterval() {},
  dispatchEvent: evt => { if (evt.type==='rc-offline-status') completed?.(); }
});
async function automatic(trigger) {
  downloads.length = 0;
  // The controllerchange handler also announces the new version before it starts.
  const finished = new Promise(resolve => { completed = resolve; });
  trigger();
  await finished;
  completed = null;
  await new Promise(resolve => setImmediate(resolve));
}
client.onLine = true;
const painting = manifest.lazy.find(f => f.endsWith('/bg.webp'));
mediaFiles.delete(key(painting));
const oldHashes = JSON.parse(mediaFiles.get(key('__hashes')));
delete oldHashes[recording]; // Legacy recording already on disk.
mediaFiles.set(key('__hashes'),Buffer.from(JSON.stringify(oldHashes)));
await automatic(() => registerSW(() => { alerts++; }));
assert.deepEqual(downloads,['data/examples.json',painting]);
assert.equal(updates,1);
assert.equal((await offlineStatus()).ready,true);

const oldRecording = Buffer.from('previous recording');
mediaFiles.set(key(recording),oldRecording);
oldHashes[recording] = 'old hash';
mediaFiles.set(key('__hashes'),Buffer.from(JSON.stringify(oldHashes)));
assert.equal((await offlineStatus()).ready,false);
assert.equal(get(recording,{cache:'no-store'}),undefined, 'update requests must bypass stale responses');
truncated = true;
await automatic(events.visibilitychange);
assert.deepEqual(downloads,[recording]);
assert.deepEqual(mediaFiles.get(key(recording)),oldRecording);
assert.equal((await offlineStatus()).ready,false);
truncated = false;
await automatic(events.online);
assert.deepEqual(downloads,[recording]);
assert.deepEqual(mediaFiles.get(key(recording)),read(recording));
assert.equal((await offlineStatus()).ready,true);
await automatic(() => events.pageshow({persisted:true}));
assert.deepEqual(downloads,[], 'unchanged files should not be downloaded again');

// Switch releases mid-download. The outstanding pass must revisit the new
// manifest, and updated media must not wait for another launch.
const more = manifest.lazy.find(f => f.endsWith('.mp3') && f!==recording);
mediaFiles.delete(key(painting));
const firstFetch = globalThis.fetch;
let release;
const blocked = new Promise(resolve => { release = resolve; });
let started;
const downloading = new Promise(resolve => { started = resolve; });
globalThis.fetch = async (file,opts) => {
  if (file===painting) { started(); await blocked; }
  return firstFetch(file,opts);
};
downloads.length=0;
events.online();
await downloading;
mediaFiles.delete(key(more));
sw.controller = {};
events.controllerchange();
release();
await downloadAll();
assert.deepEqual(downloads,[painting,more]);
assert.equal(alerts,1);
assert.ok((await offlineStatus()).ready);
await automatic(events.visibilitychange); // open study session blocks a reload
assert.deepEqual(downloads,[]);
// #trs is built lazily. Once visible its unsubmitted translation must
// survive a background/foreground cycle even after the new worker is ready.
document.getElementById = id => ({hidden:id!=='trs'});
await automatic(events.visibilitychange);
assert.deepEqual(downloads,[]);
console.log('Automatic launch, resume, reconnection, file replacement and mid-download updates passed.');

// While an update is in flight the previous release may still be complete.
const {indicator} = await import('../../js/offline-ui.js');
const complete = {total:12, ready:true};
const partialCopy = {total:12, ready:false};
const download = {done:1, total:2};
assert.equal(indicator(null, null, true).state, 'checking');
assert.equal(indicator(complete, null, false).text, 'Ready offline');
assert.equal(indicator(complete, download, true).text, 'Downloading');
assert.equal(indicator(complete, download, true).percent, 50);
assert.equal(indicator(complete, {...download, phase:'course'}, true).text, 'Saving app');
assert.equal(indicator(partialCopy, {done:2, total:2}, true).percent, 99);
assert.equal(indicator(complete, download, false).text, 'Download paused');
assert.equal(indicator(partialCopy, null, false).text, 'Download paused');
assert.equal(indicator(partialCopy, null, true).text, 'Offline copy pending');
assert.equal(indicator({...partialCopy,coursePaused:true}, null, true).text, 'Download paused');
assert.equal(indicator({total:0,checkFailed:true}, null, true).text, 'Offline check paused');
assert.equal(indicator({total:0}, null, true).text, 'Offline unavailable');
console.log('Home offline indicator states and progress passed.');
