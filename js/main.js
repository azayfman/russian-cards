import { NEWS_ACT, bootNews, renderNews, leaveNews, newsBack } from './news.js';
import { KEYBOARD_ACT } from './keyboard.js';
import { TRIAL_ACT } from './trial.js';
import { REPLY_ACT } from './production.js';
import { soundCheck, playPrompt, omitAudio, warmAnswers } from './session.js';
// Start-up and every tap handler.
import { $, $$, esc, ic, ruH, clamp, rnd, shuffle, dkey, calendarKey, DAYMS, dstart, plain, fmtN, plural, norm, headword } from './util.js';
import { ST, S, META, setExamDate, DEF, save, flush, setS, logDay, resetSettings, restoreNewer, storageFailing, storageUse, persist, persisted, MIRROR } from './store.js';
import { parseBackup, mergeInto, checkRestore, savedProgress, describe, describeHere, hasProgress, fullState, keepUndo, readUndo, undoLast, resetAllProgress } from './backup.js';
import { D, CARDS, byL, loadData, courseFiles, lessonAudio, loadAudioIndex, loadReadings, deckCards, LESSONS, ALL_LESSONS, REV, lessonLabel, lessonName, customDecks, isCustom, CUSTOM0, hasVocab, sayOf, addCustom, removeCustom, loadDict, DICT } from './data.js';
import { stat, markKnown, resetCards, patchCard, reschedule, customQueue, reviewQueue, weakFirst, lessonQueue } from './srs.js';
import { sfx, hap, speak, playbackSerial, stopSpeak, ambience, noRuVoice, hasWordAudio } from './audio.js';
import { useFreezes, streak, celebQ, checkAch } from './game.js';
import { SES, MODES, hooks, startSession, closeSession, quitSession, finish, flipCard, scrollCard, gradeCard, undo, pick, checkWrite, hint, kbPress, matchTap, blitzAns, testTF, sesMenu, showCeleb, showCur, updStressBtn, afterAnswer, announce, sbody, typeCheck, introNext, undoCore } from './session.js';
import { DRILLS, prepDrill, prepSentences, stressTap, tileTap, tileBack, genderPick, buildTap, buildBack, recToggle, recPlay, speakGrade } from './drills.js';
import { ROOT, sheet, sheetUpdate, bulkCards, closeSheet, closeSheets, sheetOpen, dropSheetHandler, modal, closeModal, toast, confirmTap, applyTheme, applySettings, currentTheme, setTilt, noMotion, sheetHead, confetti, tog, seg } from './ui.js';
import { TAB, setTab, VIEWS, refreshView, renderHome, renderCourse, lessonHub, openDeck, deckUpd, customSheet, wodState, phraseSheet, ordersSheet, trainersSheet } from './views.js';
import { BR, renderCards, brRows, openCard, addCardSheet, newCustom, editCustom, deleteCustom, importRows, bulkSheet, deckChoice, FLAGS, filterSheet, filterUpd } from './browse.js';
import { renderStats } from './stats.js';
import { installVoice, cancelVoiceDownload, setVoiceMode } from './neural.js';
import { renderSettings, settingsSearch, SPEC, creditsSheet, sectionSheet, refreshSection, SECTIONS, recoverySheet } from './settings.js';
import { grammarSheet, grammarIndex, refSheet } from './grammar.js';
import { THEMES, setAvail } from './themes.js';
import { pickTheme, rotationPool } from './paintings.js';
import { themeSheet, artSheet, markActiveTheme, GALLERY_ACT } from './gallery.js';
import { initFx, startEffects, enableTilt } from './fx.js';
import { offlineStatus, downloadAll, registerSW, standalone, savedPaintings, reloading, wantMedia, mediaContext, mediaChanged } from './offline.js';
import { offlineRow, ROOM } from './offline-ui.js';
import { LAB_ACT, renderLab, labHooks, labOnSet, labBusy, textsReady } from './lab.js';
import { ICON_ACT, iconApply, iconExport, iconImport, iconClear, iconRestore } from './appicon.js';
import { syncSheet, syncing } from './sync.js';
import { ownsWriter, deferHandoff } from './writer.js';
import { openSearch } from './search.js';
import { CONTRAST_ACT } from './contrast.js';
import { COACH_ACT } from './coach.js';
import { mergeStages } from './adaptive.js';
import { evidence } from './learning.js';
import { TODAY_ACT, todayHooks } from './today.js';
import { remaining } from './checkpoint.js';
import { stepTxt, isDocked, cancelPending, currentAction, whileLoading } from './ui.js';
import { examCards } from './views.js';
import { OR_ACT, orBoot, orExport, orImport, orReset } from './orus.js';
import { GUIDE_ACT, guideHooks, guideBusy } from './guide.js';
import { TR_ACT, trHooks, trBusy, trExport, trImport, translationReady } from './translate.js';

