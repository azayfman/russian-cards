// The guided lesson as data: how a lesson divides into short parts, and the steps of each part. No page and no storage here,
// so tools/test/guide.test.mjs can walk every lesson.
//
// GROUPS says which sentence-drill rules (the tags of data/lab/s<lesson>.json) practice which section of the lesson's grammar
// notes: "section rule rule", where a section is its place in the notes, counted from 0. A section without a rule of its own is
// read together with the one before it. Rules not named here follow at the end, each with its own short explanation.
export const GROUPS = {
  1: '0 da.net kto.eto|1 i.a dom', 2: '0 gender pair|1 moj tvoj nash vash|2 ne.net', 3: '0 pl|1 chej ego moi|2 where3|3 odin',
  4: '0 pl.irr pl.only|1 tozhe gospodin eto4', 5: '0 adj kakoj|1 ord|2 prep vna', 6: '0 byl|1 zhit rabotat|2 etot tot eto.etot|3 when days',
  7: '0 conj1 conj2|1 acc acc.pron kogo|2 imp|3 po po2', 8: '0 days v.vo|1 past|2 acc.adj|3 est8',
  9: '0 kuda.gde doma zdes gde.kuda|1 idti|2 adv|3 mozhno', 11: '0 freq kazhd|1 hodit|2 o.prep o.ob|3 u.est|4 oba takoj|5 nrav lyubit',
  12: '0 ezdit transport|1 loc.u|2|3 neg|4 conj12', 13: '0 letat plavat|1 adj.prep|2 chas day.part|3 igrat|4 conj13 acc13',
  14: '0 asp.past|1 budu budu.conj fut.pf|2|3 months|4 approx', 16: '0 refl.choice uchit refl.conj refl.past|1 gen.of gen.do gen.posle gen.iz|2',
  17: '0 inf.proc inf.once|1 imp.do imp.dont imp.form|2 conj.pf past.pf|3 part',
  18: '0 num24 dva|1 net netpron netpast|2 u upron|3 asp.dur asp.za asp.once|4 lets|5 cmp',
  19: '0 nado|1 iz s ot izsot|2 u.okolo|3 poiti poiti.past po.while|4 time3 acc.time cherez|5 poltora poltora.n|6 pos.sg pos.pl pos.conj',
  21: '0 gen.adj.m gen.adj.f|1 kot.nom kot.case|2 when.asp|3 dates|4 age.who age.let|5 drug', 22: '0 dat.m dat.f dat.pron|1 nrav.who nrav.verb|2 k po',
  23: '0 ins.m ins.f ins.pron ins.adj|1 s.or.not|2 dolzhen moch.umet moch.conj byl.dolzhen',
  24: '0 my.s|1 place.ins place.which kuda.gde|2 recip|3 names|4 came.m came.f came.pl came.conj came.asp came.case',
  26: '0 cmp cmp.gen|1|2 dat.pl po.pl dat.pl.adj|3 nuzhen nuzhen.dat|4 svoj svoj.ego', 27: '0 gp.ov gp.ej gp.zero gp.adj|1 amount num5 hvat|2 acc.pl',
  28: '-1 pref.m pref.f pref.car pref.asp pref.fut pref.pres|0 pref.prep pref.case|1', 29: '0 ins.pl ins.pl.adj|1|2 they',
  30: '0 prep.pl prep.pl.adj|1 zdorov bolen gotov zanyat dovolen|2 bolit u.kogo feel|3 pust', 32: '0 carry carry.pl nosit carry.past carry.conj|1 idiom|2 samyj|3 zhe',
  33: '0 bring bring.f bring.asp bring.conj|1 chtoby.inf chtoby.past|2|3|4|5 to.nibud', 34: '-1 pa.pres pa.past pp.pres pp.past|0',
  35: '0 short short.long agent|1|2 num.case', 37: '0 coll coll.gen vdvoem|1 clock clock.bez', 38: '0 va.impf va.pf va.pair|1 obj2'
};
export const WORDS = 7, RULES = 3;      // the most new words in a part (one more when a lesson divides that way), and rules

// The notes of a lesson, section by section: [{h, body}]; sections[-1 + 1] is the text before the first heading.
export function sections(body) {
  const out = [{ h: '', body: '' }];
  for (const line of String(body || '').split('\n')) if (/^# /.test(line)) out.push({ h: line.slice(2).trim(), body: '' }); else out.at(-1).body += line + '\n';
  out[0].body = out[0].body.trim(); return out;
}
// The words of this lesson a translation sentence uses. "7.12" is word 12 of lesson 7.
export const wordsOf = (item, n) => (item[8] || []).map(x => { const [a, b] = String(x).split('.'); return b === undefined ? +a : +a === n ? +b : -1; }).filter(i => i >= 0);
export function rng(seed) {      // the same lesson always divides the same way, so a part can be resumed
  let a = seed >>> 0; return n => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) % n; };
}
const even = (a, max) => { const k = Math.max(1, Math.ceil(a.length / max)), out = []; for (let i = 0; i < k; i++) out.push(a.slice(Math.round(i * a.length / k), Math.round((i + 1) * a.length / k))); return out; };

