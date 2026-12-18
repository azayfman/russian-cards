// Dictionary mode: the whole OpenRussian word list as a deck of its own, switched on and off by category, level and
// frequency. This file is a stub: the hooks below are already wired into main.js.
export const OR_ACT = {};                         // data-act handlers, merged into the app's action table
export async function orBoot() { }                // runs once after the course data has loaded, before the first screen
export const orExport = () => null;               // what a backup should carry (or null)
export function orImport(j, replace) { }          // the same object back from a backup
export function orReset() { }                     // "reset all progress"
