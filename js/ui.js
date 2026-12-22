// Interface plumbing: sheets, dialogs, toasts, the theme, and the small controls that settings are built from.
import { $, $$, esc, ic, clamp } from './util.js';
import { S, setS, save } from './store.js';
import { sfx, hap, setThemePack, setThemeAmb, ambience, applySession } from './audio.js';
import { themeById, palette, available } from './themes.js';
import { setTheme as fxTheme, applyParams, fxResize, fxKick, tapRipple, burst, confetti, pulse, enableTilt, onFx, lightning as fxBolt } from './fx.js';
import { thunder } from './audio.js';

export const ROOT = document.documentElement;

// A download belongs to the action that requested it. Another activation,
// Escape or dismissing a drawer cancels opening a view from a late response.
// Keep cached content available for the learner's next request.
let action = 0;
let clearLoading;
export function cancelPending() {
  action++;
  clearLoading?.();
}
// Keep quick actions quiet. Announce a slow start only while it's current,
// and remove the notice immediately on cancellation, success or failure.
export function whileLoading(promise, message='Loading practice…') {
  clearLoading?.();
  let notice;
  const timer = setTimeout(() => {
    const host = $('#toasts');
    if (!host) return;
    notice = document.createElement('div');
    notice.className = 'toast loading';
    notice.textContent = message;
    host.append(notice);
  }, 350);
  const clear = clearLoading = () => {
    clearTimeout(timer);
    notice?.remove();
    if (clearLoading === clear) clearLoading = null;
  };
  return promise.finally(clear);
}
export function currentAction() {
  const id = action;
  return () => id === action;
}
export function pendingStart(isOpen) {
  let active;
  return {
    busy: () => !!(isOpen() || active?.()),
    wrap: fn => async (...args) => {
      if (isOpen() || active?.()) return;
      const current = active = currentAction();
      try { return await whileLoading(fn(current, ...args)); }
      finally { if (active === current) active = null; }
    }
  };
}
export const noMotion = () => S.focusMode || S.reduceMotion || matchMedia('(prefers-reduced-motion:reduce)').matches;

