// Trainers: focused drills on one skill each (stress, spelling, gender, cases, aspect pairs, numbers, sentences, speaking, alphabet).
import { $, $$, esc, ic, ruH, rnd, shuffle, plain, norm, pick as pickOne, VOWELS, vowelCount, ACU, clamp, wait, sayClean, headword } from './util.js';
import { S, META, save } from './store.js';
import { D, CARDS, DICT, getJSON, loadDict, loadSentences, deckCards, LESSONS, ruOf, PRON, PSAY, REV } from './data.js';
import { sfx, hap, speak, stopSpeak, playBlob, applySession, noRuVoice } from './audio.js';
import { SES, MODES, sbody, sfoot, record, afterAnswer, advance, qCard, optsHtml, showType, makeQ, mcOptions, react, sealFx, normA, hooks, updHead, PRAISE, tinAttr, checkTyped, diffHtml, checkWrite, playPrompt } from './session.js';
import { toast, sparkAt, pulse } from './ui.js';
import { NUM_KINDS, HEAR_KINDS, numQ, numCheck, group } from './numbers.js';
export { ruNumber } from './numbers.js';

export const DRILLS = [
  ['stress', 'Stress', 'Tap the stressed vowel', 'music'], ['spell', 'Spell', 'Build the word', 'puzzle'], ['gender', 'Gender', 'Он, она́, оно́', 'swap'],
  ['cases', 'Cases', 'Decline the noun', 'layers'], ['agree', 'Agreement', 'Match adjective to noun', 'copy'], ['verbs', 'Conjugate', 'Fill the verb table', 'list'],
  ['past', 'Past tense', 'Он, она́, оно́, они́', 'clock'], ['pairs', 'Aspect', 'Find the partner', 'repeat'],
  ['numbers', 'Numbers', 'Hear it, write it', 'hash'], ['cloze', 'Sentences', 'Fill the gap', 'text'], ['build', 'Word order', 'Rebuild the sentence', 'sort'], ['dictation', 'Dictation', 'Hear a sentence, write it', 'ear'],
  ['speak', 'Speak', 'Record and compare', 'mic'], ['alphabet', 'Alphabet', 'Letters and sounds', 'keyboard'], ['script', 'Handwriting', 'Read cursive', 'pencil'], ['scriptw', 'Write cursive', 'On paper, then compare', 'pencil'],
];
// The Numbers tile names the kind of number it is set to (prices, dates …), which is otherwise hidden in its settings.
Object.defineProperty(DRILLS.find(d => d[0] === 'numbers'), 2, { get: () => (NUM_KINDS.find(k => k[0] === S.numKind) || NUM_KINDS[0])[1], enumerable: true });
// The headword of a card with its stress mark kept ("кни́га (f.)" -> "кни́га"); '' if it is not one plain word.
export function headAcc(ru) { const s = ru.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\+\s*[A-Za-z.]+/g, ' ').split(/\s*(?:\/|,|;|–| - )\s*/)[0].replace(/[A-Za-z.!?…:«»"]+/g, ' ').replace(/\s+/g, ' ').trim(); return /^[а-яёА-ЯЁ́-]+$/.test(s) ? s : ''; }
// The one word a spelling, stress or gender question asks: a one-word card or the first verb of an aspect pair, with a bracketed -ся kept
// («устра́ивать(ся)» -> «устра́иваться»); '' for a phrase or a list, whose English means more than its first word («Спаси́бо, непло́хо», «ходи́ть – идти́ на рыба́лку»).
export function soloWord(ru) {
  const s = ru.replace(/([а-яё́])\((с[яь])\)/gi, '$1$2').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\+\s*[A-Za-z.]+/g, ' ').replace(/[A-Za-z.!?…:«»"]+/g, ' ');
  const parts = s.split(/\s*(?:\/|,|;|–| - )\s*/).map(p => p.trim()).filter(p => /[а-яё]/i.test(p) && !p.startsWith('-')), w = parts[0] || '';      // «-ая, -ое» are endings, not words
  if (!/^[а-яёА-ЯЁ́-]+$/.test(w) || parts.some(p => /\s/.test(p))) return '';
  if (parts.length > 1 && !s.includes('/') && parts.some(p => norm(p).slice(0, 2) !== norm(w).slice(0, 2))) return '';      // «мой, моя́, моё» are one word; «тут, там» are two
  return w;
}
const drillRec = (c, ok, o = {}) => record(c, ok ? 3 : 1, { srs: false, xp: ok ? (o.xp || 6) : 1, stat: o.stat, typed: o.typed, form: o.form });
const nextBtn = (s, c, ok, delay, o = {}) => { const go = () => { if (SES !== s || s.fin) return; s.go = null; advance(c, !ok && S.requeue && (s.tries[c.id] = (s.tries[c.id] || 0) + 1) < 3); }; if (ok && S.autoAdv) { s.timer = setTimeout(go, delay || S.advMs); sfoot.innerHTML = ''; } else { s.go = go; sfoot.innerHTML = `<div class="frow">${o.override ? '<button class="btn s" data-act="override">I was right</button>' : ''}<button class="btn p" data-act="cont">Continue</button></div>`; } };
const fb = (ok) => { sfx(ok ? 'good' : 'wrong', SES.combo); hap(ok ? 'light' : 'bad'); react(ok); sealFx(ok); };
// The spoken answer waits until the answer sound has rung out, so the chime or thud does not mask the start of the word.
const sayAfter = (text, o = {}) => { const s = SES, q = s && s.cur; if (!S.sfx || !S.sfxAnswer) return speak(text, o); setTimeout(() => { if (SES === s && s.cur === q && !s.fin) speak(text, o); }, 380); };
// Require a complete play before grading a prompt by ear. A failed device
// voice changes the exercise explicitly, so it cannot create a listening miss.
const audioHead = (label, more='') => `<div class="qcard" id="byEar"><div class="qlabel">${label}</div><button class="lbig" data-act="promptPlay" aria-label="Play again">${ic('speaker')}</button><div><button class="chip" data-act="promptPlay" data-rate=".65">Slower</button> ${more}</div><div id="soundStatus" role="status"></div><div id="lrev"></div></div>`;
function writtenHead(label, body) {
  const el=$('#byEar');
  if (el) el.innerHTML=`<p class="sound-status" role="status">Audio unavailable · written practice</p><div class="qlabel">${label}</div>${body}<div id="lrev"></div>`;
}
// A sentence or a long number does not fit the one-line answer field: give it a box that wraps.
function toArea() {
  const i = $('#tin'); if (!i || i.tagName === 'TEXTAREA') return i; const t = document.createElement('textarea');
  for (const a of i.attributes || []) t.setAttribute(a.name, a.value); t.className = i.className; t.rows = 2; t.style.cssText = 'resize:none;min-height:84px;line-height:1.3;font-size:20px'; i.replaceWith(t); SES.kin = t;
  if (!t.readOnly) try { t.focus({ preventScroll: true }); } catch (e) { } return t;
}

// ----- stress
const ALT_STRESS = { 'одновременно': 'одновреме́нно' };      // words with two standard stresses: either is right
const sylOf = w => { const i = w.indexOf(ACU); return i < 0 ? -1 : vowelCount(w.slice(0, i)); };
// Stress that moves: forms whose stress falls on another syllable than the headword's (го́род -> города́, рука́ -> ру́ку, писа́ть -> пи́шет, поня́ть -> по́нял).
function movedForms(c, w) {
  const out = [], base = sylOf(w), add = (f, tag) => { f = String(f || '').split('//')[0].trim(); if (/^[а-яё́]+$/i.test(f) && f.split(ACU).length === 2 && vowelCount(f) >= 2 && sylOf(f) !== base && !out.some(x => x[0] === f)) out.push([f, tag]); };
  const d = DICT && c.lem && DICT.n[c.lem];
  if (d && c.pos === 'n') { d[3].forEach((f, i) => add(f, CASES[i][0].toLowerCase() + ' singular')); d[4].forEach((f, i) => add(f, CASES[i][0].toLowerCase() + ' plural')); }
  const vb = c.pos === 'v' && (D.verbs[plain(w)] || D.verbs[norm(w)]);
  if (vb) { vb.np.forEach((f, i) => add(f, PSAY[i] + ' · ' + (vb.a === 'pf' ? 'future' : vb.a === 'both' ? 'present or future' : 'present'))); vb.pa.forEach((f, i) => add(f, ['он', 'она́', 'оно́', 'они́'][i] + ' · past')); }
  return out;
}
MODES.stress = {
  drill: true, need: 'Needs words of two or more syllables', filter: c => { const w = soloWord(c.ru); return c.t === 'v' && w && vowelCount(w) >= 2 && w.split(ACU).length === 2 && !w.includes('-'); },      // a word whose only mark is ё gives its stress away
  start() { const s = SES; s.again = {}; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } },
  show(c) {
    const s = SES, head = soloWord(c.ru), mf = s.again[c.id] || (Math.random() < .35 ? pickOne(movedForms(c, head).concat([null, null])) : null), w = mf ? mf[0] : head; s.again[c.id] = mf;      // a missed form comes back as itself
    const letters = [], ok = []; for (const ch of w) { if (ch === ACU) { ok.push(letters.length - 1); continue; } letters.push(ch); }
    const two = ALT_STRESS[norm(w)]; if (two) { let k = -1; for (const ch of two) { if (ch === ACU) ok.push(k); else k++; } }
    s.cur = { base: c, stress: ok[0], ok, letters, done: false, say: w, ans: w, ruAns: true, kind: 'stress' };
    sbody.innerHTML = `<div class="qcard"><div class="qlabel">Where is the stress?</div><div class="sy" style="--n:${letters.length}">${letters.map((ch, i) => `<button class="${VOWELS.includes(ch) ? 'v' : ''}" ${VOWELS.includes(ch) ? `data-act="sy" data-i="${i}"` : 'disabled'}>${esc(ch)}</button>`).join('')}</div><div class="q-sub">${mf ? `${esc(mf[1])} of <b class="ru">${ruH(head)}</b> · ` : ''}${esc(c.en)}</div><div class="cbtns"><button data-act="say" data-say="${esc(w)}" data-force="1" aria-label="Listen">${ic('speaker')}</button></div></div><div id="res"></div><p class="note" style="text-align:center">Tap the vowel that carries the stress. The speaker gives it away, so try without first.</p>`; sfoot.innerHTML = '';
  }
};
export function stressTap(i) {
  const s = SES, q = s && s.cur; if (!q || q.done || q.kind !== 'stress' || s.fin) return; q.done = true; const ok = q.ok.includes(i), bs = $$('.sy button', sbody);
  bs[q.stress] && bs[q.stress].classList.add('ok'); if (!ok && bs[i]) bs[i].classList.add('no'); q.you = q.letters.map((ch, k) => k === i ? ch + ACU : ch).join('');
  if (!ok && /ё/i.test(q.letters[i])) $('#res').innerHTML = '<div class="res no"><small style="margin:0">In a long compound ё keeps only a lighter, secondary stress. The main stress is marked.</small></div>';
  drillRec(q.base, ok, { stat: 'stress' }); fb(ok); sayAfter(q.say, { force: true }); nextBtn(s, q.base, ok, Math.max(S.advMs, 1100));
}

// ----- spell (letter tiles)
// Wrong letters a learner would really write: what an unstressed vowel sounds like (а for о, и for е), the other half of a voiced and
// voiceless pair, ш for щ, a soft sign, a doubled н or с.
const CONF = { о: 'а', а: 'о', е: 'и', и: 'е', я: 'и', э: 'е', ы: 'и', ё: 'о', ю: 'у', у: 'ю', ш: 'щ', щ: 'ш', б: 'п', п: 'б', в: 'ф', ф: 'в', г: 'к', к: 'г', д: 'т', т: 'д', ж: 'ш', з: 'с', с: 'з', ц: 'с', ч: 'щ', й: 'и', ь: 'ъ', ъ: 'ь' };
export function spellExtras(w, stressed, n) {
  const vow = [], cand = []; [...w].forEach((ch, i) => { if (!CONF[ch] || (i === stressed && 'аеиоуыэюяё'.includes(ch))) return; ('аеиоуыэюяё'.includes(ch) ? vow : cand).push(CONF[ch]); });      // unstressed vowels first: they cause most misspellings
  if (/[бвгджзклмнпрстфхцчшщ]/.test(w) && !w.includes('ь')) cand.push('ь'); const dbl = [...w].find(ch => 'нсл'.includes(ch)); if (dbl) cand.push(dbl);
  const out = [...new Set([...shuffle(vow), ...shuffle(cand)])].slice(0, n);
  for (const ch of shuffle([...'аеиостнрлвкмпдуяыьбгчйхжшюцщэф'])) { if (out.length >= n) break; if (!w.includes(ch) && !out.includes(ch)) out.push(ch); }
  return out;
}
MODES.spell = {
  drill: true, need: 'Needs single words of 4–14 letters', filter: c => { const w = plain(soloWord(c.ru)); return c.t === 'v' && w.length >= 4 && w.length <= 14; },
  start() { const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } },
  show(c) {
    const s = SES, say = soloWord(c.ru), w = plain(say).toLowerCase(), extra = spellExtras(w, Math.max(0, say.indexOf(ACU) - 1), Math.min(3, Math.max(2, 10 - w.length)));
    const tiles = shuffle([...w, ...extra]); s.cur = { base: c, w, tiles, used: [], done: false, say, ans: say, ruAns: true, kind: 'spell' };
    sbody.innerHTML = `<div class="qcard"><div class="qlabel">Spell it in Russian</div><div class="q-main en${c.en.length > 40 ? ' sm' : ''}">${esc(c.en)}</div><div class="cbtns"><button data-act="say" data-say="${esc(s.cur.say)}" data-force="1" aria-label="Listen">${ic('speaker')}</button></div></div><div class="slots" id="slots"></div><div class="bank" id="bank">${tiles.map((ch, i) => `<button class="tl" data-act="tl" data-i="${i}">${esc(ch)}</button>`).join('')}</div><div id="res"></div>`;
    sfoot.innerHTML = `<div class="frow"><button class="btn s" data-act="skip">Don’t know</button><button class="btn p" data-act="check">Check</button></div>`; s.cur.check = giveUp => spellCheck(giveUp);
  }
};
function spellDraw() { const q = SES.cur; $('#slots').innerHTML = q.used.map((ti, k) => `<button class="tl" data-act="untl" data-k="${k}">${esc(q.tiles[ti])}</button>`).join(''); $$('#bank .tl').forEach((b, i) => b.classList.toggle('used', q.used.includes(i))); }
// The word is judged as soon as its last letter is placed, right or wrong: a full row that stayed open would tell that it is wrong.
export function tileTap(i) { const s = SES, q = s && s.cur; if (!q || q.done || !q.tiles || s.fin || q.used.includes(i)) return; q.used.push(i); sfx('tile'); hap(); spellDraw(); if (q.used.length === q.w.length) spellCheck(false); }
export function tileBack(k) { const q = SES.cur; if (!q || q.done || !q.tiles) return; q.used.splice(k, 1); sfx('untile'); hap(); spellDraw(); }
const nudge = (text) => { const el = $('#slots'); if (el) { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = 'shake .35s'; } const r = $('#res'); if (r) r.innerHTML = `<p class="note" style="text-align:center">${text}</p>`; sfx('err'); };
function spellCheck(giveUp) {
  const s = SES, q = s.cur; if (!q || q.done) return; const got = q.used.map(t => q.tiles[t]).join(''); if (!giveUp && !got) return;
  if (!giveUp && got.length < q.w.length) return nudge('Place more letters, or tap Don’t know.');
  const ok = !giveUp && got === q.w; q.done = true; q.you = got;
  $('#slots').classList.add(ok ? 'ok' : 'no'); if (!ok) $('#res').innerHTML = `<div class="res no"><b>${giveUp ? 'Here it is' : 'Not quite'}</b><span class="ans ru">${ruH(q.say)}</span></div>`;
  drillRec(q.base, ok, { typed: true, xp: 8 }); fb(ok); sayAfter(q.say, { force: true }); nextBtn(s, q.base, ok, Math.max(S.advMs, 1000));
}

// ----- gender
const GQ = [['m', 'он', 'masculine'], ['f', 'она́', 'feminine'], ['n', 'оно́', 'neuter']];
const NUMERAL = /^(ноль|нуль|один|одна|два|две|три|четыре|пять|шесть|семь|восемь|девять|десять|.+надцать|двадцать|тридцать|сорок|пятьдесят|шестьдесят|семьдесят|восемьдесят|девяносто|сто|двести|триста|четыреста|пятьсот|шестьсот|семьсот|восемьсот|девятьсот|полтора|полторы)$/;
// Plural-only nouns have no gender to ask: the dictionary's flag, a plural headword («лы́жи», «боеприпа́сы»), or the card's own note «(pl.; …)».
export function pluralWord(c) {
  if (/\(pl\.(?:\)|;|\s*only)|pl\. only|pl\. adjective/i.test(c.ru)) return true;
  const w = norm(soloWord(c.ru)), d = DICT && c.lem && DICT.n[c.lem];
  if (d) return !!(d[2] & 4) || (!!d[4][0] && norm(d[4][0]) === w && norm(d[3][0] || '') !== w);
  return /([ыи]|ые)$/.test(w) && !/indecl|neut|m\.|f\./i.test(c.ru);      // -ие is a neuter singular (зда́ние)
}
// The genders a noun may take: both for a common-gender noun («судья́ (m. or f.)»), and оно́ or она́ for СМС.
const gendersOf = c => [...new Set([c.g, ...(/m\. or f\./.test(c.ru) ? ['m', 'f'] : []), ...(norm(soloWord(c.ru)) === 'смс' ? ['f'] : [])])];
const MONTH = /^(январь|февраль|апрель|июнь|июль|сентябрь|октябрь|ноябрь|декабрь)$/;
// After a miss, the rule that gives this word its gender, never one that points the other way.
export function genderWhy(word, g, any = [g]) {
  const w = norm(word), e = w.slice(-1);
  if (any.length > 1) return any.includes('n') ? 'Usage varies: оно́ or она́ are both heard.' : 'It is masculine or feminine, as the person is a man or a woman.';
  if (g === 'n') return w.endsWith('мя') ? 'The few words in -мя are neuter (вре́мя, и́мя).' : 'оеё'.includes(e) ? 'Words in -о / -е are neuter.' : word === word.toUpperCase() || /[иуюэ]$/.test(w) ? 'Indeclinable loanwords and abbreviations like this are usually neuter (кафе́, меню́, такси́).' : 'This one is neuter: learn it with оно́.';
  if (g === 'f') {
    if ('ая'.includes(e)) return 'Most words in -а / -я are feminine.';
    if (e === 'ь') return w.endsWith('ость') ? 'Words in -ость are feminine.' : /[жшчщ]ь$/.test(w) ? 'A soft sign after ж, ш, ч or щ marks a feminine noun (ночь, вещь).' : w.endsWith('знь') ? 'Words in -знь are feminine (жизнь).' : w.endsWith('тель') ? 'Most words in -тель are masculine, but this one is feminine.' : 'Words in -ь can be masculine or feminine and have to be learned.';
    return 'This one is feminine: learn it with она́.';
  }
  if ('ая'.includes(e)) return 'It names a male person, so it is masculine despite its ending.';
  if (e === 'ь') return w.endsWith('тель') ? 'Words in -тель are masculine (учи́тель, писа́тель).' : MONTH.test(w) ? 'The months are masculine.' : w.endsWith('ость') ? 'Most words in -ость are feminine; this one names a person and is masculine.' : 'Words in -ь can be masculine or feminine and have to be learned.';
  if ('оеё'.includes(e)) return 'A few loanwords in -о / -е are masculine (ко́фе). This is one to learn.';
  return 'Words ending in a consonant or -й are masculine.';
}
MODES.gender = {
  drill: true, need: 'Needs nouns', filter: c => { const w = soloWord(c.ru); return c.t === 'v' && c.pos === 'n' && 'mfn'.includes(c.g || 'x') && !!w && !NUMERAL.test(norm(w)) && !pluralWord(c); },
  start() { const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } },
  show(c) {
    const s = SES, w = soloWord(c.ru); s.cur = { base: c, g: c.g, ok: gendersOf(c), done: false, say: w, gq: true, kind: 'gender' };
    sbody.innerHTML = `<div class="qcard"><div class="qlabel">Which gender?</div><div class="q-main ru">${ruH(w)}</div><div class="q-sub">${esc(c.en)}</div><div class="cbtns"><button data-act="say" data-say="${esc(w)}" data-force="1" aria-label="Listen">${ic('speaker')}</button></div></div><div class="opts">${GQ.map((g, i) => `<button class="opt ru" data-act="gpick" data-g="${g[0]}"><kbd>${i + 1}</kbd><span>${ruH(g[1])} <small style="font:500 14px var(--fb);color:var(--mute)">· ${g[2]}</small></span></button>`).join('')}</div><div id="res"></div>`; sfoot.innerHTML = '';
  }
};
export function genderPick(g) {
  const s = SES, q = s && s.cur; if (!q || q.done || !q.gq || s.fin) return; q.done = true; const ok = q.ok.includes(g); $$('.opt', sbody).forEach(b => { const bg = b.dataset.g; b.classList.add(q.ok.includes(bg) ? 'ok' : bg === g ? 'no' : 'dim'); });
  const name = x => { const r = GQ.find(y => y[0] === x); return r[2] + ' (' + r[1] + ')'; }; q.you = name(g); q.ans = q.ok.map(name).join(' or ');      // the notebook shows the gender, not the meaning
  if (!ok) $('#res').innerHTML = `<div class="res no"><small style="margin:0">${esc(genderWhy(q.say, q.g, q.ok))}</small></div>`;
  drillRec(q.base, ok, { stat: 'gender' }); fb(ok); nextBtn(s, q.base, ok);
}

