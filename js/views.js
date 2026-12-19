// Screens: Study (home), Course, and the sheets that hang off them (deck, lesson, themes, custom study).
import { $, $$, esc, ic, ruH, clamp, dkey, fmtN, fmtSec, plural, pct, plain, daysBetween } from './util.js';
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
export const examCards = n => deckCards({ lessons: REV(n) || [n], types: { v: true, c: false, f: false }, extras: false, news: false }).filter(c => !ST.cards[c.id]?.su);
const statusName = () => (STATUS.find(x => x[0] === S.status) || [])[1];
export function rangeText(L) {
  const th = L.filter(n => n >= THEM0 && !isCustom(n)).sort((a, b) => a - b); L = L.filter(n => n > 0 && n < THEM0).sort((a, b) => a - b); const r = [];
  if (L.length) { let s = L[0], p = L[0]; for (const n of L.slice(1).concat([null])) { if (n === p + 1) { p = n; continue; } r.push(s === p ? '' + s : s + '–' + p); s = p = n; } }
  let out = r.length ? (L.length === 1 ? 'Lesson ' : 'Lessons ') + r.join(', ') : ''; if (th.length) out += (out ? ' · ' : '') + 'Thematic ' + th.map(n => n - 100).join(', '); return out;
}
// How many cards of the deck the "Only include" filter lets the practice modes use.
const statusOnly = deck => deck.filter(c => matchStatus(c.id, S.status)).length;
// What a tap on an unfinished daily order starts (game.js quest ids).
const QGO = { answers: 'data-act="start" data-m="review"', typed: 'data-act="start" data-m="write"', listen: 'data-act="start" data-m="listen"', match: 'data-act="start" data-m="match"', forms: 'data-act="start" data-m="verbs"', drill: 'data-act="homeTab" data-v="drills"', today: 'data-act="todayGo"' };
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
  // The lessons nearest the current one, not the first eight of the deck: later in the course those are long finished.
  const near = S.lessons.filter(n => lessonCards(n).length).sort((a, b) => Math.abs(a - S.cur) - Math.abs(b - S.cur) || b - a).slice(0, 8).sort((a, b) => a - b);
  const rows = near.map(n => { const cs = lessonCards(n), o = counts(cs); return `<div class="lprow"><b>${lessonLabel(n)}</b><div>${esc(lessonName(n))}${seg3(o, cs.length)}</div><small>${o.mature + o.young}/${cs.length}${o.prior ? ` · ${o.prior} known` : ''}</small></div>`; }).join('');
  const quests = S.quests ? todayQuests() : [];
  // Days to a test counted in study days (they turn at 4 am), as everywhere else in the app.
  const allEx = Object.keys(S.exams || {}).map(n => ({ n: +n, days: daysBetween(Date.now(), new Date(S.exams[n] + 'T12:00:00').getTime()) })).filter(x => Number.isFinite(x.days)).filter(x => byL[x.n] || REV(x.n)), exams = allEx.filter(x => x.days >= 0 && x.days <= 30).sort((a, b) => a.days - b.days);
  // A test date that has just passed is not dropped in silence: offer to clear it or to set the next one.
  const pastH = allEx.filter(x => x.days < 0 && x.days >= -7).map(x => `<div class="panel" style="margin-top:12px"><b style="display:block">The Lesson ${lessonLabel(x.n)} test date has passed</b><small style="color:var(--mute)">Clear it, or set the date of your next test in its lesson.</small><div class="frow" style="margin-top:10px"><button class="btn s sm" style="flex:1" data-act="examClear" data-n="${x.n}">Clear the date</button><button class="btn p sm" style="flex:1" data-act="lessonHub" data-n="${S.cur > x.n ? S.cur : LESSONS().find(k => k > x.n && k < THEM0) || x.n}">Next test</button></div></div>`).join('');
  const examH = exams.map(x => { const cs = examCards(x.n), r = Math.round(readiness(cs, examAt(S.exams[x.n]) ?? Date.now()) * 100); /* recall projected to the test day */ return `<div class="panel" style="margin-top:12px;border-color:var(--acc)"><div style="display:flex;align-items:center;gap:12px"><i class="lead" style="width:44px;height:44px;border-radius:13px;display:grid;place-items:center;background:var(--acc);color:var(--acc-ink);flex:none">${ic('clip')}</i><div style="flex:1;min-width:0"><b style="font:700 18px var(--fd);display:block">Lesson ${lessonLabel(x.n)} test ${x.days === 0 ? 'today' : x.days === 1 ? 'tomorrow' : 'in ' + plural(x.days, 'day')}</b><small style="color:var(--mute);font-size:14px">${r}% ready on test day · ${plural(cs.length, 'word')}</small><div class="bar" style="margin-top:7px"><i style="width:${Math.max(2, r)}%"></i></div></div></div><div class="frow" style="margin-top:12px"><button class="btn s sm" style="flex:1" data-act="lTest" data-n="${x.n}">Class test</button><button class="btn p sm" style="flex:1" data-act="examPrep" data-n="${x.n}">Exam prep</button></div></div>`; }).join('') + pastH;
  const th = currentTheme();
  el.innerHTML = `<div class="top"><h1 class="ru" lang="ru">Русский<small class="ru">${ruH(hello)}</small></h1><button class="ibtn" data-act="globalSearch" aria-label="Search the course">${ic('search')}</button><button class="ibtn" data-act="themes" aria-label="Themes">${ic('palette')}</button><button class="pill fire${L.n ? '' : ' off'}" data-act="tab" data-v="stats" aria-label="${st}-day streak">${ic('flame', 'fill')}${st}</button></div>
  <section class="hero"><div class="hgrid"><div><h2>${hd}</h2><p class="sub">${sub}</p><div id="home-offline"><i aria-hidden="true"></i><span role="status" aria-atomic="true"></span><b></b></div></div><div class="ring"><svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="42"/><circle class="fg" id="hring" cx="50" cy="50" r="42" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg><b><span>${L.n}<small>of ${S.goal} today</small></span></b></div></div>${S.homeToday && tot && !tDone ? '' : `<div class="cta">${cta}</div>`}</section>
  <div class="study-tools"><button class="chip" data-act="focusMode" aria-pressed="${!!S.focusMode}">${ic(S.focusMode?'check':'eye')}${S.focusMode?'Focus on':'Focus'}</button>${S.homeToday && tot && !tDone?'<button class="chip" data-act="start" data-m="review">Review only</button>':''}</div>
  ${todayCard()}${examH}${S.xp && !S.focusMode ? `<button class="panel xp" data-act="tab" data-v="stats" style="margin-top:12px" data-side><span class="chev">${insignia(rk)}</span><div style="flex:1;min-width:0"><div class="rk ru">${ruH(R[0])}<small>${R[1]} · ${fmtN(META.xp)} XP${nx ? ' · ' + fmtN(nx[2] - META.xp) + ' to ' + nx[1].toLowerCase() : ''}</small></div><div class="bar" style="margin-top:7px"><i style="width:${nx ? clamp((META.xp - R[2]) / (nx[2] - R[2]) * 100, 2, 100) : 100}%"></i></div></div></button>` : ''}
  ${quests.length && S.homeQuests && !S.focusMode ? `<h2 class="sec" data-side><span>Today’s orders</span><span style="flex:none;text-transform:none;letter-spacing:0;font-weight:600">${quests.filter(x => x.done).length} of 3</span></h2><div class="panel" data-side>${quests.map(x => `${x.done ? '<div' : `<button ${QGO[x.id] || QGO.answers} style="width:100%;text-align:left"`} class="quest${x.done ? ' done' : ''}"><i>${ic(x.done ? 'check' : x.icon)}</i><div><b>${esc(x.label)}</b><div class="bar"><i style="width:${x.prog / x.goal * 100}%"></i></div></div><em>${x.done ? '+30 XP' : x.prog + '/' + x.goal}</em>${x.done ? '</div>' : '</button>'}`).join('')}</div>` : ''}
  <div class="coach-links" data-side><button class="chip" data-act="notebook">${ic('pencil')}Mistake notebook</button><button class="chip" data-act="confusions">${ic('swap')}Words I confuse</button><button class="chip" data-act="examPrep">${ic('clip')}Exam prep</button></div>
  <h2 class="sec"><span>Your deck</span><button data-act="deck">Change</button></h2>
  ${orSwitch()}
  <button class="panel deckrow" data-act="deck"><div><b>${S.lessons.length ? (rangeText(S.lessons) || '') + (S.lessons.some(isCustom) ? (rangeText(S.lessons) ? ' + ' : '') + 'My cards' : '') : 'No lessons chosen'}</b><small>${typeText()} · ${S.status !== 'all' && statusName() ? `practice: ${statusOnly(deck)} of ${plural(deck.length, 'card')}, ${statusName().toLowerCase()} only` : plural(deck.length, 'card')}${S.extras ? ' · with “come across” words' : ''}</small></div>${ic('sliders')}</button>
  ${S.homeModes || S.homeTrainers ? `<h2 class="sec"><span>Practice</span><button data-act="custom">Custom study</button></h2>${S.homeModes && S.homeTrainers ? `<div class="seg" role="group" aria-label="Practice" style="margin-bottom:10px"><button class="${S.homeTab !== 'drills' ? 'on' : ''}" data-act="homeTab" data-v="modes" aria-pressed="${S.homeTab !== 'drills'}">Practice modes</button><button class="${S.homeTab === 'drills' ? 'on' : ''}" data-act="homeTab" data-v="drills" aria-pressed="${S.homeTab === 'drills'}">Trainers</button></div>` : ''}
  ${S.homeModes && (S.homeTab !== 'drills' || !S.homeTrainers) ? `<div class="modes">${MODE_INFO.map(m => { let d = m[2]; if (m[0] === 'match' && META.best['m' + S.matchPairs] != null) d = 'Best ' + fmtSec(META.best['m' + S.matchPairs]); if (m[0] === 'blitz' && META.best['b' + S.blitzSec]) d = 'High score ' + META.best['b' + S.blitzSec]; return `<button class="mode" data-act="start" data-m="${m[0]}"><i>${ic(m[3])}</i><b>${m[1]}</b><small>${d}</small></button>`; }).join('')}</div>` : `<div class="modes three">${DRILLS.map(m => `<button class="mode" data-act="start" data-m="${m[0]}"><i>${ic(m[3])}</i><b>${m[1]}</b><small>${m[2]}</small></button>`).join('')}</div>`}` : ''}
  ${trHome()}
  ${wod && S.homeWod ? `<h2 class="sec" data-side><span>Word of the day</span></h2><button class="panel wod" data-act="wod" data-side><div><div class="w ru">${ruH(wod.ru)}</div><div class="m">${WOD.open ? esc(wod.en) : 'Tap to see what it means'}</div></div><span class="ibtn ghost">${ic('speaker')}</span></button>` : ''}
  ${rows && S.homeProg ? `<h2 class="sec" data-side><span>Lesson progress</span><button data-act="tab" data-v="course">Course</button></h2><div class="panel lp" data-side>${rows}</div>` : ''}
  <button class="chip" data-act="gaze" style="display:flex;margin:22px auto 0;opacity:.9">${ic('eye')}${esc(th.name)} · ${esc(th.artist)}${th.year ? ', ' + th.year : ''}</button>`;
  homeCols(el); paintOffline();
  requestAnimationFrame(() => requestAnimationFrame(() => { const r = $('#hring'); if (r) r.style.strokeDashoffset = C * (1 - clamp(L.n / S.goal, 0, 1)); }));
}

