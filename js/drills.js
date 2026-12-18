// Trainers: focused drills on one skill each (stress, spelling, gender, cases, aspect pairs, numbers, sentences, speaking, alphabet).
import { $, $$, esc, ic, ruH, rnd, shuffle, plain, norm, pick as pickOne, VOWELS, vowelCount, ACU, clamp, wait, sayClean } from './util.js';
import { S, META, save } from './store.js';
import { D, CARDS, DICT, loadDict, loadSentences, deckCards, LESSONS, ruOf, PRON, REV } from './data.js';
import { sfx, hap, speak, stopSpeak, playBlob, applySession } from './audio.js';
import { SES, MODES, sbody, sfoot, record, afterAnswer, advance, qCard, optsHtml, showType, makeQ, mcOptions, react, sealFx, normA, hooks, updHead, PRAISE, tinAttr, checkTyped, diffHtml } from './session.js';
import { toast, sparkAt, pulse } from './ui.js';

export const DRILLS = [
  ['stress', 'Stress', 'Tap the stressed vowel', 'music'], ['spell', 'Spell', 'Build the word', 'puzzle'], ['gender', 'Gender', 'Он, она́, оно́', 'swap'],
  ['cases', 'Cases', 'Decline the noun', 'layers'], ['agree', 'Agreement', 'Match adjective to noun', 'copy'], ['verbs', 'Conjugate', 'Fill the verb table', 'list'],
  ['past', 'Past tense', 'Он, она́, оно́, они́', 'clock'], ['pairs', 'Aspect', 'Find the partner', 'repeat'],
  ['numbers', 'Numbers', 'Hear it, write it', 'hash'], ['cloze', 'Sentences', 'Fill the gap', 'text'], ['build', 'Word order', 'Rebuild the sentence', 'sort'], ['dictation', 'Dictation', 'Hear a sentence, build it', 'ear'],
  ['speak', 'Speak', 'Record and compare', 'mic'], ['alphabet', 'Alphabet', 'Letters and sounds', 'keyboard'], ['script', 'Handwriting', 'Read cursive', 'pencil'],
];
// The headword of a card with its stress mark kept ("кни́га (f.)" -> "кни́га"); '' if it is not one plain word.
export function headAcc(ru) { const s = ru.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\+\s*[A-Za-z.]+/g, ' ').split(/\s*(?:\/|,|;|–| - )\s*/)[0].replace(/[A-Za-z.!?…:«»"]+/g, ' ').replace(/\s+/g, ' ').trim(); return /^[а-яёА-ЯЁ́-]+$/.test(s) ? s : ''; }
const oneWord = c => c.t === 'v' && !!headAcc(c.ru);
const drillRec = (c, ok, o = {}) => record(c, ok ? 3 : 1, { srs: false, xp: ok ? (o.xp || 6) : 1, stat: o.stat, typed: o.typed, form: o.form });
const nextBtn = (s, c, ok, delay) => { const go = () => { if (SES !== s) return; s.go = null; advance(c, !ok && S.requeue && (s.tries[c.id] = (s.tries[c.id] || 0) + 1) < 3); }; if (ok && S.autoAdv) { s.timer = setTimeout(go, delay || S.advMs); sfoot.innerHTML = ''; } else { s.go = go; sfoot.innerHTML = `<div class="frow"><button class="btn p" data-act="cont">Continue</button></div>`; } };
const fb = (ok) => { sfx(ok ? 'good' : 'wrong', SES.combo); hap(ok ? 'light' : 'bad'); react(ok); sealFx(ok); };

// ----- stress
MODES.stress = {
  drill: true, need: 'Needs words of two or more syllables', filter: c => { const w = headAcc(c.ru); return c.t === 'v' && w && vowelCount(w) >= 2 && (w.includes(ACU) || /ё/i.test(w)) && !w.includes('-'); },
  start() { const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } },
  show(c) {
    const s = SES, w = headAcc(c.ru), letters = []; let stress = -1;
    for (const ch of w) { if (ch === ACU) { stress = letters.length - 1; continue; } letters.push(ch); if (/ё/i.test(ch) && stress < 0 && !w.includes(ACU)) stress = letters.length - 1; }
    s.cur = { base: c, stress, done: false, say: w };
    sbody.innerHTML = `<div class="qcard"><div class="qlabel">Where is the stress?</div><div class="sy">${letters.map((ch, i) => `<button class="${VOWELS.includes(ch) ? 'v' : ''}" ${VOWELS.includes(ch) ? `data-act="sy" data-i="${i}"` : 'disabled'}>${esc(ch)}</button>`).join('')}</div><div class="q-sub">${esc(c.en)}</div><div class="cbtns"><button data-act="say" data-say="${esc(w)}" data-force="1" aria-label="Listen">${ic('speaker')}</button></div></div><p class="note" style="text-align:center">Tap the vowel that carries the stress. The speaker gives it away, so try without first.</p>`; sfoot.innerHTML = '';
  }
};
export function stressTap(i) {
  const s = SES, q = s.cur; if (!q || q.done || q.stress == null) return; q.done = true; const ok = i === q.stress, bs = $$('.sy button', sbody);
  bs[q.stress].classList.add('ok'); if (!ok) bs[i].classList.add('no'); drillRec(q.base, ok, { stat: 'stress' }); fb(ok); speak(q.say, { force: true }); nextBtn(s, q.base, ok, Math.max(S.advMs, 1100));
}

// ----- spell (letter tiles)
MODES.spell = {
  drill: true, need: 'Needs single words of 2–14 letters', filter: c => { const w = plain(headAcc(c.ru)); return c.t === 'v' && w.length >= 2 && w.length <= 14; },
  start() { const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } },
  show(c) {
    const s = SES, w = plain(headAcc(c.ru)).toLowerCase(), extra = shuffle([...'аеиостнрлвкмпдуяыьбгчйхжшюцщэфъё'].filter(ch => !w.includes(ch))).slice(0, Math.min(3, Math.max(1, 10 - w.length)));
    const tiles = shuffle([...w, ...extra]); s.cur = { base: c, w, tiles, used: [], done: false, say: headAcc(c.ru) };
    sbody.innerHTML = `<div class="qcard"><div class="qlabel">Spell it in Russian</div><div class="q-main en${c.en.length > 40 ? ' sm' : ''}">${esc(c.en)}</div><div class="cbtns"><button data-act="say" data-say="${esc(s.cur.say)}" data-force="1" aria-label="Listen">${ic('speaker')}</button></div></div><div class="slots" id="slots"></div><div class="bank" id="bank">${tiles.map((ch, i) => `<button class="tl" data-act="tl" data-i="${i}">${esc(ch)}</button>`).join('')}</div><div id="res"></div>`;
    sfoot.innerHTML = `<div class="frow"><button class="btn s" data-act="skip">Don’t know</button><button class="btn p" data-act="check">Check</button></div>`; s.cur.check = giveUp => spellCheck(giveUp);
  }
};
function spellDraw() { const q = SES.cur; $('#slots').innerHTML = q.used.map((ti, k) => `<button class="tl" data-act="untl" data-k="${k}">${esc(q.tiles[ti])}</button>`).join(''); $$('#bank .tl').forEach((b, i) => b.classList.toggle('used', q.used.includes(i))); }
export function tileTap(i) { const q = SES.cur; if (!q || q.done || !q.tiles || q.used.includes(i)) return; q.used.push(i); sfx('tile'); hap(); spellDraw(); if (q.used.length === q.w.length && q.used.map(t => q.tiles[t]).join('') === q.w) spellCheck(false); }
export function tileBack(k) { const q = SES.cur; if (!q || q.done || !q.tiles) return; q.used.splice(k, 1); sfx('untile'); hap(); spellDraw(); }
function spellCheck(giveUp) {
  const s = SES, q = s.cur; if (q.done) return; const got = q.used.map(t => q.tiles[t]).join(''); if (!giveUp && !got) return; const ok = !giveUp && got === q.w; q.done = true;
  $('#slots').classList.add(ok ? 'ok' : 'no'); if (!ok) $('#res').innerHTML = `<div class="res no"><b>${giveUp ? 'Here it is' : 'Not quite'}</b><span class="ans ru">${ruH(q.say)}</span></div>`;
  drillRec(q.base, ok, { typed: true, xp: 8 }); fb(ok); speak(q.say, { force: true }); nextBtn(s, q.base, ok, Math.max(S.advMs, 1000));
}