// n: the lesson; count: how many words it has; lab: data/lab/s<n>.json; tr: data/tr/t<n>.json; notes: sections() of its grammar.
// Returns [{secs, tags, words, more}]: note sections, rules by their place in lab.tags, words by their place in the word list;
// more: a part with new words only, which goes over the rules of the part before it.
export function planParts(n, count, lab, tr, notes) {
  const at = id => lab.tags.findIndex(t => t[0] === id), used = new Set(), parts = [];
  const add = (secs, tags) => even(tags, RULES).forEach((t, i) => parts.push({ secs: i ? [] : secs, tags: t, words: [], more: false }));
  for (const g of (GROUPS[n] || '').split('|').filter(Boolean)) {
    const [sec, ...ids] = g.split(' '), tags = ids.map(at).filter(i => i >= 0); tags.forEach(i => used.add(i));
    if (tags.length || !parts.length) add([+sec], tags); else parts.at(-1).secs.push(+sec);
  }
  if (notes[0].body && parts.length && !parts[0].secs.includes(-1)) parts[0].secs.unshift(-1);
  const rest = lab.tags.map((_, i) => i).filter(i => !used.has(i)); if (rest.length) add([], rest);
  // Enough parts for the words: first by giving rules a part of their own, then with parts of new words only.
  const want = Math.ceil(count / (WORDS + 1));
  while (parts.length < want) {
    const big = parts.reduce((a, p) => p.tags.length > a.tags.length ? p : a), i = parts.indexOf(big); if (big.tags.length < 2) break;
    const half = Math.ceil(big.tags.length / 2); parts.splice(i + 1, 0, { secs: [], tags: big.tags.splice(half), words: [], more: false });
  }
  for (let i = parts.length, k = 0; i < want; i++, k++) parts.splice(Math.min(parts.length, 2 * k + 1), 0, { secs: [], tags: parts[Math.min(parts.length - 1, 2 * k)].tags.slice(), words: [], more: true });
  // A word goes to the part whose rules its sentences practice; the words with the least choice are placed first.
  const id = lab.tags.map(t => t[0]), fits = Array.from({ length: count }, () => new Map());
  for (const it of tr.items) for (const w of wordsOf(it, n)) if (w < count) { const t = tr.secs[it[1]]?.[0]; fits[w].set(t, (fits[w].get(t) || 0) + 1); }
  const score = (w, p) => p.tags.reduce((a, t) => a + (fits[w].get(id[t]) || 0), 0), room = i => Math.floor((i + 1) * count / parts.length) - Math.floor(i * count / parts.length);
  const order = fits.map((_, w) => [w, parts.filter(p => score(w, p)).length || 99]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  for (const [w] of order) {
    let best = -1, top = -1; parts.forEach((p, i) => { const free = room(i) - p.words.length; if (free <= 0) return; const s = score(w, p) * 10 + free; if (s > top) { top = s; best = i; } });
    parts[best].words.push(w);
  }
  for (const p of parts) p.words.sort((a, b) => a - b);
  return parts;
}

// Sentences that between them use every one of these words: short and simple ones first, on the part's own rules when there are any.
export function cover(words, n, tr, tagIds, skip = new Set()) {
  const left = new Set(words), out = [];
  while (left.size) {
    let best = null, top = -1e9;
    for (const it of tr.items) {
      const hits = wordsOf(it, n).filter(w => left.has(w)).length; if (!hits || out.includes(it)) continue;
      const s = hits * 6 + (tagIds.includes(tr.secs[it[1]]?.[0]) ? 4 : 0) - it[2].split(' ').length - it[6] * 2 - (skip.has(it[0]) ? 3 : 0); if (s > top) { top = s; best = it; }
    }
    if (!best) break; out.push(best); for (const w of wordsOf(best, n)) left.delete(w);
  }
  return out;
}

// The steps of part k (k = parts.length is the closing part). Each is {k: kind, …}:
//   meet w · mean w (Russian → meaning) · word w (meaning → Russian) · hear w · note · fill it · build it · write w · say it
// typable: words short enough to type. missed: words missed in earlier parts, for the closing part.
export function planSteps(n, parts, k, lab, tr, { typable = () => true, missed = [] } = {}) {
  const r = rng(n * 1000 + k), out = [], ids = lab.tags.map(t => t[0]), of = t => lab.items.filter(it => it[1] === t);
  const some = (a, m) => { const b = a.slice(), o = []; while (b.length && o.length < m) o.push(b.splice(r(b.length), 1)[0]); return o; };
  const drills = (t, turn, m) => { const a = of(t), s = rng(n * 1000 + t)(a.length); return Array.from({ length: Math.min(m, a.length) }, (_, i) => a[(s + turn * 2 + i) % a.length]); };
  if (k >= parts.length) {
    const tags = parts.filter(p => !p.more).flatMap(p => p.tags), all = parts.flatMap(p => p.words), first = missed.filter(w => all.includes(w)), pool = all.filter(w => !first.includes(w));
    const words = [...first.slice(0, 10), ...some(pool, Math.max(4, 10 - first.length))], lines = some(tr.items.filter(it => it[6] < 3), 7);
    words.forEach((w, i) => out.push({ k: i < 6 && typable(w) ? 'write' : i % 2 ? 'hear' : 'word', w }));
    some(tags, 10).forEach(t => out.push({ k: 'fill', it: drills(t, 1, 1)[0], t }));
    lines.forEach((it, i) => out.push({ k: i < 4 ? 'build' : 'say', it }));
    return out;
  }
  const p = parts[k], before = parts.slice(0, k).filter(q => q.more && q.tags.some(t => p.tags.includes(t))).length;
  for (const g of even(p.words, 3)) { g.forEach(w => out.push({ k: 'meet', w })); some(g, g.length).forEach(w => out.push({ k: 'mean', w })); }
  some(p.words, p.words.length).forEach((w, i) => out.push({ k: i % 2 ? 'hear' : 'word', w }));
  if (!p.more) out.push({ k: 'note' });
  for (const t of p.tags) for (const it of drills(t, p.more ? 1 + before : 0, 2)) out.push({ k: 'fill', it, t });
  const lines = cover(p.words, n, tr, p.tags.map(t => ids[t])); lines.forEach(it => out.push({ k: 'build', it }));
  some(p.words.filter(typable), 3).forEach(w => out.push({ k: 'write', w }));
  const last = lines.slice().sort((a, b) => a[2].length - b[2].length)[0]; if (last) out.push({ k: 'say', it: last });
  return out;
}

// The words of a sentence as tiles, with two that do not belong: other forms of its own words when the lesson has some.
const bare = w => w.replace(/\u0301/g, '').toLowerCase();
export const tokens = s => s.split(/\s+/).map(w => w.replace(/^[«"„(]+|[.,!?…:;»")]+$/g, '')).filter(w => /[\p{L}\d]/u.test(w));
export function tiles(it, tr, pick) {
  const own = tokens(it[2]), have = new Set(own.map(bare)), other = [...new Map(tr.items.flatMap(x => tokens(x[2])).filter(w => !have.has(bare(w)) && !/^\p{Lu}/u.test(w)).map(w => [bare(w), w])).values()];
  const stem = w => bare(w).slice(0, Math.max(3, bare(w).length - 2)), near = other.filter(w => own.some(o => bare(o).length > 3 && stem(o) === stem(w)));
  const extra = []; for (const a of [near, other]) while (extra.length < 2 && a.length) { const w = a.splice(pick(a.length), 1)[0]; if (!extra.includes(w)) extra.push(w); }
  const all = [...own, ...extra]; for (let i = all.length - 1; i > 0; i--) { const j = pick(i + 1); [all[i], all[j]] = [all[j], all[i]]; }
  return all;
}

