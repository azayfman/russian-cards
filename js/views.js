// Screens: Study (home), Course, and the sheets that hang off them (deck, lesson, themes, custom study).
import { guideCard, guideButton } from './guide.js';
import { $, $$, esc, ic, ruH, clamp, dkey, fmtN, fmtSec, plural, pct, plain, calendarKey, daysTo } from './util.js';
import { ST, S, META, save, setS, logDay } from './store.js';
import { D, CARDS, byL, byLx, byLn, deckCards, LESSONS, lessonName, lessonRu, lessonLabel, lessonShort, REV, customDecks, isCustom, THEM0, CUSTOM0, lessonCards, hasVocab, loadGrammar, verbHome } from './data.js';
import { reviewQueue, counts, stat, STATUS, customQueue, readiness, matchStatus } from './srs.js';
import { streak, rankOf, RANKS, insignia, todayQuests } from './game.js';
import { MODE_INFO, SES } from './session.js';
import { DRILLS, lessonSentences } from './drills.js';
import { sheet, sheetUpdate, closeSheet, toast, tog, seg, act, sheetHead, applyTheme, applySettings, currentTheme } from './ui.js';
import { sfx, hap } from './audio.js';
import { todayCard } from './today.js';
import { trHome } from './translate.js';
import { orOn, orHome, orSwitch, orCustomSheet } from './orus.js';
import { examAt } from './coach.js';
import { paintOffline } from './offline-ui.js';

export let TAB = 'home';
export const setTab = v => { TAB = v; };
// Mastered, young, learning, and (paler) words marked as known before: they count as known until their first checkup.
export const PRIOR = 'color-mix(in srgb,var(--good) 32%,transparent)';
const seg3 = (o, t) => `<div class="seg3"><i class="m" style="width:${o.mature / t * 100}%"></i><i class="y" style="width:${o.young / t * 100}%"></i><i class="l" style="width:${o.learning / t * 100}%"></i><i style="width:${(o.prior || 0) / t * 100}%;background:${PRIOR}"></i></div>`;
const knownTxt = (o, t) => o.prior ? ' · ' + pct(o.prior, t) + '% known before' : '';
// The words a lesson's test covers, the same in every view: its vocabulary (a review lesson's lessons together), no extras, nothing suspended.
import { examCards } from './data.js';
export { examCards };
const statusName = () => (STATUS.find(x => x[0] === S.status) || [])[1];
export function rangeText(L) {
  const th = L.filter(n => n >= THEM0 && !isCustom(n)).sort((a, b) => a - b); L = L.filter(n => n > 0 && n < THEM0).sort((a, b) => a - b); const r = [];
  if (L.length) { let s = L[0], p = L[0]; for (const n of L.slice(1).concat([null])) { if (n === p + 1) { p = n; continue; } r.push(s === p ? '' + s : s + '–' + p); s = p = n; } }
  let out = r.length ? (L.length === 1 ? 'Lesson ' : 'Lessons ') + r.join(', ') : ''; if (th.length) out += (out ? ' · ' : '') + 'Thematic ' + th.map(n => n - 100).join(', '); return out;
}
// How many cards of the deck the "Only include" filter lets the practice modes use.
const statusOnly = deck => deck.filter(c => matchStatus(c.id, S.status)).length;
// What a tap on an unfinished daily order starts (game.js quest ids).
const QGO = { answers: 'data-act="start" data-m="review"', typed: 'data-act="start" data-m="write"', listen: 'data-act="start" data-m="listen"', match: 'data-act="start" data-m="match"', forms: 'data-act="start" data-m="verbs"', drill: 'data-act="trainers"', today: 'data-act="todayGo"' };
const typeText = () => [S.types.v && 'Vocabulary', S.types.c && 'Verb tables', S.types.f && 'Verb forms'].filter(Boolean).join(' · ') || 'No card types';
let WOD = { id: null, open: false };
export const wodState = () => WOD;