// ----- gender
const GQ = [['m', 'он', 'masculine'], ['f', 'она́', 'feminine'], ['n', 'оно́', 'neuter']];
MODES.gender = {
  drill: true, need: 'Needs nouns', filter: c => c.t === 'v' && c.pos === 'n' && 'mfn'.includes(c.g || 'x') && !!headAcc(c.ru) && !/pl\. only|\(pl\.\)/.test(c.ru),
  start() { const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } },
  show(c) {
    const s = SES, w = headAcc(c.ru); s.cur = { base: c, g: c.g, done: false, say: w, gq: true };
    sbody.innerHTML = `<div class="qcard"><div class="qlabel">Which gender?</div><div class="q-main ru">${ruH(w)}</div><div class="q-sub">${esc(c.en)}</div><div class="cbtns"><button data-act="say" data-say="${esc(w)}" data-force="1" aria-label="Listen">${ic('speaker')}</button></div></div><div class="opts">${GQ.map((g, i) => `<button class="opt ru" data-act="gpick" data-g="${g[0]}"><kbd>${i + 1}</kbd><span>${ruH(g[1])} <small style="font:500 14px var(--fb);color:var(--mute)">· ${g[2]}</small></span></button>`).join('')}</div><div id="res"></div>`; sfoot.innerHTML = '';
  }
};
export function genderPick(g) {
  const s = SES, q = s.cur; if (!q || q.done || !q.gq) return; q.done = true; const ok = g === q.g; $$('.opt', sbody).forEach(b => { const bg = b.dataset.g; b.classList.add(bg === q.g ? 'ok' : bg === g ? 'no' : 'dim'); });
  if (!ok) { const w = plain(q.say).toLowerCase(), end = w.slice(-1), why = end === 'ь' ? 'Words in -ь can be masculine or feminine and have to be learned.' : 'ая'.includes(end) ? (q.g === 'm' ? 'It names a male person, so it is masculine despite its ending.' : 'Most words in -а / -я are feminine.') : 'оеё'.includes(end) ? 'Words in -о / -е are neuter.' : end === 'я' && w.endsWith('мя') ? 'The few words in -мя are neuter.' : 'Words ending in a consonant are masculine.'; $('#res').innerHTML = `<div class="res no"><small style="margin:0">${why}</small></div>`; }
  drillRec(q.base, ok, { stat: 'gender' }); fb(ok); nextBtn(s, q.base, ok);
}

