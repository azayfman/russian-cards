// The app's own icon: a photo of yours, cut square. It is kept on this device and travels in backups.
// An iPhone takes the picture of a Home Screen icon at the moment the app is added, and it reads the page's
// apple-touch-icon link to get it. So the photo is put into that link, and the app is added from Safari afterwards.
import { $, esc, ic } from './util.js';
import { sheet, sheetHead, sheetUpdate, toast } from './ui.js';
import { sfx, hap } from './audio.js';
import { idbGet, idbSet, idbDel } from './store.js';

const KEY = 'rc3icon';          // the icon as a PNG data URL
const OUT = 256;                // the icon is saved at 256 × 256; the Home Screen shows it at 180 × 180
const WORK = 2048;              // a photo is brought down to this before it is moved about
const MAXLEN = 700000, ZMAX = 8, OK = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;
let E = null;                   // the photo being fitted: { c, w, h, z, cx, cy, zm, V, P }

// width and height from the PNG header, without decoding the picture
function pngSize(d) {
  try {
    const b = atob(d.slice(22, 66)); if (b.slice(1, 4) !== 'PNG') return null;
    const n = i => ((b.charCodeAt(i) << 24) | (b.charCodeAt(i + 1) << 16) | (b.charCodeAt(i + 2) << 8) | b.charCodeAt(i + 3)) >>> 0;
    return [n(16), n(20)];
  } catch (e) { return null; }
}
function valid(s) {
  if (typeof s !== 'string' || s.length > MAXLEN || !OK.test(s)) return false;
  const z = pngSize(s); if (!z || z[0] < 16 || z[1] < 16 || z[0] > 1024 || z[1] > 1024) return false;
  try { const t = atob(s.slice(-16)); return t.slice(-8, -4) === 'IEND'; } catch (e) { return false; }      // a file cut short has no end mark
}
export function iconGet() { try { const s = localStorage.getItem(KEY); return valid(s) ? s : null; } catch (e) { return null; } }
export const iconUrl = () => iconGet() || 'apple-touch-icon.png';
function store(d) {
  try { if (d) localStorage.setItem(KEY, d); else localStorage.removeItem(KEY); } catch (e) { return false; }
  try { d ? idbSet('icon', d) : idbDel('icon'); } catch (e) { }      // the second copy, kept where an iPhone is slower to clear
  return true;
}
// The small storage was wiped but the second copy survived: put the photo back.
export async function iconRestore() {
  try { if (localStorage.getItem(KEY)) return false; const d = await idbGet('icon'); if (!valid(d)) return false; localStorage.setItem(KEY, d); iconApply(); changed(); return true; } catch (e) { return false; }
}
// Point the page's icon links at the photo, or back at the icon the app ships with.
export function iconApply() {
  const d = iconGet();
  for (const l of document.querySelectorAll('link[rel="apple-touch-icon"],link[rel="icon"]')) {
    if (!l.dataset.orig) l.dataset.orig = l.getAttribute('href');
    const want = d || l.dataset.orig; if (l.getAttribute('href') !== want) l.setAttribute('href', want);
  }
}
export const iconExport = () => iconGet();
const mk = n => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
const loadImage = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('not a picture')); im.src = src; });
// An icon that arrives in a backup is checked and then drawn again, so that nothing but a picture of the right size is kept.
export async function iconImport(s, onlyIfNone) {
  if (!valid(s) || (onlyIfNone && iconGet())) return false;
  try {
    const im = await loadImage(s); if (im.decode) await im.decode();
    const c = mk(OUT), g = c.getContext('2d'), m = Math.min(im.naturalWidth, im.naturalHeight); if (!(m > 0)) return false;
    g.fillStyle = '#000'; g.fillRect(0, 0, OUT, OUT); g.drawImage(im, (im.naturalWidth - m) / 2, (im.naturalHeight - m) / 2, m, m, 0, 0, OUT, OUT);
    const d = c.toDataURL('image/png'); if (!valid(d) || !store(d)) return false; iconApply(); changed(); return true;
  } catch (e) { return false; }
}
const changed = () => window.dispatchEvent(new Event('rc-icon'));
export function iconClear() { store(null); iconApply(); changed(); }