// ---------------------------------------------------------------- Study
// A wide screen (an iPad held sideways) shows the Study screen in two columns: the day's work on the left, and on the
// right the panels marked data-side (rank, orders, shortcuts, word of the day, lesson progress). A phone keeps one column.
export const WIDE = typeof matchMedia === 'function' ? matchMedia('(min-width:1000px) and (min-height:600px)') : { matches: false };
try { WIDE.addEventListener('change', () => refreshView()); } catch (e) { }      // turned: one column or two
function homeCols(el) {
  if (!WIDE.matches) return;
  const kids = [...el.children], top = kids[0] && kids[0].classList.contains('top') ? kids.shift() : null, last = kids[kids.length - 1], foot = last && last.dataset.act === 'gaze' ? kids.pop() : null;
  if (!kids.some(k => k.hasAttribute('data-side'))) return;
  const wrap = document.createElement('div'), c1 = document.createElement('div'), c2 = document.createElement('div'); wrap.className = 'hcols'; c1.className = 'hc1'; c2.className = 'hc2';
  for (const k of kids) (k.hasAttribute('data-side') ? c2 : c1).append(k);
  wrap.append(c1, c2); el.insertBefore(wrap, foot || null); if (top) el.prepend(top);
}
// The orders of the day and the trainers each open in a drawer from one row on the Study screen.
export function ordersSheet() {
  const quests = S.quests ? todayQuests() : [];
  sheet(`${sheetHead('Today’s orders', '')}<p class="note" style="margin:-6px 4px 12px">Three small goals a day, worth 30 XP each. Tap one to work on it.</p><div class="panel">${quests.map(x => `${x.done ? '<div' : `<button ${QGO[x.id] || QGO.answers} style="width:100%;text-align:left"`} class="quest${x.done ? ' done' : ''}"><i>${ic(x.done ? 'check' : x.icon)}</i><div><b>${esc(x.label)}</b><div class="bar"><i style="width:${x.prog / x.goal * 100}%"></i></div></div><em>${x.done ? '+30 XP' : x.prog + '/' + x.goal}</em>${x.done ? '</div>' : '</button>'}`).join('')}</div>`);
}
export function trainersSheet() {
  sheet(`${sheetHead('Trainers', '')}<p class="note" style="margin:-6px 4px 12px">Short drills on one skill each, from the words in your deck.</p><div class="grp">${DRILLS.map(m => `<button class="row" data-act="start" data-m="${m[0]}"><i class="lead">${ic(m[3])}</i><span>${m[1]}<small>${esc(m[2])}</small></span>${ic('next')}</button>`).join('')}</div>`);
}
export function renderHome() {
  if (orOn()) return orHome();      // Dictionary mode has its own Study screen (js/orus.js)
  const el = $('#v-home'), L = logDay(), st = streak(), rk = rankOf(META.xp), R = RANKS[rk], nx = RANKS[rk + 1], q = reviewQueue(), due = q.learn.length + q.rev.length, nw = q.nw.length, tot = due + nw, deck = deckCards(), C = 2 * Math.PI * 42, h = new Date().getHours();
  const hello = h >= 4 && h < 12 ? 'До́брое у́тро!' : h >= 12 && h < 17 ? 'До́брый день!' : h >= 17 ? 'До́брый ве́чер!' : 'Здра́вствуйте!';      // «Доброй ночи» wishes a good night when leaving; it is not a greeting
  let hd, sub, cta;
  const td = META.td, tDone = !!(td && td.d === dkey() && Array.isArray(td.steps) && td.steps.length && td.steps.every(x => x && x.done));
  if (!S.lessons.length) { hd = 'Pick your lessons'; sub = 'Choose what goes in your deck to begin.'; cta = `<button class="btn w" data-act="deck">Choose lessons</button>`; }
  else if (!(S.types.v || S.types.c || S.types.f)) { hd = 'Turn on a card type'; sub = 'Vocabulary, verb tables or verb forms: your deck has none switched on.'; cta = `<button class="btn w" data-act="deck">Card types</button>`; }
  else if (tot) { hd = plural(tot, 'card') + ' ready'; sub = S.srs ? `${due} to review · ${nw} new` : `${tot} still to learn in this deck`; cta = `<button class="btn w" data-act="start" data-m="review">${ic('play', 'fill')}${S.homeToday && tDone ? 'Review ' + plural(tot, 'card') : S.srs ? 'Start review' : 'Study now'}</button>`;
    if (S.srs && q.revAll > q.rev.length) sub += ` · ${fmtN(q.revAll)} due in all, about ${plural(Math.ceil(q.revAll / Math.max(1, S.revPerDay)), 'day')} at ${fmtN(S.revPerDay)} a day`; }      // the daily cap hides a backlog; say how big it is
  else { hd = 'All caught up'; sub = S.srs ? (q.newAll ? 'Reviews are done. More new cards unlock tomorrow.' : 'Nothing is due right now.') : 'You know every card in this deck.'; cta = (S.srs && q.newAll ? `<button class="btn w" data-act="moreNew">Learn 10 more</button>` : '') + `<button class="btn ${S.srs && q.newAll ? 'g' : 'w'}" data-act="start" data-m="cards">Practice anyway</button>`; }
  window.dispatchEvent(new CustomEvent('rc-next-due', { detail: q.nextDue }));
  if (Number.isFinite(q.nextDue)) {
    const nd = new Date(q.nextDue), when = (dkey(q.nextDue) === dkey() ? '' : nd.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ', ') + nd.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (!tot && S.lessons.length) { hd = 'A short break'; cta = '<button class="btn g" data-act="labGo" data-m="fill">Practice sentences</button>' + (S.srs && q.newAll ? `<button class="btn g" data-act="moreNew">Learn 10 more</button>` : '') + `<button class="btn g" data-act="start" data-m="cards">Practice anyway</button>`; }
    sub = (tot ? sub + ' · ' : '') + 'Next repeat ' + (dkey(q.nextDue) === dkey() ? 'at ' : 'on ') + when;
  }
  const vs0 = (byL[S.lessons.includes(S.cur) ? S.cur : S.lessons[0]] || byL[S.cur] || []), vc = vs0.filter(c => 'nvad'.includes(c.pos) && plain(c.ru).length > 3), vs = vc.length >= 5 ? vc : vs0; let wod = null;      // a content word teaches more than «и» or «там»
  if (vs.length) { const k = dkey(); let x = 0; for (const ch of k) x = (x * 31 + ch.charCodeAt(0)) >>> 0; wod = vs[x % vs.length]; if (WOD.id !== wod.id) WOD = { id: wod.id, open: false }; }
  const quests = S.quests ? todayQuests() : [];
  // Days to a test counted in study days (they turn at 4 am), as everywhere else in the app.
  const allEx = Object.keys(S.exams || {}).map(n => ({ n: +n, days: daysTo(S.exams[n]) })).filter(x => Number.isFinite(x.days)).filter(x => byL[x.n] || REV(x.n)), exams = allEx.filter(x => x.days >= 0 && x.days <= 30).sort((a, b) => a.days - b.days);
  // A test date that has just passed is not dropped in silence: offer to clear it or to set the next one.
  const pastH = allEx.filter(x => x.days < 0 && x.days >= -7).map(x => `<div class="panel" style="margin-top:12px"><b style="display:block">The Lesson ${lessonLabel(x.n)} test date has passed</b><small style="color:var(--mute)">Clear it, or set the date of your next test in its lesson.</small><div class="frow" style="margin-top:10px"><button class="btn s sm" style="flex:1" data-act="examClear" data-n="${x.n}">Clear the date</button><button class="btn p sm" style="flex:1" data-act="lessonHub" data-n="${S.cur > x.n ? S.cur : LESSONS().find(k => k > x.n && k < THEM0) || x.n}">Next test</button></div></div>`).join('');
  const examH = exams.map(x => { const cs = examCards(x.n), r = Math.round(readiness(cs, examAt(S.exams[x.n]) ?? Date.now()) * 100); /* recall projected to the test day */ return `<div class="panel" style="margin-top:12px;border-color:var(--acc)"><div style="display:flex;align-items:center;gap:12px"><i class="lead" style="width:44px;height:44px;border-radius:13px;display:grid;place-items:center;background:var(--acc);color:var(--acc-ink);flex:none">${ic('clip')}</i><div style="flex:1;min-width:0"><b style="font:700 18px var(--fd);display:block">Lesson ${lessonLabel(x.n)} test ${x.days === 0 ? 'today' : x.days === 1 ? 'tomorrow' : 'in ' + plural(x.days, 'day')}</b><small style="color:var(--mute);font-size:14px">Preparation estimate ${r}% · ${plural(cs.length, 'word')}</small><div class="bar" style="margin-top:7px"><i style="width:${Math.max(2, r)}%"></i></div></div></div><div class="frow" style="margin-top:12px"><button class="btn s sm" style="flex:1" data-act="lTest" data-n="${x.n}">Class test</button><button class="btn p sm" style="flex:1" data-act="examPrep" data-n="${x.n}">Exam prep</button></div></div>`; }).join('') + pastH;
  // One card says what is ready and holds the day's plan with one Start button; then one row each for the orders and the
  // deck, the practice modes as small tiles, the trainers in their own drawer, and the word of the day. Rank, lesson progress,
  // the translation row and the shortcuts live on their own screens (Progress, Course, Texts).
  const ring = `<div class="ring"><svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="42"/><circle class="fg" id="hring" cx="50" cy="50" r="42" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg><b><span>${L.n}<small>of ${S.goal} today</small></span></b></div>`;
  const plan = S.homeToday !== false && S.lessons.length && (S.types.v || S.types.c || S.types.f), showCta = !plan || !tot || tDone;
  const head = `<div class="hgrid"><div><h2>${hd}</h2><p class="sub">${sub}</p><div id="home-offline"><i aria-hidden="true"></i><span role="status" aria-atomic="true"></span><b></b></div></div>${ring}</div>${showCta ? `<div class="cta">${cta}</div>` : ''}`;
  const qd = quests.filter(x => x.done).length, qn = quests.find(x => !x.done);
  const deckLine = `${S.lessons.length ? (rangeText(S.lessons) || '') + (S.lessons.some(isCustom) ? (rangeText(S.lessons) ? ' + ' : '') + 'My cards' : '') : 'No lessons chosen'} · ${S.status !== 'all' && statusName() ? `${statusOnly(deck)} of ${plural(deck.length, 'card')}, ${statusName().toLowerCase()} only` : plural(deck.length, 'card')}`;
  el.innerHTML = `<div class="top"><h1 class="ru" lang="ru">Русский<small class="ru">${ruH(hello)}</small></h1><button class="ibtn" data-act="globalSearch" aria-label="Search the course">${ic('search')}</button><button class="ibtn" data-act="themes" aria-label="Paintings">${ic('palette')}</button><button class="pill fire${L.n ? '' : ' off'}" data-act="tab" data-v="stats" aria-label="${st}-day streak">${ic('flame', 'fill')}${st}</button></div>
  ${plan ? todayCard(head) : `<section class="hero">${head}</section>`}${examH}
  ${guideCard()}
  <div class="grp homerows" data-side>${quests.length && S.homeQuests && !S.focusMode ? `<button class="row" data-act="orders"><i class="lead">${ic('target')}</i><span>Today’s orders<small>${qn ? esc(qn.label) : 'All three done'}</small></span><b>${qd} of 3</b>${ic('next')}</button>` : ''}<button class="row" data-act="deck"><i class="lead">${ic('cards')}</i><span>Your deck<small>${deckLine}</small></span>${ic('next')}</button></div>
  ${S.homeModes || S.homeTrainers ? `<h2 class="sec"><span>Practice</span><button data-act="custom">Custom study</button></h2>` : ''}
  ${S.homeModes ? `<div class="mtiles">${MODE_INFO.map(m => `<button class="mtile" data-act="start" data-m="${m[0]}" title="${esc(m[2])}"><i>${ic(m[3])}</i><b>${m[1]}</b></button>`).join('')}</div>` : ''}
  ${S.homeTrainers ? `<div class="grp" style="margin-top:10px"><button class="row" data-act="trainers"><i class="lead">${ic('layers')}</i><span>Trainers<small>Stress, cases, verbs, numbers, word order and more</small></span>${ic('next')}</button></div>` : ''}
  ${wod && S.homeWod ? `<h2 class="sec" data-side><span>Word of the day</span></h2><button class="panel wod" data-act="wod" data-side><div><div class="w ru">${ruH(wod.ru)}</div><div class="m">${WOD.open ? esc(wod.en) : 'Tap to see what it means'}</div></div><span class="ibtn ghost">${ic('speaker')}</span></button>` : ''}`;
  homeCols(el); paintOffline();
  requestAnimationFrame(() => requestAnimationFrame(() => { const r = $('#hring'); if (r) r.style.strokeDashoffset = C * (1 - clamp(L.n / S.goal, 0, 1)); }));
}