// ----- cases
const CASES = [['Nominative', 'кто? что?'], ['Genitive', 'кого́? чего́?'], ['Dative', 'кому́? чему́?'], ['Accusative', 'кого́? что?'], ['Instrumental', 'кем? чем?'], ['Prepositional', 'о ком? о чём?']];
// The lesson that introduces each case form, for nouns and for adjectives (adjective genitives come in lesson 21, prepositionals in 13).
const CASE_FROM = { sg: [0, 16, 22, 7, 23, 5], pl: [3, 27, 26, 27, 29, 30] }, ADJ_FROM = { sg: [0, 21, 22, 8, 23, 13], pl: [3, 27, 26, 27, 29, 30] };
const ANIM_FROM = 16, ANIM_ADJ = 21, LOC_FROM = 12;      // the animate accusative is the genitive (lesson 16, for adjectives 21); «в лесу́» is lesson 12
const open = n => S.caseSet === 'all' || S.cur >= n;
export const caseAllowed = adj => { const out = [], from = adj ? ADJ_FROM : CASE_FROM; for (const num of ['sg', 'pl']) from[num].forEach((ls, ci) => { if (open(ls) && !(num === 'sg' && ci === 0)) out.push([num, ci]); }); return out; };
// A few masculine nouns have a second prepositional, the locative after в or на (в лесу́, на полу́), beside the one after о (о ле́се).
// dict.json keeps it as the row's sixth item; an older table put it in the prepositional cell, so a cell in -у is read as one too.
const isLoc = (d, f) => d[0] === 'm' && /[ую]$/.test(plain(f || ''));
const NA = new Set(['пол', 'борт', 'мост', 'мех', 'берег', 'угол', 'бег', 'лед', 'лёд', 'край', 'счет', 'счёт', 'ветер', 'нос']), VO = new Set(['рот']);      // locatives taken with на (на полу́), во (во рту́); the rest with в (в лесу́)
// An animate noun's accusative is its genitive. Read from the noun's own table, so the adjective can never disagree with the noun shown.
const animOf = (d, num) => { const t = num === 'sg' ? d[3] : d[4]; return t[3] && t[1] ? t[3] === t[1] && t[3] !== t[0] : !!d[1]; };
const first = f => String(f || '').split('//')[0];
// The forms a Cases question may ask of a noun: open cases that have a form, never an empty cell, and not the plural nominative a
// plural-only noun already shows as its prompt.
export function caseCells(c, s) {
  const d = DICT.n[c.lem], [, , flags, sg, pl] = d, only = !!s.opts.caseOnly;
  const out = s.allowed.filter(([num, ci]) => {
    const f = (num === 'sg' ? sg : pl)[ci]; if (!f || (num === 'sg' ? flags & 4 : flags & 2)) return false;
    if (num === 'pl' && ci === 0 && !sg[0]) return false;
    if (!only && num === 'sg' && ci === 3 && animOf(d, 'sg') && !open(ANIM_FROM)) return false;
    if (!only && num === 'sg' && ci === 5 && isLoc(d, f) && !open(LOC_FROM)) return false;
    return true;
  });
  if (typeof d[5] === 'string' && d[5] && !(flags & 4) && s.allowed.some(x => x[0] === 'sg' && x[1] === 5) && (only || open(LOC_FROM))) out.push(['sg', 5, 'loc']);      // «в лесу́» is asked as its own question
  return out;
}
// After a miss, one line on why the ending is what it is: from the noun's gender, the ending it has, and the form asked.
export function caseWhy(d, num, ci, loc) {
  const g = d[0], sg = d[3], pl = d[4], nom = plain(sg[0] || pl[0] || '').toLowerCase(), f = plain(first((num === 'sg' ? sg : pl)[ci]) || '').toLowerCase(), anim = animOf(d, num);
  if (loc) return 'After в and на a few masculine nouns take a stressed -у́ (в лесу́, на полу́); after о they keep -е (о ле́се).';
  const gen = plain(first(sg[1]) || '').toLowerCase();
  const fleet = num === 'sg' && ci && g === 'm' && /[оеё][^аеёиоуыэюя]$/.test(nom) && gen && gen.length < nom.length + 1 && !gen.startsWith(nom) ? ` The vowel of the last syllable drops when an ending is added: ${sg[0]} → ${first(sg[1])}.` : '';
  if (num === 'pl') {
    if (ci === 0) return /а$|я$/.test(f) && g === 'm' ? 'Some masculine nouns take a stressed -а́ or -я́ in the plural (дома́, города́): learn them with the word.' : g === 'n' ? 'Neuter nouns: -о becomes -а, -е becomes -я.' : 'Masculine and feminine nouns: -ы, or -и after г, к, х, ж, ш, щ, ч and after a soft ending.';
    if (ci === 1 || (ci === 3 && anim)) { const why = /(ов|ев|ёв)$/.test(f) ? 'Masculine nouns ending in a hard consonant take -ов; after й, and after an unstressed ц, -ев (музе́ев, ме́сяцев).' : /ей$/.test(f) ? 'Nouns ending in -ь, ж, ш, щ or ч take -ей.' : 'Feminine nouns in -а or -я and neuter nouns in -о drop the ending, often with -о- or -е- slipped in (ру́чка → ру́чек).'; return (ci === 3 ? 'An animate noun’s accusative plural is its genitive plural. ' : '') + why; }
    if (ci === 3) return 'An inanimate noun’s accusative plural is the same as its nominative plural.';
    return ['', '', 'Every noun takes -ам or -ям in the dative plural.', '', 'Every noun takes -ами or -ями in the instrumental plural (a few take -ьми́: детьми́, людьми́).', 'Every noun takes -ах or -ях in the prepositional plural.'][ci];
  }
  const fem = g === 'f' || /[ая]$/.test(nom) && g !== 'n';
  if (ci === 1) return (fem ? 'Feminine nouns: -ы, or -и after г, к, х, ж, ш, щ, ч and for a soft ending (-я, -ь).' : 'Masculine and neuter nouns: -а, or -я for a soft ending.') + fleet;
  if (ci === 2) return (/ии$/.test(f) ? 'Nouns in -ия take -ии.' : fem ? (/ь$/.test(nom) ? 'Feminine nouns in -ь take -и.' : 'Feminine nouns in -а or -я take -е.') : 'Masculine and neuter nouns: -у, or -ю for a soft ending.') + fleet;
  if (ci === 3) return fem ? (/ь$/.test(nom) ? 'Feminine nouns in -ь keep the nominative form.' : '-а becomes -у, -я becomes -ю.') : anim && g === 'm' ? 'An animate masculine noun’s accusative is its genitive.' + fleet : 'An inanimate masculine or neuter noun’s accusative is the same as its nominative.';
  if (ci === 4) return (fem ? (/ь$/.test(nom) ? 'Feminine nouns in -ь take -ью.' : 'Feminine nouns: -ой, or -ей for a soft ending and, unstressed, after ж, ш, щ, ч, ц.') : 'Masculine and neuter nouns: -ом, or -ем for a soft ending and, unstressed, after ж, ш, щ, ч, ц.') + fleet;
  if (ci === 5) return (/ии$/.test(f) ? 'Nouns in -ия, -ие and -ий take -ии.' : fem && /ь$/.test(nom) ? 'Feminine nouns in -ь take -и.' : 'Most nouns take -е in the prepositional.') + fleet;
  return '';
}
// After a miss: the noun's whole table with the asked form marked, a line on the ending, and the notes of the lesson that teaches that case.
function formsTable(d, num, ci, from, loc) {
  const mark = ';font-weight:800;color:var(--acc);text-decoration:underline', th = t => `<th style="text-align:left;font:600 12px var(--fb);color:var(--mute);padding-right:6px">${t}</th>`;
  const td = (t, k, n) => `<td style="padding:2px 8px${n === num && k === ci && !loc ? mark : ''}">${t[k] ? ruH(t[k].split('//').join(' / ')) : '–'}</td>`;
  const box = document.createElement('div'); box.className = 'note'; box.style.textAlign = 'center';
  box.innerHTML = `<table class="ru" style="margin:12px auto 6px;font-size:16px;border-collapse:collapse"><tr><th></th><th style="font:600 12px var(--fb);color:var(--mute)">singular</th><th style="font:600 12px var(--fb);color:var(--mute)">plural</th></tr>${['Nom.', 'Gen.', 'Dat.', 'Acc.', 'Instr.', 'Prep.'].map((x, k) => `<tr>${th(x)}${td(d[3], k, 'sg')}${td(d[4], k, 'pl')}</tr>`).join('')}${typeof d[5] === 'string' && d[5] ? `<tr>${th('в / на')}<td style="padding:2px 8px${loc ? mark : ''}">${ruH(d[5])}</td><td></td></tr>` : ''}</table>${(w => w ? `<p style="margin:0 0 8px">${esc(w)}</p>` : '')(caseWhy(d, num, ci, loc))}${from ? `<button class="chip" data-act="grammar" data-n="${+from}">${ic('book')}Lesson ${+from} notes</button>` : ''}`;
  sbody.append(box);
}
// A typed answer goes through the usual check; after it, a miss also shows the table.
const thenTable = (q, show) => { q.check = giveUp => { const f = q.check; delete q.check; checkWrite(giveUp); if (!q.done) { q.check = f; return; } const i = $('#tin'); if (i && i.classList.contains('no')) show(); }; };
MODES.cases = {
  drill: true, noSrs: true, filter: c => c.t === 'v' && c.pos === 'n' && c.lem && DICT && DICT.n[c.lem] && !(DICT.n[c.lem][2] & 1),
  get need() { return S.caseSet !== 'all' && S.cur < 3 ? 'Cases open at lesson 3, with the first plurals' : 'Needs nouns with declension tables'; },
  start() { const s = SES; s.again = {}; s.allowed = s.opts.caseOnly ? [s.opts.caseOnly] : caseAllowed(); s.q = s.q.filter(c => caseCells(c, s).length); if (S.drillN > 0) s.q = s.q.slice(0, S.drillN); s.total = s.q.length; },
  show(c) {
    const s = SES, d = DICT.n[c.lem], [, , , sg, pl] = d, cells = caseCells(c, s), was = s.again[c.id] && cells.find(x => String(x) === String(s.again[c.id]));
    const at = was || pickOne(cells), [num, ci] = at; s.again[c.id] = at;      // a missed form comes back as the same case
    const lf = typeof d[5] === 'string' ? d[5] : '', cell = at[2] ? lf : (num === 'sg' ? sg : pl)[ci], ans = first(cell), nom = sg[0] || pl[0], loc = !!at[2] || (num === 'sg' && ci === 5 && isLoc(d, cell)), prep = loc ? (NA.has(c.lem) ? 'на' : 'в') : '';
    const q = s.cur = { base: c, kind: 'case', ans: S.caseMode === 'type' ? cell.split('//').join(' / ') : ans, ruAns: true, say: (prep ? (VO.has(c.lem) ? 'во' : prep) + ' ' : '') + ans, label: `${CASES[ci][0]} ${num === 'sg' ? 'singular' : 'plural'}`, stat: 'cases', done: false };
    q.promptHtml = `<div class="q-main ru">${ruH(nom)}</div><div class="q-sub">${esc(c.en)}<br><span class="ru" style="font-weight:700;color:var(--card-ink)">${ruH(loc ? `где? ${prep} чём?` : CASES[ci][1])}</span></div>`;
    const table = () => formsTable(d, num, ci, loc ? LOC_FROM : CASE_FROM[num][ci], loc);
    if (S.caseMode === 'type') { q.show = 'case'; q.hints = 0; thenTable(q, table); showType(q, qCard(q)); return; }
    const pa = plain(ans).toLowerCase(), all = [...new Set([...sg, ...pl, lf].filter(Boolean).map(first))].filter(f => plain(f).toLowerCase() !== pa);      // no twin that differs from the answer only by stress
    const pair = num === 'sg' && ci === 5 ? all.filter(f => f === first(loc ? sg[5] : lf)) : [];      // «о ле́се» against «в лесу́»: the other prepositional is always among the choices
    q.opts = shuffle([ans, ...pair, ...shuffle(all.filter(f => !pair.includes(f)))].slice(0, 4)); if (q.opts.length < 2) q.opts.push(nom + 'ов');
    q.onPick = (i, ok) => { $$('.opt', sbody).forEach((b, k) => b.classList.add(q.opts[k] === q.ans ? 'ok' : k === i ? 'no' : 'dim')); if (!ok) table(); afterAnswer(q, ok, { stat: 'cases' }); };
    sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = '';
  }
};

