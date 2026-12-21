// Sound: synthesised interface sounds (one pack per family of themes), ambient soundscapes,
// recordings, prepared speech, the device voice, and haptic taps.
import { S } from './store.js';
import { clamp, rnd, sayEn, markedSpeech, recKeys, wait, $, mixAudioSession } from './util.js';
import { prepareRussian } from './pronunciation.js';
import { voiceChunks } from './phonetics.js';
import { hasLatin, mixedSpeech } from './english.js';
import { articleVoice, chooseVoice } from './voice-choice.js';
import { enabledVoices, useNeural, voiceReady, renderVoice, cancelSynthesis } from './neural.js';
import * as DATA from './data.js';

let AC = null, comp = null, sfxBus = null, ambBus = null, revBus = null, speechBus = null, noiseBuf = null, brownBuf = null;
export function actx() {
  if (document.hidden || recording || sessionInterrupted()) return null;
  try {
    clearTimeout(idleT);
    mixSession();
    if (!AC || AC.state === 'closed') {
      AC?.removeEventListener?.('statechange', interrupted);
      discardEffects();
      noiseBuf = brownBuf = null;
      AC = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      AC.addEventListener?.('statechange', interrupted);
      // Some engines reset the category during context creation.
      mixSession();
      comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = .003; comp.release.value = .18;
      comp.connect(AC.destination);
      ambBus = AC.createGain(); ambBus.gain.value = 0; ambBus.connect(comp);
      speechBus = AC.createGain(); speechBus.connect(comp);
    }
    // Only a requested sound can resume the context. Leave other apps
    // alone when the OS interrupts us or the page comes back into view.
    if (AC.state !== 'running') {
      const ctx = AC;
      waking = ctx.resume().then(() => { if (ctx === AC) mixSession(); }, () => {});
    }
    return AC;
  } catch (e) { return null; }
}
const wantsCtx = () => !S.musicMode && !S.focusMode && S.sfx && !recording;
let idleT = 0, recording = false, waking, pendingClip = 0;
function park() {
  clearTimeout(idleT);
  if (AC && AC.state !== 'closed' && AC.state !== 'suspended') AC.suspend().catch(() => {});
}
function idle() {
  if (!AC) return;
  clearTimeout(idleT);
  idleT = setTimeout(() => {
    if (!AMB.kind && !pendingClip && !curSrc && !cancelTake && !cancelElement) park();
  }, wantsCtx() ? 4000 : 1000); // Leave time for a fanfare and its reverb.
}
// Request mixing BEFORE opening an audio graph. Never take the playback
// category, even when a backup was made with the old silent-switch option.
function mixSession() {
  if (!recording) mixAudioSession();
}
// A competing app can interrupt a clip without hiding this document.
// Cancel the pending clip instead of retrying through the media player.
function interrupted() {
  if (!AC || document.hidden || recording) return;
  if (AC.state === 'running') { mixSession(); return; }
  if (AC.state !== 'interrupted' && !(curSrc || cancelTake)) {
    discardEffects();
    return;
  }
  interruptStudy();
}
function interruptStudy() {
  allowAmbience = false;
  stopSpeak();
  discardEffects();
  if (AMB.kind) stopAmb(true);
  window.dispatchEvent(new Event('rc-audio-interrupted'));
}
// iOS can report a call on the session before the graph changes state.
function sessionInterrupted() {
  try { return navigator.audioSession?.state === 'interrupted'; } catch { return false; }
}
try {
  navigator.audioSession?.addEventListener?.('statechange', () => {
    if (sessionInterrupted() && !document.hidden && !recording) interruptStudy();
  });
} catch {}
export function applySession() {
  if (!wantsCtx()) discardEffects();
  mixSession();
  idle();
}
export function recordingSession(on) {
  recording = on;
  if (!on) { applySession(); ambience(); return; }
  stopSpeak();
  discardEffects();
  if (AMB.kind) stopAmb(true);
  try {
    if (!S.musicMode && navigator.audioSession) navigator.audioSession.type = 'play-and-record';
  } catch {}
}
export const audioReady = () => !!AC && AC.state === 'running';
// Keep the original gesture while a phone is starting its audio hardware.
// A context interrupted by a call may never settle its resume promise.
async function running() {
  const a = actx();
  if (!a) return false;
  // On a cold launch Firefox can leave resume() pending for over a second
  // while the output device opens. This bounds the wait, never delays a ready
  // device, and retains the original gesture and interrupt checks.
  if (a.state !== 'running') await Promise.race([waking, wait(3500)]);
  return a === AC && a.state === 'running' && !sessionInterrupted();
}

// ----- primitives. t is seconds from now.
const V = () => S.vol * .9;
function env(g, t, dur, vol, att = .006) { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(Math.max(.0002, vol), t + att); g.gain.exponentialRampToValueAtTime(.0001, t + Math.max(att + .01, dur)); }
function ensureNoise() {
  if (noiseBuf && brownBuf) return;
  const n = AC.sampleRate * 2; noiseBuf = AC.createBuffer(1, n, AC.sampleRate); brownBuf = AC.createBuffer(1, n, AC.sampleRate);
  const a = noiseBuf.getChannelData(0), b = brownBuf.getChannelData(0); let last = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; a[i] = w; last = (last + .02 * w) / 1.02; b[i] = last * 3.5; }
}
// Suspended graphs retain scheduled notes and reverb. Disconnect their
// entire branch so a later gesture cannot finish an old fanfare.
let effectEpoch=0, reverbStarted=false;
function discardEffects() {
  effectEpoch++;
  try { sfxBus?.disconnect(); } catch {}
  sfxBus = revBus = null;
  reverbStarted = false;
}
function prepareReverb() {
  if (reverbStarted) return;
  reverbStarted=true;
  // The direct bus plays immediately. Build the hall response in short
  // chunks so unlocking audio or playing a word never waits for it.
  const ctx=AC, bus=revBus;
  const len=Math.floor(ctx.sampleRate*1.9), ir=ctx.createBuffer(2,len,ctx.sampleRate);
  const left=ir.getChannelData(0), right=ir.getChannelData(1);
  let at=0;
  const fill=()=>{
    if (ctx !== AC || bus !== revBus) return;
    if (ctx.state==='closed' || !S.reverb) { reverbStarted=false; return; }
    const end=Math.min(len,at+8192);
    for (;at<end;at++) {
      const decay=Math.pow(1-at/len,2.6)*Math.min(1,at/400);
      left[at]=(Math.random()*2-1)*decay;
      right[at]=(Math.random()*2-1)*decay;
    }
    if (at<len) return setTimeout(fill,0);
    try {
      const conv=ctx.createConvolver();
      conv.buffer=ir;
      revBus.connect(conv).connect(sfxBus);
    } catch { /* A dry signal is still playable. */ }
  };
  setTimeout(fill,0);
}
function dest(rev) {
  if (!sfxBus) {
    sfxBus = AC.createGain(); sfxBus.connect(comp);
    revBus = AC.createGain(); revBus.gain.value = .5;
  }
  const g = AC.createGain(); g.connect(sfxBus);
  if (rev && S.reverb) {
    prepareReverb();
    const s = AC.createGain(); s.gain.value = rev; g.connect(s).connect(revBus);
  }
  return g;
}
function tone(f, at, dur, o = {}) {
  if (!(f > 18) || f > 17000) return;
  const t = AC.currentTime + at, os = AC.createOscillator(), g = dest(o.rev); os.type = o.type || 'sine'; os.frequency.setValueAtTime(f, t);
  if (o.slide) os.frequency.exponentialRampToValueAtTime(Math.max(20, o.slide), t + (o.slideT || dur)); if (o.det) os.detune.value = o.det;
  env(g, t, dur, V() * (o.vol ?? 1) * .22, o.att); os.connect(g); os.start(t); os.stop(t + dur + .05);
}
function noise(at, dur, o = {}) {
  ensureNoise();
  const t = AC.currentTime + at, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = dest(o.rev); s.buffer = o.brown ? brownBuf : noiseBuf; s.loop = true;
  f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f || 2000, t); if (o.sweep) f.frequency.exponentialRampToValueAtTime(o.sweep, t + dur); f.Q.value = o.q ?? .8;
  env(g, t, dur, V() * (o.vol ?? 1) * .3, o.att ?? .004); s.connect(f).connect(g); s.start(t, Math.random() * 1.5); s.stop(t + dur + .05);
}
const bell = (f, at, vol, dur, rev = .5, parts = [[1, 1], [2.76, .42], [5.4, .2], [8.93, .08]]) => parts.forEach(([m, v], i) => tone(f * m, at, dur / (1 + i * .9), { vol: vol * v, rev }));
const pluck = (f, at, vol, dur, rev = .25) => { tone(f, at, dur, { type: 'triangle', vol, rev }); tone(f * 2, at, dur * .45, { vol: vol * .3, rev }); tone(f * 3.01, at, dur * .2, { vol: vol * .12 }); };
const drum = (f, at, vol, dur = .28) => { tone(f * 1.9, at, dur, { vol, slide: f * .55, slideT: dur * .7 }); noise(at, .04, { vol: vol * .5, f: 900, type: 'lowpass' }); };
const semi = (f, n) => f * Math.pow(2, n / 12);

