// Settings: every switch in the app, grouped, searchable.
import { $, $$, esc, ic, plain } from './util.js';
import { S, DEF } from './store.js';
import { tog, seg, step, range, sel, act, currentTheme, sheet, sheetHead } from './ui.js';
import { ACCENTS, available } from './themes.js';
import { rotationLabel } from './paintings.js';
import { SOUND_PACKS, AMBIENCES, ruVoices } from './audio.js';
import { numKinds } from './drills.js';
import { labRows } from './lab.js';
import { iconRow } from './appicon.js';
import { LESSONS, lessonLabel, lessonName, isCustom, audioCount, AUDIO } from './data.js';

export const SPEC = {
  newPerDay: [0, 200, 5], revPerDay: [10, 1000, 10], gradIvl: [1, 10, 1, 'd'], easyIvl: [1, 30, 1, 'd'], startEase: [130, 400, 10, '%'], easyBonus: [100, 200, 5, '%'], hardMult: [100, 150, 5, '%'], ivlMod: [50, 200, 5, '%'], lapseMult: [0, 100, 10, '%'],
  leechN: [3, 20, 1], matureIvl: [7, 60, 1, 'd'], goal: [5, 300, 5], hfFront: [1, 10, 1, 's'], hfBack: [1, 10, 1, 's'], hfRepeat: [1, 4, 1, '×'], answerLimit: [0, 60, 5, 's'], autoFlip: [0, 30, 1, 's'], timebox: [0, 60, 5, 'min'], testLimit: [0, 60, 5, 'min'], backupDays: [0, 30, 1, 'd'],
  advMs: [300, 2500, 100, v => (v / 1000).toFixed(1) + ' s'], rate: [.5, 1.3, .05, v => Math.round(v * 100) + '%'], vol: [0, 1, .05, v => Math.round(v * 100) + '%'], ambVol: [0, 1, .05, v => Math.round(v * 100) + '%'],
  fxIntensity: [.2, 1.6, .1, v => Math.round(v * 100) + '%'], fxDensity: [.2, 2, .1, v => Math.round(v * 100) + '%'], scrim: [.1, 1, .05, v => Math.round(v * 100) + '%'], retention: [.8, .97, .01, v => Math.round(v * 100) + '%'],
};
const st = (k, l, d) => step(k, l, d, SPEC[k]), rg = (k, l) => range(k, l, SPEC[k]);
const info = (t, d, icon = 'info') => `<div class="row"><i class="lead">${ic(icon)}</i><span>${t}<small>${d}</small></span></div>`;
const fsrs = () => S.algo === 'fsrs';
export const SECTIONS = () => [
  ['Painting and look', 'palette', () => { const t = currentTheme(); return [
    `<button class="row" data-act="themes"><i class="lead" style="background:url(themes/${t.id}/thumb.webp) center/cover;width:54px;height:40px;border-radius:9px"></i><span>${esc(t.name)}<small>${esc(t.artist)} · ${available().length} works · Browse gallery</small></span>${ic('next')}</button>`,
    act('gaze', 'Just look at it', 'Hide everything and watch the painting move', { icon: 'eye' }), act('art', 'About this painting', 'See the whole canvas and read its story', { icon: 'image' }),
    iconRow(),
    seg('themeRotate', 'Change the painting', rotationLabel() + ' · Heart paintings in the gallery to set the rotation', [['off', 'Never'], ['daily', 'Every day'], ['open', 'Each launch']]),
    sel('cardStyle', 'Card material', 'What flashcards are made of', [['theme', 'Chosen by the painting'], ['parchment', 'Parchment'], ['glass', 'Frosted glass'], ['ink', 'Ink black'], ['plain', 'Plain white']]),
    `<div class="row col"><span>Accent color<small>Buttons, highlights and progress</small></span><div class="sws" style="justify-content:flex-start"><button class="${S.accent === 'theme' ? 'on' : ''}" style="background:conic-gradient(#e2b25a,#d24a3a,#4a9be0,#3fb27a,#e2b25a)" data-act="set" data-k="accent" data-v="theme" data-t="swatch" aria-label="From the painting"></button>${Object.keys(ACCENTS).map(a => `<button class="${S.accent === a ? 'on' : ''}" style="background:${ACCENTS[a]}" data-act="set" data-k="accent" data-v="${a}" data-t="swatch" aria-label="${a}"></button>`).join('')}</div></div>`,
    seg('glass', 'Frosted panels', 'Blur the painting behind panels. Heavy costs battery', [[0, 'Off'], [1, 'Light'], [2, 'Heavy']]), rg('scrim', 'Dim the painting behind text'),
    seg('ruFont', 'Russian typeface', '', [['serif', 'Serif'], ['sans', 'Sans'], ['rubik', 'Round'], ['hand', 'Script']]), seg('textSize', 'Card text size', '', [[0, 'S'], [1, 'M'], [2, 'L'], [3, 'XL']]), seg('uiDensity', 'Spacing', '', [['cozy', 'Roomy'], ['compact', 'Compact']]),
    tog('focusMode','Focus mode','Quiet study with a still painting, no reward pop-ups and no interface sounds. Spoken Russian stays on.'), tog('highContrast', 'High contrast', 'Stronger borders and text'), tog('tabLabels', 'Labels under the tab icons'),
    tog('stress', 'Stress marks', 'Mark the stressed vowel in Russian words'), tog('stressTint', 'Color the stressed vowel', 'Adds color on top of the mark'), tog('notes', 'Grammar notes', 'Plurals, cases and other notes in parentheses'), tog('tag', 'Lesson tag on cards'), tog('showState', 'New / learning / review label on cards'),
    seg('flipAnim', 'Card turn', '', [['flip', 'Flip'], ['fade', 'Fade'], ['slide', 'Slide'], ['none', 'Instant']]), tog('stackFx', 'Card stack', 'Show the next cards peeking out behind'),
    tog('homeToday', 'Today’s session on the Study screen', 'Cards, sentences and a text in one sitting'), tog('homeQuests', 'Daily orders on the Study screen'), tog('homeModes', 'Practice modes on the Study screen'), tog('homeTrainers', 'Trainers on the Study screen'), tog('homeWod', 'Word of the day'), tog('homeProg', 'Lesson progress on the Study screen')]; }],
  ['Motion and effects', 'sparkle', () => [
    tog('fx', 'Living painting', 'The painting moves: depth, drift, weather and light. Off shows it as a still image'), rg('fxIntensity', 'Strength of all effects'),
    seg('fxQuality', 'Rendering quality', 'Auto lowers detail if frames drop', [['auto', 'Auto'], ['low', 'Low'], ['med', 'Medium'], ['high', 'High']]), seg('fxFps', 'Frame rate limit', 'Lower saves battery', [[30, '30'], [60, '60'], [120, '120']]),
    tog('fxDrift', 'Slow drift', 'The view wanders across the canvas'), tog('fxParallax', 'Depth parallax', 'Near and far parts of the painting slide apart as you touch the screen'), tog('fxTilt', 'Tilt to look around', 'Uses the motion sensor; the phone will ask once'),
    tog('fxParticles', 'Particles', 'Embers, snow, dust, leaves, fireflies, stars'), rg('fxDensity', 'How many particles'), tog('fxWarp', 'Heat shimmer and water', 'Fire bends the air, water ripples'), tog('fxLight', 'Light', 'Candle flicker, glowing lava, lightning, sun rays'), tog('fxFog', 'Drifting fog and smoke'), tog('fxGrain', 'Film grain'), tog('fxVignette', 'Dark corners'),
    tog('fxTouch', 'Ripples where you tap'), tog('fxTrail', 'Sparks under your finger'), tog('fxReact', 'The painting reacts to answers', 'Brightens when you are right, dims when you miss; the screen edge flashes'), tog('fxSessionBg', 'Painting behind study sessions', 'Off gives a plain background for focus'),
    tog('fxCardTilt', '3D card tilt while swiping'), tog('fxButtons', 'Button sheen and ripples'), tog('fxTransitions', 'Screen transitions'), tog('fxShake', 'Shake on a wrong answer'), tog('confetti', 'Confetti'), tog('reduceMotion', 'Reduce motion', 'Stops nearly all movement at once')]],
  ['Studying', 'cards', () => [
    sel('cur', 'My current lesson', 'Used by shortcuts, the cram button and the case trainer', LESSONS().filter(n => !isCustom(n)).map(n => [n, lessonLabel(n) + ' · ' + lessonName(n)])),
    seg('dir', 'Show first', '', [['ru', 'Russian'], ['en', 'English'], ['mix', 'Mixed']]), seg('sessionSize', 'Cards per session', '', [[10, '10'], [20, '20'], [30, '30'], [50, '50'], [0, 'All']]),
    sel('order', 'Practice order', '', [['shuffle', 'Shuffled'], ['book', 'Textbook order'], ['hard', 'Hardest first'], ['due', 'Due first'], ['weak', 'Weakest recall first']]),
    tog('revealFirst', 'Turn the card before answering', 'The answer buttons appear once the card is turned'), tog('typeInReview', 'Type the answer on flashcards', 'Write it before the card turns; your answer is checked and a grade is suggested'), tog('fourBtn', 'Four grade buttons', 'Again, Hard, Good, Easy. Off gives Not yet and Got it, the same two answers as the swipes'), tog('showIvl', 'Next review time on buttons'),
    tog('swipe', 'Swipe the card to answer', 'Right if you knew it, left if you did not'), tog('cardExtras', 'More on the back of the card', 'Off: one language a side. On: the answer side also repeats the word and adds gender, an example sentence and links to verb forms'), tog('swipeVert', 'Swipe up and down too', 'Up for Easy, down for Hard, once the answer shows'), tog('tapFlip', 'Tap the card to turn it over'), tog('introNew', 'Introduce new words first', 'A new word is shown with its meaning, example and audio before you are asked for it'), tog('requeue', 'Repeat missed cards', 'A missed card comes back later in the session'),
    tog('autoAdv', 'Auto-advance when correct'), rg('advMs', 'Auto-advance delay'), tog('undo', 'Back button', 'Returns to the previous card so that you can answer it again'), tog('keys', 'Keyboard shortcuts', 'Space flips, arrows answer, U or Backspace goes back, S star, P play'),
    tog('showExample', 'Example sentence on the answer side'), tog('showTimer', 'Timer on each card'), st('answerLimit', 'Reveal the answer after', '0 turns the limit off'), st('timebox', 'Time box', 'End the session after this many minutes; 0 is off'), tog('bury', 'One new verb form a day per verb', 'Keeps the six forms of a verb from arriving together')]],
  ['Scheduling', 'calendar', () => [
    tog('srs', 'Spaced repetition', 'Each card returns at growing intervals. Off makes Review a plain known / not-known deck'), seg('algo', 'Scheduler', 'FSRS models your memory of each card; SM-2 is the classic ease-factor method', [['fsrs', 'FSRS'], ['sm2', 'SM-2']]),
    fsrs() ? rg('retention', 'Target recall') : '', fsrs() ? info('What target recall means', 'Cards are shown when your chance of remembering falls to this level. Higher means more reviews; 90% is a good balance.') : '',
    st('newPerDay', 'New cards per day'), st('revPerDay', 'Maximum reviews per day'), seg('newOrder', 'New card order', '', [['book', 'Textbook'], ['random', 'Random']]), seg('mixNew', 'New cards and reviews', '', [['mixed', 'Mixed'], ['newFirst', 'New first'], ['revFirst', 'Reviews first']]),
    sel('revOrder', 'Review order', '', [['due', 'Most overdue first'], ['random', 'Random'], ['hard', 'Hardest first']]),
    `<div class="row col"><span>Learning steps (minutes)<small>Delays before a new card graduates, such as 1 10</small></span><input class="inp" id="t-steps" data-k="steps" value="${esc(S.steps)}" aria-label="Learning steps"></div>`,
    `<div class="row col"><span>Relearning steps (minutes)<small>Used after you forget a card</small></span><input class="inp" id="t-relearnSteps" data-k="relearnSteps" value="${esc(S.relearnSteps)}" aria-label="Relearning steps"></div>`,
    sel('maxIvl', 'Longest interval', '', [[30, '1 month'], [90, '3 months'], [180, '6 months'], [365, '1 year'], [730, '2 years'], [1825, '5 years'], [36500, 'No limit']]), tog('fuzz', 'Spread reviews', 'Shifts intervals a little so cards learned together do not all return on one day'),
    fsrs() ? '' : st('gradIvl', 'Graduating interval', 'First gap after learning'), fsrs() ? '' : st('easyIvl', 'Easy interval', 'Gap when a new card is Easy'), fsrs() ? '' : st('startEase', 'Starting ease'), fsrs() ? '' : st('easyBonus', 'Easy bonus'), fsrs() ? '' : st('hardMult', 'Hard interval'), fsrs() ? '' : st('lapseMult', 'Interval kept after a lapse'),
    st('ivlMod', 'Interval modifier', 'Above 100 spaces reviews further apart'), st('leechN', 'Leech threshold', 'Lapses before a card is flagged'), seg('leechAct', 'When a card becomes a leech', '', [['tag', 'Flag it'], ['suspend', 'Suspend it']]), st('matureIvl', 'Mastered at', 'Interval at which a card counts as mastered'),
    tog('practiceSrs', 'Practice counts toward scheduling', 'Answers in practice modes update due dates'), act('markBefore', 'I already know earlier lessons', 'Marks the words of lessons before your current one as known, with reviews spread over the coming weeks', { icon: 'check', confirm: 1 })]],
  ['Typing', 'keyboard', () => [
    seg('typeDir', 'Type in', '', [['en', 'Russian'], ['ru', 'English'], ['follow', 'Follow deck']]), tog('kbd', 'On-screen Russian keyboard', 'Built-in Cyrillic keys instead of the device keyboard'), tog('yoEqual', 'Accept е for ё'), tog('ignoreCase', 'Ignore capital letters'), tog('ignorePunct', 'Ignore punctuation'),
    seg('typo', 'Forgive small typos', 'Practice only. Class tests and form drills never forgive typos.', [['off', 'Off'], ['en', 'English only'], ['all', 'Everywhere']]), tog('hints', 'Hint button', 'Reveals one letter at a time')]],
  ['Quizzes and trainers', 'puzzle', () => [
    seg('mcN', 'Choices per question', '', [[3, '3'], [4, '4'], [5, '5'], [6, '6']]), tog('mcSame', 'Wrong choices from the same lesson'), seg('listenBy', 'Listen mode answer', '', [['choose', 'Choose'], ['type', 'Type']]), seg('matchPairs', 'Match pairs per board', '', [[4, '4'], [6, '6'], [8, '8'], [10, '10']]),
    seg('blitzSec', 'Blitz length', '', [[30, '30 s'], [60, '60 s'], [90, '90 s'], [120, '2 min']]), seg('drillN', 'Questions per trainer round', '', [[10, '10'], [15, '15'], [25, '25'], [40, '40']]),
    seg('caseMode', 'Form trainers: answer by', 'Cases, agreement and past tense', [['choose', 'Choosing'], ['type', 'Typing']]), seg('caseSet', 'Cases to drill', 'For cases and agreement. Up to my lesson follows the order your course teaches them', [['auto', 'Up to my lesson'], ['all', 'All of them']]),
    sel('numKind', 'Number trainer', '', numKinds), sel('numMax', 'Largest number', '', [[20, '20'], [100, '100'], [1000, '1,000'], [10000, '10,000'], [1000000, '1,000,000']])]],
  ['Class test', 'clip', () => [
    info('How the class test works', 'No hints and no feedback until the end, then a graded paper with every answer. Sections are mixed in equal parts. Typos count in both languages.', 'clip'),
    tog('testRuEn', 'Russian → English', 'Read the Russian, write the meaning'), tog('testEnRu', 'English → Russian', 'Write the Russian yourself'), tog('testListen', 'Listening', 'Hear the Russian, write the meaning'), tog('testMC', 'Multiple choice'), tog('testTF', 'True or false'),
    seg('testN', 'Questions', '', [[10, '10'], [20, '20'], [30, '30'], [50, '50'], [100, '100']]), st('testLimit', 'Time limit', '0 means no limit')]],
  ['Texts', 'text', () => [info('Sentences, reading, listening, a mock exam', 'The Texts tab drills whole sentences, reading and listening. It keeps its own progress, apart from the cards.', 'text'), ...labRows()]],
  ['Sound', 'music', () => [
    tog('sfx', 'Sound', 'Everything below'), rg('vol', 'Effects volume'), sel('soundPack', 'Sound pack', 'Each painting has its own; pick one to keep it everywhere', [['theme', 'Follow the painting'], ...SOUND_PACKS]), act('testSounds', 'Play the sounds', 'Runs through taps, answers and fanfares', { icon: 'play' }),
    tog('sfxUi', 'Buttons, switches and tabs'), tog('sfxAnswer', 'Answers and card turns'), tog('sfxKeys', 'Typing clicks'), tog('sfxCeleb', 'Fanfares', 'Combos, goals, promotions'), tog('reverb', 'Room echo'),
    tog('ambience', 'Ambient soundscape', 'Fire, wind, sea, birdsong or a storm under the painting'), sel('ambKind', 'Soundscape', '', AMBIENCES), rg('ambVol', 'Soundscape volume'),
    tog('playSilent', 'Play with the silent switch on', 'Otherwise the ring switch mutes the app. On, it pauses music from other apps while a sound plays'), tog('haptics', 'Haptic taps', 'A small tick under your finger')]],
  ['Voice', 'speaker', () => { const vs = ruVoices(); return [
    tog('tts', 'Pronunciation', 'Speaker buttons read Russian aloud'), tog('native', 'Native-speaker recordings first', `${audioCount()} words were recorded by Russian speakers; the rest use the device voice`), tog('autoSpeak', 'Speak Russian automatically', 'Whenever the Russian side appears'),
    rg('rate', 'Device voice speed'), `<div class="row"><span>Device voice<small>${vs.length ? vs.length + ' Russian voice' + (vs.length > 1 ? 's' : '') + ' available' : 'No Russian voice found. Add one in Settings → Accessibility → Spoken Content → Voices'}</small></span><select class="inp" id="s-voice" data-k="voice" aria-label="Voice"><option value="">Automatic</option>${vs.map(v => `<option value="${esc(v.name)}"${S.voice === v.name ? ' selected' : ''}>${esc(v.name)}${v.localService?' · on device':''}</option>`).join('')}</select></div>`,
    act('testVoice', 'Test the voice', 'Says «Здра́вствуйте! Как дела́?»', { icon: 'play' }), act('audioCredits', 'Who recorded the words', 'Speakers and licences', { icon: 'mic' })]; }],
  ['Motivation', 'trophy', () => [
    st('goal', 'Daily goal', 'Cards per day'), tog('streakGoalOnly', 'Streak needs the full goal', 'Off counts any day you study'), tog('freeze', 'Streak freezes', 'Earn one every 7 days; a freeze covers a missed day automatically'), tog('quests', 'Daily orders', 'Three small missions a day for bonus XP'),
    tog('xp', 'XP and ranks', 'Earn promotions from рядовой to маршал'), tog('combo', 'Combo counter'), tog('celeb', 'Celebration screens', 'Streak, goal and promotion pop-ups'), act('reminder', 'Daily reminder', 'Adds a repeating event to your Calendar, which reminds you even when this app is closed', { icon: 'bell' })]],
  ['Hands-free', 'auto', () => [st('hfFront', 'Pause before the answer'), st('hfBack', 'Pause on the answer'), st('hfRepeat', 'Say each Russian word'), tog('hfEn', 'Read the English aloud too'), tog('hfLoop', 'Loop the deck')]],
  ['Offline and data', 'cloud', () => [
    `<div class="row"><i class="lead">${ic('cloud')}</i><span id="offl">Checking offline copy…<small id="offl2">The app keeps a full copy of itself on this phone.</small></span></div>`,
    act('offline', 'Save missing files now', 'The app automatically checks for updates when you open it online.', { icon: 'download' }),
    info('Saved on this device', (S.lastBackup ? 'Last backup ' + new Date(S.lastBackup).toLocaleDateString() : 'No backup yet') + '. Study data stays here unless you export or sync it. Save a backup before removing the app or clearing browser data.', 'shield'),
    act('syncDevices', 'Sync devices', 'Merge encrypted progress through a secret GitHub Gist', {icon:'swap'}),
    act('export', 'Export a backup', 'Everything: progress, settings, review history and your own cards', { icon: 'upload' }), act('import', 'Import a backup', '', { icon: 'download' }), st('backupDays', 'Remind me to back up every', '0 turns the reminder off'),
    act('exportDeck', 'Export the current deck as text', 'Tab-separated, ready for Anki or Quizlet', { icon: 'copy' }), act('addCard', 'Add my own cards', 'One at a time, pasted, or from a file', { icon: 'plus' }),
    act('resetDeck', 'Reset progress for the current deck', '', { danger: 1, confirm: 1 }), act('resetAll', 'Reset all progress', '', { danger: 1, confirm: 1 }), act('resetSet', 'Restore default settings', '', { danger: 1, confirm: 1 })]],
];
let SQ = '';
const filt = (rows, q) => q ? rows.filter(r => r.replace(/<[^>]+>/g, ' ').toLowerCase().includes(q)) : rows;
// One line under each section's name on the Settings screen.
const SUMMARY = [
  () => currentTheme().name + ' · ' + available().length + ' paintings',
  () => S.fx ? 'Living painting on · strength ' + Math.round(S.fxIntensity * 100) + '%' : 'Still image',
  () => 'Lesson ' + lessonLabel(S.cur) + ' · ' + (S.sessionSize || 'all') + ' cards a session',
  () => !S.srs ? 'Off' : (S.algo === 'fsrs' ? 'FSRS · ' + Math.round(S.retention * 100) + '% recall' : 'SM-2') + ' · ' + S.newPerDay + ' new a day',
  () => (S.kbd ? 'Built-in Russian keyboard' : 'Device keyboard') + ' · typos ' + (S.typo === 'off' ? 'not forgiven' : 'forgiven'),
  () => S.mcN + ' choices · ' + S.drillN + ' questions a round',
  () => [S.testRuEn && 'RU → EN', S.testEnRu && 'EN → RU', S.testListen && 'listening', S.testMC && 'choice', S.testTF && 'true/false'].filter(Boolean).join(', ') + ' · ' + S.testN + ' questions',
  () => (S.labInput === 'type' ? 'Typing' : S.labInput === 'mix' ? 'Choosing and typing' : 'Choosing') + ' · ' + S.labN + ' sentences a round',
  () => S.sfx ? 'On · ' + Math.round(S.vol * 100) + '%' + (S.ambience ? ' · soundscape on' : '') : 'Off',
  () => (S.native ? audioCount() + ' native recordings' : 'Device voice only') + (S.autoSpeak ? ' · speaks automatically' : ''),
  () => S.goal + ' cards a day' + (S.quests ? ' · daily orders' : ''),
  () => S.hfFront + ' s, then ' + S.hfBack + ' s' + (S.hfLoop ? ' · looping' : ''),
  () => S.lastBackup ? 'Last backup ' + new Date(S.lastBackup).toLocaleDateString() : 'No backup yet',
];
const ABOUT = () => `<div class="panel"><p style="font-size:15px;line-height:1.55"><b>Review</b> is the main loop: it shows what is due today plus a few new cards, and spaces each card further apart every time you remember it. The practice modes and trainers drill the same words in other ways.<br><br><b>On a card:</b> Russian is on one side and English on the other. Tap to turn it over. Swipe right if you knew it, left if you did not. Back returns to the previous card so that you can answer it again.<br><br><b>Course:</b> each lesson has its word list, the words you came across, its verbs, grammar notes and a class test. Set a test date there and a countdown appears on the Study screen.<br><br><b>Offline:</b> once it has been opened from the Home Screen icon with a connection, the app works with none.</p>
  <p class="note">Vocabulary follows the word lists of the DLI Russian Basic Course, lessons 1–38 and the thematic units. Verb and noun tables and the Dictionary’s word list come from OpenRussian.org (CC BY-SA 4.0). Recordings are by volunteers of Lingua Libre and Wikimedia Commons (CC BY-SA, CC BY and CC0). Artwork sources and licenses are listed in the gallery credits in the repository. Fonts: Alegreya, Alegreya Sans, Inter, Rubik and Caveat (SIL Open Font License). Version ${esc(window.__VER || 'dev')}.</p></div>`;
