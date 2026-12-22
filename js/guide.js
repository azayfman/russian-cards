// The guided lesson: a walk through one lesson, part by part. Each part introduces a few words, checks them both ways and by ear,
// explains a grammar point, practices it, and then puts the words to use in sentences. What was missed comes back before the part
// ends. js/guide-plan.js decides what each part holds; the words, notes, drills and sentences are the course's own.
// Card schedules and sentence-drill records are not touched: this teaches, the cards review.
import { $, $$, esc, ic, ruH, stH, clamp, rnd, shuffle, plain, fmtSec, plural } from './util.js';
import { S, META, save, logDay } from './store.js';
import { D, DICT, REV, THEM0, CARD_NOTES, byL, hasVocab, lessonName, sayOf, posName, reference, loadDict, loadGrammar } from './data.js';
import { sfx, hap, speak, stopSpeak, noRuVoice, hasWordAudio } from './audio.js';
import { addXP, celebQ, streak, grantFreeze } from './game.js';
import { watchLayer, stressPressed, pendingStart, sheet, closeSheets, sheetOpen, sheetHead, toast, flash, confetti, pulse, sparkAt } from './ui.js';
import { hooks, showCeleb, PRAISE, alts, checkTyped, synOf } from './session.js';
import { prepSentences } from './drills.js';
import { renderMarkup } from './grammar.js';
import { explainChoice } from './form-names.js';
import { keypad } from './keyboard.js';
import { compile, check } from './trmatch.js';
import { sections, planParts, planSteps, tiles, tokens, saneGuide, wordsOf } from './guide-plan.js';

export const guideHooks = { refresh() { } };
let GS = null, root, body, foot;
const lname = n => n >= THEM0 ? 'Thematic unit ' + (n - 100) : 'Lesson ' + n;
const inEnglish = s => s.replace(/[{}]/g, '');
const guided = n => hasVocab(n) && !REV(n) && n < 900;
const lessonFor = n => guided(n) ? n : (REV(n) || []).find(k => guided(k) && !allDone(k)) || (REV(n) || []).find(guided) || 0;

// ----- saved places (part of META, so backups and Sync carry them)
const book = () => META.guide ??= {};
const placeOf = n => saneGuide({ [n]: book()[n] })[n] || { d: {}, w: [], at: 0 };
function keep(n, g) { g.at = Date.now(); book()[n] = g; save(); }
const allDone = n => !!LESSONS.get(n) && Object.keys(placeOf(n).d).length > LESSONS.get(n).parts.length;

// ----- a lesson's material
const LESSONS = new Map();
async function lesson(n) {
  if (LESSONS.has(n)) return LESSONS.get(n);
  const [lab, tr, G] = await Promise.all([reference(`data/lab/s${n}.json`), reference(`data/tr/t${n}.json`), loadGrammar(), loadDict().catch(() => { }), prepSentences().catch(() => { })]);
  if (!Array.isArray(lab?.items) || !Array.isArray(tr?.items) || !G.lessons || !Object.keys(G.lessons).length) return null;
  const words = byL[n], notes = sections(G.lessons[n]?.body), parts = planParts(n, words.length, lab, tr, notes);
  const L = { n, lab, tr, words, notes, parts }; LESSONS.set(n, L); return L;
}
const typable = L => w => { const t = plain(L.words[w].ru); return !/…|\?|!/.test(t) && t.replace(/\([^)]*\)/g, '').trim().length <= 24; };
function partName(L, k) {
  if (k >= L.parts.length) return 'Put it all together';
  const p = L.parts[k]; if (p.more) return 'More words, same rules';
  const s = p.secs.find(i => i >= 0); return inEnglish(s === undefined ? p.secs.length && L.n === 28 ? 'Prefixes of motion' : p.secs.length && L.n === 34 ? 'Participles' : L.lab.tags[p.tags[0]][1] : L.notes[s + 1].h);
}
const nextPart = (L, g) => { for (let k = 0; k <= L.parts.length; k++) if (!g.d[k]) return k; return 0; };

