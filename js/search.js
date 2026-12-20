// Search the whole course: cards and the forms of their words, lessons, grammar notes, example sentences and readings.
import { $, esc, ic, norm, plain, ruH, headword } from './util.js';
import { ST } from './store.js';
import { D, CARDS, loadGrammar, loadDict, loadSentences, reference, lessonLabel, lessonShort, lessonName, lessonRu, ALL_LESSONS, isCustom, THEM0, SRC, enForms, proForm } from './data.js';
import { labIndex } from './lab.js';
import { sheet, sheetHead, SACT } from './ui.js';
import { lessonHub } from './views.js';

// Query and text alike: no stress marks, ё as е, curly quotes straight, hyphens and other punctuation as spaces, one space between words.
export const skey = s => norm(s).replace(/[’‘ʼ`´]/g, "'").replace(/[^\p{L}\p{N}'\s]+/gu, ' ').replace(/(^|\s)'+|'+(?=\s|$)/g, '$1').replace(/\s+/g, ' ').trim();
// How well the words of a query match a text: every word must appear. A whole word counts most, the start of a word next; a word of one or two letters must start a word.
export function wordScore(key, words) {
  const k = ' ' + key + ' '; let sc = 0;
  for (const w of words) { if (k.includes(' ' + w + ' ')) sc += 3; else if (k.includes(' ' + w)) sc += 2; else if (w.length > 2 && key.includes(w)) sc += 1; else return 0; }
  return sc;
}
// A Latin query typed for Russian: the Russian keyboard layout pressed on an English one, or a transliteration.
const QW = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`", JC = 'йцукенгшщзхъфывапролджэячсмитьбюё';
export const fromLayout = q => [...q].map(ch => { const i = QW.indexOf(ch); return i < 0 ? ch : JC[i]; }).join('');
const TR = [['shch', 'щ'], ['sch', 'щ'], ['zh', 'ж'], ['kh', 'х'], ['ch', 'ч'], ['sh', 'ш'], ['ts', 'ц'], ['yu', 'ю'], ['ya', 'я'], ['yo', 'ё'], ['ye', 'е'], ['iy', 'ий'], ['yy', 'ый'], ['a', 'а'], ['b', 'б'], ['v', 'в'], ['g', 'г'], ['d', 'д'], ['e', 'е'], ['z', 'з'], ['i', 'и'], ['j', 'й'], ['k', 'к'], ['l', 'л'], ['m', 'м'], ['n', 'н'], ['o', 'о'], ['p', 'п'], ['r', 'р'], ['s', 'с'], ['t', 'т'], ['u', 'у'], ['f', 'ф'], ['h', 'х'], ['c', 'ц'], ['w', 'в'], ['x', 'кс'], ['q', 'к'], ["'", 'ь']];
export function translit(q) { let out = '', i = 0; outer: while (i < q.length) { for (const [a, b] of TR) if (q.startsWith(a, i)) { out += b; i += a.length; continue outer; } out += q[i] === 'y' ? (/[аеёиоуыэюя]$/.test(out) ? 'й' : 'ы') : q[i]; i++; } return out; }

// ----- the index, built once per launch: dictionary forms and grammar first, the Texts files after
const CN = ['nom.', 'gen.', 'dat.', 'acc.', 'inst.', 'prep.'], GN = ['m.', 'f.', 'n.', 'pl.'], PN = ['я', 'ты', 'он / она', 'мы', 'вы', 'они'], PA = ['past m.', 'past f.', 'past n.', 'past pl.'];
const isRu = x => typeof x === 'string' && /[а-яё]/i.test(x);
// Every form of a word with what it is: [form, label]. Only the Russian strings of a dictionary row; its gender letter and flags are not text.
export function formsOf(c, dict) {
  const out = [], add = (f, l) => { if (!isRu(f)) return; for (const p of plain(f).split(/\s*[,/]\s*/)) { const k = skey(p); if (!k) continue; const o = out.find(x => x[0] === k); if (o) { if (!o[1].includes(l)) o[1] += ', ' + l; } else out.push([k, l]); } };
  if (c.t === 'c' && c.vb) { c.vb.np.forEach((f, i) => add(f, PN[i] + ', ' + (c.inf === 'быть' || c.vb.a === 'pf' ? 'future' : 'present'))); (c.vb.pa || []).forEach((f, i) => add(f, PA[i])); return out; }
  const n = c.lem && dict.n[c.lem], a = c.lem && dict.a[c.lem];
  if (n && c.pos !== 'a') { n[3].forEach((f, i) => add(f, CN[i] + ' sg.')); n[4].forEach((f, i) => add(f, CN[i] + ' pl.')); }
  if (a && (c.pos === 'a' || !n)) { (a[2] || []).forEach((col, g) => (col || []).forEach((f, i) => add(f, GN[g] + ' ' + CN[i]))); (a[1] || []).forEach(f => add(f, 'short form')); add(a[0], 'comparative'); }
  return out;
}
// Keep successful parts across retries, including the parsed Texts rows.
// File order, not download order, breaks ties when ranking search results.
const sections = new Map();
let loading, idx = null;
async function collect() {
  const [g, dict, sentences] = await Promise.all([loadGrammar(), loadDict(), loadSentences()]);
  const texts = [], grammar = [], forms = new Map();
  let start = performance.now();
  for (const c of Object.values(CARDS)) {
    if (c.t === 'f') continue;
    const f = formsOf(c, dict);
    if (f.length) forms.set(c.id, f);
    if (performance.now() - start > 10) {
      await new Promise(r=>setTimeout(r,0));
      start = performance.now();
    }
  }
  for (const [n, x] of Object.entries(g.lessons || {})) grammar.push({ attr: 'data-act="grammar" data-n="' + (+n) + '"', title: x.title, body: x.body });
  for (const x of g.ref || []) grammar.push({ attr: 'data-act="gref" data-id="' + esc(x.id) + '"', title: x.title, body: x.body });
  for (const [n, rows] of Object.entries(sentences)) for (const [ru, en] of rows) texts.push({ ru: true, title: ru.replace(/[{}]/g, ''), body: en, en, n: +n, go: 'data-act="phrases" data-n="' + (+n) + '"', goLabel: 'All phrases of this lesson' });
  const lessons = ALL_LESSONS().filter(n => !isCustom(n) && D.lessons[n]).map(n => ({ n, title: (n >= THEM0 ? 'Thematic unit ' + (n - 100) : 'Lesson ' + n) + ' · ' + lessonName(n), body: lessonRu(n), extra: n >= THEM0 ? 'thematic unit ' + (n - 100) + ' t' + (n - 100) : 'lesson ' + n + ' l' + n + ' урок ' + n }));
  const keyed = a => { for (const x of a) x.key = skey(x.title + ' ' + x.body + ' ' + (x.extra || '')); return a; };
  keyed(grammar); keyed(lessons); keyed(texts);
  const missing = !grammar.length || !Object.keys(dict.n).length || !texts.length;
  const next = { forms, grammar, lessons, texts, missing, done: false };
  if (!idx) { idx = next; render(); }
  const index = await labIndex();
  if (!index.ok) next.missing = true;
  const files = ['s', 'q', 'p'].flatMap(kind => Object.keys(index[kind] || {}).map(k => kind + k));
  const keys = files.filter(f=>!sections.has(f));
  async function worker() {
    while (keys.length) {
      const f = keys.shift(), lab = [];
      try {
        const d = await reference('data/lab/' + f + '.json');
        if (!d?.items?.length) { next.missing = true; continue; }
        for (const item of d.items) {
          if (f[0] === 'p') lab.push({ pass: true, title: item.t, body: [item.te, ...item.ru.flat(), ...item.en.flat()].join(' '), attr: `data-act="labRead" data-f="${esc(f)}" data-id="${esc(item.id)}"` });
          else if (f[0] === 'q') lab.push({ pass: true, ru: true, title: item[2], body: item[3] + ' ' + item[4], en: item[3], ask: item[4], n: +d.n, go: `data-act="labGo" data-m="quick" data-n="${+d.n}" data-only="${esc(item[0])}"`, goLabel: 'Answer its question' });
          else lab.push({ ru: true, title: item[2].replace('{}', item[3] === '—' ? '' : item[3]), body: item[6], en: item[6], n: +d.n, go: `data-act="labGo" data-m="fill" data-n="${+d.n}" data-only="${esc(item[0])}"`, goLabel: 'Practise this sentence' });
        }
        sections.set(f,keyed(lab));
      } catch { next.missing = true; }
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));
  next.texts = texts.concat(files.flatMap(f => sections.get(f) || []));
  next.done = true;
  idx = next;
}
function buildIndex() {
  if (loading || (idx?.done && !idx.missing)) return;
  loading = collect().catch(() => {
    idx ??= { forms:new Map(), grammar:[], lessons:[], texts:[] };
    idx.done = idx.missing = true;
  }).finally(() => {
    loading = null;
    render();
  });
}
// ----- the sheet. Its state lives here, so it survives a card or a note opened on top of it and a second visit.
let Q = '', pages = {}, results = new Map(), timer;
const PREVIEW = 6, PAGE = 36;
const MK = 'style="background:color-mix(in srgb,var(--acc) 34%,transparent);color:inherit;border-radius:3px;padding:0 1px"';
const RX = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Text as HTML with the query's words marked; Russian keeps its stress marks the way the rest of the app shows them.
export function hl(text, words, ru) {
  text = String(text ?? ''); const pats = words.filter(w => w.length > 1 || words.length === 1).map(w => [...w].map(ch => (ch === 'е' ? '[её]' : RX(ch)) + '\u0301?').join(''));
  const parts = pats.length ? text.split(new RegExp('(' + pats.join('|') + ')', 'iu')) : [text];
  const h = parts.map((p, i) => { let x = esc(p); x = x.replace(/([а-яёА-ЯЁ])\u0301/g, '<span class="st">$1</span>').replace(/\u0301/g, ''); return i % 2 ? `<mark ${MK}>${x}</mark>` : x; }).join('');
  return ru ? '<span class="ruw">' + h + '</span>' : h;
}
// A short piece of a long text around the first word found.
export function snippet(body, words, ru) {
  const s = String(body ?? '').replace(/\s*\|\s*/g, ' · ').replace(/-{3,}|[{}*#]/g, '').replace(/\s+/g, ' ').replace(/^( · )+|( · )+$/g, '').trim();
  const map = []; for (let i = 0; i < s.length; i++) if (s[i] !== '\u0301') map.push(i);
  const low = norm(s).replace(/[’‘ʼ`´]/g, "'"), w = words.slice().sort((a, b) => b.length - a.length)[0] || '';
  const at = Math.max(0, low.indexOf(w)), from = Math.max(0, at - 40), a = map[from] ?? 0, b = map[from + 138] ?? s.length;
  return (from ? '…' : '') + hl(s.slice(a, b), words, ru) + (b < s.length ? '…' : '');
}
const keyOf = new WeakMap();
const cardKey = c => { let k = keyOf.get(c); if (k == null) { k = skey(c.ru + ' ' + c.en + (c.t !== 'v' && c.vb ? ' ' + [...c.vb.np, ...c.vb.pa].filter(Boolean).join(' ') : '') + (c.ex ? ' ' + c.ex + ' ' + (c.exEn || '') : '')); keyOf.set(c, k); } return k; };
// Cards whose words, verb forms, example or the learner's own note hold every word of the query; a dictionary form found says which form it is.
function findCards(words) {
  const out = [], one = words.length === 1 ? words[0] : null, alt = one ? enForms(one) : [], pro = one ? proForm(one) : null;      // books → book, нам → мы
  for (const c of Object.values(CARDS)) {
    if (c.t === 'f') continue; const no = ST.cards[c.id]?.no, key = cardKey(c) + (no ? ' ' + skey(no) : '');
    let sc = wordScore(key, words), form = null;
    if (!sc && idx && idx.forms.has(c.id)) { const fs = idx.forms.get(c.id); let ok = true; for (const w of words) { const f = fs.find(x => x[0] === w) || (w.length > 2 && fs.find(x => x[0].startsWith(w))); if (f) { if (f[0] === w && w === one) form = f; } else if (!wordScore(key, [w])) { ok = false; break; } } if (ok) sc = 1.5; }
    if (!sc && pro && skey(headword(c.ru)) === skey(pro[0])) { sc = 3; form = [one, pro[1]]; }
    if (!sc && alt.length) sc = Math.max(0, ...alt.map(a => wordScore(key, [a]))) * .8;
    if (!sc) continue; if (skey(c.ru).startsWith(words[0])) sc += 4;
    out.push({ c, sc, form });
  }
  return out.sort((a, b) => b.sc - a.sc);
}
const rank = (list, words) => list.map(x => [x, wordScore(x.key, words)]).filter(x => x[1]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
function groupsFor(words, q) {
  const cards = findCards(words), G = [['Cards', cards.filter(x => x.c.t !== 'c')], ['Conjugations', cards.filter(x => x.c.t === 'c')]];
  if (SRC.or) G.push(['Dictionary', SRC.or.find(q)]);      // Dictionary mode: its loaded words too (js/orus.js)
  if (idx) { const t = rank(idx.texts, words); G.push(['Lessons', rank(idx.lessons, words)], ['Grammar', rank(idx.grammar, words)], ['Examples', t.filter(x => !x.pass)], ['Reading', t.filter(x => x.pass)]); }
  return G;
}
const row = (attr, title, detail) => `<button class="row" ${attr}><span>${title}<small>${detail}</small></span>${ic('next')}</button>`;
function rowHtml(x, words, group, i) {
  if (group==='Dictionary') return row(`data-act="card" data-id="${esc(x.id)}"`, `<span class="ru">${hl(x.ru, words, true)}</span>`, snippet(x.alt, words));
  if (x.c) { const c = x.c; return row(`data-act="card" data-id="${esc(c.id)}"`, `<span class="ru">${ruH(c.ru)}</span>`, esc(lessonShort(c.n) + ' · ' + c.en) + (x.form ? ` · <b>${hl(x.form[0], words, true)}</b>: ${esc(x.form[1])}` : '')); }
  if (x.extra) return row(`data-sact="shub" data-n="${x.n}"`, hl(x.title, words), `<span class="ru">${esc(x.body)}</span>`);
  if (x.go) { return row(`data-sact="sprev" data-g="${group}" data-i="${i}"`, `<span class="ru">${hl(x.title, words, true)}</span>`, snippet(x.en || x.body, words) + (x.n ? ' · ' + esc(lessonShort(x.n)) : '')); }
  const ru = x.ru || x.pass || isRu(x.title); return row(x.attr, ru ? `<span class="ru">${hl(x.title, words, true)}</span>` : hl(x.title, words), snippet(x.body, words, x.pass));
}
const NAMES = { Cards: ['card', 'cards'], Conjugations: ['verb table', 'verb tables'], Dictionary: ['dictionary word', 'dictionary words'], Lessons: ['lesson', 'lessons'], Grammar: ['grammar note', 'grammar notes'], Examples: ['example', 'examples'], Reading: ['reading', 'readings'] };
function groupHtml(name) {
  const {list,words} = results.get(name);
  const size = list.length;
  // Keep a bounded number of DOM nodes even for one-letter searches.
  const page = Math.min(pages[name] || 0, Math.ceil(size/PAGE));
  const from = Math.max(0,page-1)*PAGE;
  const to = Math.min(size,from+(page ? PAGE : PREVIEW));
  const rows = list.slice(from,to).map((x,i)=>rowHtml(x,words,name,from+i)).join('');
  const button = (p,label) => `<button class="btn s sm" data-sact="sgrp" data-g="${name}" data-page="${p}">${label}</button>`;
  const range = page ? `${from+1}–${to} of ${size}` : size;
  let controls = '', jump = '';
  if (size>PREVIEW) {
    if (!page) {
      controls = button(1,`Show ${size<=PAGE?'all '+size:'more'} ${NAMES[name][1]}`);
    } else {
      if (page>1) controls += button(page-1,'Previous '+NAMES[name][1]);
      if (to<size) controls += button(page+1,'Next '+NAMES[name][1]);
      if (size>3*PAGE) {
        const pagesTotal = Math.ceil(size/PAGE);
        jump = `<form class="page-jump">
          <label>Page <input type="number" inputmode="numeric" class="inp" min="1" max="${pagesTotal}" required value="${page}" aria-label="${name} page"> of ${pagesTotal}</label>
          <button type="button" class="btn s sm" data-sact="sJump" aria-label="Go to selected ${NAMES[name][0]} page">Go</button>
        </form>`;
      }
      controls += button(0,'Fewer '+NAMES[name][1]);
    }
  }
  return `<div class="mod" role="heading" aria-level="3" tabindex="-1">${name} · ${range}</div>${jump}<div class="grp">${rows}</div>` +
    (controls ? `<div class="search-pages">${controls}</div>` : '');
}
function render() {
  const out = $('#searchHits'), status = $('#searchStatus'); if (!out) return;
  let words = skey(Q).split(' ').filter(Boolean), q = norm(Q).trim(), alt = '';
  const pending = !!loading || !idx?.done;
  const incomplete = !pending && idx?.missing;
  const retry = incomplete ? '<div class="note">Some course material is unavailable. Check your connection.</div><button class="btn s sm" data-sact="sRetry">Retry search</button>' : '';
  const focus = out.contains(document.activeElement) ? document.activeElement : null;
  results = new Map();
  if (!words.length) {
    out.innerHTML = '<p class="note">Search words and their forms, lessons, grammar, examples and readings. Stress marks are optional.</p>'+retry;
    if (status) status.textContent = incomplete ? 'Partial results' : '';
    return;
  }
  let G = groupsFor(words, q);
  if (!/[а-яё]/.test(words.join('')) && G.every(g => !g[1].length)) for (const t of [fromLayout(Q.toLowerCase()), translit(Q.toLowerCase())]) { const w2 = skey(t).split(' ').filter(Boolean); if (!/[а-яё]/.test(t)) continue; const g2 = groupsFor(w2, norm(t)); if (g2.some(g => g[1].length)) { G = g2; words = w2; alt = t; break; } }
  let html = alt ? `<p class="note">Nothing for “${esc(Q)}”. Showing results for <b class="ru">${esc(alt)}</b>.</p>` : '';
  for (const [name, list] of G) {
    if (!list.length) continue;
    results.set(name,{list,words});
    html += `<div data-results="${name}">${groupHtml(name)}</div>`;
  }
  const counts = [...results].map(([n,{list}])=>list.length+' '+NAMES[n][list.length===1?0:1]);
  const state = pending ? 'Checking course material…' : incomplete ? 'Partial results' : '';
  if (!counts.length && !pending) html += '<p class="note">No matches found. Check the spelling, or try the word’s dictionary form or its English.</p>';
  out.innerHTML = retry + html;
  if (status) status.textContent = [counts.join(', ') || (pending ? '' : 'No matches'),state].filter(Boolean).join(' · ');
  if (focus && !focus.isConnected) {
    const name = focus.closest('[data-results]')?.dataset.results;
    const group = name && out.querySelector(`[data-results="${name}"]`);
    const same = group && [...group.querySelectorAll('button,input')].find(el=>
      el.tagName===focus.tagName &&
      el.dataset.act===focus.dataset.act && el.dataset.sact===focus.dataset.sact &&
      el.dataset.page===focus.dataset.page && el.textContent===focus.textContent);
    (same || group?.querySelector('.mod') || $('#allSearch'))?.focus({preventScroll:true});
  }
}
function preview(x) {
  sheet(`${sheetHead(x.pass ? 'Quick read' : 'Example')}<div class="panel" style="padding-top:18px"><div class="ru" style="font:600 20px/1.4 var(--fr)">${ruH(x.title)}</div>${x.en ? `<div style="color:var(--mute);margin-top:6px">${esc(x.en)}</div>` : ''}${x.ask ? `<p class="note" style="margin-top:10px">Question: ${esc(x.ask)}</p>` : ''}
  <div class="quick" style="margin-top:12px"><button class="chip" data-act="say" data-say="${esc(x.title)}" data-force="1">${ic('speaker')}Listen</button></div><p class="note" style="margin-top:10px">${x.n ? esc(lessonShort(x.n) + ' · ' + lessonName(x.n)) : ''}</p></div>
  <button class="btn p full" style="margin-top:14px" ${x.go}>${esc(x.goLabel)}</button>`, null, { push: true });
}
export function openSearch() {
  sheet(sheetHead('Search the course') + `<div class="search">${ic('search')}<input class="inp" id="allSearch" type="search" placeholder="Russian or English" value="${esc(Q)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="Search the course"></div><p class="note" id="searchStatus" role="status" aria-live="polite" style="margin:6px 4px 0;min-height:1em"></p><div id="searchHits"></div>`, null, { back: render });      // back from a card or a note: draw the hits again, the index may have grown meanwhile
  const input = $('#allSearch'); input.focus(); if (Q) input.select();
  buildIndex();
  render();
}
// Handled here for the whole document, so the sheet keeps working after it comes back from the stack as markup.
document.addEventListener('input', e => { if (e.target.id !== 'allSearch') return; Q = e.target.value; pages = {}; clearTimeout(timer); timer = setTimeout(render, 85); });
document.addEventListener('keydown', e => {
  if (e.target.id === 'allSearch' && e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    clearTimeout(timer);
    render();
    e.target.blur();
  }
});
function setPage(el, page) {
  const group = el.closest('[data-results]');
  const name = group?.dataset.results;
  const r = results.get(name);
  if (!r || !Number.isInteger(page) || page<0 || page>Math.ceil(r.list.length/PAGE)) return;
  const expand = !pages[name] && page===1;
  pages[name] = page;
  group.innerHTML = groupHtml(name);
  const focus = expand ? group.querySelector('.grp').children[PREVIEW] : group.querySelector('.mod');
  focus?.focus({preventScroll:true});
  focus?.scrollIntoView({block:expand ? 'nearest' : 'start'});
}
document.addEventListener('submit', e => {
  if (!e.target.matches('#searchHits .page-jump')) return;
  e.preventDefault();
  setPage(e.target,e.target.querySelector('input').valueAsNumber);
});
Object.assign(SACT, {
  sRetry() {
    buildIndex();
    render();
    $('#allSearch')?.focus({preventScroll:true});
  },
  sJump(el) {
    if (el.form.reportValidity()) setPage(el,el.form.querySelector('input').valueAsNumber);
  },
  sgrp(el) { setPage(el,+el.dataset.page); },
  sprev(el) {
    const x = results.get(el.dataset.g)?.list[+el.dataset.i];
    if (x) preview(x);
  },
  shub(el) { lessonHub(+el.dataset.n, { push: true }); },
});