// ---------------------------------------------------------------- Course
function orb(n, o, t) { const C = 2 * Math.PI * 23, m = t ? o.mature / t : 0, y = t ? (o.mature + o.young + o.learning + (o.prior || 0)) / t : 0; return `<span class="orb"><svg viewBox="0 0 54 54"><circle class="bg" cx="27" cy="27" r="23"/><circle class="fg2" cx="27" cy="27" r="23" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - y)}"/><circle class="fg" cx="27" cy="27" r="23" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - m)}"/></svg><b>${lessonLabel(n)}</b></span>`; }
export function renderCourse() {
  const el = $('#v-course'); let html = `<div class="top"><h1 class="ru">Course<small>Lesson ${lessonLabel(S.cur)} is your current lesson</small></h1><button class="ibtn" data-act="globalSearch" aria-label="Search the course">${ic('search')}</button><button class="ibtn" data-act="grammarIndex" aria-label="Grammar reference">${ic('book')}</button></div>`;
  for (const [name, ls] of D.mods) {
    const real = ls.filter(n => hasVocab(n)); let all = [], done = 0; for (const n of real) { const cs = byL[n]; all = all.concat(cs); } const o = counts(all);
    html += `<div class="modhead"><h2>${name}</h2><small>${all.length ? pct(o.mature + o.young, all.length) + '% learned' + knownTxt(o, all.length) + ' · ' + plural(all.length, 'word') : ''}</small></div><div class="path">`;
    for (const n of ls) {
      const rv = REV(n);
      if (rv) { html += `<button class="lnode rev" data-act="lessonHub" data-n="${n}"><span class="orb"><b>${ic('repeat')}</b></span><div><h3>Lesson ${n} · Review of ${rv[0]}–${rv[rv.length - 1]}</h3><p>Cram lessons ${rv.join(', ')} together and take a combined vocabulary test</p></div>${ic('next')}</button>`; continue; }
      const cs = byL[n] || [], c = counts(cs), T = META.lessonTests[n], vn = (D.vl[n] || []).length, xn = (byLx[n] || []).length;
      html += `<button class="lnode${n === S.cur ? ' now' : ''}" data-act="lessonHub" data-n="${n}">${orb(n, c, cs.length)}<div><h3>${esc(lessonName(n))}${n === S.cur ? '<span class="badge">now</span>' : ''}</h3><p class="ru">${ruH(lessonRu(n))}</p><p>${plural(cs.length, 'word')}${vn ? ' · ' + plural(vn, 'verb') : ''}${T ? ' · test ' + T.best + '%' : ''}</p></div>${T && T.best >= 90 ? `<span class="crown">${ic('crown')}</span>` : ic('next')}</button>`;
    }
    html += '</div>';
  }
  const own = customDecks().filter(d => (byL[d.id] || []).length);
  if (own.length) html += `<div class="modhead"><h2>Your own decks</h2></div><div class="path">${own.map(d => { const cs = byL[d.id], c = counts(cs); return `<button class="lnode" data-act="lessonHub" data-n="${d.id}">${orb(d.id, c, cs.length)}<div><h3>${esc(d.name)}</h3><p>${plural(cs.length, 'card')}</p></div>${ic('next')}</button>`; }).join('')}</div>`;
  el.innerHTML = html;
  if (!renderCourse.scrolled) { renderCourse.scrolled = true; requestAnimationFrame(() => { const n = $('.lnode.now', el); if (n) window.scrollTo({ top: n.getBoundingClientRect().top + scrollY - innerHeight * .3 }); }); }
}
export function lessonHub(n, opts = {}) {
  const rv = REV(n), ls = rv || [n], cs = deckCards({ lessons: ls, types: { v: true }, extras: false, news: false }), o = counts(cs), ex = examCards(n), xs = ls.flatMap(k => byLx[k] || []), ns = ls.flatMap(k => byLn[k] || []), verbs = ls.flatMap(k => D.vl[k] || []), T = META.lessonTests[n], inDeck = ls.every(k => S.lessons.includes(k));
  const list = (arr, lim = 400) => arr.slice(0, lim).map(c => `<button class="crow" data-act="card" data-id="${esc(c.id)}"><i class="dot ${stat(c.id)}"></i><span><b class="ru">${ruH(c.ru)}</b><small>${esc(c.en)}</small></span><span class="tg">${ST.cards[c.id]?.st ? ic('star') : ''}</span></button>`).join('');
  lessonSentences(ls).then(a => { const b = $('#lh-phr'); if (b && a.length) { b.hidden = false; b.querySelector('small').textContent = a.length + ' sentences built from these words: read, hear, practice'; } }).catch(() => { });
  loadGrammar().then(G => { const g = G.lessons && G.lessons[n]; const b = $('#lh-gram'); if (b && g) { b.hidden = false; b.querySelector('small').textContent = g.title || 'Notes and examples for this lesson'; } });
  sheet(`${sheetHead(isCustom(n) ? esc(lessonName(n)) : rv ? 'Lesson ' + n + ' · Review' : (n >= THEM0 ? 'Thematic unit ' + (n - 100) : 'Lesson ' + n), '')}
  <div class="lhero"><h2>${rv ? 'Review of ' + rv[0] + '–' + rv[rv.length - 1] : esc(lessonName(n))}</h2>${lessonRu(n) && !rv ? `<div class="rut ru">${ruH(lessonRu(n))}</div>` : ''}
   <div style="margin-top:12px">${seg3(o, Math.max(1, cs.length))}</div><div class="legend"><span><i style="background:var(--good)"></i>${o.mature} mastered</span><span><i style="background:var(--young)"></i>${o.young} young</span><span><i style="background:var(--learn)"></i>${o.learning} learning</span><span>${o.new} new</span>${o.prior ? `<span><i style="background:${PRIOR}"></i>${o.prior} known before</span>` : ''}${o.susp ? `<span>${o.susp} suspended</span>` : ''}${T ? `<span>test best ${T.best}%</span>` : ''}</div>
   <div class="cta" style="margin-top:14px"><button class="btn p" data-act="lStudy" data-n="${n}">${ic('play', 'fill')}Study</button><button class="btn s" data-act="lTest" data-n="${n}">${ic('clip')}Class test</button></div></div>
  <div class="steps"><div class="grp">
   <button class="row" data-act="lMode" data-n="${n}" data-m="cards"><i class="lead">${ic('cards')}</i><span>Flashcards<small>Go through ${plural(deckCards({ lessons: ls, types: { v: true } }).length, 'word')} in book order</small></span>${ic('next')}</button>
   <button class="row" data-act="lMode" data-n="${n}" data-m="learn"><i class="lead">${ic('list')}</i><span>Learn<small>Multiple choice on this lesson only</small></span>${ic('next')}</button>
   <button class="row" data-act="lMode" data-n="${n}" data-m="write"><i class="lead">${ic('pencil')}</i><span>Write<small>Type the Russian, spelling counts</small></span>${ic('next')}</button>
   <button class="row" data-act="lMode" data-n="${n}" data-m="listen"><i class="lead">${ic('ear')}</i><span>Listen<small>Hear each word and recognize it</small></span>${ic('next')}</button>
   <button class="row" data-act="lMode" data-n="${n}" data-m="match"><i class="lead">${ic('grid')}</i><span>Match<small>Pair them against the clock</small></span>${ic('next')}</button>
   ${verbs.length ? `<button class="row" data-act="lMode" data-n="${n}" data-m="verbs"><i class="lead">${ic('swap')}</i><span>Conjugate<small>${plural(verbs.length, 'verb')} of this lesson</small></span>${ic('next')}</button>` : ''}
   <button class="row" id="lh-phr" hidden data-act="phrases" data-n="${n}"><i class="lead">${ic('text')}</i><span>Phrases<small></small></span>${ic('next')}</button>
   <button class="row" id="lh-gram" hidden data-act="grammar" data-n="${n}"><i class="lead">${ic('book')}</i><span>Grammar<small></small></span>${ic('next')}</button>
  </div></div>
  ${isCustom(n) ? '' : `<div class="mod">Test day<button data-act="examPrep" data-n="${n}">Exam prep</button></div><div class="grp"><div class="row"><span>When is the test?<small>${(at => at ? Math.round(readiness(ex, at) * 100) + '% remembered on the test day if you study no more' : Math.round(readiness(ex) * 100) + '% ready now')(examAt((S.exams || {})[n]))}. In the month before it, a countdown and exam plan show on the Study screen</small></span><input class="inp" type="date" id="examdate" data-n="${n}" min="${dkey()}" value="${esc((S.exams || {})[n] || '')}" style="max-width:150px" aria-label="Test date"></div>${(S.exams || {})[n] ? `<button class="row" data-act="examClear" data-n="${n}"><span>Clear the test date</span>${ic('x')}</button>` : ''}</div><div class="mod">This lesson and your deck</div><div class="grp"><button class="row${inDeck ? ' on' : ''}" data-act="lDeck" data-n="${n}"><span>In my deck<small>Its new words join your daily reviews</small></span><i class="sw"></i></button>${rv ? '' : `<button class="row${S.cur === n ? ' on' : ''}" data-act="lCur" data-n="${n}"><span>This is my current lesson</span><i class="sw"></i></button>`}</div>`}
  <div class="mod"><span>Vocabulary · ${cs.length}</span></div><div class="grp">${list(cs)}</div>
  ${isCustom(n) && n !== CUSTOM0 ? `<div class="mod">This deck</div><div class="grp"><button class="row" data-sact="deckRen" data-n="${n}"><span>Rename this deck</span>${ic('pencil')}</button><button class="row danger" data-sact="deckDel" data-n="${n}"><span>Delete this deck<small>${cs.length ? 'Its ' + plural(cs.length, 'card') + ' and their progress go with it' : 'It has no cards'}</small></span>${ic('trash')}</button></div>` : ''}
  ${xs.length ? `<div class="mod"><span>Words you came across · ${xs.length}</span></div><div class="grp">${tog('extras', 'Include these when I study', 'Off keeps your deck to the official list')}${list(xs)}</div>` : ''}
  ${ns.length ? `<div class="mod"><span>News words · ${ns.length}</span></div><div class="grp">${tog('news', 'Include these when I study', 'Words of Russian news for the DLPT that the textbook lists lack. Written for this app')}${list(ns)}</div>` : ''}
  ${verbs.length ? `<div class="mod"><span>Verbs · ${verbs.length}</span></div><div class="grp">${verbs.map(v => { const c = CARDS['c:' + v]; return c ? `<button class="crow" data-act="card" data-id="${esc(c.id)}"><i class="dot ${stat(c.id)}"></i><span><b class="ru">${ruH(c.vb.i)}</b><small>${esc(c.vb.en)} · ${c.vb.a === 'both' ? 'both aspects' : c.vb.a === 'pf' ? 'perfective' : 'imperfective'}</small></span><span class="tg"></span></button>` : ''; }).join('')}</div>` : ''}`, () => refreshView(), { push: !!opts.push });      // the Course screen shows a changed current lesson at once
}

