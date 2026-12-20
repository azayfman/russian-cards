// Smoke test of the real app in a headless browser, served from this folder: it starts, every tab draws, every study
// mode opens a session, a graded card survives a reload, a quick read can be answered, and no script error is thrown.
//   node tools/test/smoke-live.mjs [--profile <folder>]      (node tools/check.mjs --ui runs it with the rest)
// Needs Edge or Chrome (set CHROME=<path to the browser> if it is somewhere else). It serves the files itself on
// 127.0.0.1, where the app skips its service worker, and uses a throw-away browser profile that it removes afterwards.
// The phone's voice is replaced by a stand-in, so nothing is spoken aloud.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, rmSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, extname, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const pi = process.argv.indexOf('--profile'), prof = join(pi > 0 ? process.argv[pi + 1] : tmpdir(), 'rc-smoke-' + Date.now());
const which = n => { const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [n], { encoding: 'utf8' }); return r.status === 0 ? r.stdout.split(/\r?\n/)[0].trim() : null; };
const exe = [process.env.CHROME, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'].find(p => p && existsSync(p))
  || ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge'].map(which).find(Boolean);
if (!exe) { console.log('no Chromium browser found: set CHROME to its path'); process.exit(2); }

// ----- a static server for this folder, with caching off
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const f = normalize(join(root, p));
  if (!f.startsWith(normalize(root)) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(readFileSync(f));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const URL0 = `http://127.0.0.1:${server.address().port}/`;

mkdirSync(prof, { recursive: true });
const port = 9300 + Math.floor(Math.random() * 400);
const child = spawn(exe, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--window-size=430,932', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, id = 0; const pending = new Map(), errors = [];
async function connect() {
  for (let i = 0; i < 40; i++) {
    try {
      const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
        ws.onmessage = e => {
          const m = JSON.parse(e.data);
          if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
          if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; errors.push((d.exception && d.exception.description || d.text || '').split('\n').slice(0, 2).join(' ')); }
        };
        return;
      }
    } catch (e) { }
    await sleep(500);
  }
  throw new Error('could not reach the browser');
}
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const page = async body => {
  const r = await send('Runtime.evaluate', { expression: `(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const $ = s => document.querySelector(s); ${body} })()`, awaitPromise: true, returnByValue: true });
  if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text);
  return r.result && r.result.result ? r.result.result.value : undefined;
};
let fail = 0; const check = (ok, what, info = '') => { if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${info ? ': ' + info : ''}`); };
const BOOT = `for (let i = 0; i < 60 && $('#v-home .boot'); i++) await w(250); return !$('#v-home .boot');`;
// back to the Study screen with nothing open: a session, a Texts round or a sheet
const HOME = `for (let k = 0; k < 4; k++) { const q = [...document.querySelectorAll('#ses:not([hidden]) [data-act=quit], #lab:not([hidden]) [data-act=labQuit]')][0]; if (!q) break; q.click(); await w(400);
    const done = [...document.querySelectorAll('#sfoot button, #lfoot button, #spc button')].find(b => /^(Done|Quit|End|Leave)/.test(b.innerText.trim())); if (done) { done.click(); await w(400); } }
  document.querySelectorAll('[data-act=closeSheet], [data-act=closeModal]').forEach(b => b.offsetParent && b.click()); await w(200);
  $('button[data-act="tab"][data-v="home"]').click(); await w(500);`;

try {
  await connect(); await send('Page.enable'); await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { const s = window.speechSynthesis; if (s) { s.speak = u => setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 50); } } catch (e) { }` });
  await send('Page.navigate', { url: URL0 });
  await sleep(1500);
  check(await page(BOOT), 'the app starts', 'the Study screen replaced the splash');
  // the first visit asks a few questions; take the defaults
  const welcomed = await page(`const b = $('[data-act=wgo]'); if (b) { b.click(); await w(800); } return !!b;`);
  check(true, 'the welcome sheet', welcomed ? 'answered with its defaults' : 'not shown');
  // every tab
  for (const v of ['home', 'course', 'lab', 'news', 'cards', 'stats', 'set']) {
    const r = await page(`$('button[data-act="tab"][data-v="${v}"]').click(); await w(900); const el = $('#v-${v}'); return el ? { shown: !el.hidden && el.offsetParent !== null, text: el.innerText.trim().length } : null;`);
    check(r && r.shown && r.text > 20, 'the ' + v + ' tab draws', r ? `${r.text} characters` : 'no view');
  }
  // every study mode and trainer, started as its button starts it: a session opens with something in it, and it can be left
  // (a pair round, MODES.contrast, is only ever started from a chosen pair of words, so it is not started here)
  const modes = (await page(`const m = await import('./js/session.js'); return Object.keys(m.MODES);`)).filter(m => m !== 'contrast');
  for (const m of modes) {
    const r = await page(`${HOME}
      const b = document.createElement('button'); b.dataset.act = 'start'; b.dataset.m = '${m}'; $('#v-home').append(b); b.click(); b.remove();
      for (let i = 0; i < 20 && ($('#ses') || {}).hidden !== false; i++) await w(150);
      const ses = $('#ses'), open = !!ses && !ses.hidden; await w(300);
      const toast = ($('#toast') || $('.toast') || {}).innerText || '';
      return { open, body: open ? ($('#sbody') || ses).innerText.trim().length : 0, toast: toast.replace(/\\n/g, ' ').slice(0, 80) };`);
    check(r.open && r.body > 0, `mode ${m} opens a session`, r.open ? `${r.body} characters` : 'nothing opened' + (r.toast ? ` (${r.toast})` : ''));
  }
  // a graded card is still graded after a reload
  const graded = await page(`${HOME}
    const b = document.createElement('button'); b.dataset.act = 'start'; b.dataset.m = 'review'; $('#v-home').append(b); b.click(); b.remove(); await w(1500);
    const fc = $('#fc'); if (!fc) return 'no flashcard'; fc.click(); await w(600);
    const g = $('#sfoot [data-act=grade][data-g="3"]') || $('#sfoot [data-act=grade]'); if (!g) return 'no grade button'; g.click(); await w(900);
    ${HOME} const st = await import('./js/store.js'); st.flush && st.flush(); await w(300); return Object.keys(st.ST.cards).length;`);
  await send('Page.reload', { ignoreCache: true }); await sleep(1500); await page(BOOT);
  const after = await page(`const st = await import('./js/store.js'); return Object.keys(st.ST.cards).length;`);
  check(typeof graded === 'number' && graded > 0 && after >= graded, 'a graded card survives a reload', `${graded} before, ${after} after`);
  // one quick read in the Texts tab: four choices, and an answer gets its explanation
  const q = await page(`${HOME} $('button[data-act="tab"][data-v="lab"]').click(); await w(900);
    const go = $('#v-lab [data-act="labGo"][data-m="quick"]:not([data-redo])'); if (!go) return { err: 'no quick-read button' }; go.click();
    for (let i = 0; i < 30 && document.querySelectorAll('#lbody [data-act="labPick"]').length < 4; i++) await w(200);
    await w(600);      // the app ignores a tap that lands within a moment of a new item: it would be a double tap
    const picks = document.querySelectorAll('#lbody [data-act="labPick"]'); const n = picks.length; if (!n) return { n };
    // a tap may only select the choice, and Check answers it
    const before = $('#lbody').innerText.length; picks[0].click(); await w(500); const ck = $('[data-act="labQCheck"]'); if (ck) { ck.click(); } await w(900);
    return { n, more: $('#lbody').innerText.length - before };`);
  check(q.n === 4 && q.more > 0, 'a quick read can be answered', q.err || `${q.n} choices, ${q.more} characters of feedback`);
  await page(HOME);
  // the iPad (css/wide.css): a rail instead of the tab bar; held sideways, two columns and the card beside the list
  const vp = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
  await vp(1180, 820); await sleep(700);
  const pad = await page(`${HOME} await w(400);
    const t = $('#tabs').getBoundingClientRect(), cols = !!$('#v-home .hcols');
    $('button[data-act="tab"][data-v="cards"]').click(); await w(900);
    const rows = document.querySelectorAll('#v-cards .crow'); if (rows.length < 2) return { err: 'fewer than two cards in the list' };
    rows[0].click(); await w(700); const first = ($('#spc .big') || {}).innerText, dock = document.documentElement.classList.contains('dock'), live = !$('#app').inert;
    document.querySelectorAll('#v-cards .crow')[1].click(); await w(700); const second = ($('#spc .big') || {}).innerText, sel = document.querySelectorAll('#v-cards .crow.sel').length;
    return { rail: t.width < 140 && t.height > 400, cols, dock, live, swapped: !!first && !!second && first !== second, sel };`);
  check(pad.rail && pad.cols, 'an iPad held sideways: a rail and two columns', pad.err || JSON.stringify({ rail: pad.rail, cols: pad.cols }));
  check(pad.dock && pad.live && pad.swapped && pad.sel === 1, 'an iPad held sideways: a tapped card opens beside the list, and the next one replaces it', pad.err || JSON.stringify(pad));
  await vp(820, 1180); await sleep(700);
  const up = await page(`await w(300); return { dock: document.documentElement.classList.contains('dock'), modal: $('#app').inert, rail: $('#tabs').getBoundingClientRect().width < 140 };`);
  check(!up.dock && up.modal && up.rail, 'turned upright: the card becomes a drawer over the list, and the rail stays', JSON.stringify(up));
  await vp(430, 932); await sleep(700);
  const phone = await page(`${HOME} await w(300); const t = $('#tabs').getBoundingClientRect(); return { bar: t.width > 380 && t.height < 140, cols: !!$('#v-home .hcols') };`);
  check(phone.bar && !phone.cols, 'back at phone size: the tab bar and one column', JSON.stringify(phone));
  await send('Emulation.clearDeviceMetricsOverride');
  check(!errors.length, 'no script errors on the page', errors.length ? errors.slice(0, 5).join(' | ') : '');
} catch (e) { fail++; console.log('FAIL', e.message.split('\n')[0]); }
finally {
  const gone = new Promise(r => child.once('exit', r));
  try { await Promise.race([send('Browser.close'), sleep(3000)]); } catch (e) { }
  try { ws && ws.close(); } catch (e) { }
  await Promise.race([gone, sleep(5000)]);
  try { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); else child.kill(); } catch (e) { }
  server.close();
  for (let i = 0; i < 10; i++) { try { rmSync(prof, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }); } catch (e) { } if (!existsSync(prof)) break; await sleep(500); }
}
console.log(fail ? fail + ' smoke check(s) failed' : 'the app starts, draws every tab, opens every mode, keeps a graded card, answers a quick read, and lays out for the iPad');
process.exit(fail ? 1 : 0);
