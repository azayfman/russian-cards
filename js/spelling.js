// Typos are a practice aid shared by vocabulary and whole translations.
// The caller normalizes words in the appropriate language before comparing.
import { knownEnglish, knownRussian } from './lexicon.js';

// Optimal string alignment. An adjacent transposition costs one edit.
// Closest-answer feedback also needs the exact distance outside the typo range.
export function lev(a, b, cap = 2) {
  if (Math.abs(a.length - b.length) > cap) return 9;
  let older, prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j-1] + 1, prev[j-1] + Number(a[i-1] !== b[j-1]));
      if (older && j > 1 && a[i-1] === b[j-2] && a[i-2] === b[j-1])
        row[j] = Math.min(row[j], older[j-2] + 1);
    }
    older = prev;
    prev = row;
  }
  return prev[b.length];
}

export function spellingSlip(typed, expected, ru) {
  const limit = expected.length >= 9 ? 2 : expected.length >= 5 ? 1 : 0;
  if (!limit || typed === expected || Math.abs(typed.length - expected.length) > limit ||
      /\d/.test(typed) || /\d/.test(expected)) return false;
  if (ru) {
    // Protect case, agreement and verb endings even on an unseen inflection.
    const prefix = Math.min(typed.length, expected.length) - 2;
    if (typed.slice(0, prefix) === expected.slice(0, prefix) || knownRussian(typed)) return false;
    // A short prefix can change the verb entirely (читаю / считаю).
    if (typed.endsWith(expected) || expected.endsWith(typed) ||
        /^н[еи]/.test(typed) !== /^н[еи]/.test(expected)) return false;
  } else if (knownEnglish(typed) || ['s', 'es'].some(s => typed === expected + s || expected === typed + s)) {
    return false;
  }
  return lev(typed, expected) <= limit;
}

// Card answers may contain several words. A long phrase must never turn
// a short word, a missing preposition or a number into a spelling slip.
export function phraseSlip(typed, expected, ru) {
  if (!typed || !expected || typed === expected || Math.abs(typed.length - expected.length) > 2) return false;
  const actual = typed.split(' '), target = expected.split(' ');
  if (actual.length !== target.length) return false;
  let edits = 0;
  for (let i = 0; i < actual.length; i++) {
    if (actual[i] === target[i]) continue;
    if (!spellingSlip(actual[i], target[i], ru)) return false;
    edits += lev(actual[i], target[i]);
    if (edits > 2) return false;
  }
  return edits > 0;
}

export const spellingHint = 'Check the spelling. Try a correction or check again to use your typo allowance.';