// ----- cases
const CASES = [['Nominative', 'кто? что?'], ['Genitive', 'кого́? чего́?'], ['Dative', 'кому́? чему́?'], ['Accusative', 'кого́? что?'], ['Instrumental', 'кем? чем?'], ['Prepositional', 'о ком? о чём?']];
const CASE_FROM = { sg: [0, 16, 22, 7, 23, 5], pl: [3, 27, 26, 27, 29, 30] };      // the lesson that introduces each case form
export const caseAllowed = () => { const out = []; for (const num of ['sg', 'pl']) CASE_FROM[num].forEach((ls, ci) => { if ((S.caseSet === 'all' || S.cur >= ls) && !(num === 'sg' && ci === 0)) out.push([num, ci]); }); return out.length ? out : [['sg', 5]]; };
MODES.cases = {
  drill: true, noSrs: true, need: 'Needs nouns with declension tables', filter: c => c.t === 'v' && c.pos === 'n' && c.lem && DICT && DICT.n[c.lem] && !(DICT.n[c.lem][2] & 1),
  start() { const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } s.allowed = s.opts.caseOnly ? [s.opts.caseOnly] : caseAllowed(); },
  show(c) {
    const s = SES, d = DICT.n[c.lem], [, , flags, sg, pl] = d; let opts = s.allowed.filter(([num, ci]) => (num === 'sg' ? sg[ci] && !(flags & 4) : pl[ci] && !(flags & 2)));
    if (!opts.length) opts = [['sg', 1]]; const [num, ci] = pickOne(opts), ans = (num === 'sg' ? sg : pl)[ci], nom = sg[0] || pl[0];
    const q = s.cur = { base: c, kind: 'case', ans, ruAns: true, say: ans, label: `${CASES[ci][0]} ${num === 'sg' ? 'singular' : 'plural'}`, stat: 'cases', done: false };
    q.promptHtml = `<div class="q-main ru">${ruH(nom)}</div><div class="q-sub">${esc(c.en)}<br><span class="ru" style="font-weight:700;color:var(--card-ink)">${ruH(CASES[ci][1])}</span></div>`;
    if (S.caseMode === 'type') { q.show = 'case'; q.hints = 0; showType(q, qCard(q)); return; }
    const all = [...new Set([...sg, ...pl].filter(f => f && f !== ans))]; q.opts = shuffle([ans, ...shuffle(all).slice(0, 3)]);
    if (q.opts.length < 2) q.opts.push(nom + 'ов'); sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = '';
  }
};

// ----- adjective and noun agreement
const GI = { m: 0, f: 1, n: 2 }, HOW = [['како́й?', 'како́го?', 'како́му?', 'како́й? како́го?', 'каки́м?', 'о како́м?'], ['кака́я?', 'како́й?', 'како́й?', 'каку́ю?', 'како́й?', 'о како́й?'], ['како́е?', 'како́го?', 'како́му?', 'како́е?', 'каки́м?', 'о како́м?'], ['каки́е?', 'каки́х?', 'каки́м?', 'каки́е? каки́х?', 'каки́ми?', 'о каки́х?']];
// The adjective form that goes with a noun: row 0-2 by gender or 3 for plural, then the case. An animate masculine or plural noun takes the genitive form in the accusative.
const adjForm = (decl, row, ci, animate) => ci === 3 && row !== 1 ? (row === 2 ? decl[2][0] : decl[row][animate ? 1 : 0]) : decl[row][ci];
MODES.agree = {
  drill: true, noSrs: true, need: 'Needs adjectives with declension tables', filter: c => c.t === 'v' && c.pos === 'a' && c.lem && DICT && DICT.a[c.lem] && DICT.a[c.lem][2] && DICT.a[c.lem][2][0][0],
  start() {
    const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; }
    const ok = c => c.t === 'v' && c.pos === 'n' && c.lem && DICT.n[c.lem] && !DICT.a[c.lem] && GI[DICT.n[c.lem][0]] != null && !(DICT.n[c.lem][2] & 1) && !/(ого|его)$/.test(plain(DICT.n[c.lem][3][1] || '')) && !/(ая|яя)$/.test(plain(DICT.n[c.lem][3][0] || '')) && !/^(один|два|три|четыре|сорок|сто|.*(ять|емь|дцать|десят|сот))$/.test(plain(DICT.n[c.lem][3][0] || '').toLowerCase()) && !/\s/.test(plain(DICT.n[c.lem][3][0] || DICT.n[c.lem][4][0] || ' '));
    s.nouns = s.pool.filter(ok); if (s.nouns.length < 8) s.nouns = deckCards({ lessons: LESSONS().filter(n => n <= Math.max(S.cur, 5)), types: { v: true, c: false, f: false } }).filter(ok);
    s.allowed = s.opts.caseOnly ? [s.opts.caseOnly] : [['sg', 0], ['pl', 0], ...caseAllowed()];
  },
  show(c) {
    const s = SES, decl = DICT.a[c.lem][2]; let n, d, num, ci, noun;
    const near = s.nouns.filter(x => x.n === c.n);
    for (let i = 0; i < 40 && !noun; i++) { n = pickOne(near.length >= 3 && Math.random() < .7 ? near : s.nouns); d = DICT.n[n.lem]; [num, ci] = pickOne(s.allowed); if (num === 'sg' && (d[2] & 4)) num = 'pl'; if (num === 'pl' && (d[2] & 2)) num = 'sg'; noun = (num === 'sg' ? d[3] : d[4])[ci]; if (noun && num === 'sg' && ci === 5 && /[ую]$/.test(plain(noun))) noun = null; }      // «в лесу» is a locative: not what «о» takes
    if (!noun) { n = s.nouns[0]; d = DICT.n[n.lem]; num = d[3][0] ? 'sg' : 'pl'; ci = 0; noun = (num === 'sg' ? d[3] : d[4])[0]; }
    const row = num === 'pl' ? 3 : GI[d[0]], ans = adjForm(decl, row, ci, !!d[1]), prep = ci === 5 ? (/^[аиоуэ]/i.test(plain(ans)) ? 'об ' : 'о ') : '';      // the prepositional never stands alone
    const q = s.cur = { base: c, kind: 'case', ans, ruAns: true, say: prep + ans + ' ' + noun, label: `${CASES[ci][0]} ${num === 'sg' ? 'singular' : 'plural'}`, stat: 'agree', done: false };
    q.promptHtml = `<div class="q-main ru sm">${prep}<span style="display:inline-block;min-width:64px;border-bottom:3px solid var(--card-mute)">&nbsp;</span> ${ruH(noun)}</div><div class="q-sub"><b class="ru" style="color:var(--card-ink)">${ruH(decl[0][0])}</b> · ${esc(c.en)}<br>${esc(n.en)} · <span class="ru" style="font-weight:700;color:var(--card-ink)">${ruH(HOW[row][ci])}</span></div>`;
    q.after = () => { const m = $('.q-main', sbody); if (m) m.innerHTML = ruH(prep + ans + ' ' + noun); };
    if (S.caseMode === 'type') { q.show = 'case'; q.hints = 0; showType(q, qCard(q)); return; }
    const same = [0, 1, 2, 3].map(r => adjForm(decl, r, ci, !!d[1])), rest = shuffle(decl.flat().filter(Boolean));      // the other genders in this case first, then other cases
    q.opts = shuffle([...new Set([ans, ...same.filter(Boolean), ...rest])].slice(0, 4)); q.onPick = (i, ok) => { $$('.opt', sbody).forEach((b, k) => b.classList.add(q.opts[k] === q.ans ? 'ok' : k === i ? 'no' : 'dim')); q.after(); afterAnswer(q, ok, { stat: 'agree', xp: 7 }); };
    sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = '';
  }
};