// ----- where it is offered
export function guideCard(n = S.cur, where = '') {      // the Study and Course screens
  n = lessonFor(n); if (!n) return ''; const g = placeOf(n), done = Object.keys(g.d).length;
  const line = g.now ? `Carry on with part ${g.now.p + 1}` : done ? `${plural(done, 'part')} done` : 'Learn its words and grammar, one short part at a time';
  return `<button class="panel deckrow gdcard" data-act="guide" data-n="${n}"${where}><i class="lead">${ic('book')}</i><div><b>Guided lesson</b><small>${lname(n)} · ${esc(lessonName(n))}<br>${line}</small></div>${ic('next')}</button>`;
}
export const guideButton = n => guided(n) ? `<button class="btn p full" style="margin-top:14px" data-act="guide" data-n="${n}">${ic('book')}Guided lesson</button>` : '';

async function outline0(current, n) {
  const L = await lesson(n); if (!current()) return;
  if (!L) { toast('Couldn’t load the lesson', 'Check the connection and try again', 'info'); sfx('err'); return; }
  const g = placeOf(n), go = g.now && g.now.p <= L.parts.length ? g.now.p : nextPart(L, g), total = L.parts.length + 1, done = Object.keys(g.d).filter(k => +k < total).length;
  const row = (k, sub) => { const r = g.d[k]; return `<button class="row gdrow${k === go ? ' on' : ''}" data-act="guideGo" data-n="${n}" data-k="${k}"><i class="lead">${r ? ic('check') : `<b>${k + 1}</b>`}</i><span>${esc(partName(L, k))}<small>${sub}</small></span>${r ? `<b>${r[1] ? Math.round(r[0] / r[1] * 100) + '%' : ''}</b>` : g.now?.p === k ? '<b>open</b>' : ic('next')}</button>`; };
  sheet(`<div id="gdlist">${sheetHead('Guided lesson', '')}<div class="lhero"><h2>${esc(lessonName(n))}</h2><p class="note">${lname(n)} · ${plural(L.words.length, 'word')} and ${plural(L.lab.tags.length, 'grammar point')} in ${total} short parts. Meet the words, see how the grammar works, then use both.</p>
   <div class="bar" role="img" aria-label="${done} of ${total} parts done"><i style="width:${done / total * 100}%"></i></div>
   <button class="btn p full" style="margin-top:14px" data-act="guideGo" data-n="${n}" data-k="${go}">${ic('play', 'fill')}${g.now?.p === go ? 'Carry on with' : g.d[go] ? 'Repeat' : 'Start'} part ${go + 1}</button></div>
   <div class="mod">Parts</div><div class="grp">${L.parts.map((p, k) => row(k, `<span class="ru">${p.words.slice(0, 4).map(w => ruH(headOf(L.words[w]))).join(', ')}</span>${p.words.length > 4 ? ` and ${p.words.length - 4} more` : ''}`)).join('')}${row(L.parts.length, 'Words and rules of the whole lesson, mixed')}</div></div>`, () => guideHooks.refresh(), { push: sheetOpen() });
}
const headOf = c => c.ru.replace(/\s*\([^)]*\)/g, '').trim();

// ----- the screen
function ui() {
  if (root) return; root = document.createElement('div'); root.id = 'gds'; root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Guided lesson');
  root.innerHTML = `<div class="sh"><button class="ibtn ghost" data-act="guideQuit" aria-label="Close">${ic('x')}</button><div class="sbar"><i id="gdprog"></i></div><span class="scount" id="gdcount"></span><button class="ibtn stbtn" data-act="labStress" id="gdStress" aria-label="слово · Stress marks" aria-pressed="true"><span lang="ru">сл<b>о</b>во</span></button></div><div class="sbody" id="gdbody"></div><div class="sfoot" id="gdfoot"></div>`;
  $('#sheet').before(root); body = $('#gdbody'); foot = $('#gdfoot'); watchLayer(root);
}
// Sized to what the keyboard leaves free, so the answer field and its buttons stay above it.
function fit() { const vv = window.visualViewport; if (!vv || !root) return; const s = root.style; if (!GS) { s.height = s.top = s.bottom = ''; return; } s.height = vv.height + 'px'; s.top = vv.offsetTop + 'px'; s.bottom = 'auto'; }
if (window.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); }

