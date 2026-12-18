// Checker for the translation sentences in tools/content/tr/*.txt. It uses the same matcher as the app (js/trmatch.js).
//
//   node tools/tr_check.mjs check  FILE [FILE...]        validate files; prints problems and a summary (exit 1 if any problem)
//   node tools/tr_check.mjs show   FILE [ITEM...]        list items with their numbers and how many wordings each side accepts
//   node tools/tr_check.mjs sample FILE [K] [ITEM...]    K (default 6) accepted wordings picked at random for each side of each item
//   node tools/tr_check.mjs probe  FILE PROBES           try answers. PROBES is a text file with lines "ITEM en: answer" or
//                                                        "ITEM ru: answer" (ITEM = the number that "show" prints); prints which
//                                                        are accepted and, for a rejected one, the closest accepted wording
//   node tools/tr_check.mjs try    FILE ITEM en|ru "answer"
//
// File format (UTF-8). A section header, then items separated by blank lines:
//
//   # key | Title | One line on what the section practises
//   R: Вчера я купил новую куртку.                     the Russian sentence as it is shown (no stress marks)
//   r: {вчера ; я купил [новую|] куртку}               0 or more patterns of other accepted Russian answers
//   E: Yesterday I bought a new jacket.                the English sentence as it is shown
//   e: {yesterday ; I bought a new [jacket|coat]}      0 or more patterns of other accepted English answers
//   N: a man is speaking                               optional note shown beside the English when Russian is asked for
//   D: 2                                               difficulty 1 (short and simple), 2 or 3 (long or complex)
//   W: 13 4                                            the lesson's words this sentence practises, by their number in the lesson packet
//
// R and E are always accepted as written; r and e lines add more wordings (see js/trmatch.js for the pattern syntax).
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { compile, accepts, samples, check, norm } from '../js/trmatch.js';

