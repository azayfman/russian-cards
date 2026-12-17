// Minimal browser stand-ins so the pure logic modules can run under Node for testing.
const store = new Map();
globalThis.localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
globalThis.window = globalThis; globalThis.addEventListener = () => { }; globalThis.dispatchEvent = () => { };
globalThis.document = { hidden: false, addEventListener() { }, querySelector() { return null; }, querySelectorAll() { return []; }, documentElement: { style: { setProperty() { } }, dataset: {} }, body: { classList: { add() { }, remove() { }, toggle() { } } } };
globalThis.indexedDB = undefined; globalThis.CustomEvent = class { };
try { Object.defineProperty(globalThis, 'navigator', { value: { storage: null }, configurable: true }); } catch (e) { }
import { readFileSync } from 'node:fs';
globalThis.fetch = async u => { const body = readFileSync(new URL('../../' + u, import.meta.url), 'utf8'); return { ok: true, status: 200, json: async () => JSON.parse(body), text: async () => body }; };
