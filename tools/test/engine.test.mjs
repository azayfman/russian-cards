// The study engine: the typed-answer checker, practice weight in the schedule, Back, Review repeats, the class test, the card-sheet schedule actions.
import './shim.mjs';
import assert from 'node:assert/strict';
const nodes = new Map();
const node = sel => {
  if (!nodes.has(sel)) nodes.set(sel, { style: { setProperty() { } }, dataset: {}, hidden: true, value: '', innerHTML: '', textContent: '', classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } }, addEventListener() { }, querySelector() { return null; }, querySelectorAll() { return []; }, focus() { }, blur() { }, setAttribute() { }, append() { }, remove() { }, prepend() { }, insertAdjacentHTML() { }, scrollIntoView() { }, getBoundingClientRect() { return { width: 100, height: 100, top: 1, left: 1 }; } });
  return nodes.get(sel);
};
document.querySelector = node; document.body.style = {}; document.createElement = () => node('tmp');
Object.assign(globalThis, { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: false }), requestAnimationFrame() { }, cancelAnimationFrame() { } });
globalThis.speechSynthesis = { getVoices: () => [], cancel() { }, addEventListener() { }, speak(u) { u.onend && u.onend(); } }; globalThis.SpeechSynthesisUtterance = class { };
const { S, ST, META, logDay } = await import('../../js/store.js');
const { loadData, CARDS, byL } = await import('../../js/data.js');
const { plain, dstart, dayAdd, DAYMS } = await import('../../js/util.js');
const session = await import('../../js/session.js');
const srs = await import('../../js/srs.js');
const { celebQ } = await import('../../js/game.js');
await loadData();
Object.assign(S, { sfx: false, haptics: false, xp: false, confetti: false, celeb: false, fx: false, reduceMotion: true });
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };
const V = Object.values(CARDS).filter(c => c.t === 'v');
const card = ru => V.find(c => plain(c.ru) === ru) || V.find(c => plain(c.ru).startsWith(ru));
// Entry formats are written out here, as the course writes them, so a later change to one entry does not hide a checker fault.
const T = (val, ans, want, isRu = true) => { for (const strict of [false, true]) { const r = session.checkTyped(val, ans, isRu, strict); ok(!!r.ok === want, `${want ? 'accepts' : 'rejects'} "${val}" for "${ans}"${strict ? ' (strict)' : ''}`); } };