// ----- sheets (bottom drawers)
let sheetClose = null, sheetBack = null, sheetStack = [], sheetT = 0, lastFocus = null;
// The dialog takes its heading's name; the heading strip is a drag zone like the handle (no browser panning starts there).
const named = () => { const sp = $('#sp'), h = $('#spc h2'), hd = $('#spc .sph'); sp.setAttribute('aria-label', String(h && h.textContent || '').trim() || 'Panel'); if (hd) hd.style.touchAction = 'none'; };
// Track the triggering control across list redraws and nested drawers.
function bookmark(root) {
  const f = document.activeElement;
  if (!f || !root?.contains?.(f) || f === document.body) return null;
  const key = e => [e.id, e.tagName, e.dataset?.act, e.dataset?.sact, e.dataset?.g, e.dataset?.page, e.dataset?.k, e.dataset?.n, e.dataset?.id, e.dataset?.v, e.dataset?.i, e.dataset?.d, e.dataset?.b, e.dataset?.m, e.dataset?.q].join('|');
  const k = key(f), matches = () => [...root.querySelectorAll('button,select,textarea,input,[tabindex],a[href]')].filter(e => key(e) === k);
  const index = matches().indexOf(f);
  return () => {
    const el = f.isConnected ? f : matches()[index];
    if (el && !el.closest('[inert],[hidden]')) el.focus({ preventScroll: true });
  };
}
function refocus(f) {
  if (f) queueMicrotask(() => { layers(); f(); });
}
// On a wide screen (an iPad held sideways) a card opened from the Cards list stands in a pane beside the list (opts.dock):
// the list stays live, and the next card tapped replaces it. html.dock is the class wide.css lays it out by.
const wideMQ = typeof matchMedia === 'function' ? matchMedia('(min-width:1000px) and (min-height:600px)') : { matches: false, addEventListener() { } };
const dockable = () => wideMQ.matches && (document.documentElement.dataset || {}).tab === 'cards';
let docked = false;
export const isDocked = () => docked;
const setDock = on => { docked = on; const c = document.documentElement.classList; c && c.toggle('dock', on); };
export const WIDE = wideMQ;
// A wide screen lays a long screen out in two columns. secCols: from the first section heading on, each heading with what
// follows it is a block, and the blocks flow down two columns; a block holding achievements stays full width below them.
export function secCols(el) {
  if (!wideMQ.matches) return;
  const kids = [...el.children], i = kids.findIndex(k => k.matches('h2.sec')); if (i < 0) return;
  const cols = document.createElement('div'), tail = []; cols.className = 'wcols'; let b = null;
  for (const k of kids.slice(i)) {
    if (k.matches('h2.sec') || !b) { b = document.createElement('div'); b.className = 'wblk'; const n = k.nextElementSibling; if (n && n.matches('.ach')) tail.push(b); else cols.append(b); }
    b.append(k);
  }
  el.append(cols, ...tail);
}
// leadCols: the panels before the first section heading (after the first `skip`) on the left, the sections on the right.
export function leadCols(el, skip = 1) {
  if (!wideMQ.matches) return;
  const kids = [...el.children], i = kids.findIndex(k => k.matches('h2.sec')); if (i <= skip) return;
  const w = document.createElement('div'), c1 = document.createElement('div'), c2 = document.createElement('div'); w.className = 'lcols';
  c1.append(...kids.slice(skip, i)); c2.append(...kids.slice(i)); w.append(c1, c2); el.append(w);
}
// Preserve the actual controls (values, selection and event listeners)
// when stacking a drawer. opts.back may refresh its contents on return.
export function sheet(html, onClose, opts = {}) {
  const el = $('#sheet'), wasOpen = !el.hidden && !el.classList.contains('out'); clearTimeout(sheetT);      // a drawer that is still sliding shut must not take the new one with it
  if (!wasOpen) setDock(!!opts.dock && dockable());      // what opens inside a pane stays in it
  if (wasOpen && opts.push) {
    const root = $('#spc');
    for (const button of $$('[data-armed]',root)) button._unarm?.();
    for (const input of $$('input[type=password]',root)) input.value='';
    // Older embedded browsers without replaceChildren can restore markup.
    const content = root.replaceChildren ? Array.from(root.childNodes) : root.innerHTML;
    sheetStack.push({content, close:sheetClose, back:sheetBack, y:$('#sp').scrollTop, focus:bookmark(root)});
  }
  else if (!opts.keep) sheetStack = [];
  if (!wasOpen) lastFocus = bookmark(document.body);
  $('#spc').innerHTML = html; el.hidden = false; el.classList.remove('out'); $('#sp').inert = false; $('#sp').scrollTop = 0; $('#sp').style.transform = ''; sheetClose = onClose || null; sheetBack = opts.back || null;
  named(); try { $('#sp').focus({ preventScroll: true }); } catch (e) { }
  if (!wasOpen && !opts.silent) sfx('open');
}
// Bind actions to the cards named when the panel opened. A delayed search or
// dictionary download must never expand the scope of a confirmed change.
const bulkTargets = new WeakMap();
export function cardActions(cards, html, onClose) {
  sheet(html, onClose);
  const group = $('#spc [data-card-actions]');
  if (group) bulkTargets.set(group, cards);
}
export const bulkCards = el => bulkTargets.get(el.closest('[data-card-actions]')) || [];