async function start0(current, n, k) {
  const L = await lesson(n); if (!current()) return;
  if (!L) { toast('Couldn’t load the lesson', 'Check the connection and try again', 'info'); sfx('err'); return; }
  k = clamp(k, 0, L.parts.length); const g = placeOf(n), steps = planSteps(n, L.parts, k, L.lab, L.tr, { typable: typable(L), missed: g.w }), c = g.now, on = c && c.p === k && c.l === steps.length && c.i < steps.length + c.m.length && c.m.every(i => i < steps.length);
  closeSheets(); ui(); stopSpeak();
  GS = { n, k, L, steps, i: on ? c.i : 0, m: on ? c.m.slice() : [], r: on ? c.r : 0, t: on ? c.t : 0, combo: 0, xp: 0, t0: Date.now(), last: Date.now(), fin: false };
  root.hidden = false; document.body.classList.add('in-session'); document.body.style.overflow = 'hidden'; stressPressed(); sfx('start'); fit(); show();
}
const { busy: guideBusy, wrap } = pendingStart(() => GS);
export { guideBusy };
const start = wrap(start0), outline = wrap(outline0);

function close() {
  const s = GS; if (!s) return; stopSpeak(); if (s.firstToday) { const n = streak(); n && celebQ.unshift({ streak: n, freeze: grantFreeze(n) }); }
  GS = null; root.hidden = true; fit(); document.body.classList.remove('in-session'); document.body.style.overflow = ''; body.innerHTML = foot.innerHTML = ''; guideHooks.refresh(); if (celebQ.length) setTimeout(showCeleb, 300);
}
// The place is kept after every step, so the part can be left at any time and picked up again.
function remember() { const s = GS, g = placeOf(s.n); g.now = { p: s.k, i: s.i, l: s.steps.length, m: s.m, r: s.r, t: s.t }; keep(s.n, g); }

const total = s => s.steps.length + s.m.length;
const stepAt = s => s.i < s.steps.length ? s.steps[s.i] : s.steps[s.m[s.i - s.steps.length]];
const LABEL = { meet: 'New word', mean: 'What does this mean?', word: 'How do you say it in Russian?', hear: 'Listen. What does it mean?', note: 'How it works', fill: 'Which form fits?', build: 'Build it in Russian', write: 'Type it in Russian', say: 'Now type the whole sentence' };
const sayBtn = (t, tts) => `<div class="cbtns"><button data-act="say" data-say="${esc(t)}" data-force="1"${tts ? ' data-tts="1"' : ''} aria-label="Listen">${ic('speaker')}</button></div>`;
const card = (q, inner) => `<div class="qcard gdq"><div class="qlabel">${LABEL[q.kind]}${q.again ? ' · once more' : ''}</div>${inner}</div>`;
const big = (t, en) => `<div class="q-main ${en ? 'en' : 'ru'}${t.length > (en ? 40 : 20) ? ' sm' : ''}">${en ? esc(t) : ruH(t)}</div>`;
const nextBtn = t => `<button class="btn p full" data-act="guideNext">${t || 'Continue'}</button>`;
const pickBtns = q => `<div class="opts${q.opts.every(o => o.length < 13) ? ' two' : ''}">${q.opts.map((o, i) => `<button class="opt${q.ru ? ' ru' : ''}" data-act="guidePick" data-i="${i}"><kbd>${i + 1}</kbd><span>${q.ru ? ruH(o) : esc(o)}</span></button>`).join('')}</div>`;