// ----- adjective and noun agreement
const GI = { m: 0, f: 1, n: 2 }, HOW = [['како́й?', 'како́го?', 'како́му?', 'како́й? како́го?', 'каки́м?', 'о како́м?'], ['кака́я?', 'како́й?', 'како́й?', 'каку́ю?', 'како́й?', 'о како́й?'], ['како́е?', 'како́го?', 'како́му?', 'како́е?', 'каки́м?', 'о како́м?'], ['каки́е?', 'каки́х?', 'каки́м?', 'каки́е? каки́х?', 'каки́ми?', 'о каки́х?']];
const CHEI = [['чей?', 'чьего́?', 'чьему́?', 'чей? чьего́?', 'чьим?', 'о чьём?'], ['чья?', 'чьей?', 'чьей?', 'чью?', 'чьей?', 'о чьей?'], ['чьё?', 'чьего́?', 'чьему́?', 'чьё?', 'чьим?', 'о чьём?'], ['чьи?', 'чьих?', 'чьим?', 'чьи? чьих?', 'чьи́ми?', 'о чьих?']];
const POSS = new Set(['мой', 'твой', 'свой', 'наш', 'ваш', 'чей']);      // a possessive is asked with чей?, not како́й?
// The adjective form that goes with a noun: row 0-2 by gender or 3 for plural, then the case. An animate masculine or plural noun takes the genitive form in the accusative.
const adjForm = (decl, row, ci, animate) => ci === 3 && row !== 1 ? (row === 2 ? decl[2][0] : decl[row][animate ? 1 : 0]) : decl[row][ci];
// «о» before a consonant, «об» before a vowel, «обо» before всём, всей, всех.
export const prepO = f => { const p = plain(f).toLowerCase(); return /^вс[её]/.test(p) ? 'обо ' : /^[аиоуэ]/.test(p) ? 'об ' : 'о '; };
const NOUNLIKE = new Set(['верующий']);      // an adjective card whose only meaning is a person («worshipper, believer»), with no «adj. noun» note
const numFor = c => /usually pl/.test(c.ru) ? 'pl' : norm(c.lem || '') === 'каждый' ? 'sg' : '';      // «ра́зные» is plural, «ка́ждый» singular
let PAIRS = null;
// Nouns each adjective stands before in the course's own sentences (Phrases and examples): «но́вый дом», «хоро́шая пого́да».
// The trainer prefers them to a random noun, so it drills phrases a Russian would say.
export function adjPairs() {
  if (PAIRS || !DICT || !SENT) return PAIRS; PAIRS = {}; const A = new Map(), N = new Map();
  for (const [lem, r] of Object.entries(DICT.a)) for (const g of r[2] || []) for (const f of g) if (f) A.set(norm(f), lem);
  for (const [lem, r] of Object.entries(DICT.n)) for (const f of [...r[3], ...r[4]]) if (f && !A.has(norm(f))) N.set(norm(f), lem);
  for (const t of [...SENT.map(x => x.ru), ...Object.values(EXTRA).map(x => x && x[0])]) { if (!t) continue; const w = norm(t).split(/[^а-я-]+/).filter(Boolean); for (let i = 0; i + 1 < w.length; i++) { const a = A.get(w[i]), n = N.get(w[i + 1]); if (a && n) (PAIRS[a] ??= new Set()).add(n); } }
  return PAIRS;
}
MODES.agree = {
  drill: true, noSrs: true, need: 'Needs adjectives with declension tables', filter: c => c.t === 'v' && c.pos === 'a' && c.lem && DICT && DICT.a[c.lem] && DICT.a[c.lem][2] && DICT.a[c.lem][2][0][0] && !/adj\. noun/.test(c.ru) && !NOUNLIKE.has(c.lem),      // «учёный (adj. noun)» is a scientist, not an adjective to agree
  start() {
    const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; }
    const ok = c => c.t === 'v' && c.pos === 'n' && c.lem && DICT.n[c.lem] && !DICT.a[c.lem] && GI[DICT.n[c.lem][0]] != null && !(DICT.n[c.lem][2] & 1) && !/(ого|его)$/.test(plain(DICT.n[c.lem][3][1] || '')) && !/(ая|яя)$/.test(plain(DICT.n[c.lem][3][0] || '')) && !/^(один|два|три|четыре|сорок|сто|.*(ять|емь|дцать|десят|сот))$/.test(plain(DICT.n[c.lem][3][0] || '').toLowerCase()) && !/\s/.test(plain(DICT.n[c.lem][3][0] || DICT.n[c.lem][4][0] || ' '));
    s.all = deckCards({ lessons: LESSONS().filter(n => n <= Math.max(S.cur, 5)), types: { v: true, c: false, f: false } }).filter(ok);
    s.nouns = s.pool.filter(ok); if (s.nouns.length < 8) s.nouns = s.all;
    const seen = new Set(); s.allowed = (s.opts.caseOnly ? [s.opts.caseOnly] : [['sg', 0], ['pl', 0], ...caseAllowed(true)]).filter(x => !seen.has(x + '') && seen.add(x + ''));      // each case once: the nominative plural is not drawn twice as often
    adjPairs();
  },
  show(c) {
    const s = SES, decl = DICT.a[c.lem][2], only = !!s.opts.caseOnly, force = numFor(c); let n, d, num, ci, noun;
    const near = s.nouns.filter(x => x.n === c.n), met = PAIRS && PAIRS[c.lem], fit = met ? s.all.filter(x => met.has(x.lem)) : [];
    const allowed = force ? s.allowed.filter(x => x[0] === force) : s.allowed, cases = allowed.length ? allowed : [[force, 0]];
    for (let i = 0; i < 40 && !noun; i++) {
      n = pickOne(fit.length && Math.random() < .75 ? fit : near.length >= 3 && Math.random() < .7 ? near : s.nouns); d = DICT.n[n.lem]; [num, ci] = pickOne(cases);
      const has = x => !!(x === 'sg' ? !(d[2] & 4) && d[3][ci] : !(d[2] & 2) && d[4][ci]);
      if (!has(num)) { const other = num === 'sg' ? 'pl' : 'sg'; if (only || force || !has(other) || !cases.some(x => x[0] === other && x[1] === ci)) continue; num = other; }      // a plural-only noun stays in the case asked, or another noun is drawn
      noun = (num === 'sg' ? d[3] : d[4])[ci];
      if (num === 'sg' && ci === 5 && isLoc(d, noun)) noun = null;      // «в лесу» is a locative: not what «о» takes
      else if (!only && ci === 3 && num === 'sg' && GI[d[0]] !== 1 && animOf(d, 'sg') && !open(ANIM_ADJ)) noun = null;      // «но́вого бра́та» waits for the adjective genitive
    }
    if (!noun) { n = s.nouns[0]; d = DICT.n[n.lem]; num = d[3][0] ? 'sg' : 'pl'; ci = 0; noun = (num === 'sg' ? d[3] : d[4])[0]; }
    noun = first(noun); const row = num === 'pl' ? 3 : GI[d[0]], anim = animOf(d, num), ans = first(adjForm(decl, row, ci, anim)), prep = ci === 5 ? prepO(ans) : '';      // the prepositional never stands alone
    const q = s.cur = { base: c, kind: 'case', ans, ruAns: true, say: prep + ans + ' ' + noun, label: `${CASES[ci][0]} ${num === 'sg' ? 'singular' : 'plural'}`, stat: 'agree', done: false };
    q.promptHtml = `<div class="q-main ru sm">${prep}<span role="img" aria-label="blank" style="display:inline-block;min-width:64px;border-bottom:3px solid var(--card-mute)">&nbsp;</span> ${ruH(noun)}</div><div class="q-sub"><b class="ru" style="color:var(--card-ink)">${ruH(decl[0][0])}</b> · ${esc(c.en)}<br>${esc(n.en)} · <span class="ru" style="font-weight:700;color:var(--card-ink)">${ruH((POSS.has(c.lem) ? CHEI : HOW)[row][ci])}</span></div>`;
    q.after = () => { const m = $('.q-main', sbody); if (m) m.innerHTML = ruH(prep + ans + ' ' + noun); };
    if (S.caseMode === 'type') { q.show = 'case'; q.hints = 0; showType(q, qCard(q)); return; }
    const same = [0, 1, 2, 3].map(r => first(adjForm(decl, r, ci, anim))), rest = shuffle(decl.flat().filter(Boolean).map(first));      // the other genders in this case first, then other cases
    q.opts = shuffle([...new Set([ans, ...same.filter(Boolean), ...rest])].slice(0, 4)); q.onPick = (i, ok) => { $$('.opt', sbody).forEach((b, k) => b.classList.add(q.opts[k] === q.ans ? 'ok' : k === i ? 'no' : 'dim')); q.after(); afterAnswer(q, ok, { stat: 'agree', xp: 7 }); };
    sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = '';
  }
};