// ----- the settings row and the sheet
export const iconRow = () => `<button class="row" data-act="appIcon"><img class="iclead" src="${iconUrl()}" alt=""><span>App icon<small>${iconGet() ? 'Your photo. Tap to change it' : isIOS() ? 'Put a photo of your own on the Home Screen icon' : 'Put a photo of your own on the browser tab'}</small></span>${ic('next')}</button>`;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
const address = () => (location.host + location.pathname).replace(/index\.html$/, '');
function steps() {
  const mine = !!iconGet();
  if (isIOS() && standalone()) return `<div class="icsteps"><b>This icon is already on the Home Screen</b><p>An iPhone fixes the picture of an icon at the moment the icon is added, so this one keeps the picture it has, and the picture above is only what this copy of the app has saved. To get your photo onto the Home Screen:</p>
    <ol><li>Export a backup here first: Settings, Offline and data. Each icon keeps its own progress.</li><li>Open <span class="icaddr">${esc(address())}</span> in Safari.</li><li>There, choose the photo: Settings, Painting and look, App icon.</li><li>Open Safari’s Share menu (look under ⋯ if you do not see it) and choose Add to Home Screen. Its preview shows the icon: check that it is your photo, and leave Open as Web App on.</li><li>Open the new icon, then Settings, Offline and data, Import a backup, and choose Replace all: the new icon is empty, and Merge would leave its settings at their defaults. Check your cards are there before you delete the old icon.</li></ol>
    <button class="btn s full" data-act="iconCopy">Copy the address</button></div>`;
  if (isIOS()) return `<div class="icsteps"><b>${mine ? 'Now add it to the Home Screen' : 'How it gets onto the Home Screen'}</b>
    <ol>${mine ? '' : '<li>Choose a photo, then move and zoom it inside the square.</li>'}<li>Open Safari’s Share menu (look under ⋯ if you do not see it) and choose Add to Home Screen. The icon takes the photo at that moment: check it in the preview, and leave Open as Web App on.</li><li>An icon of this app that is already there keeps its old picture and its own progress. Export a backup from it (Settings, Offline and data). In the new icon, import it with Replace all, so your settings come too, and check your cards are there before you delete the old one.</li></ol></div>`;
  return `<div class="icsteps"><b>Where the photo shows</b><p>The browser tab takes the picture; some browsers show it only after the page is loaded again. On an iPhone or iPad, open the app in Safari, choose the photo there, then open the Share menu and choose Add to Home Screen: the icon takes the photo at that moment.</p></div>`;
}
const FILE = '<input type="file" id="icfile" class="icfile" accept="image/*" tabindex="-1" aria-hidden="true">';      // kept in the page, only out of sight: an iPhone opens the photo picker for a label more reliably that way
function overview() {
  const mine = !!iconGet();
  return `${sheetHead('App icon', 'Done')}<div class="icnow"><img class="icbig" src="${iconUrl()}" alt="${mine ? 'Your photo as the app icon' : 'The icon the app comes with'}"><div class="icname ru">Русский</div></div>
    <label class="btn p full" for="icfile" role="button" tabindex="0">${mine ? 'Choose another photo' : 'Choose a photo'}</label>${FILE}
    ${mine ? '<button class="btn s full" style="margin-top:10px" data-act="iconReset">Use the original icon</button>' : ''}
    <p class="note">Any picture from your photo library or your files. You then move and zoom it until the square shows what you want.</p>${steps()}`;
}
function editor() {
  return `${sheetHead('Move and zoom')}<div class="icv" id="icv" tabindex="0" role="group" aria-label="Your photo inside the icon’s square. Drag it, or use the arrow keys or the arrow buttons below, to move it. Pinch, press plus and minus, or use the slider, to zoom."></div>
    <div class="iczoom"><button class="ibtn" data-act="iconZoom" data-d="-1" aria-label="Zoom out">${ic('minus')}</button><input type="range" id="iczoom" min="1" max="${E.zm.toFixed(2)}" step="0.01" value="1" aria-label="Zoom"${E.zm <= 1.001 ? ' disabled' : ''}><button class="ibtn" data-act="iconZoom" data-d="1" aria-label="Zoom in">${ic('plus')}</button><button class="ibtn" data-act="iconTurn" aria-label="Turn the photo a quarter to the right">${ic('repeat')}</button></div>
    <div class="icmove" role="group" aria-label="Move the photo"><button class="ibtn" data-act="iconMove" data-x="-1" data-y="0" aria-label="Move the photo left">${ic('prev')}</button><button class="ibtn" data-act="iconMove" data-x="0" data-y="-1" aria-label="Move the photo up">${ic('up')}</button><button class="ibtn" data-act="iconMove" data-x="0" data-y="1" aria-label="Move the photo down">${ic('down')}</button><button class="ibtn" data-act="iconMove" data-x="1" data-y="0" aria-label="Move the photo right">${ic('next')}</button></div>
    <p class="note" style="text-align:center;margin:0 0 14px">Drag the photo or tap the arrows to move it. Pinch or use the slider to zoom. The round arrows turn it. What the square shows becomes the icon.</p>
    <div class="frow icbar"><label class="btn s" for="icfile" role="button" tabindex="0" style="flex:1">Another photo</label><button class="btn p" data-act="iconSave" style="flex:1.4">Use as the icon</button></div>${FILE}`;
}
const top = () => { const sp = $('#sp'); if (sp) sp.scrollTop = 0; };
const focus = q => { const el = $(q); if (el) try { el.focus({ preventScroll: true }); } catch (e) { } };
const free = c => { if (c) try { c.width = c.height = 0; } catch (e) { } };
function drop() { if (E) free(E.c); E = null; }
function open() { drop(); sheet(overview(), drop, { push: true }); }

