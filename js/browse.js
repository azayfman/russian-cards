// The Cards screen: search and filter every card, open one to see everything about it, add your own.
import { $, $$, esc, ic, ruH, plain, norm, fmtDays, DAYMS, dstart, uid, ACU, daysBetween, plural, stH } from './util.js';
import { ST, S, META, save, readLog } from './store.js';
import { D, CARDS, byL, byLx, deckCards, LESSONS, lessonName, lessonShort, lessonLabel, customDecks, isCustom, CUSTOM0, PRON, ruOf, sayOf, loadDict, DICT, addCustom, removeCustom, dropCustoms, searchCards, posName, genderName, audioFor, THEM0 } from './data.js';
import { skillPanel, contextGap } from './coach.js';
import { stat, matchStatus, STATUS, patchCard, markKnown, resetCards, reschedule, recallNow, isDue } from './srs.js';
import { sheet, sheetUpdate, cardActions, bulkCards, closeSheet, sheetOpen, toast, sheetHead, confirmTap, SACT, isDocked, closeSheets } from './ui.js';
import { SES, hooks, tinAttr } from './session.js';
import { sfx, hap, hasWordAudio } from './audio.js';
import { prepSentences, sentencesReady } from './drills.js';
import { OR_N, CARD_NOTES } from './data.js';
import { orOn, orCards, orCardInfo } from './orus.js';
import { renderVault } from './vault.js';

