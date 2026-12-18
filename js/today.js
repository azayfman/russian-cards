// Today: one sitting that takes in what is due. Cards first, then sentences, then something to read or to hear, sized to the minutes you have.
import { $, esc, ic, dkey } from './util.js';
import { duePractice, targeted } from './coach.js';
import { skills } from './learning.js';
import { CARDS } from './data.js';
import { beginStep, remaining } from './checkpoint.js';
import { ST, S, META, save, setS } from './store.js';
import { isDue, reviewQueue, buildReview } from './srs.js';
import { SES, startSession } from './session.js';
import { celebQ } from './game.js';
import { labToday, labStart, labBusy } from './lab.js';
import { trBusy } from './translate.js';
import { modal, closeModal, toast } from './ui.js';
import { sfx, hap } from './audio.js';

export const todayHooks = { refresh() { } };
const MINS = [10, 20, 30, 45];
const NAME = { skill: 'Weak words', cards: 'Cards', fill: 'Sentences', quick: 'Quick reads', deep: 'A passage to read', hearq: 'Quick listens', hear: 'A passage by ear' };
const DONE = { skill: 'Weak words practiced', cards: 'Cards done', fill: 'Sentences done', quick: 'Quick reads done', deep: 'Passage read', hearq: 'Quick listens done', hear: 'Passage heard' };
let INFO = null, INFOK = '';
const mins = () => MINS.includes(S.todayMin) ? S.todayMin : 20;
// Today's plan, once it has been started. Kept with the rest of the progress, so it survives closing the app.
function saved() {
  const t = META.td; if (!t || typeof t !== 'object' || t.d !== dkey() || !Array.isArray(t.steps) || !t.steps.length) return null;
  return t.steps.every(s => s && typeof s === 'object' && typeof s.k === 'string' && Object.prototype.hasOwnProperty.call(NAME, s.k) && typeof s.sub === 'string' && (s.n == null || (Number.isInteger(s.n) && s.n > 0 && s.n <= 500)) && (s.res == null || typeof s.res === 'string')) ? t : null;
}
function cardsDue() { if (!S.lessons.length) return 0; const q = reviewQueue(); return q.learn.length + q.rev.length + q.nw.length; }
// What the minutes buy: about two fifths on cards, a third on sentences, the rest on a text.
function plan(min, lab) {
  const steps = [], cards = cardsDue();
  if (cards) { const n = Math.min(cards, Math.max(10, Math.round(min * 60 * .4 / 9 / 5) * 5)); steps.push({ k: 'cards', n, sub: `${n} card${n > 1 ? 's' : ''}, the ones due first` }); }
  const focus=duePractice(min<=10?3:6);
  if (focus) steps.push({ k:'skill', skill:focus.skill, ids:focus.items.map(c=>c.id), n:focus.items.length, sub:skills[focus.skill]+' · '+focus.items.length+' to revisit' });
  if (!lab) return steps;
  if (lab.sent) { const n = Math.min(50, Math.max(10, Math.round(min * 60 * (cards ? .35 : .6) / 15 / 2) * 2)), back = Math.min(lab.due, Math.ceil(n / 2)); steps.push({ k: 'fill', n, sub: `${n} sentences${back ? `, ${back} back from earlier` : ''}${lab.weak.length ? ', your weakest points first' : ''}` }); }
  if (min <= 10) { if (lab.quick) steps.push({ k: 'quick', n: 3, sub: '3 short texts, one question each' }); return steps; }
  if (lab.pass) steps.push({ k: 'deep', sub: `About ${lab.pass.words} words and ${lab.pass.nq} questions` }); else if (lab.quick) steps.push({ k: 'quick', n: 5, sub: '5 short texts, one question each' });
  if (min >= 30 && lab.quick) { const n = min >= 45 ? 5 : 4; steps.push({ k: 'hearq', n, sub: `${n} short texts by ear` }); }
  if (min >= 45 && lab.hear) steps.push({ k: 'hear', sub: `${lab.hear.nq} questions, the text hidden until you answer` });
  return steps;
}
// The Texts side is read from its index, which may not be loaded yet: the card is drawn again when it arrives or changes.
function probe() { labToday().then(i => { const k = JSON.stringify(i); if (k !== INFOK) { INFOK = k; INFO = i || { none: true }; todayHooks.refresh(); } }).catch(() => { if (!INFO) { INFO = { none: true }; todayHooks.refresh(); } }); }
export function todayCard() {
  if (S.homeToday === false) return ''; probe();
  const t = saved(), min = mins(), steps = t ? t.steps : INFO ? plan(min, INFO.none ? null : INFO) : null, next = t && t.steps.find(s => !s.done), all = !!t && !next;
  return `<h2 class="sec"><span>Today</span>${t ? `<button data-act="todayNew">${all ? 'Plan another' : 'Start over'}</button>` : ''}</h2><div class="panel tday">
  ${t ? '' : `<div class="seg" role="group" aria-label="Minutes for today">${MINS.map(m => `<button class="${m === min ? 'on' : ''}" data-act="todayMin" data-v="${m}" aria-pressed="${m === min}">${m} min</button>`).join('')}</div>`}
  ${!steps ? '<p class="note">Putting today together…</p>' : !steps.length ? '<p class="note">Nothing is waiting today. Choose lessons for your deck, or open Texts.</p>' : `<div class="tsteps">${steps.map((s, i) => `<div class="tstep${s.done ? ' done' : s === next ? ' now' : ''}"><i>${s.done ? ic('check') : i + 1}</i><div><b>${NAME[s.k]}</b><small>${esc(s.done && s.res ? s.res : s.count ? `${s.count} of ${s.total} answered` : s.sub)}</small></div></div>`).join('')}</div>`}
  ${all ? `<div class="tdone">${ic('check')}Done for today</div>` : steps && steps.length ? `<button class="btn p full" data-act="todayGo">${ic('play', 'fill')}${t ? (sResume(next) ? 'Resume ' : t.steps.some(s => s.done) ? 'Go on with ' : 'Start ') + NAME[next.k].toLowerCase() : 'Start · about ' + min + ' minutes'}</button>` : ''}</div>`;
}
const sResume = s => s.count || s.picks;
function run() {
  const t = saved(), s = t && t.steps.find(x => !x.done); if (!s || SES || labBusy()) return;
  if (trBusy()) return;      // a translation round is on screen
  const skip = why => { t.updated = Date.now(); s.done = 1; s.res = why; save(); todayHooks.refresh(); run(); };
  const left = remaining(s);
  if (left && !left.length) return skip(`${s.correct} of ${s.count} right`);
  if (s.k==='skill') {
    const q=(left||[]).map(id=>CARDS[id]).filter(c=>c && !ST.cards[c.id]?.su);
    if (!q.length || !Object.hasOwn(skills,s.skill)) return skip('No cards remaining');
    beginStep(s,q.map(c=>c.id)); return targeted(s.skill,q,{today:s});
  }
  if (s.k === 'cards') {
    const q = left ? left.map(id=>CARDS[id]).filter(c=>c && !ST.cards[c.id]?.su && (!ST.cards[c.id]?.s || isDue(ST.cards[c.id]))) : buildReview(s.n);
    if (!q.length) return skip('No cards left due');
    beginStep(s, q.map(c=>c.id));
    startSession('review', q, { today: s, src: () => buildReview() }); return;
  }
  labToday().then(i => {
    if (!i) { toast('Couldn’t load the texts', 'Check the connection and try again', 'info'); sfx('err'); return; }
    if (s.k === 'deep' || s.k === 'hear') { const p = s.passage || (s.k === 'deep' ? i.pass : i.hear); if (!p) return skip('Nothing unread was left'); s.passage = p; save(); labStart(s.k, { ...p, step: s }); }
    else if (s.k === 'fill' ? !i.sent : !i.quick) skip('Nothing was left here'); else labStart(s.k, { n: s.n, step: s });
  });
}
function done(t) {
  modal(`<div class="insig">${ic('check')}</div><h2>Today is done</h2><p>${t.steps.map(s => `${NAME[s.k]}: ${esc(s.res || 'done')}`).join('<br>')}</p><button class="btn p full" data-act="closeModal">Good</button>`); sfx('done'); hap('ok');
}
// Closing partway keeps the same step and the same unanswered items.
window.addEventListener('rc-closed', e => {
  const d = e.detail || {}, t = saved(), s = t && t.steps.find(x => !x.done); if (!d.today || !s) return;
  const kind = { skill:'cards', cards: 'cards', fill: 'fill', quick: 'quick', hearq: 'quick', deep: 'deep', hear: 'deep' }[s.k]; if (d.kind !== kind) return;
  if (remaining(s)?.length || (!s.count && !d.n)) { todayHooks.refresh(); return; }
  t.updated = Date.now(); s.done = 1; s.res = `${s.count ? s.correct : d.right} of ${s.count || d.n} right`; save();
  const nx = t.steps.find(x => !x.done);
  const tick = () => {
    if (SES || labBusy()) return;      // “More” was tapped: carry on from the Study screen later
    if (trBusy()) return;
    if (!$('#modal').hidden || celebQ.length) return setTimeout(tick, 400);      // a promotion or a streak comes first
    todayHooks.refresh(); if (!nx) return done(t);
    const what = nx.k === 'deep' || nx.k === 'hear' ? NAME[nx.k].toLowerCase() + '. ' + nx.sub : nx.sub;
    modal(`<div class="insig">${ic('check')}</div><h2>${DONE[s.k]}</h2><p>${esc(s.res)}.</p><p style="margin-top:10px"><b>Next:</b> ${esc(what)}.</p><button class="btn p full" data-act="todayGo">${ic('play', 'fill')}Go on</button><button class="btn s full" style="margin-top:10px" data-act="todayStop">Stop here for now</button>`);
  };
  setTimeout(tick, 420);
});
export const TODAY_ACT = {
  todayMin(el) { const v = +el.dataset.v; if (!MINS.includes(v)) return; setS('todayMin', v); sfx('seg'); hap(); todayHooks.refresh(); },
  todayGo() {
    closeModal(); let t = saved();
    if (!t) { const steps = INFO ? plan(mins(), INFO.none ? null : INFO) : []; if (!steps.length) return; META.td = t = { updated: Date.now(), d: dkey(), min: mins(), steps }; save(); }
    hap(); run();
  },
  todayStop() { closeModal(); sfx('tap'); todayHooks.refresh(); },
  todayNew() { delete META.td; save(); sfx('tap'); hap(); todayHooks.refresh(); },
};
