// The Texts builder and the grammar notes: stress marks the builder adds, the tap-to-translate glossary it writes, the choices
// of a gap, ids that survive an edit, and the grammar-note markup.   node tools/test/labbuild.test.mjs
// The stress checks run tools/build_lab.py in its "stress" mode and need python and the OpenRussian folder; without them they are skipped.
import './shim.mjs';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FAIL', m); } };
const A = '\u0301', plain = s => String(s).replace(/\u0301/g, ''), key = s => plain(s).toLowerCase().replace(/ё/g, 'е');
const lab = f => JSON.parse(readFileSync(ROOT + 'data/lab/' + f, 'utf8'));
const files = readdirSync(ROOT + 'data/lab').filter(f => f.endsWith('.json') && f !== 'index.json');

// ----- stress marks the builder adds (c-stress#14: a regression test of the known pairs)
const OR = process.env.OR_DIR || ROOT + '../russian-cards-work/openrussian';      // the OpenRussian folder: OR_DIR, or a work folder beside the repo
const PAIRS = [
  ['в среду', 'в сре́ду'], ['каждую среду', 'ка́ждую сре́ду'], ['окружающую среду', 'окружа́ющую среду́'], ['Будьте здоровы!', 'Бу́дьте здоро́вы!'], ['Она здорова.', 'Она́ здоро́ва.'],
  ['Не стоит.', 'Не сто́ит.'], ['Эта сумка стоит сто рублей.', 'Э́та су́мка сто́ит сто рубле́й.'], ['Дом стоит у реки.', 'Дом стои́т у реки́.'],
  ['те дома', 'те дома́'], ['два дома', 'два до́ма'], ['Мы летим в Сочи.', 'Мы лети́м в Со́чи.'], ['роман Толстого', 'рома́н Толсто́го'], ['По-моему, да.', 'По-мо́ему, да.'],
  ['у неё не было седых волос', 'у неё не́ было седы́х воло́с'], ['Это наши клубы.', 'Э́то на́ши клу́бы.'], ['Фильм начался.', 'Фильм начался́.'], ['Вам больно?', 'Вам бо́льно?'],
  ['уже полчаса', 'уже́ полчаса́'], ['У Маши есть кот.', 'У Ма́ши есть кот.'], ['к утру', 'к утру́'], ['Он пропал без вести.', 'Он пропа́л без ве́сти.'], ['Я никому не скажу.', 'Я никому́ не скажу́.'], ['Он в сети.', 'Он в сети́.'], ['Он не был дома.', 'Он не́ был до́ма.'],
  ['Вещи, купленные вчера', 'Ве́щи, ку́пленные вчера́'], ['вы записаны к врачу', 'вы запи́саны к врачу́'],
  ['rule: {Ехать}: {еду}, {едешь}.', 'Е́хать: е́ду, е́дешь.'], ['rule: {Мыть}: {мою}, {моешь}.', 'Мыть: мо́ю, мо́ешь.'], ['rule: {Бежать}: {бегу}, {бежишь}.', 'Бежа́ть: бегу́, бежи́шь.'],
  ['rule: Perfective futures: {взорву}, {займу}.', 'Perfective futures: взорву́, займу́.'], ['rule: «That»: {тот дом}, {те дома}.', '«That»: тот дом, те дома́.'],
];
const py = spawnSync('python', ['--version']);
if (py.status === 0 && existsSync(OR)) {
  const r = spawnSync('python', [ROOT + 'tools/build_lab.py', OR, 'stress'], { input: PAIRS.map(p => p[0]).join('\n'), encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  const got = (r.stdout || '').split(/\r?\n/);
  ok(r.status === 0, 'stress mode ran: ' + (r.stderr || '').slice(-300));
  PAIRS.forEach(([src, want], i) => ok(got[i] === want, `stress: «${src}» gave «${got[i]}», want «${want}»`));
} else console.log('  (stress pairs skipped: no python or no OpenRussian folder)');

// ----- the shipped drills: the wrong readings that the review found are gone
const all = files.map(f => [f, readFileSync(ROOT + 'data/lab/' + f, 'utf8')]);
for (const [f, t] of all) {
  for (const bad of ['Сочи́', 'То́лстого', 'То́лстой', 'То́лстом', 'здорова́', 'здоровы́', 'клубы́', 'По-моему́', 'по-моему́', 'по́лчаса', 'Маши́', 'больно́\\?']) ok(!new RegExp('(^|[^а-яёА-ЯЁ\u0301])' + bad + '(?![а-яё\u0301])').test(t), `${f} has «${bad}»`);
}
for (const [f, tag] of [['s12.json', 'conj12'], ['s19.json', 'motion.pres']]) { const t = lab(f).tags.find(x => x[0] === tag); if (t) ok(!/еду́/.test(t[2]), `${f} ${tag} rule says еду́: ${t[2]}`); }
{ const d = lab('s8.json').tags.find(x => x[0] === 'days' && /в \+ accusative|в \+ acc/i.test(x[2])); if (d) ok(d[2].includes('сре́ду'), 's8 weekday rule has сре́ду: ' + d[2]); }

// ----- choices: never the key, never twice, and an invented form is marked like the real ones (c-drills-1#1)
const vows = w => (key(w).match(/[аеиоуыэюя]/g) || []).length, marked = w => w.includes(A) || /ё/i.test(w);
let only = 0;
for (const f of files.filter(f => f[0] === 's')) for (const it of lab(f).items) {
  const ch = it[5] || [], ans = [it[3], ...(it[7] || [])].map(key);
  ok(ch.every(c => !ans.includes(key(c))), `${f} ${it[0]} offers the key as a wrong choice: ${ch}`);
  ok(new Set(ch.map(key)).size === ch.length, `${f} ${it[0]} repeats a choice: ${ch}`);
  const tok = [it[3], ...ch].flatMap(x => x.split(/[\s-]+/)).filter(w => vows(w) >= 2);
  if (marked(it[3]) && tok.some(w => !marked(w))) only++;
  const poly = c => c.split(/[\s-]+/).filter(w => vows(w) >= 2);
  if (/^\S+$/.test(it[3]) && ch.length && ch.every(c => poly(c).length)) ok(!(it[3].includes(A) && ch.every(c => poly(c).every(w => !marked(w)))), `${f} ${it[0]}: only the key «${it[3]}» is marked among ${ch}`);
}
ok(only < 200, 'items with a partly marked set of choices: ' + only);
{ // c-drills-3#2: a masculine adjective with a neuter noun
  const t = all.filter(([f]) => f[0] === 's').map(x => x[1]).join('');
  for (const bad of ['тёплый мо́ре', 'краси́вый о́зеро', 'э́тот о́зеро', 'хоро́ший ме́сто', 'свобо́дный вре́мя', 'высо́кий мужчи́ну', 'пожени́лся']) ok(!t.includes(bad), 'a choice breaks agreement: ' + bad);
}

// ----- the glossary of the passages (lab-reading#1, data-pipeline#1, the phrase spills)
const glAt = (P, pi, si) => ({ ...P.gl, ...((P.gs || {})[pi + '.' + si] || {}) });
const head = g => (/^([^:]+): /.exec(g) || [])[1] || '';
const stem = w => key(w).slice(0, Math.min(5, Math.max(3, key(w).length - 2)));
let entries = 0, spill = 0;
const WR = /[А-Яа-яЁё́]+(?:-[А-Яа-яЁё́]+)*/g;
for (const f of files.filter(f => /^[ple]/.test(f))) for (const P of lab(f).items) {
  for (const [k, v] of Object.entries(P.gl)) {
    entries++;
    ok(k === key(k), `${f} ${P.id}: gloss key «${k}» is not the app's lookup key`);
    ok(/^[а-яё́ -]+: \S/i.test(v), `${f} ${P.id}: «${k}» has no headword: ${v}`);
    ok(!/[\u0600-\u06ff]|Adjective of|Prepositional of|genetive|metre\b|kilometre|neighbour|behaviour/.test(v), `${f} ${P.id}: «${k}» has junk: ${v}`);
  }
  for (const s of Object.keys(P.gs || {})) { const [pi, si] = s.split('.').map(Number); ok(P.ru[pi] && P.ru[pi][si] != null, `${f} ${P.id}: gs for a sentence that is not there: ${s}`); }
  P.ru.forEach((p, pi) => p.forEach((s, si) => {
    const g = glAt(P, pi, si), toks = s.match(WR) || [], ks = toks.map(key);
    toks.forEach(t => {
      const v = g[key(t)]; if (!v) return;
      const h = head(v);
      if (key(t) === 'мой') ok(!/мыть/.test(v), `${f} ${P.id}: мой glossed ${v}`);
      if (key(t) === 'том' || key(t) === 'тем') ok(!/volume|тема/.test(v), `${f} ${P.id}: ${t} glossed ${v}`);
      if (key(t) === 'часа' || key(t) === 'часов') ok(!/two o'clock|five o'clock/.test(v), `${f} ${P.id}: ${t} glossed ${v}`);
      if (key(t) === 'пожалуйста') ok(!/^пожалуйста: You're welcome\.$/.test(plain(v)), `${f} ${P.id}: пожалуйста glossed ${v}`);
      if (t.toLowerCase().includes('сто́ит')) ok(!/стоять/.test(plain(v)), `${f} ${P.id}: сто́ит glossed ${v}`);
      if (/\s/.test(h.trim()) && !/-/.test(t)) {      // a phrase gloss: its words stand in this sentence
        const pw = h.trim().split(/\s+/).filter(w => key(w).length > 2 && key(w).slice(0, 3) !== key(t).slice(0, 3) && !['что', 'это', 'как', 'так', 'или'].includes(key(w)));
        if (pw.length && !pw.some(w => ks.some(x => x.slice(0, 3) === key(w).slice(0, 3)))) { spill++; if (spill < 6) console.log('  phrase gloss away from its phrase:', f, P.id, t, '=', v, '|', s.slice(0, 80)); }      // none of its other words stands here
      }
    });
  }));
}
ok(entries > 10000, 'glossary entries: ' + entries);
{ // the spills the review found
  const at = (f, id, pi, si, w) => { const P = lab(f).items.find(x => x.id === id); return P ? glAt(P, pi, si)[key(w)] : undefined; };
  const find = (f, id, re) => { const P = lab(f).items.find(x => x.id === id); if (!P) return null; for (let pi = 0; pi < P.ru.length; pi++) for (let si = 0; si < P.ru[pi].length; si++) if (re.test(plain(P.ru[pi][si]))) return [pi, si]; return null; };
  for (const [f, id, re, w, bad] of [['px1.json', 'A41S', /на два дня/, 'дня', /через/], ['px1.json', 'Llsy', /Холодную воду/, 'воду', /набрать/], ['px1.json', 'OQ39', /Цена — 40/, 'цена', /входить/],
                                     ['p106.json', 'o8JJ', /Дело в том/, 'том', /желая/], ['p22.json', 'qzpM', /счастья/, 'счастья', /к счастью/], ['p11.json', 'tkJ2', /Мой/, 'мой', /мыть/]]) {
    const ps = find(f, id, re); if (!ps) continue;
    const g = at(f, id, ...ps, w); ok(!bad.test(plain(g || '')), `${f} ${id}: «${w}» in «${re.source}» glossed ${g}`);
  }
}
ok(spill <= 5, 'phrase glosses away from their phrase: ' + spill);

// ----- ids: unique, and remembered so an edit keeps them (data-pipeline#3, lab-shell#1)
const reg = JSON.parse(readFileSync(ROOT + 'tools/lab_ids.json', 'utf8'));
const pub = Object.keys(reg).length; ok(pub >= 10560, 'the id registry keeps every published id: ' + pub);
let unk = 0;
for (const f of files) {
  const d = lab(f), ids = d.items.map(it => Array.isArray(it) ? it[0] : it.id), stem0 = f.slice(0, -5);
  ok(new Set(ids).size === ids.length, f + ' repeats an id');
  for (const i of ids) if (!((stem0 + ' ' + i) in reg)) unk++;
}
ok(unk === 0, 'ids missing from tools/lab_ids.json (a build into data/lab writes them): ' + unk);

// ----- grammar notes: one stress in «не́ было», no raw apostrophes, every lesson's note there (c-grammar-a#3, course#3)
const G = JSON.parse(readFileSync(ROOT + 'data/grammar.json', 'utf8'));
ok(/не́ было су́мки/.test(G.lessons['18'].body) && !/не́ бы́ло/.test(G.lessons['18'].body), 'L18 teaches не́ было');
for (const g of [...Object.values(G.lessons), ...G.ref]) {
  const outside = g.body.split('\n').filter(l => !l.startsWith('> ')).join('\n').replace(/\{[^}]*\}/g, '');
  ok(!/[а-яё]'/i.test(outside), `raw apostrophe outside braces in «${g.title}»`);
}
ok(/-ия\} → \{-ии\}/.test(G.lessons['22'].body), 'L22 says -ия → -ии');
ok(/кого́\?/.test(G.lessons['7'].body) && /бра́та/.test(G.lessons['7'].body), 'L7 teaches the animate accusative');
ok(G.ref.some(r => r.id === 'possessives'), 'the possessives reference page is there');

// ----- the grammar-note markup (course#10, bh-periph#6, c-grammar-a#10)
let renderMarkup = null;
const nodes = new Map(), node = sel => { if (!nodes.has(sel)) nodes.set(sel, { style: { setProperty() { } }, dataset: {}, hidden: true, classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } }, addEventListener() { }, querySelector() { return null; }, querySelectorAll() { return []; }, setAttribute() { }, append() { }, remove() { } }); return nodes.get(sel); };
document.querySelector = node; document.body.style = {}; document.createElement = () => node('tmp');
Object.assign(globalThis, { innerWidth: 430, innerHeight: 932, matchMedia: () => ({ matches: false }), requestAnimationFrame() { }, cancelAnimationFrame() { } });
try { ({ renderMarkup } = await import('../../js/grammar.js')); } catch (e) { console.log('  (grammar.js could not load under Node: ' + e.message + ')'); }
if (renderMarkup) {
  const h = renderMarkup('{рок-н-ро́лл & джаз} and {"Пра́вда"}');
  ok(!/&amp;amp;|&amp;quot;/.test(h) && h.includes('&amp;'), 'Russian in braces is escaped once: ' + h);
  ok(/<th>/.test(renderMarkup('| | {чита́ть} | {говори́ть} |\n| {я} | {чита́ю} | {говорю́} |')), 'a conjugation table keeps its header row');
  ok(/<th>/.test(renderMarkup('| Where? {где?} | Where to? {куда́?} |\n| {в шко́ле} | {в шко́лу} |')), 'a header row of English with Russian keeps its header');
  ok(!/<th>/.test(renderMarkup('| {я} | {чита́ю} |\n| {ты} | {чита́ешь} |')), 'a table of Russian rows has no header');
  const ex = renderMarkup('> Письмо́ пришло́. |');
  ok(!/\|/.test(ex.replace(/<[^>]+>/g, '')), 'an example with a bare trailing | shows no bar: ' + ex);
  ok(/<small>He said yes \| and left<\/small>/.test(renderMarkup('> Он сказа́л: «да» | He said yes | and left')), 'only the first " | " splits an example');
}

console.log(fail ? `${fail} of ${n} checks failed` : `all ${n} checks passed`);
process.exit(fail ? 1 : 0);
