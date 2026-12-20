// Round two of the study engine: the Russian side of the checker, practice weight by skill, Blitz and Match evidence, first-sight
// misses, SM-2 early answers, readiness, the review backlog, streaks across time zones, the class test's sections, trainer misses,
// production spacing, hands-free sequencing and its media keys, Listen without a voice, Today's step order and sync's own file.
import './shim.mjs';
import assert from 'node:assert/strict';
const nodes = new Map();
const node = sel => {
  if (!nodes.has(sel)) nodes.set(sel, { style: { setProperty() { } }, dataset: {}, hidden: true, value: '', innerHTML: '', textContent: '', classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } }, addEventListener() { }, querySelector() { return null; }, querySelectorAll() { return []; }, focus() { }, blur() { }, setAttribute() { }, append() { }, remove() { }, prepend() { }, insertAdjacentHTML() { }, scrollIntoView() { }, getBoundingClientRect() { return { width: 100, height: 100, top: 1, left: 1 }; } });
  return nodes.get(sel);
};
document.querySelector = node; document.body.style = {}; document.createElement = () => node('tmp');
Object.assign(globalThis, { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: false }), requestAnimationFrame() { }, cancelAnimationFrame() { } });
const spoken = []; let voices = [];
globalThis.speechSynthesis = { getVoices: () => voices, cancel() { }, addEventListener() { }, speak(u) { u.onstart?.(); spoken.push([u.text, u.lang]); setTimeout(() => u.onend && u.onend(), 1); } };
globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
const media = {}; navigator.mediaSession = { setActionHandler(k, f) { media[k] = f; }, playbackState: '' };
const { S, ST, META, logDay } = await import('../../js/store.js');
const { loadData, CARDS, byL, deckCards } = await import('../../js/data.js');
const { plain, dstart, dayAdd, dkey, DAYMS } = await import('../../js/util.js');
const session = await import('../../js/session.js');
const srs = await import('../../js/srs.js');
const L = await import('../../js/learning.js'), { evidence, track, pairKey } = L;
const game = await import('../../js/game.js');
const coach = await import('../../js/coach.js');
await loadData();
Object.assign(S, { sfx: false, haptics: false, xp: false, confetti: false, celeb: false, fx: false, reduceMotion: true, autoAdv: false });
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const V = Object.values(CARDS).filter(c => c.t === 'v');
const now = Date.now(), cs = byL[19].filter(c => c.t === 'v' && c.k !== 2);
const fresh = () => { META.evidence = { cards: {}, topics: {}, pairs: {}, misses: [] }; };
const row = (r) => { const [l, i] = r.split('.').map(Number); return byL[l].filter(c => c.t === 'v')[i - 1]; };

// ----- c-vocab-c#1, bh-session-b#7, mode-typing#15: the Russian side, as the course writes its entries (practice and test strictness)
const T = (r, val, want) => { const c = row(r); for (const strict of [false, true]) ok(!!session.checkTyped(val, c.ru, true, strict).ok === want, `${want ? 'accepts' : 'rejects'} «${val}» for «${c.ru}»${strict ? ' (test)' : ''}`); };
for (const [r, v] of [['21.20', 'ей 3 года'], ['21.26', 'как она выглядит'], ['21.57', 'сколько вам лет'], ['22.06', 'выходить замуж'], ['22.25', 'кто такая'], ['24.02', 'тебе также'], ['24.04', 'тебя также'], ['24.19', 'за твоё здоровье'], ['24.03', 'с праздником тебя'],
  ['24.09', 'встречаться'], ['24.15', 'ходить в гости'], ['24.24', 'познакомиться'], ['24.45', 'поздравить'], ['24.53', 'приглашать в гости'], ['26.16', 'взять с собой'], ['26.36', 'идти на охоту'], ['26.43', 'хорошо провести время'], ['26.50', 'решить вопрос'], ['26.62', 'соседка по комнате']]) T(r, v, true);
