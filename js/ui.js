// Interface plumbing: sheets, dialogs, toasts, the theme, and the small controls that settings are built from.
import { $, $$, esc, ic, clamp } from './util.js';
import { S, setS, save } from './store.js';
import { sfx, hap, setThemePack, setThemeAmb, ambience, applySession } from './audio.js';
import { themeById, palette, available } from './themes.js';
import { setTheme as fxTheme, applyParams, fxResize, fxKick, tapRipple, burst, confetti, pulse, enableTilt, onFx, lightning as fxBolt } from './fx.js';
import { thunder } from './audio.js';

export const ROOT = document.documentElement;
export const noMotion = () => S.focusMode || S.reduceMotion || matchMedia('(prefers-reduced-motion:reduce)').matches;

// ----- sheets (bottom drawers)
let sheetClose = null, sheetBack = null, sheetStack = [], sheetT = 0, lastFocus = null;
// The dialog takes its heading's name; the heading strip is a drag zone like the handle (no browser panning starts there).
const named = () => { const sp = $('#sp'), h = $('#spc h2'), hd = $('#spc .sph'); sp.setAttribute('aria-label', String(h && h.textContent || '').trim() || 'Panel'); if (hd) hd.style.touchAction = 'none'; };
function refocus() { const f = lastFocus; lastFocus = null; try { if (f && f.isConnected && f.focus) f.focus({ preventScroll: true }); } catch (e) { } }
// The stack keeps a drawer as markup, and markup holds attributes, not what was typed or picked since: write the live values in first.
export function keepValues(r) {
  for (const e of r.querySelectorAll('input,textarea,select')) {
    if (e.tagName === 'TEXTAREA') e.textContent = e.value; else if (e.tagName === 'SELECT') for (const o of e.options) o.toggleAttribute('selected', o.selected);
    else if (e.type === 'checkbox' || e.type === 'radio') e.toggleAttribute('checked', e.checked); else if (e.type !== 'file' && e.type !== 'password') e.setAttribute('value', e.value);
  }
}
// opts.push keeps the open drawer to come back to; opts.back runs when this drawer is shown again that way (to rebind what markup cannot carry).
export function sheet(html, onClose, opts = {}) {
  const el = $('#sheet'), wasOpen = !el.hidden && !el.classList.contains('out'); clearTimeout(sheetT);      // a drawer that is still sliding shut must not take the new one with it
  if (wasOpen && opts.push) { keepValues($('#spc')); sheetStack.push({ html: $('#spc').innerHTML, close: sheetClose, back: sheetBack, y: $('#sp').scrollTop }); }
  else if (!opts.keep) sheetStack = [];
  if (!wasOpen) lastFocus = document.activeElement;
  $('#spc').innerHTML = html; el.hidden = false; el.classList.remove('out'); $('#sp').scrollTop = 0; $('#sp').style.transform = ''; sheetClose = onClose || null; sheetBack = opts.back || null;
  named(); try { $('#sp').focus({ preventScroll: true }); } catch (e) { }
  if (!wasOpen) sfx('open');
}
export function sheetUpdate(html) { const sp = $('#sp'), y = sp.scrollTop; $('#spc').innerHTML = html; sp.scrollTop = y; named(); }
export function closeSheet(silent) {
  const el = $('#sheet'); if (el.hidden) return;
  const f = sheetClose; sheetClose = null;
  if (sheetStack.length) { const p = sheetStack.pop(); $('#spc').innerHTML = p.html; sheetClose = p.close; sheetBack = p.back; $('#sp').scrollTop = p.y; f && f(); p.back && p.back(); named(); sfx('close'); window.dispatchEvent(new Event('rc-sheet-back')); return; }
  if (!silent) sfx('close');
  refocus();
  if (noMotion()) { el.hidden = true; $('#spc').innerHTML = ''; f && f(); return; }
  el.classList.add('out'); clearTimeout(sheetT); sheetT = setTimeout(() => { el.hidden = true; el.classList.remove('out'); $('#spc').innerHTML = ''; }, 190); f && f();
}
export const sheetOpen = () => !$('#sheet').hidden;
export const dropSheetHandler = () => { sheetClose = null; };
// Leave every open drawer at once (before a session starts, or to look at the painting).
export function closeSheets() { sheetStack = []; sheetClose = null; sheetBack = null; closeSheet(true); }
// Leave every open drawer, but let each one below the top finish as Done would have (a session option restarts the round, say).
function closeAll() { const hs = sheetStack.map(p => p.close).reverse(); sheetStack = []; sheetBack = null; closeSheet(true); for (const f of hs) f && f(); }
// drag the sheet down to dismiss it
(function dragSheet() {
  const sp = $('#sp'); sp.tabIndex = -1; let x0 = 0, y0 = 0, dy = 0, drag = false, pid = null, t0 = 0, head = false;
  const grab = $('.grab', sp); if (grab) grab.style.touchAction = 'none';
  sp.addEventListener('pointerdown', e => { head = !!e.target.closest('.grab,.sph'); if (sp.scrollTop > 0 && !head) return; if (e.target.closest('input,textarea,select,.artview,.scroll,.icv')) return; x0 = e.clientX; y0 = e.clientY; dy = 0; drag = false; pid = e.pointerId; t0 = Date.now(); });
  sp.addEventListener('pointermove', e => { if (pid !== e.pointerId) return; dy = e.clientY - y0; if (!drag && dy > 12 && (head || sp.scrollTop <= 0)) { drag = true; sp.style.transition = 'none'; try { sp.setPointerCapture(e.pointerId); } catch (x) { } } if (drag) sp.style.transform = `translateY(${Math.max(0, dy)}px)`; });
  // A finger pulling a drawer down from its top would otherwise become a scroll, and the browser would cancel the pointer before the drag starts.
  // A sideways move (a wide table, say) still scrolls.
  sp.addEventListener('touchmove', e => { const t = e.touches[0], ddy = t ? t.clientY - y0 : 0; if (pid != null && e.touches.length === 1 && (drag || (ddy > 0 && ddy >= Math.abs(t.clientX - x0) && sp.scrollTop <= 0)) && e.cancelable) e.preventDefault(); }, { passive: false });
  const end = e => { if (pid !== e.pointerId) return; pid = null; if (!drag) return; drag = false; sp.style.transition = 'transform .25s cubic-bezier(.2,.8,.2,1)'; const v = dy / Math.max(1, Date.now() - t0);
    if (dy > 130 || (v > .7 && dy > 40)) { sp.style.transform = 'translateY(100%)'; setTimeout(() => { sp.style.transition = ''; sp.style.transform = ''; closeAll(); }, 170); sfx('close'); } else { sp.style.transform = ''; setTimeout(() => sp.style.transition = '', 260); } };
  sp.addEventListener('pointerup', end); sp.addEventListener('pointercancel', end);
})();