export function sheetUpdate(html) {
  const sp = $('#sp'), root = $('#spc'), y = sp.scrollTop, focus = bookmark(root);
  root.innerHTML = html; sp.scrollTop = y; named(); focus?.();
}
export function closeSheet(silent) {
  const el = $('#sheet'); if (!sheetOpen()) return;
  const f = sheetClose; sheetClose = null;
  if (sheetStack.length) {
    const p = sheetStack.pop(), root = $('#spc');
    if (Array.isArray(p.content)) root.replaceChildren(...p.content);
    else root.innerHTML = p.content;
    sheetClose=p.close; sheetBack=p.back; $('#sp').scrollTop=p.y;
    f?.(); p.back?.(); named(); refocus(p.focus); sfx('close');
    window.dispatchEvent(new Event('rc-sheet-back'));
    return;
  }
  if (!silent) sfx('close');
  refocus(lastFocus); lastFocus = null;
  if (noMotion()) { el.hidden = true; $('#spc').innerHTML = ''; setDock(false); f && f(); return; }
  // Keep the backdrop until the drawer is gone to catch accidental taps.
  // Its controls and fields must stop accepting input straight away.
  $('#sp').inert = true;
  el.classList.add('out');
  clearTimeout(sheetT);
  sheetT = setTimeout(() => {
    el.hidden = true;
    el.classList.remove('out');
    $('#spc').innerHTML = '';
    setDock(false);
  }, 150);
  f && f();
}
export const sheetOpen = () => shown('#sheet');
export const dropSheetHandler = () => { sheetClose = null; };
// Leave every open drawer at once (before a session starts, or to look at the painting).
export function closeSheets() { sheetStack = []; sheetClose = null; sheetBack = null; closeSheet(true); }
// Leave every open drawer, but let each one below the top finish as Done would have (a session option restarts the round, say).
function closeAll() { const hs = sheetStack.map(p => p.close).reverse(); sheetStack = []; sheetBack = null; closeSheet(true); for (const f of hs) f && f(); }
// drag the sheet down to dismiss it
(function dragSheet() {
  const sp = $('#sp'); sp.tabIndex = -1; let x0 = 0, y0 = 0, dy = 0, drag = false, pid = null, t0 = 0, head = false;
  const grab = $('.grab', sp); if (grab) grab.style.touchAction = 'none';
  sp.addEventListener('pointerdown', e => { if (wideMQ.matches) return;      // a drawer at the side is not pulled down
    head = !!e.target.closest('.grab,.sph'); if (sp.scrollTop > 0 && !head) return; if (e.target.closest('input,textarea,select,.artview,.scroll,.icv')) return; x0 = e.clientX; y0 = e.clientY; dy = 0; drag = false; pid = e.pointerId; t0 = Date.now(); });
  sp.addEventListener('pointermove', e => { if (pid !== e.pointerId) return; dy = e.clientY - y0; if (!drag && dy > 12 && (head || sp.scrollTop <= 0)) { drag = true; sp.style.transition = 'none'; try { sp.setPointerCapture(e.pointerId); } catch (x) { } } if (drag) sp.style.transform = `translateY(${Math.max(0, dy)}px)`; });
  // A finger pulling a drawer down from its top would otherwise become a scroll, and the browser would cancel the pointer before the drag starts.
  // A sideways move (a wide table, say) still scrolls.
  sp.addEventListener('touchmove', e => { const t = e.touches[0], ddy = t ? t.clientY - y0 : 0; if (pid != null && e.touches.length === 1 && (drag || (ddy > 0 && ddy >= Math.abs(t.clientX - x0) && sp.scrollTop <= 0)) && e.cancelable) e.preventDefault(); }, { passive: false });
  const end = e => { if (pid !== e.pointerId) return; pid = null; if (!drag) return; drag = false; sp.style.transition = 'transform .25s cubic-bezier(.2,.8,.2,1)'; const v = dy / Math.max(1, Date.now() - t0);
    if (dy > 130 || (v > .7 && dy > 40)) {
      cancelPending();
      const content = $('#spc').firstChild;
      sp.style.transform = 'translateY(100%)';
      setTimeout(() => {
        sp.style.transition = ''; sp.style.transform = '';
        if (content === $('#spc').firstChild) closeAll();
      }, 170); sfx('close'); } else { sp.style.transform = ''; setTimeout(() => sp.style.transition = '', 260); } };
  sp.addEventListener('pointerup', end); sp.addEventListener('pointercancel', end);
})();

