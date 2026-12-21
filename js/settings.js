import { lastRestore } from './backup.js';
import { voiceInfo } from './audio.js';
// Settings: every switch in the app, grouped, searchable.
import { $, $$, esc, ic, plain, plural, fmtN, ruH } from './util.js';
import { S, DEF } from './store.js';
import { tog, seg, step, range, sel, act, currentTheme, sheet, sheetHead } from './ui.js';
import { ACCENTS, available } from './themes.js';
import { rotationLabel } from './paintings.js';
import { SOUND_PACKS, AMBIENCES, ruVoices } from './audio.js';
import { numKinds } from './drills.js';
import { labRows } from './lab.js';
import { iconRow } from './appicon.js';
import { ALL_LESSONS, lessonLabel, lessonName, isCustom, audioCount, AUDIO, deckCards } from './data.js';
import { voiceIds, speakers } from './voice-choice.js';
import { voiceState, voiceSize } from './neural.js';
import { offlineRow, mediaSettings } from './offline-ui.js';

export const SPEC = {
  newPerDay: [0, 200, 5], revPerDay: [10, 1000, 10], gradIvl: [1, 10, 1, 'd'], easyIvl: [1, 30, 1, 'd'], startEase: [130, 400, 10, '%'], easyBonus: [100, 200, 5, '%'], hardMult: [100, 150, 5, '%'], ivlMod: [50, 200, 5, '%'], lapseMult: [0, 100, 10, '%'],
  leechN: [3, 20, 1], matureIvl: [7, 60, 1, 'd'], goal: [5, 300, 5], hfFront: [1, 10, 1, 's'], hfBack: [1, 10, 1, 's'], hfRepeat: [1, 4, 1, '×'], answerLimit: [0, 60, 5, 's', 'Off'], autoFlip: [0, 30, 1, 's', 'Off'], timebox: [0, 60, 5, 'min', 'Off'], testLimit: [0, 60, 5, 'min', 'No limit'], backupDays: [0, 30, 1, 'd', 'Never'],
  advMs: [300, 2500, 100, v => (v / 1000).toFixed(1) + ' s'], rate: [.5, 1.3, .05, v => Math.round(v * 100) + '%'], vol: [0, 1, .05, v => Math.round(v * 100) + '%'], ambVol: [0, 1, .05, v => Math.round(v * 100) + '%'],
  fxIntensity: [.2, 1.6, .1, v => Math.round(v * 100) + '%'], fxDensity: [.2, 2, .1, v => Math.round(v * 100) + '%'], scrim: [.1, 1, .05, v => Math.round(v * 100) + '%'], retention: [.8, .97, .01, v => Math.round(v * 100) + '%'],
};
const st = (k, l, d) => step(k, l, d, SPEC[k]), rg = (k, l) => range(k, l, SPEC[k]);
const info = (t, d, icon = 'info') => `<div class="row"><i class="lead">${ic(icon)}</i><span>${t}<small>${d}</small></span></div>`;
const fsrs = () => S.algo === 'fsrs';
const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
// Rows that do nothing while their master switch is off are dimmed and cannot be used (the section is redrawn when it changes, main.js onSet).
const dim = (on, rows) => on ? rows : rows.map(r => r && r.replace(/^<(div|button) class="row/, '<$1 inert style="opacity:.45" class="row'));
// When this device last synced (sync.js keeps the time in rc-sync-date).
const syncAgo = () => { let t = 0; try { t = +localStorage.getItem('rc-sync-date') || 0; } catch (e) { } if (!t) return 'Not synced yet'; const d = Math.floor((Date.now() - t) / 864e5); return 'Last synced ' + (d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'); };
function restoreNote() {
  const r=lastRestore();
  return r ? `Last verified ${r.replace?'restore':'merge'} · ${day(r.at)} · ${plural(r.cards,'card record')}`
    : 'No verified restore on this device yet';
}
export function recoverySheet() {
  sheet(`${sheetHead('Privacy and recovery')}
    <h3>${esc(restoreNote())}</h3>
    <p class="note">After importing a backup, the app checks saved cards, schedules, skills, settings, study totals, Texts and Translation. It also checks newly imported review history. Reopen the app and confirm your progress before deleting your old copy.</p>
    <h3>Backups</h3>
    <p class="note">The JSON file is unencrypted. It includes notes, personal cards, study progress, test dates, settings, the review history available here and your app icon. Keep it private. It excludes microphone recordings, offline downloads, open practice papers, sync credentials and the Undo copy.</p>
    <h3>Restore on a new device</h3>
    <ol class="note"><li>Export a backup here and save it outside the app.</li><li>On the other device, open Settings → Offline and data → Import a backup. Choose the file and Merge.</li><li>Reopen the app. Check a lesson, a saved note and a due date. If needed, use Undo in Import a backup. Replace everything removes local progress first.</li></ol>
    <h3>Optional sync</h3>
    <p class="note">Progress, notes, personal cards, test dates and up to 366 days of review history are encrypted here before upload to a secret GitHub Gist. Appearance, sound preferences, icon and downloads stay here. Daily totals take the larger record per day. Sync before and after a session. Save the Gist ID and passphrase securely. A lost passphrase cannot be recovered.</p>
    <h3>News</h3>
    <p class="note">The app checks GitHub for a shared news edition at launch and periodically while online. You can disable automatic checks in News → Reading and updates. News history, preferences and bookmarks stay here and are excluded from sync and backups.</p>
    <h3>Audio and browser storage</h3>
    <p class="note">${esc(voiceInfo())}. A network voice may send the words you play to a speech provider. Enable On-device voices only under Settings → Voice to restrict synthesized speech. Microphone takes stay in memory for the current exercise. Sites on the same browser origin share storage. Use a separate browser profile on a shared device.</p>
    <div class="frow"><button class="btn s" data-act="import">Import</button><button class="btn p" data-act="export">Export backup</button></div>`,
    null,{push:true});
}
function voicePackRow(id) {
  const {name,gender}=speakers[id];
  const {available,message,installed,enabled,busy,progress,locked}=voiceState(id);
  const action=(mode,label)=>`<button class="btn s sm" data-act="voicePack" data-voice="${id}" data-do="${mode}"${locked && !busy?' disabled':''}>${label}</button>`;
  const status=!available ? 'This browser cannot run the voice.' : busy ? `Downloading and checking · ${progress}%` :
    message || (installed ? enabled ? (S.native ? 'Ready offline' : 'Enable Course audio first to use this voice') : 'Saved · off' : '');
  return `<div class="row voice-pack" data-voice="${id}"><span>${name} · ${gender==='f'?'Female':'Male'}
    <small role="status">${esc(status)}</small>
    <span class="voice-actions">${!available ? '' : busy ? action('cancel','Cancel') :
      installed ? action('test','Play sample')+action(enabled?'off':'on',enabled?'Turn off':'Turn on')+action('remove','Remove') :
      action('install','Download · '+voiceSize(id))}</span></span></div>`;
}
document.addEventListener('rc-voice',event=>{
  for (const row of document.querySelectorAll('.voice-pack')) {
    const id=row.dataset.voice;
    if (event.detail && event.detail!==id) continue;
    const {busy,progress}=voiceState(id);
    if (busy && row.querySelector('[data-do=cancel]')) row.querySelector('[role=status]').textContent=`Downloading and checking · ${progress}%`;
    else row.outerHTML=voicePackRow(id);
  }
});
export const SECTIONS = () => [
  ['Painting and look', 'palette', () => { const t = currentTheme(); return [
    `<button class="row" data-act="themes"><i class="lead" style="background:url(themes/${t.id}/thumb.webp) center/cover;width:54px;height:40px;border-radius:9px"></i><span>${esc(t.name)}<small>${esc(t.artist)} · ${available().length} works · Browse gallery</small></span>${ic('next')}</button>`,
    act('gaze', 'Just look at it', 'Hide everything and watch the painting move', { icon: 'eye' }), act('art', 'About this painting', 'Look around the canvas and read its story', { icon: 'image' }),
    iconRow(),
    seg('themeRotate', 'Change the painting', rotationLabel() + ' · Heart at least two paintings to shuffle favorites', [['off', 'Never'], ['daily', 'Every day'], ['open', 'Each launch']]),
    `<div class="row col"><span>Preview<small>Typeface, card text size, stress marks and grammar notes below show here at once</small></span><span class="ru" lang="ru" style="font:600 calc(26px * var(--fs)) var(--fr);line-height:1.3">${ruH('Где мой каранда́ш (m.)? — На столе́.')}</span></div>`,
    sel('cardStyle', 'Card material', 'What flashcards are made of', [['theme', 'Chosen by the painting'], ['parchment', 'Parchment'], ['glass', 'Frosted glass'], ['ink', 'Ink black'], ['plain', 'Plain white']]),
    `<div class="row col"><span>Accent color<small>Buttons, highlights and progress</small></span><div class="sws" style="justify-content:flex-start"><button class="${S.accent === 'theme' ? 'on' : ''}" style="background:conic-gradient(#e2b25a,#d24a3a,#4a9be0,#3fb27a,#e2b25a)" data-act="set" data-k="accent" data-v="theme" data-t="swatch" aria-label="From the painting" aria-pressed="${S.accent === 'theme'}"></button>${Object.keys(ACCENTS).map(a => `<button class="${S.accent === a ? 'on' : ''}" style="background:${ACCENTS[a]}" data-act="set" data-k="accent" data-v="${a}" data-t="swatch" aria-label="${a}" aria-pressed="${S.accent === a}"></button>`).join('')}</div></div>`,
    seg('glass', 'Frosted panels', 'Blur the painting behind panels. Heavy costs battery', [[0, 'Off'], [1, 'Light'], [2, 'Heavy']]), rg('scrim', 'Dim the painting behind text'),
    seg('ruFont', 'Russian typeface', '', [['serif', 'Serif'], ['sans', 'Sans'], ['rubik', 'Round'], ['hand', 'Script']]), seg('textSize', 'Card text size', '', [[0, 'S'], [1, 'M'], [2, 'L'], [3, 'XL']]), seg('uiDensity', 'Spacing', '', [['cozy', 'Roomy'], ['compact', 'Compact']]),
    tog('focusMode','Focus mode','Quiet study with a still painting, no reward pop-ups and no interface sounds. Spoken Russian stays on.'), tog('highContrast', 'High contrast', 'Stronger borders and text'), tog('tabLabels', 'Labels under the tab icons'),
    tog('stress', 'Stress marks', 'Mark the stressed vowel in Russian words'), tog('stressTint', 'Color the stressed vowel', 'Adds color on top of the mark'), tog('notes', 'Grammar notes', 'Plurals, cases and other notes in parentheses'), tog('tag', 'Lesson tag on cards'), tog('showState', 'New / learning / review label on cards'),
    seg('flipAnim', 'Card turn', '', [['flip', 'Flip'], ['fade', 'Fade'], ['slide', 'Slide'], ['none', 'Instant']]), tog('stackFx', 'Card stack', 'Show the next cards peeking out behind'),
    tog('homeToday', 'Today’s session on the Study screen', 'Cards, sentences and a text in one sitting'), tog('homeQuests', 'Daily orders on the Study screen'), tog('homeModes', 'Practice modes on the Study screen'), tog('homeTrainers', 'Trainers on the Study screen'), tog('homeWod', 'Word of the day')]; }],
  ['Motion and effects', 'sparkle', () => [
    S.focusMode ? tog('focusMode', 'Focus mode is on', 'It keeps the painting still and turns off the effects below, whatever they say') : '',
    tog('fx', 'Living painting', 'The painting moves: depth, drift, weather and light. Off shows it as a still image'), ...dim(S.fx, [rg('fxIntensity', 'Strength of all effects'),
    seg('fxQuality', 'Rendering quality', 'Auto lowers detail if frames drop', [['auto', 'Auto'], ['low', 'Low'], ['med', 'Medium'], ['high', 'High']]), seg('fxFps', 'Frame rate limit', 'Lower saves battery', [[30, '30'], [60, '60'], [120, '120']]),
    tog('fxDrift', 'Slow drift', 'The view wanders across the canvas'), tog('fxParallax', 'Depth parallax', 'Near and far parts of the painting slide apart as you touch the screen'), tog('fxTilt', 'Tilt to look around', 'Uses the motion sensor; the phone will ask once'),
    tog('fxParticles', 'Particles', 'Embers, snow, dust, leaves, fireflies, stars'), rg('fxDensity', 'How many particles'), tog('fxWarp', 'Heat shimmer and water', 'Fire bends the air, water ripples'), tog('fxLight', 'Light', 'Candle flicker, glowing lava, lightning, sun rays'), tog('fxFog', 'Drifting fog and smoke'), tog('fxGrain', 'Film grain'), tog('fxVignette', 'Dark corners')]),
    tog('fxTouch', 'Ripples where you tap'), tog('fxTrail', 'Sparks under your finger'), tog('fxReact', 'The painting reacts to answers', 'Brightens when you are right, dims when you miss; the screen edge flashes'), tog('fxSessionBg', 'Painting behind study sessions', 'Off gives a plain background for focus'),
    tog('fxCardTilt', '3D card tilt while swiping'), tog('fxButtons', 'Button sheen and ripples'), tog('fxTransitions', 'Screen transitions'), tog('fxShake', 'Shake on a wrong answer'), tog('confetti', 'Confetti'), tog('reduceMotion', 'Reduce motion', 'Stops nearly all movement at once')]],
  ['Studying', 'cards', () => [
    sel('cur', 'My current lesson', 'Texts, Today’s sentences and passage, the cram button and the case trainer follow it. New words come from your deck (Study, Your deck)', ALL_LESSONS().filter(n => !isCustom(n)).map(n => [n, lessonLabel(n) + ' · ' + lessonName(n)])),
    seg('dir', 'Show first', '', [['ru', 'Russian'], ['en', 'English'], ['mix', 'Mixed']]), seg('sessionSize', 'Cards per session', '', [[10, '10'], [20, '20'], [30, '30'], [50, '50'], [0, 'All']]),
    sel('order', 'Practice order', 'Flashcards, Learn, Write and the other practice modes. Review keeps its own order (Scheduling)', [['shuffle', 'Shuffled'], ['book', 'Textbook order'], ['hard', 'Hardest first'], ['due', 'Due first'], ['weak', 'Weakest recall first']]),
    tog('revealFirst', 'Turn the card before answering', 'The answer buttons appear once the card is turned'), tog('typeInReview', 'Type the answer on flashcards', 'Write it before the card turns; your answer is checked and a grade is suggested'), tog('fourBtn', 'Four grade buttons', 'Again, Hard, Good, Easy. Off gives Not yet and Got it, the same two answers as the swipes'), tog('showIvl', 'Next review time on buttons'),
    tog('swipe', 'Swipe the card to answer', 'Right if you knew it, left if you did not'), tog('cardExtras', 'More on the back of the card', 'Off: one language a side. On: the answer side also repeats the word and adds gender, an example sentence and links to verb forms'), ...dim(S.fourBtn, [tog('swipeVert', 'Swipe up and down too', S.fourBtn ? 'Up for Easy, down for Hard. Long answers scroll instead' : 'Needs four grade buttons (Easy and Hard)')]), tog('tapFlip', 'Tap the card to turn it over', 'Off shows a Show answer button instead'), tog('introNew', 'Introduce new words first', 'A new word is shown with its meaning, example and audio before you are asked for it'), tog('requeue', 'Repeat missed cards', 'A missed card comes back later in the session'),
    tog('autoAdv', 'Auto-advance when correct'), ...dim(S.autoAdv, [rg('advMs', 'Auto-advance delay')]), tog('undo', 'Back button', 'Returns to the previous card so that you can answer it again'), tog('confirmQuit', 'Ask before ending a session', 'Also when every card has been answered; with cards left it always asks'), tog('keys', 'Keyboard shortcuts', 'Space flips, arrows answer, U or Backspace goes back, S star, P play'),
    seg('nounPictures', 'Vocabulary pictures', 'Illustrations for selected concrete nouns on flashcards. Phrases stay text only.', [['off', 'Off'], ['back', 'Answer only'], ['both', 'Both sides']]),
    tog('showExample', 'Example sentence on the answer side'), tog('showTimer', 'Timer on each card'), st('answerLimit', 'Reveal the answer after', 'The card turns if you have not answered by then'), st('timebox', 'Time box', 'The session ends after this many minutes'), tog('bury', 'One new verb form a day per verb', 'Keeps the six forms of a verb from arriving together')]],
  ['Scheduling', 'calendar', () => [
    tog('srs', 'Spaced repetition', 'Each card returns at growing intervals. Off makes Review a plain known / not-known deck'), seg('algo', 'Scheduler', 'FSRS estimates how well you remember each card and times its next review from that; SM-2 is the older rule of fixed multipliers', [['fsrs', 'FSRS'], ['sm2', 'SM-2']]),
    fsrs() ? rg('retention', 'Target recall') : '', fsrs() ? info('What target recall means', 'Cards are shown when your chance of remembering falls to this level. Higher means more reviews; 90% is a good balance.') : '',
    ...dim(S.srs, [st('newPerDay', 'New cards per day'), st('revPerDay', 'Maximum reviews per day'), seg('newOrder', 'New card order', '', [['book', 'Textbook'], ['random', 'Random']]), seg('mixNew', 'New cards and reviews', '', [['mixed', 'Mixed'], ['newFirst', 'New first'], ['revFirst', 'Reviews first']]),
    sel('revOrder', 'Review order', '', [['due', 'Most overdue first'], ['random', 'Random'], ['hard', 'Hardest first']]),
    `<div class="row col"><span>Learning steps (minutes)<small>Minutes between the first showings of a new card, such as 1 10, before it becomes a review card</small></span><input class="inp" id="t-steps" data-k="steps" value="${esc(S.steps)}" aria-label="Learning steps"></div>`,
    `<div class="row col"><span>Relearning steps (minutes)<small>Minutes between showings after you forget a card</small></span><input class="inp" id="t-relearnSteps" data-k="relearnSteps" value="${esc(S.relearnSteps)}" aria-label="Relearning steps"></div>`,
    sel('maxIvl', 'Longest interval', '', [[30, '1 month'], [90, '3 months'], [180, '6 months'], [365, '1 year'], [730, '2 years'], [1825, '5 years'], [36500, 'No limit']]), tog('fuzz', 'Spread reviews', 'Shifts intervals a little so cards learned together do not all return on one day'),
    fsrs() ? '' : st('gradIvl', 'Graduating interval', 'First gap after learning'), fsrs() ? '' : st('easyIvl', 'Easy interval', 'Gap when a new card is Easy'), fsrs() ? '' : st('startEase', 'Starting ease', 'How fast the gaps of a new card grow'), fsrs() ? '' : st('easyBonus', 'Easy bonus', 'Extra gap after Easy'), fsrs() ? '' : st('hardMult', 'Hard interval', 'The next gap after Hard, against the last one'), fsrs() ? '' : st('lapseMult', 'Interval kept after a lapse'),
    st('ivlMod', 'Interval modifier', 'Over 100% spreads reviews further apart'), st('leechN', 'Difficult after', 'Times forgotten before a card is marked difficult. The Cards tab lists them under Difficult'), seg('leechAct', 'When a card becomes difficult', '', [['tag', 'Mark it'], ['suspend', 'Suspend it']]), st('matureIvl', 'Long interval from', 'Days between reviews. The longest interval setting sets the upper limit.')]),
    tog('practiceSrs', 'Practice counts toward scheduling', 'Answers in practice modes update due dates'), act('priorCheck', 'Check earlier lessons', 'Try up to five words before deciding what you already know. Counts as practice and leaves all review dates alone.'),
    act('markBefore', 'I already know earlier lessons', 'Marks the words of lessons before your current one as known, with reviews spread over the coming weeks', { icon: 'check', confirm: 'the earlier lessons are marked as known' })]],
  ['Typing', 'keyboard', () => [
    seg('typeDir', 'Type in', 'Follow deck types the side that “Show first” leaves for the back', [['en', 'Russian'], ['ru', 'English'], ['follow', 'Follow deck']]), tog('kbd', 'On-screen Russian keyboard', 'Built-in Cyrillic keys instead of the device keyboard'), tog('yoEqual', 'Accept е for ё'), tog('ignoreCase', 'Ignore capital letters'), tog('ignorePunct', 'Ignore punctuation'),
    seg('typo', 'Forgive small typos', 'Practice only. Class tests and form drills never forgive typos.', [['off', 'Off'], ['en', 'English only'], ['all', 'Everywhere']]), tog('hints', 'Hint button', 'Reveals one letter at a time')]],
  ['Quizzes and trainers', 'puzzle', () => [
    seg('mcN', 'Choices per question', '', [[3, '3'], [4, '4'], [5, '5'], [6, '6']]), tog('mcSame', 'Wrong choices from the same lesson'), seg('listenBy', 'Listen mode answer', '', [['choose', 'Choose'], ['type', 'Type']]), seg('matchPairs', 'Match pairs per board', '', [[4, '4'], [6, '6'], [8, '8'], [10, '10']]),
    seg('blitzSec', 'Blitz length', '', [[30, '30 s'], [60, '60 s'], [90, '90 s'], [120, '2 min']]), seg('drillN', 'Questions per trainer round', '', [[10, '10'], [15, '15'], [25, '25'], [40, '40']]),
    seg('caseMode', 'Form trainers: answer by', 'Cases, agreement and past tense', [['choose', 'Choosing'], ['type', 'Typing']]), seg('caseSet', 'Cases to drill', 'For cases and agreement. Up to my lesson follows the order your course teaches them', [['auto', 'Up to my lesson'], ['all', 'All of them']]),
    sel('numKind', 'Number trainer', '', numKinds), sel('numMax', 'Largest number', '', [[20, '20'], [100, '100'], [1000, '1,000'], [10000, '10,000'], [1000000, '1,000,000']])]],
  ['Class test', 'clip', () => [
    info('How the class test works', 'Check sound or choose a written paper before the timer starts. Spelling counts in both languages. Submit or finish at the time limit to get a score. Leaving early keeps practice only.', 'clip'),
    tog('testRuEn', 'Russian → English', 'Read the Russian, write the meaning'), tog('testEnRu', 'English → Russian', 'Write the Russian yourself'), tog('testListen', 'Listening', 'Hear the Russian, write the meaning'), tog('testMC', 'Multiple choice'), tog('testTF', 'True or false'),
    seg('testN', 'Questions', '', [[10, '10'], [20, '20'], [30, '30'], [50, '50'], [100, '100']]), st('testLimit', 'Time limit', 'For the whole test')]],
  ['Texts', 'text', () => [info('Sentences, reading, listening, a mock exam', 'The Texts tab drills whole sentences, reading and listening. It keeps its own progress, apart from the cards.', 'text'), ...labRows()]],
  ['Sound', 'music', () => [
    info('Playing alongside Spotify', 'Course words, sentences, Denis and effects mix with music where supported. Silent mode may mute study sounds. Your device controls microphone access and system speech.', 'music'),
    tog('musicMode', 'Music mode', 'Optional quiet setting. Mute effects, soundscapes and automatic speech. Speaker buttons and listening exercises still work.'),
    S.focusMode ? tog('focusMode', 'Focus mode is on', 'It mutes interface sounds. Speaker buttons still work.') : '', tog('sfx', 'Sound', S.musicMode ? 'Muted by Music mode' : 'Interface sounds below. Speech is under Voice'), ...dim(S.sfx && !S.musicMode, [rg('vol', 'Effects volume'), sel('soundPack', 'Sound pack', 'Each painting has its own; pick one to keep it everywhere', [['theme', 'Follow the painting'], ...SOUND_PACKS]), act('testSounds', 'Play the sounds', 'Runs through taps, answers and fanfares', { icon: 'play' }),
    tog('sfxUi', 'Buttons, switches and tabs'), tog('sfxAnswer', 'Answers and card turns'), tog('sfxKeys', 'Typing clicks'), tog('sfxCeleb', 'Fanfares', 'Combos, goals, promotions'), tog('reverb', 'Room echo'),
    tog('ambience', 'Ambient soundscape', 'Fire, wind, sea, birdsong or a storm under the painting')]), ...dim(S.sfx && !S.musicMode && S.ambience, [sel('ambKind', 'Soundscape', '', AMBIENCES), rg('ambVol', 'Soundscape volume')]),
    tog('haptics', 'Haptic taps', 'A small tick under your finger')]],
  ['Voice', 'speaker', () => { const vs = ruVoices(); return [
    `<div class="row"><span>Offline Russian voices<small>Download on Wi-Fi for listening, News and pasted text. Each News story keeps one narrator. Other sentences pick a random enabled voice, matching он or она when possible. Replays keep the same voice.</small>
      <small>The first download includes a shared speech engine. Starting a new voice can take a few seconds.</small></span></div>`,
    ...voiceIds.map(voicePackRow),
    tog('localVoiceOnly', 'On-device voices only', esc(voiceInfo()) + '. Network voices may send spoken text to their provider. Recordings still work.'),
    tog('tts', 'Pronunciation', S.musicMode ? 'Music mode pauses automatic speech. Tap a speaker to listen.' : 'Speaker buttons read Russian aloud. Trainers still say the answer after each question'), ...dim(S.tts, [tog('native', 'Course audio first', 'Use recordings, sentence clips and enabled offline voices. Turn off for device speech, which may interrupt music.'), tog('autoSpeak', 'Speak Russian automatically', S.musicMode ? 'Paused by Music mode' : 'Whenever the Russian side appears'),
    rg('rate', 'Sentence and voice speed'), `<div class="row"><span>Device voice<small>${vs.length ? vs.length + ' Russian voice' + (vs.length > 1 ? 's' : '') + ' available' : 'No Russian voice found. Add one in Settings → Accessibility → Spoken Content → Voices'}</small></span><select class="inp" id="s-voice" data-k="voice" aria-label="Voice"><option value="">Automatic</option>${vs.map(v => `<option value="${esc(v.name)}"${S.voice === v.name ? ' selected' : ''}>${esc(v.name)}${v.localService?' · on device':' · may use network'}</option>`).join('')}</select></div>`,
    act('testVoice', 'Test device voice', 'Says «Здра́вствуйте! Как дела́?»', { icon: 'play' })]), act('audioCredits', 'Who recorded the words', 'Speakers and licenses', { icon: 'mic' })]; }],
  ['Motivation', 'trophy', () => [
    st('goal', 'Daily goal', 'Answers per day, Texts included. A study day ends at 4 am'), tog('streakGoalOnly', 'Streak needs the full goal', 'Off counts any day you study'), tog('freeze', 'Streak freezes', 'You start with one and earn one every 7 days, up to 2 held. Missed days are covered only when you hold a freeze for each of them; otherwise the streak starts again'), tog('quests', 'Daily orders', 'Three small missions a day for bonus XP'),
    tog('xp', 'XP and ranks', 'Earn promotions from рядовой to маршал'), tog('combo', 'Combo counter'), tog('celeb', 'Celebration screens', 'Streak, goal and promotion pop-ups'), act('reminder', 'Daily reminder', 'Adds a repeating event to your Calendar, which reminds you even when this app is closed', { icon: 'bell' })]],
  ['Hands-free', 'auto', () => [st('hfFront', 'Pause before the answer'), st('hfBack', 'Pause on the answer'), st('hfRepeat', 'Say each Russian word'), tog('hfEn', 'Read the English aloud too'), tog('hfLoop', 'Loop the deck'), tog('hfControls', 'Use headset controls for practice', S.musicMode ? 'Paused by Music mode' : 'Leave off to keep playback controls with your music app.')]],
  ['Offline and data', 'cloud', () => [
    mediaSettings(lessonLabel(S.cur)),
    info('Saved on this device', (S.lastBackup ? 'Last backup ' + day(S.lastBackup) : 'No backup yet') + '. Study data stays here unless you export or sync it. Save a backup before removing the app or clearing browser data.', 'shield'),
    act('dataRecovery', 'Privacy and recovery', restoreNote(), { icon:'shield' }),
    act('syncDevices', 'Sync devices', 'Merge encrypted progress through a secret GitHub Gist · ' + syncAgo(), {icon:'swap'}),
    act('export', 'Export a backup', 'Unencrypted JSON · includes notes, personal cards and review history', { icon: 'upload' }), act('import', 'Import a backup', '', { icon: 'download' }), st('backupDays', 'Remind me to back up every'),
    act('exportDeck', 'Export the current deck as text', 'Tab-separated, ready for Anki or Quizlet', { icon: 'copy' }), act('addCard', 'Add my own cards', 'One at a time, pasted, or from a file', { icon: 'plus' }),
    act('resetDeck', 'Reset progress for the current deck', 'Erases the schedules of the ' + plural(deckCards().length, 'card') + ' in your deck. Other lessons keep theirs', { danger: 1, confirm: 'their schedules are erased' }),
    act('resetAll', 'Reset all progress', 'Erases every card schedule, the review history, XP, streak, achievements and Texts progress. Export a backup first', { danger: 1, confirm: 1 }),
    act('resetSet', 'Restore default settings', 'Every setting goes back to how it came. Your deck, current lesson and test dates stay', { danger: 1, confirm: 'all settings go back to how they came' })]],
];
let SQ = '';
// Words people search for that a setting's own text does not use, by the row's data-k or data-act.
const KW = { ruFont: 'font letters', textSize: 'font size bigger larger smaller zoom', uiDensity: 'compact padding', flipAnim: 'animation', fxTransitions: 'animation', reduceMotion: 'animation motion still', fxShake: 'animation', stackFx: 'animation',
  haptics: 'vibrate vibration buzz', reminder: 'notification notifications notify alarm', resetAll: 'delete erase wipe clear start over', resetDeck: 'delete erase wipe clear', resetSet: 'reset defaults factory', markBefore: 'known skip', themes: 'theme wallpaper background', themeRotate: 'theme wallpaper background',
  art: 'theme', gaze: 'theme', glass: 'blur', scrim: 'brightness dark darker readable', highContrast: 'readable', accent: 'colour color', musicMode: 'audio spotify podcast music silent switch mute', sfx: 'audio mute', vol: 'audio loud', soundPack: 'audio', testSounds: 'audio', tts: 'audio speech tts', native: 'tts native speaker recordings audio spotify', autoSpeak: 'audio autoplay tts', rate: 'tts speech slow',
  voice: 'tts speech', hfControls: 'remote bluetooth lock screen', ambience: 'audio music', ambKind: 'audio music', fx: 'animation effects battery', fxFps: 'battery', fxQuality: 'battery', srs: 'anki', algo: 'anki', focusMode: 'distraction quiet', export: 'save download', import: 'restore load', syncDevices: 'cloud icloud', xp: 'points level', dir: 'direction side', revealFirst: 'flip show answer', tapFlip: 'flip' };
const WSTART = w => new RegExp('(^|[^\\p{L}\\p{N}])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (w.length < 3 ? '(?![\\p{L}\\p{N}])' : ''), 'iu');
// How well a row answers the words typed: each word must start a word of the row, its keywords or its section; the row's own name counts most. 0 is no match.
export function rowScore(row, section, ws) {
  const text = r => r.replace(/<[^>]+>/g, ' '), name = text(row.replace(/<small[^>]*>[\s\S]*?<\/small>/g, ' ').replace(/<(?:div|select) class="(?:seg|sws)[\s\S]*$|<select[\s\S]*$/, '')), all = text(row), key = (/data-k="([^"]+)"/.exec(row) || /data-act="([^"]+)"/.exec(row) || [])[1], kw = (KW[key] || '') + ' ' + section;
  let sc = 0; for (const w of ws) { const rx = WSTART(w); if (rx.test(name)) sc += 3; else if (rx.test(kw)) sc += 2; else if (rx.test(all)) sc += 1; else return 0; }
  return sc;
}
const filt = (rows, q, section) => { const ws = q.split(/\s+/).filter(Boolean); return rows.map(r => [r, rowScore(r, section, ws)]).filter(x => x[1]).sort((a, b) => b[1] - a[1]); };
// One line under each section's name on the Settings screen.
const SUMMARY = [
  () => currentTheme().name + ' · ' + available().length + ' paintings',
  () => S.fx ? 'Living painting on · strength ' + Math.round(S.fxIntensity * 100) + '%' : 'Still image',
  () => 'Lesson ' + lessonLabel(S.cur) + ' · ' + (S.sessionSize || 'all') + ' cards a session',
  () => !S.srs ? 'Off' : (S.algo === 'fsrs' ? 'FSRS · ' + Math.round(S.retention * 100) + '% recall' : 'SM-2') + ' · ' + S.newPerDay + ' new a day',
  () => (S.kbd ? 'Built-in Russian keyboard' : 'Device keyboard') + ' · typos ' + (S.typo === 'off' ? 'not forgiven' : 'forgiven'),
  () => S.mcN + ' choices · ' + S.drillN + ' questions a round',
  () => [S.testRuEn && 'RU → EN', S.testEnRu && 'EN → RU', S.testListen && 'listening', S.testMC && 'choice', S.testTF && 'true/false'].filter(Boolean).join(', ') + ' · ' + S.testN + ' questions',
  () => (S.labInput === 'type' ? 'Typing' : S.labInput === 'mix' ? 'Choosing and typing' : S.labInput === 'adaptive' ? 'Adaptive, six levels' : 'Choosing') + ' · ' + S.labN + ' sentences a round',
  () => S.musicMode ? 'Music mode · sounds on request' : S.sfx ? 'On · ' + Math.round(S.vol * 100) + '%' + (S.ambience ? ' · soundscape on' : '') : 'Off',
  () => (S.native ? 'Course audio first' : 'Device voice only') + (S.autoSpeak && !S.musicMode ? ' · speaks automatically' : ''),
  () => S.goal + ' answers a day' + (S.quests ? ' · daily orders' : ''),
  () => S.hfFront + ' s, then ' + S.hfBack + ' s' + (S.hfLoop ? ' · looping' : ''),
  () => S.lastBackup ? 'Last backup ' + day(S.lastBackup) : 'No backup yet',
];
const ABOUT = () => `<div class="panel"><p style="font-size:15px;line-height:1.55"><b>Today</b> is a plan for the time you have. Choose the current lesson, test prep or mixed practice. Due reviews come first. Stop and resume during the study day.
<br><br><b>On a card</b>, tap to turn it over. Swipe right if you knew the answer or left if you need another look. Back lets you answer the previous card again.
<br><br><b>Course</b> has lists, examples, speaking practice and class tests. Open a card’s Source section to add page references from your textbook.
<br><br><b>Offline and data</b> shows what is saved. The course downloads automatically. Choose which recordings and paintings to save, then tap Save or resume. Export a backup before clearing browser data or changing devices.</p>
  <p class="note">Vocabulary follows the word lists of the DLI Russian Basic Course, lessons 1–38 and the thematic units. Declension and conjugation tables, many stress marks, some word glosses and the Dictionary’s word list are adapted from <a href="https://en.openrussian.org" target="_blank" rel="noopener" style="color:var(--acc)">OpenRussian.org</a> (OpenRussian contributors, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener" style="color:var(--acc)">CC BY-SA 4.0</a>). They were selected, corrected and reformatted for this app, and the adapted data is shared under the same license. Recordings come from Wikimedia Commons, most of them from the Shtooka Project and the rest from volunteers, many through Lingua Libre (CC BY, CC BY-SA, CC0 and public domain; see Voice, Who recorded the words). This is a personal study aid; DLI did not make or endorse it. Artwork sources and licenses are listed in the gallery credits in the repository. Fonts: Alegreya, Alegreya Sans, Inter, Rubik and Caveat (SIL Open Font License; the text is in fonts/OFL.txt). Version ${esc(window.__VER || 'dev')}.</p></div>`;
function body() {
  const secs = SECTIONS(), q = SQ.trim().toLowerCase();
  // Sections with the best match first, and in each the rows whose own name matches before those that only mention the words.
  if (q) return secs.map(g => { const rows = filt(g[2]().filter(Boolean), q, g[0]); return [rows.length ? rows[0][1] : 0, rows.length ? `<h2 class="sec"><span>${g[0]}</span></h2><div class="grp">${rows.map(x => x[0]).join('')}</div>` : '']; }).filter(x => x[0]).sort((a, b) => b[0] - a[0]).map(x => x[1]).join('') || '<div class="empty"><h2>No setting matches</h2><p>Try another word.</p></div>';
  return `<div class="grp">${secs.map((g, i) => `<button class="row" data-act="setSec" data-i="${i}"><i class="lead">${ic(g[1])}</i><span>${g[0]}<small>${esc(SUMMARY[i] ? SUMMARY[i]() : '')}</small></span>${ic('next')}</button>`).join('')}</div><h2 class="sec"><span>About</span></h2>${ABOUT()}${errRow()}`;
}
// The error log (main.js keeps it): shown only when something went wrong.
const errRow = () => { let n = 0; try { n = JSON.parse(localStorage.getItem('rc-errors') || '[]').length; } catch (e) { } return n ? `<div class="grp" style="margin-top:12px">${act('errLog', 'Error log', plural(n, 'problem') + ' noted on this phone; copy them for a bug report', { icon: 'info' })}</div>` : ''; };
export function renderSettings() {
  $('#v-set').innerHTML = `<div class="top"><h1 class="ru">Settings<small>Everything is saved as you change it</small></h1></div>
  <div class="search" style="margin-bottom:14px">${ic('search')}<input class="inp" id="setq" type="search" placeholder="Search every setting" value="${esc(SQ)}" autocomplete="off" autocorrect="off" spellcheck="false"></div><div id="setbody">${body()}</div>`;
}
export function settingsSearch(v) { SQ = v; const b = $('#setbody'); if (b) { b.innerHTML = body(); if ($('#offl', b)) offlineRow(); } }      // the offline row fills itself in
const secHtml = i => SECTIONS()[i][2]().filter(Boolean).join('');
export function sectionSheet(i) { const g = SECTIONS()[i]; if (!g) return; sheet(`${sheetHead(g[0], 'Done')}<div class="grp" id="secbody" data-i="${i}">${secHtml(i)}</div>`, () => { if ($('#setbody') && !SQ) $('#setbody').innerHTML = body(); }); }
// Rebuild the open section in place (some switches add or remove rows).
export function refreshSection() { const b = $('#secbody'); if (!b) return false; const sp = $('#sp'), y = sp.scrollTop; b.innerHTML = secHtml(+b.dataset.i); sp.scrollTop = y; return true; }
// One name per speaker: the Commons pages spell the Shtooka Project four ways (one of them just "[1]") and one speaker two ways.
export const speakerName = c => /shtooka/i.test(c.by || '') || (/^\[\d+\]$/.test(c.by || '') && /2\.0 fr/.test(c.lic || '')) ? 'Shtooka Project' : /^(?:Aleksey )?Pogrebnoj-Alexandroff$/.test(c.by || '') ? 'Aleksey Pogrebnoj-Alexandroff' : c.by || 'Unknown speaker';
export function credits() {
  const m = new Map(); for (const c of AUDIO.credits || []) { const k = speakerName(c) + '|' + (c.lic || ''), o = m.get(k); if (o) o.n += c.n; else m.set(k, { by: speakerName(c), lic: c.lic || '', url: c.url || '', n: c.n }); }
  return [...m.values()].sort((a, b) => b.n - a.n);
}
const LNK = 'target="_blank" rel="noopener" style="color:var(--acc)"';
export function creditsSheet() {
  const cs = credits(), sh = cs.filter(c => c.by === 'Shtooka Project').reduce((a, c) => a + c.n, 0), all = cs.reduce((a, c) => a + c.n, 0);
  sheet(`${sheetHead('Recordings')}<p class="note" style="margin-bottom:16px">Flashcards use native recordings first. Additional flashcard pronunciations, course sentences and English meanings use synthetic speech generated with Piper (Denis, Dmitri and Joe). These clips are separate from the speaker credits below. Try in Russian also has 47 recordings from Tatoeba. Each cue lists its speaker, contributor and license under Recording credits.</p><p class="note" style="margin:-6px 4px 12px">${fmtN(audioCount())} Russian words in this app have a recording from Wikimedia Commons. ${sh ? fmtN(sh) + ' of the ' + fmtN(all) + ' come from the Shtooka Project; the others were recorded by the volunteers below, many through Lingua Libre.' : 'They were recorded by the volunteers below, many through Lingua Libre.'} We trim, level and convert each word to MP3. Some clips also have noise reduction. Each recording keeps its original license.</p><div class="grp">${cs.map(c => `<div class="row"><span>${esc(c.by)}<small>${c.url && /^https?:/.test(c.url) ? `<a href="${esc(c.url)}" ${LNK}>${esc(c.lic)}</a>` : esc(c.lic)} · ${plural(c.n, 'recording')}</small></span></div>`).join('') || '<div class="row"><span>No recordings are bundled yet.</span></div>'}</div><p class="note">Every file, its Commons page, its speaker and its license: <a href="audio/SOURCES.txt" ${LNK}>audio/SOURCES.txt</a>. Source: <a href="https://commons.wikimedia.org" ${LNK}>commons.wikimedia.org</a>. Files were trimmed, levelled and converted to MP3.</p>`, null, { push: true });
}