// ---------------------------------------------------------------- Course
function orb(n, o, t) { const C = 2 * Math.PI * 23, m = t ? o.mature / t : 0, y = t ? (o.mature + o.young + o.learning + (o.prior || 0)) / t : 0; return `<span class="orb"><svg viewBox="0 0 54 54"><circle class="bg" cx="27" cy="27" r="23"/><circle class="fg2" cx="27" cy="27" r="23" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - y)}"/><circle class="fg" cx="27" cy="27" r="23" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - m)}"/></svg><b>${lessonLabel(n)}</b></span>`; }
export function renderCourse() {
  const el = $('#v-course'); let html = `<div class="top"><h1 class="ru">Course<small>Lesson ${lessonLabel(S.cur)} is your current lesson</small></h1><button class="ibtn" data-act="globalSearch" aria-label="Search the course">${ic('search')}</button><button class="ibtn" data-act="grammarIndex" aria-label="Grammar reference">${ic('book')}</button></div>${guideCard()}`;
  for (const [name, ls] of D.mods) {
    const real = ls.filter(n => hasVocab(n)); let all = [], done = 0; for (const n of real) { const cs = byL[n]; all = all.concat(cs); } const o = counts(all);
    html += `<div class="modhead"><h2>${name}</h2><small>${all.length ? pct(o.mature + o.young, all.length) + '% in review' + knownTxt(o, all.length) + ' · ' + plural(all.length, 'word') : ''}</small></div><div class="path">`;
    for (const n of ls) {
      const rv = REV(n);
      if (rv) { html += `<button class="lnode rev" data-act="lessonHub" data-n="${n}"><span class="orb"><b>${ic('repeat')}</b></span><div><h3>Review of ${rv[0]}–${rv[rv.length - 1]}</h3><p>Lesson ${n} · all of them together, and a combined test</p></div>${ic('next')}</button>`; continue; }
      const cs = byL[n] || [], c = counts(cs), T = META.lessonTests[n], vn = (D.vl[n] || []).length, xn = (byLx[n] || []).length;
      html += `<button class="lnode${n === S.cur ? ' now' : ''}" data-act="lessonHub" data-n="${n}">${orb(n, c, cs.length)}<div><h3>${esc(lessonName(n))}${n === S.cur ? '<span class="badge">now</span>' : ''}</h3><p>${lessonRu(n) ? `<span class="ru">${ruH(lessonRu(n))}</span> · ` : ''}${plural(cs.length, 'word')}${T ? ' · test ' + T.best + '%' : ''}</p></div>${T && T.best >= 90 ? `<span class="crown">${ic('crown')}</span>` : ic('next')}</button>`;
    }
    html += '</div>';
  }
  const own = customDecks().filter(d => (byL[d.id] || []).length);
  if (own.length) html += `<div class="modhead"><h2>Your own decks</h2></div><div class="path">${own.map(d => { const cs = byL[d.id], c = counts(cs); return `<button class="lnode" data-act="lessonHub" data-n="${d.id}">${orb(d.id, c, cs.length)}<div><h3>${esc(d.name)}</h3><p>${plural(cs.length, 'card')}</p></div>${ic('next')}</button>`; }).join('')}</div>`;
  el.innerHTML = html;
  if (!renderCourse.scrolled) requestAnimationFrame(() => {
    if (el.hidden || renderCourse.scrolled) return;
    renderCourse.scrolled = true;
    const n = $('.lnode.now', el);
    if (n) window.scrollTo({ top: n.getBoundingClientRect().top + scrollY - innerHeight * .3 });
  });
}
export function lessonHub(n, opts = {}) {
  const rv = REV(n), ls = rv || [n], cs = deckCards({ lessons: ls, types: { v: true }, extras: false, news: false }), o = counts(cs), ex = examCards(n), xs = ls.flatMap(k => byLx[k] || []), ns = ls.flatMap(k => byLn[k] || []), verbs = ls.flatMap(k => D.vl[k] || []), T = META.lessonTests[n], inDeck = ls.every(k => S.lessons.includes(k));
  const list = (arr, lim = 400) => arr.slice(0, lim).map(c => `<button class="crow" data-act="card" data-id="${esc(c.id)}"><i class="dot ${stat(c.id)}"></i><span><b class="ru">${ruH(c.ru)}</b><small>${esc(c.en)}</small></span><span class="tg">${ST.cards[c.id]?.st ? ic('star') : ''}</span></button>`).join('');
  sheet(`${sheetHead(isCustom(n) ? esc(lessonName(n)) : rv ? 'Lesson ' + n + ' · Review' : (n >= THEM0 ? 'Thematic unit ' + (n - 100) : 'Lesson ' + n), '')}
  <div class="lhero"><h2>${rv ? 'Review of ' + rv[0] + '–' + rv[rv.length - 1] : esc(lessonName(n))}</h2>${lessonRu(n) && !rv ? `<div class="rut ru">${ruH(lessonRu(n))}</div>` : ''}
   <div style="margin-top:12px">${seg3(o, Math.max(1, cs.length))}</div><div class="legend"><span><i style="background:var(--good)"></i>${o.mature} long interval</span><span><i style="background:var(--young)"></i>${o.young} short interval</span><span><i style="background:var(--learn)"></i>${o.learning} learning</span><span>${o.new} new</span>${o.prior ? `<span><i style="background:${PRIOR}"></i>${o.prior} known before</span>` : ''}${o.susp ? `<span>${o.susp} suspended</span>` : ''}${T ? `<span>test best ${T.best}%</span>` : ''}</div>
   <div class="cta" style="margin-top:14px"><button class="btn p" data-act="lStudy" data-n="${n}">${ic('play', 'fill')}Study</button><button class="btn s" data-act="lTest" data-n="${n}">${ic('clip')}Class test</button></div>${guideButton(n)}</div>
  <div class="mtiles" style="margin-top:14px">
   <button class="mtile" data-act="lMode" data-n="${n}" data-m="cards" aria-label="Flashcards: ${plural(deckCards({ lessons: ls, types: { v: true } }).length, 'word')} in book order"><i>${ic('cards')}</i><b>Flashcards</b></button>
   <button class="mtile" data-act="lMode" data-n="${n}" data-m="learn" aria-label="Learn: multiple choice on this lesson"><i>${ic('list')}</i><b>Learn</b></button>
   <button class="mtile" data-act="lMode" data-n="${n}" data-m="write" aria-label="Write: type the Russian"><i>${ic('pencil')}</i><b>Write</b></button>
   <button class="mtile" data-act="lMode" data-n="${n}" data-m="listen" aria-label="Listen: hear each word"><i>${ic('ear')}</i><b>Listen</b></button>
   <button class="mtile" data-act="lMode" data-n="${n}" data-m="match" aria-label="Match against the clock"><i>${ic('grid')}</i><b>Match</b></button>
   ${verbs.length ? `<button class="mtile" data-act="lMode" data-n="${n}" data-m="verbs" aria-label="Conjugate the ${plural(verbs.length, 'verb')} of this lesson"><i>${ic('swap')}</i><b>Conjugate</b></button>` : ''}
   <button class="mtile" id="lh-phr" hidden data-act="phrases" data-n="${n}"><i>${ic('text')}</i><b>Phrases</b><small class="sr"></small></button>
   <button class="mtile" id="lh-gram" hidden data-act="grammar" data-n="${n}"><i>${ic('book')}</i><b>Grammar</b><small class="sr"></small></button>
  </div>
  ${isCustom(n) ? '' : `<button class="btn s full" style="margin-top:12px" data-act="replyOpen" data-n="${n}">${ic('mic')}Try in Russian</button>`}
  ${isCustom(n) ? '' : `<div class="mod">Test day<button data-act="examPrep" data-n="${n}">Exam prep</button></div><div class="grp"><div class="row"><span>When is the test?<small>${(at => at ? Math.round(readiness(ex, at) * 100) + '% estimated preparation on test day' : Math.round(readiness(ex) * 100) + '% estimated preparation now')(examAt((S.exams || {})[n]))}. In the month before it, a countdown and exam plan show on the Study screen</small></span><input class="inp" type="date" id="examdate" data-n="${n}" min="${calendarKey()}" value="${esc((S.exams || {})[n] || '')}" style="max-width:150px" aria-label="Test date"></div>${(S.exams || {})[n] ? `<button class="row" data-act="examClear" data-n="${n}"><span>Clear the test date</span>${ic('x')}</button>` : ''}</div><div class="mod">This lesson and your deck</div><div class="grp"><button class="row${inDeck ? ' on' : ''}" data-act="lDeck" data-n="${n}" aria-pressed="${inDeck}"><span>In my deck<small>Its new words join your daily reviews</small></span><i class="sw"></i></button><button class="row${S.cur === n ? ' on' : ''}" data-act="lCur" data-n="${n}" aria-pressed="${S.cur === n}"${S.cur === n ? ' disabled' : ''}><span>Use as current ${rv ? 'review' : 'lesson'}</span><i class="sw"></i></button></div>`}
  <div class="mod"><span>Vocabulary · ${cs.length}</span></div>
  ${isCustom(n) ? '' : '<p class="note lesson-source">DLI course list. Open a card for its row and your textbook reference. Phrases, grammar notes and tests are practice material written for this app.</p>'}
  <div class="grp">${list(cs)}</div>
  ${isCustom(n) && n !== CUSTOM0 ? `<div class="mod">This deck</div><div class="grp"><button class="row" data-sact="deckRen" data-n="${n}"><span>Rename this deck</span>${ic('pencil')}</button><button class="row danger" data-sact="deckDel" data-n="${n}"><span>Delete this deck<small>${cs.length ? 'Its ' + plural(cs.length, 'card') + ' and their progress go with it' : 'It has no cards'}</small></span>${ic('trash')}</button></div>` : ''}
  ${xs.length ? `<div class="mod"><span>Words you came across · ${xs.length}</span></div><div class="grp">${tog('extras', 'Include these when I study', 'Off keeps your deck to the official list')}${list(xs)}</div>` : ''}
  ${ns.length ? `<div class="mod"><span>News words · ${ns.length}</span></div><div class="grp">${tog('news', 'Include these when I study', 'Words of Russian news for the DLPT that the textbook lists lack. Written for this app')}${list(ns)}</div>` : ''}
  ${verbs.length ? `<div class="mod"><span>Verbs · ${verbs.length}</span></div><div class="grp">${verbs.map(v => { const c = CARDS['c:' + v]; return c ? `<button class="crow" data-act="card" data-id="${esc(c.id)}"><i class="dot ${stat(c.id)}"></i><span><b class="ru">${ruH(c.vb.i)}</b><small>${esc(c.vb.en)} · ${c.vb.a === 'both' ? 'both aspects' : c.vb.a === 'pf' ? 'perfective' : 'imperfective'}</small></span><span class="tg"></span></button>` : ''; }).join('')}</div>` : ''}`, () => refreshView(), { push: !!opts.push });      // the Course screen shows a changed current lesson at once
  // Keep the actual buttons. They can be in a previous sheet while a card
  // is open, or a new lesson can already have buttons with the same IDs.
  const phr=$('#lh-phr'), gram=$('#lh-gram');
  if (phr) lessonSentences(ls).then(a => {
    if (!a.length) return;
    phr.hidden=false;
    phr.querySelector('small').textContent=plural(a.length,'sentence')+' built from these words';
  }).catch(()=>{});
  if (gram) loadGrammar().then(G => {
    const g=G.lessons?.[n];
    if (!g) return;
    gram.hidden=false;
    gram.querySelector('small').textContent=g.title || 'Practice notes for this lesson';
  });
}