for (const [r, v] of [['21.16', 'в глазу'], ['21.39', 'в носу'], ['21.50', 'во рту'], ['21.20', 'мне'], ['22.06', 'выходить'], ['22.25', 'такая'], ['24.03', 'тебя'], ['24.15', 'ходить'], ['26.36', 'ходить'], ['26.36', 'ехать']]) T(r, v, false);
// c-vocab-f#7: the same Russian taught with another meaning: from the Russian side either meaning is right
{ const hom = V.filter(c => session.homOf(c).length); ok(hom.length > 0, 'the course has cards with the same Russian and another meaning');
  const c = hom.find(x => !session.checkTyped(session.homOf(x)[0].en, x.en, false, true).ok), o = c && session.homOf(c)[0];
  if (c) { session.startSession('write', [c], { direction: 'ru' }); const s = session.SES; s.cur.hints = 0; node('#tin').value = session.primary(o.en, false); session.checkWrite(false); ok(s.ans == null && s.right === 1, `«${plain(c.ru)}»: the meaning of the other card («${o.en}») counts`); clearTimeout(s.timer); session.closeSession(); } }
// mode-typing#12: with the on-screen keyboard, capitals and punctuation cannot count against a Russian answer
{ const c = row('24.19'); S.ignoreCase = false; S.ignorePunct = false; S.kbd = true; ok(session.checkTyped('за ваше здоровье', c.ru, true, true).ok, 'on-screen keyboard: no capital or ! needed'); S.kbd = false; ok(!session.checkTyped('за ваше здоровье', c.ru, true, true).ok, 'with the system keyboard the settings hold'); S.ignoreCase = true; S.ignorePunct = true; }

// ----- pedagogy#2: a miss in typing the Russian leaves a due review card due (no lapse); a recognition miss on a due card still lapses
const due = c => { ST.cards[c.id] = { s: 2, d: dayAdd(now, 0), i: 30, e: 250, r: 6, l: 0, p: 0, t: now - 30 * DAYMS, S: 30, D: 5 }; return ST.cards[c.id]; };
{ const c = cs[0]; due(c); session.startSession('write', [c], { direction: 'en' }); const s = session.SES; node('#tin').value = 'зззз'; session.checkWrite(false); clearTimeout(s.timer); session.closeSession();
  const st = ST.cards[c.id]; ok(st.s === 2 && st.l === 0 && st.i === 30 && srs.isDue(st), 'a production miss on a due card: no lapse, still due for its review'); }
{ const c = cs[1]; due(c); session.startSession('learn', [c], { direction: 'ru' }); const s = session.SES, q = s.cur; s.shown = 0; session.pick(q.opts.findIndex(o => o !== q.ans)); clearTimeout(s.timer); session.closeSession();
  ok(ST.cards[c.id].l === 1, 'a recognition miss on a due card is still a lapse'); }
// mode-choice#2: 'Don't know' is a miss with no mix-up filed
{ fresh(); const c = cs[2]; due(c); session.startSession('learn', [c], { direction: 'ru' }); const s = session.SES; s.shown = 0; session.dunno(); clearTimeout(s.timer);
  ok(s.wrong === 1 && s.cur.done && !Object.keys(evidence().pairs).length && evidence().misses[0]?.id === c.id, "'Don't know' records a miss and no word pair"); session.closeSession(); }
// mode-choice#13: a right pick with the mix-up partner among the options is a clean answer for that pair
{ fresh(); const [a, b] = [cs[3], cs[4]], k = pairKey(a.id, b.id); evidence().pairs[k] = [2, now - DAYMS, 0, now - 1000]; delete ST.cards[a.id];
  session.startSession('learn', [a], { direction: 'ru' }); const s = session.SES, q = s.cur; ok(Object.values(q.oc).some(x => x.id === b.id), 'the frequent partner is offered'); s.shown = 0; session.pick(q.opts.indexOf(q.ans)); clearTimeout(s.timer); session.closeSession();
  ok(evidence().pairs[k][2] === 1, 'and a right pick moves the pair toward retiring'); }

