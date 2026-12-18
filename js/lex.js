// The OpenRussian dictionary behind the Words tab: its data, the chosen word sets, cards, the daily queue and search.
// No DOM in this module. (Placeholder: the real implementation replaces every body below and keeps every export.)
import { LEXN } from './data.js';
export { LEXN };
export const isLexId = id => typeof id === 'string' && id.startsWith('o:');
export const lexIdOf = id => +String(id).slice(2);
export let LX = null;
export function fixLexSet() { }
export async function lexLoad() { return null; }
export const lexReady = () => !!LX;
export function lexSel() { return { bands: [], levels: [], topics: [], types: [] }; }
export function lexModules() { return { bands: [], types: [], levels: [], topics: [] }; }
export function lexToggle(kind, key, on) { }
export function lexModuleIndexes(kind, key) { return []; }
export function lexPool(sel) { return []; }
export function lexCount(sel) { return 0; }
export function lexProgress(indexes) { return { total: 0, new: 0, learning: 0, young: 0, mature: 0, known: 0, due: 0 }; }
export function lexStat(id) { return 'new'; }
export function lexRow(i) { return null; }
export async function lexCards(indexes) { return []; }
export async function lexCardsById(ids) { return []; }
export async function lexQueue(o) { return { due: [], nw: [], dueAll: 0, newAll: 0 }; }
export async function lexDetail(id) { return null; }
export async function lexVerbCards(indexes) { return []; }
export async function lexSearch(q, o) { return []; }
export function lexKnown(ids, on) { }
export const lexIsKnown = id => false;
export const lexExport = () => ({ v: 1 });
export function lexImport(j, replace) { }
export function lexReset() { }