// ---------------------------------------------------------------- phrase reader
export async function phraseSheet(n, current=()=>true) {
  const rv = REV(n), ls = rv || [n], a = await lessonSentences(ls);
  if (!current()) return;
  if (!a.length) { toast('No phrases for this lesson yet', '', 'info'); return; }
  const head = rv ? 'Lessons ' + rv[0] + '–' + rv[rv.length - 1] : n >= THEM0 ? 'Thematic unit ' + (n - 100) : 'Lesson ' + n;
  sheet(`${sheetHead('Phrases', '')}<p class="note" style="margin:-6px 4px 12px">${esc(head)} · ${a.length} practice sentences written for this app. Tap one to see what it means.</p>
  <div class="grp" style="margin-bottom:12px"><button class="row" data-act="phShow" aria-pressed="false"><span>Show every translation</span><i class="sw"></i></button></div>
  <div class="phgo"><button class="btn s" data-act="lSent" data-n="${n}" data-m="cloze">${ic('text')}Fill the gap</button><button class="btn s" data-act="lSent" data-n="${n}" data-m="build">${ic('sort')}Word order</button><button class="btn s" data-act="lSent" data-n="${n}" data-m="dictation">${ic('ear')}Dictation</button></div>
  <div class="grp">${a.map(s => `<div class="phr" data-act="phRow" role="button" tabindex="0"><div class="ru">${ruH(s.ru)}</div><button class="spk" data-act="say" data-say="${esc(s.ru)}" data-force="1" aria-label="Listen">${ic('speaker')}</button><div class="en">${esc(s.en)}</div></div>`).join('')}</div>`, null, { push: true });
}

