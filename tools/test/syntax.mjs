// Parse every script of the app as an ES module and report syntax errors.
//   node tools/test/syntax.mjs
// (`node --check file.js` is not enough: it passes files that use import/export even when they do not parse.)
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const files = readdirSync(join(root, 'js')).filter(f => f.endsWith('.js')).map(f => join('js', f));
let bad = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: readFileSync(join(root, f)), encoding: 'utf8' });
  if (r.status !== 0) { bad++; console.log('SYNTAX ERROR in ' + f + '\n' + (r.stderr || '').split('\n').slice(0, 6).join('\n')); }
}
// the service worker is a classic script
const sw = spawnSync(process.execPath, ['--check', join(root, 'sw.js')], { encoding: 'utf8' });
if (sw.status !== 0) { bad++; console.log('SYNTAX ERROR in sw.js\n' + sw.stderr); }
console.log(bad ? bad + ' file(s) do not parse' : files.length + ' modules and the service worker parse cleanly');
process.exit(bad ? 1 : 0);