// ----- packs: four voices and a scale each; every interface event is played with those voices
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24], MINOR = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];
const PACKS = {
  court: { name: 'Court (bells and lute)', root: 523.25, scale: PENTA, note: (f, t, v, d) => bell(f * 2, t, v * .5, d * 1.3), low: (f, t, v, d) => pluck(f / 2, t, v, d), tap: (t, v, k = 1) => tone(520 * k, t, .035, { type: 'triangle', vol: v * .34 }), tex: (t, v, d, f = 2600) => noise(t, d, { vol: v * .9, f, q: .7 }) },
  ember: { name: 'Ember (drums and fire)', root: 392, scale: MINOR, note: (f, t, v, d) => { tone(f, t, d * .8, { vol: v * .9, rev: .3 }); tone(f * 4, t, d * .18, { vol: v * .2 }); }, low: (f, t, v, d) => drum(f / 4, t, v * 1.3, d * .7), tap: (t, v, k = 1) => noise(t, .03, { vol: v * .5, f: 1700 * k, q: 1.6 }), tex: (t, v, d) => noise(t, d * 1.6, { vol: v, f: 500, sweep: 1600, type: 'lowpass' }) },
  storm: { name: 'Storm (thunder and rain)', root: 440, scale: MINOR, note: (f, t, v, d) => { tone(f, t, d, { type: 'triangle', vol: v * .8, rev: .7 }); tone(f * 1.005, t, d, { type: 'triangle', vol: v * .5, rev: .7 }); }, low: (f, t, v, d) => { noise(t, d * 2.2, { vol: v * 1.2, f: 110, type: 'lowpass', brown: 1, rev: .5 }); tone(55, t, d * 1.5, { vol: v * .9, slide: 38 }); }, tap: (t, v, k = 1) => tone(900 * k, t, .05, { vol: v * .4, slide: 1500 * k }), tex: (t, v, d) => noise(t, d * 2, { vol: v * .7, f: 700, sweep: 2200, q: .5 }) },
  celestial: { name: 'Celestial (glass and air)', root: 587.33, scale: PENTA, note: (f, t, v, d) => { tone(f, t, d * 1.8, { vol: v * .7, att: .03, rev: .9 }); tone(f * 2, t + .02, d * 1.4, { vol: v * .28, att: .04, rev: .9 }); }, low: (f, t, v, d) => tone(f / 2, t, d * 1.6, { vol: v * .8, att: .02, slide: f / 2.4, rev: .6 }), tap: (t, v, k = 1) => tone(1760 * k, t, .06, { vol: v * .26, rev: .4 }), tex: (t, v, d) => noise(t, d * 1.5, { vol: v * .45, f: 5200, type: 'highpass' }) },
  crypt: { name: 'Crypt (dark bells)', root: 311.13, scale: MINOR, note: (f, t, v, d) => bell(f, t, v * .6, d * 1.6, .8, [[1, 1], [2.4, .5], [3.9, .25], [6.2, .1]]), low: (f, t, v, d) => tone(f / 4, t, d * 1.4, { vol: v * 1.2, slide: f / 6, rev: .4 }), tap: (t, v, k = 1) => noise(t, .035, { vol: v * .55, f: 600 * k, type: 'lowpass' }), tex: (t, v, d) => noise(t, d * 2, { vol: v * .6, f: 300, sweep: 900, type: 'lowpass', brown: 1 }) },
  winter: { name: 'Winter (crystal and sleigh bells)', root: 659.25, scale: PENTA, note: (f, t, v, d) => { tone(f * 2, t, d * .7, { vol: v * .6, rev: .6 }); tone(f * 6.01, t, d * .25, { vol: v * .14, rev: .5 }); }, low: (f, t, v, d) => noise(t, d * .5, { vol: v * .9, f: 260, type: 'lowpass', brown: 1 }), tap: (t, v, k = 1) => tone(2400 * k, t, .03, { vol: v * .2 }), tex: (t, v, d) => { for (let i = 0; i < 4; i++) tone(3200 + rnd(1800), t + i * .035, .09, { vol: v * .1, rev: .5 }); } },
  sea: { name: 'Sea (water and wood)', root: 440, scale: PENTA, note: (f, t, v, d) => tone(f * 1.2, t, d * .8, { vol: v, slide: f, slideT: .05, rev: .5 }), low: (f, t, v, d) => noise(t, d * 2.4, { vol: v, f: 420, sweep: 160, type: 'lowpass', att: .12 }), tap: (t, v, k = 1) => tone(500 * k, t, .07, { vol: v * .4, slide: 1100 * k }), tex: (t, v, d) => noise(t, d * 2.5, { vol: v * .7, f: 900, sweep: 2600, q: .4, att: .08 }) },
  forest: { name: 'Forest (wood and kalimba)', root: 493.88, scale: PENTA, note: (f, t, v, d) => { tone(f, t, d * .6, { type: 'triangle', vol: v * .9, rev: .3 }); tone(f * 5.4, t, .05, { vol: v * .14 }); }, low: (f, t, v, d) => drum(f / 3, t, v, d * .5), tap: (t, v, k = 1) => { tone(1100 * k, t, .02, { type: 'triangle', vol: v * .3 }); noise(t, .015, { vol: v * .3, f: 3000 }); }, tex: (t, v, d) => noise(t, d, { vol: v * .8, f: 3800, q: .6 }) },
  bronze: { name: 'Bronze (gongs)', root: 349.23, scale: MINOR, note: (f, t, v, d) => bell(f, t, v * .55, d * 2, .8, [[1, 1], [1.5, .5], [2.63, .35], [4.1, .2], [5.9, .1]]), low: (f, t, v, d) => { drum(f / 4, t, v * 1.3, d); bell(f / 2, t, v * .3, d * 2, .7); }, tap: (t, v, k = 1) => tone(1900 * k, t, .05, { vol: v * .22, rev: .3 }), tex: (t, v, d) => noise(t, d * 2.5, { vol: v * .5, f: 6000, type: 'highpass', rev: .4 }) },
  steppe: { name: 'Steppe (strings and frame drum)', root: 392, scale: MINOR, note: (f, t, v, d) => { tone(f, t, d * .7, { type: 'sawtooth', vol: v * .32, rev: .25 }); tone(f, t, d * .9, { type: 'triangle', vol: v * .7, rev: .25 }); }, low: (f, t, v, d) => drum(f / 3.5, t, v * 1.2, d * .6), tap: (t, v, k = 1) => tone(700 * k, t, .03, { type: 'triangle', vol: v * .34 }), tex: (t, v, d) => noise(t, d * 2, { vol: v * .6, f: 800, sweep: 1800, q: .5 }) },
  crystal: { name: 'Crystal (glass bells)', root: 698.46, scale: MINOR, note: (f, t, v, d) => { bell(f * 2, t, v * .4, d * 1.5, .8, [[1, 1], [2.01, .5], [3.02, .2]]); tone(f * 2.01, t, d, { vol: v * .2, rev: .8 }); }, low: (f, t, v, d) => tone(f / 2, t, d * 1.2, { vol: v * .7, slide: f / 2.6, rev: .5 }), tap: (t, v, k = 1) => tone(2100 * k, t, .045, { vol: v * .22, rev: .5 }), tex: (t, v, d) => noise(t, d * 1.6, { vol: v * .35, f: 7000, type: 'highpass' }) },
  icon: { name: 'Icon (church bells)', root: 261.63, scale: PENTA, note: (f, t, v, d) => bell(f * 2, t, v * .6, d * 2.4, .9, [[1, 1], [2, .6], [2.4, .35], [3, .25], [4.2, .12]]), low: (f, t, v, d) => bell(f / 2, t, v * .8, d * 3, .9, [[1, 1], [2, .5], [2.4, .3]]), tap: (t, v, k = 1) => tone(1568 * k, t, .08, { vol: v * .2, rev: .5 }), tex: (t, v, d) => noise(t, d * 2, { vol: v * .4, f: 2000, q: .4, rev: .5 }) },
  glass: { name: 'Studio (xylophone)', root: 523.25, scale: PENTA, note: (f, t, v, d) => { tone(f * 2, t, d * .5, { vol: v, rev: .25 }); tone(f * 8, t, .04, { vol: v * .16 }); }, low: (f, t, v, d) => tone(f / 2, t, d * .6, { type: 'triangle', vol: v, slide: f / 3 }), tap: (t, v, k = 1) => tone(880 * k, t, .04, { vol: v * .34, slide: 1300 * k }), tex: (t, v, d) => noise(t, d, { vol: v * .6, f: 4200, q: .9 }) },
  classic: { name: 'Classic (clean tones)', root: 523.25, scale: PENTA, note: (f, t, v, d) => { tone(f, t, d * .5, { vol: v }); tone(f * 1.5, t + .08, d * .8, { vol: v * .8 }); }, low: (f, t, v, d) => tone(f / 2, t, d * .7, { type: 'triangle', vol: v, slide: f / 2.8 }), tap: (t, v, k = 1) => tone(620 * k, t, .04, { type: 'triangle', vol: v * .3 }), tex: (t, v, d) => tone(500, t, d * .5, { type: 'triangle', vol: v * .3, slide: 760 }) },
  arcade: { name: 'Arcade (8-bit)', root: 523.25, scale: PENTA, note: (f, t, v, d) => tone(f, t, d * .35, { type: 'square', vol: v * .34 }), low: (f, t, v, d) => tone(f / 2, t, d * .5, { type: 'square', vol: v * .34, slide: f / 4 }), tap: (t, v, k = 1) => tone(880 * k, t, .025, { type: 'square', vol: v * .18 }), tex: (t, v, d) => tone(300, t, d * .6, { type: 'sawtooth', vol: v * .2, slide: 1200 }) },
  typewriter: { name: 'Typewriter (mechanical)', root: 1046.5, scale: PENTA, note: (f, t, v, d) => bell(f * 2, t, v * .45, d, .3), low: (f, t, v, d) => { noise(t, .06, { vol: v * 1.1, f: 300, type: 'lowpass' }); tone(120, t, .09, { vol: v, slide: 70 }); }, tap: (t, v, k = 1) => { noise(t, .018, { vol: v * .9, f: 2800 * k, q: 2 }); tone(180, t, .03, { vol: v * .4 }); }, tex: (t, v, d) => { for (let i = 0; i < 5; i++) noise(t + i * .03, .015, { vol: v * .5, f: 2400 + i * 300, q: 2 }); } },
};
export const SOUND_PACKS = Object.keys(PACKS).map(k => [k, PACKS[k].name]);
// Several packs voice a miss in the sub-bass alone (37-126 Hz), which a phone's own speaker hardly plays. A short falling
// triangle an octave up gives those misses a body between 300 and 1,500 Hz, kept below the level of the 'good' chime.
const MID = { crypt: .55, storm: .5, icon: .45, celestial: .4, winter: .4, ember: .4, steppe: .35, sea: .35, bronze: .3, forest: .3, crystal: .3, typewriter: .25, court: .15 };
for (const k in PACKS) PACKS[k].mid = MID[k] || 0;
const low = (p, f, t, v, d) => { p.low(f, t, v, d); if (p.mid) tone(f * 2, t, Math.min(d, .24), { type: 'triangle', vol: v * p.mid, slide: f * 1.6, slideT: .2, rev: .2 }); };
let themePack = 'court';
export const setThemePack = k => { themePack = PACKS[k] ? k : 'court'; };
const pack = () => PACKS[S.soundPack === 'theme' ? themePack : S.soundPack] || PACKS.court;
const UI = new Set(['tap', 'tab', 'on', 'off', 'seg', 'step', 'slide', 'open', 'close', 'nav', 'theme', 'star', 'err', 'tile', 'untile']);
const CELEB = new Set(['combo', 'done', 'rank', 'ach', 'goal', 'streak', 'quest']);
const KEYS = new Set(['key', 'del']);
// Every interface sound. c is a small counter (combo length) that raises the pitch as a run builds.
const EV = {
  tap: p => p.tap(0, 1), tab: p => { p.tap(0, .9, 1.25); p.tex(0, .25, .05); }, nav: p => p.tap(0, .8, .8),
  on: p => { p.tap(0, .9); p.note(semi(p.root, 7), .015, .34, .16); }, off: p => { p.tap(0, .9, .8); p.note(semi(p.root, 0), .015, .26, .12); },
  seg: p => p.tap(0, 1, 1.12), step: p => p.tap(0, .9, 1.3), slide: p => p.tap(0, .5, 1.6),
  open: p => { p.tex(0, .5, .09); p.note(semi(p.root, 4), .03, .2, .18); }, close: p => p.tex(0, .4, .07),
  theme: p => { p.tex(0, .9, .28); [0, 4, 7].forEach((s, i) => p.note(semi(p.root, s), .05 + i * .07, .4, .5)); },
  flip: p => p.tex(0, .8, .1), swipe: p => p.tex(0, .5, .07),
  // a run climbs one octave, then moves among the top three steps: a long streak is not one shrill note over and over
  good: (p, c = 0) => { const s = p.scale[c < 6 ? c : 3 + c % 3]; p.note(semi(p.root, s), 0, .8, .32); p.note(semi(p.root, s + 7), .075, .5, .36); },
  easy: p => [4, 7, 12].forEach((s, i) => p.note(semi(p.root, s), i * .065, .7, .34)),
  hard: p => low(p, semi(p.root, -5), 0, .8, .3), again: p => { low(p, semi(p.root, -9), 0, 1, .34); low(p, semi(p.root, -12), .09, .7, .3); },
  wrong: p => { low(p, semi(p.root, -8), 0, 1, .26); low(p, semi(p.root, -13), .1, 1, .4); },
  pop: p => { p.tap(0, .9, 1.4); p.note(semi(p.root, 12), .01, .5, .22); }, tick: p => p.tap(0, .7, 1.5), key: p => p.tap(0, .55, 1.45), del: p => p.tap(0, .5, .7),
  tile: p => { p.tap(0, .8, 1.2); p.note(semi(p.root, 5), .005, .3, .12); }, untile: p => p.tap(0, .6, .85),
  star: p => [7, 12].forEach((s, i) => p.note(semi(p.root, s), i * .06, .5, .3)), err: p => { low(p, semi(p.root, -14), 0, .7, .18); p.tap(0, .6, .6); },
  start: p => { p.tex(0, .8, .22); [0, 7].forEach((s, i) => p.note(semi(p.root, s), .04 + i * .09, .55, .4)); },
  combo: p => [7, 9, 12, 16, 12, 16].forEach((s, i) => p.note(semi(p.root, s), i * .055, .5, .22)),
  quest: p => [0, 4, 7, 12].forEach((s, i) => p.note(semi(p.root, s), i * .08, .6, .36)),
  goal: p => { [0, 4, 7, 12, 16].forEach((s, i) => p.note(semi(p.root, s), i * .09, .7, .5)); p.low(semi(p.root, -12), 0, .8, .6); },
  streak: p => [0, 7, 12, 19].forEach((s, i) => p.note(semi(p.root, s), i * .1, .7, .5)),
  ach: p => [12, 16, 19, 24].forEach((s, i) => p.note(semi(p.root, s), i * .09, .6, .5)),
  done: p => { [0, 4, 7, 12].forEach((s, i) => p.note(semi(p.root, s), i * .11, .8, .7)); p.note(semi(p.root, 19), .5, .5, 1); p.low(semi(p.root, -12), .02, .8, .7); },
  rank: p => { [-5, 0, 4, 7, 12, 16].forEach((s, i) => p.note(semi(p.root, s), i * .095, .8, .6)); p.low(semi(p.root, -12), 0, 1, .8); p.low(semi(p.root, -12), .57, 1, .9); p.note(semi(p.root, 24), .62, .6, 1.4); },
};
export function sfx(n, ...a) {
  if (!wantsCtx() || document.hidden || !S.vol || !EV[n] || AC?.state === 'interrupted') return;
  if (UI.has(n) && !S.sfxUi) return; if (CELEB.has(n) && !S.sfxCeleb) return; if (KEYS.has(n) && !S.sfxKeys) return;
  if (!UI.has(n) && !CELEB.has(n) && !KEYS.has(n) && !S.sfxAnswer) return;
  const ctx = actx();
  if (!ctx) return;
  const play = () => { try { EV[n](pack(), ...a); } catch {} };
  if (audioReady()) play();
  else {
    // Don't queue sounds behind a blocked resume or an interruption.
    const epoch = effectEpoch, at = Date.now();
    waking.then(() => {
      if (epoch === effectEpoch && ctx === AC && audioReady() && Date.now() - at < 250 &&
          wantsCtx() && !document.hidden && !sessionInterrupted()) play();
    });
  }
  idle();
}
export function thunder(vol = 1) { if (!wantsCtx() || !S.ambience || !S.ambVol || !AMB.kind || document.hidden || !audioReady()) return; try { const d = .15 + Math.random() * .5; noise(d, 2.6 + Math.random() * 1.5, { vol: vol * S.ambVol * 2.2, f: 180, sweep: 60, type: 'lowpass', brown: 1, rev: .7, att: .05 }); noise(d, .25, { vol: vol * S.ambVol * .9, f: 1400, sweep: 300, q: .5 }); } catch (e) { } }