// ----- the course's entry formats
T('красивый', 'краси́вый, -ая, -ое, -ые', true); T('красивая', 'краси́вый, -ая, -ое, -ые', true); T('новый', 'но́вый, -ая, -ое, -ые', true);
T('извините', 'Извини́(те)!', true); T('извини', 'Извини́(те)!', true); T('я рада вас видеть', 'Я рад(а) вас ви́деть!', true); T('заправляться', 'заправля́ть(ся)', true);
T('во', 'в (во) + Prep.', true); T('об', 'о (об) + Prep.', true); T('жалко', 'жаль (жа́лко)', true); T('взять с собой', 'брать (взять) с собо́й', true); T('вам надо', 'Мне (вам, тебе́) на́до … + inf.', true);
T('тебе также', 'Вам (тебе́) та́кже.', true); T('как ваш отец', 'Как (ваш, твой) оте́ц?', true); T('как отец', 'Как (ваш, твой) оте́ц?', true); T('у вас нет', 'У тебя́ (вас) нет (+ Gen.)', true);
T('брать в плен', 'брать / взять в плен', true); T('взять в плен', 'брать / взять в плен', true); T('брать', 'брать / взять в плен', false);
T('занимать оборону', 'занима́ть / заня́ть оборо́ну', true); T('занимать', 'занима́ть / заня́ть оборо́ну', false); T('по предварительным данным', 'по предвари́тельным оце́нкам / да́нным', true); T('данным', 'по предвари́тельным оце́нкам / да́нным', false);
T('ей нравятся', 'Ей нра́вится / нра́вятся', true); T('нравятся', 'Ей нра́вится / нра́вятся', false); T('штат', 'родно́й го́род / штат', false); T('ходить в поход', 'ходи́ть – идти́ / пойти́ в похо́д', true); T('ходить', 'ходи́ть – идти́ / пойти́ в похо́д', false);
T('против', 'воева́ть (impf.) с / про́тив', false); T('воевать против', 'воева́ть (impf.) с / про́тив', true); T('на', 'Как попа́сть в / на…?', false); T('на', 'биле́т (в / на + Acc.)', false); T('тебя', 'С пра́здником (вас / тебя́)!', false);
T('бтр', 'бронетранспортёр (БТР)', true); T('ВВС', 'вое́нно-возду́шные си́лы (ВВС)', true); T('соцсеть', 'социа́льная сеть (со́цсе́ть)', true); T('круглосуточно', 'кру́глые су́тки (= круглосу́точно)', true);
T('в два часа', 'в 2 (два) часа́', true); T('пять часов', '5 часо́в', true); T('искать', 'иска́ть - поиска́ть', true); T('поискать', 'иска́ть - поиска́ть', true);
T('отвечать, ответить', 'отвеча́ть / отве́тить', true); T('отвечать ответить', 'отвеча́ть / отве́тить', true); T('ответить/отвечать', 'отвеча́ть / отве́тить', true); T('наверно/наверное', 'наве́рно / наве́рное', true);
// English glosses
T('excuse me', '1) Excuse me! Pardon me!; 2) Sorry! Forgive me!', true, false); T('sorry', '1) Excuse me! Pardon me!; 2) Sorry! Forgive me!', true, false); T('no problem', "You're welcome! Don't mention it! No problem!", true, false);
T('all right', 'All right. Fine. Okay.', true, false); T('okay', 'All right. Fine. Okay.', true, false); T('countryside', 'country(side), rural area, village', true, false);
T("what's your name", 'What is your name?', true, false); T('whats your name', 'What is your name?', true, false); T('that is right', '(This is / That is) right.', true, false);
T('20', 'twenty', true, false); T('eighteen', '18', true, false); T('7th', 'seventh', true, false); T('U.S.A.', 'USA', true, false); T('PFC', 'private first class (PFC)', true, false);
T('younger sister', 'younger brother/sister', true, false); T('sister', 'younger brother/sister', false, false); T('to answer a question', 'to answer a/the question', true, false); T('question', 'to answer a/the question', false, false);
T('hometown', 'hometown / home state', true, false); T('home state', 'hometown / home state', true, false); T('he has', 'he / it has', true, false); T('he', 'he / it has', false, false);
T('to lay', 'to lay smth., to put smth.', true, false); T('to put', 'to lay smth., to put smth.', true, false); T('colour', 'color', true, false); T('home, house', 'house, home', true, false);
// every card's own first form passes, at test strictness, on both sides; no first form keeps an English grammar label
for (const c of V) { const r = session.primary(c.ru, true), e = session.primary(c.en, false); ok(session.checkTyped(r, c.ru, true, true).ok, 'first form of ' + c.ru); ok(session.checkTyped(e, c.en, false, true).ok, 'first form of ' + c.en); ok(!/[A-Za-z]/.test(r) || /[A-Za-z]/.test(plain(c.ru).replace(/\([^)]*\)|\+\s*\w+\.?/g, '')), 'no label in ' + r); }
// slips: Damerau, not another word, not a plural, not a Russian ending
const slip = (val, ans, want, isRu = false) => ok(!!session.checkTyped(val, ans, isRu, false).ok === want, `slip "${val}" for ${ans}`);
slip('sevneth', 'seventh', true); slip('freind', 'friend', true); slip('expenses', 'expense', false); slip('sixty', card('шестой').en, false); slip('seventy', card('седьмой').en, false);
slip('turn it in', 'turn it on', false); slip('room 10032', 'room 10031', false);
S.typo = 'all';
slip('доску', 'доска́', false, true);
slip('я считаю', 'я читаю', false, true);
slip('будешь читать', 'будете читать', false, true);
slip('интересную книуг', 'интересную книгу', false, true);
S.typo = 'en';
// spelling counts: ё for е is wrong in a test, е for ё is fine
S.yoEqual = true; ok(!session.checkTyped('всё', 'все', true, true).ok, 'всё for все is wrong in a test'); ok(session.checkTyped('все', 'всё', true, true).ok, 'все for всё is fine');
// what 'You wrote' compares with, the hint, the wrong keyboard
ok(session.diffTo('закончит', 'заканчивать / закончить + Acc.', true) === 'закончить', 'compared with the nearest form');
ok(session.diffTo('извените', 'Извини(те)!', true) === 'Извините', 'no end mark the learner left off');
ok(session.wrongScript('ghbdtn', 'Привет!', true) && !session.wrongScript('привет', 'Привет!', true) && session.wrongScript('спасибо', 'thank you', false) && !session.wrongScript('18', '18', false), 'wrong keyboard alphabet');
{ session.startSession('write', [card('сумка')]); const s = session.SES, q = s.cur; q.ruAns = true; q.ans = 'сумка'; node('#tin').value = 'сум'; session.hint(); ok(node('#tin').value === 'сумк', 'a hint keeps what is typed'); node('#tin').value = 'сукк'; session.hint(); ok(node('#tin').value === 'сум', 'a hint keeps only the right start'); session.closeSession(); }