export function parseFile(text, name = '') {
  const items = [], sections = [], problems = [];
  let sec = null, cur = null, lineNo = 0;
  const bad = (m, ln = lineNo) => problems.push(`${name}:${ln}: ${m}`);
  const close = () => {
    if (!cur) return;
    if (!cur.R) bad('item without an R: line', cur.line); if (!cur.E) bad('item without an E: line', cur.line);
    if (!cur.D) bad('item without a D: line (difficulty 1, 2 or 3)', cur.line);
    if (!sec) bad('item before the first "# key | Title | description" header', cur.line);
    cur.sec = sec ? sec.key : ''; cur.no = items.length + 1; items.push(cur); cur = null;
  };
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    lineNo++; const line = raw.trim();
    if (!line) { close(); continue; }
    if (line.startsWith('//')) continue;
    if (line.startsWith('#')) {
      close(); const p = line.slice(1).split('|').map(x => x.trim());
      if (p.length < 2 || !/^[a-z0-9][a-z0-9.\-]*$/.test(p[0]) || !p[1]) { bad('a header is "# key | Title | description" with key in lower-case letters, digits, dots'); continue; }
      if (sections.some(s => s.key === p[0])) bad(`section key "${p[0]}" is used twice in this file`);
      sec = { key: p[0], title: p[1], note: p[2] || '', line: lineNo }; sections.push(sec); continue;
    }
    const m = /^([RrEeNDW]):\s*(.*)$/.exec(line);
    if (!m) { bad(`cannot read this line: "${line.slice(0, 60)}"`); continue; }
    const [, k, v] = m; cur ??= { line: lineNo, r: [], e: [], rLines: [], eLines: [] };
    if (k === 'R' || k === 'E' || k === 'N' || k === 'D' || k === 'W') { if (cur[k] != null) bad(`two ${k}: lines in one item (is a blank line missing?)`); }
    if (k === 'R' || k === 'E') { if (!v) bad(`empty ${k}: line`); if (/[\[\]{}|]/.test(v)) bad(`${k}: is the sentence as shown; brackets belong in ${k.toLowerCase()}: lines`); cur[k] = v; }
    else if (k === 'r' || k === 'e') { if (v) { cur[k].push(v); cur[k + 'Lines'].push(lineNo); } }
    else if (k === 'N') cur.N = v;
    else if (k === 'D') { if (!/^[123]$/.test(v)) bad('D: must be 1, 2 or 3'); cur.D = +v || 0; }
    else if (k === 'W') { cur.W = v.split(/[\s,]+/).filter(Boolean); if (cur.W.some(x => !/^(\d+\.)?\d+$/.test(x))) bad('W: takes word numbers from the lesson packet, e.g. "W: 4 13" (or 16.5 for word 5 of lesson 16)'); }
  }
  close();
  return { items, sections, problems };
}
// Compile both sides of every item; pattern errors go to problems.
export function compileItems(file, name = '') {
  for (const it of file.items) {
    for (const [lang, K, k] of [['ru', 'R', 'r'], ['en', 'E', 'e']]) {
      try { it['c' + k] = compile(lang, it[K] || '', it[k]); }
      catch (err) {                                                  // find which pattern is at fault
        let msg = err.message, ln = it.line;
        it[k].forEach((p, i) => { try { compile(lang, '', [p]); } catch (e2) { msg = e2.message; ln = it[k + 'Lines'][i]; } });
        file.problems.push(`${name}:${ln}: ${k}: pattern - ${msg}`); it['c' + k] = compile(lang, it[K] || '', []);
      }
    }
    const cy = /[а-яё]/i, la = /[a-z]/i;
    if (it.R && !cy.test(it.R)) file.problems.push(`${name}:${it.line}: R: has no Russian letters`);
    if (it.R && /[\u0300\u0301]/.test(it.R)) file.problems.push(`${name}:${it.line}: R: has stress marks; write plain text, the builder adds them`);
    if (it.E && cy.test(it.E)) file.problems.push(`${name}:${it.line}: E: has Russian letters`);
    for (const p of it.r) if (la.test(p.replace(/\b[a-z]\b/gi, ''))) file.problems.push(`${name}:${it.line}: r: pattern has Latin letters: ${p.slice(0, 50)}`);
    for (const p of it.e) if (cy.test(p)) file.problems.push(`${name}:${it.line}: e: pattern has Russian letters: ${p.slice(0, 50)}`);
  }
  const seen = new Map();
  for (const it of file.items) { const key = norm('ru', it.R || '').join(' '); if (!key) continue; if (seen.has(key)) file.problems.push(`${name}:${it.line}: the same Russian sentence as item ${seen.get(key)}`); else seen.set(key, it.no); }
  return file;
}
const load = path => { const name = basename(path); return compileItems(parseFile(readFileSync(path, 'utf8'), name), name); };
const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : String(n);
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'check') {
  let total = 0, probs = 0;
  for (const path of args) {
    const f = load(path); total += f.items.length; probs += f.problems.length;
    for (const p of f.problems) console.log(p);
    const one = side => f.items.filter(it => it['c' + side].n <= 1).map(it => it.no);
    const d = [1, 2, 3].map(k => f.items.filter(it => it.D === k).length);
    console.log(`${basename(path)}: ${f.items.length} items in ${f.sections.length} sections; difficulty 1/2/3 = ${d.join('/')}; ${f.items.filter(it => !it.W || !it.W.length).length} without W:`);
    for (const s of f.sections) console.log(`   # ${s.key} | ${s.title}: ${f.items.filter(it => it.sec === s.key).length}`);
    const r1 = one('r'), e1 = one('e');
    if (r1.length) console.log(`   only ONE accepted Russian wording (is that really the only right answer?): items ${r1.join(', ')}`);
    if (e1.length) console.log(`   only ONE accepted English wording (is that really the only right answer?): items ${e1.join(', ')}`);
  }
  console.log(probs ? `${probs} problem(s) in ${total} items` : `OK: ${total} items, no format problems`);
  process.exit(probs ? 1 : 0);
} else if (cmd === 'show' || cmd === 'sample') {
  const f = load(args[0]); let rest = args.slice(1), k = 6;
  if (cmd === 'sample' && rest.length && /^\d+$/.test(rest[0]) && !(rest.length === 1 && f.items.length < +rest[0] && false)) { k = +rest[0]; rest = rest.slice(1); }
  const want = new Set(rest.map(Number)), rnd = mulberry(20261218);
  for (const it of f.items) {
    if (want.size && !want.has(it.no)) continue;
    console.log(`${it.no}. [${it.sec}] D${it.D}${it.W ? ' W:' + it.W.join(' ') : ''}${it.N ? '  (note: ' + it.N + ')' : ''}`);
    console.log(`   RU ${it.R}   (${fmt(it.cr.n)} wordings)`); console.log(`   EN ${it.E}   (${fmt(it.ce.n)} wordings)`);
    if (cmd === 'sample') { for (const s of samples(it.cr, k, rnd)) console.log('      ru+ ' + s); for (const s of samples(it.ce, k, rnd)) console.log('      en+ ' + s); }
  }
  for (const p of f.problems) console.log('PROBLEM ' + p);
} else if (cmd === 'probe' || cmd === 'try') {
  const f = load(args[0]);
  const lines = cmd === 'try' ? [`${args[1]} ${args[2]}: ${args[3]}`] : readFileSync(args[1], 'utf8').split(/\r?\n/);
  let ok = 0, no = 0;
  for (const line of lines) {
    const m = /^\s*(\d+)\s+(en|ru)\s*:\s*(.+?)\s*$/i.exec(line); if (!m) { if (line.trim() && !line.trim().startsWith('//')) console.log('?? cannot read: ' + line); continue; }
    const it = f.items[+m[1] - 1]; if (!it) { console.log(`?? no item ${m[1]}`); continue; }
    const side = m[2].toLowerCase() === 'ru' ? it.cr : it.ce, res = check(side, m[3], {});
    if (res.ok) { ok++; console.log(`ok    ${m[1]} ${m[2]}: ${m[3]}`); }
    else { no++; console.log(`NO    ${m[1]} ${m[2]}: ${m[3]}\n         closest accepted: ${res.best}   (${res.errs} word(s) differ)`); }
  }
  console.log(`${ok} accepted, ${no} rejected`);
  for (const p of f.problems) console.log('PROBLEM ' + p);
} else {
  console.log('usage: node tools/tr_check.mjs check|show|sample|probe|try ...   (see the top of this file)');
  process.exit(2);
}