// ----- ambience
const AMB = { kind: null, nodes: [], timers: [] };
function loopNoise(buf, type, f, q, gain) { const s = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = buf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = gain; s.connect(fl).connect(g).connect(ambBus); s.start(0, Math.random()); AMB.nodes.push(s, fl, g); return { s, fl, g }; }
function lfo(param, rate, depth) { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = rate; g.gain.value = depth; o.connect(g).connect(param); o.start(); AMB.nodes.push(o, g); }
const every = (min, max, fn) => { const tick = () => { if (!AMB.kind) return; try { if (!document.hidden) fn(); } catch (e) { } AMB.timers.push(setTimeout(tick, (min + Math.random() * (max - min)) * 1000)); }; AMB.timers.push(setTimeout(tick, Math.random() * max * 600)); };
function ambTone(f, at, dur, vol, o = {}) { const t = AC.currentTime + at, os = AC.createOscillator(), g = AC.createGain(); os.type = o.type || 'sine'; os.frequency.setValueAtTime(f, t); if (o.slide) os.frequency.exponentialRampToValueAtTime(o.slide, t + dur); env(g, t, dur, vol, o.att || .01); os.connect(g).connect(ambBus); os.start(t); os.stop(t + dur + .05); }
function ambClick(vol, f) { const t = AC.currentTime, s = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = noiseBuf; fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = 1.4; env(g, t, .03 + Math.random() * .04, vol, .001); s.connect(fl).connect(g).connect(ambBus); s.start(t, Math.random()); s.stop(t + .12); }
const wind = (g = .5, f = 500) => { const n = loopNoise(noiseBuf, 'bandpass', f, .6, g * .16); lfo(n.fl.frequency, .07, f * .5); lfo(n.g.gain, .11, g * .07); };
const AMBS = {
  candle: () => { loopNoise(brownBuf, 'lowpass', 300, .5, .1); every(.12, .9, () => ambClick(.05 + Math.random() * .09, 1500 + Math.random() * 2500)); },
  fire: () => { const n = loopNoise(brownBuf, 'lowpass', 520, .4, .26); lfo(n.g.gain, .23, .07); loopNoise(noiseBuf, 'bandpass', 2400, .5, .018); every(.05, .5, () => ambClick(.06 + Math.random() * .16, 1200 + Math.random() * 3200)); },
  wind: () => { wind(.6, 420); wind(.35, 900); },
  storm: () => { wind(.7, 380); loopNoise(noiseBuf, 'highpass', 3400, .3, .05); every(9, 26, () => thunder(.8)); },
  sea: () => { const n = loopNoise(noiseBuf, 'lowpass', 700, .3, .1); lfo(n.g.gain, .12, .085); lfo(n.fl.frequency, .12, 380); const h = loopNoise(noiseBuf, 'highpass', 4200, .3, .016); lfo(h.g.gain, .12, .013); },
  night: () => { wind(.2, 350); every(.5, 2.8, () => { const f = 4300 + Math.random() * 900, n = 3 + rnd(5); for (let i = 0; i < n; i++) ambTone(f, i * .075, .05, .03 + Math.random() * .02); }); },
  birds: () => { wind(.16, 600); every(1.2, 6, () => { const f = 2300 + Math.random() * 2600, n = 1 + rnd(4); for (let i = 0; i < n; i++) ambTone(f * (1 + Math.random() * .2), i * (.09 + Math.random() * .08), .08 + Math.random() * .08, .035 + Math.random() * .03, { slide: f * (.7 + Math.random() * .8) }); }); },
  hall: () => { loopNoise(brownBuf, 'lowpass', 240, .4, .12); const m = loopNoise(noiseBuf, 'bandpass', 520, 2.2, .012); lfo(m.g.gain, .4, .009); lfo(m.fl.frequency, .19, 160); every(.3, 1.6, () => ambClick(.035 + Math.random() * .05, 1800 + Math.random() * 2000)); },
  choir: () => { [146.83, 220, 293.66, 369.99].forEach((f, i) => { const o = AC.createOscillator(), fl = AC.createBiquadFilter(), g = AC.createGain(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = (i - 1.5) * 5; fl.type = 'bandpass'; fl.frequency.value = 760; fl.Q.value = 1.6; g.gain.value = .02; o.connect(fl).connect(g).connect(ambBus); o.start(); AMB.nodes.push(o, fl, g); lfo(g.gain, .05 + i * .017, .012); lfo(fl.frequency, .031 + i * .01, 240); }); },
  drone: () => { [55, 82.41, 110.4].forEach((f, i) => { const o = AC.createOscillator(), g = AC.createGain(); o.type = i === 2 ? 'triangle' : 'sine'; o.frequency.value = f; g.gain.value = .07 - i * .018; o.connect(g).connect(ambBus); o.start(); AMB.nodes.push(o, g); lfo(g.gain, .04 + i * .02, .03); }); loopNoise(brownBuf, 'lowpass', 180, .4, .08); },
  winter: () => { wind(.55, 520); wind(.3, 1300); every(7, 22, () => { const n = 4 + rnd(6); for (let i = 0; i < n; i++) ambTone(3000 + Math.random() * 2400, i * (.11 + Math.random() * .03), .16, .014 + Math.random() * .012); }); },
};
export const AMBIENCES = [['theme', 'Follow the painting'], ['candle', 'Candlelit room'], ['fire', 'Fire'], ['wind', 'Wind'], ['storm', 'Storm'], ['sea', 'Sea'], ['night', 'Night crickets'], ['birds', 'Birdsong'], ['hall', 'Great hall'], ['choir', 'Choir'], ['drone', 'Dark drone'], ['winter', 'Winter wind and sleigh bells']];
let themeAmb = 'wind', allowAmbience = false;
export const setThemeAmb = k => { themeAmb = k; };
export function ambience() {
  const want = allowAmbience && wantsCtx() && S.ambience && S.ambVol && !document.hidden ? (S.ambKind && S.ambKind !== 'theme' ? S.ambKind : themeAmb) : null;
  if (want === AMB.kind && (!AC || !want || Math.abs(ambBus.gain.value - S.ambVol) < .001)) return;
  if (want && !AMBS[want]) { stopAmb(); return; }
  if (!want) { stopAmb(); return; }
  if (!audioReady()) return;
  if (want !== AMB.kind) { stopAmb(true); AMB.kind = want; try { ensureNoise(); AMBS[want](); } catch (e) { } }
  ambBus.gain.cancelScheduledValues(AC.currentTime); ambBus.gain.setTargetAtTime(S.ambVol, AC.currentTime, .6);
}
function stopAmb(fast) {
  AMB.kind = null; AMB.timers.forEach(clearTimeout); AMB.timers = []; const ns = AMB.nodes; AMB.nodes = [];
  if (!ns.length) return;
  idle();
  if (AC && ambBus) { ambBus.gain.cancelScheduledValues(AC.currentTime); ambBus.gain.setTargetAtTime(0, AC.currentTime, fast ? .05 : .3); }
  const clean = () => ns.forEach(n => { try { n.stop?.(); } catch {} try { n.disconnect(); } catch {} });
  if (document.hidden || recording || sessionInterrupted() || !audioReady()) clean();
  else setTimeout(clean, fast ? 180 : 900);
}
// A saved soundscape starts only with a gesture, never on page load,
// visibility alone or a statechange from a competing audio app.
function startAmbience() {
  if (document.hidden || !wantsCtx() || !S.ambience || !S.ambVol || AMB.kind || AC?.state === 'interrupted') return;
  allowAmbience = true;
  const a = actx();
  if (a && a.state !== 'running') waking.then(ambience).catch(() => {});
  else ambience();
}
window.addEventListener('click', startAmbience);
window.addEventListener('keydown', startAmbience);
function leaveAudio() {
  allowAmbience = false;
  stopSpeak();
  discardEffects();
  if (AMB.kind) stopAmb(true);
  park();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) leaveAudio(); else mixSession(); });
