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
const cache = {
  async addAll(requests) {
    for (const request of requests) {
      assert.equal(request.cache, 'reload');
      assert.ok(key(request).startsWith(url.pathname));
      entries.set(key(request), read(key(request).slice(url.pathname.length) || 'index.html'));
    }
  },
  async match(request) {
    const bytes = entries.get(key(request));
    return bytes ? new Response(bytes) : undefined;
  }
};
const mediaFiles = new Map();
const keys = files => [...files.keys()].map(path => new LocalRequest(path));
cache.keys = async () => keys(entries);
const media = {
  keys: async () => keys(mediaFiles),
  async put(path, response) {
    mediaFiles.set(key(path), Buffer.from(await response.arrayBuffer()));
  },
  async match(path) {
    const bytes = mediaFiles.get(key(path));
    return bytes ? new Response(bytes) : undefined;
  }
};
const store = new Map([['rc-assets-v1',media],['rc-core-' + manifest.ver,cache]]);
const caches = {
  open: async name => store.get(name),
  has: async name => store.has(name),
  delete: async name => removed.push(name),
  keys: async () => ['rc-core-stale',...store.keys(),'other-app']
};
let active = false, removed = [];
runInNewContext(read('sw.js').toString(), {
  self: { addEventListener: (k, handler) => listeners[k] = handler, skipWaiting() {}, clients: { claim() { active = true; } } },
  location: url, URL, Request: LocalRequest, Response,
  setTimeout: fn => fn(), fetch: async () => { throw Error('offline'); },
  caches
});
for (const name of ['install','activate']) await new Promise(resolve => listeners[name]({waitUntil:resolve}));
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
for (const file of ['js/sync.js','js/learning.js','js/checkpoint.js','js/adaptive.js','js/coach.js','js/contrast.js','js/search.js','css/study.css','data/examples.json']) {
  assert.ok(manifest.core.includes(file), file);
}
assert.equal(await (await get('__ver')).text(),manifest.ver);
assert.equal((await get('unknown.json')).status,503);
assert.equal(get('https://api.github.com/gists/example'), undefined);
console.log('Offline worker returned all '+entries.size+' core files and bypassed external requests.');

// Run the app's downloader too. Interrupt a recording, resume, then disconnect.
const recording = manifest.lazy.find(f => f.endsWith('.mp3'));
let interrupt = true;
const downloads = [], progress = [];
const client = { onLine:true, serviceWorker:{ controller:{} } };
Object.defineProperty(globalThis,'navigator',{value:client,configurable:true});
Object.assign(globalThis, {
  window:globalThis, location:url, caches,
  dispatchEvent: evt => { if (evt.type==='rc-offline-progress') progress.push(evt.detail.done); },
  fetch: async path => {
    if (path==='data/assets.json') return get(path);
    downloads.push(path);
    if (!client.onLine || (interrupt && path===recording)) throw Error('offline');
    return new Response(read(path));
  }
});
const { offlineStatus, downloadAll } = await import('../../js/offline.js');
assert.equal((await offlineStatus()).coreReady,true);
assert.equal((await offlineStatus()).ready,false);
const running = downloadAll();
assert.equal(downloadAll(),running);
assert.equal((await running).failed,1);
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
const partial = await get(recording,{headers:{Range:'bytes=4-63'}});
assert.equal(partial.status,206);
assert.deepEqual(Buffer.from(await partial.arrayBuffer()),read(recording).subarray(4,64));
assert.equal((await get(recording,{headers:{Range:'bytes=99999999-'}})).status,416);
client.serviceWorker.controller=null;
assert.equal((await offlineStatus()).ready,false);
client.serviceWorker.controller={};
entries.delete(key('data/examples.json'));
assert.equal((await offlineStatus()).ready,false);
console.log('Verified '+manifest.lazy.length+' cached media files, audio ranges, download recovery and incomplete-copy warnings.');