// ----- past tense
const PAST_WHO = [['он', 0], ['она́', 1], ['оно́', 2], ['они́', 3], ['мы', 3], ['вы', 3], ['я (он)', 0], ['я (она́)', 1], ['ты (он)', 0], ['ты (она́)', 1]];
MODES.past = {
  drill: true, noSrs: true, need: 'Needs verbs with past-tense forms', filter: c => c.t === 'c' && c.vb.pa && c.vb.pa.filter(Boolean).length >= 3,
  start() { const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } },
  show(c) {
    const s = SES, vb = c.vb, who = pickOne(PAST_WHO.filter(w => vb.pa[w[1]])), ans = vb.pa[who[1]], subj = who[0].replace(/\s*\(.*\)/, '');
    const q = s.cur = { base: c, kind: 'case', ans, ruAns: true, say: plain(subj) + ' ' + ans, label: 'Past tense', stat: 'past', done: false };
    q.promptHtml = `<div class="q-main ru">${ruH(who[0])} …</div><div class="q-sub"><b class="ru" style="color:var(--card-ink)">${ruH(vb.i)}</b> · ${esc(c.en)} · ${vb.a === 'pf' ? 'perfective' : 'imperfective'}</div>`;
    if (S.caseMode === 'type') { q.show = 'case'; q.hints = 0; showType(q, qCard(q)); return; }
    q.opts = shuffle([...new Set(vb.pa.filter(Boolean))]); q.onPick = (i, ok) => { $$('.opt', sbody).forEach((b, k) => b.classList.add(q.opts[k] === q.ans ? 'ok' : k === i ? 'no' : 'dim')); const m = $('.q-main', sbody); if (m) m.innerHTML = ruH(subj + ' ' + ans); afterAnswer(q, ok, { stat: 'past', xp: 7 }); };
    sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = '';
  }
};

// ----- aspect pairs
MODES.pairs = {
  drill: true, noSrs: true, need: 'Needs verbs with an aspect partner', filter: c => c.t === 'c' && c.vb.p && D.verbs[c.vb.p],
  start() { const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } },
  show(c) {
    const s = SES, pf = c.vb.a !== 'pf', q = s.cur = { base: c, card: c, kind: 'pair', show: 'ru', label: `Its ${pf ? 'perfective' : 'imperfective'} partner?`, promptHtml: `<div class="q-main ru">${ruH(c.vb.i)}</div><div class="q-sub">${esc(c.en)} · ${pf ? 'imperfective' : 'perfective'}</div>`, ans: D.verbs[c.vb.p].i, ruAns: true, say: c.vb.i, done: false };
    q.opts = mcOptions(q, 4); sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = '';
  }
};

