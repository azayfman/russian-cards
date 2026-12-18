// The Cards screen: search and filter every card, open one to see everything about it, add your own.
import { $, $$, esc, ic, ruH, plain, norm, fmtDays, DAYMS, dstart, uid, ACU, daysBetween, plural } from './util.js';
import { ST, S, save } from './store.js';
import { D, CARDS, byL, byLx, deckCards, LESSONS, lessonName, lessonShort, lessonLabel, customDecks, isCustom, CUSTOM0, PRON, ruOf, sayOf, loadDict, DICT, addCustom, removeCustom, searchCards, posName, genderName, audioFor, THEM0 } from './data.js';
import { skillPanel } from './coach.js';
import { stat, matchStatus, STATUS, patchCard, markKnown, resetCards, reschedule, recallNow, isDue } from './srs.js';
import { sheet, sheetUpdate, closeSheet, toast, sheetHead, confirmTap } from './ui.js';
import { SES, hooks, tinAttr } from './session.js';
import { sfx, hap } from './audio.js';
import { prepSentences } from './drills.js';
import { OR_N } from './data.js';
import { orOn, orCards, orCardInfo } from './orus.js';

export const BR = { q: '', lesson: 'deck', status: 'all', type: 'all', sort: 'book', limit: 60 };
const SORTS = [['book', 'Textbook order'], ['az', 'А → Я'], ['due', 'Due soonest'], ['hard', 'Most lapses'], ['recall', 'Weakest recall'], ['new', 'Recently studied']];
export function brList() {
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
export const crow = c => { const s = ST.cards[c.id]; return `<button class="crow" data-act="card" data-id="${esc(c.id)}"><i class="dot ${stat(c.id)}"></i><span><b class="ru">${ruH(c.ru)}</b><small>${esc(c.en)}</small></span><span class="tg">${s && s.st ? ic('star') : ''}${s && s.fl ? `<i style="width:8px;height:8px;border-radius:50%;background:${FLAGS[s.fl][1]}"></i>` : ''}${c.k === 2 ? 'seen ' : ''}${lessonShort(c.n)}</span></button>`; };
export function brRows() {
  let cs = brList(), wide = false; const el = $('#clist'); if (!el) return;
  if (!cs.length && BR.q.trim() && BR.lesson !== 'all') { const keep = BR.lesson; BR.lesson = 'all'; cs = brList(); BR.lesson = keep; wide = cs.length > 0; }
  $('#ccount').textContent = plural(cs.length, 'card') + (wide ? ' · from all lessons' : '');
  el.innerHTML = cs.length ? `<div class="grp">${cs.slice(0, BR.limit).map(crow).join('')}</div>${cs.length > BR.limit ? `<button class="btn s full" style="margin-top:10px" data-act="brMore">Show more (${cs.length - BR.limit} left)</button>` : ''}`
    : `<div class="empty"><h2>No cards match</h2><p>Try a different lesson, filter or search.</p></div>`;
}
const selH = (id, v, opts) => `<select class="inp" id="${id}" aria-label="${id}">${opts.map(o => `<option value="${o[0]}"${String(v) === String(o[0]) ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
export function renderCards() {
  if (orOn()) return orCards();      // Dictionary mode lists its own words (js/orus.js)
  const el = $('#v-cards');
  el.innerHTML = `<div class="top"><h1 class="ru">Cards<small id="ccount"></small></h1><button class="ibtn" data-act="brBulk" aria-label="Actions for these cards">${ic('more')}</button><button class="ibtn on" data-act="addCard" aria-label="Add a card">${ic('plus')}</button></div>
  <div class="search">${ic('search')}<input class="inp" id="brq" type="search" placeholder="Search Russian, English or a verb form" value="${esc(BR.q)}" ${tinAttr}></div>
  <div class="filters">${selH('brL', BR.lesson, [['deck', 'My deck'], ['all', 'All lessons'], ...customDecks().filter(d => byL[d.id]).map(d => [d.id, d.name]), ...LESSONS().filter(n => !isCustom(n)).map(n => [n, lessonShort(n) + ' ' + lessonName(n)])])}${selH('brT', BR.type, [['all', 'All types'], ['v', 'Vocabulary'], ['x', 'Come across'], ['c', 'Verb tables'], ['f', 'Verb forms']])}${selH('brS', BR.status, [...STATUS, ['susp', 'Suspended']].map(s => [s[0], s[0] === 'all' ? 'Any status' : s[1]]))}</div>
  <div class="scroll" style="margin-bottom:10px">${SORTS.map(s => `<button class="chip${BR.sort === s[0] ? ' on' : ''}" data-act="brSort" data-v="${s[0]}">${s[1]}</button>`).join('')}</div>
  <div class="legend" style="margin:0 2px 10px"><span><i style="background:color-mix(in srgb,var(--ink) 22%,transparent)"></i>New</span><span><i style="background:var(--learn)"></i>Learning</span><span><i style="background:var(--young)"></i>Young</span><span><i style="background:var(--good)"></i>Mastered</span><span><i class="dot prior"></i>Previously known</span></div><div id="clist"></div>`; brRows();
}

// ----- one card
export const FLAGS = [['', ''], ['Red', '#e0564a'], ['Orange', '#e9953a'], ['Green', '#58b368'], ['Blue', '#4a90e0']];
export function verbTable(vb) {
  const fut = vb.a === 'pf';
  return `<div class="cjh">${fut ? 'Future' : 'Present'}</div><table class="cj" style="max-width:none">${vb.np.map((f, i) => `<tr><td>${PRON[i]}</td><td class="ru">${f ? ruH(f) : '—'}</td></tr>`).join('')}</table>${vb.pa.some(Boolean) ? `<div class="cjh">Past</div><div class="past ru">${['он', 'она́', 'оно́', 'они́'].map((p, i) => vb.pa[i] ? `<span style="opacity:.65;font-weight:500">${ruH(p)}</span> ${ruH(vb.pa[i])}` : '').filter(Boolean).join(' · ')}</div>` : ''}${vb.im && vb.im[0] ? `<div class="cjh">Command</div><div class="past ru">${ruH(vb.im[0])} · ${ruH(vb.im[1])}</div>` : ''}${vb.p && D.verbs[vb.p] ? `<div class="cjh">${vb.a === 'pf' ? 'Imperfective' : 'Perfective'} partner</div><button class="vlink ru" style="margin-top:6px" data-act="card" data-id="c:${esc(vb.p)}">${ruH(D.verbs[vb.p].i)}</button>` : ''}${vb.n ? `<p class="note" style="margin:10px 0 0">${esc(vb.n)}</p>` : ''}`;
}
const CN = ['Nom.', 'Gen.', 'Dat.', 'Acc.', 'Inst.', 'Prep.'];
function nounTable(d) { const [g, anim, flags, sg, pl] = d; return `<table class="decl"><tr><th></th><th>Singular</th><th>Plural</th></tr>${CN.map((n, i) => `<tr><td>${n}</td><td>${sg[i] ? ruH(sg[i]) : '—'}</td><td>${pl[i] ? ruH(pl[i]) : '—'}</td></tr>`).join('')}</table><p class="note" style="margin:8px 0 0">${genderName(g)}${anim ? ' · animate' : ''}${flags & 1 ? ' · does not decline' : ''}${flags & 2 ? ' · singular only' : ''}${flags & 4 ? ' · plural only' : ''}</p>`; }
function adjTable(d) { const [comp, sh, decl] = d; return `<table class="decl"><tr><th></th><th>M</th><th>F</th><th>N</th><th>Pl</th></tr>${CN.map((n, i) => `<tr><td>${n}</td>${decl.map(c => `<td style="font-size:14.5px">${c[i] ? ruH(c[i]) : '—'}</td>`).join('')}</tr>`).join('')}</table>${sh.some(Boolean) ? `<div class="cjh">Short forms</div><div class="past ru">${sh.filter(Boolean).map(ruH).join(' · ')}</div>` : ''}${comp ? `<div class="cjh">Comparative</div><div class="past ru">${ruH(comp)}</div>` : ''}`; }
function cardInfo(id) {
  const s = ST.cards[id]; if (!s || !s.s) return 'Not studied yet'; const now = Date.now(), dd = daysBetween(now, s.d), r = recallNow(id);
  const due = s.su ? 'Suspended' : s.s === 2 ? (dd <= 0 ? 'Due now' : 'Due in ' + fmtDays(dd)) : 'In learning';
  return `${stat(id)==='prior'?'Previously known · ':''}${due} · interval ${s.s === 2 ? fmtDays(s.i) : '—'}${r != null ? ' · recall now about ' + Math.round(r * 100) + '%' : ''}${s.S ? ' · stability ' + fmtDays(s.S) + ' · difficulty ' + (s.D || 0).toFixed(1) + '/10' : ' · ease ' + s.e + '%'} · ${plural(s.r, 'review')} · ${plural(s.l, 'lapse')}${s.le ? ' · leech' : ''}`;
}
export async function openCard(id, keepScroll) {
  const c = CARDS[id]; if (!c) return; const s = ST.cards[id] || {}, k = stat(id), y = keepScroll ? $('#sp').scrollTop : 0;
  const say = sayOf(c), native = !!audioFor(say);
  const html = () => {
    const nd = c.t === 'v' && c.lem && DICT ? DICT.n[c.lem] : null, ad = c.t === 'v' && c.lem && DICT && !nd ? DICT.a[c.lem] : null;
    const ex = hooks.exampleFor(c), verbs = c.t === 'v' ? (c.vs || []).filter(v => D.verbs[v]) : [];
    return `${sheetHead((c.custom || c.n === OR_N ? esc(lessonName(c.n)) : c.n >= THEM0 ? 'Thematic ' + (c.n - 100) : 'Lesson ' + c.n) + ' · ' + (c.k === 2 ? 'come across' : c.t === 'v' ? posName(c.pos) : 'verb'))}
    <div class="panel" style="text-align:center;padding-top:22px"><div class="big ru" style="font-size:34px">${ruH(c.t === 'f' ? PRON[c.i] + ' ' + c.f : ruOf(c))}</div><div style="font:500 17px/1.35 var(--fb);color:var(--mute);margin-top:8px">${esc(c.en)}${c.t !== 'v' ? ' · ' + (c.vb.a === 'pf' ? 'perfective' : 'imperfective') : ''}</div>
     <div class="quick" style="justify-content:center;margin-top:14px"><button class="chip" data-act="say" data-say="${esc(say)}" data-force="1">${ic('speaker')}Listen</button><button class="chip" data-act="say" data-say="${esc(say)}" data-force="1" data-rate=".6">Slowly</button>${native ? `<button class="chip" data-act="say" data-say="${esc(say)}" data-force="1" data-tts="1">Device voice</button>` : ''}</div>
     <p class="note" style="margin-top:10px">${native ? 'Recorded by a native speaker' : 'Spoken by the device voice'}${c.seen && c.seen.length ? ' · came up in ' + c.seen.map(lessonShort).join(', ') : ''}</p></div>
    ${c.n === OR_N ? orCardInfo(c) : ''}
    ${c.t !== 'v' ? `<div class="mod">Forms</div><div class="panel">${verbTable(c.vb)}</div>` : ''}
    ${verbs.map(v => `<div class="mod"><span class="ru" style="text-transform:none;letter-spacing:0;font-size:15px">${ruH(D.verbs[v].i)}</span><button data-act="card" data-id="c:${esc(v)}">Open</button></div><div class="panel">${verbTable(D.verbs[v])}</div>`).join('')}
    ${nd ? `<div class="mod">Declension</div><div class="panel">${nounTable(nd)}</div>` : ''}${ad ? `<div class="mod">Forms</div><div class="panel" style="overflow-x:auto">${adjTable(ad)}</div>` : ''}
    ${ex || c.ex ? `<div class="mod">Example</div><div class="panel"><div class="ru" style="font:600 19px/1.35 var(--fr)">${ruH(ex ? ex[0] : c.ex)}</div><div style="color:var(--mute);margin-top:4px">${esc(ex ? ex[1] : c.exEn || '')}</div><button class="chip" style="margin-top:10px" data-act="say" data-say="${esc(ex ? ex[0] : c.ex)}" data-force="1">${ic('speaker')}Listen</button></div>` : ''}
    ${skillPanel(c)}<div class="mod">Schedule</div><p class="note" style="margin-top:0"><i class="dot ${k}" style="display:inline-block;margin-right:7px;vertical-align:0"></i>${cardInfo(id)}</p>
    <div class="quick" style="margin-top:12px"><button class="chip${s.st ? ' on' : ''}" data-act="cstar" data-id="${esc(id)}">${ic('star')}${s.st ? 'Starred' : 'Star'}</button><button class="chip${s.fl ? ' on' : ''}" data-act="cflag" data-id="${esc(id)}" ${s.fl ? `style="background:${FLAGS[s.fl][1]};color:#fff"` : ''}>${ic('flag')}${s.fl ? FLAGS[s.fl][0] : 'Flag'}</button><button class="chip${s.su ? ' on' : ''}" data-act="csusp" data-id="${esc(id)}">${ic('noeye')}${s.su ? 'Suspended' : 'Suspend'}</button><button class="chip" data-act="cknown" data-id="${esc(id)}">${ic('check')}Mark known</button><button class="chip" data-act="cdue" data-id="${esc(id)}" data-d="0">${ic('clock')}Due today</button><button class="chip" data-act="cdue" data-id="${esc(id)}" data-d="7">+7 days</button><button class="chip" data-act="creset" data-id="${esc(id)}">${ic('undo')}Reset</button>${c.custom ? `<button class="chip" data-act="cedit" data-id="${esc(id)}">${ic('pencil')}Edit</button><button class="chip" data-act="cdel" data-id="${esc(id)}">${ic('trash')}Delete</button>` : ''}</div>
    <div class="mod">My note</div><textarea class="inp" id="cnote" data-id="${esc(id)}" placeholder="A mnemonic, an example, anything that helps. It shows on the back of the card.">${esc(s.no || '')}</textarea>`;
  };
  const push = !$('#sheet').hidden && !keepScroll && !$('#cnote');
  if (keepScroll) sheetUpdate(html()); else sheet(html(), () => { if (!SES) hooks.refresh(); }, { push, keep: !push && !$('#sheet').hidden });      // one card replacing another keeps the way back
  if (keepScroll) $('#sp').scrollTop = y;
  if (!DICT && c.lem) { await loadDict(); const n = $('#cnote'); if (n && n.dataset.id === id) { const yy = $('#sp').scrollTop; sheetUpdate(html()); $('#sp').scrollTop = yy; } }
}

// ----- your own cards
export function addCardSheet(edit) {
  const u = edit ? ST.custom.find(x => x.id === edit) : null, decks = customDecks();
  sheet(`${sheetHead(u ? 'Edit card' : 'Add your own cards')}
  <div class="mod">${u ? 'Card' : 'One card'}</div><input class="inp ru" id="acr" placeholder="Russian" lang="ru" value="${esc(u ? u.ru : '')}" ${tinAttr}><input class="inp" id="ace" placeholder="English" style="margin-top:8px" value="${esc(u ? u.en : '')}" ${tinAttr}>
  <input class="inp ru" id="acx" placeholder="Example sentence (optional)" lang="ru" style="margin-top:8px" value="${esc(u ? u.ex || '' : '')}" ${tinAttr}><input class="inp" id="acxe" placeholder="Its translation (optional)" style="margin-top:8px" value="${esc(u ? u.exEn || '' : '')}" ${tinAttr}>
  <div class="row" style="padding:10px 0"><span>Deck</span><select class="inp" id="acd">${decks.map(d => `<option value="${d.id}"${u && (u.deck || CUSTOM0) === d.id ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}<option value="new">New deck…</option></select></div>
  <button class="btn p full" data-act="${u ? 'saveEdit' : 'addOne'}" ${u ? `data-id="${esc(u.id)}"` : ''}>${u ? 'Save' : 'Add card'}</button>
  ${u ? '' : `<div class="mod">Several at once</div><textarea class="inp" id="acb" placeholder="One per line: русский = english" ${tinAttr}></textarea><button class="btn s full" style="margin-top:10px" data-act="addBulk">Add all lines</button>
  <div class="mod">From a file</div><input type="file" id="acf" accept=".txt,.tsv,.csv,text/plain,text/csv,text/tab-separated-values" class="inp" style="padding:10px"><button class="btn s full" style="margin-top:10px" data-act="addFile">Import the file</button>
  <p class="note">Files exported from Anki or Quizlet work: one card per line, Russian and English separated by a tab, comma, semicolon or “=”. To mark stress, type an apostrophe after the stressed vowel, like молоко'. Your cards live in “My cards” unless you pick another deck.</p>`}`, () => hooks.refresh());
}
const stressed = ru => ru.trim().replace(/([аеёиоуыэюяАЕЁИОУЫЭЮЯ])['’`]/g, '$1' + ACU);
export function deckChoice() {
  const sel = $('#acd'), v = sel ? sel.value : String(CUSTOM0); if (v !== 'new') return +v;
  const name = (prompt('Name of the new deck') || '').trim(); if (!name) return null; const id = Math.max(CUSTOM0, ...ST.decks.map(d => d.id)) + 1; ST.decks.push({ id, name }); save();
  const o = document.createElement('option'); o.value = String(id); o.textContent = name; sel.insertBefore(o, sel.lastElementChild); sel.value = String(id); return id;      // the next card goes to the same deck without asking again
}
export function newCustom(ru, en, deck, ex, exEn) {
  ru = stressed(ru); en = en.trim(); if (!ru || !en) return null;
  const u = { id: 'u:' + uid(), ru, en, deck: deck || CUSTOM0 }; if (ex && ex.trim()) { u.ex = stressed(ex); if (exEn) u.exEn = exEn.trim(); }
  ST.custom.push(u); addCustom(u); if (!S.lessons.includes(u.deck)) S.lessons.push(u.deck); return u;
}
export function editCustom(id, ru, en, deck, ex, exEn) {
  const u = ST.custom.find(x => x.id === id); if (!u) return false; ru = stressed(ru); en = en.trim(); if (!ru || !en) return false;
  removeCustom(id); Object.assign(u, { modified:Date.now(), ru, en, deck: deck || u.deck || CUSTOM0, ex: ex && ex.trim() ? stressed(ex) : undefined, exEn: exEn && exEn.trim() ? exEn.trim() : undefined }); addCustom(u); if (!S.lessons.includes(u.deck)) S.lessons.push(u.deck); save(); return true;
}
export function deleteCustom(id) { ST.custom = ST.custom.filter(u => u.id !== id); ST.del.push(id); removeCustom(id); delete ST.cards[id]; save('both'); }
export function parseLines(text) {
  const out = []; for (let line of text.split(/\r?\n/)) { line = line.trim(); if (!line || line.startsWith('#')) continue; let m = line.split('\t'); for (const sep of [/\s+=\s+|=/, /\s+[–—]\s+|\s+-\s+/, /\s*;\s*/, /\s*,\s*/]) { if (m.length >= 2) break; const i = line.search(sep); if (i > 0) { const mm = sep.exec(line); m = [line.slice(0, i), line.slice(i + mm[0].length)]; } } if (m.length < 2) continue; let a = m[0].replace(/^"|"$/g, '').trim(), b = m.slice(1).join('; ').replace(/^"|"$/g, '').trim(); if (!/[а-яё]/i.test(a) && /[а-яё]/i.test(b)) [a, b] = [b, a]; if (a && b) out.push([a, b]); }
  return out;
}
export function bulkSheet() {
  const cs = brList();
  sheet(`${sheetHead(cs.length + ' cards shown')}<div class="grp">
  <button class="row" data-act="bulk" data-b="study"><i class="lead">${ic('play')}</i><span>Study these now<small>Opens them as flashcards</small></span>${ic('next')}</button><button class="row" data-act="bulk" data-b="test"><i class="lead">${ic('clip')}</i><span>Test me on these</span>${ic('next')}</button>
  <button class="row" data-act="bulk" data-b="known" data-confirm="1"><i class="lead">${ic('check')}</i><span>Mark all as known<small>Reviews are spread over the coming weeks</small></span>${ic('next')}</button>
  <button class="row" data-act="bulk" data-b="star"><i class="lead">${ic('star')}</i><span>Star all</span>${ic('next')}</button><button class="row" data-act="bulk" data-b="unstar"><i class="lead">${ic('star')}</i><span>Remove stars</span>${ic('next')}</button>
  <button class="row" data-act="bulk" data-b="susp"><i class="lead">${ic('noeye')}</i><span>Suspend all<small>Suspended cards never come up</small></span>${ic('next')}</button><button class="row" data-act="bulk" data-b="unsusp"><i class="lead">${ic('eye')}</i><span>Unsuspend all</span>${ic('next')}</button>
  <button class="row" data-act="bulk" data-b="export"><i class="lead">${ic('download')}</i><span>Export as text<small>Tab-separated, ready for Anki or Quizlet</small></span>${ic('next')}</button>
  <button class="row danger" data-act="bulk" data-b="reset" data-confirm="1"><i class="lead">${ic('undo')}</i><span>Reset their progress<small>They become new cards again</small></span>${ic('next')}</button></div>`, () => hooks.refresh());
}
