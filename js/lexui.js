// The Words tab: the OpenRussian dictionary as word sets to switch on and off, to study, to browse and to look up.
// (Placeholder: the real implementation replaces every body below and keeps every export.)
export const lexHooks = { refresh() { }, tab() { return ''; } };
export const LEX_ACT = {};
export const lexBusy = () => false;
export function renderLex() { const el = document.querySelector('#v-lex'); if (el) el.innerHTML = '<div class="top"><h1 class="ru">Словарь<small>The dictionary is on its way</small></h1></div>'; }
export function lexEntrySheet(id) { }
export const lexRows = () => [];
export const lexHomeCard = () => '';
export const lexStatsHtml = () => '';