// ----- numbers
const U = ['ноль', 'оди́н', 'два', 'три', 'четы́ре', 'пять', 'шесть', 'семь', 'во́семь', 'де́вять', 'де́сять', 'оди́ннадцать', 'двена́дцать', 'трина́дцать', 'четы́рнадцать', 'пятна́дцать', 'шестна́дцать', 'семна́дцать', 'восемна́дцать', 'девятна́дцать'];
const TENS = ['', '', 'два́дцать', 'три́дцать', 'со́рок', 'пятьдеся́т', 'шестьдеся́т', 'се́мьдесят', 'во́семьдесят', 'девяно́сто'], HUN = ['', 'сто', 'две́сти', 'три́ста', 'четы́реста', 'пятьсо́т', 'шестьсо́т', 'семьсо́т', 'восемьсо́т', 'девятьсо́т'];
function under1000(n, fem) { const out = []; if (n >= 100) { out.push(HUN[Math.floor(n / 100)]); n %= 100; } if (n >= 20) { out.push(TENS[Math.floor(n / 10)]); n %= 10; } if (n > 0) out.push(fem && n === 1 ? 'одна́' : fem && n === 2 ? 'две' : U[n]); return out; }
const form = (n, one, few, many) => { const a = n % 100, b = n % 10; return a >= 11 && a <= 14 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many; };
export function ruNumber(n, fem) {
  if (n === 0) return U[0]; const out = [];
  // one thousand and one million are said without the numeral: тысяча двести
  if (n >= 1e6) { const m = Math.floor(n / 1e6); out.push(...(m === 1 ? [] : under1000(m)), form(m, 'миллио́н', 'миллио́на', 'миллио́нов')); n %= 1e6; }
  if (n >= 1000) { const t = Math.floor(n / 1000); out.push(...(t === 1 ? [] : under1000(t, true)), form(t, 'ты́сяча', 'ты́сячи', 'ты́сяч')); n %= 1000; }
  out.push(...under1000(n, fem)); return out.join(' ');
}
const NUM_KINDS = [['hear', 'Hear → digits'], ['read', 'Words → digits'], ['write', 'Digits → words'], ['price', 'Prices'], ['time', 'Clock times']];
function numQ() {
  const max = S.numMax, kind = S.numKind;
  const r = () => { const x = Math.random(); return max <= 20 ? rnd(max + 1) : x < .25 ? rnd(Math.min(max, 20) + 1) : x < .55 ? rnd(Math.min(max, 100) + 1) : rnd(max + 1); };
  if (kind === 'time') { const h = rnd(24), m = pickOne([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, rnd(60)]); const words = ruNumber(h) + ' ' + form(h, 'час', 'часа́', 'часо́в') + (m ? ' ' + ruNumber(m, true) + ' ' + form(m, 'мину́та', 'мину́ты', 'мину́т') : ' ро́вно'); return { words, ans: h + ':' + String(m).padStart(2, '0'), hint: 'h:mm, for example 14:05', digits: true }; }
  if (kind === 'price') { const n = Math.max(1, r()); return { words: ruNumber(n) + ' ' + form(n, 'рубль', 'рубля́', 'рубле́й'), ans: String(n), hint: 'the amount in digits', digits: true }; }
  const n = r(); return { words: ruNumber(n), n, ans: kind === 'write' ? ruNumber(n) : String(n), digits: kind !== 'write', hint: kind === 'write' ? 'in Russian words' : 'in digits' };
}
MODES.numbers = {
  drill: true, noCards: true,
  start() { const s = SES, n = S.drillN || 15; s.q = Array.from({ length: n }, (_, i) => { const x = numQ(); return { id: 'num:' + i, t: 'n', ru: x.words, en: x.ans, n: 0, num: x }; }); s.total = n; },
  show(c) {
    const s = SES, n = c.num, kind = S.numKind, hear = kind === 'hear' || kind === 'price' || kind === 'time';
    const q = s.cur = { base: c, kind: 'num', ans: n.ans, ruAns: kind === 'write', say: n.words, label: NUM_KINDS.find(k => k[0] === kind)[1], done: false, stat: 'numbers' };
    const head = hear ? `<div class="qcard"><div class="qlabel">${q.label}</div><button class="lbig" data-act="say" data-say="${esc(plain(n.words))}" data-force="1" data-tts="1" aria-label="Play again">${ic('speaker')}</button><div><button class="chip" data-act="say" data-say="${esc(plain(n.words))}" data-rate=".65" data-force="1" data-tts="1">Slower</button></div><div id="lrev"></div></div>`
      : kind === 'read' ? `<div class="qcard"><div class="qlabel">${q.label}</div><div class="q-main ru sm">${ruH(n.words)}</div></div>` : `<div class="qcard"><div class="qlabel">${q.label}</div><div class="q-main">${esc(String(n.n))}</div></div>`;
    q.check = giveUp => {
      const inp = $('#tin'), val = inp.value.trim(); if (!giveUp && !val) return; let ok = false;
      const numN = v => normA(v, true).toLowerCase().replace(/ё/g, 'е').replace(/(^|\s)одна\s+(?=тысяча)/, '$1').replace(/(^|\s)один\s+(?=миллион)/, '$1');      // «одна тысяча» is right too
      if (!giveUp) ok = kind === 'write' ? numN(val) === numN(n.ans) : kind === 'time' ? val.replace(/[.\s]/g, ':').replace(/^0(\d:)/, '$1') === n.ans : val.replace(/[\s,.]/g, '') === n.ans;
      q.done = true; inp.classList.add(ok ? 'ok' : 'no'); inp.readOnly = true;
      $('#res').innerHTML = ok ? `<div class="res ok"><b class="ru">${ruH(pickOne(PRAISE))}</b><span class="ans ru" style="font-size:18px">${ruH(n.words)}</span></div>` : `<div class="res no"><b>${giveUp ? 'Here it is' : 'Not quite'}</b><span class="ans${kind === 'write' ? ' ru' : ''}">${kind === 'write' ? ruH(n.ans) : esc(n.ans)}</span><small class="ru" style="font-size:16px">${kind === 'write' ? (giveUp ? '' : 'You wrote: ' + diffHtml(val, plain(n.ans))) : ruH(n.words)}</small></div>`;
      drillRec(c, ok, { stat: 'numbers', typed: true, xp: 7 }); fb(ok); nextBtn(s, c, ok, Math.max(S.advMs, 900));
    };
    showType(q, head); const inp = $('#tin'); inp.placeholder = n.hint; inp.readOnly = false; inp.inputMode = n.digits && kind !== 'time' ? 'numeric' : 'text';
    sfoot.innerHTML = `<div class="frow"><button class="btn s" data-act="skip">Don’t know</button><button class="btn p" data-act="check">Check</button></div>`;
    if (hear) speak(plain(n.words), { force: true, tts: true });
  }
};
export const numKinds = NUM_KINDS;