function body() {
  const secs = SECTIONS(), q = SQ.trim().toLowerCase();
  if (q) return secs.map(g => { const rows = filt(g[2]().filter(Boolean), q); return rows.length ? `<h2 class="sec"><span>${g[0]}</span></h2><div class="grp">${rows.join('')}</div>` : ''; }).join('') || '<div class="empty"><h2>No setting matches</h2><p>Try another word.</p></div>';
  return `<div class="grp">${secs.map((g, i) => `<button class="row" data-act="setSec" data-i="${i}"><i class="lead">${ic(g[1])}</i><span>${g[0]}<small>${esc(SUMMARY[i] ? SUMMARY[i]() : '')}</small></span>${ic('next')}</button>`).join('')}</div><h2 class="sec"><span>About</span></h2>${ABOUT()}`;
}
export function renderSettings() {
  $('#v-set').innerHTML = `<div class="top"><h1 class="ru">Settings<small>Everything is saved as you change it</small></h1></div>
  <div class="search" style="margin-bottom:14px">${ic('search')}<input class="inp" id="setq" type="search" placeholder="Search every setting" value="${esc(SQ)}" autocomplete="off" autocorrect="off" spellcheck="false"></div><div id="setbody">${body()}</div>`;
}
export function settingsSearch(v) { SQ = v; const b = $('#setbody'); if (b) b.innerHTML = body(); }
const secHtml = i => SECTIONS()[i][2]().filter(Boolean).join('');
export function sectionSheet(i) { const g = SECTIONS()[i]; if (!g) return; sheet(`${sheetHead(g[0], 'Done')}<div class="grp" id="secbody" data-i="${i}">${secHtml(i)}</div>`, () => { if ($('#setbody') && !SQ) $('#setbody').innerHTML = body(); }); }
// Rebuild the open section in place (some switches add or remove rows).
export function refreshSection() { const b = $('#secbody'); if (!b) return false; const sp = $('#sp'), y = sp.scrollTop; b.innerHTML = secHtml(+b.dataset.i); sp.scrollTop = y; return true; }
export function creditsSheet() {
  const cs = (AUDIO.credits || []).slice().sort((a, b) => b.n - a.n);
  sheet(`${sheetHead('Recordings')}<p class="note" style="margin:-6px 4px 12px">${audioCount()} Russian words in this app were recorded by volunteers and shared on Wikimedia Commons, most through the Lingua Libre project. Each recording is used under the licence its speaker chose.</p><div class="grp">${cs.map(c => `<div class="row"><span>${esc(c.by || 'Unknown speaker')}<small>${esc(c.lic || '')} · ${c.n} recording${c.n > 1 ? 's' : ''}</small></span></div>`).join('') || '<div class="row"><span>No recordings are bundled yet.</span></div>'}</div><p class="note">Source: commons.wikimedia.org. Files were trimmed, levelled and converted to MP3.</p>`, null, { push: true });
}
