// Round two of the Texts tab: the mock listening exam (plays, clock, kept unfinished, marked at the end, history, review), levels 2+ and 3
// by ear, listening by level and by kind, the grammar-example map, and the English practice after a passage.
//   node tools/test/r2-texts.test.mjs        (LAB_OUT=<folder> reads a trial build of the Texts data instead of data/lab)
import './shim.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const nodes = new Map();
const node = sel => { if (!nodes.has(sel)) nodes.set(sel, { style: { setProperty() { } }, dataset: {}, hidden: true, classList: { add() { }, remove() { }, toggle() { }, contains() { return false; }, replace() { } }, addEventListener() { }, querySelector() { return null; }, querySelectorAll() { return []; }, focus() { }, blur() { }, setAttribute() { }, append() { }, remove() { }, scrollIntoView() { }, scrollTo() { }, getBoundingClientRect() { return { width: 100, height: 100, top: 1, left: 1, bottom: 101 }; } }); return nodes.get(sel); };
document.querySelector = node; document.querySelectorAll = sel => /opt/.test(sel) ? [0, 1, 2, 3].map(i => node(sel + i)) : []; document.body.style = {}; document.createElement = () => node('tmp');
Object.assign(globalThis, { innerWidth: 430, innerHeight: 932, matchMedia: () => ({ matches: false }), requestAnimationFrame() { }, cancelAnimationFrame() { } });
const spoken = [];
globalThis.speechSynthesis = { getVoices: () => [{ lang: 'ru-RU', name: 'Ru', localService: true }], cancel() { }, addEventListener() { }, speak(u) { spoken.push(u.text); u.onstart && u.onstart(); u.onend && u.onend(); } };
globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
// Texts data: data/lab, or a trial build; lx2p and lx3 can be stood in for by renamed copies of lx2 (FAKE), to test the upper levels.
const LAB = process.env.LAB_OUT, FAKE = {}, base = globalThis.fetch;
globalThis.fetch = async u => { const m = /^data\/lab\/(.+)$/.exec(u); if (m && FAKE[m[1]]) return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(FAKE[m[1]])) }; if (m && LAB) { const body = readFileSync(join(LAB, m[1]), 'utf8'); return { ok: true, status: 200, json: async () => JSON.parse(body) }; } return base(u); };
const { S, META } = await import('../../js/store.js');
const { loadData } = await import('../../js/data.js');
await import('../../js/session.js');
await loadData();
// Exercise the device speaker stub, including interrupted speech and refunds.
Object.assign(S, { native: false, sfx: false, haptics: false, xp: false, confetti: false, celeb: false, fx: false, reduceMotion: true, labSlow: false });
localStorage.setItem('rc3l', '{"v":2,"from":"a newer version"}');      // a store this version cannot read
const LIS = {}; globalThis.addEventListener = (t, f) => (LIS[t] ??= []).push(f);
const lab = await import('../../js/lab.js'), { labTest: T, LAB_ACT, labIndex, labExport, labImport, labReset, LEVELS } = lab;
const { examplePair } = await import('../../js/adaptive.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }, eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const until = async (f, ms = 15000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };
const LVK = LEVELS.map(l => l[0]), html = sel => node(sel).innerHTML || '';
const closeAll = () => { for (let i = 0; i < 3 && T.ls(); i++) { T.ls().quitArmed = true; LAB_ACT.labQuit(); } };      // a round with answers ends on its summary first
const playAll = async () => { if (!T.sp().on) LAB_ACT.labPlay(); await until(() => !T.sp().on); };      // one play, heard to its end

// 0. An unreadable store is kept aside; another tab's save is merged in, not overwritten.
eq(localStorage.getItem('rc3l.bad'), '{"v":2,"from":"a newer version"}', 'the unreadable store is copied aside before any write');
T.markSeen('s1', 'AAAA'); T.flushLab();
LIS.storage[0]({ key: 'rc3l', newValue: JSON.stringify({ v: 1, seen: { s2: 'BBBB' }, ex: [] }) });
ok(labExport().seen.s1 === 'AAAA' && labExport().seen.s2 === 'BBBB', 'another tab’s progress is merged with this one’s');
ok(/AAAA/.test(localStorage.getItem('rc3l')) && /BBBB/.test(localStorage.getItem('rc3l')), '…and the merge is written back');

// 1. The listening exam climbs from level 1 to the highest level written for the ear, about six questions a level.
labReset(); const IX = await labIndex();
const earLevels = LVK.filter(k => (IX.l[k] || []).length);
let plan = T.exPlan(true);
ok(plan && plan.form === 'ear' && plan.list.every(x => x[0] === 'l' + x[2]), 'a listening plan, from the passages by ear');
const lvs = plan.list.map(x => x[2]);
ok(lvs.every((k, i) => !i || LVK.indexOf(k) >= LVK.indexOf(lvs[i - 1])), 'it climbs, level by level');
eq([lvs[0], lvs[lvs.length - 1]], [earLevels[0], earLevels[earLevels.length - 1]], 'from level 1 to the highest level present');
for (const k of earLevels) { const q = plan.list.filter(x => x[2] === k).reduce((a, x) => a + IX.l[k].find(p => p[0] === x[1])[4], 0); ok(q >= 3 && q <= 9, `level ${k}: about six questions (${q})`); }
ok(T.exPlan(false) && T.exPlan(false).form !== 'ear', 'the reading exam is planned as before');

// 2. A sitting: nothing heard, nothing answered; two plays, no third; plays kept per passage; the clock and plays survive leaving.
S.labExPlays = 2; S.labExamMin = 60;
LAB_ACT.labExGo({ dataset: { lis: '1' } }); await until(() => T.ls());
let s = T.ls();
ok(s.ex.lis && s.listen && s.ex.plays === 2 && s.ex.form === 'ear', 'a listening exam starts, two plays a passage');
ok(s.ex.limit > 0 && s.ex.limit === Math.round(60 * s.total / 30) * 60, 'its time limit scales with its questions');
ok(/Listen, then answer/.test(html('#lbody')) && /once the exam is marked/.test(html('#lbody')), 'the text is hidden until the exam is marked');
LAB_ACT.labPick({ dataset: { i: '0', q: '0' } }); eq(s.pick[0], null, 'no answer before the passage is heard');
const priorSpeak=speechSynthesis.speak;
speechSynthesis.speak=u=>{ u.onstart(); u.onerror(); };
await playAll();
ok(!T.sp().heard && T.sp().plays===0 && s.ex.hold, 'an interrupted prompt refunds the play and pauses the clock');
LAB_ACT.labPick({dataset:{q:'0',i:'1'}}); eq(s.pick[0],null,'unheard question stays blank');
speechSynthesis.speak=priorSpeak;
await playAll(); eq(T.sp().plays, 1, 'one play used');
ok(spoken.length >= s.P.ru.flat().length, 'the whole passage was spoken');
LAB_ACT.labPick({ dataset: { i: '2', q: '0' } }); eq(s.pick[0], 2, 'after hearing it, an answer is taken');
await playAll(); eq(T.sp().plays, 2, 'the second play');
LAB_ACT.labPlay(); eq(T.sp().plays, 2, 'no third play'); ok(!T.sp().on, '…and nothing is spoken');
LAB_ACT.labExNext(); eq([s.ex.pi, T.sp().plays, T.sp().heard], [1, 0, false], 'the next passage has its own plays');
ok(T.sp().list.length && T.sp().list[0] === s.P.ru.flat()[0], 'and the player holds its sentences');
LAB_ACT.labExPrev(); eq([T.sp().plays, T.sp().heard], [2, true], 'back again, its two plays are remembered');
LAB_ACT.labExNext();
s.ex.used = 125; LAB_ACT.labQuit(); LAB_ACT.labQuit(); ok(!T.ls(), 'leaving takes two taps');
const kept = T.exSaved(true); ok(kept && kept.form === 'ear' && kept.pl === 2 && kept.pi === 1 && kept.parts[0][6] === 2 && kept.parts[0][3][0] === 2, 'the unfinished exam is kept: passage, answers, plays');
eq(T.exSaved(false), null, 'the reading exam is not touched');
ok(/Listening exam in progress/.test((lab.renderLab(), html('#v-lab'))), 'the Texts screen offers to pick it up');
LAB_ACT.labExGo({ dataset: { lis: '1' } }); await new Promise(r => setTimeout(r, 50)); ok(!T.ls(), 'a second listening exam does not start over the kept one');
LAB_ACT.labExGo({ dataset: { resume: '1', lis: '1' } }); await until(() => T.ls()); s = T.ls();
eq([s.ex.pi, s.ex.used, s.ex.parts[0].pick[0], s.ex.parts[0].plays], [1, 125, 2, 2], 'picked up where it was left');

// 3. Finished: marked as listening, by level and kind; the passages count as heard; the sitting keeps its conditions.
const lis0 = labExport().lis.reduce((a, b) => a + b, 0);
for (let i = 0; i < s.ex.parts.length; i++) { if (s.ex.pi !== i) LAB_ACT.labExJump({ dataset: { i: String(i) } }); if (!T.sp().heard) await playAll(); s.ex.parts[i].P.q.forEach((Q, qi) => { const right = s.ord[qi].indexOf(0); LAB_ACT.labPick({ dataset: { i: String(i % 3 ? right : (right + 1) % 4), q: String(qi) } }); }); }
ok(s.ex.parts.every(p => p.pick.every(x => x != null)), 'every question answered');
LAB_ACT.labExDone();
const X = labExport(), last = X.ex[X.ex.length - 1];
ok(s.fin && last.f === 'ear' && last.pl === 2 && last.parts.length === s.ex.parts.length, 'the sitting is recorded as a listening exam');
eq(Object.keys(last.lv), [...new Set(lvs)], 'by level, every level it climbed');
ok(Object.keys(last.ty).length > 0, 'by kind of question');
ok(/Listening practice band/.test(html('#lbody')) && /By level/.test(html('#lbody')) && /By kind of question/.test(html('#lbody')), 'the result names the listening level, with its breakdowns');
if (earLevels[earLevels.length - 1] !== 'x3') ok(/cannot show a higher level/.test(html('#lbody')), 'and says how high it can go');
ok(s.ex.parts.every(p => X.pass[p.f + ':' + p.P.id]), 'each passage now counts as heard');
eq(X.lis.reduce((a, b) => a + b, 0) - lis0, s.total, 'the answers count by ear, not as reading');
ok(Object.values(X.lt).reduce((a, x) => a + x[0] + x[1] + x[2] + x[3], 0) >= s.total, 'and by kind of question by ear');
eq(T.exSaved(true), null, 'the kept copy is gone');
LAB_ACT.labExOpen({ dataset: { i: '0' } }); ok(T.sp().list.length > 0 && /data-act="labPlay"/.test(html('#lbody')) && /labEvSay/.test(html('#lbody')), 'the review can be heard again, with the text');
LAB_ACT.labQuit();
const back = labExport(); labImport(back, true); const again = labExport().ex.pop(); eq([again.f, again.pl, again.parts.length], ['ear', 2, last.parts.length], 'a backup keeps the listening sitting');
plan = T.exPlan(true); ok(plan.list.some(x => !X.pass[x[0] + ':' + x[1]]) || plan.rep > 0, 'the next exam takes unheard passages first');

// History: the listening sheet lists listening sittings, the reading sheet does not; a past sitting opens again for review.
LAB_ACT.labExam({ dataset: { lis: '1' } }); await new Promise(r => setTimeout(r, 30)); ok(/Your listening exams/.test(html('#spc')) && /listening/.test(html('#spc')), 'listening history');
LAB_ACT.labExam({ dataset: {} }); await new Promise(r => setTimeout(r, 30)); ok(!/Your reading exams/.test(html('#spc')), 'the reading history has no listening sittings');
LAB_ACT.labExPast({ dataset: { t: String(last.t) } }); await until(() => T.ls()); s = T.ls();
ok(s.fin && s.ex.lis && s.ex.plays === 2 && /Listening practice band/.test(html('#lbody')), 'a past listening sitting reopens');
LAB_ACT.labQuit();

// 4. One play, and a reading exam beside a kept listening one.
S.labExPlays = 1; LAB_ACT.labExGo({ dataset: { lis: '1' } }); await until(() => T.ls()); s = T.ls(); eq(s.ex.plays, 1, 'one play when chosen');
await playAll(); LAB_ACT.labPlay(); eq(T.sp().plays, 1, 'and only one'); LAB_ACT.labQuit(); LAB_ACT.labQuit();
LAB_ACT.labExGo({ dataset: {} }); await until(() => T.ls()); s = T.ls(); ok(!s.ex.lis && !s.listen && T.sp().list.length === 0, 'a reading exam starts while a listening one is kept');
LAB_ACT.labQuit(); LAB_ACT.labQuit(); ok(T.exSaved(true) && T.exSaved(false), 'both are kept, apart');
const only = labExport(); labImport(only, true); eq([T.exSaved(true), T.exSaved(false)], [null, null], 'a replacing import drops both');
S.labExPlays = 2;

// 5. Levels 2+ and 3 by ear: once passages exist there, the exam reaches them and every listening screen names them right.
labReset(); T.unIx();
const lx2 = JSON.parse(readFileSync(join(LAB || 'data/lab', 'lx2.json'), 'utf8'));
for (const [k, tag] of [['x2p', 'P'], ['x3', 'T']]) if (!readIx().l[k]) { FAKE['l' + k + '.json'] = { ...lx2, n: k, items: lx2.items.map(it => ({ ...it, id: tag + it.id.slice(1) })) }; }
function readIx() { return JSON.parse(readFileSync(join(LAB || 'data/lab', 'index.json'), 'utf8')); }
if (Object.keys(FAKE).length) { const ix = readIx(); for (const k of ['x2p', 'x3']) if (!ix.l[k]) ix.l[k] = ix.l.x2.map(p => [(k === 'x2p' ? 'P' : 'T') + p[0].slice(1), ...p.slice(1)]); FAKE['index.json'] = ix; }
const IX2 = await labIndex(); plan = T.exPlan(true);
ok(IX2.l.x2p && IX2.l.x3, 'listening passages at 2+ and 3');
eq(plan.list[plan.list.length - 1][2], 'x3', 'the exam climbs to level 3');
ok(plan.list.some(x => x[2] === 'x2p'), '…through 2+');
S.labLLevel = 'x2p'; LAB_ACT.labHear(); await new Promise(r => setTimeout(r, 30));
ok(/data-v="x2p"[^>]*>2\+</.test(html('#spc')) && /data-v="x3"[^>]*>3</.test(html('#spc')), 'the level filter labels 2+ and 3');
ok(/Longer reports with background and opinion/.test(html('#spc')), 'and says what 2+ sounds like');
LAB_ACT.labRead({ dataset: { next: '1', kind: 'l' } }); await until(() => T.ls()); s = T.ls();
ok(s.f === 'lx2p' && /Level 2\+/.test(html('#lbody')), 'a 2+ passage is labelled Level 2+');
LAB_ACT.labQuit();
LAB_ACT.labExam({ dataset: { lis: '1' } }); await new Promise(r => setTimeout(r, 30)); ok(/to level 3/.test(html('#spc')) && !/highest level this exam can show/.test(html('#spc')), 'the exam sheet says it reaches level 3');
for (const k in FAKE) delete FAKE[k]; T.unIx(); await labIndex();

// 6. Grammar examples: у + genitive is the preposition, not есть / нет; lesson 30's от / чем / на mix gets none.
ok(/^По\u0301?сле/.test(examplePair('u', 18)[2]), 'у + genitive gets the preposition pair');
eq(examplePair('ot', 30), null, 'lesson 30 «от, чем, на» gets no single-case pair');
ok(/^По\u0301?сле/.test(examplePair('ot', 19)[2]), 'lesson 19 от + genitive keeps its pair');

// 7. Into English: numbers in words or digits, names that do not open a sentence; a passage read is rendered, one heard is summed up.
const { enNums, enFacts, hasFact } = lab;
eq([...enNums('more than two hundred vehicles, 1,500 people and twenty-four hours; three thousand twenty')], [1500, 200, 24, 3020], 'numbers in digits and in words');
eq([...enNums('five, six')], [5, 6], 'a comma ends a number');
const facts = enFacts('A heavy snowfall that began on Monday night stuck more than two hundred vehicles on the highway near Yartsevo. Schools in three settlements are closed. Olya’s train is late.');
ok(['Monday', 'two hundred', 'Yartsevo', 'three'].every(f => facts.includes(f)) && !facts.includes('Schools') && !facts.includes('A') && !facts.includes('Olya'), 'names and numbers, not words that open a sentence: ' + facts.join(', '));
ok(hasFact('About 200 cars got stuck', 'two hundred') && hasFact('near Yartsev', 'Yartsevo') && !hasFact('on Tuesday', 'Monday'), 'a fact is found in the learner’s words, digits or not');
labReset(); const lx1 = (await (await fetch('data/lab/lx1.json')).json()).items[0];
LAB_ACT.labRead({ dataset: { f: 'lx1', id: lx1.id } }); await until(() => T.ls()); s = T.ls();
await playAll(); s.P.q.forEach((Q, qi) => LAB_ACT.labPick({ dataset: { i: '0', q: String(qi) } })); LAB_ACT.labSubmit();
ok(s.fin && /Sum it up in English/.test(html('#lbody')), 'after a passage by ear: sum it up in English');
LAB_ACT.labRen(); ok(/Put it into English/.test(html('#spc')) && /id="rent"/.test(html('#spc')), 'the sheet asks for the English');
node('#rent').value = ''; LAB_ACT.labRenCheck(); ok(!/The course's English/.test(html('#spc')), 'nothing written: nothing compared');
node('#rent').value = 'Olya will be late, about ten minutes.'; LAB_ACT.labRenCheck();
ok(html('#spc').includes(lx1.en.join(' ').replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/"/g, '&quot;').slice(0, 30)) && /Names and numbers in it|The main point/.test(html('#spc')), 'the model and its names and numbers are shown');
LAB_ACT.labRenPick({ dataset: { i: '0' } }); ok(/id="rent"/.test(html('#spc')) && /panel rtxt/.test(html('#spc')), 'one paragraph at a time, its Russian shown');
LAB_ACT.labRenDone(); LAB_ACT.labQuit();

// 8. Words I confuse: a pair of the learner's own can be taken off the list; a built-in pair cannot.
const { contrasts, CONTRAST_ACT } = await import('../../js/contrast.js'), { evidence, pairKey } = await import('../../js/learning.js'), { CARDS } = await import('../../js/data.js');
const ca = Object.values(CARDS).find(c => c.id === 'v:23:прошлый'), cb = Object.values(CARDS).find(c => c.id === 'v:13:последний'), cc = Object.values(CARDS).find(c => c.id === 'v:9:идти');
if (ca && cb) { S.cur = 15; evidence().pairs = { [pairKey(ca.id, cb.id)]: [2, Date.now()] }; const own = contrasts().find(p => !p.sentences); ok(own && own.key === pairKey(ca.id, cb.id), 'a personal pair keeps its key');
  CONTRAST_ACT.confusions(); ok(/data-act="pairForget"/.test(html('#spc')) && (html('#spc').match(/pairForget/g) || []).length === 1, 'one Not a mix-up button, on the personal pair only');
  CONTRAST_ACT.pairForget({ dataset: { k: own.key } }); ok(!contrasts().some(p => !p.sentences) && !/pairForget/.test(html('#spc')), 'taken off the list, and the sheet redrawn'); S.cur = 38; }

// 10. Rounds: a miss is followed by a new sentence on its rule, or with daily review off comes back itself three or more later; 'I was right' undoes the miss, its count and its return day;
// a quick-read round of one kind stays in it; a reading exam picks up with the same order and answers.
labReset(); Object.assign(S, { labRetry: true, labSched: true, labInput: 'choose', labN: 10, labCount: false, autoAdv: false, cur: 18, labScope: 'cur', labCur: 0 });
LAB_ACT.labGo({ dataset: { m: 'fill', n: '18' } }); await until(() => T.ls()); s = T.ls();
let k = s.q.findIndex(x => x.it[5].length); if (k < 0) k = 0;
{ const x = s.q[k]; s.pos = k; T.fill(); s.shown = 0; const wrong = s.cur.opts.findIndex(o => o !== x.it[3]); LAB_ACT.labPick({ dataset: { i: String(wrong) } });
  ok(s.cur.done && !s.cur.ok && T.lb().miss['s18'] && T.lb().miss['s18'].includes(x.it[0]), 'a miss is recorded');
  const cleared = s.cleared, size = s.q.length; LAB_ACT.labCont(); const at = s.q.findIndex(y => y.follow), y = s.q[at];
  ok(y && at > k && at <= k + 3 && y.tag[0] === x.tag[0] && y.it[0] !== x.it[0] && s.q.filter(z => z.it[0] === y.it[0]).length === 1, 'another sentence on the same rule follows');
  ok(s.cleared === cleared && s.q.length === size + 1 && s.total === size && !s.q.some(z => z.again) && T.lb().due['s18:' + x.it[0]], 'the round keeps its length, and the missed sentence keeps its day');
  s.pos = at; T.fill(); s.shown = 0; const answer = s.cur.x.it[3]; if (s.cur.choose) LAB_ACT.labPick({ dataset: { i: String(s.cur.opts.findIndex(o => o !== answer)) } }); else { node('#ltin').value = 'нетнет'; LAB_ACT.labCheck(); }
  LAB_ACT.labCont(); ok(s.q.length === size + 1 && T.lb().due['s18:' + y.it[0]], 'a missed follow-up waits for its own day and calls for no other'); }
closeAll();
labReset(); S.labSched = false; LAB_ACT.labGo({ dataset: { m: 'fill', n: '18' } }); await until(() => T.ls()); s = T.ls();
{ const x = s.q[0]; T.fill(); s.shown = 0; if (s.cur.choose) LAB_ACT.labPick({ dataset: { i: String(s.cur.opts.findIndex(o => o !== x.it[3])) } }); else { node('#ltin').value = 'нетнет'; LAB_ACT.labCheck(); }
  LAB_ACT.labCont(); const back = s.q.findIndex((y, i) => i > 0 && y.again && y.it[0] === x.it[0]); ok(back >= 4 && !s.q.some(y => y.follow), 'with daily review off the missed sentence itself comes back, three or more later (' + back + ')'); }
S.labSched = true; closeAll();
labReset(); S.labInput = 'type';
LAB_ACT.labGo({ dataset: { m: 'fill', n: '18' } }); await until(() => T.ls()); s = T.ls();
{ const i = s.q.findIndex(x => x.it[4] && !/—/.test(x.it[3])); s.pos = i; T.fill(); ok(!s.cur.choose, 'a typed sentence'); const x = s.cur.x, tk = '18:' + x.tag[0];
  node('#ltin').value = 'неправильно'; LAB_ACT.labCheck(); ok(!s.cur.ok && T.lb().tag[tk][1] === 1 && T.lb().due['s18:' + x.it[0]], 'a typed miss: counted wrong, due tomorrow');
  LAB_ACT.labOver(); ok(s.cur.ok && T.lb().tag[tk][0] === 1 && T.lb().tag[tk][1] === 0 && !T.lb().due['s18:' + x.it[0]] && !(T.lb().miss['s18'] || '').includes(x.it[0]), "'I was right' undoes the miss, its count and its day"); }
closeAll();
LAB_ACT.labGo({ dataset: { m: 'quick', type: '2' } }); await until(() => T.ls()); s = T.ls();
ok(s.q.length && s.q.every(x => String(x.it[1]) === '2' && x.n <= 18), 'a quick-read round of one kind stays in it, in the lessons so far');
closeAll();
LAB_ACT.labExGo({ dataset: {} }); await until(() => T.ls()); s = T.ls();
const ord0 = s.ex.parts.map(p => p.ord.map(o => o.join(''))), ids0 = s.ex.parts.map(p => p.P.id); LAB_ACT.labPick({ dataset: { i: '1', q: '0' } }); LAB_ACT.labExNext(); LAB_ACT.labPick({ dataset: { i: '3', q: '1' } });
LAB_ACT.labQuit(); LAB_ACT.labQuit(); LAB_ACT.labExGo({ dataset: { resume: '1' } }); await until(() => T.ls()); s = T.ls();
eq([s.ex.parts.map(p => p.P.id), s.ex.parts.map(p => p.ord.map(o => o.join(''))), s.ex.parts[0].pick[0], s.ex.parts[1].pick[1], s.ex.pi], [ids0, ord0, 1, 3, 1], 'a reading exam picks up with the same passages, order and answers');
LAB_ACT.labQuit(); LAB_ACT.labQuit(); labReset(); S.labInput = 'choose';

// The forward-only option locks pages on leaving, including across reload.
S.labExForward=true;
LAB_ACT.labExGo({ dataset:{} }); await until(()=>T.ls()); s=T.ls();
ok(s.ex.forward && /Forward only/.test(html('#lfoot')), 'forward-only instructions are on the paper');
LAB_ACT.labExNext(); eq(s.ex.pi,0,'a page with blanks stays open');
s.P.q.forEach((_,qi)=>LAB_ACT.labPick({ dataset:{ i:'0', q:String(qi) } }));
ok(/Lock and continue/.test(html('#lfoot')) && !/ disabled/.test(html('#lfoot')), 'answering the page unlocks Continue');
LAB_ACT.labExNext(); eq(s.ex.pi,1,'the next page opens');
LAB_ACT.labExPrev(); eq(s.ex.pi,1,'no return after locking');
LAB_ACT.labQuit(); LAB_ACT.labQuit(); S.labExForward=false;
LAB_ACT.labExGo({ dataset:{resume:'1'} }); await until(()=>T.ls()); s=T.ls();
ok(s.ex.forward && s.ex.pi===1,'a resume keeps forward-only even after a setting change');
LAB_ACT.labQuit(); LAB_ACT.labQuit(); labReset();

// 9. Numbers: the genitive after о́коло / бо́лее / до, and telephone numbers, both by ear.
const NUM = await import('../../js/numbers.js'), pl = t => t.replace(/\u0301/g, '');
eq([235, 21000, 1000, 2000000, 11000, 1, 40, 90, 100, 1001, 3500].map(x => pl(NUM.ruGen(x))), ['двухсот тридцати пяти', 'двадцати одной тысячи', 'тысячи', 'двух миллионов', 'одиннадцати тысяч', 'одного', 'сорока', 'девяноста', 'ста', 'тысячи одного', 'трёх тысяч пятисот'], 'the genitive of numbers');
for (let i = 0; i < 300; i++) { const q = NUM.numQ('gen', 1e6); ok(/^(о́коло|бо́лее|ме́нее|до|бо́льше|ме́ньше|от) /.test(q.words) && NUM.numCheck('gen', q, NUM.group(q.ans)) && (!/челове́ка$/.test(q.words) || /одного́ челове́ка$/.test(q.words)), 'a genitive question: ' + q.words); }
for (let i = 0; i < 200; i++) { const q = NUM.numQ('phone', 0); ok(/^8\d{10}$/.test(q.ans) && NUM.numCheck('phone', q, q.ans.replace(/^8(\d{3})(\d{3})(\d\d)(\d\d)$/, '+7 ($1) $2-$3-$4')) && !NUM.numCheck('phone', q, q.ans.slice(0, -1)), 'a phone number: ' + q.words); }
eq(NUM.numQ('phone', 0, (() => { const r = [0, 0, .1, .6, 0, .3, 0, .5, 0, .2, .7]; let k = 0; return () => r[k++ % r.length]; })()).words.split(', ').length, 5, 'said in five groups');
ok(NUM.NUM_KINDS.some(k => k[0] === 'gen') && NUM.HEAR_KINDS.has('phone'), 'both are trainer kinds, heard');

// 11. The adaptive ladder: ordinary typed answers lift a point to level 3; with dictation off, level 5 is skipped both ways.
const AD = await import('../../js/adaptive.js'); META.stages = {};
eq([AD.creditTyped('18:net'), AD.creditTyped('18:net'), AD.stage('18:net')[0]], [1, 3, 3], 'two right typed answers lift a point to level 3');
eq(AD.creditTyped('18:net'), 3, '…and never above it');
S.labDict = false; eq(AD.moveStage('1:x', [4, 1, 0], true), 6, 'dictation off: from the gap straight to translation'); eq(AD.moveStage('1:x', [6, 0, 0], false), 4, '…and back down to the gap');
S.labDict = true; eq(AD.moveStage('1:x', [4, 1, 0], true), 5, 'dictation on: level 5 as before');

// 12. Quick listens: only texts that work by ear; a miss by ear is kept apart and comes back by ear.
labReset(); S.cur = 23; S.labQN = 10; S.labQFeed = 'each';
LAB_ACT.labGo({ dataset: { m: 'quick', hear: '1' } }); await until(() => T.ls()); s = T.ls();
ok(s.hear && s.q.every(x => lab.earOk(x.it)), 'no digits and no written cues in a quick listen');
await playAll(); s.cur.sel = null; const wrongQ = s.cur.order.findIndex(r => r !== 0); LAB_ACT.labQCheck(); s.shown = 0; LAB_ACT.labPick({ dataset: { i: String(wrongQ) } }); LAB_ACT.labQCheck();
const qx = s.cur.x; ok(s.cur.done && (T.lb().miss['h' + qx.f.slice(1)] || '').includes(qx.it[0]) && !(T.lb().miss[qx.f] || '').includes(qx.it[0]), 'a miss by ear is kept as a listening miss, not a reading one');
ok(s.ans.length === 1 && s.missed.size === 1, 'the answer is in the round summary, and the miss in its list');
closeAll(); lab.renderLab(); ok(/1 quick listen to retry/.test(html('#v-lab')) && !/quick reads? to retry/.test(html('#v-lab')), 'the Listening section offers it again');
LAB_ACT.labGo({ dataset: { m: 'quick', hear: '1', redo: '1' } }); await until(() => T.ls()); s = T.ls();
ok(s.hear && s.q.length === 1 && s.q[0].it[0] === qx.it[0], 'and it comes back by ear');
closeAll(); const keep = labExport(); labImport(keep, false); ok((labExport().miss['h' + qx.f.slice(1)] || '').includes(qx.it[0]), 'a listening miss survives a merge');

// 13. Cases: after a miss, one line on the ending; weak grammar points ranked one way.
{ const { loadDict, DICT } = await import('../../js/data.js'); await loadDict(); const dr = await import('../../js/drills.js'), D = (await import('../../js/data.js')).DICT;
  ok(/drops/.test(dr.caseWhy(D.n['отец'], 'sg', 1)) && /animate masculine/.test(dr.caseWhy(D.n['брат'], 'sg', 3)) && /-ей/.test(dr.caseWhy(D.n['ночь'], 'pl', 1)) && /-ии/.test(dr.caseWhy(D.n['армия'], 'sg', 5)) && /в лесу́/.test(dr.caseWhy(D.n['лес'], 'sg', 5, true)), 'a one-line rule for the ending'); }
ok(lab.weakScore({ right: 2, wrong: 6 }) > lab.weakScore({ right: 0, wrong: 1 }) && lab.weakScore({ right: 0, wrong: 1 }) > lab.weakScore({ right: 8, wrong: 2 }), 'a habit outranks one slip, which outranks a good record');

// 14. Phrase glosses where the builder puts them: inflected, in another order, a word or two apart; not a stray word.
{ const { phraseHere } = lab;
  ok(phraseHere(['он', 'превзошёл', 'ожидания'], 1, 'превзойти ожидания') && phraseHere(['тишину', 'соблюдать'], 0, 'соблюдать тишину') && phraseHere(['посадил', 'меня', 'за', 'руль'], 3, 'посадить за руль') && phraseHere(['объекты', 'соответствуют', 'нормам'], 2, 'соответствовать нормам') && phraseHere(['учения', 'требуют', 'внимания'], 1, 'требовать внимания'), 'a phrase inflected, reordered or split is found');
  ok(!phraseHere(['мы', 'гуляли', 'в', 'саду'], 3, 'детский сад') && !phraseHere(['и', 'это', 'то'], 0, 'и то') && !phraseHere(['в', 'поисках', 'участвовали', 'около', 'шестидесяти', 'человек', 'в', 'том', 'числе'], 0, 'в том числе'), 'a stray word is not the phrase'); }

// 15. Grammar tables: '|!' marks a header row that holds Russian; without it such a row is an ordinary one.
{ const { renderMarkup } = await import('../../js/grammar.js');
  ok(/<th>/.test(renderMarkup('|! Case | {Кто?} |\n| {брат} | {бра́та} |')) && !/<th>/.test(renderMarkup('| {здоро́в} | {здоро́ва} | well |\n| {бо́лен} | {больна́} | ill |')) && /<th>Masc\.<\/th>/.test(renderMarkup('| Masc. | Fem. | Meaning |\n| {здоро́в} | {здоро́ва} | well |')), 'header rows: marked, English, or none'); }

// 16. Write cursive: the word is written on paper, the model shown on request, and the learner says whether it matched.
{ const session = await import('../../js/session.js'), { CARDS } = await import('../../js/data.js'), c = Object.values(CARDS).find(x => x.id === 'v:8:хлеб') || Object.values(CARDS).find(x => x.t === 'v' && x.n === 8);
  session.startSession('scriptw', [c]); const q = session.SES.cur; ok(q && !q.opts && /Show the word/.test(html('#sfoot')), 'nothing to grade before the model is shown');
  node('#swshow').onclick(); ok(q.opts && q.opts.length === 2 && /Caveat/.test(node('#swmodel').innerHTML), 'the model in cursive, then two grades');
  session.SES.shown = 0; session.pick(1); ok(session.SES.right === 1 && !(await import('../../js/store.js')).ST.cards[c.id], 'Matched counts as right, and schedules nothing'); session.closeSession(); }

// 17. Speak: whole sentences of the chosen lessons come into the round, about one in four.
{ const session = await import('../../js/session.js'), dr = await import('../../js/drills.js'), { CARDS } = await import('../../js/data.js'); await dr.prepSentences(); S.lessons = [18]; S.drillN = 12;
  const cs = Object.values(CARDS).filter(c => c.t === 'v' && c.n === 18).slice(0, 12); session.startSession('speak', cs); const q = session.SES.q;
  const said = cs.filter(session.MODES.speak.filter).length, k = Math.min(Math.round(said / 4), 4); ok(k > 0 && q.length === said && q.filter(x => x.t === 's').length === k && q.filter(x => x.t === 's').every(x => x.n === 18 && x.ru && x.en), `${k} sentences of lesson 18 among ${said} items`); session.closeSession(); }

// 18. Store hygiene: records of a file the index no longer lists are dropped, the rest kept.
labReset(); labImport({ v: 1, seen: { s99: 'AAAA', s1: 'BBBB' }, miss: { s99: 'AAAA', h99: 'CCCC' }, due: { 's99:AAAA': [1, 0] }, pass: { 'px9:DDDD': [1, 2, 3, 4] } }, true);
T.dropGone(); const G = labExport();
ok(!G.seen.s99 && !G.miss.s99 && !G.miss.h99 && !G.due['s99:AAAA'] && !G.pass['px9:DDDD'] && G.seen.s1 === 'BBBB', 'gone files lose their records; present ones keep theirs');

// 19. A sentence round is scored on its own sentences; the follow-up to a miss is said apart, and each grammar point opens a round.
labReset(); Object.assign(S, { labInput: 'choose', labRetry: true, labN: 10, autoAdv: false, labSched: true, labCount: false });
LAB_ACT.labGo({ dataset: { m: 'fill', n: '18' } }); await until(() => T.ls()); s = T.ls();
{ let missed = false, guard = 0; const answer = right => { const q = s.cur, a = q.x.it[3]; s.shown = 0; if (q.choose) LAB_ACT.labPick({ dataset: { i: String(right ? q.opts.indexOf(a) : q.opts.findIndex(o => o !== a)) } }); else { node('#ltin').value = right ? a : 'нетнет'; LAB_ACT.labCheck(); } };
  while (!s.fin && guard++ < 40) { if (!s.cur || s.cur.done) { LAB_ACT.labCont(); continue; } const wrong = !missed && !s.cur.x.again; if (wrong) missed = true; answer(!wrong); if (!s.fin) LAB_ACT.labCont(); }
  ok(s.fin && /90%/.test(html('#lbody')) && /10 sentences/.test(html('#lbody')) && /1 new sentence right on a rule you had just missed/.test(html('#lbody')), 'nine of ten first time: 90%, ten sentences, one follow-up right');
  const weak = /data-act="labGo" data-m="fill" data-tag="([^"]+)" data-n="(\d+)"><span>Practice your weakest point/.exec(html('#lbody')); ok(weak, 'the weakest point is offered');
  LAB_ACT.labGo({ dataset: { m: 'fill', tag: weak[1], n: weak[2] } }); await until(() => T.ls() && T.ls() !== s); ok(T.ls().q.every(x => x.tag[0] === weak[1]), 'and opens a round on that point only'); }
closeAll();

console.log(`r2-texts: all ${n} checks passed`);
