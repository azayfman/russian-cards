// Open the live site in a headless Edge with an empty profile, wait for the service worker, then go offline and reload.
//   node tools/test/live.mjs [url]
// Needs Edge or Chrome installed. Uses a throw-away profile folder beside this file and removes it afterwards.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const URL0 = process.argv[2] || 'https://azayfman.github.io/russian-cards/';
const here = dirname(fileURLToPath(import.meta.url)), prof = join(here, 'edgeprof-' + Date.now());
const exe = [process.env.CHROME, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
if (!exe) { console.log('no Chromium browser found'); process.exit(2); }
mkdirSync(prof, { recursive: true });
const port = 9300 + Math.floor(Math.random() * 400);
const child = spawn(exe, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--window-size=430,932', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, id = 0; const pending = new Map();
async function connect() {
  for (let i = 0; i < 40; i++) { try { const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); const page = list.find(t => t.type === 'page'); if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; }); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } }; return; } } catch (e) { } await sleep(250); }
  throw new Error('could not reach the browser');
}
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expr) => { const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC ' + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || r.result.exceptionDetails.text); return r.result && r.result.result ? r.result.result.value : r; };
try {
  await connect(); await send('Page.enable'); await send('Network.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: URL0 }); await sleep(5000);
  console.log('online:', JSON.stringify(await evalJs(`for (let i = 0; i < 40 && document.querySelector('#v-home .boot'); i++) await new Promise(r => setTimeout(r, 500)); return { booted: !document.querySelector('#v-home .boot'), starts: document.querySelectorAll('#v-home [data-act=start]').length, welcome: !document.querySelector('#modal').hidden, title: document.title };`)));
  console.log('service worker:', JSON.stringify(await evalJs(`if (!('serviceWorker' in navigator)) return 'unsupported'; const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 75000))]); if (!reg) return 'not ready after 75 s: a new build may still be rolling out on the host, so run the test again in a minute'; for (let i = 0; i < 40 && !navigator.serviceWorker.controller; i++) await new Promise(r => setTimeout(r, 500)); const keys = await caches.keys(); const sizes = {}; for (const k of keys) sizes[k] = (await (await caches.open(k)).keys()).length; return { scope: reg.scope, state: reg.active && reg.active.state, controller: !!navigator.serviceWorker.controller, caches: sizes };`)));
  await sleep(3000);
  await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await send('Page.reload', { ignoreCache: false }); await sleep(5000);
  console.log('offline reload:', JSON.stringify(await evalJs(`for (let i = 0; i < 30 && document.querySelector('#v-home .boot'); i++) await new Promise(r => setTimeout(r, 500)); const img = await fetch('themes/stanczyk/thumb.webp').then(r => r.status).catch(e => 'ERR'); const ver = await fetch('__ver').then(r => r.text()).catch(e => 'ERR'); return { booted: !document.querySelector('#v-home .boot'), starts: document.querySelectorAll('#v-home [data-act=start]').length, onLine: navigator.onLine, thumb: img, ver, appVer: window.__VER, home: document.querySelector('#v-home').innerText.slice(0, 60).replace(/\\n/g, ' | ') };`)));
  // still offline: the Texts section must draw a sentence round, a quick read and an exam passage from the cache alone
  console.log('offline texts:', JSON.stringify(await evalJs(`const w = ms => new Promise(r => setTimeout(r, ms)); const out = {};
    document.querySelector('button[data-act="tab"][data-v="lab"]').click(); await w(1500);
    out.tab = document.querySelector('#v-lab').innerText.slice(0, 40).replace(/\\n/g, ' | ');
    const go = async (sel) => { const b = document.querySelector(sel); if (!b) return 'no button'; b.click(); await w(2500); const t = document.querySelector('#lbody').innerText.slice(0, 50).replace(/\\n/g, ' | '); const n = document.querySelectorAll('#lbody [data-act="labPick"], #lbody input').length; document.querySelector('#lab [data-act="labQuit"]')?.click(); await w(500); document.querySelector('[data-act="labEnd"]')?.click(); await w(700); [...document.querySelectorAll('#lfoot button')].find(x => /Done/.test(x.innerText))?.click(); await w(700); return n + ' controls: ' + t; };
    out.sentences = await go('#v-lab [data-act="labGo"][data-m="fill"]:not([data-redo])');
    out.quick = await go('#v-lab [data-act="labGo"][data-m="quick"]:not([data-redo])');
    const levels = {}; for (const lv of ['x1', 'x1p', 'x2', 'x2p', 'x3']) levels[lv] = await fetch('data/lab/p' + lv + '.json').then(r => r.json()).then(j => (j.items || j.p || Object.values(j).find(Array.isArray) || []).length).catch(e => 'ERR');
    out.ladder = levels; return out;`)));
  // still offline: a passage by ear keeps its text behind a player, the mock exam opens a held-back form, and Today has a plan
  console.log('offline listening, exam, today:', JSON.stringify(await evalJs(`const w = ms => new Promise(r => setTimeout(r, ms)); const out = {}; const L = document.querySelector('#lab');
    const hear = document.querySelector('#v-lab [data-act="labHear"]'); if (!hear) return { listening: 'no tile' }; hear.click(); await w(1500);
    const nx = document.querySelector('#spc [data-act="labRead"][data-next]'); if (!nx) return { listening: 'no sheet' }; nx.click(); await w(2500);
    out.player = !!L.querySelector('#lplb'); out.textHidden = !L.querySelector('#ptext'); out.questions = L.querySelectorAll('.pq').length;
    document.querySelector('#lab [data-act="labQuit"]').click(); await w(800);
    document.querySelector('#v-lab [data-act="labExam"]').click(); await w(1500);
    const go = document.querySelector('#spc [data-act="labExGo"]'); if (!go) return Object.assign(out, { exam: 'no sheet' }); go.click(); await w(3000);
    out.exam = ((L.querySelector('.phead') || {}).innerText || '').replace(/\\n/g, ' | ').slice(0, 60); out.clock = document.querySelector('#lcount').textContent;
    const sv = JSON.parse(localStorage.getItem('rc3x') || '{}'); out.form = sv.form; out.parts = (sv.parts || []).length; out.examQuestions = (sv.parts || []).reduce((a, x) => a + x[3].length, 0);
    document.querySelector('#lab [data-act="labQuit"]').click(); await w(500); document.querySelector('#lab [data-act="labQuit"]').click(); await w(900); localStorage.removeItem('rc3x');
    document.querySelector('button[data-act="tab"][data-v="home"]').click(); await w(1500);
    out.today = ((document.querySelector('#v-home .tday') || {}).innerText || 'no card').replace(/\\n+/g, ' | ').slice(0, 130); return out;`)));
  // still offline: a flashcard shows Russian only, turns over on a tap, and Back returns to it after an answer
  console.log('offline flashcards:', JSON.stringify(await evalJs(`const w = ms => new Promise(r => setTimeout(r, ms)); const out = {};
    document.querySelector('button[data-act="tab"][data-v="home"]').click(); await w(800);
    const go = document.createElement('button'); go.dataset.act = 'start'; go.dataset.m = 'review'; document.querySelector('#v-home').append(go); go.click(); go.remove(); await w(2500);      // a review round, however the Study screen offers it
    const fc = document.querySelector('#fc'); if (!fc) return { card: false, body: document.querySelector('#sbody').innerText.slice(0, 60) };
    const txt = e => [...e.childNodes].map(n => n.textContent).join(' ').replace(/\\s+/g, ' ').trim();
    out.front = txt(fc.querySelector('.face.front')); out.frontHasEnglish = /[A-Za-z]{2,}/.test(out.front); out.back = txt(fc.querySelector('.face.back')).slice(0, 40);
    fc.click(); await w(700); out.turned = fc.classList.contains('flip');
    out.buttons = [...document.querySelectorAll('#sfoot button')].map(b => b.innerText.replace(/\\n/g, ' ').trim()).join(' / ');
    document.querySelector('#sfoot [data-act=grade][data-g="3"]').click(); await w(900);
    const next = txt(document.querySelector('#fc .face.front')); document.querySelector('#sfoot [data-act=undo]').click(); await w(900);
    out.backReturns = txt(document.querySelector('#fc .face.front')) === out.front && next !== out.front; return out;`)));
  // still offline: the app icon sheet opens, and a picture made on the spot becomes the icon
  console.log('offline app icon:', JSON.stringify(await evalJs(`const w = ms => new Promise(r => setTimeout(r, ms)); const out = {};
    const quit = document.querySelector('#ses [data-act=quit]'); if (quit && !document.querySelector('#ses').hidden) { quit.click(); await w(600); const d = [...document.querySelectorAll('#sfoot button')].find(b => /Done/.test(b.innerText)); d && d.click(); await w(400); }
    const ai = await import('./js/appicon.js'); ai.ICON_ACT.appIcon(); await w(700);
    out.sheet = !!document.querySelector('.icbig') && !!document.querySelector('label[for=icfile]');
    const c = document.createElement('canvas'); c.width = 600; c.height = 400; const g = c.getContext('2d'); g.fillStyle = '#246'; g.fillRect(0, 0, 600, 400); g.fillStyle = '#fc0'; g.fillRect(200, 100, 200, 200);
    const b = await new Promise(r => c.toBlob(r, 'image/png')); const dt = new DataTransfer(); dt.items.add(new File([b], 'p.png', { type: 'image/png' }));
    const i = document.querySelector('#icfile'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); await w(1200);
    out.editor = !!document.querySelector('#icv canvas'); const save = document.querySelector('[data-act=iconSave]'); save && save.click(); await w(800);
    const link = document.querySelector('link[rel="apple-touch-icon"]').getAttribute('href'); out.linkIsPhoto = /^data:image\\/png;base64,/.test(link); out.bytes = link.length;
    ai.iconClear(); out.restored = document.querySelector('link[rel="apple-touch-icon"]').getAttribute('href'); return out;`)));
} catch (e) { console.log('FAILED', e.message); process.exitCode = 1; }
finally {
  // ask the browser to quit (that ends all of its processes), then make sure
  const gone = new Promise(r => child.once('exit', r));
  try { await Promise.race([send('Browser.close'), sleep(3000)]); } catch (e) { }
  try { ws && ws.close(); } catch (e) { }
  await Promise.race([gone, sleep(5000)]);
  try { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); else child.kill(); } catch (e) { }
  // the browser lets go of its profile a moment after it exits
  for (let i = 0; i < 10; i++) { try { rmSync(prof, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }); } catch (e) { } if (!existsSync(prof)) break; await sleep(500); }
}
process.exit(process.exitCode || 0);