// ----- practice counts for less (Learn picks)
const fresh = id => { delete ST.cards[id]; };
const learnPick = (c, right) => { session.startSession('learn', [c]); const s = session.SES, q = s.cur; s.shown = 0; const i = right ? q.opts.indexOf(q.ans) : q.opts.findIndex(o => o !== q.ans); session.pick(i); clearTimeout(s.timer); const st = ST.cards[c.id]; session.closeSession(); return st; };
const now = Date.now(), cs = byL[19].filter(c => c.t === 'v');
{ const c = cs[0]; ST.cards[c.id] = { s: 2, d: dayAdd(now, 30), i: 60, e: 250, r: 5, l: 0, p: 0, t: now - 30 * DAYMS, S: 60, D: 5 }; const st = learnPick(c, false); ok(st.s === 2 && st.l === 0 && st.i === 60 && st.d === dayAdd(now, 1), 'a wrong pick on a card not due brings it back tomorrow, no lapse'); }
{ const c = cs[1]; ST.cards[c.id] = { s: 2, d: dayAdd(now, 0), i: 10, e: 250, r: 5, l: 0, p: 0, t: now - 10 * DAYMS, S: 10, D: 5 }; const good = srs.nextState(ST.cards[c.id], 3, now).i; S.fuzz = false; const st = learnPick(c, true); S.fuzz = true; ok(st.i < good, 'a right pick on a due card counts as Hard, not Good'); }
{ const c = cs[2]; ST.cards[c.id] = { s: 1, d: now + 5 * 6e4, i: 0, e: 250, r: 1, l: 0, p: 1, t: now }; const st = learnPick(c, true); ok(st.s === 1 && st.p === 1, 'a learning step does not move on before it is due'); }
{ const c = cs[3]; fresh(c.id); const L = logDay(), was = [L.nw, L.xn]; L.nw = S.newPerDay; L.xn = 0; const st = learnPick(c, true); ok(!st || !st.s, 'no new word starts past the daily allowance'); [L.nw, L.xn] = was;
  ok(!srs.lessonQueue([19]).some(x => !ST.cards[x.id]?.s) || srs.newLeft() > 0, 'a lesson session takes new words from the same allowance'); }

// ----- Back undoes exactly one answer
{ const c = cs[4]; fresh(c.id); const learned = []; session.startSession('cards', [c, cs[5]]); const s = session.SES; s.lastIn = 0; session.gradeCard(3); await new Promise(r => setTimeout(r, 30));
  learned.push(s.learned); srs.patchCard(c.id, { st: 1, no: 'a note' }); celebQ.push({ rank: 1 }); s.busy = false; session.undo();
  const st = ST.cards[c.id]; ok(st && st.st === 1 && st.no === 'a note' && !st.r, 'Back keeps a star and a note added since, and restores the schedule'); ok(!s.learned && s.pos === 0 && s.right === 0, 'Back restores the session counters'); ok(!celebQ.some(x => x.rank), 'a promotion goes with the answer'); session.closeSession(); celebQ.length = 0; }
{ S.timebox = 5; const c = cs[6]; session.startSession('cards', [c]); const s = session.SES; s.lastIn = 0; session.gradeCard(3); await new Promise(r => setTimeout(r, 30)); ok(s.fin, 'summary'); s.boxEnd = Date.now() - 1000; session.undo(); ok(!s.fin && s.pos === 0 && s.hist.length === 0, 'Back from an expired time box shows the card'); session.closeSession(); S.timebox = 0; }

// Back works from the recorded answer, before a CSS transition or the next task.
{
  const [a,b]=cs.slice(14,16);
  fresh(a.id); fresh(b.id);
  const intro=S.introNew; S.introNew=false;
  session.startSession('review',[a,b]);
  const s=session.SES;
  session.gradeCard(1);
  session.gradeCard(3);
  ok(s.busy && s.hist.length===1 && s.lrn.has(a.id),'one answer during the exit transition');
  session.undo();
  await new Promise(resolve=>setTimeout(resolve,30));
  ok(!s.busy && !s.fin && s.pos===0 && !s.hist.length && !s.lrn?.size && !ST.cards[a.id]?.s,
    'Back cancels the advance and restores the repeat queue');
  session.gradeCard(3);
  session.quitSession(true);
  ok(s.fin && !s.busy && s.hist.length===1,'early finish leaves summary actions enabled');
  session.undo();
  ok(!s.fin && !s.busy && !s.hist.length && !s.pos && !s.right && s.q[0]===a && !ST.cards[a.id]?.s,
    'Back from the early summary reverses the grade');
  session.closeSession(); S.introNew=intro;
}

