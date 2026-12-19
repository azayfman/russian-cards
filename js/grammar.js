// Grammar notes: a tiny markup reader and the sheets that show a lesson's notes or the reference tables.
import { $, esc, ic, ruH } from './util.js';
import { META, save } from './store.js';
import { loadGrammar, lessonName, lessonLabel, D } from './data.js';
import { sheet, sheetHead, sheetOpen, toast } from './ui.js';

// Markup: "# Heading", "> русский | English" (example), "! tip", "- item", "| a | b |" table rows (first row is the header; "|! a | b |" marks one that holds Russian),
// *text* highlights; Russian inside {curly braces} is set in the Russian face with its stress marks.
const inline = s => String(s).split(/(\{[^}]+\})/).map(p => /^\{[^}]+\}$/.test(p) ? `<b class="ru" lang="ru">${ruH(p.slice(1, -1)).replace(/^<span class="ruw"[^>]*>/, '').replace(/<\/span>$/, '')}</b>` : esc(p)).join('').replace(/\*([^*]+)\*/g, '<span class="hl">$1</span>');      // ruH escapes the Russian itself: escaping it twice showed &amp;
export function renderMarkup(src) {
  const out = []; let list = null, table = null;
  const flush = () => { if (list) { out.push('<ul>' + list.map(x => `<li>${x}</li>`).join('') + '</ul>'); list = null; } if (table) { const head = table.head || !table[0].some(c => c.includes('{')) || table[0][0] === '' || table[0].every(c => /^[A-Za-z]/.test(c)),      /* a header row: no Russian, an empty corner cell, or every cell opening in English (Where? {где?}) */ h = head ? table[0] : null, rows = head ? table.slice(1) : table; out.push('<div class="tw"><table>' + (h ? '<tr>' + h.map(c => `<th>${inline(c)}</th>`).join('') + '</tr>' : '') + rows.map(r => '<tr>' + r.map(c => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</table></div>'); table = null; } };
  for (let line of String(src || '').split('\n')) {
    line = line.trim(); if (!line) { flush(); continue; }
    if (line.startsWith('|')) { if (list) flush(); const mark = line.startsWith('|!') && !table; (table ??= []).push(line.replace(/^\|!?|\|$/g, '').split('|').map(c => c.trim())); if (mark) table.head = true; continue; }
    if (line.startsWith('- ')) { if (table) flush(); (list ??= []).push(inline(line.slice(2))); continue; }
    flush();
    if (line.startsWith('# ')) out.push(`<h3>${inline(line.slice(2))}</h3>`);
    else if (line.startsWith('> ')) { const b = line.slice(2), i = b.search(/\s\|(\s|$)/), ru = (i < 0 ? b : b.slice(0, i)).trim(), en = i < 0 ? '' : b.slice(i + 2).trim();      /* the first " | " only; a bare trailing "|" is no translation */ out.push(`<div class="ex"><b>${ruH(ru)}</b>${en ? `<small>${esc(en)}</small>` : ''}<button class="chip" style="margin-top:7px;padding:5px 10px" data-act="say" data-say="${esc(ru)}" data-force="1">${ic('speaker')}</button></div>`); }
    else if (line.startsWith('! ')) out.push(`<div class="tip">${inline(line.slice(2))}</div>`);
    else out.push(`<p>${inline(line)}</p>`);
  }
  flush(); return out.join('');
}
function missing(G) {
  if (G.lessons && Object.keys(G.lessons).length) return false;
  toast('Grammar unavailable','Check the connection and try again.','info');
  return true;
}
export async function grammarSheet(n, current=()=>true) {
  const G = await loadGrammar();
  if (!current() || missing(G)) return;
  const g = G.lessons[n]; if (!g) return false;
  (META.tot.grammar ??= {})[n] = 1; save();
  sheet(`${sheetHead('Lesson ' + lessonLabel(n) + ' · grammar')}<div class="gr"><h3 style="margin-top:0">${esc(g.title || lessonName(n))}</h3>${renderMarkup(g.body)}</div><div class="frow" style="margin-top:18px"><button class="btn s" data-act="grammarIndex">All grammar</button><button class="btn p" data-act="closeSheet">Done</button></div>`, null, { push: true }); return true;
}
export async function refSheet(id, current=()=>true) {
  const G = await loadGrammar();
  if (!current() || missing(G)) return;
  const r = (G.ref || []).find(x => x.id === id); if (!r) return;
  (META.tot.grammar ??= {})['r:' + id] = 1; save();
  sheet(`${sheetHead(esc(r.title))}<div class="gr">${renderMarkup(r.body)}</div>`, null, { push: true });
}
export async function grammarIndex(current=()=>true) {
  const G = await loadGrammar();
  if (!current() || missing(G)) return;
  const ls = Object.keys(G.lessons || {}).map(Number).sort((a, b) => a - b);
  sheet(`${sheetHead('Grammar')}
  <p class="note lesson-source">These notes and tables are study aids written for this app.</p>
  ${(G.ref || []).length ? `<div class="mod">Reference tables</div><div class="grp">${G.ref.map(r => `<button class="row" data-act="gref" data-id="${esc(r.id)}"><i class="lead">${ic(r.icon || 'book')}</i><span>${esc(r.title)}<small>${esc(r.sub || '')}</small></span>${ic('next')}</button>`).join('')}</div>` : ''}
  <div class="mod">Lesson by lesson</div><div class="grp">${ls.map(n => `<button class="row" data-act="grammar" data-n="${n}"><i class="lead"><b style="font:700 14px var(--fb);color:inherit">${lessonLabel(n)}</b></i><span>${esc(G.lessons[n].title || lessonName(n))}<small>${esc(lessonName(n))}</small></span>${ic('next')}</button>`).join('') || '<div class="row"><span>Grammar notes are not loaded.</span></div>'}</div>`, null, { push: sheetOpen() });      // opened from a lesson's notes or a hub, closing it goes back there
}
