// Looks, sound and accessibility: recording lookup, speech text, Russian markup, theme colours, and recordings when the
// audio context is stuck (iOS after a call or Siri).
import './shim.mjs';
// stand-ins for the device voice, the Web Audio graph and <audio>, installed before audio.js loads
const spoken = [], played = [];
globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
globalThis.speechSynthesis = { speaking: false, pending: false, cancel() { }, getVoices: () => [], addEventListener() { }, speak(u) { spoken.push(u); setTimeout(() => u.onend && u.onend(), 5); } };
const node = () => new Proxy(function () { }, { get: (t, k) => k === 'connect' ? (x => x || node()) : k === 'value' ? 0 : k === 'getChannelData' ? (() => new Float32Array(8)) : node(), set: () => true, apply: () => node() });
let ctxState = 'running';
globalThis.AudioContext = class { constructor() { this.sampleRate = 8; this.currentTime = 0; this.destination = node(); }
  get state() { return ctxState; } resume() { return ctxState === 'running' ? Promise.resolve() : new Promise(() => { }); } suspend() { return Promise.resolve(); }
  createDynamicsCompressor() { return node(); } createGain() { return node(); } createConvolver() { return node(); } createBuffer() { return node(); } createBufferSource() { return node(); } decodeAudioData() { return Promise.reject(new Error('no audio in Node')); } };
globalThis.Audio = class { constructor(u) { this.src = u; played.push(u); } play() { setTimeout(() => this.onended && this.onended(), 5); return Promise.resolve(); } pause() { } };

const { S } = await import('../../js/store.js');
const DATA = await import('../../js/data.js'), { loadData, CARDS, sayOf } = DATA;      // AUDIO is reassigned by loadData: read it through the module
const U = await import('../../js/util.js');
const A = await import('../../js/audio.js');
const { THEMES, palette, contrast, mix, ACCENTS } = await import('../../js/themes.js');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FAIL', m); } };
await loadData();
const W = DATA.AUDIO.w, has = k => !!W[k];

// ----- recordings are found by the words said: punctuation, notes and ending lists do not hide them
ok(String(U.recKeys('Здра́вствуйте!', has)) === 'здравствуйте', 'a greeting with "!" finds its recording');
ok(String(U.recKeys('бе́лый, -ая, -ое, -ые', has)) === 'белый', 'an adjective with its ending list finds its recording');
ok(String(U.recKeys('де́лать / сде́лать', has)) === 'делать,сделать', 'a pair plays each form in turn');
ok(U.recKeys('всё (neut., sing.)', has) === null, 'всё does not play the recording of все');
ok(U.recKeys('пора́ + inf.', has) === null && U.recKeys('ви́на', has) === null, 'a recording of the other stress (по́ра, вина́) is not used');
ok(A.hasNative('вина́') && !A.hasNative('ви́на'), 'the replacement recording says guilt, not wines');
ok(String(U.recKeys('все', has)) === 'все', 'все keeps its own recording');
const oldClean = t => U.plain(t).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(U.NOTE, ' ').replace(/…|\.\.\./g, ' ').replace(/\s*[\/–]\s*/g, ', ').replace(/\s+-\s+/g, ', ').replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '').trim();
let before = 0, after = 0; const lost = [], reached = new Set(); let endings = 0, orphan = 0;
for (const c of Object.values(CARDS)) {
  const say = sayOf(c), o = has(U.norm(oldClean(say))), ks = U.recKeys(say, has); if (o) before++; if (ks) { after++; ks.forEach(k => reached.add(k)); }
  if (o && !ks) lost.push(U.plain(say)); const sc = U.sayClean(say); if (/(^|[\s,])-[а-яё]/i.test(sc)) endings++; if (/\s[,.!?;:]/.test(sc)) orphan++;
}
ok(after >= before + 290, `about 300 more cards reach their recording (${before} -> ${after})`);
ok(lost.every(s => /^(всё|пора|вина|вреза)/.test(s)), 'only the four stress/ё clashes lose a recording: ' + lost.join(' | '));
ok(Object.keys(W).length - reached.size <= 30, `nearly every recording is reachable from a card (${Object.keys(W).length - reached.size} are not)`);
ok(A.hasNative('Здра́вствуйте!') && A.hasNative('бе́лый, -ая, -ое, -ые'), 'the speaker uses those recordings');
// ----- the device voice gets clean text
ok(endings === 0, endings + ' cards still send an ending list like "-ая" to the voice');
ok(orphan === 0, orphan + ' cards still send a stranded comma or question mark');
ok(U.sayClean('Как называ́ется … (sing.)?') === 'Как называется?', 'no stranded question mark: ' + U.sayClean('Как называ́ется … (sing.)?'));
ok(U.sayClean('— Очень… интересный.') === '— Очень, интересный.', 'an ellipsis stays a pause');
// English is read as written, without the Russian grammar-label filter
S.tts = true; S.native = true; S.sfx = false;
for (const [en, want] of [['to sing', 'to sing'], ['only', 'only'], ['then, at that time; in that case', 'then, at that time; in that case'], ['(criminal) case', 'case']]) {
  spoken.length = 0; await A.speak(en, { lang: 'en-US', force: true }); ok(spoken[0] && spoken[0].text === want, `English "${en}" is said as "${spoken[0] && spoken[0].text}"`);
}
// ----- a recording still plays when the audio context is stuck (it goes through an <audio> element), and never silently
ctxState = 'suspended'; played.length = 0; spoken.length = 0; A.actx();
await A.speak('а́вгуст');
ok(played.length === 1 && played[0] === 'audio/w/' + W['август'][0] + '.mp3', 'stuck context: the recording plays through <audio> ' + JSON.stringify(played));
ok(spoken.length === 0, 'and the device voice is not also used');
ctxState = 'running';