// ---------------------------------------------------------------- phrase reader
export async function phraseSheet(n) {
  const rv = REV(n), ls = rv || [n], a = await lessonSentences(ls); if (!a.length) { toast('No phrases for this lesson yet', '', 'info'); return; }
  const head = rv ? 'Lessons ' + rv[0] + '–' + rv[rv.length - 1] : n >= THEM0 ? 'Thematic unit ' + (n - 100) : 'Lesson ' + n;
  sheet(`${sheetHead('Phrases', '')}<p class="note" style="margin:-6px 4px 12px">${esc(head)} · ${a.length} sentences made from the words of this lesson. Tap one to see what it means.</p>
  <div class="grp" style="margin-bottom:12px"><button class="row" data-act="phShow" aria-pressed="false"><span>Show every translation</span><i class="sw"></i></button></div>
  <div class="phgo"><button class="btn s" data-act="lSent" data-n="${n}" data-m="cloze">${ic('text')}Fill the gap</button><button class="btn s" data-act="lSent" data-n="${n}" data-m="build">${ic('sort')}Word order</button><button class="btn s" data-act="lSent" data-n="${n}" data-m="dictation">${ic('ear')}Dictation</button></div>
  <div class="grp">${a.map(s => `<div class="phr" data-act="phRow" role="button" tabindex="0"><div class="ru">${ruH(s.ru)}</div><button class="spk" data-act="say" data-say="${esc(s.ru)}" data-force="1" aria-label="Listen">${ic('speaker')}</button><div class="en">${esc(s.en)}</div></div>`).join('')}</div>`, null, { push: true });
}

