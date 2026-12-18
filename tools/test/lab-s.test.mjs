// Sentence drills (Texts): what build_lab.py made of tools/content/lab/s*.txt, checked in data/lab/s*.json.
//   node tools/test/lab-s.test.mjs          (LAB_OUT=<folder> checks another build)
// Run tools/build_lab.py first: the checks read the built drills, where the stress marks are decided.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = process.env.LAB_OUT || join(root, 'data', 'lab');
const A = '\u0301', VOW = /[аеёиоуыэюя]/gi;
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
const bare = s => (s || '').replace(/\u0301/g, '');
const low = s => bare(s).toLowerCase();
const nv = w => (w.match(VOW) || []).length;
const words = s => (s || '').match(/[а-яёА-ЯЁ\u0301]+/g) || [];
const unmarked = s => words(s).filter(w => nv(w) >= 2 && !w.includes(A) && !/ё/i.test(w));
const marked = s => { const ws = words(s).filter(w => nv(w) >= 2); return ws.length > 0 && !unmarked(s).length; };

const drills = readdirSync(OUT).filter(f => /^s\d+\.json$/.test(f)).map(f => ({ f, ...JSON.parse(readFileSync(join(OUT, f), 'utf8')) }));
ok(drills.length >= 40, 'sentence drill files found: ' + drills.length);
const all = [];
for (const d of drills) for (const it of d.items) all.push({ f: d.f, tag: d.tags[it[1]], it, whole: it[2].replace('{}', it[3]) });
ok(all.length > 9000, 'sentence items found: ' + all.length);
const where = x => `${x.f} ${x.it[0]} «${bare(x.whole)}»`;

// ----- stress: every answer marked, and the marks never single out the answer among the choices
for (const x of all) {
  const [, , , ans, , wrong] = x.it;
  ok(!unmarked(ans).length, where(x) + ': answer without a stress mark: ' + ans);
  const poly = [ans, ...wrong].filter(o => words(o).some(w => nv(w) >= 2));
  if (poly.length < 2 || !poly.includes(ans)) continue;
  const mk = poly.map(marked), k = poly.indexOf(ans), n = mk.filter(Boolean).length;
  ok(!(mk[k] && n === 1) && !(!mk[k] && n === poly.length - 1), where(x) + ': the stress marks single out the answer: ' + poly.join(', '));
}

