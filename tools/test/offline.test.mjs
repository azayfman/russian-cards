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
let active = false, removed = [];
runInNewContext(read('sw.js').toString(), {
  self: { addEventListener: (k, handler) => listeners[k] = handler, skipWaiting() {}, clients: { claim() { active = true; } } },
  location: url, URL, Request: LocalRequest, Response,
  setTimeout: fn => fn(), fetch: async () => { throw Error('offline'); },
  caches: {
    open: async () => cache, delete: async k => removed.push(k),
    keys: async () => ['rc-core-stale','rc-assets-v1','rc-core-' + manifest.ver,'other-app']
  }
});
for (const name of ['install','activate']) await new Promise(resolve => listeners[name]({waitUntil:resolve}));
assert.ok(active);
assert.deepEqual(removed,['rc-core-stale']);
const get = path => {
  let result;
  listeners.fetch({ request:new LocalRequest(path), respondWith:r => result=r });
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
console.log('Offline worker returned all '+entries.size+' files, preserved media and bypassed external requests.');
