// Small shared helpers: DOM, text, dates, icons.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rnd = n => Math.floor(Math.random() * n);
export const pick = a => a[rnd(a.length)];
export const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const clone = o => o == null ? o : JSON.parse(JSON.stringify(o));
let uidN = 0;      // a counter keeps ids apart when many cards are made in the same millisecond
export const uid = () => Date.now().toString(36) + (uidN++ % 46656).toString(36).padStart(3, '0') + rnd(1296).toString(36).padStart(2, '0');
export const wait = ms => new Promise(r => setTimeout(r, ms));
export const debounce = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };

// Ambient mixes with other players. If a browser only implements the
// transient category it can lower the other player's volume briefly.
// Some engines ignore an unsupported type without throwing.
export function mixAudioSession() {
  try {
    const session = navigator.audioSession;
    if (!session || session.type === 'ambient') return;
    try { session.type = 'ambient'; } catch {}
    if (session.type !== 'ambient' && session.type !== 'transient') session.type = 'transient';
  } catch { /* Plain Web Audio works without the Audio Session API. */ }
}

// Class tests follow the local calendar. Reviews, streaks and the study log
// roll over at 04:00 local time, even on a day the clocks change.
export const DAYMS = 864e5, ACU = '́';
const START_HOUR = 4;
const dateKey = d => d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
export function calendarKey(ts=Date.now(), offset=0) {
  const d = new Date(ts);
  if (offset) d.setDate(d.getDate()+offset);
  return dateKey(d);
}
// UTC here is only a numbering system for local dates. A day can have 23 or
// 25 hours, and some regions change their clocks by half an hour.
const ordinal = d => Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()) / DAYMS;
export const daysTo = (date, ts=Date.now()) => date ? Date.parse(date+'T00:00:00Z')/DAYMS - ordinal(new Date(ts)) : null;
function studyDate(ts) {
  const d = new Date(ts);
  if (d.getHours()<START_HOUR) d.setDate(d.getDate()-1);
  return d;
}
export const dkey = (ts=Date.now()) => dateKey(studyDate(ts));
export const dk = d => dkey(d + 1e3);
export function dayAdd(ts, n) {
  const d = new Date(ts);
  const offset = n - Number(d.getHours()<START_HOUR);
  return new Date(d.getFullYear(),d.getMonth(),d.getDate()+offset,START_HOUR).getTime();
}
export const dstart = (ts=Date.now()) => dayAdd(ts,0);
export const studyDayNumber = (ts=Date.now()) => {
  const d = new Date(ts);
  return ordinal(d) - Number(d.getHours()<START_HOUR);
};
export const daysBetween = (a,b) => studyDayNumber(b)-studyDayNumber(a);