// Taps on the screens' own buttons (data-sact): each module adds its handlers here, so main.js need not know them.
export const SACT = {};
document.addEventListener('click', e => { const el = e.target.closest && e.target.closest('[data-sact]'); if (!el || el.disabled || !SACT[el.dataset.sact]) return; if (!el.closest('.row,.chip,.crow')) sfx('tap'); SACT[el.dataset.sact](el, e); });

// ----- overlays: what lies under the top one can be neither reached nor read (VoiceOver, Tab), and the focus goes into it and back
// out again. The session and the Texts player take the focus here; a drawer does it itself (sheet, closeSheet).
const LAYERS = ['#app', '#tabs', '#ses', '#lab', '#trs', '#gds', '#sheet', '#modal'];      // bottom to top
const shown = id => { const e = $(id); return !!e && !e.hidden && !(id === '#sheet' && e.classList.contains('out')); };
let topWas = null; const backTo = {};
function layers() {
  const top = [...LAYERS].reverse().find(id => id !== '#app' && id !== '#tabs' && shown(id)) || null, ti = top ? LAYERS.indexOf(top) : -1;
  const pane = top === '#sheet' && docked;      // a docked card leaves the list beside it live
  for (const id of LAYERS) { const e = $(id); if (e) e.inert = !pane && LAYERS.indexOf(id) < ti && (id === '#app' || id === '#tabs' || shown(id)); }
  document.documentElement.classList.toggle('held', !pane && (top === '#sheet' || top === '#modal'));      // the page under a drawer stays put (app.css)
  if (top === topWas) return; const up = LAYERS.indexOf(top) > LAYERS.indexOf(topWas), was = topWas; topWas = top;
  window.dispatchEvent(new CustomEvent('rc-layer',{detail:top}));
  if (up && (top === '#ses' || top === '#lab' || top === '#trs' || top === '#gds' || top === '#modal')) {
    const box = top === '#modal' ? $('#mbox') : $(top), a = document.activeElement; if (a && box && !box.contains(a)) backTo[top] = a;
    if (box && !box.contains(a)) { if (!box.hasAttribute('tabindex')) box.tabIndex = -1; try { box.focus({ preventScroll: true }); } catch (e) { } }
  } else if (!up && was && was !== '#sheet') {
    const f = backTo[was]; delete backTo[was];
    const into = top === '#modal' ? $('#mbox') : top === '#sheet' ? $('#sp') : top ? $(top) : null;
    try { if (f && f.isConnected && !f.closest('[inert]')) f.focus({ preventScroll: true }); else if (into) into.focus({ preventScroll: true }); else { const t = $('#tabs button.on'); t && t.focus({ preventScroll: true }); } } catch (e) { }
  }
}
// Turned upright, the pane would cover the list: it becomes an ordinary drawer over it.
try { wideMQ.addEventListener('change', () => { if (docked && !dockable()) { setDock(false); layers(); } }); } catch (e) { }
export function watchLayer(el) {
  if (typeof MutationObserver === 'function') new MutationObserver(layers).observe(el, { attributes:true, attributeFilter:['hidden'] });
}
try { if (typeof MutationObserver === 'function') { const mo = new MutationObserver(layers); for (const id of ['#ses', '#lab', '#sheet', '#modal']) { const e = document.getElementById(id.slice(1)); if (e) mo.observe(e, { attributes: true, attributeFilter: ['hidden', 'class'] }); } } } catch (e) { }
// Holding a key must never supply a second confirmation or dismiss
// another layer. Preserve normal editing in multi-line text fields.
document.addEventListener('keydown', e => {
  if (!e.repeat || e.isComposing || e.target.isContentEditable) return;
  if (e.key !== 'Escape' && !(e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') &&
      !(e.key === ' ' && e.target.closest?.('button,[role=button],[role=switch]'))) return;
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);
// A div or span that acts as a button answers Enter and Space like one (phrase rows, say); real buttons and labels do it themselves.
document.addEventListener('keydown', e => { const t = e.target; if ((e.key === 'Enter' || e.key === ' ') && t && t.matches && t.matches('[role=button][tabindex]:not(button,a,label,input,.w)')) { e.preventDefault(); t.click(); } });

// ----- modal + toasts
export function modal(html) { $('#mbox').innerHTML = html; $('#modal').hidden = false; const h = $('#mbox h2'); $('#mbox').setAttribute('aria-label', String(h && h.textContent || '').trim() || 'Message'); }
export function closeModal() { $('#modal').hidden = true; }
const TQ = []; let tBusy = false, tCur = null;
const tKey = m => String(m).replace(/\s+(on|off)$/i, '').trim();
export function toast(msg, sub, icon) {
  if (S.focusMode && ['target','trophy'].includes(icon)) return; const k = tKey(msg), i = TQ.findIndex(x => tKey(x[0]) === k);
  if (i >= 0) { TQ[i] = [msg, sub, icon]; return; }
  if (tCur && tCur.k === k) { if (tCur.msg === msg) return; clearTimeout(tCur.T); tCur.el.remove(); TQ.unshift([msg, sub, icon]); return nextToast(); }
  TQ.push([msg, sub, icon]); if (TQ.length > 3) TQ.splice(0, TQ.length - 3); if (!tBusy) nextToast();
}
function nextToast() {
  const a = TQ.shift(); if (!a) { tBusy = false; tCur = null; return; } tBusy = true;
  const t = document.createElement('div'), life = Math.min(6000, Math.max(TQ.length ? 1800 : 2400, 1000 + (a[0] + ' ' + (a[1] || '')).split(/\s+/).length * 280)); t.className = 'toast'; t.style.setProperty('--life', life + 'ms');
  t.innerHTML = (a[2] ? `<i>${ic(a[2])}</i>` : '') + `<span>${esc(a[0])}${a[1] ? `<small>${esc(a[1])}</small>` : ''}</span>`; $('#toasts').append(t);
  const cur = tCur = { el: t, k: tKey(a[0]), msg: a[0], T: setTimeout(() => { t.remove(); if (tCur === cur) nextToast(); }, life + 300) };
}
export function flash(kind) { if (noMotion() || !S.fxReact) return; const f = $('#flash'); f.className = ''; void f.offsetWidth; f.className = kind; }
// A two-tap confirmation on a row: the first tap arms it, the second runs it. The second tap of a double tap (under 0.6 s) does
// not count, and the row keeps its own name: the request shows in its small line, which comes back afterwards.
// msg (or the row's data-confirm text) says what the second tap will do, so the learner knows what is at stake.
export function confirmTap(el, fn, msg) {
  const at = +el.dataset.armed;
  if (at && (!el._unarm || Date.now() - at >= 3500)) { el._unarm?.(); delete el.dataset.armed; return confirmTap(el, fn, msg); }
  if (at) { if (Date.now() - at < 600) return; el._unarm && el._unarm(); fn(); return; }
  el.dataset.armed = Date.now(); const host = el.querySelector('span') || el, had = el.querySelector('small'), sm = had || host.appendChild(document.createElement('small')), old = had ? sm.innerHTML : null;
  const say = msg || (el.dataset.confirm && el.dataset.confirm !== '1' ? el.dataset.confirm : '');
  sm.textContent = say ? 'Tap again: ' + say : 'Tap again to confirm'; hap('bad'); sfx('err');
  const T = setTimeout(() => el._unarm && el._unarm(), 3500);
  el._unarm = () => { clearTimeout(T); delete el.dataset.armed; el._unarm = null; if (!had) sm.remove(); else sm.innerHTML = old; };
}

// ----- feedback for every press: ripple, sparkle, sound, haptic
export function ripple(el, e) {
  if (!S.fxButtons || noMotion()) return; const r = el.getBoundingClientRect(), d = Math.max(r.width, r.height), s = document.createElement('span');
  s.className = 'rip'; s.style.width = s.style.height = d + 'px'; s.style.left = ((e ? e.clientX : r.left + r.width / 2) - r.left - d / 2) + 'px'; s.style.top = ((e ? e.clientY : r.top + r.height / 2) - r.top - d / 2) + 'px';
  el.append(s); setTimeout(() => s.remove(), 600);
}
export function sparkAt(el, n = 10, cols) { const r = el.getBoundingClientRect(); burst((r.left + r.width / 2) / innerWidth, (r.top + r.height / 2) / innerHeight, n, cols); }
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('.btn,.gb,.mode,.opt,.mt,.ibtn,.chip,.tl,.lnode,.tcard');
  if (b && !b.disabled && getComputedStyle(b).position !== 'static') ripple(b, e);
  if (!e.target.closest('button,input,select,textarea,a,.fc,.sp,[data-act]')) { tapRipple(e.clientX / innerWidth, e.clientY / innerHeight); if (S.fxTrail) burst(e.clientX / innerWidth, e.clientY / innerHeight, 5, null, { speed: .1, life: .7, size: [3, 7], g: .05 }); }
}, { passive: true });
document.addEventListener('touchstart', () => { }, { passive: true });        // lets :active work on iOS