// What went wrong, kept on this phone (the installed app has no console): the last 20 errors, under Settings, About, to copy.
const ERRK = 'rc-errors';
function noteError(msg, where) { try { const a = JSON.parse(localStorage.getItem(ERRK) || '[]'); a.push([Date.now(), String(msg || '').slice(0, 400), String(where || '').slice(0, 120), window.__VER || '']); localStorage.setItem(ERRK, JSON.stringify(a.slice(-20))); } catch (e) { } }
window.addEventListener('error', e => noteError((e.error && e.error.stack) || e.message, String(e.filename || '').split('/').pop() + ':' + (e.lineno || '')));
window.addEventListener('unhandledrejection', e => { const r = e.reason; noteError(r && (r.stack || r.message) || r, 'promise'); });
const errText = () => { try { return JSON.parse(localStorage.getItem(ERRK) || '[]').map(x => new Date(x[0]).toLocaleString() + ' · ' + (x[3] || 'dev') + ' · ' + x[2] + '\n' + x[1]).join('\n\n'); } catch (e) { return ''; } };
VIEWS.cards = renderCards; VIEWS.stats = renderStats; VIEWS.set = renderSettings; VIEWS.lab = renderLab; VIEWS.news = renderNews;
labHooks.refresh = refreshView; labHooks.tab = () => TAB;
trHooks.refresh = refreshView; trHooks.tab = () => TAB;
hooks.refresh = refreshView; hooks.openCard = openCard; hooks.openDeck = openDeck;
// Run the same session again: the same cards (rebuilt when the session knows how), freshly shuffled for the quiz modes.
// Restarting half-way keeps the same cards; Again after the end draws afresh.
// A restart part-way through a Today step stays part of it, with the cards of the step still unanswered; Again after the end leaves it.
function rerun(s) { const m = s.mode, {today, ...o} = s.opts || {}, left = !s.fin && today ? (remaining(today) || []).map(id => CARDS[id]).filter(Boolean) : null; if (left) o.today = today; const src = left && left.length ? left : o.src ? o.src() : s.src || (!s.fin && m !== 'review' && !MODES[m].noCards ? s.q0 : null); closeSession(); return startMode(m, src ? (['cards', 'review', 'test', 'auto'].includes(m) ? src : shuffle(src)) : null, o); }
hooks.restart = () => { const s = SES; if (s) rerun(s); };
// The few settings that matter to the mode in progress, offered in the session's own menu.
const MODE_KEYS = { numbers: ['numKind', 'numMax', 'drillN'], cases: ['caseMode', 'caseSet', 'drillN'], agree: ['caseMode', 'caseSet', 'drillN'], past: ['caseMode', 'drillN'], match: ['matchPairs'], blitz: ['blitzSec'], learn: ['mcN', 'mcSame'], listen: ['listenBy', 'mcN'], write: ['typeDir', 'kbd'], test: ['testN'], stress: ['drillN'], spell: ['drillN', 'kbd'], gender: ['drillN'], pairs: ['drillN'], cloze: ['drillN'], build: ['drillN'], dictation: ['drillN', 'rate'], speak: ['drillN'], alphabet: ['drillN'], script: ['mcN', 'drillN'], auto: ['hfFront', 'hfBack', 'hfRepeat', 'hfEn', 'hfLoop'], review: ['typeInReview', 'revealFirst', 'fourBtn'], cards: ['typeInReview', 'revealFirst', 'fourBtn'] };
hooks.modeOptions = mode => { const keys = mode === 'numbers' && ['time', 'clock', 'date', 'age', 'year', 'phone'].includes(S.numKind) ? MODE_KEYS[mode].filter(k => k !== 'numMax') : MODE_KEYS[mode]; if (!keys) return ''; const all = SECTIONS().flatMap(g => g[2]().filter(Boolean)); return keys.map(k => all.find(r => r.includes(`data-k="${k}"`)) || '').join(''); };
const RESTART_KEYS = new Set(['numKind', 'numMax', 'drillN', 'caseMode', 'caseSet', 'matchPairs', 'blitzSec', 'mcN', 'mcSame', 'listenBy', 'typeDir', 'kbd', 'testN', 'typeInReview', 'revealFirst', 'fourBtn']);
const TABS = ['home', 'course', 'lab', 'news', 'cards', 'stats', 'set'];
// Each tab keeps its place: coming back to a long list (Cards, Course) lands where it was left. A tap on the open tab goes to the top.
const TABY = {};
function showTab(v) {
  if (TAB === 'news' && v !== TAB) leaveNews();
  if (TAB && TAB !== v) TABY[TAB] = window.scrollY;
  if (TAB !== v && isDocked()) closeSheets();      // the card pane belongs to the Cards screen (wide.css)
  if (document.documentElement.dataset) document.documentElement.dataset.tab = v;
  setTab(v);
  for (const k of TABS) $('#v-' + k).hidden = k !== v;
  $$('#tabs button').forEach(b => {
    const selected = b.dataset.v === v;
    b.classList.toggle('on', selected);
    if (selected) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  $('.tabbar').style.setProperty('--ti', TABS.indexOf(v));
  // Unhiding starts the CSS entrance animation. Render first so restoring
  // a scroll position only lays out the new content once.
  refreshView();
  window.scrollTo(0, TABY[v] || 0);
  if (v === 'set') offlineRow();
}
// ----- data moves
// A backup made: the date shows at once, in the Settings screen and in an open Offline and data section.
const backedUp = () => { setS('lastBackup', Date.now()); if (TAB === 'set') renderSettings(); refreshSection(); };
let EXT = '';      // the text the copy fallback holds
async function doExport(text, filename, title) {
  const bk = /backup/.test(filename);
  try { const f = new File([text], filename, { type: bk ? 'application/json' : /\.ics$/.test(filename) ? 'text/calendar' : 'text/plain' }); if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title }); if (bk) backedUp(); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  if (!standalone()) try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' })); a.download = filename; document.body.append(a); a.click(); a.remove(); if (bk) backedUp(); toast('Saved', filename, 'check'); return; } catch (e) { }
  const how = /\.ics$/.test(filename) ? 'This browser cannot hand the event to Calendar. Copy the text into a file named reminder.ics and open it, or add a daily event in Calendar yourself.' : 'Copy this text and keep it somewhere safe, such as a note or an email to yourself.';
  EXT = text; const big = text.length > 150000;      // a text box with megabytes in it freezes the page while it is laid out: a big one is only copied or saved
  sheet(`${sheetHead(title)}<p class="note" style="margin:0 0 10px">${how}</p>${big ? `<p class="note" style="margin:0 0 10px">It is large (${(text.length / 1e6).toFixed(1)} million characters), so it is not shown here.</p><a class="btn s full" id="exdl" download="${esc(filename)}">Save it as a file</a>` : '<textarea class="inp" id="exta" style="min-height:220px;font-size:16px;line-height:1.2" readonly></textarea>'}<button class="btn p full" style="margin-top:10px" data-act="copyEx"${bk ? ' data-bk="1"' : ''}>Copy to clipboard</button>`);
  if (big) { try { $('#exdl').href = URL.createObjectURL(new Blob([text], { type: bk ? 'application/json' : 'text/plain' })); } catch (e) { } } else $('#exta').value = text;      // as a value, not markup: a year's backup parsed as HTML froze the page
}
// Import: the file is checked before anything in it is used (backup.js). Merge brings records in one by one; Replace all first shows
// what goes and what comes, and keeps a copy of this device so the step can be undone.
const BAD = { json: ['That is not a valid backup', ''], kind: ['That is not a backup from this app', ''], newer: ['That backup is from a newer version of the app', 'Update the app, then import it again'] };
// Keep the current drawer dismissible while reading a file or writing
// the safety copy. Once changes start, show a short, non-dismissible
// status until all the writes settle. Never close a newer storage warning.
function canChangeData() {
  if (syncing()) {
    toast('Sync in progress', 'Wait for it to finish, then try again.', 'info');
    return false;
  }
  return ownsWriter();
}
function currentControl(el) {
  const current = currentAction();
  return () => current() && el.isConnected && !el.closest('[hidden], #sheet.out, [inert]') && ownsWriter();
}
function pendingControls(el, message) {
  const root = el.closest('#spc') || el;
  const group = [el, ...$$('[data-act=impGo], [data-act=undoGo], #impt, #impf',root)];
  const controls = [...new Set(group)].filter(x => !x.disabled);
  for (const c of controls) c.disabled = true;
  const prior = el.innerHTML;
  el.textContent = message;
  el.setAttribute('aria-busy','true');
  return () => {
    el.innerHTML = prior;
    el.removeAttribute('aria-busy');
    for (const c of controls) c.disabled = false;
  };
}
function applying(message) {
  modal(`<h2 id="dataApplying" role="status">${esc(message)}</h2><p>Keep the app open while your progress is saved.</p>`);
  const status = $('#dataApplying'), release = deferHandoff();
  return () => {
    release();
    if (status.isConnected) { status.remove(); closeModal(); }
  };
}
async function importData(el) {
  if (!canChangeData()) return;
  const file = $('#impf').files[0], replace = !!el.dataset.r, current = currentControl(el);
  const ready = pendingControls(el, file ? 'Reading file…' : 'Checking…');
  let done;
  try {
    let txt;
    try { txt = file ? await file.text() : $('#impt').value; }
    catch {
      if (current()) { toast('That file could not be read', '', 'info'); sfx('err'); }
      return;
    }
    if (!current()) return;
    if (!String(txt || '').trim()) { toast('Choose a file or paste the backup text first', '', 'info'); sfx('err'); return; }
    let p;
    try { p = parseBackup(txt); } catch { p = { error: 'kind' }; }
    if (!p.j) { toast(...BAD[p.error], 'info'); sfx('err'); return; }
    if (replace) return replaceSheet(p.j);
    el.textContent = 'Saving a copy…';
    const kept = await keepUndo('Before merging a backup', null, current);
    if (!current()) return;
    if (!kept) {
      return dangerSheet('Merge without a copy?', '<p class="note">A copy could not be saved. Export your progress before merging if you may need it back.</p>',
        'Merge backup', 'Before merging a backup', async () => (await mergeBackup(p.j))[0]);
    }
    done = applying('Merging backup…');
    let msg;
    try { msg = await mergeBackup(p.j); } catch { return failed(kept); }
    closeSheets();
    toast(...msg); sfx(msg[2] === 'check' ? 'done' : 'err');
  } finally { done?.(); ready(); }
}
async function mergeBackup(j) {
  const out = await mergeInto(j, { settings: !hasProgress() });
  applyTheme(true); applySettings(); refreshView();
  if (!checkRestore(false, out)) return ['Merge could not be verified', 'Keep the backup and check available storage.', 'info'];
  const total = out.cards + ' card record' + (out.cards === 1 ? '' : 's') + ' brought in';
  return ['Backup merged', out.cards || out.custom ? total + (out.custom ? ' · ' + out.custom + ' own cards' : '') : 'This phone already had everything in it', 'check'];
}
// A step that stopped half-way leaves a mix of both: say so, and offer the copy kept before it.
function failed(kept) { flush(); sheet(`${sheetHead('Changes stopped')}<p class="note">Some changes may have been saved.${kept ? ' Check the saved copy in Import a backup to recover your progress.' : ''}</p>${kept ? '<button class="btn p full" data-act="undoGo">Restore the saved copy</button>' : ''}`); sfx('err'); }
const what = x => `${fmtN(x.cards)} card${x.cards === 1 ? '' : 's'} studied · ${fmtN(x.days)} study day${x.days === 1 ? '' : 's'}${x.reviews != null ? ' · ' + fmtN(x.reviews) + ' reviews' : ''}${x.custom ? ' · ' + fmtN(x.custom) + ' own cards' : ''}`;
function replaceSheet(j) {
  const a = describeHere(), b = describe(j);
  dangerSheet('Replace everything?', `<div class="grp"><div class="row"><span>On this phone now<small>${esc(what(a))}</small></span></div><div class="row"><span>In the backup${b.exported ? ' of ' + esc(b.exported.toLocaleDateString()) : ''}<small>${esc(what(b))}</small></span></div></div>
    <p class="note">${b.cards ? '' : '<b>This backup holds no studied cards.</b> '}Everything on this phone is replaced by the backup: progress, review history, settings, own cards and Texts progress. Anything studied since the backup was made is lost.</p>`,
    'Replace everything', 'Before replacing with a backup', async () => { const out = await mergeInto(j, { replace: true }); applyTheme(true); applySettings(); refreshView(); return checkRestore(true,out) ? 'Backup restored' : 'Restore unverified · keep the backup and check storage'; });
}
// The one confirmation for a step that erases progress. Its button waits a moment, so the second tap of a double tap cannot reach
// it; a copy of the whole state is kept just before the step runs, and the sheet after it offers to put that copy back.
let DANGER = null;
function dangerSheet(title, body, button, label, run) {
  if (!canChangeData()) return;
  DANGER = { label, run };
  sheet(`${sheetHead(title)}${body}<p class="note">The app will try to save a copy on this device for Undo before continuing.</p><div class="frow" style="margin-top:10px"><button class="btn s" data-act="closeSheet">Cancel</button><button class="btn s danger" id="dgo" data-act="dangerGo" disabled>${esc(button)}</button></div>`, () => { DANGER = null; }, { push: sheetOpen() });
  const buttonHere = $('#dgo');
  setTimeout(() => { buttonHere.disabled = false; }, 900);
}
async function dangerGo(el) {
  const d = DANGER;
  if (!d || el.disabled || !canChangeData()) return;
  const current = currentControl(el);
  const here = () => DANGER === d && current();
  const ready = pendingControls(el,'Saving a copy…');
  const kept = await keepUndo(d.label, null, here);
  ready();
  if (!here()) return;
  if (!kept && !el.dataset.anyway) {
    el.dataset.anyway = 1; el.textContent = 'Go ahead without a copy';
    toast('No copy could be kept on this phone', 'Export a backup first if you may want this back', 'info');
    sfx('err');
    return;
  }
  const done = applying('Applying changes…');
  DANGER = null;
  let msg;
  try { msg = await d.run(kept); } catch { return failed(kept); }
  finally { done(); }
  dropSheetHandler(); closeSheets(); flush();
  sheet(`${sheetHead(msg, 'Done')}<p class="note">${kept ? 'The copy from just before can put everything back: Undo here, or later under Settings, Offline and data, Import a backup.' : 'No copy was kept, so this cannot be undone here.'}</p>${kept ? '<button class="btn s full" data-act="undoGo">Undo</button>' : ''}`);
  sfx('done'); hap('ok');
}
async function undoGo(el) {
  if (!canChangeData()) return;
  const current = currentControl(el);
  const ready = pendingControls(el,'Reading copy…');
  let done;
  try {
    const u = await undoLast(() => {
      if (!current()) return false;
      done = applying('Restoring the previous copy…');
      return true;
    });
    if (!u) {
      if (current()) { toast('Nothing to undo', '', 'info'); sfx('err'); }
      return;
    }
    applyTheme(true); applySettings(); closeSheets(); refreshView();
    if (!checkRestore(true, u.result)) return toast('Undo could not be verified', 'Check available storage and retry from Import a backup.', 'info');
    toast('Put back as it was', new Date(u.at).toLocaleString(), 'check'); sfx('done');
  } catch { failed(true); }
  finally { done?.(); ready(); }
}
function withUndo(el, label, run) {
  confirmTap(el, async () => {
    if (!canChangeData()) return;
    const current = currentControl(el);
    el.disabled = true;
    const kept = await keepUndo(label, null, current);
    el.disabled = false;
    if (!current()) return;
    if (kept) return run(kept);
    const title = el.querySelector('span')?.firstChild?.textContent || 'Apply changes';
    dangerSheet(title + '?', '<p class="note">Your copy could not be saved. Export a backup first if you may want your progress back.</p>',
      'Continue', label, run);
  });
}
function reminderFile() {
  const t = S.remindAt || '19:00', [h, m] = t.split(':').map(Number), d = new Date(); d.setHours(h, m, 0, 0); const p = n => String(n).padStart(2, '0'), stamp = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + 'T' + p(h) + p(m) + '00', utc = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Russian cards//EN', 'BEGIN:VEVENT', 'UID:russian-cards-daily@local', 'DTSTAMP:' + utc, 'DTSTART:' + stamp, 'DURATION:PT15M', 'RRULE:FREQ=DAILY', 'SUMMARY:Русский: today’s cards', 'DESCRIPTION:Open the Russian app and clear today’s reviews.', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Русский: today’s cards', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
function welcome() {
  sheet(`<div class="intro-setup"><h2 class="ru" lang="ru">Добро́ пожа́ловать</h2>
    <p class="note">Choose where to start. You can change your lesson and plan later.</p>
    <label for="wcur">My current lesson</label>
    <select class="inp" id="wcur">${ALL_LESSONS().map(n => `<option value="${n}"${n === S.cur ? ' selected' : ''}>${REV(n) ? 'Review ' : ''}${lessonLabel(n)} · ${esc(lessonName(n))}</option>`).join('')}</select>
    <label for="wmin">Time to study today</label>
    <select class="inp" id="wmin">${[10,20,30,45].map(m => `<option value="${m}"${m === S.todayMin ? ' selected' : ''}>${m} minutes</option>`).join('')}</select>
    <label for="wdate">Test on this lesson <small>Optional</small></label>
    <input type="date" class="inp" id="wdate" min="${calendarKey()}">
    <button class="btn s full" data-act="testVoice">${ic('speaker')}Test Russian voice</button>
    <small id="wvoice" role="status"></small>
    <p class="note">Progress is saved on this device. Use Settings to back it up, add verb cards or mark earlier lessons as known.</p>
    <div class="intro-start"><button class="btn p full" data-act="wgo">Start studying</button></div>
  </div>`, () => refreshView(), {silent:true});
}
// Text exports keep stress marks, list each word once (no conjugation rows), and a tab inside a field cannot split a row.
const asText = cs => cs.map(c => [c.ru, c.en].map(x => String(x || '').replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
const awake = c => !ST.cards[c.id]?.su;      // suspended cards stay out of every lesson round
const firstCurrent = () => Math.min(...lessonSel(S.cur));
const earlier = () => LESSONS().filter(n => n < firstCurrent() && !isCustom(n))
  .flatMap(n => byL[n] || []).filter(c => awake(c) && stat(c.id) === 'new').map(c => c.id);
function priorSample() {
  // Take at most one prompt per lesson on the first pass. A learner
  // starting at L2 can still check five different words from L1.
  const byLesson = new Map(), seen = new Set(), sample = [];
  for (const id of shuffle(earlier())) {
    const c = CARDS[id];
    if (seen.has(c.key) || c.k === 1 && !S.subs) continue;
    seen.add(c.key);
    if (!byLesson.has(c.n)) byLesson.set(c.n, []);
    byLesson.get(c.n).push(c);
  }
  while (byLesson.size) {
    for (const [n, list] of byLesson) {
      sample.push(list.pop());
      if (sample.length === 5) return sample;
      if (!list.length) byLesson.delete(n);
    }
  }
  return sample;
}
// Review groups belong to the course. Adding a lesson or a personal
// deck to a selection must never append to the textbook's group.
function lessonSel(n) { return [...(REV(n) || [n])]; }
async function startMode(mode, cards, opts) {
  if (mode === 'verbs') { const draw = () => shuffle(deckCards({ types: { v: false, c: true, f: false } })).slice(0, S.drillN || 15); return startSession('write', cards ? shuffle(cards).slice(0, S.drillN || 15) : draw(), { ...opts, src: opts && opts.src || draw }); }      // Again draws other verbs
  if ((mode === 'pairs' || mode === 'past') && !cards) cards = shuffle(deckCards({ types: { v: false, c: true, f: false } }));
  const current = currentAction();
  if (MODES[mode] && MODES[mode].drill) { try { await whileLoading(prepDrill(mode)); } catch (e) { } if (!current() || SES) return; }      // a later start, or a session opened meanwhile, wins
  if (!MODES[mode]) return; startSession(mode, cards, opts);
}

// ----- actions
let preview;
function stopPreview() {
  if (!preview) return;
  clearTimeout(preview.timer);
  preview.el.querySelector('span').replaceChildren(...preview.old);
  preview = null;
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopPreview(); });
window.addEventListener('rc-layer', stopPreview);
const ACT = {
  errLog() { const t = errText(); sheet(`${sheetHead('Error log')}<p class="note" style="margin:0 0 10px">What went wrong on this phone, newest last. Copy it into a bug report.</p><pre class="panel" style="white-space:pre-wrap;font:12.5px/1.4 var(--fn);-webkit-user-select:text;user-select:text;max-height:50vh;overflow:auto">${esc(t || 'Nothing noted.')}</pre><div class="frow" style="margin-top:10px"><button class="btn s" data-act="errClear">Clear</button><button class="btn p" data-act="errCopy">Copy</button></div>`); },
  errCopy() { try { navigator.clipboard.writeText(errText()).then(() => toast('Copied', '', 'check'), () => toast('It could not be copied', '', 'info')); } catch (e) { } },
  errClear() { try { localStorage.removeItem(ERRK); } catch (e) { } closeSheet(); if (TAB === 'set') renderSettings(); },
  dataRecovery() { recoverySheet(); },
  syncDevices() {
    syncSheet(async state => {
      const p = parseBackup(state);
      if (!p.j) throw Error(p.error === 'newer' ? 'The other device runs a newer version of the app. Update this one first.' : 'The other device sent data this app cannot read.');
      const release = deferHandoff();
      try {
        const out = await mergeInto(p.j);
        const ok = savedProgress(out); refreshView();
        if (!ok) throw Error('This device could not save all changes. Check storage and retry.');
        return out;
      } finally { release(); }
    });
  },
  globalSearch: openSearch,
  focusMode(){setS('focusMode',!S.focusMode);applyTheme();applySettings();refreshView();toast(S.focusMode?'Focus on':'Focus off',S.focusMode?'No painting motion, interface sounds or pop-ups while you study':'Painting, sounds and celebrations are back');},
  tab(el) { if (TAB === el.dataset.v) { window.scrollTo({ top: 0, behavior: noMotion() ? 'auto' : 'smooth' }); return; } showTab(el.dataset.v); sfx('tab'); hap(); },
  ...GALLERY_ACT,
  themes() { themeSheet(refreshView); }, art() { artSheet(); },
  orders() { ordersSheet(); }, trainers() { trainersSheet(); },
  gaze() { closeSheets(); const t = currentTheme(); $('#gazecap').innerHTML = esc(t.name) + '<small>' + esc(t.artist) + (t.year ? ', ' + t.year : '') + ' · tap anywhere to return</small>'; document.body.classList.add('gaze'); $('#gaze').hidden = false; sfx('theme'); },
  ungaze() { document.body.classList.remove('gaze'); $('#gaze').hidden = true; sfx('close'); refreshView(); },
  theme(el) { const id = el.dataset.id; if (S.theme === id) return; S.themePickDay = dkey(); setS('theme', id); mediaChanged('painting'); (META.tot.themes ??= {})[id] = 1; applyTheme(); applySettings(); markActiveTheme(); sfx('theme'); hap('ok'); announce(checkAch(false)); },
  start(el) {
    // Trainer and daily order buttons can live inside a drawer. Leaving
    // that drawer open puts the new session behind an inert layer.
    if (el.closest('#sheet')) closeSheets();
    return startMode(el.dataset.m);
  }, moreNew() { const L = logDay(); L.xn = (L.xn || 0) + 10; save(); startSession('review'); },
  deck() { openDeck(); }, closeSheet() { closeSheet(); }, closeModal() { closeModal(); sfx('tap'); if (celebQ.length) setTimeout(showCeleb, 250); },
  lesson(el) { const n = +el.dataset.n, set = new Set(S.lessons), rv = REV(n); if (rv) { const all = rv.every(x => set.has(x)); rv.forEach(x => all ? set.delete(x) : set.add(x)); } else set.has(n) ? set.delete(n) : set.add(n); S.lessons = [...set]; save(); sfx(set.has(n) ? 'on' : 'off'); hap(); deckUpd(); },
  dq(el) { const q = el.dataset.q, all = LESSONS().filter(n => !isCustom(n)); S.lessons = q === 'now' ? lessonSel(S.cur) : q === 'upto' ? all.filter(n => n <= S.cur) : q === 'all' ? all.concat(customDecks().map(d => d.id).filter(id => byL[id])) : []; save(); sfx('seg'); hap(); deckUpd(); },
  alignLessons() {
    Object.assign(S, { lessons: lessonSel(S.cur), labScope: 'cur', labCur: 0, labSrc: 'lesson', trScope: 'cur', todayScope: 'lesson' });
    save(); sfx('seg'); hap(); deckUpd();
    toast('Following ' + (REV(S.cur) ? 'Review ' : 'Lesson ') + lessonLabel(S.cur), 'Saved plans and filters are unchanged.', 'check');
  },
  dmod(el) { const ls = D.mods[+el.dataset.i][1].filter(n => hasVocab(n)), all = ls.every(n => S.lessons.includes(n)), set = new Set(S.lessons); ls.forEach(n => all ? set.delete(n) : set.add(n)); S.lessons = [...set]; save(); sfx('seg'); hap(); deckUpd(); },
  dtype(el) { S.types[el.dataset.k] = !S.types[el.dataset.k]; save(); sfx(S.types[el.dataset.k] ? 'on' : 'off'); hap(); deckUpd(); }, dstat(el) { S.status = el.dataset.v; save(); sfx('seg'); hap(); deckUpd(); },
  wod() { const W = wodState(), c = CARDS[W.id]; if (!c) return; W.open = !W.open; speak(c.ru, { force: true, automatic: true }); hap(); $('.wod .m').textContent = W.open ? c.en : 'Tap to see what it means'; },
  async say(el) {
    const b=el.closest('.lbig,.example-say');
    b?.classList.add('playing'); hap();
    const job=speak(el.dataset.say,{force:true,rate:+el.dataset.rate||1,tts:!!el.dataset.tts,dynamic:!!el.dataset.personal,localOnly:!!el.dataset.personal});
    const token=playbackSerial(); if (b) b._playing=token;
    const ok=await job;
    if (b && b._playing===token) b.classList.remove('playing');
    if (!ok && token===playbackSerial() && el.isConnected && !document.hidden) {
      const hint = S.native && !el.dataset.tts && (hasWordAudio(el.dataset.say) || navigator.onLine===false)
        ? 'Tap the speaker to retry. To listen offline, save lesson audio in Settings → Offline and data.'
        : noRuVoice() ? 'Choose a Russian voice in Settings → Voice.' : 'Check your sound or connection and try again.';
      toast('No audio played',hint,'info');
    }
  },
  // course
  lessonHub(el) { lessonHub(+el.dataset.n); }, grammar(el) { whileLoading(grammarSheet(+el.dataset.n,currentAction()), 'Loading grammar…').then(ok => { if (ok === false) toast('No grammar notes for this lesson yet', '', 'info'); }); }, grammarIndex() { whileLoading(grammarIndex(currentAction()), 'Loading grammar…'); }, gref(el) { whileLoading(refSheet(el.dataset.id,currentAction()), 'Loading reference…'); },
  lStudy(el) { const n = +el.dataset.n, ls = lessonSel(n), q = lessonQueue(ls); closeSheets(); if (q.length) startSession('review', q, { lesson: n, src: () => lessonQueue(ls) }); else { toast('Nothing due in this lesson', 'Here are its cards to look through', 'info'); startSession('cards', deckCards({ lessons: ls, types: { v: true, c: false, f: false } }).filter(awake), { lesson: n }); } },
  lSent(el) { closeSheets(); startMode(el.dataset.m, null, { lesson: +el.dataset.n }); },
  phrases(el) { whileLoading(phraseSheet(+el.dataset.n,currentAction()), 'Loading phrases…'); },
  phShow(el) { const on = !el.classList.contains('on'); el.classList.toggle('on', on); el.setAttribute('aria-pressed', on); $$('#sheet .phr').forEach(r => r.classList.toggle('open', on)); sfx('tap'); },
  phRow(el) { el.classList.toggle('open'); sfx('tap'); },
  lMode(el) { const ls = lessonSel(+el.dataset.n), m = el.dataset.m; let cs = (m === 'verbs' ? deckCards({ lessons: ls, types: { v: false, c: true, f: false } }) : deckCards({ lessons: ls, types: { v: true, c: false, f: false } })).filter(awake); const all = cs, size = ['learn', 'write', 'listen'].includes(m) ? S.sessionSize : m === 'verbs' ? S.drillN || 15 : 200, draw = () => shuffle(all.filter(awake)).slice(0, size); closeSheets(); startMode(m, m === 'cards' ? cs : draw(), m === 'cards' ? { lesson: +el.dataset.n } : { lesson: +el.dataset.n, src: draw }); },      // a quiz round is a session's size; Again draws the next one from the lesson
  lTest(el) { const n = +el.dataset.n, cs = examCards(n); closeSheets(); startSession('test', cs, { lesson: n }); },      // the count follows Questions in the test's own menu
  lDeck(el) { const ls = lessonSel(+el.dataset.n), set = new Set(S.lessons), all = ls.every(x => set.has(x)); ls.forEach(x => all ? set.delete(x) : set.add(x)); S.lessons = [...set]; save(); el.classList.toggle('on', !all); el.setAttribute('aria-pressed', String(!all)); refreshView(); sfx(all ? 'off' : 'on'); hap(); },
  lCur(el) {
    const n = +el.dataset.n;
    if (S.cur === n) return;
    const ls = lessonSel(n).filter(x => !S.lessons.includes(x));
    S.lessons.push(...ls); setS('cur', n); mediaChanged('lesson');
    el.disabled = true; el.classList.add('on'); el.setAttribute('aria-pressed', 'true');
    const dk = $('#spc [data-act=lDeck][data-n="' + n + '"]');
    if (dk) { dk.classList.add('on'); dk.setAttribute('aria-pressed', 'true'); }
    refreshView(); sfx('on'); hap();
    toast('Current lesson set', (REV(n) ? 'Review ' : 'Lesson ') + lessonLabel(n) + (ls.length ? ', now in your deck too' : ''), 'check');
  },
  custom() { customSheet(); },
  homeTab(el) { setS('homeTab', el.dataset.v); sfx('seg'); hap(); const y = scrollY; renderHome(); window.scrollTo(0, y); },
  examClear(el) { setExamDate(el.dataset.n,''); sfx('off'); if (sheetOpen()) lessonHub(+el.dataset.n); else refreshView(); },
  cstudy(el) { const k = el.dataset.q; let cs; if (k === 'cram') cs = shuffle(deckCards({ lessons: lessonSel(S.cur), types: { v: true, c: false, f: false } }).filter(awake)); else if (k === 'preview') cs = reviewQueue().nw.concat(deckCards().filter(c => stat(c.id) === 'new' && awake(c))).filter((c, i, a) => a.indexOf(c) === i).slice(0, 30); else cs = customQueue(k); if (!cs.length) { toast('Nothing to study there', '', 'info'); sfx('err'); return; } closeSheets(); startSession(k === 'ahead' ? 'review' : 'cards', cs.slice(0, 100), k === 'preview' ? { noSrs: true } : k === 'ahead' ? { src: () => customQueue('ahead').slice(0, 100) } : {}); },
  // session
  quit() { quitSession(); sfx('close'); }, flip() { flipCard(); }, typeCheck() { typeCheck(); }, introGo() { introNext(false); }, introKnow() { introNext(true); }, grade(el) { gradeCard(+el.dataset.g); }, undo() { undo(); },
  star() { const s = SES, c = s && s.q[s.pos]; if (!c || !CARDS[c.id]) return; const on = !ST.cards[c.id]?.st; patchCard(c.id, { st: on ? 1 : null }); $$('.star', sbody).forEach(b => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); sfx(on ? 'star' : 'tap'); hap(); },
  qStress() { setS('stress', !S.stress); updStressBtn(); sfx(S.stress ? 'on' : 'off'); hap(); toast(S.stress ? 'Stress marks on' : 'Stress marks off', S.stress ? 'The stressed vowel is marked' : ''); },
  sesMenu() { sesMenu(); }, restart() { closeSheets(); hooks.restart(); }, endNow() { closeSheets(); quitSession(); },
  again() { const s = SES; if (!s) return; if (s.mode === 'match' && !s.fin) return MODES.match.show(); rerun(s); },
  redo() { const sent = ['cloze', 'build', 'dictation'].includes(SES.mode), cs = [...SES.missed.values()].filter(c => sent ? c && c.t === 's' && c.s : CARDS[c.id]), m = sent ? SES.mode : ['review', 'test', 'blitz', 'match', 'auto'].includes(SES.mode) || MODES[SES.mode].noCards ? 'cards' : SES.mode, { today, src, n, ...o } = SES.opts || {}; closeSession(); if (cs.length) startMode(m, shuffle(cs), o); },      // a preview stays out of the schedule
  pick(el) { pick(+el.dataset.i); }, cont() { const s = SES; if (s && s.go) { const g = s.go; s.go = null; sfx('tap'); g(); } }, check() { checkWrite(false); }, skip() { checkWrite(true); }, hint() { hint(); },
  override() { const s = SES, q = s && s.cur; if (!q || !q.done || !q.base) return; if (!undoCore()) return; q.overridden=true; s.tries[q.base.id] = Math.max(0, (s.tries[q.base.id] || 1) - 1); const r = $('#res'); if (r) r.innerHTML = '<div class="res ok"><b>Counted as correct</b></div>'; const i = $('#tin'); if (i) i.className = 'tin ok' + (q.ruAns ? ' ru' : ''); afterAnswer(q, true, { typed: true, xp: 12, stay: true }); },
  kb(el) { kbPress(el.dataset.k); }, mt(el) { matchTap(+el.dataset.i); }, tf(el) { blitzAns(el.dataset.v === '1'); }, ttf(el) { testTF(el.dataset.v === '1'); },
  hfPlay() { const s = SES; s.playing = !s.playing; s.tok++; stopSpeak(); showCur(); }, hfPrev() { const s = SES; s.tok++; stopSpeak(); if (S.hfLoop && s.pos === 0) s.pos = s.q.length - 1; else s.pos = Math.max(0, s.pos - 1); s.cleared = Math.max(0, s.cleared - 1); showCur(); }, hfNext() { const s = SES; s.tok++; stopSpeak(); s.pos++; s.cleared++; if (S.hfLoop && s.pos >= s.q.length) { s.pos = 0; s.cleared = 0; } showCur(); },
  sy(el) { stressTap(+el.dataset.i); }, tl(el) { tileTap(+el.dataset.i); }, untl(el) { tileBack(+el.dataset.k); }, btl(el) { buildTap(+el.dataset.i); }, unbtl(el) { buildBack(+el.dataset.k); }, gpick(el) { genderPick(el.dataset.g); },
  rec() { recToggle(); }, recPlay() { recPlay(); }, spk(el) { speakGrade(+el.dataset.g); },
  // cards
  retryExample(el) { return openCard(el.dataset.id,true); },
  card(el) { if (CARDS[el.dataset.id]) openCard(el.dataset.id, false, { dock: !!el.closest('#v-cards') }); },
  cstar(el) { const id = el.dataset.id; patchCard(id, { st: ST.cards[id]?.st ? null : 1 }); sfx('star'); hap(); openCard(id, true); }, csusp(el) { const id = el.dataset.id; patchCard(id, { su: ST.cards[id]?.su ? null : 1 }); sfx('seg'); hap(); openCard(id, true); },
  cflag(el) { const id = el.dataset.id, f = ((ST.cards[id]?.fl || 0) + 1) % FLAGS.length; patchCard(id, { fl: f || null }); sfx('seg'); hap(); openCard(id, true); },
  cknown(el) { markKnown([el.dataset.id]); toast('Marked as known', '', 'check'); sfx('good'); openCard(el.dataset.id, true); },
  cdue(el) { reschedule(el.dataset.id, +el.dataset.d); toast(+el.dataset.d ? 'Moved a week out' : 'Due today', '', 'clock'); sfx('seg'); openCard(el.dataset.id, true); },
  cedit(el) { addCardSheet(el.dataset.id); }, cdel(el) { confirmTap(el, () => { deleteCustom(el.dataset.id); closeSheet(); toast('Card deleted'); }); },
  brMore() { BR.limit += 100; brRows(); }, brSort(el) { BR.sort = el.dataset.v; BR.limit = 60; sfx('seg'); hap(); brRows(); filterUpd(); }, addCard() { addCardSheet(); }, brBulk() { bulkSheet(); },
  brFilter() { filterSheet(); }, brClear() { Object.assign(BR, { lesson: 'deck', type: 'all', status: 'all', sort: 'book', limit: 60 }); sfx('seg'); renderCards(); },
  addOne() { if (!$('#acr').value.trim() || !$('#ace').value.trim()) { toast('Fill in both sides', '', 'info'); sfx('err'); return; } const d = deckChoice(); if (d == null) return;
    // custom-cards#5: a word that is already a card (the course's or one of yours) is named first; a second tap adds it anyway
    const key = norm(headword($('#acr').value.replace(/['’`]/g, ''))), btn = $('#spc [data-act=addOne]');
    if (key && !(btn && btn.duplicateKey === key && +btn.dataset.dup > Date.now())) { const twin = Object.values(CARDS).find(c => c.t === 'v' && norm(headword(c.ru)) === key); if (twin) { if (btn) { btn.duplicateKey = key; btn.dataset.dup = Date.now() + 6000; } toast('Already a card: ' + plain(twin.ru) + ' (' + (twin.custom ? 'yours' : 'Lesson ' + lessonLabel(twin.n)) + ')', twin.en + ' · Tap Add card again to add yours anyway', 'info'); sfx('err'); return; } }
    const u = newCustom($('#acr').value, $('#ace').value, d, $('#acx').value, $('#acxe').value); if (!u) { toast('Fill in both sides', '', 'info'); sfx('err'); return; } save(); if (btn) delete btn.duplicateKey; $('#acr').value = $('#ace').value = $('#acx').value = $('#acxe').value = ''; toast('Card added', 'It is in “' + lessonName(d) + '”', 'check'); sfx('pop'); announce(checkAch(false)); try { $('#acr').focus(); } catch (e) { } },
  saveEdit(el) { if (!$('#acr').value.trim() || !$('#ace').value.trim()) { toast('Fill in both sides', '', 'info'); sfx('err'); return; } const d = deckChoice(); if (d == null) return; if (!editCustom(el.dataset.id, $('#acr').value, $('#ace').value, d, $('#acx').value, $('#acxe').value)) { toast('Fill in both sides', '', 'info'); sfx('err'); return; } closeSheet(); toast('Card saved', '', 'check'); sfx('good'); },
  addBulk() { if (importRows($('#acb').value)) announce(checkAch(false)); },
  bulk(el) {
    const cs = bulkCards(el); if (!cs.length) return;
    const b = el.dataset.b, ids = cs.map(c => c.id), run = () => {
      if (b === 'study') { closeSheets(); return startSession('cards', cs.slice(0, 200)); } if (b === 'test') { closeSheets(); return startSession('test', cs.filter(c => c.t !== 'f')); }
      if (b === 'export') { closeSheet(); return doExport(asText(cs.filter(c => c.t === 'v')), 'russian-cards.txt', 'Cards as text'); }
      if (b === 'known') markKnown(ids, true); else if (b === 'reset') resetCards(ids); else ids.forEach(id => { if (b === 'star') patchCard(id, { st: 1 }); else if (b === 'unstar') { if (ST.cards[id]?.st) patchCard(id, { st: null }); } else if (b === 'susp') patchCard(id, { su: 1 }); else if (ST.cards[id]?.su) patchCard(id, { su: null }); });
      closeSheet(); toast('Done', plural(ids.length, 'card') + ' updated', 'check'); sfx('good');
    }; el.dataset.confirm ? confirmTap(el, run) : run();
  },
  // settings
  set(el) {
    const k = el.dataset.k, t = el.dataset.t;
    if (t === 'tog') { setS(k, !S[k]); el.classList.toggle('on', !!S[k]); el.setAttribute('aria-checked', !!S[k]); sfx(S[k] ? 'on' : 'off'); }
    else { const v = el.dataset.num ? +el.dataset.v : el.dataset.v; setS(k, v); $$('button', el.parentNode).forEach(b => { b.classList.toggle('on', b === el); b.setAttribute('aria-pressed', b === el); }); sfx('seg'); }
    hap(); onSet(k);
  },
  step(el) { const k = el.dataset.k, sp = SPEC[k] || [1, 300, 1], v = clamp(S[k] + (+el.dataset.d) * sp[2], sp[0], sp[1]); if (v === S[k]) { hap('bad'); sfx('err'); return; } setS(k, v); if (SES && !SES.fin && RESTART_KEYS.has(k)) SES.restartOnClose = true; $$('#o-' + k).forEach(o => o.textContent = stepTxt(k, sp, v)); sfx('step'); hap(); },
  setSec(el) { sectionSheet(+el.dataset.i); offlineRow(); },
  soundCheck(el) { return soundCheck(el.dataset.mode); },
  promptPlay(el) { return playPrompt(SES,SES?.cur,+el.dataset.rate || 1); },
  omitAudio() { omitAudio(); },
  async voicePack(el) {
    const mode=el.dataset.do, id=el.dataset.voice;
    if (mode==='install') return installVoice(id);
    if (mode==='cancel') return cancelVoiceDownload(id);
    if (mode!=='test') {
      stopSpeak();
      return setVoiceMode(mode,id);
    }
    const status=el.closest('.voice-pack').querySelector('[role=status]');
    status.textContent='Preparing voice…';
    const job=speak('Вчера́ мы посети́ли стари́нный за́мок. А где ключ от замка́?',{
      force:true,neural:id,passage:true,localOnly:true,onstart:()=>{status.textContent='Playing sample…';}
    });
    const serial=playbackSerial();
    const ok=await job;
    status.textContent=serial!==playbackSerial() ? 'Sample stopped' : ok ? 'Sample played offline' :
      'Could not play. Retry or remove and download again.';
  },
  async testVoice() {
    const status = $('#wvoice');
    if (status) status.textContent = 'Trying the Russian voice…';
    const job = speak('Здра́вствуйте! Как дела́?', {force:true, tts:true, device:true}), token = playbackSerial();
    const played = await job;
    if (token !== playbackSerial() || document.hidden) {
      if (status?.isConnected && token === playbackSerial()) status.textContent = '';
      return;
    }
    const hint = noRuVoice() ? 'Add a Russian voice on this device.' : 'Check the selected voice and try again.';
    if (status?.isConnected) status.textContent = played ? 'Voice played. You can adjust it in Settings.' : 'No voice played. ' + hint + ' You can still study.';
    else if (!played && !status) toast('No audio played', hint, 'info');
  },
  testSounds(el) {
    if (preview) { stopPreview(); return; }
    if (S.musicMode || S.focusMode || !S.sfx || !S.vol) {
      toast('Effects are muted', 'Check Music mode, Focus mode and effects volume in Sound', 'info'); return;
    }
    const seq = [
      ...(S.sfxUi ? ['tap','on','off'] : []),
      ...(S.sfxKeys ? ['key','del'] : []),
      ...(S.sfxAnswer ? ['flip','good','easy','hard','again','wrong','pop'] : []),
      ...(S.sfxCeleb ? ['combo','ach','done'] : [])
    ];
    if (!seq.length) { toast('No effects selected', 'Switch on a sound to preview it', 'info'); return; }
    const old = [...el.querySelector('span').childNodes];
    preview = {el,old};
    el.querySelector('span').textContent = 'Stop preview';
    function next() {
      if (!preview || preview.el !== el) return;
      if (!el.isConnected || el.closest('[hidden],[inert],.out') || document.hidden || !seq.length) return stopPreview();
      const n = seq.shift();
      sfx(n,3);
      preview.timer = setTimeout(next,520);
    }
    next();
  },
  audioCredits() { creditsSheet(); },
  priorCheck() {
    const words = priorSample();
    if (!words.length) return toast('No earlier words to check', 'There are no unstarted words in earlier lessons.', 'info');
    closeSheets();
    startSession('learn', words, { noSrs: true, direction: 'ru', priorCheck: true, src: priorSample });
  },
  markBefore(el) {
    const ids = earlier();
    if (!ids.length) return toast('No earlier words to mark', 'There are no unstarted words in earlier lessons.', 'info');
    withUndo(el, 'Before marking earlier lessons as known', () => {
      markKnown(ids, true);
      toast(plural(ids.length, 'word') + ' marked as known', 'Lessons before ' + lessonLabel(firstCurrent()), 'check');
      sfx('done');
      return 'Earlier lessons marked as known';
    });
  },
  async export() { const d = await fullState(); if (d.revlog === null) toast('The review history could not be read', 'The backup holds everything else', 'info'); doExport(JSON.stringify(d), 'russian-cards-backup-' + dkey() + '.json', 'Backup'); },
  exportDeck() {
    const cs = deckCards({ types: { v: true, c: false, f: false } });
    if (!cs.length) return toast('No vocabulary to export', 'Choose a deck with vocabulary cards first.', 'info');
    doExport(asText(cs), 'russian-deck.txt', 'Deck as text');
  },
  copyEx(el) { const t = $('#exta'), bk = !!el.dataset.bk, no = () => { if (t) { t.select(); toast('Select all and copy', '', 'info'); } else toast('It could not be copied', 'Use Save it as a file', 'info'); }; try { navigator.clipboard.writeText(t ? t.value : EXT).then(() => { if (bk) backedUp(); toast('Copied', bk ? 'Paste it somewhere outside this phone' : '', 'check'); }, no); } catch (e) { no(); } },
  async import(el) {
    const current = currentControl(el), u = await readUndo();
    if (!current()) return;
    sheet(`${sheetHead('Import a backup')}<input type="file" aria-label="Backup file" id="impf" accept=".json,application/json,text/plain" class="inp" style="padding:10px"><label class="mod" for="impt">Or paste the backup text</label><textarea class="inp" id="impt" style="min-height:140px"></textarea><div class="frow" style="margin-top:10px"><button class="btn s" data-act="impGo" data-r="1">Replace all…</button><button class="btn p" data-act="impGo">Merge</button></div><p class="note">Merge adds the backup to what is here: each card keeps the schedule with the most real reviews behind it, and the latest note, star and flag from either side. On a phone with no progress yet it also takes the backup’s settings. Replace all makes this phone hold the backup and nothing else; it asks first.</p>${u ? `<div class="grp"><button class="row" data-act="undoGo"><i class="lead">${ic('undo')}</i><span>Undo: put back the copy from ${esc(new Date(u.at).toLocaleString())}<small>${esc(u.label || 'Kept before the last replace or reset')}</small></span></button></div>` : ''}`, null, { push: sheetOpen() });
  },
  impGo: importData,
  resetDeck(el) {
    const old = S.dedupe;
    S.dedupe = false;
    let ids;
    try { ids = deckCards().map(c => c.id); } finally { S.dedupe = old; }
    withUndo(el, 'Before resetting the deck', kept => {
      resetCards(ids);
      const ev = evidence();
      for (const id of ids) for (const k of ['cards','attempts','delayed']) {
        if (ev[k]) delete ev[k][id];
      }
      save('both'); refreshView();
      const ok = savedProgress(), message = ok ? 'Deck progress reset' : 'Reset incomplete · check storage and retry';
      toast(message, kept ? 'Undo it under Import a backup' : '', ok ? 'check' : 'info');
      return message;
    });
  },
  resetAll() { const a = describeHere(); dangerSheet('Reset all progress?', `<p class="note">This erases every card schedule (${esc(what(a))}), the review history, XP, streak, achievements, the Dictionary and Translation progress and Texts progress. Notes, stars, flags, suspensions, your own cards and your settings stay. Other devices that sync with this one reset too.</p>`, 'Reset everything', 'Before Reset all progress', async () => { const ok = await resetAllProgress(); refreshView(); return ok ? 'All progress reset' : 'Reset incomplete · check storage and retry'; }); },
  dangerGo, undoGo, exportNow() { closeModal(); ACT.export(); },
  resetSet(el) { confirmTap(el, () => { resetSettings(['lessons', 'types', 'cur', 'seen', 'lastBackup', 'exams', 'status', 'revAll', 'extras', 'news', 'subs', 'dedupe', 'labL', 'labCur', 'labScope', 'trL', 'trScope', 'theme', 'themeFavorites', 'voice', 'remindAt', 'todayMin', 'backupNag']); applyTheme(true); applySettings(); refreshView(); refreshSection(); toast('Settings restored'); }); },
  async offline(el) {
    if (el.disabled) return;
    const choice=[$('#offAudio')?.value||'lesson',$('#offArt')?.value||'painting'].join(':');
    el.disabled=true;
    try {
      wantMedia(choice);
      const r=await downloadAll(choice), status=await offlineStatus();
      if (status.checkFailed) toast('Offline check paused','Tap Save or resume to check the files again','info');
      else if (status.coursePaused || (!status.coreReady && navigator.onLine === false)) toast('Course download paused','Check your connection and storage, then tap Save or resume','info');
      else if (!status.total) toast('Offline saving unavailable','Open the app in a browser with offline storage','info');
      else if (r.quota) toast('Storage is full','Free some space, then resume. Saved files stay available.','info');
      else if (!status.coreReady) toast('Saving the course','Keep the app open online to finish','info');
      else if (!r.failed && status.choiceReady) { toast('Selected files saved','Available offline on this device','check'); sfx('done'); }
      else toast('Course saved',`${r.failed} files left. Reconnect or free some space and tap Save again.`,'info');
    } catch { toast('Could not save for offline use','Check the connection and try again','info'); }
    finally { el.disabled=false; offlineRow(); }
  },
  reminder() { sheet(`${sheetHead('Daily reminder')}<p class="note" style="margin:-6px 4px 12px">Web apps on iPhone cannot schedule their own notifications without a server, so this adds a repeating event with an alert to your Calendar instead. Delete the event there to stop it.</p><div class="grp"><div class="row"><span>Remind me at</span><input class="inp" type="time" id="remt" value="${esc(S.remindAt || '19:00')}" style="max-width:140px"></div></div><button class="btn p full" style="margin-top:14px" data-act="reminderGo">Add to Calendar</button>`, null, { push: sheetOpen() }); },
  reminderGo() { const t = $('#remt').value || '19:00'; setS('remindAt', t); closeSheet(); doExport(reminderFile(), 'russian-reminder.ics', 'Daily reminder'); },
  reboot() { location.reload(); },
  wgo() {
    if (!$('#wcur') || !$('#wdate').reportValidity()) return;
    S.cur = +$('#wcur').value || S.cur;
    S.lessons = lessonSel(S.cur);
    S.todayMin = +$('#wmin').value;
    S.todayScope = 'lesson';
    if ($('#wdate').value) setExamDate(S.cur, $('#wdate').value);
    S.seen = 1; save('both'); mediaChanged('lesson'); closeSheet(); sfx('done'); confetti(70); ambience();
  },
};
Object.assign(ACT, NEWS_ACT, CONTRAST_ACT, COACH_ACT, LAB_ACT, ICON_ACT, TODAY_ACT);
Object.assign(ACT, OR_ACT, TR_ACT, REPLY_ACT, TRIAL_ACT, KEYBOARD_ACT, GUIDE_ACT);
// Refresh once when a learning step becomes due, even if Study stays open.
let dueTimer;
window.addEventListener('rc-next-due', e => {
  clearTimeout(dueTimer);
  if (Number.isFinite(e.detail)) dueTimer = setTimeout(() => todayHooks.refresh(), Math.min(2147483000, Math.max(100, e.detail - Date.now() + 100)));
});
guideHooks.refresh = () => { if (TAB === 'home') renderHome(); else if (TAB === 'course') renderCourse(); };
todayHooks.refresh = () => { if (TAB === 'home' && !SES && !labBusy() && !trBusy() && !guideBusy()) renderHome(); };
function onSet(k) {
  if (k === 'cur') mediaChanged('lesson');
  if (k === 'theme') mediaChanged('painting');
  if (k === 'musicMode' && S.musicMode) stopSpeak();
  if (preview) stopPreview();
  if (k.startsWith('lab')) labOnSet(k);
  if (['ignoreCase','ignorePunct','yoEqual','kbd'].includes(k)) warmAnswers();
  if (SES && !SES.fin && RESTART_KEYS.has(k)) SES.restartOnClose = true;
  if (k === 'focusMode' || k === 'theme' || k === 'accent' || k === 'highContrast') applyTheme(k === 'theme'); applySettings();      // only a new painting reloads its textures
  if (k === 'stress' || k === 'stressTint') updStressBtn(); if (k === 'haptics') hap('ok'); if (k === 'confetti' && S.confetti) confetti(60);
  if (k === 'fxTilt') setTilt(S.fxTilt); if (k === 'ambience' || k === 'sfx') ambience();
  if (['algo', 'srs', 'fx', 'accent', 'cardStyle', 'theme', 'themeRotate', 'musicMode', 'sfx', 'ambience', 'tts', 'localVoiceOnly', 'autoAdv', 'fourBtn', 'focusMode'].includes(k)) { if (refreshSection()) offlineRow(); else if (TAB === 'set' && !sheetOpen()) settingsSearch($('#setq') ? $('#setq').value : ''); }
  if (sheetOpen() && $('#spc [data-act=dq]')) deckUpd();
  if (k === 'dir' && SES && !SES.fin && (SES.mode === 'review' || SES.mode === 'cards')) {
    SES.q.forEach(c => delete c._d);
    if (!SES.busy) showCur();
  }
}
// A second tap can land on a freshly rendered answer or on the layer
// below a closing sheet. Only suppress it at the same physical point.
// Keyboard, switch and screen-reader activations have detail zero.
// A repeat on the same setting remains intentional even if changing it
// replaced the settings group. Compare its identity, not the pressed state.
const repeatable = new Set(['step','set','prepScope','lesson','dmod','dtype','orTog',
  'orAllOf','orSkip','testSounds','trSet','trSec','trSecL','trLes','trDiff','labPickL','labPickAll',
  'csusp','cflag','cstar','galleryLayout','artFavorite','padLayout','padDevice']);
function sameSetting(a,b) {
  const key=b.dataset?.act;
  if (key==='voicePack' && a.dataset.act===key && ['on','off'].includes(b.dataset.do))
    return a.dataset.voice===b.dataset.voice && ['on','off'].includes(a.dataset.do);
  if (key==='newsAction' && a.dataset.act===key && a.dataset.do===b.dataset.do)
    return ['back','next','previous','smaller','larger','more'].includes(b.dataset.do);
  return repeatable.has(key) && ['act','id','k','v','d','g','i','n','q'].every(k=>a.dataset?.[k]===b.dataset[k]);
}
// Scrolling and clicking a new row at the same viewport coordinates
// is intentional. Compare the persistent scroll container as well.
function tapPosition(el) {
  const box = el.closest('.sp,.sbody,.mbox');
  return {box, top:box ? box.scrollTop : window.scrollY};
}
let lastTap;
document.addEventListener('click', e=>{
  const el=e.target.closest?.('button,[data-act],[data-sact],a');
  // The hidden haptic switch emits synthetic clicks on iOS. They must
  // leave the last physical tap and the current action intact.
  if (e.target.id === 'hapl' || e.target.id === 'hapi') return;
  if (e.target.id === 'sheet' && !sheetOpen()) { e.stopImmediatePropagation(); return; }
  // Dismissing a streak or promotion lets the paused Today step continue.
  if (el?.dataset.act==='closeModal' && el.closest('#modal')) { lastTap=null; return; }
  if (!e.detail || !el) { if (el || e.target.id==='sheet') cancelPending(); lastTap=null; return; }
  const now=Date.now(), prev=lastTap, pos=tapPosition(el);
  const scrolled = prev && prev.box === pos.box && Math.abs(prev.top - pos.top) > 12;
  if (prev && !scrolled && now-prev.t<240 && !prev.el.isConnected && !sameSetting(prev.el,el) &&
      Math.abs(e.clientX-prev.x)<9 && Math.abs(e.clientY-prev.y)<9) {
    e.stopImmediatePropagation(); e.preventDefault(); return;
  }
  cancelPending(); // A new action cancels any drill still fetching its data.
  lastTap={el,t:now,x:e.clientX,y:e.clientY,...pos};
},true);
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el) { if (el.disabled) return; const f = ACT[el.dataset.act]; if (f) { if (!el.closest('#ses,#lab,#gds,.row,.seg,.step,.tcard,.gb,.opt,.mt,.tl,.sy,.kbd,#tabs,.chip') && !['closeModal', 'quit', 'cont'].includes(el.dataset.act)) sfx('tap'); f(el, e); return; } }
  if (e.target.id === 'sheet') { if (!$('#spc [data-act=wgo]')) closeSheet(); return; }      // a stray tap beside the welcome does not lose it
  if (e.target.closest('[data-no-flip]')) return;
  const fc = e.target.closest('#fc'), tin = $('#tin'); if (fc && SES && !SES.flipped && tin && !tin.readOnly && tin.value.trim() && (SES.mode === 'review' || SES.mode === 'cards')) return typeCheck();
  if (fc && SES && S.tapFlip && SES.mode !== 'auto' && !(SES.dragged && Date.now() - SES.dragged < 350)) flipCard();
});
// The delayed filter and dictionary lookup can finish while a learner
// is tapping a result. Keep the original row under the pointer until the
// browser delivers its click. A canceled gesture must also release it.
let brT, cardPress, pendingRows = false;
function updateResults() {
  if (TAB !== 'cards' || !$('#brq')) return;
  if (cardPress != null) { pendingRows = true; return; }
  pendingRows = false;
  brRows();
}
function releaseRow(e) {
  if (cardPress == null || (e.pointerId != null && e.pointerId !== cardPress)) return;
  cardPress = null;
  if (pendingRows) {
    pendingRows = false;
    clearTimeout(brT);
    brT = setTimeout(updateResults, 0);
  }
}
document.addEventListener('pointerdown', e => {
  if (e.isPrimary && e.target.closest('#clist [data-act=card]')) cardPress = e.pointerId;
}, {passive:true});
window.addEventListener('pointerup',releaseRow,true);
window.addEventListener('pointercancel',releaseRow,true);
window.addEventListener('blur',releaseRow);

document.addEventListener('input', e => {
  // Editing a field between taps breaks a double tap, even if a search
  // button was recreated at exactly the same screen position.
  const t = e.target;
  if (e.isTrusted && t.id !== 'hapi') lastTap=null;
  // A text or permission change supersedes any pending "Read it" request.
  if (t.id==='ownt' || t.id==='ownKeep' || t.id==='ownRemote') cancelPending();
  if (t.id === 'brq') {
    BR.q = t.value; BR.limit = 60;
    clearTimeout(brT);
    brT = setTimeout(updateResults, 110);
    // Merge a late noun or adjective form lookup with the search in flight.
    if (!DICT && /[а-яё]/i.test(t.value)) loadDict().then(() => {
      if (t.isConnected && /[а-яё]/i.test(BR.q)) { clearTimeout(brT); updateResults(); }
    }).catch(() => {});
  }
  else if (t.id === 'setq') settingsSearch(t.value);
  else if (t.type === 'range' && t.dataset.k) { const k = t.dataset.k, v = +t.value; setS(k, v); const o = $('#o-' + k); if (o && SPEC[k]) { o.textContent = SPEC[k][3](v); t.setAttribute('aria-valuetext', o.textContent); } if (k === 'vol') sfx('slide'); if (['scrim', 'fxIntensity', 'fxDensity', 'ambVol'].includes(k)) { applySettings(); } }
  else if (t.id==='courseRef' && CARDS[t.dataset.id]) patchCard(t.dataset.id,{ref:t.value.trim().slice(0,180) || null});
  else if (t.id === 'cnote') { clearTimeout(t._t); t._t = setTimeout(() => patchCard(t.dataset.id, { no: t.value.trim() || null }), 400); }
  else if (t.classList.contains('tin') && !t.readOnly) sfx('key');
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'brL') { BR.lesson = t.value; BR.limit = 60; brRows(); } else if (t.id === 'brT') { BR.type = t.value; BR.limit = 60; brRows(); } else if (t.id === 'brS') { BR.status = t.value; BR.limit = 60; brRows(); }
  if (t.id === 'brL' || t.id === 'brT' || t.id === 'brS') filterUpd();
  else if (t.id === 'examdate') { const n = t.dataset.n; setExamDate(n,t.value); sfx('on'); toast(t.value ? 'Test date saved' : 'Test date cleared', t.value ? 'The Study screen counts down to it in the last 30 days' : '', 'calendar'); }
  else if (t.tagName === 'SELECT' && t.dataset.k) { setS(t.dataset.k, t.dataset.num ? +t.value : t.value); sfx('seg'); onSet(t.dataset.k); if (t.dataset.k === 'voice' && !S.musicMode) ACT.testVoice(); if (t.dataset.k === 'soundPack') sfx('done'); }
  else if (t.tagName === 'INPUT' && t.type !== 'range' && t.dataset.k && (t.dataset.k === 'steps' || t.dataset.k === 'relearnSteps')) { const U = { s: 1 / 60, m: 1, h: 60, d: 1440 }, v = t.value.trim().split(/[\s,;]+/).map(x => { const m = /^(\d+(?:\.\d+)?)\s*(s|sec|m|min|h|hr|d|day)?s?$/i.exec(x); return m ? Math.round(+m[1] * U[(m[2] || 'm')[0].toLowerCase()] * 100) / 100 : NaN; }).filter(x => x > 0 && x < 10000).join(' '); if (v) setS(t.dataset.k, v); else toast('Use minutes between spaces', 'For example 1 10, or 1m 10m 1d', 'info'); t.value = S[t.dataset.k]; }
  else if (t.type === 'range' && t.dataset.k === 'rate' && !S.musicMode) ACT.testVoice(); else if (t.type === 'range' && t.dataset.k === 'vol') sfx('good');
});
document.addEventListener('focusin', e => {
  if (SES && e.target.classList?.contains('tin')) {
    if (SES.kin) delete SES.kin.dataset.activeKey;
    SES.kin=e.target; SES.kin.dataset.activeKey='1';
  }
});
document.addEventListener('keydown', e => {
  const s = SES, k = e.key, inField = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if (e.isComposing) return;
  if (k === 'Escape' && $('#dataApplying')) { e.preventDefault(); return; }
  if (k === 'Escape') { cancelPending(); if (!$('#modal').hidden) return ACT.closeModal(); if (sheetOpen()) return closeSheet(); if (s) return quitSession(); if (TAB === 'news') newsBack(); return; }
  if (!s || sheetOpen() || !$('#modal').hidden || e.defaultPrevented) return;
  if ((k === ' ' || k === 'Enter') && e.target.closest?.('button,a,select,summary,[role=button],[role=switch]')) {
    if (e.repeat) e.preventDefault();
    return;
  }
  if (!inField && !e.metaKey && !e.altKey && !e.ctrlKey && scrollCard(k)) { e.preventDefault(); return; }
  if (e.repeat && (!inField || k==='Enter')) return;
  if (k === 'Enter') { if (s.go) { e.preventDefault(); return ACT.cont(); } if (inField && e.target.classList.contains('cji')) { e.preventDefault(); const a = $$('.cji', sbody), i = a.indexOf(e.target); if (i < a.length - 1) a[i + 1].focus(); else checkWrite(false); return; } if (inField && e.target.id === 'tin') { e.preventDefault(); return (s.mode === 'review' || s.mode === 'cards') ? typeCheck() : checkWrite(false); } }
  if (inField || !S.keys || e.metaKey || e.ctrlKey || e.altKey) return; if (s.fin) return; const m = s.mode;
  if (m === 'review' || m === 'cards') { if (k === ' ' || k === 'Enter') { e.preventDefault(); flipCard(); } else if (k >= '1' && k <= '4') gradeCard(S.fourBtn ? +k : (k === '1' ? 1 : 3)); else if (k === 'ArrowRight') gradeCard(3); else if (k === 'ArrowLeft') gradeCard(1); else if (k === 'ArrowUp' && S.fourBtn) { e.preventDefault(); gradeCard(4); } else if (k === 'ArrowDown' && S.fourBtn) { e.preventDefault(); gradeCard(2); } else if (k === 'u' || k === 'U' || k === 'г' || k === 'Backspace') { e.preventDefault(); undo(); } else if (k === 's' || k === 'S') ACT.star(); else if (k === 'p' || k === 'P') speak(sayOf(s.q[s.pos]), { force: true }); }
  else if (m === 'blitz') { if (k === 'ArrowLeft') blitzAns(false); if (k === 'ArrowRight') blitzAns(true); }
  else if (m === 'auto' && k === ' ') { e.preventDefault(); ACT.hfPlay(); }
  else if (s.cur && s.cur.tf) { if (k === 'ArrowLeft') testTF(false); if (k === 'ArrowRight') testTF(true); }
  else if (s.cur && s.cur.gq && k >= '1' && k <= '3') genderPick('mfn'[+k - 1]);
  else if (k >= '1' && k <= '6' && s.cur && s.cur.opts && +k <= s.cur.opts.length) pick(+k - 1);
});
if (window.visualViewport) { const vv = visualViewport, f = () => { const e = $('#ses'); if (!SES) { e.style.height = e.style.top = ''; e.style.bottom = ''; return; } e.style.height = vv.height + 'px'; e.style.top = vv.offsetTop + 'px'; e.style.bottom = 'auto'; }; vv.addEventListener('resize', f); vv.addEventListener('scroll', f); }
// A sheet with a text field rides above the on-screen keyboard: the visual viewport is the part of the screen left visible.
if (window.visualViewport) { const vv = visualViewport, f = () => { const sh = $('#sheet'), sp = $('#sp'), kb = innerHeight - vv.height > 80; if (sh.hidden || !kb) { sh.style.height = sh.style.top = sh.style.bottom = sp.style.maxHeight = ''; return; } sh.style.height = vv.height + 'px'; sh.style.top = vv.offsetTop + 'px'; sh.style.bottom = 'auto'; sp.style.maxHeight = (vv.height - 12) + 'px'; }; vv.addEventListener('resize', f); vv.addEventListener('scroll', f); }
window.addEventListener('rc-sheet-back', () => { if (refreshSection()) offlineRow(); });
window.addEventListener('rc-icon', () => { if (!refreshSection() && TAB === 'set') settingsSearch($('#setq') ? $('#setq').value : ''); });      // the App icon row shows the new picture
// ----- storage
// A write the browser refuses (the storage limit): the answers go to the second copy in IndexedDB and come back at the next start
// (store.js restoreNewer), but the learner must know, and should save a backup. Shown again after ten minutes if it goes on.
let fullAt = 0;
window.addEventListener('rc-storage-full', () => {
  if (Date.now() - fullAt < 6e5) return; fullAt = Date.now();
  modal(`<div class="insig">${ic('shield')}</div><h2>The browser couldn’t save all changes</h2><p>Some changes may be saved only in this tab. Export a backup before closing it. Free space on this device, then retry. A custom app icon also takes up space.</p><button class="btn p full" data-act="exportNow">Export a backup</button><button class="btn s full" style="margin-top:8px" data-act="closeModal">Later</button>`); sfx('err');
});
window.addEventListener('rc-storage-ok', () => toast('Saving works again', '', 'check'));
let otherTab = false; window.addEventListener('rc-other-tab', () => { if (otherTab) return; otherTab = true; toast('The app is open in another tab too', 'Switch to the active tab to continue studying.', 'info'); });
MIRROR.tr = trExport;      // Translation progress travels in the second copy too (Texts keeps its own, lab.js)
ROOM.info = async () => ({ used: Object.values(storageUse()).reduce((a, b) => a + b, 0), kept: await persisted() });
// Safari keeps a site's storage more readily when asked from a tap; asked once per run, the answer shows under Offline and data.
document.addEventListener('click', () => persist(), { once: true, capture: true });
// The backup reminder: a dialog the learner can act on, when nothing else is open, at a start or a return on a new day. A sync counts as a backup.
function backupNag() {
  const last = Math.max(S.lastBackup || 0, +localStorage.getItem('rc-sync-date') || 0) || META.created || Date.now();
  if (!(S.backupDays > 0) || Object.keys(ST.cards).length <= 30 || Date.now() - last <= S.backupDays * DAYMS || S.backupNag === dkey()) return;
  if (SES || sheetOpen() || !$('#modal').hidden || labBusy() || trBusy() || guideBusy()) return;
  setS('backupNag', dkey());
  modal(`<div class="insig">${ic('shield')}</div><h2>Time for a backup</h2><p>Your progress lives only on this phone${S.lastBackup ? ', and the last backup is from ' + esc(new Date(S.lastBackup).toLocaleDateString()) : ''}. Keep a copy somewhere else, such as Files or an email to yourself.</p><button class="btn p full" data-act="exportNow">Export a backup</button><button class="btn s full" style="margin-top:8px" data-act="closeModal">Not now</button>`);
}
// Early warning before the limit: Safari gives a site about 5 MB of localStorage, about 2.5 million characters.
function storageNag() {
  const used = Object.values(storageUse()).reduce((a, b) => a + b, 0);
  if (used > 2e6 && S.storageNag !== dkey()) { setS('storageNag', dkey()); toast('The app’s storage is ' + Math.round(used / 25e3) + '% full', 'Export a backup soon', 'shield'); }
}

// ----- boot
// What went wrong at start, with a way out: a reload, and a backup of what this phone holds.
function bootFailed(e) {
  window.__rcBoot = 2;
  $('#v-home').innerHTML = `<div class="empty"><h2>The app could not start</h2><p>${navigator.onLine === false ? 'This phone is offline, and part of the app is not saved on it yet. Connect once to finish setting it up.' : 'Reload to try again. Your progress is still on this phone.'}</p><button class="btn p" style="margin-top:14px;flex:none" data-act="reboot">Reload</button><button class="btn s" style="margin-top:8px;flex:none" data-act="export">Save a backup</button><p class="note">${esc(String(e && e.message || e || '').slice(0, 200))}</p></div>`;
}
async function boot() {
  const files=courseFiles();
  files.catch(()=>{}); // loadData reports this rejection once recovery completes.
  try { initFx($('#bg')); } catch (e) { }
  mediaContext.current=async ()=>{
    if (!await loadAudioIndex() || !await loadReadings()) throw Error('Lesson audio index unavailable');
    const lessons=D ? lessonSel(S.cur) : [], audio=lessonAudio(lessons);
    for (const n of new Set([S.cur,...lessons])) audio.push('audio/replies/'+n+'.mp3');
    return {audio,theme:currentTheme().id,favorites:S.themeFavorites};
  };
  // The paintings this device has. The service worker answers from its cache at once; without it (a first visit) start anyway after
  // a moment, and use the list when it comes.
  const assets = fetch('data/assets.json').then(r => r.ok ? r.json() : null).catch(() => null).then(a => { if (a && a.themes) setAvail(a.themes); if (a && a.ver) window.__VER = a.ver; return a; });
  // Restore preferences first. A newer local copy may change which
  // paintings are eligible. Never wait for artwork with rotation off.
  const offlinePaintings = () => {
    if (navigator.onLine !== false || S.themeRotate === 'off') return null;
    const ids = rotationPool().map(t => t.id);
    if (S.themeRotate === 'daily' && S.themePickDay === dkey() &&
        !ids.includes(S.theme) && THEMES.some(t => t.id === S.theme)) ids.push(S.theme);
    return savedPaintings(ids);
  };
  const [rs,late,hasTranslation] = await Promise.all([
    restoreNewer(),
    Promise.race([assets.then(() => false), new Promise(r => setTimeout(r, 700, true))]),
    translationReady, textsReady
  ]);
  const saved = await offlinePaintings();
  if (navigator.serviceWorker && navigator.serviceWorker.controller) fetch('__ver').then(r => r.ok ? r.text() : '').then(v => { if (/^\d{4}\.\d/.test(v)) window.__VER = v; }).catch(() => { });
  try { if (!hasTranslation && rs.how === 'empty' && rs.parts?.tr) trImport(rs.parts.tr, false); } catch (e) { }
  pickTheme(S,undefined,dkey(),saved); applyTheme(true); applySettings(); iconApply(); iconRestore();
  if (late) assets.then(a => { if (a && a.themes && !a.themes.includes(currentTheme().id)) { pickTheme(S,undefined,dkey(),saved); applyTheme(true); applySettings(); } });
  try { await loadData(files,{deferAudio:true}); } catch (e) { window.__rcBoot = 2; $('#v-home').innerHTML = '<div class="empty"><h2>Couldn’t load the cards</h2><p>Check your connection, then try again.</p><button class="btn p" style="margin-top:14px;flex:none" data-act="reboot">Try again</button></div>'; return; }
  try { registerSW(toast); } catch (e) { }
  try { await orBoot(); } catch (e) { }
  if (!ALL_LESSONS().includes(S.cur)) S.cur = 18; S.lessons = (Array.isArray(S.lessons) ? S.lessons : lessonSel(S.cur)).filter(n => byL[n] || isCustom(n));
  const used = useFreezes(); if (used) celebQ.push({ froze: used, st: streak() });
  let tab = 'home'; try { const t = sessionStorage.getItem('rc-tab'); sessionStorage.removeItem('rc-tab'); if (TABS.includes(t)) tab = t; } catch (e) { }
  showTab(tab); $('#tabs').hidden=false; window.__rcBoot = 2; bootNews(); offlineRow(); warmAnswers(); prepSentences().catch(() => { });
  if (!S.seen && !Object.keys(ST.cards).length) welcome(); else { if (!S.seen) setS('seen', 1); if (celebQ.length) setTimeout(showCeleb, 600); }
  startEffects();
  if (S.fxTilt) enableTilt(true).then(ok => { if (ok) return; let tries = 0; const again = () => { if (!$('#ses').hidden || !$('#lab').hidden) return; if (!S.fxTilt || ++tries > 3) return document.removeEventListener('click', again); /* never over an answer: the system prompt waits for a tap outside a session */ enableTilt(true).then(ok2 => { if (ok2) document.removeEventListener('click', again); }); }; document.addEventListener('click', again); });
  // What start-up found in storage: progress brought back from the second copy, or saved data it could not use.
  if (rs.issue === 'newer') modal(`<div class="insig">${ic('download')}</div><h2>A newer version saved your progress</h2><p>This copy of the app is older, so it will not save anything, to keep that progress safe. Connect to the internet and reopen the app to update it.</p><button class="btn p full" data-act="reboot">Reload</button>`);
  else if (rs.how === 'empty' || rs.how === 'damaged') toast('Progress brought back', 'From the second copy kept on this phone', 'shield');
  else if (rs.how === 'newer') toast('Answers brought back', 'They could not be saved last time', 'shield');
  else if (rs.issue === 'damaged') modal(`<div class="insig">${ic('shield')}</div><h2>Saved progress could not be read</h2><p>The app starts fresh. What it could not read is kept aside on this phone. If you have a backup, import it now: Settings, Offline and data, Import a backup.</p><button class="btn p full" data-act="closeModal">OK</button>`);
  setTimeout(() => { backupNag(); storageNag(); }, 2500);
  // A home-screen app is rarely restarted: it comes back from the background, often on a new day. Bring the screen up to date then.
  // A new day seen while the learner is busy waits until nothing is open; the app also looks once a minute while it stays open.
  let day = dkey(), calendar = calendarKey(), away = null;
  const studying = () => !$('#ses').hidden || labBusy() || trBusy() || guideBusy() || document.body.classList.contains('gaze');
  const rotate = async () => {
    const before = S.theme, mode = S.themeRotate;
    const saved = navigator.onLine === false ? await offlinePaintings() : null;
    if (reloading || document.hidden || studying() || before !== S.theme || mode !== S.themeRotate) return;
    pickTheme(S,undefined,dkey(),saved);
    if (before === S.theme) return;
    applyTheme(); applySettings(); markActiveTheme(); mediaChanged('painting');
    if ($('#secbody [data-k=themeRotate]')) refreshSection();
    else if (TAB === 'set' && !sheetOpen()) settingsSearch($('#setq')?.value || '');
  };
  const busy = () => studying() || sheetOpen() || !$('#modal').hidden;
  const newDay = () => {
    if (busy()) return false;
    const now = calendarKey(), midnight = calendar !== now;
    calendar = now;
    if (dkey() === day) return midnight && !!Object.keys(S.exams||{}).length;
    day = dkey(); const used = useFreezes(); if (used) celebQ.push({ froze: used, st: streak() });
    if (S.themeRotate === 'daily') rotate();
    if (celebQ.length) setTimeout(showCeleb, 600); else setTimeout(backupNag, 1500);
    return true;
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { away = Date.now(); return; }
    const hiddenAt = away; away = null;
    // Home-screen apps often reuse the same document. A browser tab
    // switch, a duplicate visible event or an update reload isn't a launch.
    if (hiddenAt !== null && standalone() && S.themeRotate === 'open' && !studying() && !reloading) rotate();
    if (newDay() || (hiddenAt !== null && !busy() && Date.now() - hiddenAt > 30e3)) refreshView();
  });
  setInterval(() => { if (!document.hidden && newDay()) refreshView(); }, 60e3);
}
// An update reloads the page (offline.js): come back to the same tab.
window.addEventListener('rc-reload', () => { try { sessionStorage.setItem('rc-tab', TAB); } catch (e) { } });
window.__rcBoot = 1;
boot().catch(e => { if (window.__rcBoot !== 2) bootFailed(e); else console.error(e); });
