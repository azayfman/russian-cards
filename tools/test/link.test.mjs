// Links every module of the app the way a browser does, and checks that each button's data-act has a handler.
//   node tools/test/link.test.mjs
// syntax.mjs parses each file on its own. A misnamed import or an export that was removed passes that and still stops
// the app from starting (the page stays on its splash). Importing a module links its whole graph before any of its code
// runs, so a SyntaxError or a missing file here is such a fault. Errors after that come from running without a real
// page under the stand-ins of shim.mjs, and are ignored.
import './shim.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
process.on('unhandledRejection', () => { }); process.on('uncaughtException', () => { });
const files = readdirSync(join(root, 'js')).filter(f => f.endsWith('.js')).sort((a, b) => (a === 'main.js') - (b === 'main.js'));
let bad = 0;
const linkFault = e => e && (e.code === 'ERR_MODULE_NOT_FOUND' || e instanceof SyntaxError && !/JSON/.test(e.message));
for (const f of files) {
  // a module still running after 5 s has been linked: only evaluation can wait that long
  const r = await Promise.race([import(pathToFileURL(join(root, 'js', f)).href).then(() => ({}), e => ({ e })), new Promise(res => setTimeout(() => res({}), 5000))]);
  if (linkFault(r.e)) { bad++; console.log('LINK ERROR in js/' + f + ': ' + r.e.message); }
}

// every literal data-act (and data-sact) in the markup must name a handler, and two tables merged into one must not share a name
const src = files.map(f => readFileSync(join(root, 'js', f), 'utf8')).concat(readFileSync(join(root, 'index.html'), 'utf8')).join('\n');
const used = new Set();
for (const m of src.matchAll(/data-s?act=(?:\\?["'])?([A-Za-z_][\w$]*)/g)) used.add(m[1]);
for (const m of src.matchAll(/data-s?act="\$\{([^}]*)\}"/g)) for (const q of m[1].matchAll(/'([A-Za-z_$][\w$]*)'/g)) used.add(q[1]);
// the action tables, read from the source (most modules cannot run without a page): an object written as
// `NAME_ACT = {` (or `const ACT = {`, or `Object.assign(NAME_ACT, {`) up to the next line that starts with "}", whose
// names are the ones indented by two spaces, several to a line after "}, "
// Shared layouts also take handler names as arguments.
for (const m of src.matchAll(/\bkeypad\('([A-Za-z_$][\w$]*)'\)/g)) used.add(m[1]);
const maps = {};
for (const f of files) {
  const lines = readFileSync(join(root, 'js', f), 'utf8').split('\n'); let cur = null;
  for (const l of lines) {
    const head = l.match(/(?:const|Object\.assign\()\s*([A-Z_]*ACT)\b\s*(?:=\s*\{|,\s*\{)\s*$/);
    if (head) { cur = maps[f + ' ' + head[1]] ||= []; continue; }
    if (!cur) continue;
    if (/^\}/.test(l)) { cur = null; continue; }
    const k = l.match(/^  (?:async\s+)?([A-Za-z_$][\w$]*)\s*(?:\(|:)/); if (k) cur.push(k[1]);
    if (/^  \S/.test(l)) for (const m of l.matchAll(/\},\s*(?:async\s+)?([A-Za-z_$][\w$]*)\s*\(/g)) cur.push(m[1]);
  }
}
const defined = new Set(Object.values(maps).flat());   // and, to be safe, any method or property name in the code
const KW = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'with', 'return']);
for (const m of src.matchAll(/(?:^|[\s,{])(?:async\s+)?([A-Za-z_$][\w$]*)\s*\(([^()]|\([^()]*\))*\)\s*\{/g)) if (!KW.has(m[1])) defined.add(m[1]);
for (const m of src.matchAll(/(?:^|[\s,{])([A-Za-z_$][\w$]*)\s*:\s*(?:async\s*)?(?:\(|[A-Za-z_$][\w$]*\s*=>|function\b|[A-Za-z_$][\w$.]*\s*(?=[,}\n]))/g)) defined.add(m[1]);
const missing = [...used].filter(a => !defined.has(a));
for (const a of missing) { bad++; console.log('NO HANDLER for the button action "' + a + '"'); }
const seen = {};
// data-sact buttons have a table of their own (ui.js SACT); every other table is merged into main.js's ACT
for (const [map, keys] of Object.entries(maps)) for (const k of new Set(keys)) { const ns = (/ SACT$/.test(map) ? 'sact:' : 'act:') + k; if (seen[ns]) { bad++; console.log(`DUPLICATE handler ${k} in ${seen[ns]} and ${map}: one silently replaces the other`); } else seen[ns] = map; }
console.log(bad ? bad + ' link problem(s)' : `${files.length} modules link; ${used.size} data-act names all have a handler; ${Object.keys(maps).length} action maps share no name`);
process.exit(bad ? 1 : 0);