// ---------------------------------------------------------------- deck sheet
function deckHtml() {
  const deck = deckCards(), n = deck.length, f = S.status !== 'all' && statusName() ? statusOnly(deck) : null;
  const row = k => {
    const rv = REV(k), on = rv ? rv.every(x => S.lessons.includes(x)) : S.lessons.includes(k);
    if (rv) return `<button class="row${on ? ' on' : ''}" data-act="lesson" data-n="${k}" aria-pressed="${on}"><i class="lead">${ic('repeat')}</i><span>Review of ${rv[0]}–${rv[rv.length - 1]}<small>Turns on lessons ${rv.join(', ')}</small></span><i class="sw"></i></button>`;
    const cs = byL[k] || [], o = counts(cs), vn = (D.vl[k] || []).length;
    return `<button class="row${on ? ' on' : ''}" data-act="lesson" data-n="${k}" aria-pressed="${on}"><i class="lead" style="${k === S.cur ? 'outline:2px solid var(--warn);outline-offset:2px' : ''}"><b style="font:700 14px var(--fb);color:inherit">${lessonLabel(k)}</b></i><span>${esc(lessonName(k))}<small>${plural(cs.length, 'word')}${vn ? ' · ' + plural(vn, 'verb') : ''} · ${pct(o.mature + o.young, cs.length)}% learned${knownTxt(o, cs.length)}</small></span><i class="sw"></i></button>`;
  };
  const own = customDecks().filter(d => (byL[d.id] || []).length);
  return `${sheetHead('Your deck', 'Done')}<p class="note" style="margin:-6px 4px 10px">${plural(n, 'card')} chosen${f != null ? ` · ${f} of them used by the practice modes` : ''}</p>
  <div class="quick"><button class="chip" data-act="dq" data-q="now">Current (${lessonLabel(S.cur)})</button><button class="chip" data-act="dq" data-q="upto">1–${lessonLabel(S.cur)}</button><button class="chip" data-act="dq" data-q="all">Everything</button><button class="chip" data-act="dq" data-q="none">None</button></div>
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