// Three wrong choices from the same lesson: the same kind of word first, never one that shares a meaning or a form with the answer.
function choices(s, c, ru) {
  const E = new Set(alts(c.en, false)), R = new Set(alts(c.ru, true)), t = x => ru ? x.ru : x.en, out = [t(c)];
  const fair = x => x !== c && !alts(x.en, false).some(a => E.has(a)) && !alts(x.ru, true).some(a => R.has(a)), pool = shuffle(s.L.words.filter(fair));
  for (const x of [...pool.filter(x => x.pos === c.pos), ...pool]) { if (out.length > 3) break; if (!out.includes(t(x))) out.push(t(x)); }
  return shuffle(out);
}
// A verb's present or future and past, a noun's note: what helps to use the word at once.
function formsOf(c) {
  const vs = (c.vs || []).map(v => D.verbs[v]).filter(Boolean).slice(0, 2);
  const lines = vs.map(v => [v.np && [0, 1, 5].map(i => v.np[i]).filter(Boolean).join(', '), v.a === 'pf' ? 'perfective' : v.a === 'impf' ? 'imperfective' : 'both aspects']).filter(x => x[0]);
  const note = CARD_NOTES[c.id]; return lines.map(([f, a]) => `<div class="gdforms"><span class="ru">${ruH(f)}</span><small>${a}</small></div>`).join('') + (note ? `<p class="gdnote">${stH(note)}</p>` : '');
}
function exampleOf(s, w) {
  const it = s.L.tr.items.filter(x => wordsOf(x, s.n).includes(w)).sort((a, b) => a[2].length - b[2].length)[0]; const ex = hooks.exampleFor(s.L.words[w]);
  return ex?.[0] && ex[1] ? ex : it ? [it[2], it[3]] : null;
}
const noteHtml = (s, p) => {
  const text = p.secs.map(i => (i < 0 ? '' : '# ' + s.L.notes[i + 1].h + '\n') + s.L.notes[i + 1].body).join('\n');
  const rules = p.tags.map(t => { const [, h, rule] = s.L.lab.tags[t]; return `<h3>${stH(h)}</h3><p>${stH(rule)}</p>`; }).join('');      // beside the lesson's own notes the drill rules mostly repeat, so they wait behind a tap
  return `<div class="panel gr gdgr">${text ? renderMarkup(text) + `<details><summary>The rules you will practice</summary>${rules}</details>` : rules}</div>`;
};

function show() {
  const s = GS; if (!s) return; stopSpeak(); if (s.i >= total(s)) return finish();
  const st = stepAt(s), q = s.q = { ...st, kind: st.k, again: s.i >= s.steps.length, done: false }, c = st.w === undefined ? null : s.L.words[st.w], it = st.it;
  if (q.kind === 'hear' && !hasWordAudio(sayOf(c)) && noRuVoice()) q.kind = 'word';
  $('#gdprog').style.width = s.i / total(s) * 100 + '%'; $('#gdcount').textContent = `${s.i + 1}/${total(s)}`;
  let html = '', f = '', say = '';
  if (q.kind === 'meet') {
    const ex = exampleOf(s, st.w); say = sayOf(c);
    html = card(q, `${big(c.ru)}${sayBtn(say)}<div class="gdmean">${esc(c.en)}</div><small class="gdpos">${posName(c.pos)}</small>${formsOf(c)}`) + (ex ? `<div class="panel gdex"><b class="ru">${ruH(ex[0])}</b><small>${esc(ex[1])}</small><button class="chip" data-act="say" data-say="${esc(ex[0])}" data-force="1">${ic('speaker')}Hear it in a sentence</button></div>` : '');
    f = nextBtn('Got it');
  } else if (q.kind === 'note') { html = `<div class="qlabel gdtop">${LABEL.note}</div>${noteHtml(s, s.L.parts[s.k])}`; f = nextBtn('Try it'); }
  else if (q.kind === 'mean' || q.kind === 'hear') { q.ans = c.en; q.opts = choices(s, c, false); say = sayOf(c); html = card(q, q.kind === 'hear' ? `<div class="gdear">${ic('ear')}</div>${sayBtn(say)}<div id="gdrev"></div>` : big(c.ru) + sayBtn(say)) + pickBtns(q); }
  else if (q.kind === 'word') { q.ru = true; q.ans = c.ru; q.opts = choices(s, c, true); html = card(q, big(c.en, true)) + pickBtns(q); }
  else if (q.kind === 'fill') { q.ru = true; q.ans = it[3]; q.opts = shuffle([it[3], ...shuffle(it[5]).slice(0, 3)]); html = card(q, `<div class="gdline ru" id="gdline">${gap(it, '')}</div><p class="gden">${esc(it[6])}</p>`) + pickBtns(q); }
  else if (q.kind === 'build') { q.tiles = tiles(it, s.L.tr, rnd); q.sel = []; html = card(q, `<div class="gdline">${esc(it[3])}</div>${it[7] ? `<p class="gden">${esc(it[7])}</p>` : ''}`) + `<div class="gdslot" id="gdslot" aria-label="Your sentence"></div><div class="gdtiles" id="gdtiles"></div>`; }
  else if (q.kind === 'write') html = card(q, big(c.en, true));
  else html = card(q, `<div class="gdline">${esc(it[3])}</div>${it[7] ? `<p class="gden">${esc(it[7])}</p>` : ''}`);
  if (q.kind === 'build' || q.kind === 'write' || q.kind === 'say') {
    const typed = q.kind !== 'build', pad = typed && S.kbd;
    f = `${typed ? `<textarea class="tin trin ru" id="gdin" data-cyrillic rows="1" maxlength="300" lang="ru" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" aria-label="Your answer in Russian" placeholder="По-русски"${pad ? ' readonly inputmode="none"' : ''}></textarea>${pad ? keypad('padText') : ''}` : ''}<div class="frow"><button class="btn s" data-act="guideSkip">I don’t know</button><button class="btn p" data-act="guideCheck">Check</button></div>`;
  }
  body.innerHTML = html + '<div id="gdfb" role="status" aria-live="polite"></div>'; foot.innerHTML = f; body.scrollTop = 0; if (q.kind === 'build') drawTiles();
  if (q.kind === 'write' || q.kind === 'say') { if (!S.kbd) try { $('#gdin').focus({ preventScroll: true }); } catch { } }
  if (say && (q.kind === 'hear' || S.autoSpeak)) speak(say, { force: q.kind === 'hear', automatic: true });
}
const gap = (it, w, cls = '') => { const [a, b = ''] = it[2].split('{}'); return `${a ? ruH(a) : ''}<span class="gdgap ${cls}">${w ? ruH(w) : '&nbsp;'}</span>${b ? ruH(b) : ''}`; };
function drawTiles() {
  const q = GS.q, b = i => `<button class="chip ru" data-act="guideTile" data-i="${i}"${q.done ? ' disabled' : ''}>${ruH(q.tiles[i])}</button>`;
  $('#gdslot').innerHTML = q.sel.map(b).join('') || '<small>Tap the words in order. Two do not belong.</small>'; $('#gdtiles').innerHTML = q.tiles.map((_, i) => q.sel.includes(i) ? '' : b(i)).join('');
}

