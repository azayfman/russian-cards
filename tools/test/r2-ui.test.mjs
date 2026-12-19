// Round two, interface package: text over the paintings, font licence, search forms, news words, start-up paint, overlays,
// confirmations, toasts, speech that never starts, offline status.   node tools/test/r2-ui.test.mjs
import './shim.mjs';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
const root = new URL('../../', import.meta.url), read = p => readFileSync(new URL(p, root), 'utf8');
const nodes = new Map();
const node = selector => {
  if (!nodes.has(selector)) nodes.set(selector, { style: { setProperty() { } }, dataset: {}, hidden: true, children: [], classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } }, addEventListener() { }, querySelector(s) { return node(selector + ' ' + s); }, querySelectorAll() { return []; }, focus() { }, blur() { }, setAttribute() { }, append(x) { this.children.push(x); }, remove() { }, prepend() { }, insertAdjacentHTML() { }, getBoundingClientRect() { return { width: 100, height: 100, top: 1, left: 1 }; } });
  return nodes.get(selector);
};
document.querySelector = node; document.body.style = {}; document.createElement = () => ({ style: { setProperty() { } }, className: '', innerHTML: '', remove() { this.gone = true; } });
document.documentElement.classList = { toggle() { } };
document.addEventListener = globalThis.addEventListener = () => { };
Object.assign(globalThis, { innerWidth: 430, innerHeight: 932, matchMedia: () => ({ matches: false }), requestAnimationFrame() { }, cancelAnimationFrame() { } });
// a device voice that never starts and never ends (iOS after a lock), with two Russian voices; set before audio.js loads
const voices = [{ name: 'Milena', lang: 'ru-RU', localService: true, voiceURI: 'm' }, { name: 'Yuri (Enhanced)', lang: 'ru-RU', localService: true, voiceURI: 'y' }], spoken = [];
globalThis.speechSynthesis = { speaking: false, pending: false, cancel() { }, getVoices: () => voices, addEventListener() { }, speak(u) { spoken.push(u); } };
globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
let checks = 0; const ok = (c, m) => { checks++; assert.ok(c, m); }, eq = (a, b, m) => { checks++; assert.deepEqual(a, b, m); };

// ----- licensing#3: the fonts' licence travels with them
const ofl = read('fonts/OFL.txt');
ok(/SIL OPEN FONT LICENSE Version 1\.1 - 26 February 2007/.test(ofl) && /PERMISSION AND CONDITIONS/.test(ofl) && /DISCLAIMER/.test(ofl), 'fonts/OFL.txt holds the OFL 1.1 text');
for (const who of ['The Alegreya Project Authors', 'The Alegreya Sans Project Authors', 'The Caveat Project Authors', 'The Inter Project Authors', 'The Rubik Project Authors']) ok(ofl.includes(who), 'copyright line: ' + who);
ok(existsSync(new URL('fonts/OFL.txt', root)), 'fonts/OFL.txt sits beside the fonts it covers (served with the site)');