// ---------------------------------------------------------------- deck sheet
// Reflect the independent lesson choices without changing the learner's
// filters, saved picks, or the steps of a plan already in progress.
function lessonScopes() {
  const label = n => (REV(n) ? 'Review ' : n >= THEM0 ? 'Unit ' : 'Lesson ') + lessonLabel(n);
  const names = ls => {
    if (!ls.length) return 'None';
    if (ls.length > 6) return plural(ls.length, 'list');
    return ls.map(n => isCustom(n) ? lessonName(n) : lessonShort(n)).join(', ');
  };
  const range = (mode, pick, cur) => mode === 'pick' && pick.length ? names(pick)
    : mode === 'upto' ? 'Through ' + lessonShort(cur) : label(cur);
  const current = label(S.cur), lab = range(S.labScope, S.labL, S.labCur || S.cur);
  const tr = range(S.trScope, S.trL, S.cur);
  const plan = S.todayScope === 'mixed' ? 'Mixed' : S.todayScope === 'exam' ? 'Test prep' : current;
  const same = (REV(S.cur) || [S.cur]);
  const aligned = S.labSrc !== 'exam' && lab === current && tr === current && plan === current && !S.labCur &&
    S.lessons.length === same.length && same.every(n => S.lessons.includes(n));
  const running = META.td?.d === dkey() && META.td.focus?.label;
  return `<div class="grp"><button class="row" data-act="alignLessons"${aligned ? ' disabled' : ''}><span>${aligned ? 'Following' : 'Use'} ${current}${aligned ? '' : ' across study modes'}
    <small>Deck · ${esc(names(S.lessons))}<br>Texts · ${esc(lab)}${S.labSrc === 'exam' ? ' + exam ladder' : ''} &nbsp; Translation · ${esc(tr)}<br>New plans · ${plan}${running ? '<br>Saved plan stays on ' + esc(running) : ''}</small>
    </span>${ic(aligned ? 'check' : 'next')}</button></div>`;
}
function deckHtml() {
  const deck = deckCards(), n = deck.length, f = S.status !== 'all' && statusName() ? statusOnly(deck) : null;
  const row = k => {
    const rv = REV(k), on = rv ? rv.every(x => S.lessons.includes(x)) : S.lessons.includes(k);
    if (rv) return `<button class="row${on ? ' on' : ''}" data-act="lesson" data-n="${k}" aria-pressed="${on}"><i class="lead">${ic('repeat')}</i><span>Review of ${rv[0]}–${rv[rv.length - 1]}<small>Turns on lessons ${rv.join(', ')}</small></span><i class="sw"></i></button>`;
    const cs = byL[k] || [], o = counts(cs), vn = (D.vl[k] || []).length;
    return `<button class="row${on ? ' on' : ''}" data-act="lesson" data-n="${k}" aria-pressed="${on}"><i class="lead" style="${k === S.cur ? 'outline:2px solid var(--warn);outline-offset:2px' : ''}"><b style="font:700 14px var(--fb);color:inherit">${lessonLabel(k)}</b></i><span>${esc(lessonName(k))}<small>${plural(cs.length, 'word')}${vn ? ' · ' + plural(vn, 'verb') : ''} · ${pct(o.mature + o.young, cs.length)}% in review${knownTxt(o, cs.length)}</small></span><i class="sw"></i></button>`;
  };
  const own = customDecks().filter(d => (byL[d.id] || []).length);
  return `${sheetHead('Your deck', 'Done')}${orSwitch()}<p class="note" style="margin:-6px 4px 10px">${plural(n, 'card')} chosen${f != null ? ` · ${f} of them used by the practice modes` : ''}</p>
  <div class="quick"><button class="chip" data-act="dq" data-q="now">Current (${lessonLabel(S.cur)})</button><button class="chip" data-act="dq" data-q="upto">1–${lessonLabel(S.cur)}</button><button class="chip" data-act="dq" data-q="all">Everything</button><button class="chip" data-act="dq" data-q="none">None</button></div>
  ${lessonScopes()}
  ${own.length ? `<div class="mod">Your own</div><div class="grp">${own.map(d => row(d.id)).join('')}</div>` : ''}
  ${D.mods.map(([nm, ls], mi) => { const real = ls.filter(k => !REV(k) && hasVocab(k)), all = real.every(k => S.lessons.includes(k)); return `<div class="mod"><span>${nm}</span><button data-act="dmod" data-i="${mi}">${all ? 'Clear' : 'Select all'}</button></div><div class="grp">${ls.filter(k => REV(k) || hasVocab(k)).map(row).join('')}</div>`; }).join('')}
  <div class="mod">Card types</div><div class="grp">${[['v', 'Vocabulary', 'The official word list of each lesson'], ['c', 'Verb tables', 'One card per verb with every form'], ['f', 'Verb forms', 'One card per form, like «мы …» + verb']].map(t => `<button class="row${S.types[t[0]] ? ' on' : ''}" data-act="dtype" data-k="${t[0]}" role="switch" aria-checked="${!!S.types[t[0]]}"><span>${t[1]}<small>${t[2]}</small></span><i class="sw"></i></button>`).join('')}</div>
  <div class="mod">What counts as vocabulary</div><div class="grp">${tog('extras', 'Words you came across', 'The second list in each lesson (“In Lesson N you have come across…”). Off studies only the strict vocabulary')}${tog('news', 'News words for the DLPT', 'About 140 words of Russian news (elections, sanctions, missiles, inflation, cyber…) that the textbook lists lack, studied with the thematic units T1–T9. Written for this app')}${tog('subs', 'Sub-entries', 'Phrases indented under a headword, like «де́лать поку́пки»')}${tog('dedupe', 'Skip exact repeats', 'A word listed again in a later lesson with the same meaning appears once')}</div>
  <div class="mod">Review</div><div class="grp">${tog('revAll', 'Keep reviewing other lessons', 'Cards you already know from lessons outside this deck still come up when they are due. New cards only come from this deck')}</div>
  <div class="mod">Practice modes include only</div><p class="note" style="margin:0 4px 8px">Flashcards, Learn, Write and the other modes use only these cards. Daily reviews and new cards are not affected.</p><div class="quick" role="group" aria-label="Practice modes include only">${STATUS.map(s => `<button class="chip${S.status === s[0] ? ' on' : ''}" data-act="dstat" data-v="${s[0]}" aria-pressed="${S.status === s[0]}">${s[1]}</button>`).join('')}</div>
  <p class="note">The lesson with the gold ring is your current lesson. Change it from the Course screen as your class moves on.</p>`;
}
export function openDeck() { sheet(deckHtml(), () => { save(); refreshView(); }); }
export function deckUpd() { sheetUpdate(deckHtml()); }