window.addEventListener('pagehide', leaveAudio);

// ----- speech
let VOICES = []; const loadVoices = () => { try { VOICES = speechSynthesis.getVoices() || []; } catch (e) { } };
export const hasSynth = 'speechSynthesis' in window;
try { loadVoices(); speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch (e) { }
export const ruVoices = () => { if (!VOICES.length) loadVoices(); return VOICES.filter(v => /^ru/i.test(v.lang)); };
const usableVoices = (voices,localOnly=false) => {
  const local = voices.filter(v => v.localService);
  return localOnly || S.localVoiceOnly || navigator.onLine===false ? local : voices;
};
// Automatic picks the best voice installed: Premium, then Enhanced, then on the device, then Russian from Russia.
const voiceRank = v => { const id = v.name + ' ' + (v.voiceURI || ''); return (/premium/i.test(id) ? 0 : /enhanced|siri/i.test(id) ? 4 : 8) + (v.localService ? 0 : 12) + (/^ru[-_]RU/i.test(v.lang) ? 0 : 1); };
const ruVoice = (localOnly=false) => {
  const voices=usableVoices(ruVoices(),localOnly);
  return voices.find(v=>v.name===S.voice) || voices.find(v=>v.voiceURI===S.voice) || voices.slice().sort((a,b)=>voiceRank(a)-voiceRank(b))[0];
};
export const noRuVoice = (localOnly=false) => !hasSynth || ((localOnly || S.localVoiceOnly || navigator.onLine===false || VOICES.length>0) && !ruVoice(localOnly));
export const replyVoices = (localOnly=false) => {
  const main=ruVoice(localOnly);
  return main ? [main,...usableVoices(ruVoices(),localOnly).filter(v=>v!==main).sort((a,b)=>voiceRank(a)-voiceRank(b))] : [];
};
export function voiceInfo(localOnly=false) {
  const v = ruVoice(localOnly);
  if (!v) return noRuVoice(localOnly) ? 'No usable Russian voice' : 'Device default · locality unknown';
  return v.name + (v.localService ? ' · on device' : ' · may use the network');
}
const bufCache = new Map();
let curSrc=null, cancelSource=null, cancelElement=null, cancelVoice=null, cancelTake=null, speakTok=0;
export const playbackSerial=()=>speakTok;
// Packed clips share a small download. decodeAudioData detaches its input,
// so give it a fresh slice and keep only a few recent packs in memory.
const packs = new Map();
async function clipBytes({url,start,end}) {
  const packed = start != null;
  if (!packed || !packs.has(url)) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const file = fetch(url,{signal:controller?.signal}).then(r => {
      if (!r.ok) throw Error('Unavailable recording');
      return r.arrayBuffer();
    });
    const bytes = bounded(file, () => controller?.abort());
    if (!packed) return bytes;
    packs.set(url, bytes);
    if (packs.size > 6) packs.delete(packs.keys().next().value);
    bytes.catch(() => { if (packs.get(url) === bytes) packs.delete(url); });
  }
  const data = await packs.get(url);
  if (end > data.byteLength) {
    packs.delete(url);
    throw Error('Incomplete speech download');
  }
  return data.slice(start,end);
}
// A network request or platform decoder may stall indefinitely.
function bounded(job, ontimeout) {
  let timer;
  const limit = new Promise((_,reject) => {
    timer = setTimeout(() => { ontimeout?.(); reject(Error('Recording timed out')); }, 6000);
  });
  return Promise.race([job,limit]).finally(() => clearTimeout(timer));
}
async function getBuf(clip, ctx) {
  const key = clip.url + '#' + (clip.start ?? 0);
  if (bufCache.has(key)) return bufCache.get(key);
  const decoded = clipBytes(clip).then(bytes =>
    bounded(new Promise((resolve,reject) => {
      // Some browsers implement both callbacks and a rejecting promise.
      ctx.decodeAudioData(bytes,resolve,reject)?.then(resolve,reject);
    })));
  bufCache.set(key,decoded);
  if (bufCache.size>120) bufCache.delete(bufCache.keys().next().value);
  try { return await decoded; }
  catch (e) {
    if (bufCache.get(key) === decoded) bufCache.delete(key);
    if (clip.start != null) packs.delete(clip.url);
    throw e;
  }
}
// Pausing an HTML audio element does not emit "ended". Always settle its
// promise, so a rapid replay or cancellation releases any pending Blob URL.
// Only for a learner's own capture in a format Web Audio can't decode.
// Word, cue and effect playback never creates an HTML media session.
function playTakeElement(url) {
  return new Promise((resolve,reject)=>{
    mixSession();
    const el=new Audio(url);
    let timer, done=false;
    const finish=ok=>{
      if (done) return;
      done=true; clearTimeout(timer);
      if (cancelElement===cancel) cancelElement=null;
      el.onended=el.onerror=null;
      try { el.pause(); el.removeAttribute('src'); el.load(); } catch {}
      if (ok) resolve(); else reject(Error('Playback interrupted'));
    };
    const cancel=cancelElement=()=>finish(false);
    el.onended=()=>finish(true); el.onerror=cancel;
    timer=setTimeout(cancel,52000);
    try { el.play()?.catch(cancel); } catch { cancel(); }
  });
}
// Only credited volunteer recordings qualify for a recordings-only test.
export const recUrls = text => { const w = DATA.AUDIO.w, ks = recKeys(text, k => !!w[k]); return ks && ks.map(k => 'audio/w/' + w[k][0] + '.mp3'); };
export const hasNative = text => !!recUrls(text);
function clipsFor(text, en=false, recordingsOnly=false) {
  if (!en) {
    const urls = recUrls(text);
    if (urls) return urls.map(url => ({url}));
  }
  if (recordingsOnly) return null;
  const line = en ? sayEn(text) : markedSpeech(text);
  const clip = DATA.speechClip(line,en ? 'en' : 'ru');
  if (clip) return [clip];
  // A conjugation table reads the same forms as the individual cards.
  if (en || !line.includes(', ')) return null;
  const parts = line.split(', ').map(s => DATA.speechClip(s));
  return parts.every(Boolean) ? parts : null;
}
export const hasWordAudio = text => !!clipsFor(text);
// Keep speech spellings and punctuation separate from the course lookup key.
// tts skips word recordings, device explicitly tests a system voice.
// An explicit practice mode. Keep automatic, graded and limited plays
// continuous. Respect any stop, new play or navigation between words.
async function savedClip(url) {
  if (packs.has(url)) return true;
  try { return !!await globalThis.caches?.match(url,{cacheName:'rc-assets-v1'}); }
  catch { return false; }
}
// One playback token covers the entire request, including every practice
// word. Advancing a word must not look like a new tap to the News player.
export async function speak(text,o={}) {
  const automatic = !o.force || o.automatic;
  if (document.hidden || recording || sessionInterrupted() || (!S.tts && !o.force)) return false;
  if (automatic && (AC?.state === 'interrupted' || S.musicMode)) return false;
  if (!String(text || '').trim()) return false;
  const tok=++speakTok;
  stopSpeak(true);
  if (!o.wordByWord) return speakPart(text,o,tok);
  const line=hasLatin(text) ? await prepareMixed(text,tok) : text;
  const words=prepareRussian(line).match(/[а-яё́]+(?:-[а-яё́]+)*/giu) || [];
  for (const [i,word] of words.entries()) {
    if (tok!==speakTok || document.hidden || recording || sessionInterrupted()) return false;
    const ok=await speakPart(word,{...o,voiceText:text,passage:!!o.articleId,tts:false,dynamic:true,
      rate:(o.rate||1)*.83,onstart:()=>{if (!i) o.onstart?.();o.onword?.(i);}},tok);
    if (!ok) return false;
    if (i+1<words.length) await wait(320);
  }
  return !!words.length;
}
async function prepareMixed(text,tok) {
  // Unlock on the original tap, before reading the local dictionary.
  actx();
  pendingClip=tok;
  try { return await mixedSpeech(text); }
  finally { if (pendingClip===tok) pendingClip=0; idle(); }
}
async function speakPart(text,o,tok) {
  const lang = o.lang || 'ru-RU', isRu = lang.startsWith('ru');
  let t = isRu ? (o.passage || o.tts ? String(text || '').trim() : markedSpeech(text)) : sayEn(text);
  if (!t) return false;
  const useCourse = !o.device && !o.neural && !o.tts && !o.passage && (S.native || o.recordingsOnly) && (isRu || lang.startsWith('en'));
  let clips = useCourse ? clipsFor(text,!isRu,o.recordingsOnly) : null;
  if (useCourse && !clips && !DATA.audioIndexed()) {
    // Unlock on the original gesture, then wait for a slow index. If it
    // fails, the next tap retries without handing focus to a system voice.
    actx();
    pendingClip = tok;
    try {
      const ready = await bounded(DATA.loadAudioIndex());
      if (tok !== speakTok || document.hidden || recording || sessionInterrupted()) return false;
      clips = clipsFor(text,!isRu,o.recordingsOnly);
      if (!ready && !clips) return false;
    } catch { return false; }
    finally { if (pendingClip===tok) pendingClip=0; idle(); }
  }
  if (clips && isRu && !o.recordingsOnly && navigator.onLine===false && (useNeural() || o.dynamic)) {
    actx();
    const saved=await Promise.all(clips.map(c=>savedClip(c.url)));
    if (tok!==speakTok || document.hidden || recording || sessionInterrupted()) return false;
    if (!saved.every(Boolean)) clips=null;
  }
  if (!clips && o.recordingsOnly) return false;
  const russian=isRu && !o.device && !o.speaker;
  if (!clips && russian && hasLatin(t)) {
    t=await prepareMixed(t,tok);
    if (tok!==speakTok || document.hidden || recording || sessionInterrupted()) return false;
  }
  let reading=false;
  if (!clips && russian && (S.native || o.neural)) {
    actx();
    pendingClip=tok;
    try {
      await voiceReady;
      const voice=typeof o.neural==='string' ? o.neural :
        o.articleId ? articleVoice(o.articleId,enabledVoices()) : chooseVoice(o.voiceText || text,enabledVoices());
      if (S.native && !o.neural && !o.dynamic) {
        await DATA.loadReadings();
        const found=DATA.readingClip(text);
        if (found && (!voice || found.voice===voice)) {
          // A saved course with just one lesson downloaded can still read
          // other lessons offline. Only switch before a clip has started.
          const saved=navigator.onLine!==false || await savedClip(found.url);
          if (saved) { clips=[found]; reading=true; }
        }
      }
      if (tok!==speakTok || document.hidden || recording || sessionInterrupted()) return false;
      if (!clips && voice) {
        return await playGenerated(prepareRussian(t,true),o,tok,voice);
      }
    } catch { return false; }
    finally { if (pendingClip===tok) pendingClip=0; idle(); }
  }
  if (!clips) {
    const line=isRu ? prepareRussian(t) : t;
    return !!line && await tts(line,lang,o) && tok === speakTok;
  }
  // Never switch to another player or system speech when a clip stalls.
  // A half-heard prompt must stay ungraded, including the second of a pair.
  try {
    for (let i=0; i<clips.length; i++) {
      if (i) await wait(280);
      const rate=reading ? clamp((o.rate || 1)*S.rate,.5,1.5) : o.rate || 1;
      if (tok !== speakTok || !await playRec(clips[i], rate, i ? null : o.onstart, tok)) return false;
    }
    return tok === speakTok;
  } catch { return false; }
  finally { idle(); }
}
// A course-owned URL only. A recording failure stays visible so a learner
// can choose a device voice without confusing it with the credited speaker.
export async function replyAudio(n, slow=false) {
  if (document.hidden || recording || sessionInterrupted() || !Number.isInteger(n) || n<1 || n>109) return false;
  const tok=++speakTok; stopSpeak(true);
  try {
    return await playRec({url:'audio/replies/'+n+'.mp3'},slow ? .75 : 1,null,tok) && tok===speakTok;
  } catch { return false; }
  finally { idle(); }
}
// Slow and fast practice should use the same mixing audio graph as normal
// speech. Changing a buffer's playbackRate shifts the speaker's pitch.
// For our short clips use waveform-similarity overlap-add (WSOLA). Find
// nearby matching cycles on the first channel and align all channels alike.
export function stretchVoice(ctx, buf, rate) {
  if (rate === 1) return buf;
  const sr = buf.sampleRate, hop = Math.round(sr * .018), reach = Math.round(sr * .012);
  const length = Math.round(buf.length / rate);
  if (!(rate >= .5 && rate <= 1.5) || !(hop > 0) || Math.min(buf.length,length) < 4*hop) return buf;
  const result = ctx.createBuffer(buf.numberOfChannels,length,sr);
  const channels = Array.from({length:buf.numberOfChannels},(_,i)=>
    [buf.getChannelData(i), result.getChannelData(i)]);
  const [input,output] = channels[0];
  for (const [src,dst] of channels) dst.set(src.subarray(0,hop*2));
  // Search at about 8 kHz, then refine the best offset at full resolution.
  const stride = Math.max(1,Math.round(sr/8000));
  for (let at=hop; at+hop<length; at+=hop) {
    const count = Math.min(2*hop,length-at);
    const target = Math.min(Math.round(at*rate),buf.length-count);
    const lo = Math.max(0,target-reach), hi = Math.min(buf.length-count,target+reach);
    let best=target, score=-Infinity;
    const search = (from,to,step) => {
      for (let i=from; i<=to; i+=step) {
        let dot=0, energy=0;
        for (let k=0; k<hop; k+=stride) {
          const a=output[at+k], b=input[i+k];
          dot+=a*b; energy+=a*a+b*b;
        }
        const quality=2*dot/(energy+1e-7) - .08*Math.abs(i-target)/reach;
        if (quality>score) { score=quality; best=i; }
      }
    };
    search(lo,hi,stride);
    search(Math.max(lo,best-stride),Math.min(hi,best+stride),1);
    for (const [src,dst] of channels) {
      for (let k=0; k<hop; k++) dst[at+k]+=(src[best+k]-dst[at+k])*(k/hop);
      dst.set(src.subarray(best+hop,best+count),at+hop);
    }
  }
  return result;
}
async function playGenerated(text,o,tok,voice) {
  const phrases=voiceChunks(text);
  if (!phrases.length) return false;
  const rate=clamp((o.rate || 1)*S.rate,.55,1.5);
  let job=renderVoice(phrases[0],rate,voice);
  for (let i=0;i<phrases.length;i++) {
    pendingClip=tok;
    const pcm=await job;
    if (tok!==speakTok || !pcm || document.hidden || recording || sessionInterrupted()) return false;
    // Generate at most one phrase ahead, including for a long pasted article.
    if (i+1<phrases.length) job=renderVoice(phrases[i+1],rate,voice);
    if (!await playRec({pcm},1,i ? null : o.onstart,tok) || tok!==speakTok) {
      if (tok===speakTok) cancelSynthesis();
      return false;
    }
  }
  return true;
}
async function playRec(clip, rate, onstart, tok) {
  pendingClip = tok;
  try {
    if (!await running() || tok !== speakTok) return false;
    const ctx = AC;
    let decoded;
    if (clip.pcm) {
      decoded=ctx.createBuffer(1,clip.pcm.length,22050);
      decoded.getChannelData(0).set(clip.pcm);
    } else decoded=await getBuf(clip,ctx);
    if (tok !== speakTok || recording || document.hidden || sessionInterrupted() ||
        ctx !== AC || !audioReady()) return false;
    mixSession();
    const buf = stretchVoice(ctx, decoded, rate);
    return await new Promise(res => {
      const s = ctx.createBufferSource(), g = ctx.createGain(), t0 = ctx.currentTime;
      let check, lastTime = t0;
      const finish = heard => {
        if (curSrc !== s) return;
        curSrc = cancelSource = null;
        clearTimeout(check);
        s.onended = null;
        try { s.stop(); s.disconnect(); g.disconnect(); } catch {}
        res(heard);
      };
      s.buffer = buf;
      g.gain.value = 1.15;
      s.connect(g).connect(speechBus);
      curSrc = s; cancelSource = () => finish(false);
      s.onended = () => finish(true);
      // Hardware can take a moment to start even after the context says
      // "running". Use the audio clock to confirm progress. A genuinely
      // frozen graph after a call should be replaced on the next tap.
      const watch = () => {
        if (curSrc !== s || ctx !== AC) return;
        if (!audioReady() || document.hidden || sessionInterrupted()) return finish(false);
        const now = ctx.currentTime;
        if (now - t0 >= buf.duration) return finish(true); // Missing ended event.
        if (now > lastTime) {
          lastTime = now;
          check = setTimeout(watch, 2000);
          return;
        }
        finish(false);
        discardEffects();
        if (AMB.kind) stopAmb(true);
        ctx.removeEventListener?.('statechange', interrupted);
        AC = null;
        try { ctx.close().catch(() => {}); } catch {}
      };
      check = setTimeout(watch, 2000);
      try { s.start(); onstart?.(); } catch { finish(false); }
    });
  } finally {
    if (pendingClip === tok) pendingClip = 0;
  }
}
let curUtt = null;      // Safari drops the end event of an utterance nothing refers to
function tts(t, lang, o) {
  if (!hasSynth) return Promise.resolve(false);
  return new Promise(res => {
    try {
      mixSession();
      const s = speechSynthesis; if (!VOICES.length) loadVoices();
      const u = new SpeechSynthesisUtterance(t); u.lang = lang; const isRu = lang.startsWith('ru');
      const en = isRu ? [] : usableVoices(VOICES.filter(v=>/^en/i.test(v.lang)),o.localOnly);
      let v = isRu ? ruVoice(o.localOnly) : en.find(v=>v.default) || en.find(v=>/^en[-_]US/i.test(v.lang)) || en[0], pitch = o.pitch;
      // the second speaker of a dialogue (o.alt) gets a second Russian voice where the phone has one, at its own pitch; else the pitch tells them apart
      if (isRu && o.speaker) v=replyVoices(o.localOnly).find(x=>x.name===o.speaker) || v;
      if (isRu && o.alt) { const v2 = usableVoices(ruVoices(),o.localOnly).sort((a, b) => voiceRank(a) - voiceRank(b)).find(x => x !== v); if (v2) { v = v2; pitch = 0; } }
      if (!v && (o.localOnly || isRu && noRuVoice() || S.localVoiceOnly || navigator.onLine===false)) return res(false);
      if (v) u.voice = v; u.rate = clamp((o.rate || 1) * S.rate, .4, 1.6); if (pitch) u.pitch = clamp(pitch, .5, 2);
      let began = false, ended = false, startTimer, endTimer;
      const finish = ok => {
        if (ended) return;
        ended = true; clearTimeout(startTimer); clearTimeout(endTimer);
        const current = curUtt === u;
        if (current) {
          curUtt = cancelVoice = null;
          if (!ok) { try { s.cancel(); } catch {} }
        }
        res(current && ok && began);
      };
      u.onstart = () => { if (!ended && curUtt === u) { began = true; o.onstart?.(); } };
      u.onend = () => finish(true);
      u.onerror = () => finish(false);
      curUtt = u; cancelVoice=()=>finish(false);
      startTimer = setTimeout(() => { if (!began) finish(false); }, Math.min(4500,1500+120*t.length));
      endTimer = setTimeout(()=>finish(false),o.max || 12000);
      try { s.speak(u); } catch { finish(false); }
    } catch (e) { res(false); }
  });
}
export function stopSpeak(keepTok) {
  if (!keepTok) speakTok++;
  pendingClip = 0;
  cancelSynthesis();
  cancelVoice?.(); cancelElement?.(); cancelTake?.();
  cancelSource?.();
}
// Decoding a local take can stall without a rejection. A canceled take
// must release its waiter and never fall back to playback on another card.
function playTake(a, blob) {
  return new Promise(resolve=>{
    let source, timer;
    const finish = heard => {
      if (cancelTake !== cancel) return;
      cancelTake = null;
      clearTimeout(timer);
      if (source) {
        source.onended = null;
        try { source.stop(); } catch {}
        try { source.disconnect(); } catch {}
      }
      resolve(heard);
    };
    const cancel = cancelTake = () => finish(false);
    timer = setTimeout(cancel, 4000);
    blob.arrayBuffer().then(bytes=>cancelTake===cancel ? a.decodeAudioData(bytes) : null).then(buf=>{
      if (cancelTake!==cancel) return;
      if (!buf?.duration || !Number.isFinite(buf.duration)) return cancel();
      clearTimeout(timer);
      source = a.createBufferSource();
      source.buffer = buf;
      source.connect(speechBus || a.destination);
      source.onended = () => finish(true);
      timer = setTimeout(cancel,(buf.duration+2)*1000);
      source.start();
    }).catch(cancel);
  });
}
export async function playBlob(blob) {
  if (document.hidden || recording) return false;
  const tok=++speakTok;
  stopSpeak(true);
  // Try the audio graph first. If the format is unsupported or the
  // decoder stalls, the browser's audio element may still play it.
  let url;
  try {
    if (window.AudioContext || window.webkitAudioContext) {
      if (!await running() || tok!==speakTok) return false;
      if (await playTake(AC,blob)) return tok===speakTok;
      if (!audioReady()) return false;
    }
    if (tok!==speakTok || sessionInterrupted() || recording || document.hidden) return false;
    url=URL.createObjectURL(blob);
    await playTakeElement(url);
    return tok===speakTok;
  } catch { return false; }
  finally {
    if (url) URL.revokeObjectURL(url);
    idle();
  }
}

// ----- haptics. Safari has no vibration API, but toggling a native switch control gives a system tick.
export function hap(k = 'light') {
  if (!S.haptics) return;
  try {
    if (navigator.vibrate) { if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return; navigator.vibrate(k === 'light' ? 8 : k === 'ok' ? [10, 40, 14] : k === 'bad' ? [28, 40, 28] : k === 'heavy' ? 24 : 14); return; }
    const l = $('#hapl'), inp = l && l.querySelector('input'); if (!inp) return; const n = k === 'light' ? 1 : k === 'ok' ? 2 : k === 'bad' ? 3 : 1;
    if (!l.dataset.quiet) { l.dataset.quiet = 1; l.addEventListener('click', e => e.stopPropagation()); }      // the app's own click handlers never see these
    // the switch must not keep the focus, or keyboard grading and the typing field stop working after the first tick
    const tick = () => { const a = document.activeElement; l.click(); if (document.activeElement === inp) { if (a && a !== inp && a !== document.body && a.focus) a.focus({ preventScroll: true }); else inp.blur(); } };
    tick(); for (let i = 1; i < n; i++) setTimeout(tick, i * 85);      // the first tick inside the tap itself
  } catch (e) { }
}