// ----- fitting the photo
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const scale = () => E.V / Math.min(E.w, E.h) * E.z;      // screen pixels for one pixel of the photo
function place() {
  const k = scale(), half = E.V / k / 2;
  E.cx = clamp(E.cx, half, Math.max(half, E.w - half)); E.cy = clamp(E.cy, half, Math.max(half, E.h - half));
  E.c.style.width = E.w * k + 'px'; E.c.style.height = E.h * k + 'px'; E.c.style.transform = `translate(${E.V / 2 - E.cx * k}px,${E.V / 2 - E.cy * k}px)`;
  const r = $('#iczoom'); if (r && Math.abs(+r.value - E.z) > .004) r.value = E.z;
}
function pan(dx, dy) { const k = scale(); E.cx -= dx / k; E.cy -= dy / k; }
function zoomTo(z, mx = 0, my = 0) {      // mx, my: the point that stays put, measured from the middle of the square
  const k0 = scale(), px = E.cx + mx / k0, py = E.cy + my / k0; E.z = clamp(z, 1, E.zm); const k1 = scale(); E.cx = px - mx / k1; E.cy = py - my / k1;
}
function bind() {
  const v = $('#icv'); if (!v || !E) return; v.append(E.c); E.V = v.clientWidth || 300; E.P = new Map(); place();
  const mid = e => { const r = v.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
  v.addEventListener('pointerdown', e => {
    if (!E || (e.pointerType === 'mouse' && e.button !== 0)) return; try { v.setPointerCapture(e.pointerId); } catch (_) { }
    E.P.set(e.pointerId, [e.clientX, e.clientY]); e.preventDefault(); if (e.pointerType === 'mouse') try { v.focus({ preventScroll: true }); } catch (_) { }
  });
  v.addEventListener('pointermove', e => {
    if (!E || !E.P.has(e.pointerId)) return; if (e.pointerType === 'mouse' && !(e.buttons & 1)) { E.P.delete(e.pointerId); return; }      // the release went to a menu
    const a = E.P.get(e.pointerId), b = [e.clientX, e.clientY];
    if (E.P.size === 1) pan(b[0] - a[0], b[1] - a[1]);
    else {
      const o = [...E.P].find(x => x[0] !== e.pointerId)[1], d0 = Math.hypot(a[0] - o[0], a[1] - o[1]), d1 = Math.hypot(b[0] - o[0], b[1] - o[1]), r = v.getBoundingClientRect();
      if (d0 > 4) zoomTo(E.z * d1 / d0, (b[0] + o[0]) / 2 - r.left - r.width / 2, (b[1] + o[1]) / 2 - r.top - r.height / 2);
      pan((b[0] - a[0]) / 2, (b[1] - a[1]) / 2);
    }
    E.P.set(e.pointerId, b); place();
  });
  const up = e => { E && E.P.delete(e.pointerId); }; v.addEventListener('pointerup', up); v.addEventListener('pointercancel', up); v.addEventListener('lostpointercapture', up);
  v.addEventListener('wheel', e => { if (!E) return; e.preventDefault(); const m = mid(e); zoomTo(E.z * Math.exp(-e.deltaY / 400), m[0], m[1]); place(); }, { passive: false });
  v.addEventListener('keydown', e => {
    if (!E) return; const step = E.V / 12, k = e.key; let hit = true;
    if (k === 'ArrowLeft') pan(-step, 0); else if (k === 'ArrowRight') pan(step, 0); else if (k === 'ArrowUp') pan(0, -step); else if (k === 'ArrowDown') pan(0, step);
    else if (k === '+' || k === '=') zoomTo(E.z * 1.15); else if (k === '-' || k === '_') zoomTo(E.z / 1.15); else hit = false;
    if (hit) { e.preventDefault(); e.stopPropagation(); place(); }
  });
  const r = $('#iczoom'); r && r.addEventListener('input', () => { if (!E) return; zoomTo(+r.value); place(); });
}
let PICK = 0;
async function pick(file) {
  if (!file) return; const mine = ++PICK;
  if (file.size > 80 * 1048576) { toast('That file is too large', 'Choose a picture under 80 MB', 'info'); sfx('err'); return; }
  const url = URL.createObjectURL(file);
  try {
    const im = await loadImage(url), w0 = im.naturalWidth, h0 = im.naturalHeight; if (!(w0 > 0 && h0 > 0)) throw new Error('empty');
    // capped by area, not by the long side: a 9000 x 400 panorama keeps its 400 rows instead of shrinking to 91 (and a blurry icon)
    const f = Math.min(1, WORK / Math.sqrt(w0 * h0), 8192 / Math.max(w0, h0)), w = Math.max(1, Math.round(w0 * f)), h = Math.max(1, Math.round(h0 * f));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, h);      // the Home Screen shows no transparency: it paints black behind it
    if (!$('#icfile') || mine !== PICK) return;      // the sheet was closed, or another photo was chosen, while this one was opening
    drop(); E = { c, w, h, z: 1, cx: w / 2, cy: h / 2, zm: clamp(Math.min(w, h) / 48, 1, ZMAX), V: 300, P: new Map() };
    sheetUpdate(editor()); top(); bind(); focus('#icv'); sfx('open');
  } catch (e) { toast('That file could not be opened as a picture', 'Try a JPEG or PNG photo', 'info'); sfx('err'); }
  finally { URL.revokeObjectURL(url); }
}
function cut() {      // the square as it is seen, brought down to the icon's size in halving steps so that it stays sharp
  let cur = E.c, s = Math.min(E.w, E.h) / E.z, x = E.cx - s / 2, y = E.cy - s / 2;
  while (s / 2 >= OUT) { const n = Math.max(OUT, Math.round(s / 2)), c = mk(n), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(cur, x, y, s, s, 0, 0, n, n); cur = c; x = y = 0; s = n; }
  const c = mk(OUT), g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, OUT, OUT); g.imageSmoothingQuality = 'high'; g.drawImage(cur, x, y, s, s, 0, 0, OUT, OUT);
  return c.toDataURL('image/png');
}
document.addEventListener('change', e => { const t = e.target; if (t && t.id === 'icfile') { const f = t.files && t.files[0]; t.value = ''; pick(f); } });
document.addEventListener('keydown', e => { const t = e.target; if (t && t.tagName === 'LABEL' && t.htmlFor === 'icfile' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); const i = $('#icfile'); i && i.click(); } });
window.addEventListener('resize', () => { const v = $('#icv'); if (E && v && v.clientWidth) { E.V = v.clientWidth; place(); } });