// ----- text
// Text pasted from a PDF may carry й and ё as two characters, or a grave or spacing acute as the stress mark: those are folded
// first (the course data has none of them, so card ids do not move).
export const plain = s => { s = String(s ?? ''); if (/[\u0300\u0306\u0308\u00b4]/.test(s)) s = s.replace(/[\u0300\u00b4]/g, '').normalize('NFC'); return s.replace(/́/g, ''); };
export const norm = s => plain(s).toLowerCase().replace(/ё/g, 'е');
export const VOWELS = 'аеёиоуыэюяАЕЁИОУЫЭЮЯ';
export const isVowel = ch => VOWELS.includes(ch);
export const vowelCount = s => { let n = 0; for (const ch of s) if (VOWELS.includes(ch)) n++; return n; };
export const fmtN = n => Number(n || 0).toLocaleString('en-US');
export const fmtDays = d => d < 1 ? '<1d' : d < 30 ? Math.round(d) + 'd' : d < 365 ? (d / 30).toFixed(d < 60 ? 1 : 0) + 'mo' : (d / 365).toFixed(1) + 'y';
export const fmtSec = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
export const fmtMin = s => { const m = Math.round(s / 60); if (s > 0 && m < 1) return '<1 min'; return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
export const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
export const pct = (a, b) => b ? Math.round(a / b * 100) : 0;

// Grammar labels the word lists attach to Russian entries ("+ Acc.", "Dat. +", "imperf. only"). They are not part of the word.
export const NOTE = /\+?\s*\b(?:Acc|Gen|Dat|Prep|Instr?|Inst|Nom|infinitive|Inf|comparative|adj|adv|pl|sing|imperf|impf|perf|only|case)\b\.?\s*\+?/gi;
// Russian text as HTML: the stressed vowel is wrapped so CSS can mark it; grammar notes are dimmed. lang="ru" lets VoiceOver
// and Speak Screen read it with a Russian voice. A bracket is one note: the labels inside it are not wrapped a second time, or
// '(чем + Nom.)' would shrink twice. Letters in brackets right after a word are an optional ending («Извини́(те)», «рад(а)»), not a note.
export function ruH(s) {
  const h = esc(String(s ?? '').normalize('NFC')).replace(/([а-яёА-ЯЁ\u0301]) +([,;])/g, '$1$2')      // the word lists have a stray space before a comma here and there
    .replace(/\([^)]*\)|\[[^\]]*\]|[^([]+/g, (m, at, str) => m[0] !== '(' && m[0] !== '[' ? m.replace(NOTE, n => /[A-Za-z]/.test(n) ? '<span class="gn">' + n + '</span>' : n)
      : m[0] === '(' && /[а-яё\u0301]$/i.test(str.slice(0, at)) && /^\([а-яё\u0301]{1,4}\)$/i.test(m) ? m : '<span class="gn">' + m + '</span>');
  return '<span class="ruw" lang="ru">' + h.replace(/([аеёиоуыэюяАЕЁИОУЫЭЮЯ])\u0301/g, '<span class="st">$1</span>').replace(/\u0301/g, '') + '</span>';
}
// An English note with Russian words in it: their stress is shown the app's way, and the note stays English for a screen reader.
export const stH = s => esc(s).replace(/([аеёиоуыэюяАЕЁИОУЫЭЮЯ])\u0301/g, '<span class="st">$1</span>').replace(/\u0301/g, '');
// Text to hand to a voice: no stress marks, no notes in brackets, no case labels, no ending lists («бе́лый, -ая, -ое, -ые»),
// and no comma or question mark left stranded where a note was cut out. An ellipsis is a pause.
const unNote = t => String(t ?? '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(NOTE, ' ')
  .replace(/,\s*-[а-яё\u0301]+(?:\s*,\s*-?[а-яё\u0301]{1,3})*(?=\s*(?:[,;]|$))/gi, ' ')
  .replace(/…|\.\.\./g, ', ').replace(/\s*[\/–]\s*/g, ', ').replace(/\s+-\s+/g, ', ')
  .replace(/\s+/g, ' ').replace(/\s+([,.!?;:])/g, '$1').replace(/([,;:])(?:\s*[,;:])+/g, '$1').replace(/[,;:]+([.!?])/g, '$1').replace(/^[\s,;:]+|[\s,;:]+$/g, '').trim();
export const sayClean = t => unNote(plain(t));
// The clip index distinguishes both stress and ё. Keep them until the
// device voice is actually needed.
export const markedSpeech = t => unNote(String(t ?? '').normalize('NFC'));
// English is read as written: only the brackets go. The Russian cleaner would cut 'only', 'case' and 'sing' as grammar labels.
export const sayEn = t => String(t ?? '').replace(/\u0301/g, '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/…|\.\.\./g, ', ').replace(/\s*\/\s*/g, ', ')
  .replace(/\s+/g, ' ').replace(/\s+([,.!?;:])/g, '$1').replace(/([,;:])(?:\s*[,;:])+/g, '$1').replace(/^[\s,;:]+|[\s,;:]+$/g, '').trim();
// The first clean word of a card's Russian side (used to find its recording and dictionary entry).
export const headword = ru => plain(ru).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\+\s*[A-Za-z.]+/g, ' ').split(/\s*(?:\/|,|;|–| - )\s*/)[0].replace(/[A-Za-z.]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.,!?…:;«»"+-]+|[\s.,!?…:;«»"+-]+$/g, '');

// ----- recordings. A recording is found by the words said: lower case, no stress marks, ё as е, no punctuation.
const edge = s => String(s).toLowerCase().replace(/[«»"„“”!?.…:;,]+/g, ' ').replace(/^[\s—–-]+|[\s—–-]+$/g, '').replace(/\s+/g, ' ').trim();
export const sayKey = s => norm(edge(s));
// Recordings of a word the course also has with another stress or with ё, as the speaker says it. A card marked otherwise
// («всё», «берёг», «се́ло», the case form «дома́») must skip the recording of the other word.
const REC_SAYS = new Map(('все бе́рег село́ нача́ло до́ма дорого́й по́лка бы́ла вина́ по́ра до́лжно сча́стливо вре́заться ва́нна во-пе́рвых войска́ движе́ние де́йствие ' +
  'до́ктор е́хать зазноби́ть знако́мый институ́т ка́ша коне́чно ку́рица ло́жка ме́жду морко́вь не́сколько носи́ть обе́д о́коло опя́ть о́чередь пиро́г писа́ть по́здно ' +
  'по́мощь по́чта привле́чь пу́ля рабо́та ру́чка ско́рость со́лнечный сре́дний столи́ца у́тро хозя́ин').split(' ').map(w => [norm(w), w]));
const stressAt = w => { const a = w.indexOf(ACU); if (a > 0) return plain(w.slice(0, a)).length - 1; const y = w.indexOf('ё'); if (y >= 0) return plain(w.slice(0, y)).length; const p = plain(w); return vowelCount(p) === 1 ? [...p].findIndex(isVowel) : -1; };
export function recClash(said, key) {
  const rec = REC_SAYS.get(key); if (!rec) return false;
  const m = edge(said), pm = plain(m), pr = plain(rec);
  for (let i = 0; i < pm.length; i++) if (pm[i] === 'ё' && pr[i] === 'е') return true;
  const a = stressAt(m), b = stressAt(rec); return a >= 0 && b >= 0 && a !== b;
}
// The recordings that say a card's text: the whole of it, or else each of its forms in turn («де́лать / сде́лать», «мой, моя́, моё»)
// when every form has one. has(key) checks the native-speaker index.
export function recKeys(text, has) {
  const s = markedSpeech(text); if (!s) return null;
  const one = w => { const k = sayKey(w); return k && has(k) && !recClash(w, k) ? k : null; };
  const whole = one(s); if (whole) return [whole];
  const parts = s.split(/\s*[,;]\s*/).filter(p => sayKey(p)); if (parts.length < 2) return null;
  const ks = parts.map(one); return ks.every(Boolean) ? ks : null;
}

// ----- icons (24×24 stroke paths)
const IP = {
  external: 'M13 4h7v7M20 4 9 15M10 5H4v15h15v-6',
  home: 'M3 11 12 3l9 8M5 10v10h5v-6h4v6h5V10', cards: 'M4 8h12v12H4zM8 8V4h12v12h-4', chart: 'M5 20V11M12 20V4M19 20v-7M2 20h20',
  flame: 'M12 3c1 4 5 5.5 5 10.5a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5 1-9z', play: 'M7 4v16l13-8z', check: 'M5 12.5 10 17 19 7', x: 'M6 6l12 12M18 6 6 18',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  speaker: 'M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13', more: 'M5 12h.01M12 12h.01M19 12h.01', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', pencil: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3', ear: 'M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', bolt: 'M13 2 4 14h7l-1 8 9-12h-7z', clip: 'M9 4h6v3H9zM7 5H5v16h14V5h-2M9 13l2 2 4-4',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01', auto: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM10 8.5v7l6-3.5z', pause: 'M8 5v14M16 5v14', prev: 'M15 18 9 12l6-6', next: 'M9 6l6 6-6 6',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H4c0 3 2 5 4 5M16 6h4c0 3-2 5-4 5M12 13v4M8 20h8', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01',
  down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6', shuffle: 'M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5', cloud: 'M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9.5 4.5 4.5 0 0 1 17.5 18z',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z', back: 'M9 6h11v12H9l-6-6zM13 10l4 4M17 10l-4 4',
  sliders: 'M4 6h8M16 6h4M4 12h2M10 12h10M4 18h10M18 18h2', noeye: 'M3 3l18 18M10.5 6.2A9 9 0 0 1 12 6c6 0 10 6 10 6a16 16 0 0 1-3 3.5M6.5 7.5A15 15 0 0 0 2 12s4 6 10 6c1.5 0 2.8-.3 4-.8', flag: 'M5 21V4h12l-2 4 2 4H5',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14', book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21a2 2 0 0 1 2-2h13v2H6M8 7h7M8 11h7', palette: 'M12 3a9 9 0 0 0 0 18c1.5 0 2-1 2-2s-1-1.500-1-2.500S14 15 15 15h2a4 4 0 0 0 4-4c0-4.500-4-8-9-8zM7.500 12h.01M9.500 8h.01M14.500 8h.01M17 11.500h.01',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3M8 21h8', gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 12a7 7 0 0 0-.1-1.300l2-1.500-2-3.400-2.300.900a7 7 0 0 0-2.300-1.300L14 3h-4l-.300 2.400a7 7 0 0 0-2.300 1.300l-2.300-.900-2 3.400 2 1.500a7 7 0 0 0 0 2.600l-2 1.500 2 3.400 2.300-.900a7 7 0 0 0 2.300 1.300L10 21h4l.300-2.400a7 7 0 0 0 2.300-1.300l2.300.900 2-3.400-2-1.500c.07-.4.1-.9.1-1.300z',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', sparkle: 'M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3', target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
  layers: 'M12 3 2 8l10 5 10-5zM2 13l10 5 10-5M2 17.5l10 5 10-5', filter: 'M3 5h18l-7 8v6l-4 2v-8z', sort: 'M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  download: 'M12 4v11M7 11l5 5 5-5M4 20h16', upload: 'M12 16V5M7 9l5-5 5 5M4 20h16', bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', key: 'M14.500 9.500a4.500 4.500 0 1 0-3.300 4.300L13 15.500h2V18h2.500v2.500H21V17l-6.700-6.200c.1-.4.2-.9.2-1.300zM8 8h.01',
  moon: 'M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500 19 19M19 5l-1.500 1.500M6.500 17.500 5 19', snow: 'M12 2v20M4 6l16 12M20 6 4 18M9 4l3 2 3-2M9 20l3-2 3 2',
  wand: 'M5 19 16 8M14 6l1-3 1 3 3 1-3 1-1 3-1-3-3-1zM5 5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7zM18 14l.6 1.700 1.700.6-1.700.6-.6 1.700-.6-1.700-1.700-.6 1.700-.6z', shield: 'M12 3l8 3v6c0 4.500-3.300 8-8 9-4.700-1-8-4.500-8-9V6z', crown: 'M3 8l4 4 5-7 5 7 4-4-2 11H5z',
  hash: 'M5 9h14M5 15h14M10 4 8 20M16 4l-2 16', text: 'M5 6h14M12 6v14M9 20h6', swap: 'M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7', puzzle: 'M10 4h4v3a2 2 0 1 0 4 0V4h2v6h-3a2 2 0 1 0 0 4h3v6h-6v-3a2 2 0 1 0-4 0v3H4v-6h3a2 2 0 1 0 0-4H4V4z',
  heart: 'M12 20s-7-4.400-7-10a4 4 0 0 1 7-2.600A4 4 0 0 1 19 10c0 5.600-7 10-7 10z', zap: 'M13 2 4 14h7l-1 8 9-12h-7z', compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.500 8.500l-2 5-5 2 2-5z', award: 'M12 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM8.500 14 7 21l5-3 5 3-1.500-7',
  volume: 'M11 5 6 9H3v6h3l5 4zM16 9a4 4 0 0 1 0 6', mute: 'M11 5 6 9H3v6h3l5 4zM16 9l5 6M21 9l-5 6', keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10', repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.4-1 1-1 1.700M12 17h.01', image: 'M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15 9h.01',
};
export const ic = (n, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${IP[n] || ''}"/></svg>`;
export const hasIcon = n => !!IP[n];