// ----- sentences: fill the gap, rebuild the order
let SENT = null, SIDX = null;
export async function prepSentences() {
  if (SENT) return SENT; const [raw, extra] = await Promise.all([loadSentences(), fetch('data/examples.json').then(r=>r.json()).catch(()=>({}))]);
  if (SENT) return SENT;
  SENT = []; SIDX = {};
  const posOf = {}; for (const c of Object.values(CARDS)) if (c.t === 'v' && c.pos) posOf[norm(headAcc(c.ru))] ??= c.pos;
  const shape = (t, lem) => { t = plain(t).toLowerCase(); const l = norm(lem || ''); if (D.verbs[l] || (!posOf[l] && /(ть|ться|ти|чь)$/.test(l))) return /(ть|ться|ти|тись|чь|чься)$/.test(t) ? 'inf' : /(л|ла|ло|ли|лся|лась|лось|лись)$/.test(t) ? 'vpast' : 'vfin'; const p = posOf[l]; return p === 'a' ? 'adj' : p === 'n' ? 'noun' : 'other'; };
  for (const n in raw) for (const r of raw[n]) { const m = /\{([^}]+)\}/.exec(r[0]); const s = { n: +n, ru: r[0].replace(/[{}]/g, ''), en: r[1], target: m ? m[1] : null, lem: r[2] || (m ? norm(m[1]) : null), tpl: r[0] }; if (s.target) s.shape = shape(s.target, s.lem); SENT.push(s); if (s.lem) (SIDX[norm(s.lem)] ??= []).push(s); }
  hooks.exampleFor = c => { if (c.t !== 'v' || !SIDX) return null; if (c.ex) return [c.ex, c.exEn || ''];
    const key = norm(plain(headAcc(c.ru)) || c.key), a = SIDX[key];
    if (!a) return extra[c.n + ':' + key] || null; const s = a[(c.id.length + (c.n || 0)) % a.length]; return [s.ru, s.en, s.target]; };
  return SENT;
}
const sentCards = () => { const one = SES.opts && SES.opts.lesson, src = one ? (REV(one) || [one]) : S.lessons, ls = new Set(src), max = Math.max(...src.filter(n => n < 100), one ? 0 : S.cur); let a = SENT.filter(s => ls.has(s.n)); if (a.length < 6) a = SENT.filter(s => s.n <= max); return shuffle(a).slice(0, S.drillN || 15).map((s, i) => ({ id: 's:' + s.n + ':' + i, t: 's', n: s.n, ru: s.ru, en: s.en, s })); };
MODES.cloze = {
  drill: true, noCards: true, need: 'No sentences for these lessons yet',
  start() { const s = SES; s.q = sentCards().filter(c => c.s.target); s.total = s.q.length; },
  show(c) {
    const s = SES, t = c.s.target, blank = c.s.tpl.replace(/\{[^}]+\}/, '⟨____⟩');
    // wrong choices: the same kind of word (an infinitive against infinitives, a noun against nouns) from nearby lessons first
    const cand = SENT.filter(x => x.target && norm(x.target) !== norm(t)), same = x => x.shape === c.s.shape, gap = x => Math.abs(x.n - c.n), opts = [];
    for (const tier of [cand.filter(x => same(x) && gap(x) <= 3), cand.filter(x => same(x) && gap(x) <= 12), cand.filter(same), cand.filter(x => gap(x) <= 3), cand]) { for (const x of shuffle(tier)) { const o = plain(x.target).toLowerCase(); if (!opts.includes(o)) opts.push(o); if (opts.length >= 3) break; } if (opts.length >= 3) break; }
    const q = s.cur = { base: c, kind: 'cloze', ans: t, ruAns: true, say: c.s.ru, label: 'Fill the gap', done: false };
    q.promptHtml = `<div class="q-main ru sm">${ruH(blank).replace('⟨____⟩', '<span style="display:inline-block;min-width:74px;border-bottom:3px solid var(--card-mute)">&nbsp;</span>')}</div><div class="q-sub">${esc(c.en)}</div>`;
    const lower = t[0] === t[0].toLowerCase(); q.opts = shuffle([t, ...opts.map(o => { const f = SENT.find(x => x.target && plain(x.target).toLowerCase() === o).target; return lower ? f[0].toLowerCase() + f.slice(1) : f[0].toUpperCase() + f.slice(1); })]);
    q.onPick = (i, ok) => { $$('.opt', sbody).forEach((b, k) => b.classList.add(q.opts[k] === q.ans ? 'ok' : k === i ? 'no' : 'dim')); const m = $('.q-main', sbody); if (m) m.innerHTML = ruH(c.s.ru); drillRec(c, ok, { xp: 8 }); fb(ok); speak(c.s.ru, { force: true }); nextBtn(s, c, ok, Math.max(S.advMs, 1400)); };
    sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = '';
  }
};
MODES.build = {
  drill: true, noCards: true, need: 'No sentences for these lessons yet',
  start() { const s = SES; s.q = sentCards().filter(c => c.s.ru.split(/\s+/).length >= 3 && c.s.ru.split(/\s+/).length <= 9); s.total = s.q.length; },
  show(c) {
    const s = SES, words = c.s.ru.replace(/[.!?…,«»—]/g, '').split(/\s+/).filter(Boolean), w = words.map(x => x.toLowerCase()), tiles = shuffle(w.map((x, i) => i)); let guard = 0; while (tiles.every((t, i) => t === i) && guard++ < 5) tiles.sort(() => Math.random() - .5);
    s.cur = { base: c, w, tiles: tiles.map(i => w[i]), order: tiles, used: [], done: false, say: c.s.ru, build: true };
    const audio = s.mode === 'dictation', head = audio ? `<div class="qcard"><div class="qlabel">Build what you hear</div><button class="lbig" data-act="say" data-say="${esc(c.s.ru)}" data-force="1" aria-label="Play again">${ic('speaker')}</button><div><button class="chip" data-act="say" data-say="${esc(c.s.ru)}" data-rate=".65" data-force="1">Slower</button></div><div id="lrev"></div></div>` : `<div class="qcard"><div class="qlabel">Put the words in order</div><div class="q-main en sm">${esc(c.en)}</div></div>`;
    sbody.innerHTML = `${head}<div class="slots" id="slots"></div><div class="bank" id="bank">${s.cur.tiles.map((x, i) => `<button class="tl word" data-act="btl" data-i="${i}">${ruH(x)}</button>`).join('')}</div><div id="res"></div>`;
    sfoot.innerHTML = `<div class="frow"><button class="btn s" data-act="skip">Don’t know</button><button class="btn p" data-act="check">Check</button></div>`; s.cur.check = giveUp => buildCheck(giveUp); if (audio) speak(c.s.ru, { force: true });
  }
};
MODES.dictation = { drill: true, noCards: true, need: MODES.build.need, start: MODES.build.start, show: MODES.build.show };
function buildDraw() { const q = SES.cur; $('#slots').innerHTML = q.used.map((ti, k) => `<button class="tl word" data-act="unbtl" data-k="${k}">${ruH(q.tiles[ti])}</button>`).join(''); $$('#bank .tl').forEach((b, i) => b.classList.toggle('used', q.used.includes(i))); }
export function buildTap(i) { const q = SES.cur; if (!q || q.done || !q.build || q.used.includes(i)) return; q.used.push(i); sfx('tile'); hap(); buildDraw(); if (q.used.length === q.w.length) buildCheck(false); }
export function buildBack(k) { const q = SES.cur; if (!q || q.done || !q.build) return; q.used.splice(k, 1); sfx('untile'); hap(); buildDraw(); }
function buildCheck(giveUp) {
  const s = SES, q = s.cur; if (q.done) return; if (!giveUp && !q.used.length) return; const got = q.used.map(t => plain(q.tiles[t])).join(' '), ok = !giveUp && got === q.w.map(plain).join(' '); q.done = true;
  $('#slots').classList.add(ok ? 'ok' : 'no'); $('#res').innerHTML = `<div class="res ${ok ? 'ok' : 'no'}"><b>${ok ? ruH(pickOne(PRAISE)) : giveUp ? 'Here it is' : 'One natural order is'}</b><span class="ans ru" style="font-size:19px">${ruH(q.say)}</span></div>`;
  const lr = $('#lrev'); if (lr) lr.innerHTML = `<div class="q-sub" style="margin-top:10px">${esc(q.base.en)}</div>`;
  drillRec(q.base, ok, { xp: 10 }); fb(ok); if (s.mode !== 'dictation' || !ok) speak(q.say, { force: true }); nextBtn(s, q.base, ok, Math.max(S.advMs, 1500));
}