// ----- past tense
const PAST_WHO = [['он', 0], ['она́', 1], ['оно́', 2], ['они́', 3], ['мы', 3], ['вы', 3], ['я (он)', 0], ['я (она́)', 1], ['ты (он)', 0], ['ты (она́)', 1]];
// Verbs said of only some subjects: «пожени́ться» of a couple, «жени́ться» of a man, «уда́ться» of a thing or a plan («пиро́г уда́лся», «мне удало́сь»).
const PAST_FOR = { пожениться: [3, 4, 5], жениться: [0, 3, 4, 5, 6, 8], удаться: [0, 1, 2, 3] };
MODES.past = {
  drill: true, noSrs: true, need: 'Needs verbs with past-tense forms', filter: c => c.t === 'c' && c.vb.pa && c.vb.pa.filter(Boolean).length >= 3,
  start() { const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } },
  show(c) {
    const s = SES, vb = c.vb, lim = PAST_FOR[c.inf], who = pickOne(PAST_WHO.filter((w, k) => vb.pa[w[1]] && (!lim || lim.includes(k)))), cell = vb.pa[who[1]], ans = first(cell), subj = who[0].replace(/\s*\(.*\)/, '');      // «уда́лось//удало́сь»: the first is shown, either is typed
    const q = s.cur = { base: c, kind: 'case', ans: S.caseMode === 'type' ? cell.split('//').join(' / ') : ans, ruAns: true, say: plain(subj) + ' ' + ans, label: 'Past tense', stat: 'past', done: false };
    q.promptHtml = `<div class="q-main ru">${ruH(who[0])} …</div><div class="q-sub"><b class="ru" style="color:var(--card-ink)">${ruH(vb.i)}</b> · ${esc(c.en)} · ${vb.a === 'pf' ? 'perfective' : vb.a === 'both' ? 'both aspects' : 'imperfective'}</div>`;
    if (S.caseMode === 'type') { q.show = 'case'; q.hints = 0; showType(q, qCard(q)); return; }
    q.opts = shuffle([...new Set(vb.pa.filter(Boolean).map(first))]); q.onPick = (i, ok) => { $$('.opt', sbody).forEach((b, k) => b.classList.add(q.opts[k] === q.ans ? 'ok' : k === i ? 'no' : 'dim')); const m = $('.q-main', sbody); if (m) m.innerHTML = ruH(subj + ' ' + ans); afterAnswer(q, ok, { stat: 'past', xp: 7 }); };
    sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = '';
  }
};