// ---------------------------------------------------------------- custom study
export function customSheet() {
  if (orOn()) return orCustomSheet();
  // Each row's real count; a session takes at most 100 cards (main.js cstudy), and a row says so when it holds more.
  const M = {}, n = k => M[k] ??= customQueue(k).length, N = k => plural(n(k), 'card'), more = k => n(k) > 100 ? ' · 100 a session' : '';
  sheet(`${sheetHead('Custom study')}<p class="note" style="margin:-6px 4px 12px">Extra sessions outside the daily queue. Review ahead reschedules its cards like a normal review. ${S.practiceSrs ? 'The others count as practice: a right answer leaves a card that is not yet due where it is, but new words, due cards and wrong answers are scheduled.' : 'The others leave your schedule alone, because practice does not count toward scheduling (Settings, Scheduling).'}</p>
  <div class="grp">
   <button class="row" data-act="cstudy" data-q="forgot"><i class="lead">${ic('undo')}</i><span>Forgotten today<small>${N('forgot')} you missed${more('forgot')}</small></span>${ic('next')}</button>
   <button class="row" data-act="cstudy" data-q="today"><i class="lead">${ic('repeat')}</i><span>Everything from today<small>${N('today')}, once more${more('today')}</small></span>${ic('next')}</button>
   <button class="row" data-act="cstudy" data-q="ahead"><i class="lead">${ic('calendar')}</i><span>Review ahead<small>${N('ahead')} due in the next two days${more('ahead')}. Answers here move their next review</small></span>${ic('next')}</button>
   <button class="row" data-act="cstudy" data-q="weak"><i class="lead">${ic('target')}</i><span>Weakest memories<small>${(w => w ? 'The ' + plural(w, 'card') : 'The cards')(n('weak'))} you are most likely to have forgotten</small></span>${ic('next')}</button>
   <button class="row" data-act="cstudy" data-q="leech"><i class="lead">${ic('flag')}</i><span>Difficult cards<small>${N('leech')} forgotten three times or more, or marked difficult${more('leech')}</small></span>${ic('next')}</button>
   <button class="row" data-act="cstudy" data-q="starred"><i class="lead">${ic('star')}</i><span>Starred<small>${N('starred')}${more('starred')}</small></span>${ic('next')}</button>
   <button class="row" data-act="cstudy" data-q="cram"><i class="lead">${ic('zap')}</i><span>Cram the current lesson<small>Every word of lesson ${lessonLabel(S.cur)}${S.practiceSrs ? '. New words you answer join your schedule' : ''}</small></span>${ic('next')}</button>
   <button class="row" data-act="cstudy" data-q="preview"><i class="lead">${ic('eye')}</i><span>Preview new cards<small>Look through the next new words without scheduling them</small></span>${ic('next')}</button>
  </div>`);
}

export const VIEWS = { home: renderHome, course: renderCourse };
// Without the course (it failed to load), only Settings can still be drawn: its rows do not need the cards.
export function refreshView() { if (SES || (!D && TAB !== 'set')) return; const f = VIEWS[TAB]; f && f(); }