const tiles = Array.from({ length: 24 }, () => ({ classList: { add() { }, remove() { }, toggle() { } }, dataset: {}, style: {}, getBoundingClientRect() { return { width: 10, height: 10, top: 1, left: 1 }; } })); node('#sbody').querySelectorAll = sel => sel === '.mt' ? tiles : [];
// ----- mode-match-blitz#1, contrast#5: Blitz and Match right answers leave the skill row; a Blitz slip makes no pair
{ fresh(); const [a, b] = [cs[5], cs[6]]; track(a, 'read', true, { context: 'Blitz' }); ok(!evidence().cards[a.id], 'a Blitz right answer writes no Recognition row');
  track(a, 'read', false, { context: 'Blitz', other: b }); ok(evidence().cards[a.id].read[1] === 1 && !Object.keys(evidence().pairs).length, 'a Blitz miss counts, and makes no word pair'); }
{ fresh(); session.startSession('match', cs.slice(0, 6)); const s = session.SES, m = s.m; m.sel = null; const i = m.tiles.findIndex(t => t.side === 0), j = m.tiles.findIndex(t => t.side === 1 && t.k !== m.tiles[i].k);
  session.matchTap(i); session.matchTap(j); const e = evidence().misses[0]; ok(e && e.context === 'Match' && e.you === m.tiles[j].c.en && e.expected === m.tiles[i].c.en, 'a Match mismatch is filed with the tiles’ own text');
  const i2 = m.tiles.findIndex(t => t.side === 0 && !t.done), j2 = m.tiles.findIndex(t => t.side === 1 && t.k === m.tiles[i2].k); const before = JSON.stringify(evidence().cards[m.tiles[i2].c.id] || null); m.busy = null;
  session.matchTap(i2); session.matchTap(j2); ok(JSON.stringify(evidence().cards[m.tiles[i2].c.id] || null) === before, 'a right Match pair leaves the row as it was'); ok(logDay().t >= 0 && s.wrong === 1, 'mismatches are counted'); session.closeSession(); }
// mode-match-blitz#14: 'Speak Russian automatically' reads a picked Russian tile
{ const native = S.native; S.native = false; S.autoSpeak = true; spoken.length = 0; session.startSession('match', cs.slice(0, 6)); const s = session.SES, i = s.m.tiles.findIndex(t => t.side === 0); session.matchTap(i); await wait(5); ok(spoken.length === 1 && spoken[0][1] === 'ru-RU', 'a picked Russian tile is read with the selected device voice'); session.closeSession(); S.autoSpeak = false; S.native = native; }