export const BR = { q: '', lesson: 'deck', status: 'all', type: 'all', sort: 'book', limit: 60 };
// The filters and the sort come back after the app is closed; the search box starts empty.
try { const b = JSON.parse(localStorage.getItem('rc3br') || '{}'); for (const k of ['lesson', 'status', 'type', 'sort']) if (typeof b[k] === 'string') BR[k] = b[k]; } catch (e) { }
const keepBR = () => { try { localStorage.setItem('rc3br', JSON.stringify({ lesson: String(BR.lesson), status: BR.status, type: BR.type, sort: BR.sort })); } catch (e) { } };
const SORTS = [['book', 'Textbook order'], ['az', 'А → Я'], ['due', 'Due soonest'], ['hard', 'Most forgotten'], ['recall', 'Weakest recall'], ['new', 'Recently studied']];
// The cards the list shows. A search that finds nothing in the chosen lessons looks in all of them (cs.wide), and the bulk actions act on that same list.
export function brList() {
  const cs = brBase(); if (cs.length || !BR.q.trim() || BR.lesson === 'all') return cs;
  const keep = BR.lesson; BR.lesson = 'all'; try { const w = brBase(); w.wide = w.length > 0; return w; } finally { BR.lesson = keep; }
}
function brBase() {
  let cs; const ty = BR.type === 'all' ? { v: true, c: true, f: false } : { v: BR.type === 'v' || BR.type === 'x', c: BR.type === 'c', f: BR.type === 'f' };
  const ex = BR.type === 'x' ? true : BR.type === 'v' ? false : undefined;
  if (BR.lesson === 'deck') cs = deckCards({ lessons: S.lessons, types: BR.type === 'all' ? S.types : ty, extras: ex ?? S.extras });
  else cs = deckCards({ lessons: BR.lesson === 'all' ? LESSONS().concat(customDecks().map(d => d.id)) : [+BR.lesson], types: ty, extras: ex ?? true, subs: true });
  if (BR.type === 'x') cs = cs.filter(c => c.k === 2 || (BR.lesson !== 'deck' && BR.lesson !== 'all' && (byLx[+BR.lesson] || []).includes(c)));
  if (BR.status !== 'all') cs = cs.filter(c => matchStatus(c.id, BR.status));
  if (BR.q.trim()) cs = searchCards(BR.q, cs);
  const st = c => ST.cards[c.id];
  if (BR.sort === 'az') cs = cs.slice().sort((a, b) => plain(a.ru).localeCompare(plain(b.ru), 'ru'));
  else if (BR.sort === 'due') cs = cs.slice().sort((a, b) => (st(a)?.s ? st(a).d : 9e15) - (st(b)?.s ? st(b).d : 9e15));
  else if (BR.sort === 'hard') cs = cs.slice().sort((a, b) => (st(b)?.l || 0) - (st(a)?.l || 0));
  else if (BR.sort === 'recall') cs = cs.slice().sort((a, b) => (recallNow(a.id) ?? 2) - (recallNow(b.id) ?? 2));
  else if (BR.sort === 'new') cs = cs.slice().sort((a, b) => (st(b)?.t || 0) - (st(a)?.t || 0));
  return cs;
}
// Words for a card's state, for the detail and for screen readers (the list shows it as a coloured dot).
export const SN = { new: 'New', learning: 'In learning', young: 'Short interval', mature: 'Long interval', prior: 'Previously known', susp: 'Suspended' };
const SR = 'style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap"';
// What the current sort orders by, shown in the row so the order can be read.
function sortTag(c) {
  const s = ST.cards[c.id];
  if (BR.sort === 'due') return s && s.s && !s.su ? (dd => dd <= 0 ? 'due' : 'in ' + fmtDays(dd))(daysBetween(Date.now(), s.d)) + ' · ' : '';
  if (BR.sort === 'hard') return s && s.l ? s.l + '× forgotten · ' : '';
  if (BR.sort === 'recall') { const r = recallNow(c.id); return r != null ? Math.round(r * 100) + '% · ' : ''; }
  return '';
}
let OPEN = null;      // the card open in the pane beside the list (a wide screen), marked in the list
export const crow = c => { const s = ST.cards[c.id], k = stat(c.id); return `<button class="crow${c.id === OPEN ? ' sel' : ''}" data-act="card" data-id="${esc(c.id)}"><i class="dot ${k}"></i><span><b class="ru">${ruH(c.ru)}</b><small>${esc(c.en)}</small><span ${SR}>${SN[k]}${s && s.st ? ', starred' : ''}${s && s.fl ? ', flagged ' + FLAGS[s.fl][0].toLowerCase() : ''}</span></span><span class="tg">${s && s.st ? ic('star') : ''}${s && s.fl ? `<i style="width:8px;height:8px;border-radius:50%;background:${FLAGS[s.fl][1]}"></i>` : ''}${sortTag(c)}${c.t === 'c' ? 'table ' : c.t === 'f' ? 'form ' : ''}${c.news ? 'news ' : c.k === 2 ? 'seen ' : ''}${lessonShort(c.n)}</span></button>`; };
export function brRows() {
  const cs = brList(), wide = !!cs.wide, el = $('#clist'); if (!el) return; keepBR();
  $('#ccount').textContent = plural(cs.length, 'card') + (wide ? ' · from all lessons' : '');
  const more = () => cs.length > BR.limit ? `<button class="btn s full" style="margin-top:10px" data-act="brMore">Show more (${cs.length - BR.limit} left)</button>` : '';
  // "Show more" adds the next rows to the list instead of drawing it all again.
  const sig = [BR.q, BR.lesson, BR.type, BR.status, BR.sort, cs.length].join('|'), g = $('.grp', el), have = g ? g.children.length : 0;
  if (g && el.dataset.sig === sig && have < BR.limit && have < cs.length) { g.insertAdjacentHTML('beforeend', cs.slice(have, BR.limit).map(crow).join('')); $('#cmore', el).innerHTML = more(); return; }
  el.dataset.sig = sig;
  el.innerHTML = cs.length ? `<div class="grp">${cs.slice(0, BR.limit).map(crow).join('')}</div><div id="cmore">${more()}</div>`
    : `<div class="empty"><h2>No cards match</h2><p>Try a different lesson, filter or search.</p></div>`;
}
const selH = (id, v, opts, label) => `<select class="inp" id="${id}" aria-label="${label}">${opts.map(o => `<option value="${o[0]}"${String(v) === String(o[0]) ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
let inVault = false;
export function renderCards() {
  const sections = `<div class="seg orsrc" role="group" aria-label="Card collection">
    <button class="${inVault ? '' : 'on'}" data-sact="cardSection" data-v="cards" aria-pressed="${!inVault}">My cards</button>
    <button class="${inVault ? 'on' : ''}" data-sact="cardSection" data-v="vault" aria-pressed="${inVault}">OpenRussian</button>
  </div>`;
  if (inVault) return renderVault(sections);
  if (orOn()) return orCards(sections);      // Dictionary mode lists its own words (js/orus.js)
  if (!['deck', 'all'].includes(String(BR.lesson)) && !byL[+BR.lesson]) BR.lesson = 'deck';      // a deck that is gone
  const el = $('#v-cards');
  // A search field and one button for everything that narrows or orders the list (filterSheet); adding a card stays in the title.
  const busy = BR.lesson !== 'deck' || BR.type !== 'all' || BR.status !== 'all' || BR.sort !== 'book';
  el.innerHTML = `<div class="top"><h1 class="ru">Cards<small id="ccount"></small></h1><button class="ibtn on" data-act="addCard" aria-label="Add a card">${ic('plus')}</button></div>
  ${sections}
  <div class="srow"><div class="search">${ic('search')}<input class="inp" id="brq" type="search" placeholder="Russian, English or a word form" value="${esc(BR.q)}" aria-label="Search the cards" ${tinAttr}></div><button class="ibtn${busy ? ' on' : ''}" data-act="brFilter" aria-label="Filter, sort and act on these cards${busy ? ' (filters on)' : ''}">${ic('sliders')}</button></div>
  ${busy ? `<p class="fline">${esc(filterLine())} <button class="lnk" data-act="brClear">Clear</button></p>` : ''}<div id="clist"></div>`; brRows();
}
// What the filters show, in words, under the search field when any is set.
function filterLine() {
  const L = BR.lesson === 'all' ? 'All lessons' : BR.lesson === 'deck' ? 'My deck' : isCustom(+BR.lesson) ? lessonName(+BR.lesson) : lessonShort(+BR.lesson);
  const T = { all: '', v: 'vocabulary', x: 'come across', c: 'verb tables', f: 'verb forms' }[BR.type] || '', St = BR.status === 'all' ? '' : BR.status === 'susp' ? 'suspended' : ((STATUS.find(x => x[0] === BR.status) || [])[1] || '').toLowerCase();
  return [L, T, St, (SORTS.find(x => x[0] === BR.sort) || SORTS[0])[1].toLowerCase()].filter(Boolean).join(' · ');
}
const filterHtml = () => `${sheetHead('Show and sort', 'Done')}
  <div class="mod">Show</div><div class="fgrid">${selH('brL', BR.lesson, [['deck', 'My deck'], ['all', 'All lessons'], ...customDecks().filter(d => byL[d.id]).map(d => [d.id, d.name]), ...LESSONS().filter(n => !isCustom(n)).map(n => [n, lessonShort(n) + ' ' + lessonName(n)])], 'Lesson')}${selH('brT', BR.type, [['all', 'All types'], ['v', 'Vocabulary'], ['x', 'Come across'], ['c', 'Verb tables'], ['f', 'Verb forms']], 'Card type')}${selH('brS', BR.status, [...STATUS, ['susp', 'Suspended']].map(s => [s[0], s[0] === 'all' ? 'Any status' : s[1]]), 'Status')}</div>
  <div class="legend" style="margin:10px 2px 0"><span><i style="background:color-mix(in srgb,var(--ink) 22%,transparent)"></i>New</span><span><i style="background:var(--learn)"></i>Learning</span><span><i style="background:var(--young)"></i>Short interval</span><span><i style="background:var(--good)"></i>Long interval</span><span><i class="dot prior"></i>Previously known</span></div>
  <div class="mod">Order</div><div class="grp">${SORTS.map(o => `<button class="row" data-act="brSort" data-v="${o[0]}" aria-pressed="${BR.sort === o[0]}"><span>${o[1]}</span>${BR.sort === o[0] ? ic('check') : ''}</button>`).join('')}</div>
  <div class="mod">These cards</div><div class="grp"><button class="row" data-act="brBulk"><i class="lead">${ic('more')}</i><span>Actions<small>Study, test, star, suspend, mark known, export</small></span>${ic('next')}</button></div>`;
export function filterSheet() { sheet(filterHtml(), () => renderCards()); }
export const filterUpd = () => { if ($('#spc #brL')) sheetUpdate(filterHtml()); };

// ----- one card
export const FLAGS = [['', ''], ['Red', '#e0564a'], ['Orange', '#e9953a'], ['Green', '#58b368'], ['Blue', '#4a90e0']];
export const aspName = a => a === 'both' ? 'both aspects' : a === 'pf' ? 'perfective' : 'imperfective';
export function verbTable(vb) {
  const fut = vb.a === 'pf' || plain(vb.i) === 'быть';      // быть has no present forms to list: буду … будут are its future
  return `<div class="cjh">${vb.a === 'both' ? 'Present / future' : fut ? 'Future' : 'Present'}</div><table class="cj" style="max-width:none">${vb.np.map((f, i) => `<tr><td>${PRON[i]}</td><td class="ru">${f ? ruH(f) : '—'}</td></tr>`).join('')}</table>${vb.pa.some(Boolean) ? `<div class="cjh">Past</div><div class="past ru">${['он', 'она́', 'оно́', 'они́'].map((p, i) => vb.pa[i] ? `<span style="opacity:.65;font-weight:500">${ruH(p)}</span> ${ruH(vb.pa[i])}` : '').filter(Boolean).join(' · ')}</div>` : ''}${vb.im && vb.im[0] ? `<div class="cjh">Command</div><div class="past ru">${ruH(vb.im[0])} · ${ruH(vb.im[1])}</div>` : ''}${vb.p && D.verbs[vb.p] ? `<div class="cjh">${vb.a === 'both' ? 'Aspect' : vb.a === 'pf' ? 'Imperfective' : 'Perfective'} partner</div><button class="vlink ru" style="margin-top:6px" data-act="card" data-id="c:${esc(vb.p)}">${ruH(D.verbs[vb.p].i)}</button>` : ''}${vb.n ? `<p class="note" style="margin:10px 0 0">${esc(vb.n)}</p>` : ''}`;
}
const CN = ['Nom.', 'Gen.', 'Dat.', 'Acc.', 'Inst.', 'Prep.'];
export function nounTable(d) { const [g, anim, flags, sg, pl] = d, note = [genderName(g), anim && 'animate', flags & 1 && 'does not decline', flags & 2 && 'singular only', flags & 4 && 'plural only'].filter(Boolean).join(' · '); return `<table class="decl"><tr><th></th><th>Singular</th><th>Plural</th></tr>${CN.map((n, i) => `<tr><td>${n}</td><td>${sg[i] ? ruH(sg[i]) : '—'}</td><td>${pl[i] ? ruH(pl[i]) : '—'}</td></tr>`).join('')}</table>${note ? `<p class="note" style="margin:8px 0 0">${note}</p>` : ''}`; }
// The accusative of the masculine and the plural follows animacy: like the nominative for things, like the genitive for people and animals.
// Both rows come from the nominative and genitive cells, whatever accusative the row itself holds. Long words get a smaller type, and from twelve letters the plural goes in a table of its own, so that nothing is cut off on a phone.
export function adjTable(d) {
  const [comp, sh, decl] = d, M = decl[0] || [], F = decl[1] || [], N = decl[2] || [], P = decl[3] || [], cols = [M, F, N, P];
  const long = Math.max(0, ...cols.flat().filter(Boolean).map(f => plain(f).length)), fs = long > 10 ? 13 : long > 8 ? 14 : 14.5, split = long >= 12;
  const td = (f, x = '') => `<td${x} style="font-size:${fs}px">${f ? ruH(f) : '—'}</td>`;
  const table = (cs, heads) => `<table class="decl"><tr><th></th>${heads.map(h => `<th>${h}</th>`).join('')}</tr>${CN.map((n, i) => i !== 3 ? `<tr><td>${n}</td>${cs.map(c => td(c[i])).join('')}</tr>`
    : `<tr><td>Acc. <small>inan.</small></td>${cs.map(c => c === M || c === P ? td(c[0]) : td(c === F ? F[3] : N[0], ' rowspan="2"')).join('')}</tr><tr><td>Acc. <small>anim.</small></td>${cs.filter(c => c === M || c === P).map(c => td(c[1])).join('')}</tr>`).join('')}</table>`;
  return (split ? table([M, F, N], ['M', 'F', 'N']) + `<div style="margin-top:10px">${table([P], ['Plural'])}</div>` : table(cols, ['M', 'F', 'N', 'Pl'])) + `<p class="note" style="margin:8px 0 0">Acc. inan.: for things, as the nominative. Acc. anim.: for people and animals, as the genitive.</p>${sh.some(Boolean) ? `<div class="cjh">Short forms</div><div class="past ru">${sh.filter(Boolean).map(ruH).join(' · ')}</div>` : ''}${comp ? `<div class="cjh">Comparative</div><div class="past ru">${ruH(comp)}</div>` : ''}`;
}
// The schedule in words: the state, when it comes back and on what date, then the memory figures.
export function cardInfo(id) {
  const s = ST.cards[id]; if (!s || !s.s) return 'New · not studied yet'; const now = Date.now(), dd = daysBetween(now, s.d), r = recallNow(id), day = new Date(s.d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const due = s.su ? '' : s.s === 2 ? (dd <= 0 ? 'due now' : 'due ' + day + ', in ' + plural(dd, 'day')) : 'next step ' + (s.d <= now ? 'now' : new Date(s.d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  return [SN[stat(id)], due, s.s === 2 && s.i && 'reviews ' + fmtDays(s.i) + ' apart', r != null && 'chance of recalling it now about ' + Math.round(r * 100) + '%', s.S ? 'memory stability ' + fmtDays(s.S) + ' · difficulty ' + (s.D || 0).toFixed(1) + ' of 10' : s.e && 'ease ' + s.e + '%', 'reviewed ' + plural(s.r || 0, 'time'), 'forgotten ' + plural(s.l || 0, 'time'), s.le && 'marked difficult'].filter(Boolean).join(' · ');
}
const GRADE = ['', 'Again', 'Hard', 'Good', 'Easy'], MODEN = { review: 'Review', cards: 'Flashcards', learn: 'Learn', write: 'Write', listen: 'Listen', test: 'Class test', match: 'Match', blitz: 'Blitz', auto: 'Hands-free' };
// Every answer the review log holds for one card, newest first.
async function history(id) {
  let rows = []; try { rows = (await readLog()).filter(r => r[1] === id); } catch (e) { }
  const el = $('#chist'); if (!el || el.dataset.id !== id || !rows.length) return;
  el.innerHTML = `<details style="margin-top:10px"><summary class="note" style="cursor:pointer">History · ${plural(rows.length, 'answer')}</summary><div class="grp" style="margin-top:8px">${rows.slice(-40).reverse().map(r => `<div class="row"><span>${new Date(r[0]).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · ${esc(MODEN[r[6]] || String(r[6] || '').replace(/^./, x => x.toUpperCase()))}<small>${GRADE[r[2]] || r[2]}${r[4] ? ' · next in ' + fmtDays(r[4]) : ''}</small></span></div>`).join('')}</div></details>`;
}
// A note typed just before a tap on the card is saved first, so that drawing the card again keeps it in the box.
function flushNote() { const t = $('#cnote'); if (!t || !t.dataset.id || !ST.cards) return; clearTimeout(t._t); const v = t.value.trim() || null; if ((ST.cards[t.dataset.id]?.no || null) !== v) patchCard(t.dataset.id, { no: v }); }
// The table a card shows follows its part of speech: an adjective that is also used as a noun (ру́сский) shows its adjective forms.
// A number shows none: the dictionary has no real numeral tables. Another word takes a noun row first, then an adjective row.
export function tableFor(c, dict) {
  if (c.t !== 'v' || !c.lem || !dict || c.pos === '#') return {};
  const n = dict.n[c.lem] || null, a = dict.a[c.lem] || null;
  return c.pos === 'a' ? (a ? { ad: a } : { nd: n }) : n ? { nd: n } : { ad: a };
}
let CARDMORE = false;      // the schedule fold stays as it was left, from card to card
export function markOpen(id) { OPEN = id || null; for (const r of document.querySelectorAll('#v-cards .crow')) r.classList.toggle('sel', !!id && r.dataset.id === id); }
// The reference travels with the displayed sentence, even when it
// came from an earlier lesson or a different word in the same drill.
function exampleSource(ex) {
  if (!ex) return '';
  const ref=ex[3];
  if (ref === null) return 'App example written for this meaning';
  if (typeof ref === 'string') return 'Matched to this meaning · Lesson translation · '+esc(ref);
  if (!Array.isArray(ref)) return 'Matched by word form';
  const [kind,n,key]=ref;
  if (kind==='entry') return 'App example attached to this entry';
  const source=kind==='phrase' ? 'Phrases · row ' : 'Sentence drill · ';
  return 'Matched by word form · Lesson '+esc(lessonLabel(n))+' · '+source+esc(key);
}
function sourceNote(c,ex,st) {
  if (c.custom || c.t!=='v' || c.o) return '';
  if (c.news) return '<p class="note">Supplement · app-authored news vocabulary</p>';
  const index=byL[c.n]?.indexOf(c) ?? -1;
  const group=c.k===2?'Additional list':c.k===1?'Sub-entry':'Course list';
  const example=exampleSource(ex);
  return `<details class="more"><summary>${group}${index>=0?' · row '+(index+1):''} · Source</summary>
    <p class="note">${example}${example?' · ':''}Course build ${esc(D.built)}. List numbers refer to the app. Examples are supplementary practice.</p>
    ${c.n===101 && c.id.includes('вид на жительство')?'<p class="note">This entry occurs twice in the list. Both rows are retained for comparison with the book.</p>':''}
    <label>My textbook reference<input class="inp" id="courseRef" maxlength="180" data-id="${esc(c.id)}" value="${esc(st.ref||'')}" placeholder="Book, edition, printed page, PDF page"></label>
    <p class="note">Saved with your progress, including backups and optional sync.</p>
    </details>`;
}
export async function openCard(id, keepScroll, o = {}) {      // o.dock: tapped in the Cards list, so on a wide screen it opens beside it
  const c = CARDS[id]; if (!c) return; flushNote(); const s = ST.cards[id] || {}, k = stat(id), y = keepScroll ? $('#sp').scrollTop : 0;
  const say = sayOf(c), native = !!audioFor(say);
  const needsExamples = c.t==='v' && !c.o && !c.custom && !sentencesReady();
  let waiting = needsExamples;
  const html = () => {
    const { nd, ad } = tableFor(c, DICT);
    const ex = hooks.exampleFor(c), verbs = c.t === 'v' ? (c.vs || []).filter(v => D.verbs[v]) : [];
    return `${sheetHead((c.custom || c.n === OR_N ? esc(lessonName(c.n)) : c.n >= THEM0 ? 'Thematic ' + (c.n - 100) : 'Lesson ' + c.n) + ' · ' + (c.news ? 'news word' : c.k === 2 ? 'come across' : c.t === 'v' ? posName(c.pos) : 'verb'))}
    <div class="panel" style="text-align:center;padding-top:22px"><div class="big ru" style="font-size:34px">${ruH(c.t === 'f' ? PRON[c.i] + ' ' + c.f : ruOf(c))}</div><div style="font:500 17px/1.35 var(--fb);color:var(--mute);margin-top:8px">${esc(c.en)}${c.t !== 'v' ? ' · ' + (c.vb.a === 'pf' ? 'perfective' : 'imperfective') : ''}</div>
     <div class="quick" style="justify-content:center;margin-top:14px"><button class="chip" data-act="say" data-say="${esc(say)}" data-force="1">${ic('speaker')}Listen</button><button class="chip" data-act="say" data-say="${esc(say)}" data-force="1" data-rate=".6">Slowly</button><button class="chip icon${s.st ? ' on' : ''}" data-act="cstar" data-id="${esc(id)}" aria-label="${s.st ? 'Starred' : 'Star'}" aria-pressed="${!!s.st}">${ic('star')}</button><button class="chip icon${s.fl ? ' on' : ''}" data-act="cflag" data-id="${esc(id)}" aria-label="${s.fl ? FLAGS[s.fl][0] + ' flag' : 'Flag'}" ${s.fl ? `style="background:${FLAGS[s.fl][1]};color:#fff"` : ''}>${ic('flag')}</button></div>
     <p class="note" style="margin-top:10px">${native && S.native ? 'Native recording available' : S.native && hasWordAudio(say) ? 'Synthetic course voice' : 'Uses the device voice'}${c.seen && c.seen.length ? ' · came up in ' + c.seen.map(lessonShort).join(', ') : ''}</p>${Object.hasOwn(CARD_NOTES, id) ? `<p class="note">${stH(CARD_NOTES[id])}</p>` : ''}</div>
    ${c.n === OR_N ? orCardInfo(c) : ''}
    ${c.t !== 'v' ? `<div class="mod">Forms</div><div class="panel">${verbTable(c.vb)}</div>` : ''}
    ${verbs.map(v => `<div class="mod"><span><span class="ru" style="text-transform:none;letter-spacing:0;font-size:15px">${ruH(D.verbs[v].i)}</span><span style="text-transform:none;letter-spacing:0;font-weight:500"> · ${aspName(D.verbs[v].a)}</span></span><button data-act="card" data-id="c:${esc(v)}">Open</button></div><div class="panel">${verbTable(D.verbs[v])}</div>`).join('')}
    ${nd ? `<div class="mod">Declension</div><div class="panel">${nounTable(nd)}</div>` : ''}${ad ? `<div class="mod">Forms</div><div class="panel" style="overflow-x:auto">${adjTable(ad)}</div>` : ''}
    ${ex || c.ex ? `<div class="mod">Example</div><div class="panel"><div class="ru" style="font:600 19px/1.35 var(--fr)">${ruH(ex ? ex[0] : c.ex)}</div><div style="color:var(--mute);margin-top:4px">${esc(ex ? ex[1] : c.exEn || '')}</div><button class="chip" style="margin-top:10px" data-act="say" data-say="${esc(ex ? ex[0] : c.ex)}" data-force="1">${ic('speaker')}Listen</button>
     ${!SES && !document.body.classList.contains('in-session') && contextGap(ex) ? `<button class="chip" style="margin-top:10px" data-act="practiceSkill" data-k="use" data-id="${esc(id)}">Fill in the blank</button>` : ''}</div>`
     : needsExamples ? `<p class="note" role="status">${waiting?'Loading examples…':`Example unavailable. <button class="chip" data-act="retryExample" data-id="${esc(id)}">Try again</button>`}</p>` : ''}
    ${c.custom ? `<div class="quick" style="margin-top:14px"><button class="chip" data-act="cedit" data-id="${esc(id)}">${ic('pencil')}Edit</button><button class="chip" data-act="cdel" data-id="${esc(id)}">${ic('trash')}Delete</button></div>` : ''}
    ${sourceNote(c,ex,s)}
    <div class="mod">My note</div><textarea class="inp" id="cnote" data-id="${esc(id)}" placeholder="A mnemonic, an example, anything that helps. It shows on the back of the card.">${esc(s.no || '')}</textarea>
    <details class="more"${CARDMORE ? ' open' : ''} data-sact="cmore"><summary><span><i class="dot ${k}" style="display:inline-block;margin-right:8px;vertical-align:0"></i>${SN[k] || 'New'}${s.su ? ' · suspended' : ''} · schedule and skills</span></summary>
    ${skillPanel(c)}<div class="mod">Schedule</div><p class="note" style="margin-top:0">${cardInfo(id)}</p><div id="chist" data-id="${esc(id)}"></div>
    <div class="quick" style="margin-top:12px"><button class="chip${s.su ? ' on' : ''}" data-act="csusp" data-id="${esc(id)}">${ic('noeye')}${s.su ? 'Suspended' : 'Suspend'}</button><button class="chip" data-act="cknown" data-id="${esc(id)}">${ic('check')}Mark known</button><button class="chip" data-act="cdue" data-id="${esc(id)}" data-d="0">${ic('clock')}Due today</button><button class="chip" data-act="cdue" data-id="${esc(id)}" data-d="7">+7 days</button><button class="chip" data-sact="creset" data-id="${esc(id)}">${ic('undo')}Reset</button>${s.le ? `<button class="chip" data-sact="cunleech" data-id="${esc(id)}">${ic('flag')}Not difficult</button>` : ''}</div></details>`;
  };
  // A card opened from another drawer (the search, a lesson, another card) goes on top of it; coming back draws this card afresh.
  if (keepScroll) sheetUpdate(html()); else sheet(html(), () => { OPEN = null; if (!SES) hooks.refresh(); }, { push: !o.dock && !$('#sheet').hidden, dock: o.dock, back: () => openCard(id, true) });
  if (keepScroll) $('#sp').scrollTop = y;
  if (isDocked()) { if (keepScroll && !SES) hooks.refresh(); markOpen(id); }      // beside the list: its dot follows a star or a reset, and the open card is marked in it
  history(id);
  if (needsExamples || (!DICT && c.lem)) {
    await Promise.all([needsExamples && prepSentences(), !DICT && c.lem && loadDict()]);
    waiting=false;
    const note=$('#cnote');
    if (note?.dataset.id!==id) return;
    const active=document.activeElement;
    const editing=active===note || active?.id==='courseRef';
    const pos=editing ? [active.selectionStart,active.selectionEnd] : null;
    const yy=$('#sp').scrollTop;
    flushNote();
    sheetUpdate(html());
    history(id);
    if (editing) {
      const field=$('#'+active.id);
      field.value=active.value;
      field.focus({preventScroll:true});
      field.setSelectionRange(...pos);
    }
    $('#sp').scrollTop=yy;
  }
}

// ----- your own cards
export function addCardSheet(edit) {
  const u = edit ? ST.custom.find(x => x.id === edit) : null, decks = customDecks();
  const ap = t => String(t || '').replace(/\u0301/g, "'");      // stress shown the way it is typed
  sheet(`${sheetHead(u ? 'Edit card' : 'Add your own cards')}
  <div class="mod">${u ? 'Card' : 'One card'}</div><input class="inp ru" id="acr" placeholder="Russian" aria-label="Russian" lang="ru" enterkeyhint="next" value="${esc(u ? ap(u.ru) : '')}" ${tinAttr}><p class="note" style="margin:6px 4px 0">Mark stress with an apostrophe after the stressed vowel: молоко'</p><input class="inp" id="ace" placeholder="English" aria-label="English" enterkeyhint="${u ? 'done' : 'enter'}" style="margin-top:8px" value="${esc(u ? u.en : '')}" ${tinAttr}>
  <input class="inp ru" id="acx" placeholder="Example sentence (optional)" aria-label="Example sentence" lang="ru" enterkeyhint="next" style="margin-top:8px" value="${esc(u ? ap(u.ex) : '')}" ${tinAttr}><input class="inp" id="acxe" placeholder="Its translation (optional)" aria-label="Translation of the example" style="margin-top:8px" value="${esc(u ? u.exEn || '' : '')}" ${tinAttr}>
  <div class="row" style="padding:10px 0"><span>Deck</span><select class="inp" id="acd" aria-label="Deck">${decks.map(d => `<option value="${d.id}"${u && (u.deck || CUSTOM0) === d.id ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}<option value="new">New deck…</option></select></div>
  ${u ? '<p class="note">Changing both the Russian word and its meaning restarts its review schedule. Your notes and star stay.</p>' : ''}
  <button class="btn p full" data-act="${u ? 'saveEdit' : 'addOne'}" ${u ? `data-id="${esc(u.id)}"` : ''}>${u ? 'Save' : 'Add card'}</button>
  ${u ? '' : `<div class="mod">Several at once</div><textarea class="inp" id="acb" placeholder="One per line: русский = english" aria-label="Several cards, one per line" ${tinAttr}></textarea><button class="btn s full" style="margin-top:10px" data-act="addBulk">Add all lines</button>
  <div class="mod">From a file</div><input type="file" id="acf" aria-label="File to import" accept=".txt,.tsv,.csv,text/plain,text/csv,text/tab-separated-values" class="inp" style="padding:10px"><button class="btn s full" style="margin-top:10px" data-sact="importFile">Import the file</button>
  <p class="note">Anki’s “Notes in Plain Text”, Quizlet exports and spreadsheet CSV files work: Russian and English in the first two columns, separated by a tab, comma, semicolon or “=”. Lines without Russian, such as a header row, are skipped. Matching personal cards are skipped. Your cards live in “My cards” unless you pick another deck.</p>`}`, () => hooks.refresh(), { push: !!u || sheetOpen() });      // editing from a card, or adding from another drawer, comes back to it
}
// An apostrophe after a vowel marks its stress; anywhere else it is a slip and goes.
const stressed = ru => ru.trim().replace(/([аеёиоуыэюяАЕЁИОУЫЭЮЯ])['’`]/g, '$1' + ACU).replace(/['’`]/g, '');
// A deck id no other device is likely to have made: decks made on a phone and on a tablet must not meet under one number when they sync.
export function newDeckId() { let id; do id = CUSTOM0 + 1 + Math.floor(Math.random() * 2e9); while (customDecks().some(d => d.id === id)); return id; }
// Only ask for a new deck after validating the first card or imported rows.
export function deckChoice() {
  const sel = $('#acd'), v = sel ? sel.value : String(CUSTOM0);
  if (v !== 'new') return +v;
  const name = (prompt('Name of the new deck') || '').trim();
  if (!name) return null;
  const same = customDecks().find(d => d.name.toLowerCase() === name.toLowerCase());
  if (same) { sel.value = String(same.id); return same.id; }
  const id = newDeckId();
  ST.decks.push({ id, name });
  save();
  const option = document.createElement('option');
  option.value = String(id); option.textContent = name;
  sel.insertBefore(option, sel.lastElementChild); sel.value = String(id);
  return id;
}
export function newCustom(ru, en, deck, ex, exEn) {
  ru = stressed(ru); en = en.trim(); if (!ru || !en) return null;
  const u = { id: 'u:' + uid(), ru, en, deck: deck || CUSTOM0 }; if (ex && ex.trim()) { u.ex = stressed(ex); if (exEn) u.exEn = exEn.trim(); }
  ST.custom.push(u); addCustom(u); if (!S.lessons.includes(u.deck)) S.lessons.push(u.deck); return u;
}
export function editCustom(id, ru, en, deck, ex, exEn) {
  const u = ST.custom.find(x => x.id === id); if (!u) return false; ru = stressed(ru); en = en.trim(); if (!ru || !en) return false;
  // Write a dated reset just as Reset on the card does. Deleting the
  // in-memory row alone resurrects yesterday's schedule on reload or sync.
  if (norm(ru) !== norm(u.ru) && en.toLowerCase() !== u.en.trim().toLowerCase()) resetCards([id]);
  removeCustom(id); Object.assign(u, { modified:Date.now(), ru, en, deck: deck || u.deck || CUSTOM0, ex: ex && ex.trim() ? stressed(ex) : undefined, exEn: exEn && exEn.trim() ? exEn.trim() : undefined }); addCustom(u); if (!S.lessons.includes(u.deck)) S.lessons.push(u.deck); save(); return true;
}
// Your own cards go with everything that points at them: their schedule, and their rows in the Mistake notebook and the word pairs.
export function deleteCustoms(ids) {
  const del = new Set(ids.filter(id => id.startsWith('u:')));
  if (!del.size) return;
  ST.del = [...new Set([...ST.del, ...del])];
  dropCustoms(del);
  save('both');
}
export const deleteCustom = id => deleteCustoms([id]);
// ----- lists of words from elsewhere
const SEPS = { tab: '\t', comma: ',', semicolon: ';', pipe: '|', space: ' ', colon: ':' }, ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»' };
// Anki's "Include HTML": tags out, line breaks as a slash, entities decoded.
function decodeNumber(entity, original) {
  const n = /^#x/i.test(entity) ? parseInt(entity.slice(2),16) : Number(entity.slice(1));
  return n > 0 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : original;
}
export const unhtml = s => s.replace(/<br\s*\/?>|<\/(?:div|p|li)>(?=.)/gi, ' / ').replace(/<[^>]*>/g, '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#' ? decodeNumber(e,m) : ENT[e.toLowerCase()] ?? m);
const HTML = /<\/?(?:b|i|u|em|strong|br|div|span|p|font|sup|sub|li|ul|ol)\b[^>]*>|&(?:nbsp|amp|lt|gt|quot|#\d+);/i;
// Rows of a delimited text. A field in quotes may hold the separator, a doubled quote and line breaks (RFC 4180).
export function splitRows(text, sep) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; continue; }
    if (ch === '"' && !f.trim()) { q = true; f = ''; } else if (ch === sep) { row.push(f); f = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; } else f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
// Cards from pasted lines or a file: [[russian, english], …]; .skipped counts the lines that had no Russian (a header row, a stray note).
// Anki's header lines (#separator, #html, #tags column and the like) are read, and the columns they name dropped.
export function parseLines(text) {
  text = String(text ?? '').replace(/^\uFEFF/, '');
  const head = {}, out = []; out.skipped = 0;
  text = text.replace(/^(?:[ \t]*#[^\n]*(?:\n|$))+/, m => { for (const l of m.split(/\r?\n/)) { const x = /^\s*#\s*([a-z ]+?)\s*:\s*(.*?)\s*$/i.exec(l); if (x) head[x[1].toLowerCase()] = x[2]; } return ''; });
  const html = /^true$/i.test(head.html || ''), clean = s => { s = String(s ?? ''); if (html || HTML.test(s)) s = unhtml(s); return s.replace(/\s*\n\s*/g, ' / ').replace(/\s+/g, ' ').trim(); };
  const add = (a, b) => { a = clean(a); b = clean(b); if (!/[а-яё]/i.test(a) && /[а-яё]/i.test(b)) [a, b] = [b, a]; if (a && b && /[а-яё]/i.test(a)) out.push([a, b]); else if (a || b) out.skipped++; };
  const lines = text.split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('#')), share = ch => lines.filter(l => l.includes(ch)).length / Math.max(1, lines.length);
  // Quizlet can put all its rows on one line, separated by semicolons.
  if (!head.separator && lines.length <= 2 && !text.includes('\t') && lines.some(l => { const p = l.split(';').filter(x => x.trim()); return p.length >= 2 && p.every(x => /[,=]/.test(x)); })) { const r = parseLines(lines.join(';').split(';').filter(x => x.trim()).join('\n')); r.skipped += out.skipped; return r; }
  let sep = SEPS[(head.separator || '').toLowerCase()] || (head.separator && head.separator.length === 1 ? head.separator : null);
  if (!sep) sep = share('\t') >= .5 ? '\t' : /^\s*"/m.test(text) ? (share(',') >= .5 ? ',' : share(';') >= .5 ? ';' : null) : null;
  if (sep) {
    const drop = new Set(['tags', 'guid', 'notetype', 'deck'].map(k => parseInt(head[k + ' column'], 10) - 1).filter(i => i >= 0));
    const rows = splitRows(text, sep).map(r => r.filter((_, i) => !drop.has(i))).filter(r => r.some(f => f.trim()) && !r[0].trim().startsWith('#'));
    const cnt = {}; for (const r of rows) cnt[r.length] = (cnt[r.length] || 0) + 1; const width = +Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    // A file whose rows have three or more columns has them on purpose (tags, notes): only the first two are the card. Odd longer rows of a comma file had commas in the English.
    for (const r of rows) add(r[0], width > 2 || r.length <= 2 ? r[1] : r.slice(1).join(sep === ',' ? ', ' : '; '));
    return out;
  }
  for (let line of lines) { line = line.trim(); let m = line.includes('\t') ? line.split('\t').filter(x => x.trim()) : [line]; for (const sp of [/\s+=\s+|=/, /\s+[–—]\s+|\s+-\s+/, /\s*;\s*/, /\s*,\s*/]) { if (m.length >= 2) break; const i = line.search(sp); if (i > 0) { const mm = sp.exec(line); m = [line.slice(0, i), line.slice(i + mm[0].length)]; } } if (m.length < 2) { out.skipped++; continue; } add(m[0].replace(/^"|"$/g, ''), m[1].replace(/^"|"$/g, '')); }
  return out;
}
// A file's text in whatever encoding it came in: UTF-8 first, UTF-16 by its mark, else the Windows Cyrillic code page that Excel uses in a Russian locale.
export async function readText(f) {
  const b = new Uint8Array(await f.arrayBuffer());
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b); if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { }
  try { return new TextDecoder('windows-1251').decode(b); } catch (e) { return new TextDecoder().decode(b); }
}
// The same card pasted twice or repeated inside one file should be added
// only once. Keep stress, case and ё because they can distinguish meanings.
export function freshRows(rows, existing = ST.custom) {
  const key = (ru,en) => JSON.stringify([stressed(ru).normalize('NFC'), en.trim().toLowerCase()]);
  const seen = new Set(existing.map(c => key(c.ru,c.en)));
  return rows.filter(([ru,en]) => {
    const id = key(ru,en);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
export function importRows(text) {
  const rows = parseLines(text), fresh = freshRows(rows);
  const dup = rows.length - fresh.length;
  if (!fresh.length) {
    toast(dup ? 'These cards are here already' : 'No cards found',
          dup ? plural(dup,'card') + ' skipped' : 'One card per line, Russian then English', 'info');
    sfx('err');
    return false;
  }
  const deck = deckChoice();
  if (deck == null) return false;
  let n = 0;
  for (const [ru,en] of fresh) if (newCustom(ru,en,deck)) n++;
  save();
  closeSheet();
  toast(plural(n,'card') + ' imported', 'In “' + lessonName(deck) + '”' +
        (dup ? ' · ' + dup + ' already here' : '') +
        (rows.skipped ? ' · ' + plural(rows.skipped,'line') + ' without Russian skipped' : ''), 'check');
  sfx('done');
  return true;
}
export function bulkSheet() {
  const cs = brList();
  if (!cs.length) {
    sheet(`${sheetHead('No matching cards')}<p class="note">Change the filters or edit your search to find cards.</p>
      <button class="btn p full" data-act="brFilter">Edit filters</button>`, () => renderCards());
    return;
  }
  const N = plural(cs.length, 'card'), own = cs.every(c => c.custom);
  const vocab = cs.filter(c => c.t === 'v').length, testable = cs.filter(c => c.t !== 'f').length;
  cardActions(cs, `${sheetHead(N + (cs.wide ? ' across all lessons' : ' shown'))}
  ${!testable ? '<p class="note">Study verb forms as flashcards. Tests use vocabulary and verb tables.</p>' : ''}
  <div class="grp" data-card-actions>
  <button class="row" data-act="bulk" data-b="study"><i class="lead">${ic('play')}</i><span>Study these now<small>${cs.length > 200 ? 'Opens the first 200 as flashcards' : 'Opens them as flashcards'}</small></span>${ic('next')}</button>
  ${testable ? `<button class="row" data-act="bulk" data-b="test"><i class="lead">${ic('clip')}</i><span>Test me on these<small>${plural(Math.min(testable, S.testN), 'question')}${testable < cs.length ? ' · excludes individual verb forms' : ''}</small></span>${ic('next')}</button>` : ''}
  <button class="row" data-act="bulk" data-b="known" data-confirm="${N} marked as known"><i class="lead">${ic('check')}</i><span>Mark all ${N} as known<small>Reviews are spread over the coming weeks</small></span>${ic('next')}</button>
  <button class="row" data-act="bulk" data-b="star"><i class="lead">${ic('star')}</i><span>Star all</span>${ic('next')}</button><button class="row" data-act="bulk" data-b="unstar"><i class="lead">${ic('star')}</i><span>Remove stars</span>${ic('next')}</button>
  <button class="row" data-act="bulk" data-b="susp"><i class="lead">${ic('noeye')}</i><span>Suspend all<small>Suspended cards never come up</small></span>${ic('next')}</button><button class="row" data-act="bulk" data-b="unsusp"><i class="lead">${ic('eye')}</i><span>Unsuspend all</span>${ic('next')}</button>
  ${vocab ? `<button class="row" data-act="bulk" data-b="export"><i class="lead">${ic('download')}</i><span>Export as text<small>${plural(vocab, 'vocabulary card')} · tab-separated for Anki or Quizlet</small></span>${ic('next')}</button>` : ''}
  <button class="row danger" data-act="bulk" data-b="reset" data-confirm="the schedules of ${N} are erased"><i class="lead">${ic('undo')}</i><span>Reset the progress of ${N}<small>They become new cards again, and their schedules are lost</small></span>${ic('next')}</button>
  ${own ? `<button class="row danger" data-sact="bulkDel" data-n="${cs.length}"><i class="lead">${ic('trash')}</i><span>Delete these ${N}<small>Your own cards only. They cannot be brought back</small></span>${ic('next')}</button>` : ''}</div>`, () => hooks.refresh());
}

Object.assign(SACT, {
  cardSection(el) {
    const next = el.dataset.v === 'vault';
    if (next === inVault) return;
    if (isDocked()) closeSheets();
    inVault = next;
    renderCards();
    window.scrollTo(0, 0);
    $('#v-cards [data-sact=cardSection].on').focus({preventScroll:true});
  },
  // A file is read in its own encoding, and a new deck is made only if the file held cards.
  async importFile(el) {
    const input = $('#acf'), f = input?.files[0];
    if (!f) { toast('Choose a file first', '', 'info'); return; }
    // Repeated clicks, leaving the form and picking a different file while
    // reading must not import the wrong deck or close a different sheet.
    el.disabled = true;
    try {
      const text = await readText(f);
      if (input === $('#acf') && !input.closest('.out') && f === input.files[0]) importRows(text);
    } catch {
      if (input === $('#acf')) { toast('Could not read that file', 'Try a text or CSV file', 'info'); sfx('err'); }
    } finally { el.disabled = false; }
  },
  cmore(el) { setTimeout(() => { CARDMORE = el.open; }, 0); },      // the schedule fold stays as it was left
  cunleech(el) { const id = el.dataset.id; patchCard(id, { le: 0 }); toast('No longer marked difficult', 'It comes back to the mark if it keeps slipping', 'check'); sfx('seg'); openCard(id, true); },      // 0, not null: the scheduler would copy an old mark back
  creset(el) { confirmTap(el, () => { const id = el.dataset.id; resetCards([id]); toast('Progress reset for this card', 'It is a new card again'); sfx('seg'); openCard(id, true); }); },
  bulkDel(el) {
    const cs = bulkCards(el);
    if (!cs.length || cs.length !== +el.dataset.n || !cs.every(c => c.custom)) return;
    confirmTap(el, () => {
      deleteCustoms(cs.map(c => c.id)); closeSheet();
      toast(plural(cs.length, 'card') + ' deleted', '', 'check'); sfx('seg'); hooks.refresh();
    });
  },
  deckRen(el) {
    const n = +el.dataset.n, d = ST.decks.find(x => x.id === n); if (!d) return; const name = (prompt('New name of the deck', d.name) || '').trim(); if (!name || name === d.name) return;
    if (customDecks().some(x => x.id !== n && x.name.toLowerCase() === name.toLowerCase())) { toast('Another deck has that name', '', 'info'); sfx('err'); return; }
    d.name = name; save(); closeSheet(); toast('Deck renamed', name, 'check'); hooks.refresh();
  },
  deckDel(el) { confirmTap(el, () => { const n = +el.dataset.n, ids = (byL[n] || []).map(c => c.id); deleteCustoms(ids); ST.decks = ST.decks.filter(x => x.id !== n); S.lessons = S.lessons.filter(x => x !== n); save('both'); closeSheet(); toast('Deck deleted', plural(ids.length, 'card') + ' removed', 'check'); hooks.refresh(); }); },
});
// Return moves through the add form: Russian, then English, then adds the card (the keyboard stays up for the next one).
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing) return; const id = e.target.id;
  if (id === 'acr' || id === 'acx') { e.preventDefault(); const nx = $(id === 'acr' ? '#ace' : '#acxe'); nx && nx.focus(); }
  else if (id === 'ace' || id === 'acxe') { e.preventDefault(); const b = $('#spc [data-act=addOne],#spc [data-act=saveEdit]'); b && b.click(); }
});
