// One Russian layout for writing, exercises and translations. Keep the system
// keyboard out of the way until the learner explicitly switches to it.
import { $, $$, ic, esc } from './util.js';
import { sfx, hap } from './audio.js';

const letters=['йцукенгшщзхъ','фывапролджэ','ячсмитьбюё'];
const symbols=['1234567890','.,:;!?()','№%+/=—«»'];
function keys(action,numeric) {
  const rows=numeric?symbols:letters;
  return rows.map(r=>`<div class="pad-row">${[...r].map(k=>`<button lang="ru" data-act="${action}" data-k="${esc(k)}">${esc(k)}</button>`).join('')}</div>`).join('')+
    `<div class="pad-bottom">
      <button data-act="padLayout" class="wide" aria-label="${numeric?'АБВ · Russian letters':'123 · Numbers and punctuation'}">${numeric?'<span lang="ru">АБВ</span>':'123'}</button>
      <button data-act="${action}" data-k="-">-</button>
      <button class="wide" data-act="${action}" lang="ru" data-k=" ">пробел</button>
      <button class="wide" data-act="${action}" data-k="bs" aria-label="Backspace">${ic('back')}</button>
      <button data-act="padDevice" aria-label="Use device keyboard" title="Use device keyboard">${ic('keyboard')}</button>
    </div>`;
}
export const keypad=action=>`<div class="kbd" role="group" aria-label="Russian keyboard" data-pad="${action}">${keys(action,false)}</div>`;
export function enterKey(inp,k) {
  if (!inp || inp.disabled || !k) return;
  const text=inp.value;
  let a=inp.selectionStart ?? text.length;
  const b=inp.selectionEnd ?? a, drop=k==='bs';
  if (drop && a===b && a>0) {
    while (a>0 && /[\u0300-\u036f]/.test(text[a-1])) a--;
    const prior=Array.from(text.slice(0,a)).at(-1);
    a-=prior?.length||0;
  }
  const insert=drop?'':k;
  if (inp.maxLength>=0 && text.length+insert.length-(b-a)>inp.maxLength) { sfx('err'); return; }
  inp.setRangeText(insert,a,b,'end');
  if (inp.selectionStart===inp.value.length) inp.scrollLeft=inp.scrollWidth;
  sfx(drop?'del':'key'); hap();
}
export const KEYBOARD_ACT={
  padLayout(el) {
    const pad=el.closest('.kbd');
    const numeric=pad.dataset.numeric!=='1', focused=el.matches(':focus-visible');
    pad.dataset.numeric=numeric?'1':'0';
    pad.innerHTML=keys(pad.dataset.pad,numeric);
    if (focused) $('[data-act=padLayout]',pad)?.focus({preventScroll:true});
    hap();
  },
  padDevice(el) {
    const pad=el.closest('.kbd');
    const fields=$$('input.tin,textarea.tin,[data-cyrillic]',pad.parentElement).filter(i=>!i.disabled);
    if (!fields.length) return;
    const device=pad.dataset.device!=='1';
    pad.dataset.device=device?'1':'0';
    pad.dataset.numeric='0';
    for (const i of fields) { i.readOnly=!device; i.inputMode=device?'text':'none'; }
    pad.innerHTML=device?`<div><button class="wide" data-act="padDevice">${ic('keyboard')} Russian keyboard</button></div>`:keys(pad.dataset.pad,false);
    const target=fields.find(i=>i.dataset.activeKey==='1')||fields[0];
    if (device) target.focus();
    else { target.blur(); $('[data-act=padLayout]',pad)?.focus({preventScroll:true}); }
    hap();
  },
  padText(el) { enterKey($('[data-cyrillic]',el.closest('.kbd').parentElement),el.dataset.k); },
};
