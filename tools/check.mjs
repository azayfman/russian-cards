// One command before publishing: every test, then whether the offline build matches the files.
//   node tools/check.mjs            every tools/test/*.mjs (the date-dependent ones again in three more time zones),
//                                   then data/assets.json and sw.js against the files they list, and data/examples.json
//                                   against the word lists (python tools/build_site.py --check, which writes nothing)
//   node tools/check.mjs --ui       also opens the app in a headless Edge or Chrome (tools/test/smoke-live.mjs)
//   node tools/check.mjs --no-build skip the build check, for use while working, before tools/build_site.py
// Exits 1 when anything fails. tools/test/live.mjs (the published site) is not run: it needs the network.
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), arg = new Set(process.argv.slice(2));
const results = [];
function run(file, env = {}, label = file) {
  const py = file.endsWith('.py');
  const command = py ? process.env.PYTHON || 'python' : process.execPath;
  const args = py ? ['-m','tools.test.'+file.slice(0,-3)] : [join('tools','test',file)];
  const t = Date.now(), r = spawnSync(command, args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 64 << 20, timeout: 600e3 });
  const out = ((r.stdout || '') + (r.stderr || '')).trim().split('\n').filter(Boolean), ok = r.status === 0;
  results.push({ label, ok });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label.padEnd(44)} ${((Date.now() - t) / 1000).toFixed(1).padStart(5)} s  ${ok ? out.slice(-1)[0] || '' : ''}`);
  if (!ok) for (const l of out.slice(-12)) console.log('       ' + l.slice(0, 240));
}

// ----- the tests: every file except the shared stand-ins and the browser tests
const tests = readdirSync(join(root, 'tools', 'test')).filter(f => f.endsWith('_test.py') || (f.endsWith('.mjs') && f !== 'shim.mjs' && !/live\.mjs$/.test(f))).sort();
for (const f of tests) run(f);
// The scheduler and the study logic count days from 4 AM local time. The machine's own zone may have no daylight
// saving time at all, so run them again where the clocks change, and where the change is half an hour.
for (const tz of ['America/New_York', 'Pacific/Auckland', 'Australia/Lord_Howe']) for (const f of ['srs.test.mjs', 'study.test.mjs']) if (tests.includes(f)) run(f, { TZ: tz }, `${f} TZ=${tz}`);
if (arg.has('--ui')) run('smoke-live.mjs', {}, 'smoke-live.mjs (headless browser)');

// ----- the build: tools/build_site.py writes data/assets.json and sw.js from the files; after any change it must run
// again, or installed apps keep the old copy (core files come from the cache, and only a new version updates them).
// The lists below are made the way build_site.py makes them.
if (!arg.has('--no-build')) {
  const t = Date.now(), problems = [];
  const files = (d, exts) => { const out = []; const walk = p => { if (!existsSync(p)) return; for (const n of readdirSync(p).sort()) { const q = join(p, n); if (statSync(q).isDirectory()) walk(q); else if (exts.some(e => n.toLowerCase().endsWith(e))) out.push(relative(root, q).replace(/\\/g, '/')); } }; walk(join(root, d)); return out.sort(); };
  const sha = f => createHash('sha256').update(readFileSync(join(root, f))).digest('hex').slice(0, 16);
  let core = ['index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', ...files('splash', ['.jpg']), ...files('css', ['.css']), ...files('js', ['.js']), ...files('fonts', ['.woff2']), ...files('art', ['.webp'])];
  core = core.concat(files('vendor/ort', ['.mjs']));
  core = core.concat(files('data', ['.json','.bin']).filter(f => !f.endsWith('assets.json')));
  const themes = readdirSync(join(root, 'themes')).filter(d => existsSync(join(root, 'themes', d, 'bg.webp')) && existsSync(join(root, 'themes', d, 'depth.webp'))).sort();
  const lazy = themes.flatMap(d => ['thumb', 'bg', 'depth'].map(n => `themes/${d}/${n}.webp`)).concat(files('audio', ['.mp3']));
  let m = null; try { m = JSON.parse(readFileSync(join(root, 'data', 'assets.json'), 'utf8')); } catch (e) { problems.push('data/assets.json cannot be read: ' + e.message); }
  if (m) {
    const compare = (what, want, have) => {
      const add = want.filter(f => !(f in have)), gone = Object.keys(have).filter(f => !want.includes(f)), changed = want.filter(f => f in have && sha(f) !== have[f]);
      if (add.length) problems.push(`${add.length} ${what} not listed: ${add.slice(0, 5).join(', ')}${add.length > 5 ? '…' : ''}`);
      if (gone.length) problems.push(`${gone.length} ${what} listed but gone: ${gone.slice(0, 5).join(', ')}${gone.length > 5 ? '…' : ''}`);
      if (changed.length) problems.push(`${changed.length} ${what} changed: ${changed.slice(0, 8).join(', ')}${changed.length > 8 ? '…' : ''}`);
    };
    compare('app files', core, m.coreHashes || {}); compare('paintings and recordings', lazy, m.hashes || {});
    if (JSON.stringify(m.themes) !== JSON.stringify(themes)) problems.push('the list of themes differs from the themes folder');
    // sw.js is the template in build_site.py with the version and the manifest's hash filled in
    const py = readFileSync(join(root, 'tools', 'build_site.py'), 'utf8'), tpl = py.match(/SW = r'''([\s\S]*?)'''/);
    const sw = existsSync(join(root, 'sw.js')) ? readFileSync(join(root, 'sw.js'), 'utf8') : '';
    if (!tpl) problems.push('the service worker template was not found in tools/build_site.py');
    else if (sw !== tpl[1].replace(/\r\n/g, '\n').replaceAll('__VER__', m.ver).replaceAll('__MANIFEST_HASH__', sha('data/assets.json'))) problems.push(`sw.js is not the one build_site.py makes for version ${m.ver} and this data/assets.json`);
  }
  // data/examples.json is made by build_site.py's examples block from the word lists and sentences; its --check mode builds it in
  // memory and writes nothing, so a word list or sentence changed without a rebuild shows here
  const py = spawnSync(process.env.PYTHON || 'python', [join('tools', 'build_site.py'), '--check'], { cwd: root, encoding: 'utf8', timeout: 300e3 });
  if (py.error) console.log('       (python not found: data/examples.json was not compared; set PYTHON)');
  else if (/stale/.test(py.stdout || '') && /examples\.json/.test(py.stdout || '')) problems.push('data/examples.json is not the one build_site.py makes from the word lists and sentences');
  else if (py.status !== 0 && !/stale/.test(py.stdout || '')) problems.push('python tools/build_site.py --check failed: ' + ((py.stderr || '').trim().split('\n').pop() || 'exit ' + py.status));
  results.push({ label: 'build', ok: !problems.length });
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${'offline build (data/assets.json, sw.js)'.padEnd(44)} ${((Date.now() - t) / 1000).toFixed(1).padStart(5)} s  ${problems.length ? '' : `version ${m.ver}, ${core.length} app files and ${lazy.length} media files as listed`}`);
  for (const p of problems) console.log('       ' + p);
  if (problems.length) console.log('       Run python tools/build_site.py, then check again.');
}
const bad = results.filter(r => !r.ok);
console.log(bad.length ? `\n${bad.length} of ${results.length} checks failed: ${bad.map(r => r.label).join(', ')}` : `\nall ${results.length} checks passed`);
process.exit(bad.length ? 1 : 0);