// ----- aspect pairs
MODES.pairs = {
  drill: true, noSrs: true, need: 'Needs verbs with an aspect partner', filter: c => c.t === 'c' && c.vb.p && D.verbs[c.vb.p] && c.vb.a !== 'both',      // a verb of both aspects has no partner to ask for
  start() { const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } },
  show(c) {
    const s = SES, pf = c.vb.a !== 'pf', q = s.cur = { base: c, card: c, kind: 'pair', show: 'ru', label: `Its ${pf ? 'perfective' : 'imperfective'} partner?`, promptHtml: `<div class="q-main ru">${ruH(c.vb.i)}</div><div class="q-sub">${esc(c.en)} · ${pf ? 'imperfective' : 'perfective'}</div>`, ans: D.verbs[c.vb.p].i, ruAns: true, say: c.vb.i, done: false };
    q.opts = mcOptions(q, 4); sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = '';
  }
};

// ----- numbers (the words, questions and checks are in js/numbers.js)
MODES.numbers = {
  drill: true, noCards: true,
  start() { const s = SES, n = S.drillN || 15, seen = new Set(); s.q = Array.from({ length: n }, (_, i) => { let x; for (let k = 0; k < 30; k++) { x = numQ(S.numKind, S.numMax); if (!seen.has(x.words)) break; } seen.add(x.words); return { id: 'num:' + i, t: 'n', ru: x.words, en: x.ans, n: 0, num: x }; }); s.total = n; },      // no number twice in a round
  show(c) {
    const s = SES, x = c.num, kind = NUM_KINDS.some(k => k[0] === S.numKind) ? S.numKind : 'hear', write = kind === 'write' || kind === 'pricew', hear = HEAR_KINDS.has(kind);
    const q = s.cur = { base: c, kind: 'num', ans: x.ans, ruAns: write, say: x.words, label: NUM_KINDS.find(k => k[0] === kind)[1], done: false, stat: 'numbers' };
    const body = `<div class="q-main${x.show ? '' : ' ru sm'}">${x.show ? esc(x.show) : ruH(x.words)}</div>`;
    const head = hear ? audioHead(q.label,'<button class="chip" data-act="promptPlay" data-rate="1.25">Faster</button>')
      : `<div class="qcard"><div class="qlabel">${q.label}</div>${body}</div>`;
    const shown = a => kind === 'phone' ? a.replace(/^(\d)(\d{3})(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3-$4-$5') : /^\d+$/.test(a) ? group(a) : a;
    q.check = giveUp => {
      if (q.unheard || q.done) return;
      const inp = $('#tin'), val = inp.value.trim(); if (!giveUp && !val) return; const ok = !giveUp && numCheck(kind, x, val);
      q.done = true; q.you = giveUp ? '' : val; inp.classList.add(ok ? 'ok' : 'no'); inp.readOnly = true;
      $('#res').innerHTML = ok ? `<div class="res ok"><b class="ru">${ruH(pickOne(PRAISE))}</b><span class="ans ru" style="font-size:18px">${ruH(x.words)}</span></div>` : `<div class="res no"><b>${giveUp ? 'Here it is' : 'Not quite'}</b><span class="ans${write ? ' ru' : ''}">${write ? ruH(x.ans) : esc(shown(x.ans))}</span><small class="ru" style="font-size:16px">${write ? (giveUp ? '' : 'You wrote: ' + diffHtml(val, plain(x.ans))) : ruH(x.words)}</small></div>`;
      drillRec(c, ok, { stat: 'numbers', typed: true, xp: 7 }); fb(ok); nextBtn(s, c, ok, Math.max(S.advMs, 900));
    };
    showType(q, head); const inp = write ? toArea() : $('#tin'); inp.placeholder = x.hint;
    if (!(S.kbd && q.ruAns)) inp.inputMode = kind === 'kop' || kind === 'date' ? 'decimal' : x.digits ? 'numeric' : 'text';      // the built-in Russian keyboard keeps the field to itself
    sfoot.innerHTML = `<div class="frow"><button class="btn s" data-act="skip">Don’t know</button><button class="btn p" data-act="check">Check</button></div>`;
    if (hear) { q.tts=true; q.writtenFallback=()=>writtenHead('Read the number',body); return playPrompt(s,q); }
  }
};
export const numKinds = NUM_KINDS;

// ----- sentences: fill the gap, rebuild the order, write what you hear
let SENT = null, SIDX = null, SENSE = null, EXTRA = {};
// The words of a sentence as the trainers compare them: no stress marks, capitals or punctuation, ё as е.
const words = t => norm(t).replace(/[.!?…,«»—–:;"“”()]/g, ' ').split(/\s+/).filter(Boolean);
const PROPER = /^(москв|росси|сибир|байкал|беринг|кита|киев|петербург|калифорни|америк|европ|украин|франци|германи|англи|лун[аыуеой])/i;
// The tiles of a sentence: punctuation off, and lower case only where a capital just marks the start of a sentence (Москва́, ЧС and
// «С Но́вым го́дом» keep theirs).
export function tilesOf(ru) {
  const out = []; let start = true;
  for (const t of ru.replace(/[«»"“”]/g, ' ').split(/\s+/).filter(Boolean)) {
    const w = t.replace(/[.!?…,—–:;()]/g, '');
    if (w) out.push(!start || (w.length > 1 && w === w.toUpperCase()) || PROPER.test(plain(w)) ? w : w[0].toLowerCase() + w.slice(1));
    start = /[.!?…:]$/.test(t) || (start && !w);
  }
  return out;
}
const sentId = x => x.n + ':' + norm(x.ru).replace(/[^а-я]/g, '').slice(0, 24);
// When each sentence was last shown, so a round starts with the ones not seen for longest (META.sseen, at most 900 kept).
function markSeen(x) { const m = META.sseen ??= {}; m[sentId(x)] = Date.now(); const k = Object.keys(m); if (k.length > 900) k.sort((a, b) => m[a] - m[b]).slice(0, k.length - 800).forEach(id => delete m[id]); }
let sentenceLoad=null, complete=false;
export const sentencesReady = () => complete;
export function prepSentences() {
  if (complete) return Promise.resolve(SENT);
  // The background warm-up, a just-opened card and a drill can start together.
  return sentenceLoad ??= indexSentences().finally(()=>{ sentenceLoad=null; });
}
async function indexSentences() {
  const [raw, extra, senses]=await Promise.all([loadSentences(),
    getJSON('data/examples.json').catch(()=>null),
    getJSON('data/card-examples.json').catch(()=>null)]);
  const valid=[raw,extra,senses].every(x=>x && Object.keys(x).length);
  if (!valid && SENT?.length) return SENT;
  SENT = []; SIDX = {}; SENSE = {}; EXTRA = extra || {}; PAIRS=null;
  const posOf = {}; for (const c of Object.values(CARDS)) if (c.t === 'v' && c.pos) posOf[norm(headAcc(c.ru))] ??= c.pos;
  const shape = (t, lem) => { t = plain(t).toLowerCase(); const l = norm(lem || ''); if (D.verbs[l] || (!posOf[l] && /(ть|ться|ти|чь)$/.test(l))) return /(ть|ться|ти|тись|чь|чься)$/.test(t) ? 'inf' : /(л|ла|ло|ли|лся|лась|лось|лись)$/.test(t) ? 'vpast' : 'vfin'; const p = posOf[l]; return p === 'a' ? 'adj' : p === 'n' ? 'noun' : 'other'; };
  for (const n in raw) for (const r of raw[n]) {
    // r: [Russian with the gap in braces, English, the card's headword, other natural orders]. A headword with more than the word
    // («рабо́чий (adj. noun)», «учи́ть / научи́ть») names one card of several that share the word, and is that card's example.
    const m = /\{([^}]+)\}/.exec(r[0]), sense = r[2] && norm(headword(r[2])) !== norm(r[2]) ? norm(r[2]) : '';
    const s = { n: +n, ru: r[0].replace(/[{}]/g, ''), en: r[1], target: m ? m[1] : null, lem: sense ? norm(headword(r[2])) : r[2] || (m ? norm(m[1]) : null), sense, tpl: r[0], alts: Array.isArray(r[3]) ? r[3] : [] };
    if (s.target) s.shape = shape(s.target, s.lem); SENT.push(s); if (s.lem) (SIDX[norm(s.lem)] ??= []).push(s); if (sense) (SENSE[sense] ??= []).push(s);
  }
  const pickFor = (c, a) => a[(c.id.length + (c.n || 0)) % a.length], asEx = s => [s.ru, s.en, s.target], owner = new Map(SENT.filter(s => s.sense).map(s => [norm(s.ru), s.sense]));
  // A Phrases sentence fits a card when it uses the card's own verb (not «сказа́л» for говори́ть, not «пострада́ли» for страда́ть), and,
  // for a phrase card, the rest of the phrase («сдать бага́ж», not «сдаю́т ко́мнату»).
  const fits = (c, s) => {
    if (!s.target) return false;
    const parts = c.ru.replace(/\([^)]*\)|\[[^\]]*\]|\+\s*[A-Za-z.]+/g, ' ').split(/\s*(?:\/|,|;|–| - )\s*/).map(p => p.trim()).filter(Boolean), t = norm(s.target);
    const vs = parts.map(p => p.split(/\s+/)[0]).map(w => D.verbs[plain(w)] || D.verbs[norm(w)]).filter(Boolean);
    if (vs.length && !vs.some(v => [v.i, ...v.np, ...v.pa, ...(v.im || [])].some(f => f && norm(f).split('//').includes(t)))) return false;
    const text = norm(s.ru); return parts.flatMap(p => p.split(/\s+/).slice(1)).map(norm).filter(w => w.length > 3 && /^[а-я-]+$/.test(w)).every(w => text.includes(w.slice(0, Math.max(4, w.length - 2))));
  };
  // A custom card's own example, with the form of its word marked so the Coach can use it for completing the sentence.
  const customEx = c => { const w = norm(headword(c.ru) || c.ru).split(' ')[0], stem = w.slice(0, Math.max(3, w.length - 2)), tok = (c.ex.match(/[А-Яа-яЁё́-]+/g) || []).find(x => norm(x).startsWith(stem)); return tok ? [c.ex, c.exEn || '', tok] : [c.ex, c.exEn || '']; };
  // A card's example: a sentence written for this very card, then a Phrases sentence of its own lesson, then the card's entry in
  // data/examples.json, then a Phrases sentence of the nearest earlier lesson; never one from a later lesson.
  hooks.exampleFor = c => {
    if (c.t !== 'v' || !SIDX) return null;
    // A failed download must not substitute a homonym or cache an incomplete index.
    if (!complete) return c.ex ? customEx(c) : null;
    if (Object.hasOwn(senses,c.id)) return senses[c.id];
    if (c.ex) return customEx(c);
    if (SENSE[c.key]) return asEx(pickFor(c, SENSE[c.key]));
    const key = norm(plain(headAcc(c.ru)) || c.key), cand = (SIDX[key] || []).filter(s => s.n <= c.n && (!s.sense || s.sense === c.key) && fits(c, s)), same = cand.filter(s => s.n === c.n);
    if (same.length) return asEx(pickFor(c, same));
    const ex = EXTRA[c.n + ':' + key] || EXTRA[c.n + ':' + c.key], twin = ex && owner.get(norm(ex[0])); if (ex && (!twin || twin === c.key)) return ex;      // not the sentence written for its twin
    if (!cand.length) return null; const near = Math.max(...cand.map(s => s.n)); return asEx(pickFor(c, cand.filter(s => s.n === near)));
  };
  complete=valid;
  return SENT;
}
// The sentences of a round: the chosen lessons' Phrases and, for Word order and Dictation, their example sentences too; the ones not
// seen for longest come first, the Phrases before the examples.
const sentCards = (more, ok = () => true) => {
  const one = SES.opts && SES.opts.lesson, src = one ? (REV(one) || [one]) : S.lessons, ls = new Set(src), max = Math.max(...src.filter(n => n < 100), one ? 0 : S.cur);
  let pool = SENT.filter(s => ls.has(s.n) && ok(s)), inL = n => ls.has(n); if (pool.length < 6) { pool = SENT.filter(s => s.n <= max && ok(s)); inL = n => n <= max; }
  if (more) { const have = new Set(pool.map(s => norm(s.ru))); for (const [k, e] of Object.entries(EXTRA)) { const i = k.indexOf(':'), n = +k.slice(0, i); if (!inL(n) || !e || !e[0] || !e[1]) continue; const x = { n, ru: e[0], en: e[1], target: e[2] || null, lem: k.slice(i + 1), tpl: e[0], alts: [], ex: true }; if (have.has(norm(x.ru)) || !ok(x)) continue; have.add(norm(x.ru)); pool.push(x); } }
  const m = META.sseen || {}; return shuffle(pool).sort((a, b) => (m[sentId(a)] || 0) - (m[sentId(b)] || 0) || (a.ex ? 1 : 0) - (b.ex ? 1 : 0)).slice(0, S.drillN || 15).map((s, i) => ({ id: 's:' + s.n + ':' + i, t: 's', n: s.n, ru: s.ru, en: s.en, s }));
};
// 'Redo missed' passes the round's missed sentences back in: they are the round, not a fresh draw.
const redoSents = s => s.q.length && s.q.every(c => c && c.t === 's' && c.s) ? s.q.slice() : null;
const cellOf = (lem, t) => { const d = DICT && DICT.n[norm(lem || '')]; if (!d) return null; const p = norm(t); for (const [num, tab] of [['sg', d[3]], ['pl', d[4]]]) { const ci = tab.findIndex(f => f && norm(first(f)) === p); if (ci >= 0) return [num, ci]; } return null; };
MODES.cloze = {
  drill: true, noCards: true, need: 'No sentences for these lessons yet',
  start() { const s = SES; s.q = redoSents(s) || sentCards(false, x => x.target); s.total = s.q.length; },
  show(c) {
    const s = SES, t = c.s.target, blank = c.s.tpl.replace(/\{[^}]+\}/, '⟨____⟩'); stopSpeak(); markSeen(c.s);      // the last sentence stops when the next one shows
    // wrong choices: the same kind of word (an infinitive against infinitives, a noun against nouns) from nearby lessons first, and a noun in the case and number of the gap
    const cand = SENT.filter(x => x.target && norm(x.target) !== norm(t)), same = x => x.shape === c.s.shape, gap = x => Math.abs(x.n - c.n), cell = c.s.shape === 'noun' && cellOf(c.s.lem, t), opts = [];
    const formOf = x => { if (cell && x.shape === 'noun') { const d = DICT.n[norm(x.lem || '')], f = d && first((cell[0] === 'sg' ? d[3] : d[4])[cell[1]]); if (f) return f; } return x.target; };
    for (const tier of [cand.filter(x => same(x) && gap(x) <= 3), cand.filter(x => same(x) && gap(x) <= 12), cand.filter(same), cand.filter(x => gap(x) <= 3), cand]) { for (const x of shuffle(tier)) { const f = formOf(x), o = plain(f).toLowerCase(); if (o !== plain(t).toLowerCase() && !opts.some(y => plain(y).toLowerCase() === o)) opts.push(f); if (opts.length >= 3) break; } if (opts.length >= 3) break; }
    const q = s.cur = { base: c, kind: 'cloze', ans: t, ruAns: true, say: c.s.ru, label: 'Fill the gap', done: false };
    q.promptHtml = `<div class="q-main ru sm">${ruH(blank).replace('⟨____⟩', '<span role="img" aria-label="blank" style="display:inline-block;min-width:74px;border-bottom:3px solid var(--card-mute)">&nbsp;</span>')}</div><div class="q-sub">${esc(c.en)}</div>`;
    const lower = t[0] === t[0].toLowerCase(); q.opts = shuffle([t, ...opts.map(f => lower ? f[0].toLowerCase() + f.slice(1) : f[0].toUpperCase() + f.slice(1))]);
    q.onPick = (i, ok) => { $$('.opt', sbody).forEach((b, k) => b.classList.add(q.opts[k] === q.ans ? 'ok' : k === i ? 'no' : 'dim')); const m = $('.q-main', sbody); if (m) m.innerHTML = ruH(c.s.ru); drillRec(c, ok, { xp: 8 }); fb(ok); sayAfter(c.s.ru, { force: true }); nextBtn(s, c, ok, Math.max(S.advMs, 1400)); };
    sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = '';
  }
};
const buildable = x => { const n = tilesOf(x.ru).length; return n >= 3 && n <= 9; };
MODES.build = {
  drill: true, noCards: true, need: 'No sentences for these lessons yet',
  start() { const s = SES; s.q = redoSents(s) || sentCards(true, buildable); s.total = s.q.length; },
  show(c) {
    const s = SES; stopSpeak(); markSeen(c.s);
    // Every natural order is right: the one written, and the others listed with it in tools/content/sentences.txt.
    const w = tilesOf(c.s.ru), key = w.map(norm).join(' '), alts = (c.s.alts || []).map(a => tilesOf(a).map(norm).join(' ')), right = [key, ...alts];
    let order = shuffle(w.map((x, i) => i)), guard = 0; while (right.includes(order.map(i => norm(w[i])).join(' ')) && guard++ < 8) order = shuffle(order);
    s.cur = { base: c, w, tiles: order.map(i => w[i]), used: [], done: false, say: c.s.ru, build: true, key, alts };
    const audio = s.mode === 'dictation' && !s.written, body=`<div class="q-main en sm">${esc(c.en)}</div>`;
    const head = audio ? audioHead('Build what you hear') : `<div class="qcard">${s.written?'<p class="sound-status" role="status">Audio unavailable · written practice</p>':''}<div class="qlabel">Put the words in order</div>${body}</div>`;
    s.cur.written=!!s.written;
    sbody.innerHTML = `${head}<div class="slots" id="slots"></div><div class="bank" id="bank">${s.cur.tiles.map((x, i) => `<button class="tl word" data-act="btl" data-i="${i}">${ruH(x)}</button>`).join('')}</div><div id="res"></div>`;
    sfoot.innerHTML = `<div class="frow"><button class="btn s" data-act="skip">Don’t know</button><button class="btn p" data-act="check">Check</button></div>`; s.cur.check = giveUp => buildCheck(giveUp); if (audio) {
      s.cur.writtenFallback=()=>writtenHead('Put the words in order',body);
      return playPrompt(s,s.cur);
    }
  }
};
// Dictation is written: the sentence is typed and checked word for word (stress, ё, capitals and punctuation aside). «Show the words»
// turns that one sentence into the easier word tiles.
MODES.dictation = {
  drill: true, noCards: true, need: MODES.build.need, start: MODES.build.start,
  show(c) {
    const s = SES; if (s.written || (s.easy ??= {})[c.id]) return MODES.build.show(c);
    stopSpeak(); markSeen(c.s); const q = s.cur = { base: c, kind: 'dict', ans: c.s.ru, ruAns: true, say: c.s.ru, label: 'Write what you hear', done: false };
    const head = audioHead('Write what you hear','<button class="chip" id="dtiles">Show the words</button>');
    q.check = giveUp => dictCheck(giveUp); showType(q, head); const inp = toArea(); if (inp) inp.placeholder = 'the whole sentence';
    const t = $('#dtiles'); if (t) t.onclick = () => { if (SES !== s || s.cur !== q || q.done) return; s.easy[c.id] = 1; MODES.build.show(c); };
    q.writtenFallback=()=>{ s.written=true; MODES.build.show(c); };
    return playPrompt(s,q);
  }
};
function dictCheck(giveUp) {
  const s = SES, q = s.cur, inp = $('#tin'); if (!q || q.unheard || q.done || !inp) return; const val = inp.value.trim(); if (!giveUp && !val) return;
  const ok = !giveUp && words(val).join(' ') === words(q.ans).join(' '); q.done = true; q.you = giveUp ? '' : val; inp.classList.add(ok ? 'ok' : 'no'); inp.readOnly = true;
  $('#res').innerHTML = ok ? `<div class="res ok"><b class="ru">${ruH(pickOne(PRAISE))}</b><span class="ans ru" style="font-size:19px">${ruH(q.say)}</span></div>`
    : `<div class="res no"><b>${giveUp ? 'Here it is' : 'Not quite'}</b><span class="ans ru" style="font-size:19px">${ruH(q.say)}</span>${giveUp ? '' : `<small class="ru" style="font-size:16px">You wrote: ${diffHtml(val, plain(q.say))}</small>${/\d/.test(val) ? '<small>Write the numbers out in words.</small>' : ''}`}</div>`;
  const lr = $('#lrev'); if (lr) lr.innerHTML = `<div class="q-sub" style="margin-top:10px">${esc(q.base.en)}</div>`;
  drillRec(q.base, ok, { xp: 12, typed: true }); fb(ok); nextBtn(s, q.base, ok, Math.max(S.advMs, 1500), { override: !ok && !giveUp });
}
function buildDraw() { const q = SES.cur; $('#slots').innerHTML = q.used.map((ti, k) => `<button class="tl word" data-act="unbtl" data-k="${k}">${ruH(q.tiles[ti])}</button>`).join(''); $$('#bank .tl').forEach((b, i) => b.classList.toggle('used', q.used.includes(i))); }
// The sentence is judged when Check is tapped, so the last tile can still be moved.
export function buildTap(i) { const s = SES, q = s && s.cur; if (!q || q.done || !q.build || s.fin || q.used.includes(i)) return; q.used.push(i); sfx('tile'); hap(); buildDraw(); const r = $('#res'); if (r) r.innerHTML = ''; }
export function buildBack(k) { const q = SES.cur; if (!q || q.done || !q.build) return; q.used.splice(k, 1); sfx('untile'); hap(); buildDraw(); }
function buildCheck(giveUp) {
  const s = SES, q = s.cur; if (!q || q.unheard || q.done || s.fin) return; if (!giveUp && !q.used.length) return;
  if (!giveUp && q.used.length < q.w.length) return nudge('Place every word, then tap Check.');
  const got = q.used.map(t => norm(q.tiles[t])).join(' '), alt = got !== q.key && q.alts.includes(got), ok = !giveUp && (got === q.key || alt); q.done = true;
  q.you = giveUp ? '' : q.used.map(t => q.tiles[t]).join(' '); q.ans = q.say; q.ruAns = true;      // the notebook shows the order built against the Russian, not the English
  $('#slots').classList.add(ok ? 'ok' : 'no');
  $('#res').innerHTML = ok ? `<div class="res ok"><b class="ru">${ruH(pickOne(PRAISE))}</b>${alt ? '<small>Also natural:</small>' : ''}<span class="ans ru" style="font-size:19px">${ruH(q.say)}</span></div>`
    : `<div class="res no"><b>${giveUp ? 'Here it is' : 'One natural order is'}</b><span class="ans ru" style="font-size:19px">${ruH(q.say)}</span>${giveUp ? '' : '<small>If your order is natural Russian too, tap I was right.</small>'}</div>`;
  const lr = $('#lrev'); if (lr) lr.innerHTML = `<div class="q-sub" style="margin-top:10px">${esc(q.base.en)}</div>`;
  drillRec(q.base, ok, { xp: s.mode === 'dictation' ? 8 : 10 }); fb(ok); if (s.mode !== 'dictation' || !ok) sayAfter(q.say, { force: true }); nextBtn(s, q.base, ok, Math.max(S.advMs, 1500), { override: !ok && !giveUp });
}

// ----- speak: listen, record yourself, compare
let REC = null;      // the take: { s, q, pending } while the microphone is being asked for, then { s, q, rec, stream }
const notesOf = t => (t.match(/\([^)]*\)|\[[^\]]*\]|\+\s*[A-Za-z.]+/g) || []).join(' ');
const sayOf = t => t.replace(/\([^)]*\)|\[[^\]]*\]|\+\s*[A-Za-z.]+/g, ' ').replace(/\s+/g, ' ').replace(/\s+([,.!?…])/g, '$1').trim();      // what is said: the word without its grammar notes
MODES.speak = {
  drill: true, need: 'Needs vocabulary cards', filter: c => (c.t === 'v' || c.t === 'c') && !/…|\.\.\./.test(c.ru),      // «За ско́лько вре́мени … ?» is not a thing to say
  // Whole sentences too: about one item in four is a sentence of the chosen lessons, for intonation and flow, not only single words.
  start() { const s = SES; if (S.drillN > 0) s.q = s.q.slice(0, S.drillN); const k = SENT && !s.opts.today ? Math.min(Math.round(s.q.length / 4), 4) : 0, ss = k ? sentCards(false).slice(0, k) : []; if (ss.length) { s.q = s.q.slice(0, s.q.length - ss.length); ss.forEach((x, i) => s.q.splice(Math.min(s.q.length, 2 + i * 4), 0, x)); } s.total = s.q.length; s.onClose = stopRec; },
  show(c) {
    stopRec(); const s = SES, raw = c.t === 'c' ? c.vb.i : c.ru, say = sayOf(raw) || raw, note = notesOf(raw); s.cur = { base: c, say, done: false, speak: true, blob: null, cmp: 0 };
    sbody.innerHTML = `<div class="qcard"><div class="qlabel">Say it aloud</div><div class="q-main ru${plain(say).length > 22 ? ' sm' : ''}">${ruH(say)}</div>${note ? `<div class="q-sub ru" style="font-size:14px">${ruH(note)}</div>` : ''}<div class="q-sub">${esc(c.en)}</div></div>
    <div class="rec"><button class="ibtn" style="width:64px;height:64px;border-radius:50%" data-act="say" data-say="${esc(say)}" data-force="1" aria-label="Hear it">${ic('speaker')}</button><button class="recbtn" data-act="rec" id="recbtn" aria-label="Record" aria-pressed="false">${ic('mic')}</button><button class="ibtn" style="width:64px;height:64px;border-radius:50%;opacity:.4" data-act="recPlay" id="recplay" disabled aria-label="Play my recording">${ic('play', 'fill')}</button></div>
    <p class="note" style="text-align:center" id="rechint" aria-live="polite">Listen first. Then tap the red button, say it, and tap again to stop.</p>`;
    sfoot.innerHTML = `<div class="frow"><button class="btn s" data-act="spk" data-g="0" style="flex:0 0 auto;padding-left:18px;padding-right:18px">Skip</button><button class="btn s spkg" data-act="spk" data-g="1" disabled>Needs work</button><button class="btn p spkg" data-act="spk" data-g="3" disabled>Sounds right</button></div>`; speak(say, { force: true });
  }
};
const recHint = t => { const h = $('#rechint'); if (h) h.textContent = t; };
const recBtn = on => { const b = $('#recbtn'); if (!b) return; b.classList.toggle('on', on); b.classList.remove('wait'); b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? 'Stop recording' : 'Record'); };
function stopRec() { const r = REC; REC = null; if (!r) return; try { r.rec && r.rec.state !== 'inactive' && r.rec.stop(); } catch (e) { } try { r.stream && r.stream.getTracks().forEach(t => t.stop()); } catch (e) { } }
function cancelTake() {
  if (!REC) return;
  stopRec(); applySession(); recBtn(false); recHint('Recording cancelled. Try again or skip.');
}
document.addEventListener('visibilitychange',()=>{ if (document.hidden) cancelTake(); });
window.addEventListener('pagehide',cancelTake);
window.addEventListener('rc-closed',cancelTake);
export async function recToggle() {
  const s = SES, q = s && s.cur; if (!q || !q.speak || q.done || s.fin) return;
  if (REC) { if (REC.q === q) { if (!REC.pending) try { REC.rec.stop(); } catch (e) { } return; } stopRec(); }      // a second tap while the microphone starts does nothing
  if (typeof MediaRecorder!=='function' || !navigator.mediaDevices?.getUserMedia) {
    recHint('Recording unavailable. Practice aloud and choose Skip to continue without a grade.'); return;
  }
  stopSpeak(); q.cmp++; const request=REC={ s, q, pending: true }; const b = $('#recbtn'); if (b) b.classList.add('wait');      // q.cmp: a comparison still waiting for the model voice must not play the old take
  const alive = () => SES === s && s.cur === q && !s.fin && !q.done;
  try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) { }      // iOS records only in a session that allows it
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { if (REC!==request) return; REC = null; applySession(); if (alive()) { recBtn(false); toast('The microphone is not available', 'Allow the microphone when the app asks, or in Settings → Apps → Safari → Microphone', 'info'); sfx('err'); } return; }
  if (!alive() || REC!==request || document.hidden) { stream.getTracks().forEach(t => t.stop()); if (REC===request) { REC=null; applySession(); recBtn(false); } return; }      // the card or the session moved on while the microphone started
  let rec; try { const type = window.MediaRecorder && MediaRecorder.isTypeSupported ? ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t)) : null; rec = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream); }
  catch (e) { stream.getTracks().forEach(t => t.stop()); REC = null; applySession(); recBtn(false); toast('Recording does not work here', 'This browser cannot record sound', 'info'); sfx('err'); return; }
  const chunks = []; REC = { s, q, rec, stream };
  const cap = setTimeout(() => { try { rec.state !== 'inactive' && rec.stop(); } catch (e) { } }, SES && SES.cur && SES.cur.base && SES.cur.base.t === 's' ? 15000 : 8000), watch = setInterval(() => { if (!alive()) try { rec.state !== 'inactive' && rec.stop(); } catch (e) { } }, 300);      // never past 8 s (15 for a sentence), and never past the card or the session
  rec.ondataavailable = e => e.data && e.data.size && chunks.push(e.data);
  rec.onerror=()=>{
    clearTimeout(cap); clearInterval(watch);
    if (REC?.rec!==rec) return;
    stopRec(); applySession();
    if (alive()) { recBtn(false); recHint('Recording failed. Try again or skip without a grade.'); }
  };
  rec.onstop = async () => {
    clearTimeout(cap); clearInterval(watch); stream.getTracks().forEach(t => t.stop()); if (REC?.rec!==rec) return; REC = null; applySession(); if (!alive()) return;
    recBtn(false);
    if (!chunks.length) { recHint('No sound recorded. Try again or skip without a grade.'); return; }
    q.blob = new Blob(chunks, { type: rec.mimeType || 'audio/mp4' }); const p = $('#recplay'); if (p) { p.disabled = false; p.style.opacity = 1; }
    META.tot.spoken = (META.tot.spoken || 0) + 1; save(); recHint('Now compare: the model first, then you.');
    const t = q.cmp; await speak(q.say, { force: true }); if (alive() && q.cmp === t && !REC) await playBlob(q.blob);
    if (alive()) { $$('.spkg', sfoot).forEach(x => { x.disabled = false; }); if (q.cmp === t) recHint('How did it sound? Record again, or grade it.'); }      // a grade means something only once you have heard yourself
  };
  try { rec.start(); } catch (e) { clearTimeout(cap); clearInterval(watch); stopRec(); applySession(); recBtn(false); return; }
  recBtn(true); sfx('tap'); hap(); recHint('Recording… tap again to stop.');
}
export function recPlay() { const q = SES && SES.cur; if (q && q.blob && !REC) { stopSpeak(); q.cmp++; playBlob(q.blob); } }
// Skip (g 0) moves on with nothing recorded: no answer is counted, right or wrong.
export function speakGrade(g) {
  const s = SES, q = s && s.cur; if (!q || q.done || !q.speak || s.fin) return; if (g && !q.blob) return; q.done = true; stopRec(); stopSpeak();
  if (!g) { sfx('tap'); return advance(q.base, false); }
  const ok = g > 1; drillRec(q.base, ok, { xp: 6 }); sfx(ok ? 'good' : 'hard', s.combo); hap(); react(ok); advance(q.base, !ok && S.requeue && (s.tries[q.base.id] = (s.tries[q.base.id] || 0) + 1) < 2);
}