// Taps on the screens' own buttons (data-sact): each module adds its handlers here, so main.js need not know them.
export const SACT = {};
document.addEventListener('click', e => { const el = e.target.closest && e.target.closest('[data-sact]'); if (!el || el.disabled || !SACT[el.dataset.sact]) return; if (!el.closest('.row,.chip,.crow')) sfx('tap'); SACT[el.dataset.sact](el, e); });

// ----- modal + toasts
export function modal(html) { $('#mbox').innerHTML = html; $('#modal').hidden = false; }
export function closeModal() { $('#modal').hidden = true; }
const TQ = []; let tBusy = false;
export function toast(msg, sub, icon) { if (S.focusMode && ['target','trophy'].includes(icon)) return; if (TQ.some(x => x[0] === msg)) return; TQ.push([msg, sub, icon]); if (TQ.length > 3) TQ.splice(0, TQ.length - 3); if (!tBusy) nextToast(); }
function nextToast() {
  const a = TQ.shift(); if (!a) { tBusy = false; return; } tBusy = true;
  const t = document.createElement('div'), life = Math.min(6000, Math.max(TQ.length ? 1800 : 2400, 1000 + (a[0] + ' ' + (a[1] || '')).split(/\s+/).length * 280)); t.className = 'toast'; t.style.setProperty('--life', life + 'ms');
  t.innerHTML = (a[2] ? `<i>${ic(a[2])}</i>` : '') + `<span>${esc(a[0])}${a[1] ? `<small>${esc(a[1])}</small>` : ''}</span>`; $('#toasts').append(t); setTimeout(() => { t.remove(); nextToast(); }, life + 300);
}
export function flash(kind) { if (noMotion() || !S.fxReact) return; const f = $('#flash'); f.className = ''; void f.offsetWidth; f.className = kind; }
// A two-tap confirmation on a row: the first tap arms it, the second runs it. The second tap of a double tap (under 0.6 s) does
// not count, and the row keeps its own name: the request shows in its small line, which comes back afterwards.
export function confirmTap(el, fn) {
  const at = +el.dataset.armed;
  if (at) { if (Date.now() - at < 600) return; el._unarm && el._unarm(); fn(); return; }
  el.dataset.armed = Date.now(); const host = el.querySelector('span') || el, had = el.querySelector('small'), sm = had || host.appendChild(document.createElement('small')), old = had ? sm.innerHTML : null;
  sm.textContent = 'Tap again to confirm'; hap('bad'); sfx('err');
  const T = setTimeout(() => el._unarm && el._unarm(), 3500);
  el._unarm = () => { clearTimeout(T); delete el.dataset.armed; el._unarm = null; if (old == null) sm.remove(); else sm.innerHTML = old; };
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
  try { localStorage.setItem('rc3bg', t.bg); } catch (e) { }
  $$('meta[name=theme-color]').forEach(m => m.content = t.bg);
  setThemePack(t.sound); setThemeAmb(t.amb); fxTheme(t, force); ambience();
}
export function applySettings() {
  const b = document.body.classList, cs = S.cardStyle === 'theme' ? (currentTheme().card || 'parchment') : S.cardStyle;
  for (const c of [...b]) if (/^(card-|glass|font-)/.test(c)) b.remove(c);
  b.add('card-' + cs, 'glass' + S.glass); if (S.ruFont !== 'serif') b.add('font-' + S.ruFont);
  b.toggle('stress-on', !!S.stress); b.toggle('stress-tint', !!S.stressTint); b.toggle('no-notes', !S.notes); b.toggle('no-tts', !S.tts); b.toggle('quiet-study',!!S.focusMode); b.toggle('rm', S.focusMode || !!S.reduceMotion); b.toggle('fx-btn', !!S.fxButtons && !S.reduceMotion);
  b.toggle('swv', !!(S.swipe && S.swipeVert && S.fourBtn)); b.toggle('no-trans', !S.fxTransitions); b.toggle('no-shake', !S.fxShake); b.toggle('no-tablabels', !S.tabLabels); b.toggle('hc', !!S.highContrast); b.toggle('dense', S.uiDensity === 'compact'); b.toggle('focus', S.focusMode || !S.fxSessionBg);
  ROOT.style.setProperty('--fs', [.85, 1, 1.18, 1.36][S.textSize] || 1); ROOT.style.setProperty('--scrim', S.scrim);
  applySession(); applyParams(); fxResize(); fxKick(); ambience();
}
onFx('bolt', () => thunder(1));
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
export const range = (k, l, sp) => `<div class="row col"><span>${l}<small id="o-${k}">${sp[3](S[k])}</small></span><input type="range" id="r-${k}" data-k="${k}" min="${sp[0]}" max="${sp[1]}" step="${sp[2]}" value="${S[k]}" aria-label="${l}"></div>`;
export const sel = (k, l, d, opts) => `<div class="row"><span>${l}${d ? `<small>${d}</small>` : ''}</span><select class="inp" id="s-${k}" data-k="${k}" data-num="${typeof opts[0][0] === 'number' ? 1 : ''}" aria-label="${l}">${opts.map(o => `<option value="${esc(o[0])}"${S[k] === o[0] ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select></div>`;
export const act = (a, l, d, o = {}) => `<button class="row${o.danger ? ' danger' : ''}" data-act="${a}"${o.confirm ? ' data-confirm="1"' : ''}${o.attr || ''}>${o.icon ? `<i class="lead">${ic(o.icon)}</i>` : ''}<span>${l}${d ? `<small>${d}</small>` : ''}</span>${ic('next')}</button>`;
export const sheetHead = (title, done) => `<div class="sph"><h2>${title}</h2>${done ? `<button class="btn p sm" data-act="closeSheet">${done}</button>` : `<button class="ibtn" data-act="closeSheet" aria-label="Close">${ic('x')}</button>`}</div>`;
// A flash of lightning, only for paintings that have storms in them.
export function lightning() { if (S.fxLight && S.fxReact && currentTheme().fx && currentTheme().fx.bolt) fxBolt(); }
export { confetti, pulse, burst };