export const ICON_ACT = {
  appIcon() { open(); },
  iconZoom(el) { if (!E) return; zoomTo(E.z * (+el.dataset.d > 0 ? 1.2 : 1 / 1.2)); place(); const r = $('#iczoom'); if (r) r.value = E.z; },
  iconMove(el) { if (!E) return; const st = E.V / 12; pan(+el.dataset.x * st, +el.dataset.y * st); place(); },
  iconTurn() {      // a quarter turn to the right: the point in the middle of the square stays in the middle
    const v = $('#icv'); if (!E || !v) return; const c = document.createElement('canvas'); c.width = E.h; c.height = E.w; const g = c.getContext('2d');
    g.translate(E.h, 0); g.rotate(Math.PI / 2); g.drawImage(E.c, 0, 0); const cx = E.h - E.cy, cy = E.cx;
    const old = E.c; old.remove(); E.c = c; E.w = c.width; E.h = c.height; E.cx = cx; E.cy = cy; v.append(c); free(old); place(); sfx('tap');
  },
  iconSave() {
    if (!E) return; let d = null; try { d = cut(); } catch (e) { }
    if (!valid(d)) { toast('The icon could not be made from this photo', 'Try another one', 'info'); sfx('err'); return; }
    if (!store(d)) { toast('There is no room to save the icon', 'This device’s storage for the app is full', 'info'); sfx('err'); return; }
    drop(); iconApply(); changed(); sheetUpdate(overview()); top(); focus('label[for=icfile]'); sfx('done'); hap('ok');
    toast('Icon saved', isIOS() && !standalone() ? 'Now open Share and choose Add to Home Screen' : isIOS() ? 'See the steps below for the Home Screen' : 'It is kept on this device', 'check');
  },
  iconReset() { iconClear(); drop(); sheetUpdate(overview()); top(); focus('label[for=icfile]'); sfx('off'); isIOS() && standalone() ? toast('This copy uses the original icon again', 'The Home Screen icon keeps its picture until it is added again', 'check') : toast('Back to the original icon', '', 'check'); },
  iconCopy() {
    const a = 'https://' + address(), say = () => toast('Address copied', 'Paste it into Safari', 'check');
    try { navigator.clipboard.writeText(a).then(say, () => toast(a, 'Type this address into Safari', 'info')); } catch (e) { toast(a, 'Type this address into Safari', 'info'); }
  },
};