// Saved places, from this device or a backup: {lesson: {d: {part: [right, asked, when]}, now: {p, i, l, m, r, t} | absent, w: [missed words], at}}.
const int = (x, max) => Number.isInteger(x) && x >= 0 && x <= max, ints = (a, max, len) => Array.isArray(a) ? [...new Set(a.filter(x => int(x, max)))].slice(0, len) : [];
export function saneGuide(j) {
  const o = {}; if (!j || typeof j !== 'object' || Array.isArray(j)) return o;
  for (const n of Object.keys(j)) {
    const g = j[n]; if (!/^\d{1,3}$/.test(n) || !g || typeof g !== 'object') continue; const x = { d: {}, w: ints(g.w, 300, 60), at: Number.isFinite(g.at) && g.at > 0 ? g.at : 0 };
    if (g.d && typeof g.d === 'object') for (const p of Object.keys(g.d)) { const v = g.d[p]; if (/^\d{1,2}$/.test(p) && Array.isArray(v) && int(v[0], 200) && int(v[1], 200) && v[0] <= v[1] && Number.isFinite(v[2])) x.d[p] = v.slice(0, 3); }
    const c = g.now; if (c && int(c.p, 60) && int(c.i, 400) && int(c.l, 200) && int(c.r, 200) && int(c.t, 200) && c.r <= c.t) x.now = { p: c.p, i: c.i, l: c.l, m: ints(c.m, 200, 200), r: c.r, t: c.t };
    o[n] = x;
  }
  return o;
}
// Two copies: every finished part of either (the later result), and the place and missed words of the one used last.
export function mergeGuide(a, b) {
  const o = saneGuide(a), q = saneGuide(b);
  for (const n in q) {
    if (!o[n]) { o[n] = q[n]; continue; } const d = { ...o[n].d };
    for (const p in q[n].d) if (!d[p] || q[n].d[p][2] > d[p][2]) d[p] = q[n].d[p];
    o[n] = { ...(q[n].at > o[n].at ? q[n] : o[n]), d };
  }
  return o;
}
