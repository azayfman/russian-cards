// Round two, new Texts passages (dlpt#2, dlpt#3, dlpt#4, dlpt#6, lab-listening#1): the sources
// tools/content/lab/px2b.txt, px2pb.txt, px3b.txt (reading 2, 2+, 3) and lx2b.txt, lx2p.txt, lx3.txt (listening 2, 2+, 3).
// Checks the layout the builder and the app rely on, the number of passages per level, that every evidence quote stands
// in one sentence of its passage, the answer-length cue, news features (datelines, sources, acronyms, abbreviations),
// the DLPT topics, and that listening texts have no digits, brackets or dotted abbreviations for the voice to misread.
// With LAB_OUT=<trial build folder> it also checks that every passage reached the right level of that build's index.json.
//   node tools/test/r2-new.test.mjs
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(root, 'tools', 'content', 'lab');
const TYPES = ['main', 'detail', 'infer', 'cause', 'purpose', 'tone', 'vocab', 'seq', 'ref', 'num'], ROLES = '+~-x';
const key = s => s.replace(/[\u0301']/g, '').toLowerCase().replace(/ё/g, 'е');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };

// file, kind, level, passages wanted, words per passage (about: the brief's ranges, with a little slack for listening)
const FILES = [
  ['px2b.txt', 'p', 'x2', 8, 145, 260], ['px2pb.txt', 'p', 'x2p', 8, 235, 360], ['px3b.txt', 'p', 'x3', 6, 335, 460],
  ['lx2b.txt', 'l', 'x2', 6, 135, 260], ['lx2p.txt', 'l', 'x2p', 6, 200, 360], ['lx3.txt', 'l', 'x3', 4, 300, 460],
];
// the builder's sentence split (tools/build_lab.py SPLIT): a quote must stand inside one sentence
const SPLIT = /(?:(?<=[.!?…])|(?<=[.!?…]["»)])|(?<=[.!?…]["»)]["»)]))\s+(?=[«"(—–-]*\s*[А-ЯЁA-Z0-9])/;
const words = t => (t.match(/[а-яёА-ЯЁ\u0301']+/g) || []).length;      // as the builder counts them (Cyrillic words only)

const passages = [];
for (const [f, kind, lv] of FILES) {
  ok(existsSync(join(SRC, f)), `${f} exists`);
  if (!existsSync(join(SRC, f))) continue;
  let cur = null;
  readFileSync(join(SRC, f), 'utf8').split(/\r?\n/).forEach((raw, i) => {
    const l = raw.trim(), where = `${f}:${i + 1}`;
    if (!l || l.startsWith('//')) return;
    if (l.startsWith('@')) { cur = { f, kind, lv, where, head: l.slice(1).split('|').map(x => x.trim()), ru: [], en: [], gl: [], qs: [] }; passages.push(cur); return; }
    ok(cur, `${where}: text before the first @ line`);
    if (!cur) return;
    const two = l.slice(0, 2);
    if (two === '= ') cur.en.push(l.slice(2));
    else if (two === '* ') cur.gl.push(l.slice(2));
    else if (two === '? ') { const m = l.match(/^\?\s*\[(\w+)\]\s*(.+)/); cur.qs.push({ where, type: m && m[1], q: m ? m[2] : l, c: {}, e: [] }); }
    else if (cur.qs.length && ROLES.includes(l[0]) && l[1] === ' ') {
      const [a, w = ''] = l.slice(2).split('//');
      ok(!cur.qs.at(-1).c[l[0]], `${where}: a second ${l[0]} line`);
      cur.qs.at(-1).c[l[0]] = { t: a.trim(), why: w.trim() };
    }
    else if (cur.qs.length && l[0] === '^') cur.qs.at(-1).e.push(...l.slice(1).split('|').map(x => x.trim()).filter(Boolean));
    else if (!cur.qs.length) cur.ru.push(l);
    else ok(false, `${where}: unexpected line after the questions began`);
  });
}

// ----- counts per level, layout, questions
for (const [f, , lv, want, lo, hi] of FILES) {
  const ps = passages.filter(p => p.f === f);
  ok(ps.length === want, `${f}: ${want} passages at level ${lv}, found ${ps.length}`);
  for (const p of ps) {
    ok(p.head.length === 3 && p.head.every(Boolean), `${p.where}: @ Russian title | genre | English title`);
    ok(p.ru.length && p.ru.length === p.en.length, `${p.where}: ${p.ru.length} Russian paragraphs, ${p.en.length} English`);
    ok(p.gl.length > 0, `${p.where}: a * glossary line`);
    const n = words(p.ru.join(' '));
    ok(n >= lo && n <= hi, `${p.where}: ${n} words, wanted about ${lo}-${hi}`);
    ok(p.qs.length >= 4 && p.qs.length <= 6, `${p.where}: 4 to 6 questions, found ${p.qs.length}`);
    const sents = p.ru.flatMap(par => par.split(SPLIT)).map(key);
    for (const q of p.qs) {
      ok(TYPES.includes(q.type), `${q.where}: question type must be one of ${TYPES.join(' ')}`);
      ok([...ROLES].every(r => q.c[r] && q.c[r].t && q.c[r].why), `${q.where}: needs + ~ - x, each with a // reason`);
      ok(new Set(Object.values(q.c).map(c => c.t.toLowerCase())).size === 4, `${q.where}: two choices have the same text`);
      ok(q.e.length > 0, `${q.where}: no ^ evidence quote`);
      for (const e of q.e) ok(sents.some(s => s.includes(key(e))), `${q.where}: quote not found inside one sentence: ${e.slice(0, 50)}`);
      ok(!/[а-яё]'/i.test(q.q + Object.values(q.c).map(c => c.t + c.why).join(' ')), `${q.where}: stress apostrophe outside the passage text`);
    }
  }
}
const allQ = passages.flatMap(p => p.qs.map(q => Object.assign(q, { p })));
ok(allQ.length >= 190, `questions in the new files: ${allQ.length}`);
// a mix of question types, with purpose and tone at 2+ and 3
const byType = t => allQ.filter(q => q.type === t).length;
for (const t of ['main', 'detail', 'infer', 'vocab', 'cause']) ok(byType(t) >= 10, `${t} questions: ${byType(t)}`);
for (const t of ['purpose', 'tone', 'num']) ok(byType(t) >= 4, `${t} questions: ${byType(t)}`);
ok(byType('ref') >= 2, `ref questions: ${byType('ref')}`);
for (const p of passages.filter(p => /x2p|x3/.test(p.lv))) ok(p.qs.some(q => ['purpose', 'tone', 'infer'].includes(q.type)), `${p.where}: a 2+ or 3 passage asks about purpose, tone or inference`);
const bulletin = p => p.head[1] === 'радионовости' && p.ru.length >= 4;      // a bulletin of separate items has no single main idea
for (const p of passages.filter(p => !bulletin(p))) ok(p.qs.some(q => q.type === 'main' || q.type === 'purpose'), `${p.where}: a main-idea or purpose question`);

// ----- the answer-length cue: the best answer about a quarter of the time at each length rank (ties shared out)
function rankShares(qs) {
  const R = [0, 0, 0, 0];
  for (const q of qs) {
    const L = [...ROLES].map(r => q.c[r].t.length), me = q.c['+'].t.length;
    const longer = L.filter(x => x > me).length, tie = L.filter(x => x === me).length;
    for (let i = longer; i < longer + tie; i++) R[i] += 1 / tie;
  }
  return R.map(x => x / (qs.length || 1));
}
const pct = R => R.map(x => Math.round(x * 100) + '%').join(' ');
const R = rankShares(allQ);
console.log(`  new passages: ${allQ.length} questions, best answer by length rank 1..4: ${pct(R)}`);
ok(R.every(x => x >= 0.15 && x <= 0.35), `each length rank near a quarter: ${pct(R)}`);
for (const [f] of FILES) {
  const r = rankShares(allQ.filter(q => q.p.f === f));
  ok(r[0] <= 0.35 && r[0] + r[1] <= 0.6 && r[3] >= 0.15, `${f}: length ranks ${pct(r)}`);
}
const top2 = allQ.filter(q => { const L = Object.fromEntries([...ROLES].map(r => [r, q.c[r].t.length])); const s = [...ROLES].sort((a, b) => L[b] - L[a]); return new Set(s.slice(0, 2)).has('+') && new Set(s.slice(0, 2)).has('-') && L[s[1]] > L[s[2]]; }).length;
ok(top2 / allQ.length <= 0.25, `the best and the tempting answer are the two longest in ${top2} of ${allQ.length}`);

// ----- listening: the phone's voice reads them
for (const p of passages.filter(p => p.kind === 'l')) {
  const t = p.ru.join(' ');
  ok(!/\d/.test(t), `${p.where}: a listening text must spell numbers out`);
  ok(!/[()[\]]/.test(t), `${p.where}: a listening text cannot have brackets`);
  ok(!/(^|[^а-яё])(тыс|млн|млрд|руб|км|га|г|ул|т)\.(?=\s|$)/i.test(t), `${p.where}: no dotted abbreviations in a listening text`);
}
// three listening genres at 2+ and 3 at least: news, interview or debate, commentary or report
const genres = new Set(passages.filter(p => p.kind === 'l').map(p => p.head[1]));
ok(genres.size >= 6, `listening genres: ${[...genres].join(', ')}`);
ok(passages.filter(p => p.kind === 'l' && p.ru.length > 1 && p.ru.every(x => x.startsWith('—'))).length >= 4, 'several listening passages are dialogues (two voices)');

// ----- features of real news (dlpt#6): datelines, attributed sources, acronyms, abbreviations, real places
const news = passages.filter(p => p.kind === 'p' && p.lv !== 'x3');
for (const p of news) ok(/^[А-ЯЁ'-]{3,}, \d{1,2} (января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)\./.test(p.ru[0]), `${p.where}: a news report opens with a dateline (CITY, day month.)`);
const readAll = passages.filter(p => p.kind === 'p').map(p => p.ru.join(' ')).join(' ');
const listenAll = passages.filter(p => p.kind === 'l').map(p => p.ru.join(' ')).join(' ');
const ACR = ['РФ', 'ВВС', 'ВМФ', 'ВДВ', 'МЧС', 'ЧС', 'МИД', 'НАТО', 'ООН', 'ВОЗ', 'ЦБ', 'УК', 'ФСБ', 'СО РАН', 'ВНИРО', 'ОРВИ', 'ОПЕК', 'ЮАР', 'США', 'СМС'];
const acr = ACR.filter(a => new RegExp(`(^|[^А-ЯЁ])${a.replace(' ', '\\s')}(?![А-ЯЁ])`).test(readAll + ' ' + listenAll));
ok(acr.length >= 14, `acronyms used: ${acr.join(' ')}`);
const abbr = ['тыс.', 'млн', 'млрд', 'руб.', 'км', 'га', '%'].filter(a => readAll.includes(a));
ok(abbr.length >= 6, `abbreviations in the reading texts: ${abbr.join(' ')}`);
const src = (readAll + ' ' + listenAll).match(/по данным|как сообщил|сообщили в|по словам|по оценк|по мнению/g) || [];
ok(src.length >= 30, `attributed sources (по данным, как сообщили, по словам…): ${src.length}`);
const places = ['Калининград', 'Астан', 'Екатеринбург', 'Якут', 'Новосибирск', 'Перм', 'Москв', 'Мурманск', 'Баку', 'Владивосток', 'Пекин', 'Душанбе', 'Улан-Батор', 'Казан', 'Нижн', 'Псковск', 'Краснодарск'];
ok(places.filter(x => key(readAll + listenAll).includes(key(x))).length >= 15, 'real cities and regions are named');

// ----- the DLPT topics (dlpt#2): military, diplomacy, security and crime, economy, science and health, society, environment, culture
const TOPICS = {
  military: /учени|флот|войск|десант|ледокол|оборон|вооружени/, diplomacy: /переговор|дипломат|делегац|министров иностранных|коммюнике|межправительственн/,
  security: /хакер|мошенни|уголовн|приговор|спецслужб|ФСБ|распознавани/, economy: /ставк|пошлин|экспорт|цен[аы] на|ипотек|импортозамещ|санкци/,
  health: /корь|грипп|вакцин|прививк|рентген|эмбрион|генов/, society: /рождаемост|деревн|отсрочк|выплат/,
  environment: /пожар|паводок|паводк|леопард|мерзлот|мусор|осетр|осётр|льдин/, culture: /икон|выставк|кино|фильм/,
};
for (const [t, rx] of Object.entries(TOPICS)) {
  const n = passages.filter(p => rx.test(p.ru.join(' '))).length;
  ok(n >= 2, `${t}: ${n} passages`);
}
ok(passages.filter(p => TOPICS.military.test(p.ru.join(' ')) || TOPICS.diplomacy.test(p.ru.join(' ')) || TOPICS.security.test(p.ru.join(' '))).length >= 14, 'military, diplomatic and security texts are a large share');

// ----- the trial build: every passage at its level (LAB_OUT=<folder> as for tools/build_lab.py)
const OUT = process.env.LAB_OUT;
if (OUT && existsSync(join(OUT, 'index.json'))) {
  const idx = JSON.parse(readFileSync(join(OUT, 'index.json'), 'utf8'));
  for (const p of passages) {
    const rows = (idx[p.kind] || {})[p.lv] || [];
    const row = rows.find(r => key(r[1]) === key(p.head[0]));
    ok(row, `${p.where}: «${p.head[0]}» is in ${p.kind}.${p.lv} of the trial index.json`);
    if (row) ok(row[4] === p.qs.length, `${p.where}: ${p.qs.length} questions in the source, ${row[4]} in the build`);
  }
  const file = { p: { x2: 'px2.json', x2p: 'px2p.json', x3: 'px3.json' }, l: { x2: 'lx2.json', x2p: 'lx2p.json', x3: 'lx3.json' } };
  for (const p of passages) {
    const d = JSON.parse(readFileSync(join(OUT, file[p.kind][p.lv]), 'utf8'));
    const it = d.items.find(i => key(i.t) === key(p.head[0]));
    if (!it) continue;
    ok(it.q.every(q => q[3].length > 0), `${p.where}: every question points at evidence sentences in the build`);
    ok(!/[а-яё]'/i.test(JSON.stringify(it)), `${p.where}: no stress apostrophe left in the built passage`);
  }
} else console.log('  (set LAB_OUT to a trial build folder to check the built index)');

console.log(fail ? `r2-new: ${fail} failed` : `r2-new: all passed (${passages.length} passages, ${allQ.length} questions)`);
process.exit(fail ? 1 : 0);