// ----- stresses the review found wrong (they came from the dictionary's other reading)
const text = x => [x.it[2].replace('{}', x.it[3]), x.it[3], ...x.it[5], x.it[4]].join(' | ');
const BAD = [
  [/Сочи́/, 'Со́чи'], [/[Пп]о-моему́/, 'по-мо́ему'], [/(^|[\s(])(в|на|ка́ждую|каждую) среду́/i, 'the weekday is сре́ду'],
  [/То́лст(ой|ого|ому|ым|ом)\b/, 'Толсто́й'], [/здорова́|здоровы́/, 'здоро́ва, здоро́вы'], [/без вести́/, 'без ве́сти'],
  [/\bв се́ти/, 'в сети́'], [/клубы́/, 'клу́бы (clubs)'], [/Вам\] бо|Вам больно́|больно́\?/, 'бо́льно'], [/сведе́ний/, 'све́дений'],
  [/на́чался/, 'начался́'], [/за́нялся/, 'занялся́'], [/Бе́гом/, 'Бего́м'], [/уда́лось|уда́лись/, 'удало́сь'], [/сда́ны/, 'сданы́'],
  [/названа́/, 'на́звана'], [/гря́зи\b/, 'в грязи́'], [/продана́/, 'про́дана'], [/[а-яё]\u0301[а-яё]*\u0301/i, 'two stress marks in one word'],
];
for (const x of all) { const t = text(x); for (const [re, why] of BAD) ok(!re.test(t), where(x) + ': ' + why + ' — ' + t.slice(0, 120)); }
const rules = drills.flatMap(d => d.tags.map(t => ({ f: d.f, tag: t[0], rule: t[2] })));
const RULEBAD = [[/(?<![а-яё])еду́/i, 'е́ду (I go)'], [/ча́са/, 'часа́ after 2-4'], [/стои́т|стоя́т/, 'сто́ит / сто́ят (to cost)', 'stoit'], [/за́йму/, 'займу́'],
  [/(те|э́то) до́ма/, 'дома́ (houses)'], [/То́лст/, 'Толсто́й'], [/здорова́|здоровы́/, 'здоро́ва, здоро́вы'], [/[а-яё]'[а-яё ,.!?»]/i, 'an apostrophe left in a rule']];
for (const r of rules) for (const [re, why, only] of RULEBAD) if (!only || r.tag === only) ok(!re.test(r.rule), `${r.f} ${r.tag}: rule text: ${why}`);

// ----- choices that are also correct Russian
const INF = /^(не|Не)$/;
for (const x of all) {
  const pre = bare(x.it[2].split('{}')[0]).trim().split(/\s+/).pop() || '', hint = low(x.it[4]);
  if (INF.test(pre) && hint.includes(' / ')) {      // «Не + imperfective infinitive» is itself a correct prohibition
    const impf = hint.split(' / ')[0].trim();
    ok(!x.it[5].some(w => low(w) === impf), where(x) + ': a negated command offers the imperfective infinitive ' + impf);
  }
  if (low(x.it[3]) === 'ему') ok(!x.it[5].some(w => low(w) === 'им'), where(x) + ': им is also the dative of они');
  const h = low(x.it[4]).split(' ');      // a neuter phrase must not get a masculine adjective (s8 drills the invariable пальто on purpose)
  if (h.length === 2 && /(ое|ее)$/.test(h[0]) && x.f !== 's8.json')
    ok(!x.it[5].some(w => { const p = low(w).split(' '); return p.length === 2 && /(ый|ий|ой)$/.test(p[0]); }), where(x) + ': masculine adjective with a neuter noun: ' + x.it[5].join(', '));
}
// the genitive-plural sections test the ending, not only the case
for (const [tag, re] of [['gp.ov', /(ей|ов)$/], ['gp.ej', /(ов|ёв)$/], ['gp.zero', /(ов|ев)$/]]) {
  const xs = all.filter(x => x.f === 's27.json' && x.tag[0] === tag), hit = xs.filter(x => x.it[5].some(w => re.test(low(w)) && low(w) !== low(x.it[3])));
  ok(xs.length > 15 && hit.length >= xs.length - 3, `s27 ${tag}: ${hit.length} of ${xs.length} items offer a wrong genitive-plural ending`);
}
// a second correct form is accepted, and never offered as wrong
for (const x of all) if (x.it[7]) for (const a of x.it[7]) ok(!x.it[5].some(w => low(w) === low(a)), where(x) + ': the accepted form ' + a + ' is also a wrong choice');
const alt = (f, start, form) => all.find(x => x.f === f && bare(x.whole).startsWith(start) && (x.it[7] || []).some(a => low(a) === form));
for (const [f, start, form] of [['s103.json', 'Ночью река', 'замерзала'], ['s107.json', 'Армия отразила', 'отражала'], ['s18.json', 'Я хочу чашку', 'чаю'],
  ['s27.json', 'Сколько человек', 'людей'], ['s7.json', 'Антон, читай', 'читайте'], ['s30.json', 'Врач готов', 'готова'], ['s12.json', 'Слева от церкви', 'налево']])
  ok(alt(f, start, form), `${f}: «${start}…» should accept ${form}`);

// ----- English: American, and обед = lunch, ужин = dinner as in the course's word lists
for (const x of all) {
  const en = x.it[6] || '', ru = low(x.whole);
  ok(!/\b(tumour|autumn|pupils?|cinema|manoeuvres|sledging|keen on|in future|near by)\b/i.test(en), where(x) + ': British English: ' + en);
  if (/обед/.test(ru) && !/ужин/.test(ru)) ok(!/\b(dinner|supper)\b/i.test(en), where(x) + ': обед is lunch: ' + en);
  if (/ужин/.test(ru) && !/обед/.test(ru)) ok(!/\b(supper|lunch)\b/i.test(en), where(x) + ': ужин is dinner: ' + en);
}

console.log(fail ? `${fail} failure(s)` : `lab-s: ${all.length} sentence items, ${rules.length} rules: all checks pass`);
process.exit(fail ? 1 : 0);
