// Sentence translation checking: answer patterns, the text they accept, and the nearest accepted answer.
// (Placeholder: the real implementation replaces every body below and keeps every export.)
export function parseSource(text) { return { items: [], errors: [] }; }
export function compile(patterns, lang) { return { lang, patterns }; }
export function check(matcher, input, opts) { return { ok: false, kind: 'wrong', best: '', dist: 0, diff: [] }; }
export function canonical(patterns) { return ''; }
export function expand(patterns, lang, limit) { return []; }
export function countPaths(patterns) { return 0; }
export function normalize(text, lang) { return [[]]; }
