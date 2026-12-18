// Translation mode: type a sentence in the other language, in both directions; the answer is checked against every
// accepted wording (js/trmatch.js). This file is a stub: the hooks below are already wired into main.js, views.js and lab.js.
export const TR_ACT = {};                         // data-act handlers, merged into the app's action table
export const trHooks = { refresh() { }, tab() { return ''; } };      // set by main.js: redraw the current tab, name of the current tab
export const trHome = () => '';                   // HTML for the Study screen (after the practice modes)
export const trLabRow = () => '';                 // HTML for the Texts screen (after the sentence drills)
export const trBusy = () => false;                // true while a translation session is on screen
export const trExport = () => null;               // what a backup should carry (or null)
export function trImport(j, replace) { }          // the same object back from a backup
export function trReset() { }                     // "reset all progress"