// ----- Russian markup
const h = U.ruH('бо́льше (чем + Nom.)');
ok((h.match(/class="gn"/g) || []).length === 1, 'a bracket is one grammar note, not a note inside a note: ' + h);
ok(h.startsWith('<span class="ruw" lang="ru">'), 'Russian text carries lang="ru"');
ok(!/class="gn"/.test(U.ruH('Извини́(те)')) && !/class="gn"/.test(U.ruH('рад(а)')), 'an optional ending is not shrunk into a note');
ok(!U.ruH('мол\u0301око').includes('<span class="st">л'), 'a mark after a consonant does not bold it');
ok(/<span class="st">о<\/span>/.test(U.ruH('бо́льше')), 'the stressed vowel is still marked');
// pasted text with й and ё in two characters, or a grave accent, matches
ok(U.plain('е\u0308ж') === 'ёж' && U.norm('мои\u0306') === U.norm('мой') && U.plain('молоко\u0300') === 'молоко', 'plain() folds decomposed letters and stray accents');

// ----- theme colours: every theme and accent reads at 4.5:1 where it is used
const over = (fg, bg) => { const m = fg.match(/rgba\((\d+),(\d+),(\d+),([\d.]+)\)/), b = bg.replace('#', ''), B = [0, 2, 4].map(i => parseInt(b.slice(i, i + 2), 16)); return '#' + [1, 2, 3].map((i, j) => Math.round(+m[i] * +m[4] + B[j] * (1 - +m[4])).toString(16).padStart(2, '0')).join(''); };
const bad = []; const need = (c, w, m) => { if (!(c >= w)) bad.push(m + ' ' + c.toFixed(2)); };
for (const acc of ['theme', ...Object.keys(ACCENTS)]) {
  S.accent = acc;
  for (const t of THEMES) {
    const p = palette(t), panel = over(p['--panel'], t.bg), id = t.id + '/' + acc;
    need(contrast(p['--acc-ink'], p['--acc']), 4.5, 'button text on the accent ' + id);
    if (acc !== 'theme') continue;
    if (t.tone === 'light') { need(contrast(p['--acc'], t.bg), 4.5, 'accent text on a light background ' + id); for (const k of ['--good', '--warn', '--young']) need(contrast(p[k], panel), 4.5, k + ' on a light panel ' + id); }
    need(contrast(p['--faint'], panel), 4.5, 'faint text ' + id); need(contrast(p['--mute'], panel), 4.5, 'muted text ' + id);
    need(contrast(p['--st-ui'], panel), 4.5, 'stress tint on panels ' + id); need(contrast(p['--st-light'], p['--card']), 4.5, 'stress tint on card stock ' + id); need(contrast(p['--st-dark'], '#17130f'), 4.5, 'stress tint on ink cards ' + id);
  }
}
S.accent = 'theme';
ok(bad.length === 0, bad.length + ' colour pairs under 4.5:1, e.g. ' + bad.slice(0, 5).join('; '));
for (const [a, b, name] of [['#cc5441', '#9c3024', 'Not yet'], ['#3f9a55', '#25683a', 'Got it'], ['#3f8fc4', '#225f8c', 'Easy']]) ok(contrast('#ffffff', mix(a, b, .5)) >= 4.5, name + ' button label reads at 4.5:1');

console.log(fail ? `${fail} of ${n} look checks failed` : `all ${n} look checks passed: ${after} cards reach a recording (was ${before})`);
process.exit(fail ? 1 : 0);