// ----- themes#1 / visual#1: text on the painting carries an outline halo, a nearer-ink colour, and panels under fields and switches
const css = read('css/app.css');
const halo = (/--halo:([^;]+);/.exec(css) || [])[1] || '';
ok((halo.match(/-?1(\.5)?px -?1(\.5)?px|-?1\.5px 0|0 -?1\.5px/g) || []).length >= 8, 'the halo starts with eight short offsets (an outline, not only a blur)');
ok(/\.sec button\{[^}]*text-shadow:var\(--halo\)/.test(css), 'section links keep the halo (the browser drops it on buttons)');
ok(/\.modhead h2\{[^}]*text-shadow:var\(--halo\)/.test(css) && /\.modhead small\{[^}]*text-shadow:var\(--halo\)/.test(css), 'Course module headers have the halo');
ok(/\.view :is\(\.top h1 small,\.sec,\.legend,\.modhead small,\.empty\),\.view>\.note\{color:var\(--loose\)\}/.test(css), 'loose text uses --loose');
ok(/\.view \.inp:not\(:where\(/.test(css) && /\.view \.seg:not\(:where\(/.test(css), 'fields and switches on the painting get a panel');
ok(/\.hc \.view \.inp\{/.test(css) && /\.hc \.top h1,\.hc \.sec,\.hc \.legend,\.hc \.note,\.hc \.modhead/.test(css), 'high contrast covers the new loose items');
const { THEMES, palette, contrast, mix } = await import('../../js/themes.js');
const { S, ST } = await import('../../js/store.js');
const lowLoose = [], lowLink = [];
for (const t of THEMES) {
  const p = palette(t), loose = mix(p['--ink'], t.bg, .22);
  if (contrast(loose, t.bg) < 6.5) lowLoose.push(t.id + ' ' + contrast(loose, t.bg).toFixed(2));
  if (t.tone === 'light') { const link = mix(p['--acc'], p['--ink'], .18); if (contrast(link, t.bg) < 5) lowLink.push(t.id); }
}
ok(THEMES.length >= 250, THEMES.length + ' themes');
ok(!lowLoose.length, 'loose text reads at 6.5:1 or more against its own halo on every theme: ' + lowLoose.slice(0, 5));
ok(!lowLink.length, 'section links on light themes read at 5:1 against the halo: ' + lowLink);

// ----- search#3 / browse#4: pronoun case forms, English word forms
const DATA = await import('../../js/data.js');
await DATA.loadData(); await DATA.loadDict();
const { CARDS, searchCards, enForms, proForm, deckCards, byLn } = DATA;
const pool = Object.values(CARDS).filter(c => c.t === 'v');
const top = (q, n = 3) => searchCards(q, pool).slice(0, n).map(c => DATA.CARDS[c.id] && c.ru);
ok(enForms('studies').includes('study') && enForms('books').includes('book') && enForms('wrote').includes('write') && enForms('children').includes('child'), 'English forms: studies, books, wrote, children');
eq(proForm('нам') && proForm('нам')[0], 'мы', 'нам leads to мы');
ok(/^мы($|[^а-яё])/.test(String(top('нам', 1)[0])), 'нам finds мы first: ' + top('нам'));
ok(top('books').some(r => /кни́г/.test(r)), 'books finds книга: ' + top('books'));
ok(top('книги').some(r => /^кни́га/.test(r)), 'книги finds книга through the dictionary: ' + top('книги'));
ok(/^у́хо|^ухо/.test(String(top('ear', 1)[0])), 'ear finds ухо first: ' + top('ear'));

// ----- dlpt#10: news words come only when asked for, and never into a lesson test
const units = Object.keys(byLn);
ok(units.length >= 7 && units.reduce((a, n) => a + byLn[n].length, 0) >= 100, 'news words are indexed by unit (' + units.map(n => byLn[n].length) + ')');
const u = +units[0], news = new Set(byLn[u].map(c => c.id));
S.news = false; ok(!deckCards({ lessons: [u], types: { v: true } }).some(c => news.has(c.id) && c.news), 'off: no news words in the deck');
S.news = true; ok(deckCards({ lessons: [u], types: { v: true } }).filter(c => c.news).length > 0, 'on: the unit brings its news words');
const V = await import('../../js/views.js');
ok(!V.examCards(u).some(c => c.news), 'a lesson test leaves news words out');
S.news = false;
ok(byLn[u].every(c => c.k === 2), 'news cards are like come-across cards (k 2)');

// ----- themes#8 / storage-growth#11: the start-up script paints the whole palette from rc3bg, and still reads the old form
const early = read('js/early.js');
function runEarly(store) {
  const props = {}, ds = {}, doc = { documentElement: { dataset: ds, style: { setProperty: (k, v) => { props[k] = v; } } }, querySelectorAll: () => [], querySelector: () => null };
  vm.runInNewContext(early, { localStorage: { getItem: k => store[k] ?? null }, document: doc, window: {}, navigator: {}, setTimeout() { }, JSON });
  return { props, ds };
}
{
  const t = THEMES.find(x => x.tone === 'light'), p = palette(t);
  const a = runEarly({ rc3bg: JSON.stringify({ id: t.id, tone: t.tone, p }), rc3: '{"set":{"theme":"stanczyk"}}' });
  eq([a.ds.theme, a.ds.tone, a.props['--ink'], a.props['--bg']], [t.id, 'light', p['--ink'], t.bg], 'a light theme starts with its own ink and tone');
  const b = runEarly({ rc3bg: '#123456', rc3: '{"set":{"theme":"sodom"}}' });
  eq([b.ds.theme, b.props['--bg']], ['sodom', '#123456'], 'an older rc3bg (the colour alone) still works');
  const c = runEarly({ rc3bg: JSON.stringify({ id: 'x"><b', tone: 'light', p: { '--bg': 'red;}body{display:none', '--ink': '#fff' } }) });
  ok(c.ds.theme === 'stanczyk' && !('--bg' in c.props) && c.props['--ink'] === '#fff', 'odd values in rc3bg are not used');
}

// ----- copy#2 / ui-shell#6: a confirmation says what is at stake; a toast about the same switch replaces the one showing
const UI = await import('../../js/ui.js');
{
  const span = { appended: null, appendChild(x) { this.appended = x; return x; } };
  const el = { dataset: { confirm: 'the schedules of 52 cards are erased' }, querySelector: s => s === 'span' ? span : null };
  let ran = 0; globalThis.document.createElement = () => ({ textContent: '', remove() { } });
  UI.confirmTap(el, () => ran++);
  ok(span.appended && span.appended.textContent === 'Tap again: the schedules of 52 cards are erased' && !ran, 'the first tap names what will be lost');
  el.dataset.armed = Date.now() - 1000; UI.confirmTap(el, () => ran++); ok(ran === 1, 'the second tap runs it');
  ok(/data-confirm="the earlier lessons are marked as known"/.test(UI.act('markBefore', 'x', '', { confirm: 'the earlier lessons are marked as known' })), 'act() carries a confirmation text');
}
{
  const made = []; globalThis.document.createElement = () => { const t = { style: { setProperty() { } }, className: '', innerHTML: '', gone: false, remove() { this.gone = true; } }; made.push(t); return t; };
  UI.toast('Stress marks off'); UI.toast('Stress marks on'); UI.toast('Stress marks off');
  const live = made.filter(t => !t.gone);
  ok(live.length === 1 && /Stress marks off/.test(live[0].innerHTML), 'three quick switches leave one toast, with the last state: ' + made.map(t => (t.gone ? 'x ' : '') + t.innerHTML.replace(/<[^>]+>/g, '')).join(' | '));
}

// ----- ios#1 / lab-listening#9: speech that never starts does not hold the caller 12 s; a dialogue's second speaker gets a second voice
{
  const A = await import('../../js/audio.js'), last = () => spoken[spoken.length - 1]; S.tts = true; S.native = false; S.voice = '';
  const t0 = Date.now(); await A.speak('Привет', { tts: true }); const took = Date.now() - t0;
  ok(took < 3000 && took >= 1400, 'speech that never starts gives up after about 2 s (' + took + ' ms), not 12 s');
  const first = last().voice; A.speak('Да', { tts: true, alt: true, pitch: .8 }); const second = last().voice;
  ok(first && second && first !== second && !last().pitch, 'the second speaker gets the other Russian voice at its own pitch: ' + (first && first.name) + ' / ' + (second && second.name));
  A.stopSpeak();
}

// ----- offline-pwa#3: the status reads the running build; the worker keeps a fetched file list out of its own cache
ok(/fetch\('__ver'\)/.test(read('js/offline.js')) && /newer \? run : m\.ver/.test(read('js/offline.js')), 'offline status checks the running build');
ok(/!url\.pathname\.endsWith\('\/' \+ MANIFEST\)/.test(read('tools/build_site.py')), 'the worker does not cache a file list from the network');
ok(/!keep\.has\(p\)/.test(read('js/offline.js')), 'media no longer listed are let go');

// ----- a11y#3, a11y#2: overlays and Russian marked as Russian
const html = read('index.html');
ok(/<div id="ses" role="dialog" aria-modal="true" aria-label="Study session" hidden>/.test(html), 'the session is a named modal dialog');
ok(/id="qStress" aria-label="слово · Stress marks" aria-pressed="true"><span lang="ru">/.test(html) && /class="bootmark ru" lang="ru"/.test(html), 'Russian in the shell is marked lang=ru');
ok(/e\.inert = /.test(read('js/ui.js')), 'layers under the top overlay are made inert');

console.log('r2-ui: all ' + checks + ' checks passed');
process.exit(0);