// ----- alphabet and handwriting
export const ABC = [['А', 'а', 'a', 'a in father'], ['Б', 'бэ', 'b', 'b in bed'], ['В', 'вэ', 'v', 'v in van'], ['Г', 'гэ', 'g', 'g in go'], ['Д', 'дэ', 'd', 'd in dog'], ['Е', 'е', 'ye', 'ye in yes; after a consonant it softens it (нет); unstressed, close to и'], ['Ё', 'ё', 'yo', 'yo in yonder; always stressed'], ['Ж', 'жэ', 'zh', 's in measure'], ['З', 'зэ', 'z', 'z in zoo'], ['И', 'и', 'ee', 'ee in meet'], ['Й', 'и кра́ткое', 'y', 'y in boy'],
['К', 'ка', 'k', 'k in kit'], ['Л', 'эль', 'l', 'hard л like the l in full (tongue back); soft ль like the l in million'], ['М', 'эм', 'm', 'm in map'], ['Н', 'эн', 'n', 'n in no'], ['О', 'о', 'o', 'o in more; “a” when unstressed'], ['П', 'пэ', 'p', 'p in pot'], ['Р', 'эр', 'r', 'rolled r'], ['С', 'эс', 's', 's in sun'], ['Т', 'тэ', 't', 't in top'], ['У', 'у', 'oo', 'oo in boot'], ['Ф', 'эф', 'f', 'f in fun'],
['Х', 'ха', 'kh', 'ch in Scottish loch'], ['Ц', 'цэ', 'ts', 'ts in cats'], ['Ч', 'че', 'ch', 'ch in chair'], ['Ш', 'ша', 'sh', 'sh in shut, tongue back'], ['Щ', 'ща', 'shch', 'long soft sh'], ['Ъ', 'твёрдый знак', '—', 'hard sign: no sound of its own; keeps the y-sound of е, ё, ю, я after it (съесть)'], ['Ы', 'ы', 'y', 'like i in bit, tongue pulled back'], ['Ь', 'мя́гкий знак', '—', 'soft sign: softens the consonant before it; before a vowel it adds a y-sound (семья́)'], ['Э', 'э', 'e', 'e in bet'], ['Ю', 'ю', 'yu', 'you; after a consonant it softens it (люблю́)'], ['Я', 'я', 'ya', 'ya in yard; after a consonant it softens it (мя́со); unstressed, close to и']];
const ABC_LOOK = ['ШЩЦ', 'ЬЪЫБ', 'ИЙН', 'ЕЭЁЗ', 'ВРНСУХ', 'ЖХК', 'ГТП', 'ДЛ', 'ЮЯ', 'ОА'];      // letters a beginner mixes up, the Latin look-alikes among them
const named = a => plain(a[1]).toLowerCase() !== a[0].toLowerCase();      // a vowel's name is the letter itself: nothing to ask
MODES.alphabet = {
  drill: true, noCards: true,
  // The whole alphabet every round, the letters missed before first (META.abc counts each letter's recent misses).
  start() { const s = SES, miss = META.abc || {}; s.q = shuffle(ABC).sort((x, y) => (miss[y[0]] || 0) - (miss[x[0]] || 0)).map(a => ({ id: 'abc:' + a[0], t: 'a', ru: a[0], en: a[3], a, n: 0 })); s.total = s.q.length; },
  show(c) {
    const s = SES, a = c.a, mode = pickOne([0, 1, ...(named(a) ? [2] : []), ...(noRuVoice() ? [] : [3])]), pool = ABC.filter(x => x !== a && (mode !== 2 || named(x)));
    const near = shuffle([...new Set(ABC_LOOK.filter(g => g.includes(a[0])).join(''))]).map(L => pool.find(x => x[0] === L)).filter(Boolean), others = [...new Set([...near, ...shuffle(pool)])].slice(0, 3);      // look-alikes first
    const q = s.cur = { base: c, kind: 'abc', done: false, say: a[1], ruAns: mode !== 0 };
    if (mode === 1 || mode === 3) {
      q.label = mode === 1 ? 'Which letter makes this sound?' : 'Which letter is this?'; q.ans = a[0] + ' ' + a[0].toLowerCase(); q.opts = shuffle([q.ans, ...others.map(x => x[0] + ' ' + x[0].toLowerCase())]);
      q.promptHtml = mode === 1 ? `<div class="q-main en sm">${esc(a[3])}</div>` : audioHead('Listen for the letter');
    }
    else { q.label = mode === 0 ? 'How does this letter sound?' : 'What is this letter called?'; q.promptHtml = `<div class="q-main ru" style="font-size:72px">${a[0]} ${a[0].toLowerCase()}</div>`; q.ans = mode === 0 ? a[3] : plain(a[1]); q.opts = shuffle([q.ans, ...others.map(x => mode === 0 ? x[3] : plain(x[1]))]); }      // no speaker before the answer: it would say the name
    q.onPick = (i, ok) => {
      $$('.opt', sbody).forEach((b, k) => b.classList.add(q.opts[k] === q.ans ? 'ok' : k === i ? 'no' : 'dim'));
      const m = META.abc ??= {}; if (!ok) m[a[0]] = (m[a[0]] || 0) + 1; else if (m[a[0]] > 1) m[a[0]]--; else delete m[a[0]];
      const r = $('#res'); if (r) r.innerHTML = `<div class="res ${ok ? 'ok' : 'no'}"><span class="ans ru">${a[0]} ${a[0].toLowerCase()} · ${ruH(a[1])}</span><small>${esc(a[3])}</small></div>`;      // the letter, its name and its sound together
      drillRec(c, ok, { xp: 4 }); fb(ok); sayAfter(a[1], { force: true, tts: true }); nextBtn(s, c, ok);
    };
    sbody.innerHTML = qCard(q) + optsHtml(q) + '<div id="res"></div>'; sfoot.innerHTML = ''; if (mode === 3) {
      q.tts=true;
      q.writtenFallback=()=>writtenHead('Which letter makes this sound?',`<div class="q-main en sm">${esc(a[3])}</div>`);
      return playPrompt(s,q);
    }
  }
};
const scriptText = c => sayClean(c.ru).replace(/[A-Za-z]+\.?/g, ' ').replace(/\s+/g, ' ').trim() || plain(c.ru);
// Printed words that look like this one in handwriting: about as long, with the same letters, the same first letter.
function lookAlike(w, pool) {
  const L = new Set(norm(w)), sc = x => Math.abs(x.length - w.length) * 2 + [...new Set(norm(x))].filter(ch => !L.has(ch)).length + (norm(x)[0] === norm(w)[0] ? 0 : 2);
  return shuffle([...new Set(pool.map(scriptText).filter(x => x && norm(x) !== norm(w)))]).sort((a, b) => sc(a) - sc(b)).slice(0, 8);
}
MODES.script = {
  drill: true, noSrs: true, need: 'Needs vocabulary cards', filter: c => c.t === 'v' && plain(c.ru).length <= 30,      // reading practice: it leaves the review schedule alone
  start() { const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } },
  // The handwriting is read letter by letter: the choices are printed words that look like it, and the print and meaning show after.
  show(c) {
    const s = SES, w = scriptText(c), q = s.cur = { base: c, card: c, kind: 'script', label: 'Which word is written here?', show: '', ruAns: true, say: ruOf(c), ans: w, done: false };
    q.promptHtml = `<div class="q-main" style="font-family:'Caveat',var(--fd);font-size:calc(46px*var(--fs));font-weight:600">${esc(w)}</div><div id="sprint"></div>`;
    q.opts = shuffle([w, ...shuffle(lookAlike(w, s.pool.filter(x => x.t === 'v' && x.id !== c.id))).slice(0, Math.max(1, S.mcN - 1))]);
    q.onPick = (i, ok) => { $$('.opt', sbody).forEach((b, k) => b.classList.add(q.opts[k] === q.ans ? 'ok' : k === i ? 'no' : 'dim')); const p = $('#sprint'); if (p) p.innerHTML = `<div class="q-sub"><b class="ru" style="color:var(--card-ink)">${ruH(c.ru)}</b> · ${esc(c.en)}</div>`; afterAnswer(q, ok, {}); };
    sbody.innerHTML = qCard(q) + optsHtml(q); sfoot.innerHTML = '';
  }
};
// Writing cursive: the word is heard and its meaning shown; the learner writes it by hand on paper, then sees the model in cursive and in
// print and says whether it matched. Nothing is scheduled: it is practice for the hand.
const GRADE = ['Not quite', 'Matched'];
MODES.scriptw = {
  drill: true, noSrs: true, need: 'Needs vocabulary cards', filter: c => c.t === 'v' && plain(c.ru).length <= 24 && !/[.…]{1,3}$|…/.test(c.ru),
  start() { const s = SES; if (S.drillN > 0) { s.q = s.q.slice(0, S.drillN); s.total = s.q.length; } },
  show(c) {
    const s = SES, w = scriptText(c), q = s.cur = { base: c, card: c, kind: 'script', label: 'Write it in cursive', show: '', ruAns: false, say: ruOf(c), ans: GRADE[1], done: false };
    q.promptHtml = `<div class="q-main sm">${esc(c.en)}</div><div class="q-sub">On paper, by hand, in joined letters. Then compare.</div><div class="cbtns"><button data-act="say" data-say="${esc(ruOf(c))}" data-force="1" aria-label="Listen">${ic('speaker')}</button></div><div id="swmodel"></div>`;
    sbody.innerHTML = qCard(q) + '<div id="swopts"></div>'; sfoot.innerHTML = `<div class="frow"><button class="btn p" id="swshow">Show the word</button></div>`;
    const b = $('#swshow'); if (b) b.onclick = () => {
      if (SES !== s || s.cur !== q || q.done || q.opts) return; sfx('flip');
      $('#swmodel').innerHTML = `<div class="q-main" style="font-family:'Caveat',var(--fd);font-size:calc(46px*var(--fs));font-weight:600">${esc(w)}</div><div class="q-sub"><b class="ru" style="color:var(--card-ink);letter-spacing:.06em">${ruH(c.ru)}</b></div><p class="note">Check each letter: т, и, п, д, л and м are where hands differ most from print.</p>`;
      q.opts = GRADE.slice(); q.onPick = (i, ok) => { $$('.opt', sbody).forEach((x, k) => x.classList.add(k === i ? (ok ? 'ok' : 'no') : 'dim')); afterAnswer(q, ok, {}); };
      $('#swopts').innerHTML = optsHtml(q); sfoot.innerHTML = '';
    };
  }
};
// Trainers that need extra data loaded before they can start.
export const lessonSentences = async ls => { const all = await prepSentences(), set = new Set(ls); return all.filter(s => set.has(s.n)); };
export async function prepDrill(mode) { if (['cases', 'agree', 'gender', 'stress', 'cloze'].includes(mode)) await loadDict(); if (['cloze', 'build', 'dictation', 'agree'].includes(mode)) await prepSentences(); if (mode === 'agree') adjPairs(); }