// ----- theme + global classes
let curTheme = null;
export const currentTheme = () => curTheme || themeById(S.theme);
export function applyTheme(force) {
  let t = themeById(S.theme); const av = available(); if (!av.includes(t)) t = av[0] || t;
  curTheme = t; const p = palette(t);
  for (const k in p) ROOT.style.setProperty(k, p[k]);
  ROOT.dataset.theme = t.id; ROOT.dataset.tone = t.tone; ROOT.style.setProperty('--scrim', S.scrim);
  try { localStorage.setItem('rc3bg', JSON.stringify({ id: t.id, tone: t.tone, p })); } catch (e) { }      // early.js paints with it before anything loads
  $$('meta[name=theme-color]').forEach(m => m.content = t.bg);
  setThemePack(t.sound); setThemeAmb(t.amb); fxTheme(t, force); ambience();
}
export function applySettings() {
  const b = document.body.classList, cs = S.cardStyle === 'theme' ? (currentTheme().card || 'parchment') : S.cardStyle;
  for (const c of [...b]) if (/^(card-|glass|font-)/.test(c)) b.remove(c);
  b.add('card-' + cs, 'glass' + S.glass); if (S.ruFont !== 'serif') b.add('font-' + S.ruFont);
  b.toggle('stress-tint', !!S.stressTint); b.toggle('no-notes', !S.notes); b.toggle('no-tts', !S.tts); b.toggle('quiet-study',!!S.focusMode); b.toggle('rm', S.focusMode || !!S.reduceMotion); b.toggle('fx-btn', !!S.fxButtons && !S.reduceMotion);
  b.toggle('swv', !!(S.swipe && S.swipeVert && S.fourBtn)); b.toggle('no-trans', !S.fxTransitions); b.toggle('no-shake', !S.fxShake); b.toggle('no-tablabels', !S.tabLabels); b.toggle('hc', !!S.highContrast); b.toggle('dense', S.uiDensity === 'compact'); b.toggle('focus', S.focusMode || !S.fxSessionBg);
  ROOT.style.setProperty('--fs', [.85, 1, 1.18, 1.36][S.textSize] || 1); ROOT.style.setProperty('--scrim', S.scrim);
  stressPressed();
  applySession(); applyParams(); fxResize(); fxKick(); ambience();
}
onFx('bolt', () => thunder(1));
// The same switch is available in all three session headers.
export function stressPressed() {
  document.body.classList.toggle('stress-on', !!S.stress);
  for (const q of $$('#qStress,#lStress,#trStress,#gdStress')) {
    q.setAttribute('aria-pressed', String(!!S.stress));
    q.classList.toggle('on', !!S.stress);
  }
}
export async function setTilt(on) { const ok = await enableTilt(on); if (on && !ok) { setS('fxTilt', false); $$('[data-k="fxTilt"]').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-checked', 'false'); }); toast('Tilt is not available', 'The device did not allow motion access', 'info'); } return ok; }

// ----- controls
export const tog = (k, l, d, o = {}) => `<button class="row${S[k] ? ' on' : ''}" data-act="set" data-k="${k}" data-t="tog" role="switch" aria-checked="${!!S[k]}"${o.dis ? ' disabled style="opacity:.45"' : ''}><span>${l}${d ? `<small>${d}</small>` : ''}</span><i class="sw"></i></button>`;
export const seg = (k, l, d, opts) => `<div class="row col"><span>${l}${d ? `<small>${d}</small>` : ''}</span><div class="seg" role="group" aria-label="${esc(l)}">${opts.map(o => `<button class="${S[k] === o[0] ? 'on' : ''}" data-act="set" data-k="${k}" data-v="${o[0]}" data-t="seg"${typeof o[0] === 'number' ? ' data-num="1"' : ''} aria-pressed="${S[k] === o[0]}">${o[1]}</button>`).join('')}</div></div>`;
// A stepper's value with its unit; sp[4] names a zero that switches the feature off ('Off', 'No limit').
export const stepTxt = (k, sp, v = S[k]) => { const u = sp[3]; if (!v && sp[4]) return sp[4]; return u === 'd' ? v + (v === 1 ? ' day' : ' days') : v + (u ? (u === '%' ? '%' : ' ' + u) : ''); };
export const step = (k, l, d, sp) => `<div class="row"><span>${l}${d ? `<small>${d}</small>` : ''}</span><div class="step"><button data-act="step" data-k="${k}" data-d="-1" aria-label="Less: ${esc(l)}">−</button><output id="o-${k}" aria-live="polite">${stepTxt(k, sp)}</output><button data-act="step" data-k="${k}" data-d="1" aria-label="More: ${esc(l)}">+</button></div></div>`;
// Holding a stepper button keeps stepping, so a wide range needs no dozens of taps (settings-ux#7).
document.addEventListener('pointerdown', e => {
  const b = e.target.closest && e.target.closest('.step button[data-act=step]'); if (!b) return; let t = setTimeout(function rep() { if (!b.isConnected) return; b.click(); t = setTimeout(rep, 110); }, 500);
  const end = () => { clearTimeout(t); for (const k of ['pointerup', 'pointercancel', 'pointerleave']) b.removeEventListener(k, end); }; for (const k of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(k, end);
});
export const range = (k, l, sp) => `<div class="row col"><span>${l}<small id="o-${k}">${sp[3](S[k])}</small></span><input type="range" id="r-${k}" data-k="${k}" min="${sp[0]}" max="${sp[1]}" step="${sp[2]}" value="${S[k]}" aria-label="${l}" aria-valuetext="${esc(sp[3](S[k]))}"></div>`;
export const sel = (k, l, d, opts) => `<div class="row"><span>${l}${d ? `<small>${d}</small>` : ''}</span><select class="inp" id="s-${k}" data-k="${k}" data-num="${typeof opts[0][0] === 'number' ? 1 : ''}" aria-label="${l}">${opts.map(o => `<option value="${esc(o[0])}"${S[k] === o[0] ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select></div>`;
export const act = (a, l, d, o = {}) => `<button class="row${o.danger ? ' danger' : ''}" data-act="${a}"${o.confirm ? ` data-confirm="${o.confirm === 1 || o.confirm === true ? '1' : esc(o.confirm)}"` : ''}${o.attr || ''}>${o.icon ? `<i class="lead">${ic(o.icon)}</i>` : ''}<span>${l}${d ? `<small>${d}</small>` : ''}</span>${ic('next')}</button>`;
export const sheetHead = (title, done) => `<div class="sph"><h2>${title}</h2>${done ? `<button class="btn p sm" data-act="closeSheet">${done}</button>` : `<button class="ibtn" data-act="closeSheet" aria-label="Close">${ic('x')}</button>`}</div>`;
// A flash of lightning, only for paintings that have storms in them.
export function lightning() { if (S.fxLight && S.fxReact && currentTheme().fx && currentTheme().fx.bolt) fxBolt(); }
export { confetti, pulse, burst };
