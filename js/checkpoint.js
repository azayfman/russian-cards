
import { META, save } from './store.js';

// Times include thinking and feedback. Ignore inactivity, background tabs,
// menus and a device clock that changed during the exercise.
const DEFAULT = { cards:9, exam:9, skill:12, write:20, test:30, fill:15, quick:45, hearq:60, deep:300, hear:180, translate:60, reply:90 };
export function pace(kind) {
  const d=DEFAULT[kind] || 30, a=META.pace?.[kind];
  if (!a || a.n<3 || !(a.avg>0)) return d;
  return Math.min(d*2.5, Math.max(d*.55,a.avg));
}
let clock, layer;
const now=()=>globalThis.performance?.now?.() ?? Date.now();
function paused() {
  return clock.hold || document.hidden || layer==='#modal' ||
    (layer==='#sheet' && clock.step.k!=='reply');
}
function update() {
  if (!clock) return;
  const at=now();
  if (clock.from!=null) clock.ms+=Math.max(0,at-clock.from);
  clock.from=paused() ? null : at;
}
export function timeStep(step) {
  if (!step || typeof step!=='object') return;
  if (clock?.step===step) return update();
  clock={step,ms:0};
  update();
}
export function holdStep(step,hold) {
  if (!clock || clock.step!==step) return;
  clock.hold=hold;
  update();
}
if (typeof document!=='undefined') {
  document.addEventListener('visibilitychange',update);
  window.addEventListener('rc-layer',e=>{ layer=e.detail; update(); });
  window.addEventListener('rc-closed',()=>{ clock=null; });
}
export function sample(step) {
  if (!clock || clock.step!==step || !META.td) return;
  update();
  const seconds=clock.ms/1000;
  clock.ms=0;
  if (seconds<.4 || seconds>Math.max(90,DEFAULT[step.k]*2.5)) return;
  const t=META.td, rates=(META.pace??={}), prior=rates[step.k], n=prior?.n||0;
  rates[step.k]={ n:Math.min(1000,n+1), avg:n ? prior.avg+(seconds-prior.avg)/Math.min(n+1,10) : seconds, at:Date.now() };
  step.elapsed=(Number(step.elapsed)||0)+seconds;
  t.elapsed=(Number(t.elapsed)||0)+seconds;
  if (!t.notified && t.elapsed>=t.min*60) {
    t.notified=1;
    window.dispatchEvent(new Event('rc-time'));
  }
}
// Save only identifiers. A retry never advances Today twice.
export function beginStep(step, ids) {
  if (!step || typeof step !== 'object') return;
  timeStep(step);
  step.answers ??= {};
  step.ids = [...new Set(ids)];
  step.total = Object.keys(step.answers).length + step.ids.filter(id=>!(id in step.answers)).length;
  if (META.td) META.td.updated=Date.now();
  save();
}
export function answerStep(step, id, right, undo = false) {
  if (!step?.ids?.includes(id)) return;
  if (undo) delete step.answers[id];
  else if (!Object.hasOwn(step.answers,id)) { step.answers[id] = +right; sample(step); }
  step.count = Object.keys(step.answers).length;
  step.correct = Object.values(step.answers).reduce((a,b)=>a+b,0);
  if (META.td) META.td.updated=Date.now();
  save();
}
export function remaining(step) {
  return Array.isArray(step?.ids) ? step.ids.filter(id=>!Object.hasOwn(step.answers || {},id)) : null;
}