// ----- a missed card comes back in the same Review
{ const [a, b] = [cs[7], cs[8]]; fresh(a.id); fresh(b.id); S.introNew = false; session.startSession('review', [a, b]); const s = session.SES; s.lastIn = 0; session.gradeCard(1); await new Promise(r => setTimeout(r, 30)); s.lastIn = 0; s.busy = false; session.gradeCard(3); await new Promise(r => setTimeout(r, 30));
  ok(!s.fin && s.q[s.pos] && s.q[s.pos].id === a.id, 'the missed card is shown again before the summary');
  session.undo();
  ok(s.q[s.pos]===b && s.lrn.has(a.id),'Back restores the card before the repeat and keeps the repeat pending');
  session.gradeCard(3); await new Promise(r=>setTimeout(r,30));
  ok(s.q[s.pos]===a,'the repeat is still offered after regrading'); session.closeSession(); }

// ----- class test
{ const c = card('там'); session.startSession('test', [c], { lesson: 99 }); const s = session.SES; s.tk = ['ruen']; s.cur = null; session.showCur(); node('#tin').value = 'here'; session.checkWrite(false); clearTimeout(s.timer);
  const wrongFirst = !s.ans[0].ok; session.finish(); ok(wrongFirst, 'the paper marks it wrong first'); const was = META.lessonTests[99]?.last; session.paperOk(0); ok(s.ans[0].ok && s.right === 1 && META.lessonTests[99].last === 100 && was === 0, 'I was right on the paper fixes the score and the stored result'); session.closeSession(); delete META.lessonTests[99]; }
{ const ws = cs.slice(0, 4); session.startSession('test', ws, { lesson: 98 }); const s = session.SES; ok(s.tk.every((k, i) => s.q[i].t === 'v' || (k !== 'tf' && k !== 'listen')), 'verb cards get no true/false or listening question');
  s.right = 1; session.quitSession(); ok(!s.fin && /End the test/.test(node('#mbox').innerHTML), 'ending a test with questions left asks first'); session.quitSession(true); ok(s.fin && META.lessonTests[98] == null, 'a test ended early is not stored'); session.closeSession(); }

// ----- card-sheet schedule actions
{ const c = cs[9]; fresh(c.id); srs.reschedule(c.id, 0); ok(srs.stat(c.id) === 'new', 'Due today keeps a new card new'); ok(srs.reviewQueue().nw[0]?.id === c.id || !S.lessons.includes(19), 'and puts it first in the new words'); }
{ const c = cs[10]; ST.cards[c.id] = { s: 2, d: dayAdd(now, 20), i: 25, e: 250, r: 3, l: 0, p: 0, t: now, S: 25, D: 5 }; srs.reschedule(c.id, 7); ok(ST.cards[c.id].d === dayAdd(dayAdd(now, 20), 7), '+7 days never pulls a later date forward'); }
{ const c = cs[11]; ST.cards[c.id] = { s: 2, d: dayAdd(now, 100), i: 200, e: 250, r: 6, l: 0, p: 0, t: now, S: 220, D: 5 }; srs.markKnown([c.id]); ok(ST.cards[c.id].i === 200, 'Mark known keeps a longer interval'); }
{ const c = cs[12]; const mi = [S.maxIvl, S.matureIvl]; S.maxIvl = 14; S.matureIvl = 21; ST.cards[c.id] = { s: 2, d: dayAdd(now, 14), i: 14, e: 250, r: 6, l: 0, p: 0, t: now }; ok(srs.stat(c.id) === 'mature', 'the longest interval counts as mastered'); [S.maxIvl, S.matureIvl] = mi; }
{ const c = cs[13]; const a = S.algo; S.algo = 'sm2'; ST.cards[c.id] = { s: 2, d: now - 190 * DAYMS, i: 3, e: 250, r: 4, l: 0, p: 0, t: now - 200 * DAYMS }; ok(srs.recallNow(c.id) < .5, 'an overdue SM-2 card is not 90% recalled'); S.algo = a; }

console.log(`engine: all ${n} checks passed`);