// ----- answers
function tally(s, ok) {      // the day's goal, streak and XP, as any other practice
  const now = Date.now(), L = logDay(); if (L.n === 0) s.firstToday = true; L.n++; if (ok) L.c++; L.t += Math.min(60, Math.round((now - s.last) / 1000)); s.last = now;
  META.tot.n = (META.tot.n || 0) + 1; s.combo = ok ? s.combo + 1 : 0; if (ok) s.xp += addXP(6);
}
function answered(ok, o = {}) {
  const s = GS, q = s.q; q.done = true; q.ok = ok; q.at = s.i; tally(s, ok);
  if (!q.again) { s.t++; if (ok) s.r++; else s.m.push(s.i); }
  s.i++; remember();
  const c = q.w === undefined ? null : s.L.words[q.w], model = o.model || (c ? c.ru : q.it[2]), rule = q.kind === 'fill' ? s.L.lab.tags[q.t] : null;
  $('#gdfb').innerHTML = `<div class="res ${ok ? 'ok' : 'no'}" id="gdres"><b${ok ? ' class="ru"' : ''}>${ok ? ruH(PRAISE[rnd(PRAISE.length)]) : o.gaveUp ? 'Here it is' : 'Not quite'}</b>${!ok || o.show ? `<span class="ans ru">${ruH(model)}</span>` : ''}${c && (!ok || q.kind === 'hear') ? `<small>${q.kind === 'hear' && ok ? `<span class="ru">${ruH(c.ru)}</span> · ` : ''}${esc(c.en)}</small>` : ''}${o.why || ''}${o.you ? `<small>You wrote: <span class="ru">${esc(o.you)}</span></small>` : ''}</div>${rule && !ok ? `<div class="lrule"><b>${stH(rule[1])}</b>${stH(rule[2])}</div>` : ''}${!ok && o.you ? `<button class="chip gdover" data-act="guideOver">I was right</button>` : ''}`;
  foot.innerHTML = nextBtn(); sfx(ok ? 'good' : 'wrong', s.combo); hap(ok ? 'light' : 'bad'); pulse(ok ? .6 : -.9); flash(ok ? 'good' : 'bad'); if (ok && $('.gdq', body)) sparkAt($('.gdq', body), 10);
  if (!c && S.autoSpeak && !S.musicMode) setTimeout(() => { if (GS === s && s.q === q) speak(q.kind === 'fill' ? q.it[2].replace('{}', q.it[3]) : q.it[2], { tts: true, automatic: true }); }, 380);
  requestAnimationFrame(() => $('#gdres')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
}
function pick(i) {
  const s = GS, q = s?.q; if (!q || q.done || !q.opts || !(i in q.opts)) return; const val = q.opts[i], ok = val === q.ans;
  $$('.opt', body).forEach((b, j) => { b.disabled = true; b.classList.add(q.opts[j] === q.ans ? 'ok' : j === i ? 'no' : 'dim'); });
  let why = '';
  if (q.kind === 'fill') {
    $('#gdline').innerHTML = gap(q.it, q.ans, ok ? 'ok' : 'no'); const e = !ok && DICT && explainChoice({ picked: val, answer: q.ans, hint: q.it[4], sentence: q.it[2], tag: s.L.lab.tags[q.t][0] }, DICT, D.verbs);
    if (e) why = `<small>You picked <span class="ru">${ruH(val)}</span>: ${esc(e.picked)}.${e.need ? ` This sentence needs the ${esc(e.need)}.` : ''}</small>`;
  }
  answered(ok, { why, model: q.kind === 'fill' ? q.ans : undefined });
}
function submit(giveUp) {
  const s = GS, q = s?.q; if (!q || q.done || !['build', 'write', 'say'].includes(q.kind)) return;
  const inp = $('#gdin'), val = q.kind === 'build' ? q.sel.map(i => q.tiles[i]).join(' ') : inp.value.replace(/\s+/g, ' ').trim();
  if (!giveUp && !val) { if (inp && !S.kbd) inp.focus(); return; }
  let ok = false, show = true;
  if (!giveUp && q.kind === 'write') { const c = s.L.words[q.w]; ok = checkTyped(val, c.ru, true, false).ok || synOf(c).some(x => checkTyped(val, x.ru, true, true).ok); }
  else if (!giveUp) ok = check(compile('ru', q.it[2], q.it[4].filter(p => typeof p === 'string')), val, { typo: q.kind === 'say' && S.typo === 'all' }).ok;
  if (ok && q.kind === 'build' && plain(val).toLowerCase() === tokens(plain(q.it[2])).join(' ').toLowerCase()) show = false;
  q.val = val; answered(ok, { gaveUp: giveUp, show, you: !ok && !giveUp ? plain(val) : '' }); if (q.kind === 'build') drawTiles();
}

function finish() {
  const s = GS, L = s.L, g = placeOf(s.n), last = s.k >= L.parts.length, asked = new Set(s.steps.map(x => x.w).filter(w => w !== undefined)), missed = [...new Set(s.m.map(i => s.steps[i].w).filter(w => w !== undefined))];
  s.fin = true; s.q = null; g.d[s.k] = [s.r, s.t, Date.now()]; delete g.now; g.w = [...missed, ...g.w.filter(w => !asked.has(w))].slice(0, 60); keep(s.n, g);
  const acc = s.t ? Math.round(s.r / s.t * 100) : 100, nx = nextPart(L, g), over = !!g.d[nx], lines = s.m.map(i => s.steps[i]).filter((x, i, a) => x.it && a.findIndex(y => y.it === x.it) === i);
  $('#gdprog').style.width = '100%'; $('#gdcount').textContent = '';
  body.innerHTML = `<div class="gdend"><h2>${last ? 'Lesson walked through' : `Part ${s.k + 1} done`}</h2><p>${esc(partName(L, s.k))}</p><b class="gdpct">${acc}%</b><p class="note">${s.r} of ${s.t} right the first time · ${fmtSec((Date.now() - s.t0) / 1000)}${s.xp ? ` · +${s.xp} XP` : ''}</p></div>
   ${missed.length ? `<h2 class="sec"><span>Words to look at again</span></h2><div class="grp">${missed.map(w => { const c = L.words[w]; return `<button class="crow" data-act="card" data-id="${esc(c.id)}"><i class="dot"></i><span><b class="ru">${ruH(c.ru)}</b><small>${esc(c.en)}</small></span></button>`; }).join('')}</div>` : ''}
   ${lines.length ? `<h2 class="sec"><span>Sentences to look at again</span></h2><div class="grp">${lines.map(x => { const t = x.k === 'fill' ? x.it[2].replace('{}', x.it[3]) : x.it[2]; return `<button class="crow" data-act="say" data-say="${esc(t)}" data-force="1"><i class="dot"></i><span><b class="ru">${ruH(t)}</b><small>${esc(x.k === 'fill' ? x.it[6] : x.it[3])}</small></span><span class="tg">${ic('speaker')}</span></button>`; }).join('')}</div>` : ''}
   ${over ? `<p class="note">You have been through every part of ${lname(s.n)}. The cards and sentence drills will keep it fresh.</p>` : `<p class="note">Next: ${esc(partName(L, nx))}</p>`}`;
  foot.innerHTML = `<div class="frow"><button class="btn ${over ? 'p' : 's'}" data-act="guideQuit">Done</button>${over ? '' : `<button class="btn p" data-act="guideGo" data-n="${s.n}" data-k="${nx}">${ic('play', 'fill')}Part ${nx + 1}</button>`}</div>`;
  body.scrollTop = 0; sfx('done'); hap('ok'); if (acc >= 70) confetti(last ? 120 : 60);
}

export const GUIDE_ACT = {
  guide(el) { outline(+el.dataset.n); },
  guideGo(el) { const n = +el.dataset.n, k = +el.dataset.k; if (GS) { if (!GS.fin) return; const first = GS.firstToday; GS = null; return start(n, k).then(() => { if (GS && first) GS.firstToday = true; }); } start(n, k); },
  guideQuit() { close(); },
  guidePick(el) { pick(+el.dataset.i); },
  guideTile(el) { const q = GS?.q; if (!q || q.done || !q.tiles) return; const i = +el.dataset.i, at = q.sel.indexOf(i); at < 0 ? q.sel.push(i) : q.sel.splice(at, 1); drawTiles(); sfx('key'); hap(); $(`#gds [data-act=guideTile][data-i="${i}"]`)?.focus({ preventScroll: true }); },
  guideCheck() { submit(false); },
  guideSkip() { submit(true); },
  guideNext() { const s = GS, q = s?.q; if (!q) return; if (!q.done) { if (q.kind !== 'meet' && q.kind !== 'note') return; s.i++; s.last = Date.now(); remember(); } show(); },
  // A right answer the lists do not hold: the learner says so, and it counts.
  guideOver() {
    const s = GS, q = s?.q; if (!q || !q.done || q.ok || !q.val) return; q.ok = true; if (!q.again) { s.r++; s.m = s.m.filter(i => i !== q.at); } logDay().c++; remember(); sfx('good');
    $('#gdres').className = 'res ok'; $('#gdres b').textContent = 'Counted as right'; $('.gdover', body)?.remove(); $('#gdcount').textContent = `${Math.min(s.i, total(s))}/${total(s)}`;
  }
};
document.addEventListener('keydown', e => {
  const s = GS; if (!s || sheetOpen() || !$('#modal').hidden || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key;
  if (k === 'Escape') { e.preventDefault(); return close(); }
  if (k === 'Enter' && !e.repeat) {
    const b = e.target.closest?.('button'); if (b) return;
    if (e.target.id === 'gdin' && !s.q?.done) { e.preventDefault(); return submit(false); }
    if (s.q?.kind === 'build' && !s.q.done) return submit(false);
    e.preventDefault(); return s.fin ? undefined : GUIDE_ACT.guideNext();
  }
  if (S.keys && e.target.id !== 'gdin' && k >= '1' && k <= '4') pick(+k - 1);
});
export const guideTest = { state: () => GS, lesson, placeOf, start, typable, choices: (L, c, ru) => choices({ L }, c, ru) };