// ----- c-vocab-d#8, c-vocab-f#10: cards that read or sound the same, or share a meaning, are never each other's wrong options
{ const za = V.filter(c => c.n === 28 && plain(session.plainRu ? session.plainRu(c.ru) : c.ru).replace(/\s*\(.*$/, '').trim() === 'за'); if (za.length > 1) {
    session.startSession('listen', za.concat(byL[28].filter(c => c.t === 'v').slice(0, 20))); const s = session.SES; let bad = 0;
    for (let k = 0; k < 60; k++) { const q = session.makeQ(za[k % za.length], 'listen'); q.ruAns = false; q.ans = q.card.en; s.cur = q; const o = session.mcOptions(q, 4); bad += o.filter(x => x !== q.ans && za.some(z => z.en === x)).length; }
    ok(bad === 0, 'the other «за» meanings are never offered against each other: ' + bad); session.closeSession(); } }

// ----- tests-tooling#4, mode-match-blitz#12: grading in Blitz, multiple choice and the gender trainer, right and wrong
{ session.startSession('blitz', cs.slice(0, 8)); const s = session.SES; s.b.at = 0; session.blitzAns(s.b.truth); ok(s.right === 1 && s.wrong === 0, 'Blitz: the true answer is right');
  const end = s.b.end; s.b.at = 0; session.blitzAns(!s.b.truth); ok(s.wrong === 1 && s.b.end === end - 2000, 'Blitz: the other answer is wrong and costs two seconds'); session.closeSession(); }
{ for (const right of [true, false]) { const c = cs[15]; session.startSession('learn', [c], { direction: 'ru' }); const s = session.SES, q = s.cur; s.shown = 0; session.pick(right ? q.opts.indexOf(q.ans) : q.opts.findIndex(o => o !== q.ans)); clearTimeout(s.timer); ok(right ? s.right === 1 : s.wrong === 1, 'multiple choice: a ' + (right ? 'right' : 'wrong') + ' pick is graded so'); session.closeSession(); } }
{ const { genderPick } = await import('../../js/drills.js'), noun = deckCards({ lessons: [19], types: { v: true } }).find(session.MODES.gender.filter);
  if (noun) for (const right of [true, false]) { session.startSession('gender', [noun]); const s = session.SES, g = right ? s.cur.ok[0] : 'mfn'.split('').find(x => !s.cur.ok.includes(x)); genderPick(g); clearTimeout(s.timer); ok(right ? s.right === 1 : s.wrong === 1 && /\(/.test(evidence().misses[0].expected), 'gender trainer: ' + (right ? 'right' : 'wrong, the notebook names the gender')); session.closeSession(); } }

// ----- pedagogy#7, srs#5: a first-sight Not yet does not keep the word marked hard
{ S.algo = 'fsrs'; S.srs = true; let c = srs.nextState(null, 1, now); ok(c.f1 === 1 && c.D > 7, 'a first sight answered Not yet is marked'); c = srs.nextState(c, 3, now + 6e4); const good = srs.nextState(null, 3, now);
  ok(!c.f1 && Math.abs(c.D - good.D) < 1e-9, 'the next right answer sets its difficulty as if it had been right at first: ' + c.D.toFixed(2)); c = srs.nextState(srs.nextState(null, 3, now), 1, now + 6e4); ok(!c.f1, 'a later miss is a real one'); }
// storage-growth#10: S and D are saved to four decimals
{ const c = cs[7]; delete ST.cards[c.id]; const r = srs.applySrs(c.id, 3, now); ok(String(r.S).length <= 7 && String(r.D).length <= 7, 'S and D are rounded: ' + r.S + ', ' + r.D); }
// srs#12: SM-2 answered before its day grows from the days that passed; Review ahead leaves out a card answered today
{ S.algo = 'sm2'; S.fuzz = false; const c = { s: 2, d: dayAdd(now, 28), i: 30, e: 250, r: 5, l: 0, p: 0, t: now - 2 * DAYMS }, g = srs.nextState(c, 3, now); ok(g.i === 30, 'SM-2 Good two days after the last review keeps its 30 days, not 75: ' + g.i);
  const late = srs.nextState({ ...c, d: dayAdd(now, 0), t: now - 30 * DAYMS }, 3, now); ok(late.i === 75, 'on its day it grows as before: ' + late.i); S.algo = 'fsrs'; S.fuzz = true;
  const [a, b] = [cs[8], cs[9]]; ST.cards[a.id] = { s: 2, d: dayAdd(now, 1), i: 1, e: 250, r: 2, l: 0, p: 0, t: now, S: 1, D: 5 }; ST.cards[b.id] = { s: 2, d: dayAdd(now, 1), i: 3, e: 250, r: 2, l: 0, p: 0, t: now - 2 * DAYMS, S: 3, D: 5 };
  const ahead = srs.customQueue('ahead', 2).map(x => x.id); ok(!ahead.includes(a.id) && ahead.includes(b.id), 'Review ahead: not a card answered today'); }

// ----- srs#6, mode-test#8, examprep#2: readiness
{ fresh(); const c = cs[10]; srs.markKnown([c.id]); const r = srs.readiness([c]); ok(r > .15 && r <= .2, 'a marked-known word counts half its expected recall: ' + r);
  delete ST.cards[c.id]; track(c, 'write', true, { test: true }); const t = srs.readiness([c]); ok(t > .3 * (1 / 3) + .3 * .5, 'a word right in a class test, with no schedule, counts its test answers as some memory: ' + t.toFixed(3));
  const d = cs[11]; ST.cards[d.id] = { s: 2, d: dayAdd(now, 3), i: 4, e: 250, r: 3, l: 0, p: 0, t: now - DAYMS, S: 4, D: 5 }; ok(srs.readiness([d], dayAdd(now, 20)) < srs.readiness([d]), 'recall projected to a test date three weeks away is lower than today');
  ok(coach.examAt('2000-01-01') === null && coach.examAt(dkey(dayAdd(now, 3))) > now, 'examAt: a past date gives no projection'); }

// ----- srs#11: behind on reviews, the day's new words are halved; the forecast follows the deck when 'Review all' is off
{ const keep = { cards: ST.cards, lessons: S.lessons, rev: S.revPerDay, npd: S.newPerDay, all: S.revAll }; ST.cards = {}; S.lessons = [19]; S.newPerDay = 20; S.revAll = true; const L0 = logDay(); Object.assign(L0, { nw: 0, rv: 0, xn: 0 });
  for (const c of cs.slice(0, 12)) ST.cards[c.id] = { s: 2, d: dayAdd(now, -1), i: 3, e: 250, r: 2, l: 0, p: 0, t: now - 4 * DAYMS, S: 3, D: 5 };
  S.revPerDay = 200; const q1 = srs.reviewQueue(); S.revPerDay = 5; const q2 = srs.reviewQueue(); ok(!q1.behind && q2.behind && q2.nw.length === Math.min(10, q1.nw.length), 'a backlog halves the new words: ' + q1.nw.length + ' -> ' + q2.nw.length);
  const other = byL[18].find(c => c.t === 'v'); ST.cards[other.id] = { s: 2, d: dayAdd(now, 2), i: 3, e: 250, r: 2, l: 0, p: 0, t: now, S: 3, D: 5 };
  const f1 = srs.forecast(5)[2]; S.revAll = false; const f2 = srs.forecast(5)[2]; ok(f1 === 1 && f2 === 0, 'with Review all off, a card outside the deck is not forecast');
  ST.cards = keep.cards; S.lessons = keep.lessons; S.revPerDay = keep.rev; S.newPerDay = keep.npd; S.revAll = keep.all; }

// ----- time#5, bh-core#7: a streak across an eastward flight; an ordinary missed day still breaks it
{ const keep = META.log, fz = META.frozen, fr = META.freezes; const t0 = dstart(), k = d => dkey(dayAdd(t0, d) + 1e3), day = (z, n = 5) => ({ n, c: n, xp: 0, t: 60, nw: 0, rv: 0, z });
  META.frozen = {}; META.freezes = 0; S.freeze = true; S.streakGoalOnly = false;
  META.log = { [k(-5)]: day(480), [k(-4)]: day(480), [k(-3)]: day(480), [k(-1)]: day(-180), [k(0)]: day(-180) }; ok(game.streak() === 5, 'an empty day between Los Angeles and Moscow keeps the streak of five study days: ' + game.streak());
  META.log[k(-1)].z = 480; META.log[k(0)].z = 480; ok(game.streak() === 2, 'the same gap at home breaks it: ' + game.streak());
  META.log = { [k(-3)]: day(480), [k(-1)]: day(-180) }; META.freezes = 1; ok(game.useFreezes() === 0 && META.freezes === 1, 'no freeze is spent on a day the flight took');
  META.log = keep; META.frozen = fz; META.freezes = fr; ok(logDay(k(-10)).z === undefined && Number.isFinite(logDay().z), 'a new day log keeps the time zone, an old one is not given one'); delete META.log[k(-10)]; }

// ----- mode-test#7, mode-test#9: the paper in sections; a test from the Study tab on a one-lesson deck is stored under that lesson
{ Object.assign(S, { testRuEn: true, testEnRu: true, testListen: true, testMC: false, testTF: false, testN: 12 }); session.startSession('test', cs.slice(0, 12)); const s = session.SES, at = ['listen', 'ruen', 'enru'];
  ok(s.tk.every((k, i) => !i || at.indexOf(s.tk[i - 1]) <= at.indexOf(k)) && new Set(s.tk).size === 3, 'sections come one after another: ' + s.tk.join(' ')); session.closeSession(); }
{ const keep = [S.lessons, S.status, S.types]; S.lessons = [19]; S.status = 'all'; S.types = { v: true, c: false, f: false }; Object.assign(S, { testRuEn: true, testEnRu: false, testListen: false, testN: 2 }); delete META.lessonTests[19];
  session.startSession('test'); const s = session.SES; for (let i = 0; i < s.total; i++) { node('#tin').value = s.cur.ans; session.checkWrite(false); clearTimeout(s.timer); if (!s.fin) session.advance(s.q[s.pos], false); }
  if (!s.fin) session.finish(); ok(META.lessonTests[19] && META.lessonTests[19].n === 1, 'a Study-tab test on a one-lesson deck is kept under Lesson 19'); session.closeSession(); delete META.lessonTests[19]; [S.lessons, S.status, S.types] = keep; Object.assign(S, { testEnRu: true, testListen: true, testN: 20 }); }

// ----- drills-words#6: a trainer round starts with the words missed there and not right since
{ fresh(); const { MODES } = session; const pool = deckCards(null).filter(MODES.gender.filter); if (pool.length > 3) {
    const w = pool[pool.length - 1]; track(w, null, false, { topic: 'gender' }); session.startSession('gender'); ok(session.SES.q[0].id === w.id, 'a gender round starts with the missed noun'); session.closeSession();
    track(w, null, true, { topic: 'gender' }); ok(!(evidence().tids?.gender || []).includes(w.id), 'once right, it is no longer held at the front'); } }

// ----- gaps#1: production has its own spacing: a word typed right three times comes back to be typed when its row is due again
{ fresh(); const c = cs[12], keep = S.exams, kl = S.lessons; S.exams = {}; S.lessons = [19]; ST.cards[c.id] = { s: 2, d: dayAdd(now, 40), i: 40, e: 250, r: 5, l: 0, p: 0, t: now, S: 40, D: 5 };
  evidence().cards[c.id] = { write: [3, 3, now - 5 * DAYMS, 0, 3, now - 1000, 0, 0] }; ok(coach.productionWords(400).items.includes(c), 'a cleared word due again is offered to type');
  evidence().cards[c.id].write[5] = now + 3 * DAYMS; ok(!coach.productionWords(400).items.includes(c), 'not before it is due');
  evidence().cards[c.id].write = [3, 3, now - DAYMS, 0, 5, now - 1000, 0, 0]; track(c, 'write', true); const g = evidence().cards[c.id].write; ok(g[4] === 6 && Math.round((g[5] - now) / DAYMS) >= 31, 'past the three that clear it the gaps keep growing: ' + Math.round((g[5] - now) / DAYMS) + ' days');
  S.exams = keep; S.lessons = kl; }

// ----- mode-listen-handsfree#15, #1: hands-free plays Russian, then English, turns the card, moves on; media keys press its buttons
{ Object.assign(S, { hfFront: 0, hfBack: 1, hfEn: true, hfRepeat: 1, hfLoop: false, hfControls: true, tts: true, native: false }); spoken.length = 0; const c = cs.slice(13, 15);
  const clicked = []; node('#sfoot').querySelector = sel => ({ click() { clicked.push(sel); } });
  session.startSession('auto', c); const s = session.SES; ok(typeof media.pause === 'function' && typeof media.nexttrack === 'function', 'hands-free registers play, pause, next and previous');
  await wait(900); ok(spoken.some(x => x[1] === 'ru-RU') && spoken.some(x => x[1] === 'en-US'), 'Russian and English were spoken: ' + spoken.map(x => x[0]).join(' | '));
  const ruAt = spoken.findIndex(x => x[1] === 'ru-RU' && x[0].trim()), enAt = spoken.findIndex(x => x[1] === 'en-US'); ok(ruAt >= 0 && ruAt < enAt, 'Russian first (Show first: Russian)');
  media.pause(); ok(clicked.at(-1) === '[data-act=hfPlay]', 'pause presses Pause'); media.nexttrack(); ok(clicked.at(-1) === '[data-act=hfNext]', 'next presses Next');
  session.closeSession(); ok(media.pause === null, 'closing gives the keys back'); S.hfControls=false; node('#sfoot').querySelector = () => null; }
// Without an installed Russian voice, course clips are still playable.
{ voices = [{ lang: 'en-US', name: 'English' }];
  const { noRuVoice, ruVoices } = await import('../../js/audio.js');
  ruVoices(); ok(noRuVoice(), 'no Russian voice');
  ok(!cs.some(session.MODES.listen.filter), 'device-only mode needs a local or network voice');
  S.native = true;
  ok(cs.every(session.MODES.listen.filter), 'all lesson cards have audio even without a device voice');
  ok(!session.MODES.listen.filter({t:'v',ru:'без записи и без голоса'}), 'exclude an unheard custom card');
  voices = []; }

// ----- today#6: a later step can be done now
{ const today = await import('../../js/today.js'); META.td = { d: dkey(), updated: now, min: 20, steps: [{ k: 'cards', n: 5, sub: '5 cards' }, { k: 'fill', n: 10, sub: '10 sentences' }, { k: 'quick', n: 3, sub: '3 texts' }] };
  ok(/data-act="todayPick" data-i="2"/.test(today.todayCard()), "later steps carry 'Now'"); today.TODAY_ACT.todayPick({ dataset: { i: '2' } }); ok(META.td.steps.map(x => x.k).join() === 'quick,cards,fill', 'Now moves the step up to be next'); META.td = null; }

// ----- bh-session-a#15: an introduction card's 'I know this' and Back; the book-order place moves on by the cards done
{ const c = cs[16]; delete ST.cards[c.id]; Object.assign(S, { introNew: true, srs: true }); session.startSession('review', [c, cs[17]]); const s = session.SES; ok(s.introShown, 'a new word is introduced first');
  session.introNext(true); ok(srs.stat(c.id) === 'prior' && s.pos === 1, "'I know this' marks it known"); s.busy = false; session.undo(); ok(!ST.cards[c.id] && s.pos === 0 && s.introShown, 'Back takes it back and shows the introduction again'); session.closeSession(); S.introNew = false; }
{ const keep = [S.order, S.sessionSize, S.lessons, S.status]; Object.assign(S, { order: 'book', sessionSize: 5, lessons: [19], status: 'all' }); delete META.cursor;
  session.startSession('learn'); const s = session.SES, first = s.q[0].id; s.cleared = 3; session.closeSession(); session.startSession('learn'); const s2 = session.SES, all = deckCards(null).filter(c => !ST.cards[c.id]?.su);
  ok(s2.q[0].id === all[(all.findIndex(c => c.id === first) + 3) % all.length].id, 'book order picks up three cards on, after three were done'); session.closeSession(); delete META.cursor; [S.order, S.sessionSize, S.lessons, S.status] = keep; }

// ----- game.js names (copy#9, copy#5)
ok(game.ACH.find(a => a[0] === 's14')[1] === 'Two weeks' && /class test/.test(game.ACH.find(a => a[0] === 'test')[2]), 'achievement names in American English, one name for the class test');

// ----- sync#8: this device's own file is opened only when no other device's file proves the passphrase
{ const { exchange, seal } = await import('../../js/sync.js'); const pass = 'for local tests only', me = '1234567890abcdef', you = 'abcdef0123456789', sample = { v: 3, meta: {}, cards: {}, lab: { v: 1 } };
  const remote = { id: 'abcdef1234567890', public: false, files: { ['russian-cards-' + me + '-0.txt']: { content: 'not a sealed file' }, ['russian-cards-' + you + '-0.txt']: { content: await seal(sample, pass) } } };
  const request = async (t, id, body) => { if (body) for (const [k, v] of Object.entries(body.files)) if (v === null) delete remote.files[k]; else remote.files[k] = v; return structuredClone(remote); };
  const merged = []; await exchange({ token: 'test', pass, id: remote.id, device: me, request, snapshot: async () => sample, merge: async j => merged.push(j) }); ok(merged.length === 1, 'the other device is merged, and this device’s own file is not opened');
  delete remote.files['russian-cards-' + you + '-0.txt']; remote.files['russian-cards-' + me + '-0.txt'] = { content: await seal(sample, pass) };
  await assert.rejects(exchange({ token: 'test', pass: 'a different passphrase', id: remote.id, device: me, request, snapshot: async () => sample, merge: async () => { } }), /passphrase/); n++; }

// ----- round one left code behind a // comment twice (no flashcard grade sound; celebrations over a running clock): none in the engine's files now
{ const { readFileSync } = await import('node:fs'); let bad = [];
  for (const f of ['session', 'srs', 'learning', 'store', 'coach', 'game', 'today', 'sync', 'backup']) readFileSync(new URL(`../../js/${f}.js`, import.meta.url), 'utf8').split('\n').forEach((l, i) => { const m = l.match(/(?:^|[;{}\)]\s+|\s{2,})\/\/ (.*)$/); if (m && /(\)\s*\{|\breturn\b[^.]*;|;\s*(if|const|let|for|return|s\.|S\.|META\.)\b|\b(sfx|hap|react|toast|save|flush|srSay|speak)\([^)]*\);)/.test(m[1])) bad.push(f + '.js:' + (i + 1)); });
  ok(!bad.length, 'no code hidden behind a line comment: ' + bad.join(' ')); }

console.log(`r2-engine: all ${n} checks passed`);
process.exit(0);