// ----- speak: listen, record yourself, compare
let REC = null;
MODES.speak = {
  drill: true, need: 'Needs vocabulary cards', filter: c => c.t === 'v' || c.t === 'c',
  start() { const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } s.onClose = stopRec; },
  show(c) {
    const s = SES, say = c.t === 'c' ? c.vb.i : c.ru; s.cur = { base: c, say, done: false, speak: true, blob: null };
    sbody.innerHTML = `<div class="qcard"><div class="qlabel">Say it aloud</div><div class="q-main ru${plain(say).length > 22 ? ' sm' : ''}">${ruH(say)}</div><div class="q-sub">${esc(c.en)}</div></div>
    <div class="rec"><button class="ibtn" style="width:64px;height:64px;border-radius:50%" data-act="say" data-say="${esc(say)}" data-force="1" aria-label="Hear it">${ic('speaker')}</button><button class="recbtn" data-act="rec" id="recbtn" aria-label="Record">${ic('mic')}</button><button class="ibtn" style="width:64px;height:64px;border-radius:50%;opacity:.4" data-act="recPlay" id="recplay" disabled aria-label="Play my recording">${ic('play', 'fill')}</button></div>
    <p class="note" style="text-align:center" id="rechint">Listen first. Then tap the red button, say it, and tap again to stop.</p>`;
    sfoot.innerHTML = `<div class="frow"><button class="btn s" data-act="spk" data-g="1">Needs work</button><button class="btn p" data-act="spk" data-g="3">Sounds right</button></div>`; speak(say, { force: true });
  }
};
function stopRec() { try { REC && REC.rec.state !== 'inactive' && REC.rec.stop(); REC && REC.stream.getTracks().forEach(t => t.stop()); } catch (e) { } REC = null; }
export async function recToggle() {
  const s = SES, q = s && s.cur; if (!q || !q.speak) return; const b = $('#recbtn');
  if (REC) { try { REC.rec.stop(); } catch (e) { } return; }
  try {
    stopSpeak(); try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) { }      // iOS records only in a session that allows it
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true }), rec = new MediaRecorder(stream), chunks = []; REC = { rec, stream };
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.onstop = async () => { stream.getTracks().forEach(t => t.stop()); REC = null; applySession(); b && b.classList.remove('on'); if (SES !== s || s.cur !== q) return; q.blob = new Blob(chunks, { type: rec.mimeType || 'audio/mp4' }); const p = $('#recplay'); if (p) { p.disabled = false; p.style.opacity = 1; } META.tot.spoken = (META.tot.spoken || 0) + 1; save(); $('#rechint').textContent = 'Now compare: the model first, then you.'; await speak(q.say, { force: true }); if (SES === s && s.cur === q) await playBlob(q.blob); };
    rec.start(); b.classList.add('on'); sfx('tap'); hap(); $('#rechint').textContent = 'Recording… tap again to stop.'; setTimeout(() => { if (REC && REC.rec === rec) try { rec.stop(); } catch (e) { } }, 8000);
  } catch (e) { applySession(); toast('The microphone is not available', 'Allow microphone access for this app in Settings', 'info'); sfx('err'); }
}
export function recPlay() { const q = SES && SES.cur; if (q && q.blob) playBlob(q.blob); }
export function speakGrade(g) { const s = SES, q = s.cur; if (!q || q.done || !q.speak) return; q.done = true; stopRec(); const ok = g > 1; drillRec(q.base, ok, { xp: 6 }); sfx(ok ? 'good' : 'hard', s.combo); hap(); react(ok); advance(q.base, !ok && S.requeue && (s.tries[q.base.id] = (s.tries[q.base.id] || 0) + 1) < 2); }

