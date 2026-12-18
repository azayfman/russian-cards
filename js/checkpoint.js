// Store identifiers, never copies of lesson data. A retry doesn't advance the plan twice.
import { META, save } from './store.js';
export function beginStep(step, ids) {
  if (!step || typeof step !== 'object') return;
  step.answers ??= {};
  step.ids = [...new Set(ids)];
  step.total = Object.keys(step.answers).length + step.ids.filter(id=>!(id in step.answers)).length;
  if (META.td) META.td.updated=Date.now();
  save();
}
export function answerStep(step, id, right, undo = false) {
  if (!step?.ids?.includes(id)) return;
  if (undo) delete step.answers[id];
  else if (!(id in step.answers)) step.answers[id] = +right;
  step.count = Object.keys(step.answers).length;
  step.correct = Object.values(step.answers).reduce((a,b)=>a+b,0);
  if (META.td) META.td.updated=Date.now();
  save();
}
export function remaining(step) {
  return Array.isArray(step?.ids) ? step.ids.filter(id=>!Object.hasOwn(step.answers || {},id)) : null;
}