// ----- alphabet and handwriting
export const ABC = [['А', 'а', 'a', 'a in father'], ['Б', 'бэ', 'b', 'b in bed'], ['В', 'вэ', 'v', 'v in van'], ['Г', 'гэ', 'g', 'g in go'], ['Д', 'дэ', 'd', 'd in dog'], ['Е', 'е', 'ye', 'ye in yes'], ['Ё', 'ё', 'yo', 'yo in yonder; always stressed'], ['Ж', 'жэ', 'zh', 's in measure'], ['З', 'зэ', 'z', 'z in zoo'], ['И', 'и', 'ee', 'ee in meet'], ['Й', 'и кра́ткое', 'y', 'y in boy'],
['К', 'ка', 'k', 'k in kit'], ['Л', 'эль', 'l', 'l in lamp'], ['М', 'эм', 'm', 'm in map'], ['Н', 'эн', 'n', 'n in no'], ['О', 'о', 'o', 'o in more; “a” when unstressed'], ['П', 'пэ', 'p', 'p in pot'], ['Р', 'эр', 'r', 'rolled r'], ['С', 'эс', 's', 's in sun'], ['Т', 'тэ', 't', 't in top'], ['У', 'у', 'oo', 'oo in boot'], ['Ф', 'эф', 'f', 'f in fun'],
['Х', 'ха', 'kh', 'ch in Scottish loch'], ['Ц', 'цэ', 'ts', 'ts in cats'], ['Ч', 'че', 'ch', 'ch in chair'], ['Ш', 'ша', 'sh', 'sh in shut, tongue back'], ['Щ', 'ща', 'shch', 'long soft sh'], ['Ъ', 'твёрдый знак', '—', 'hard sign: a tiny break, no sound'], ['Ы', 'ы', 'y', 'like i in bit, tongue pulled back'], ['Ь', 'мя́гкий знак', '—', 'soft sign: softens the consonant before it'], ['Э', 'э', 'e', 'e in bet'], ['Ю', 'ю', 'yu', 'you'], ['Я', 'я', 'ya', 'ya in yard']];
MODES.alphabet = {
  drill: true, noCards: true,
  start() { const s = SES; s.q = shuffle(ABC).slice(0, S.drillN > 0 ? Math.max(S.drillN, 12) : 33).map(a => ({ id: 'abc:' + a[0], t: 'a', ru: a[0], en: a[3], a, n: 0 })); s.total = s.q.length; },
  show(c) {
    const s = SES, a = c.a, mode = rnd(3), others = shuffle(ABC.filter(x => x !== a)).slice(0, 3);
    const q = s.cur = { base: c, kind: 'abc', done: false, say: a[1], ruAns: mode === 1 };
    if (mode === 1) { q.label = 'Which letter makes this sound?'; q.promptHtml = `<div class="q-main en sm">${esc(a[3])}</div>`; q.ans = a[0] + ' ' + a[0].toLowerCase(); q.opts = shuffle([q.ans, ...others.map(x => x[0] + ' ' + x[0].toLowerCase())]); }
    else { q.label = mode === 0 ? 'How does this letter sound?' : 'What is this letter called?'; q.promptHtml = `<div class="q-main ru" style="font-size:72px">${a[0]} ${a[0].toLowerCase()}</div>`; q.show = 'ru'; q.ans = mode === 0 ? a[3] : plain(a[1]); q.ruAns = mode === 2; q.opts = shuffle([q.ans, ...others.map(x => mode === 0 ? x[3] : plain(x[1]))]); }
    q.onPick = (i, ok) => { $$('.opt', sbody).forEach((b, k) => b.classList.add(q.opts[k] === q.ans ? 'ok' : k === i ? 'no' : 'dim')); drillRec(c, ok, { xp: 4 }); fb(ok); speak(a[1], { force: true, tts: true }); nextBtn(s, c, ok); };
    sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = '';
  }
};
MODES.script = {
  drill: true, need: 'Needs vocabulary cards', filter: c => c.t === 'v' && plain(c.ru).length <= 30,
  start() { const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } },
  show(c) {
    const s = SES, q = s.cur = makeQ(c, 'mc', 'ru'); q.label = 'Read the handwriting'; q.promptHtml = `<div class="q-main" style="font-family:'Caveat',var(--fd);font-size:calc(46px*var(--fs));font-weight:600">${esc(sayClean(c.ru).replace(/[A-Za-z]+\.?/g, ' ').replace(/\s+/g, ' ').trim() || plain(c.ru))}</div>`; q.show = 'ru';
    q.opts = mcOptions(q, S.mcN); sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = '';
  }
};
// Trainers that need extra data loaded before they can start.
export const lessonSentences = async ls => { const all = await prepSentences(), set = new Set(ls); return all.filter(s => set.has(s.n)); };
export async function prepDrill(mode) { if (mode === 'cases' || mode === 'agree') await loadDict(); if (mode === 'cloze' || mode === 'build' || mode === 'dictation') await prepSentences(); }
