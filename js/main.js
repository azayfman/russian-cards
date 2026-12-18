// Start-up and every tap handler.
import { $, $$, esc, ic, ruH, clamp, rnd, shuffle, dkey, DAYMS, dstart, plain } from './util.js';
import { ST, S, META, setExamDate, mergeExamDates, DEF, save, flush, setS, logDay, resetSettings, resetMeta, restoreIfEmpty, readLog, clearLog, importLog, saneCard, plainCards } from './store.js';
import { D, CARDS, byL, loadData, deckCards, LESSONS, REV, lessonLabel, lessonName, customDecks, isCustom, CUSTOM0, hasVocab, sayOf, addCustom, removeCustom } from './data.js';
import { stat, markKnown, resetCards, patchCard, reschedule, customQueue, reviewQueue, weakFirst, lessonQueue } from './srs.js';
import { sfx, hap, speak, stopSpeak, actx, ambience, noRuVoice } from './audio.js';
import { useFreezes, streak, celebQ, checkAch } from './game.js';
import { SES, MODES, hooks, startSession, closeSession, quitSession, finish, flipCard, gradeCard, undo, pick, checkWrite, hint, kbPress, matchTap, blitzAns, testTF, sesMenu, showCeleb, showCur, updStressBtn, afterAnswer, announce, sbody, typeCheck, introNext, undoCore } from './session.js';
import { DRILLS, prepDrill, prepSentences, stressTap, tileTap, tileBack, genderPick, buildTap, buildBack, recToggle, recPlay, speakGrade } from './drills.js';
import { ROOT, sheet, sheetUpdate, closeSheet, closeSheets, sheetOpen, dropSheetHandler, modal, closeModal, toast, confirmTap, applyTheme, applySettings, currentTheme, setTilt, noMotion, sheetHead, confetti, tog, seg } from './ui.js';
import { TAB, setTab, VIEWS, refreshView, renderHome, renderCourse, lessonHub, openDeck, deckUpd, customSheet, themeSheet, artSheet, wodState, phraseSheet } from './views.js';
import { BR, renderCards, brRows, brList, openCard, addCardSheet, newCustom, editCustom, deleteCustom, parseLines, bulkSheet, deckChoice, FLAGS } from './browse.js';
import { renderStats } from './stats.js';
import { renderSettings, settingsSearch, SPEC, creditsSheet, sectionSheet, refreshSection, SECTIONS } from './settings.js';
import { grammarSheet, grammarIndex, refSheet } from './grammar.js';
import { THEMES, available, setAvail, themeById } from './themes.js';
import { initFx, enableTilt } from './fx.js';
import { offlineStatus, downloadAll, registerSW } from './offline.js';
import { LAB_ACT, renderLab, labHooks, labOnSet, labBusy, labExport, labImport, labReset } from './lab.js';
import { ICON_ACT, iconApply, iconExport, iconImport, iconClear, iconRestore } from './appicon.js';
import { syncSheet } from './sync.js';
import { openSearch } from './search.js';
import { CONTRAST_ACT } from './contrast.js';
import { COACH_ACT } from './coach.js';
import { mergeStages } from './adaptive.js';
import { mergeEvidence } from './learning.js';
import { TODAY_ACT, todayHooks } from './today.js';
import { OR_ACT, orBoot, orExport, orImport, orReset } from './orus.js';
import { TR_ACT, trHooks, trBusy, trExport, trImport, trReset } from './translate.js';

VIEWS.cards = renderCards; VIEWS.stats = renderStats; VIEWS.set = renderSettings; VIEWS.lab = renderLab;
labHooks.refresh = refreshView; labHooks.tab = () => TAB;
trHooks.refresh = refreshView; trHooks.tab = () => TAB;
hooks.refresh = refreshView; hooks.openCard = openCard; hooks.openDeck = openDeck;
// Run the same session again: the same cards (rebuilt when the session knows how), freshly shuffled for the quiz modes.
// Restarting half-way keeps the same cards; Again after the end draws afresh.
function rerun(s) { const m = s.mode, {today, ...o} = s.opts || {}, src = o.src ? o.src() : s.src || (!s.fin && m !== 'review' && !MODES[m].noCards ? s.q0 : null); closeSession(); return startMode(m, src ? (['cards', 'review', 'test', 'auto'].includes(m) ? src : shuffle(src)) : null, o); }
hooks.restart = () => { const s = SES; if (s) rerun(s); };
// The few settings that matter to the mode in progress, offered in the session's own menu.
const MODE_KEYS = { numbers: ['numKind', 'numMax', 'drillN'], cases: ['caseMode', 'caseSet', 'drillN'], agree: ['caseMode', 'caseSet', 'drillN'], past: ['caseMode', 'drillN'], match: ['matchPairs'], blitz: ['blitzSec'], learn: ['mcN', 'mcSame'], listen: ['listenBy', 'mcN'], write: ['typeDir', 'kbd'], test: ['testN'], stress: ['drillN'], spell: ['drillN', 'kbd'], gender: ['drillN'], pairs: ['drillN'], cloze: ['drillN'], build: ['drillN'], dictation: ['drillN', 'rate'], speak: ['drillN'], alphabet: ['drillN'], script: ['mcN', 'drillN'], auto: ['hfFront', 'hfBack', 'hfRepeat', 'hfEn', 'hfLoop'], review: ['typeInReview', 'revealFirst', 'fourBtn'], cards: ['typeInReview', 'revealFirst', 'fourBtn'] };
hooks.modeOptions = mode => { const keys = MODE_KEYS[mode]; if (!keys) return ''; const all = SECTIONS().flatMap(g => g[2]().filter(Boolean)); return keys.map(k => all.find(r => r.includes(`data-k="${k}"`)) || '').join(''); };
const RESTART_KEYS = new Set(['numKind', 'numMax', 'drillN', 'caseMode', 'caseSet', 'matchPairs', 'blitzSec', 'mcN', 'mcSame', 'listenBy', 'typeDir', 'kbd', 'testN', 'typeInReview', 'revealFirst', 'fourBtn']);
const TABS = ['home', 'course', 'lab', 'cards', 'stats', 'set'];
function showTab(v) {
  setTab(v); for (const k of TABS) $('#v-' + k).hidden = k !== v; $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); $('.tabbar').style.setProperty('--ti', TABS.indexOf(v));
  window.scrollTo(0, 0); const el = $('#v-' + v); el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; refreshView(); if (v === 'set') offlineRow();
}
async function offlineRow() {
  const a = $('#offl'), b = $('#offl2');
  if (!a || !b) return;
  try {
    const s = await offlineStatus();
    if (!a.isConnected) return;
    a.firstChild.textContent = s.ready ? 'Everything is saved for offline use'
      : !s.total ? 'Offline copy is not active in this browser'
      : !s.coreReady ? 'Waiting for the offline course'
      : `${s.done} of ${s.total} files saved for offline use`;
    b.textContent = s.coreReady
      ? `${(s.bytes/1048576).toFixed(0)} MB including paintings and recordings. For offline dictation and listening, install a Russian voice on this device.`
      : 'Keep the app open online until the course is saved. If needed, reopen the app and try again.';
  } catch { a.firstChild.textContent = 'Could not verify the offline copy'; }
}
window.addEventListener('rc-offline-status',offlineRow);
window.addEventListener('rc-offline-progress',e=>{
  const a=$('#offl');
  if (a) a.firstChild.textContent = `Saving paintings and recordings · ${e.detail.done} of ${e.detail.total}`;
});

// ----- data moves
async function doExport(text, filename, title) {
  const bk = /backup/.test(filename);
  try { const f = new File([text], filename, { type: bk ? 'application/json' : 'text/plain' }); if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title }); if (bk) setS('lastBackup', Date.now()); if (TAB === 'set') renderSettings(); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  if (!standalone) try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' })); a.download = filename; document.body.append(a); a.click(); a.remove(); if (bk) setS('lastBackup', Date.now()); toast('Saved', filename, 'check'); if (TAB === 'set') renderSettings(); return; } catch (e) { }
  sheet(`${sheetHead(title)}<p class="note" style="margin:0 0 10px">Copy this text and keep it somewhere safe, such as a note or an email to yourself.</p><textarea class="inp" id="exta" style="min-height:220px;font-size:16px;line-height:1.2" readonly>${esc(text)}</textarea><button class="btn p full" style="margin-top:10px" data-act="copyEx"${bk ? ' data-bk="1"' : ''}>Copy to clipboard</button>`);
}
async function importData(txt, replace, syncing=false) {
  let j; try { j = JSON.parse(txt); } catch (e) { toast('That is not a valid backup', '', 'info'); sfx('err'); return; }
  const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  if (!obj(j) || !obj(j.cards) || (j.v !== 3 && j.v !== 2)) { toast('That is not a backup from this app', '', 'info'); sfx('err'); return; }
  if (replace) {                                    // "Replace all" means exactly that: this device ends up holding the backup and nothing else
    ST.cards = {}; for (const u of ST.custom) removeCustom(u.id); ST.custom.length = 0; ST.decks.length = 0; ST.del = [];
    resetMeta(); if (obj(j.meta)) Object.assign(META, JSON.parse(JSON.stringify(j.meta))); await clearLog();
  }
  let n = 0;
  for (const id in j.cards) { const r = saneCard(j.cards[id]), l = ST.cards[id]; if (!r) continue; if (!l || (r.m || 0) > (l.m || 0)) { ST.cards[id] = r; n++; } }
  const m = obj(j.meta) ? j.meta : {};
  if (replace && obj(j.set)) {
    const set = {}; for (const k in j.set) { const v = j.set[k], d = DEF[k]; if (k in DEF && d != null && (typeof v !== typeof d || Array.isArray(v) !== Array.isArray(d))) continue; set[k] = v; }   // a setting of the wrong kind is left at its default
    for (const k in S) delete S[k]; Object.assign(S, JSON.parse(JSON.stringify(DEF)), set); S.types = Object.assign({}, DEF.types, obj(set.types) ? set.types : null); if (!(set.fcV >= 2)) plainCards(S);
    if (!Array.isArray(S.lessons)) S.lessons = DEF.lessons.slice(); S.lessons = S.lessons.filter(x => typeof x === 'number');
    if (!THEMES.some(t => t.id === S.theme)) S.theme = DEF.theme;
  }
  for (const k of ['ach', 'log', 'best', 'tot', 'quests', 'frozen', 'seenTips', 'lessonTests']) if (!obj(META[k])) META[k] = {};      // a damaged backup must not leave these broken
  if (typeof META.xp !== 'number' || !(META.xp >= 0)) META.xp = 0; if (typeof META.freezes !== 'number') META.freezes = 0;
  for (const k in META.log) if (!obj(META.log[k])) delete META.log[k];
  META.xp = Math.max(META.xp, +m.xp || 0); for (const k in obj(m.ach) ? m.ach : {}) if (typeof m.ach[k] === 'number') META.ach[k] = Math.min(META.ach[k] || 9e15, m.ach[k]);
  for (const k in obj(m.log) ? m.log : {}) { const a = META.log[k], b = m.log[k]; if (obj(b) && (!a || (b.n || 0) > (a.n || 0))) META.log[k] = b; }
  for (const k in obj(m.best) ? m.best : {}) { const a = META.best[k], b = m.best[k]; META.best[k] = a == null ? b : /^m\d/.test(k) ? Math.min(a, b) : Math.max(a, b); }
  for (const k in obj(m.tot) ? m.tot : {}) { const a = META.tot[k], b = m.tot[k]; if (typeof b === 'number') META.tot[k] = Math.max(a || 0, b); else if (b && typeof b === 'object') META.tot[k] = Object.assign({}, b, a); else if (b && !a) META.tot[k] = b; }
  Object.assign(META.frozen, obj(m.frozen) ? m.frozen : {}); for(const [id,test] of Object.entries(m.lessonTests||{})) {
    if (!obj(test) || !/^\d+$/.test(id)) continue;
    const prev=META.lessonTests[id];
    if (Number.isFinite(test.best)) META.lessonTests[id]={...(!prev || test.at>prev.at?test:prev),best:Math.max(test.best,prev?.best||0)};
  } META.freezes = Math.max(META.freezes || 0, +m.freezes || 0);
  for (const k in META.best) if (typeof META.best[k] !== 'number') delete META.best[k];
  for (const k in META.lessonTests) { const T = META.lessonTests[k]; if (!obj(T) || typeof T.best !== 'number') delete META.lessonTests[k]; else for (const f in T) if (typeof T[f] !== 'number') delete T[f]; }
  for (const k in META.log) { const L = META.log[k]; for (const f of ['n', 'c', 'xp', 't', 'nw', 'rv']) if (typeof L[f] !== 'number') L[f] = 0; }
  const have = new Set(ST.custom.map(u => u.id)), del = new Set([...(ST.del || []), ...(Array.isArray(j.del) ? j.del.filter(x => typeof x === 'string') : [])]); ST.del = [...del];
  for (const d of Array.isArray(j.decks) ? j.decks : []) if (obj(d) && typeof d.id === 'number' && typeof d.name === 'string' && !ST.decks.some(x => x.id === d.id)) ST.decks.push(d);
  for (const u of Array.isArray(j.custom) ? j.custom : []) if (obj(u) && typeof u.id === 'string' && typeof u.ru === 'string' && typeof u.en === 'string' && !have.has(u.id) && !del.has(u.id)) { ST.custom.push(u); if (D && !CARDS[u.id]) addCustom(u); }
  if (syncing) {
    // Only a change on a newer device should supersede an existing custom card.
    for (const u of ST.custom.slice()) if (del.has(u.id)) { removeCustom(u.id); ST.custom.splice(ST.custom.indexOf(u),1); delete ST.cards[u.id]; }
    for (const u of j.custom||[]) {
      const prev=ST.custom.find(c=>c.id===u.id);
      if (prev && u.modified>(prev.modified||0) && typeof u.ru==='string' && typeof u.en==='string') {removeCustom(u.id);Object.assign(prev,u);addCustom(prev);}
    }
    if (m.td?.d===dkey() && (!META.td || META.td.d!==dkey() || (m.td.updated||0)>(META.td.updated||0))) META.td=m.td;
    mergeExamDates(j.exams, m.examUpdates);
  }
  if (Array.isArray(j.revlog)) await importLog(j.revlog);
  if (replace) delete META.evidence;
  mergeEvidence(m.evidence); mergeStages(m.stages);
  if (obj(j.lab)) labImport(j.lab, replace); else if (replace) labReset();
  if (obj(j.tr)) trImport(j.tr, replace); else if (replace) trReset();
  if (obj(j.or)) orImport(j.or, replace); else if (replace) orReset();
  if (typeof j.icon === 'string') await iconImport(j.icon, !replace); else if (replace && j.icon === null) iconClear();      // the app icon travels with a backup; merging keeps an icon this device already has
  save('both'); flush(); if (syncing) {refreshView();return;} applyTheme(true); applySettings(); closeSheet(); refreshView(); toast('Backup imported', n + ' card records', 'check'); sfx('done');
}
function reminderFile() {
  const t = S.remindAt || '19:00', [h, m] = t.split(':').map(Number), d = new Date(); d.setHours(h, m, 0, 0); const p = n => String(n).padStart(2, '0'), stamp = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + 'T' + p(h) + p(m) + '00';
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Russian cards//EN', 'BEGIN:VEVENT', 'UID:russian-cards-daily@local', 'DTSTAMP:' + stamp, 'DTSTART:' + stamp, 'DURATION:PT15M', 'RRULE:FREQ=DAILY', 'SUMMARY:Русский: today’s cards', 'DESCRIPTION:Open the Russian app and clear today’s reviews.', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Русский: today’s cards', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
function welcome() {
  sheet(`<div class="sph" style="position:static"><h2 class="ru">Добро́ пожа́ловать</h2></div><p style="margin-bottom:14px;color:var(--mute)">A few quick choices and you are ready. You can change all of them later in Settings.</p>
  <div class="grp"><div class="row"><span>My current lesson</span><select class="inp" id="wcur">${LESSONS().filter(n => !isCustom(n)).map(n => `<option value="${n}"${n === S.cur ? ' selected' : ''}>${lessonLabel(n)} · ${esc(lessonName(n))}</option>`).join('')}</select></div>
  <button class="row" id="wknow" data-act="wtog"><span>I already know the earlier lessons<small>Schedule checkups over the coming weeks. These words count as prior knowledge until tested.</small></span><i class="sw"></i></button>
  <button class="row" id="wverb" data-act="wtog"><span>Add verb conjugation cards<small>A card for every verb in the lesson, with all its forms</small></span><i class="sw"></i></button>
  <button class="row" id="wamb" data-act="wtog"><span>Ambient soundscape<small>Fire, wind or birdsong under each painting. Button sounds are on either way</small></span><i class="sw"></i></button>
  <div class="row"><span>Daily goal<small>Cards per day</small></span><div class="step"><button data-act="step" data-k="goal" data-d="-1" aria-label="Less">−</button><output id="o-goal">${S.goal}</output><button data-act="step" data-k="goal" data-d="1" aria-label="More">+</button></div></div></div>
  <button class="btn p full" style="margin-top:16px" data-act="wgo">Start studying</button>`, () => { S.seen = 1; save(); refreshView(); });
}
const earlier = () => { const ids = []; for (const n of LESSONS()) if (n < S.cur && !isCustom(n)) for (const c of byL[n] || []) if (stat(c.id) === 'new') ids.push(c.id); return ids; };
function lessonSel(n) { const rv = REV(n); return rv || [n]; }
async function startMode(mode, cards, opts) {
  if (mode === 'verbs') { const vs = deckCards({ types: { v: false, c: true, f: false } }); return startSession('write', shuffle(cards || vs).slice(0, S.drillN || 15), opts); }
  if ((mode === 'pairs' || mode === 'past') && !cards) cards = shuffle(deckCards({ types: { v: false, c: true, f: false } }));
  if (MODES[mode] && MODES[mode].drill) { try { await prepDrill(mode); } catch (e) { } }
  if (!MODES[mode]) return; startSession(mode, cards, opts);
}

// ----- actions
const ACT = {
  syncDevices() { syncSheet(state=>importData(JSON.stringify(state),false,true)); },
  globalSearch: openSearch,
  focusMode(){setS('focusMode',!S.focusMode);applyTheme(true);applySettings();refreshView();},
  tab(el) { if (TAB === el.dataset.v) { window.scrollTo({ top: 0, behavior: noMotion() ? 'auto' : 'smooth' }); return; } showTab(el.dataset.v); sfx('tab'); hap(); },
  themes() { themeSheet(); }, art() { artSheet(); },
  gaze() { closeSheets(); const t = currentTheme(); $('#gazecap').innerHTML = esc(t.name) + '<small>' + esc(t.artist) + (t.year ? ', ' + t.year : '') + ' · tap anywhere to return</small>'; document.body.classList.add('gaze'); $('#gaze').hidden = false; sfx('theme'); },
  ungaze() { document.body.classList.remove('gaze'); $('#gaze').hidden = true; sfx('close'); refreshView(); },
  theme(el) { const id = el.dataset.id; if (S.theme === id) return; setS('theme', id); (META.tot.themes ??= {})[id] = 1; applyTheme(); applySettings(); $$('.tcard').forEach(b => b.classList.toggle('on', b.dataset.id === id)); const c = $('#thcap'); if (c) c.textContent = currentTheme().name + ' · ' + currentTheme().artist; sfx('theme'); hap('ok'); announce(checkAch(false)); },
  start(el) { startMode(el.dataset.m); }, moreNew() { const L = logDay(); L.xn = (L.xn || 0) + 10; save(); startSession('review'); },
  deck() { openDeck(); }, closeSheet() { closeSheet(); }, closeModal() { closeModal(); sfx('tap'); if (celebQ.length) setTimeout(showCeleb, 250); },
  lesson(el) { const n = +el.dataset.n, set = new Set(S.lessons), rv = REV(n); if (rv) { const all = rv.every(x => set.has(x)); rv.forEach(x => all ? set.delete(x) : set.add(x)); } else set.has(n) ? set.delete(n) : set.add(n); S.lessons = [...set]; save(); sfx(set.has(n) ? 'on' : 'off'); hap(); deckUpd(); },
  dq(el) { const q = el.dataset.q, all = LESSONS().filter(n => !isCustom(n)); S.lessons = q === 'now' ? [S.cur] : q === 'upto' ? all.filter(n => n <= S.cur) : q === 'all' ? all.concat(customDecks().map(d => d.id).filter(id => byL[id])) : []; save(); sfx('seg'); hap(); deckUpd(); },
  dmod(el) { const ls = D.mods[+el.dataset.i][1].filter(n => hasVocab(n)), all = ls.every(n => S.lessons.includes(n)), set = new Set(S.lessons); ls.forEach(n => all ? set.delete(n) : set.add(n)); S.lessons = [...set]; save(); sfx('seg'); hap(); deckUpd(); },
  dtype(el) { S.types[el.dataset.k] = !S.types[el.dataset.k]; save(); sfx(S.types[el.dataset.k] ? 'on' : 'off'); hap(); deckUpd(); }, dstat(el) { S.status = el.dataset.v; save(); sfx('seg'); hap(); deckUpd(); },
  wod() { const W = wodState(), c = CARDS[W.id]; if (!c) return; W.open = !W.open; speak(c.ru, { force: true }); hap(); $('.wod .m').textContent = W.open ? c.en : 'Tap to see what it means'; },
  say(el) { const b = el.closest('.lbig') || (el.classList.contains('lbig') ? el : null); b && b.classList.add('playing'); speak(el.dataset.say, { force: true, rate: +el.dataset.rate || 1, tts: !!el.dataset.tts }).then(() => b && b.classList.remove('playing')); hap(); },
  // course
  lessonHub(el) { lessonHub(+el.dataset.n); }, grammar(el) { grammarSheet(+el.dataset.n).then(ok => { if (ok === false) toast('No grammar notes for this lesson yet', '', 'info'); }); }, grammarIndex() { grammarIndex(); }, gref(el) { refSheet(el.dataset.id); },
  lStudy(el) { const n = +el.dataset.n, ls = lessonSel(n), q = lessonQueue(ls); closeSheets(); if (q.length) startSession('review', q, { lesson: n, src: () => lessonQueue(ls) }); else { toast('Nothing due in this lesson', 'Here are its cards to look through', 'info'); startSession('cards', deckCards({ lessons: ls, types: { v: true, c: false, f: false } }), { lesson: n }); } },
  lSent(el) { closeSheets(); startMode(el.dataset.m, null, { lesson: +el.dataset.n }); },
  phrases(el) { phraseSheet(+el.dataset.n); },
  phShow(el) { const on = !el.classList.contains('on'); el.classList.toggle('on', on); el.setAttribute('aria-pressed', on); $$('#sheet .phr').forEach(r => r.classList.toggle('open', on)); sfx('tap'); },
  phRow(el) { el.classList.toggle('open'); sfx('tap'); },
  lMode(el) { const ls = lessonSel(+el.dataset.n), m = el.dataset.m; let cs = m === 'verbs' ? deckCards({ lessons: ls, types: { v: false, c: true, f: false } }) : deckCards({ lessons: ls, types: { v: true, c: false, f: false } }); if (m !== 'cards') cs = shuffle(cs); closeSheets(); startMode(m, cs.slice(0, 200), { lesson: +el.dataset.n }); },
  lTest(el) { const n = +el.dataset.n, ls = lessonSel(n), cs = deckCards({ lessons: ls, types: { v: true, c: false, f: false } }); closeSheets(); startSession('test', cs, { lesson: n, n: Math.min(cs.length, S.testN) }); },
  lDeck(el) { const ls = lessonSel(+el.dataset.n), set = new Set(S.lessons), all = ls.every(x => set.has(x)); ls.forEach(x => all ? set.delete(x) : set.add(x)); S.lessons = [...set]; save(); el.classList.toggle('on', !all); sfx(all ? 'off' : 'on'); hap(); },
  lCur(el) { const n = +el.dataset.n; if (S.cur === n) return; setS('cur', n); el.classList.add('on'); sfx('on'); hap(); toast('Current lesson set', 'Lesson ' + lessonLabel(n), 'check'); },
  custom() { customSheet(); },
  homeTab(el) { setS('homeTab', el.dataset.v); sfx('seg'); hap(); const y = scrollY; renderHome(); window.scrollTo(0, y); },
  examCram(el) { const n = +el.dataset.n, cs = weakFirst(deckCards({ lessons: lessonSel(n), types: { v: true, c: false, f: false } })).slice(0, 30); if (!cs.length) return; closeSheets(); startSession('cards', cs, { lesson: n }); },
  examClear(el) { setExamDate(el.dataset.n,''); sfx('off'); if (sheetOpen()) lessonHub(+el.dataset.n); else refreshView(); },
  cstudy(el) { const k = el.dataset.q; let cs; if (k === 'cram') cs = shuffle(deckCards({ lessons: [S.cur], types: { v: true, c: false, f: false } })); else if (k === 'preview') cs = reviewQueue().nw.concat(deckCards().filter(c => stat(c.id) === 'new')).filter((c, i, a) => a.indexOf(c) === i).slice(0, 30); else cs = customQueue(k); if (!cs.length) { toast('Nothing to study there', '', 'info'); sfx('err'); return; } closeSheets(); startSession(k === 'ahead' ? 'review' : 'cards', cs.slice(0, 100), k === 'preview' ? { noSrs: true } : k === 'ahead' ? { src: () => customQueue('ahead').slice(0, 100) } : {}); },
  // session
  quit() { quitSession(); sfx('close'); }, flip() { flipCard(); }, typeCheck() { typeCheck(); }, introGo() { introNext(false); }, introKnow() { introNext(true); }, grade(el) { gradeCard(+el.dataset.g); }, undo() { undo(); },
  star() { const s = SES, c = s && s.q[s.pos]; if (!c || !CARDS[c.id]) return; const on = !ST.cards[c.id]?.st; patchCard(c.id, { st: on ? 1 : null }); $$('.star', sbody).forEach(b => b.classList.toggle('on', on)); sfx(on ? 'star' : 'tap'); hap(); },
  qStress() { setS('stress', !S.stress); applySettings(); updStressBtn(); sfx(S.stress ? 'on' : 'off'); hap(); toast(S.stress ? 'Stress marks on' : 'Stress marks off', S.stress ? 'The stressed vowel is marked' : ''); },
  sesMenu() { sesMenu(); }, restart() { closeSheets(); hooks.restart(); }, endNow() { closeSheets(); quitSession(); },
  again() { const s = SES; if (!s) return; if (s.mode === 'match' && !s.fin) return MODES.match.show(); rerun(s); },
  redo() { const cs = [...SES.missed.values()].filter(c => CARDS[c.id]), m = ['review', 'test', 'blitz', 'match', 'auto'].includes(SES.mode) || MODES[SES.mode].noCards ? 'cards' : SES.mode; closeSession(); if (cs.length) startMode(m, shuffle(cs)); },
  pick(el) { pick(+el.dataset.i); }, cont() { const s = SES; if (s && s.go) { const g = s.go; s.go = null; sfx('tap'); g(); } }, check() { checkWrite(false); }, skip() { checkWrite(true); }, hint() { hint(); },
  override() { const s = SES, q = s && s.cur; if (!q || !q.done || !q.base) return; if (!undoCore()) return; s.tries[q.base.id] = Math.max(0, (s.tries[q.base.id] || 1) - 1); const r = $('#res'); if (r) r.innerHTML = '<div class="res ok"><b>Counted as correct</b></div>'; const i = $('#tin'); if (i) i.className = 'tin ok' + (q.ruAns ? ' ru' : ''); afterAnswer(q, true, { typed: true, xp: 12, stay: true }); },
  kb(el) { kbPress(el.dataset.k); }, mt(el) { matchTap(+el.dataset.i); }, tf(el) { blitzAns(el.dataset.v === '1'); }, ttf(el) { testTF(el.dataset.v === '1'); },
  hfPlay() { const s = SES; s.playing = !s.playing; s.tok++; stopSpeak(); showCur(); }, hfPrev() { const s = SES; s.tok++; stopSpeak(); s.pos = Math.max(0, s.pos - 1); s.cleared = Math.max(0, s.cleared - 1); showCur(); }, hfNext() { const s = SES; s.tok++; stopSpeak(); s.pos++; s.cleared++; showCur(); },
  sy(el) { stressTap(+el.dataset.i); }, tl(el) { tileTap(+el.dataset.i); }, untl(el) { tileBack(+el.dataset.k); }, btl(el) { buildTap(+el.dataset.i); }, unbtl(el) { buildBack(+el.dataset.k); }, gpick(el) { genderPick(el.dataset.g); },
  rec() { recToggle(); }, recPlay() { recPlay(); }, spk(el) { speakGrade(+el.dataset.g); },
  // cards
  card(el) { if (CARDS[el.dataset.id]) openCard(el.dataset.id); },
  cstar(el) { const id = el.dataset.id; patchCard(id, { st: ST.cards[id]?.st ? null : 1 }); sfx('star'); hap(); openCard(id, true); }, csusp(el) { const id = el.dataset.id; patchCard(id, { su: ST.cards[id]?.su ? null : 1 }); sfx('seg'); hap(); openCard(id, true); },
  cflag(el) { const id = el.dataset.id, f = ((ST.cards[id]?.fl || 0) + 1) % FLAGS.length; patchCard(id, { fl: f || null }); sfx('seg'); hap(); openCard(id, true); },
  cknown(el) { markKnown([el.dataset.id]); toast('Marked as known', '', 'check'); sfx('good'); openCard(el.dataset.id, true); }, creset(el) { resetCards([el.dataset.id]); toast('Progress reset for this card'); sfx('seg'); openCard(el.dataset.id, true); },
  cdue(el) { reschedule(el.dataset.id, +el.dataset.d); toast(+el.dataset.d ? 'Moved a week out' : 'Due today', '', 'clock'); sfx('seg'); openCard(el.dataset.id, true); },
  cedit(el) { addCardSheet(el.dataset.id); }, cdel(el) { confirmTap(el, () => { deleteCustom(el.dataset.id); closeSheet(); toast('Card deleted'); }); },
  brMore() { BR.limit += 100; brRows(); }, brSort(el) { BR.sort = el.dataset.v; BR.limit = 60; $$('[data-act=brSort]').forEach(b => b.classList.toggle('on', b === el)); sfx('seg'); hap(); brRows(); }, addCard() { addCardSheet(); }, brBulk() { bulkSheet(); },
  addOne() { if (!$('#acr').value.trim() || !$('#ace').value.trim()) { toast('Fill in both sides', '', 'info'); sfx('err'); return; } const d = deckChoice(); if (d == null) return; const u = newCustom($('#acr').value, $('#ace').value, d, $('#acx').value, $('#acxe').value); if (!u) { toast('Fill in both sides', '', 'info'); sfx('err'); return; } save(); $('#acr').value = $('#ace').value = $('#acx').value = $('#acxe').value = ''; toast('Card added', 'It is in “' + lessonName(d) + '”', 'check'); sfx('pop'); announce(checkAch(false)); try { $('#acr').focus(); } catch (e) { } },
  saveEdit(el) { if (!$('#acr').value.trim() || !$('#ace').value.trim()) { toast('Fill in both sides', '', 'info'); sfx('err'); return; } const d = deckChoice(); if (d == null) return; if (!editCustom(el.dataset.id, $('#acr').value, $('#ace').value, d, $('#acx').value, $('#acxe').value)) { toast('Fill in both sides', '', 'info'); sfx('err'); return; } closeSheet(); toast('Card saved', '', 'check'); sfx('good'); },
  addBulk() { if (!parseLines($('#acb').value).length) { toast('No lines to add', 'Use: русский = english', 'info'); sfx('err'); return; } const d = deckChoice(); if (d == null) return; let n = 0; for (const [a, b] of parseLines($('#acb').value)) if (newCustom(a, b, d)) n++; if (!n) { toast('No lines to add', 'Use: русский = english', 'info'); sfx('err'); return; } save(); closeSheet(); toast(n + ' card' + (n > 1 ? 's' : '') + ' added', 'They are in “' + lessonName(d) + '”', 'check'); sfx('done'); announce(checkAch(false)); },
  addFile() { const f = $('#acf').files[0]; if (!f) { toast('Choose a file first', '', 'info'); return; } const d = deckChoice(); if (d == null) return; f.text().then(t => { let n = 0; for (const [a, b] of parseLines(t)) if (newCustom(a, b, d)) n++; if (!n) { toast('No cards found in that file', 'One card per line: Russian, tab, English', 'info'); sfx('err'); return; } save(); closeSheet(); toast(n + ' cards imported', 'They are in “' + lessonName(d) + '”', 'check'); sfx('done'); announce(checkAch(false)); }); },
  bulk(el) {
    const b = el.dataset.b, cs = brList(), ids = cs.map(c => c.id), run = () => {
      if (b === 'study') { closeSheets(); return startSession('cards', cs.slice(0, 200)); } if (b === 'test') { closeSheets(); return startSession('test', cs.filter(c => c.t !== 'f')); }
      if (b === 'export') { closeSheet(); return doExport(cs.map(c => plain(c.ru) + '\t' + c.en).join('\n'), 'russian-cards.txt', 'Cards as text'); }
      if (b === 'known') markKnown(ids, true); else if (b === 'reset') resetCards(ids); else ids.forEach(id => { if (b === 'star') patchCard(id, { st: 1 }); else if (b === 'unstar') { if (ST.cards[id]?.st) patchCard(id, { st: null }); } else if (b === 'susp') patchCard(id, { su: 1 }); else if (ST.cards[id]?.su) patchCard(id, { su: null }); });
      closeSheet(); toast('Done', ids.length + ' cards updated', 'check'); sfx('good');
    }; el.dataset.confirm ? confirmTap(el, run) : run();
  },
  // settings
  set(el) {
    const k = el.dataset.k, t = el.dataset.t;
    if (t === 'tog') { setS(k, !S[k]); el.classList.toggle('on', !!S[k]); el.setAttribute('aria-checked', !!S[k]); sfx(S[k] ? 'on' : 'off'); }
    else { const v = el.dataset.num ? +el.dataset.v : el.dataset.v; setS(k, v); $$('button', el.parentNode).forEach(b => b.classList.toggle('on', b === el)); sfx('seg'); }
    hap(); onSet(k);
  },
  step(el) { const k = el.dataset.k, sp = SPEC[k] || [1, 300, 1], v = clamp(S[k] + (+el.dataset.d) * sp[2], sp[0], sp[1]); if (v === S[k]) { hap('bad'); sfx('err'); return; } setS(k, v); if (SES && !SES.fin && RESTART_KEYS.has(k)) SES.restartOnClose = true; $$('#o-' + k).forEach(o => o.textContent = v + (sp[3] ? (sp[3] === '%' ? '%' : ' ' + sp[3]) : '')); sfx('step'); hap(); },
  setSec(el) { sectionSheet(+el.dataset.i); offlineRow(); },
  testVoice() { speak('Здра́вствуйте! Как дела́?', { force: true, tts: true }); if (noRuVoice()) toast('No Russian voice found', 'Add one in Settings → Accessibility → Spoken Content → Voices', 'info'); },
  testSounds() { const seq = ['tap', 'on', 'off', 'flip', 'good', 'easy', 'hard', 'again', 'wrong', 'pop', 'combo', 'ach', 'done']; seq.forEach((n, i) => setTimeout(() => sfx(n, i), i * 520)); },
  audioCredits() { creditsSheet(); },
  markBefore(el) { confirmTap(el, () => { const ids = earlier(); markKnown(ids, true); toast(ids.length + ' words marked as known', 'Lessons before ' + lessonLabel(S.cur), 'check'); sfx('done'); }); },
  async export() { let rows = []; try { rows = await readLog(); } catch (e) { } doExport(JSON.stringify({ ...ST, revlog: rows, lab: labExport(), tr: trExport(), or: orExport(), icon: iconExport(), exported: new Date().toISOString() }), 'russian-cards-backup-' + dkey() + '.json', 'Backup'); },
  exportDeck() { doExport(deckCards().map(c => plain(c.ru) + '\t' + c.en).join('\n'), 'russian-deck.txt', 'Deck as text'); },
  copyEx(el) { const t = $('#exta'), bk = !!el.dataset.bk; try { navigator.clipboard.writeText(t.value).then(() => { if (bk) setS('lastBackup', Date.now()); toast('Copied', bk ? 'Paste it somewhere outside this phone' : '', 'check'); }, () => { t.select(); toast('Select all and copy', '', 'info'); }); } catch (e) { t.select(); } },
  import() { sheet(`${sheetHead('Import a backup')}<input type="file" id="impf" accept=".json,application/json,text/plain" class="inp" style="padding:10px"><div class="mod">Or paste the backup text</div><textarea class="inp" id="impt" style="min-height:140px"></textarea><div class="frow" style="margin-top:10px"><button class="btn s" data-act="impGo" data-r="1">Replace all</button><button class="btn p" data-act="impGo">Merge</button></div><p class="note">Merge keeps whichever record is newer for each card.</p>`); },
  impGo(el) { const f = $('#impf').files[0], r = !!el.dataset.r; if (f) f.text().then(t => importData(t, r)); else importData($('#impt').value, r); },
  resetDeck(el) { confirmTap(el, () => { resetCards(deckCards().map(c => c.id)); toast('Deck progress reset'); refreshView(); }); },
  resetAll(el) { confirmTap(el, async () => { ST.cards = {}; resetMeta(); await clearLog(); labReset(); trReset(); orReset(); save('both'); toast('All progress reset'); refreshView(); }); },
  resetSet(el) { confirmTap(el, () => { resetSettings(['lessons', 'types', 'cur', 'seen', 'lastBackup', 'exams']); applyTheme(true); applySettings(); refreshView(); refreshSection(); toast('Settings restored'); }); },
  async offline(el) {
    if (el.disabled) return;
    el.disabled=true;
    try {
      const r = await downloadAll(), status = await offlineStatus();
      if (status.ready && !r.failed) {
        toast('Everything is saved','Study offline on this device','check');
        sfx('done');
      } else if (!status.coreReady) {
        toast('Offline course is not ready','Reopen the app online to finish saving it','info');
      } else {
        toast('Course saved',`${Math.max(r.failed,status.total-status.done)} media files left. Reconnect to finish downloading.`,'info');
      }
    } catch { toast('Could not save for offline use','Check the connection and try again','info'); }
    finally { el.disabled=false; offlineRow(); }
  },
  reminder() { sheet(`${sheetHead('Daily reminder')}<p class="note" style="margin:-6px 4px 12px">Web apps on iPhone cannot schedule their own notifications without a server, so this adds a repeating event with an alert to your Calendar instead. Delete the event there to stop it.</p><div class="grp"><div class="row"><span>Remind me at</span><input class="inp" type="time" id="remt" value="${esc(S.remindAt || '19:00')}" style="max-width:140px"></div></div><button class="btn p full" style="margin-top:14px" data-act="reminderGo">Add to Calendar</button>`, null, { push: sheetOpen() }); },
  reminderGo() { const t = $('#remt').value || '19:00'; setS('remindAt', t); closeSheet(); doExport(reminderFile(), 'russian-reminder.ics', 'Daily reminder'); },
  reboot() { location.reload(); },
  wtog(el) { el.classList.toggle('on'); sfx(el.classList.contains('on') ? 'on' : 'off'); hap(); },
  wgo() { const know = $('#wknow').classList.contains('on'); S.cur = +$('#wcur').value || S.cur; S.lessons = [S.cur]; S.types.c = $('#wverb').classList.contains('on'); S.ambience = $('#wamb').classList.contains('on'); if (know) markKnown(earlier(), true); S.seen = 1; save('both'); closeSheet(); sfx('done'); confetti(70); ambience(); },
};
Object.assign(ACT, CONTRAST_ACT, COACH_ACT, LAB_ACT, ICON_ACT, TODAY_ACT);
Object.assign(ACT, OR_ACT, TR_ACT);
// Refresh once when a learning step becomes due, even if Study stays open.
let dueTimer;
window.addEventListener('rc-next-due', e => {
  clearTimeout(dueTimer);
  if (Number.isFinite(e.detail)) dueTimer = setTimeout(() => todayHooks.refresh(), Math.min(2147483000, Math.max(100, e.detail - Date.now() + 100)));
});
todayHooks.refresh = () => { if (TAB === 'home' && !SES && !labBusy() && !trBusy()) renderHome(); };
function onSet(k) {
  if (k.startsWith('lab')) labOnSet(k);
  if (SES && !SES.fin && RESTART_KEYS.has(k)) SES.restartOnClose = true;
  if (k === 'focusMode' || k === 'theme' || k === 'accent' || k === 'highContrast') applyTheme(true); applySettings();
  if (k === 'stress' || k === 'stressTint') updStressBtn(); if (k === 'haptics') hap('ok'); if (k === 'confetti' && S.confetti) confetti(60);
  if (k === 'fxTilt') setTilt(S.fxTilt); if (k === 'ambience' || k === 'sfx') ambience();
  if (['algo', 'srs', 'fx', 'accent', 'cardStyle', 'theme', 'themeRotate'].includes(k)) { if (refreshSection()) offlineRow(); else if (TAB === 'set' && !sheetOpen()) settingsSearch($('#setq') ? $('#setq').value : ''); }
  if (sheetOpen() && $('#spc [data-act=dq]')) deckUpd();
  if (SES && !SES.fin && ['dir', 'textSize', 'notes', 'stress', 'showTimer'].includes(k) && (SES.mode === 'review' || SES.mode === 'cards') && k === 'dir') { SES.q.forEach(c => delete c._d); showCur(); }
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el) { if (el.disabled) return; const f = ACT[el.dataset.act]; if (f) { if (!el.closest('#ses,#lab,.row,.seg,.step,.tcard,.gb,.opt,.mt,.tl,.sy,.kbd,#tabs,.chip') && !['closeModal', 'quit', 'cont'].includes(el.dataset.act)) sfx('tap'); f(el, e); return; } }
  if (e.target.id === 'sheet') { closeSheet(); return; }
  if (e.target.closest('[data-no-flip]')) return;
  const fc = e.target.closest('#fc'); if (fc && SES && S.tapFlip && SES.mode !== 'auto' && !(SES.dragged && Date.now() - SES.dragged < 350)) flipCard();
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'brq') { BR.q = t.value; BR.limit = 60; brRows(); }
  else if (t.id === 'setq') settingsSearch(t.value);
  else if (t.type === 'range' && t.dataset.k) { const k = t.dataset.k, v = +t.value; setS(k, v); const o = $('#o-' + k); if (o && SPEC[k]) o.textContent = SPEC[k][3](v); if (k === 'vol') sfx('slide'); if (['scrim', 'fxIntensity', 'fxDensity', 'ambVol'].includes(k)) { applySettings(); } }
  else if (t.id === 'cnote') { clearTimeout(t._t); t._t = setTimeout(() => patchCard(t.dataset.id, { no: t.value.trim() || null }), 400); }
  else if (t.classList.contains('tin') && !t.readOnly) sfx('key');
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'brL') { BR.lesson = t.value; BR.limit = 60; brRows(); } else if (t.id === 'brT') { BR.type = t.value; BR.limit = 60; brRows(); } else if (t.id === 'brS') { BR.status = t.value; BR.limit = 60; brRows(); }
  else if (t.id === 'examdate') { const n = t.dataset.n; setExamDate(n,t.value); sfx('on'); toast(t.value ? 'Test date saved' : 'Test date cleared', t.value ? 'A countdown will show on the Study screen' : '', 'calendar'); }
  else if (t.tagName === 'SELECT' && t.dataset.k) { setS(t.dataset.k, t.dataset.num ? +t.value : t.value); sfx('seg'); onSet(t.dataset.k); if (t.dataset.k === 'voice') ACT.testVoice(); if (t.dataset.k === 'soundPack') sfx('done'); }
  else if (t.tagName === 'INPUT' && t.type !== 'range' && t.dataset.k && (t.dataset.k === 'steps' || t.dataset.k === 'relearnSteps')) { const v = t.value.split(/[\s,]+/).map(Number).filter(x => x > 0 && x < 10000).join(' '); setS(t.dataset.k, v || DEF[t.dataset.k]); t.value = S[t.dataset.k]; }
  else if (t.type === 'range' && t.dataset.k === 'rate') ACT.testVoice(); else if (t.type === 'range' && t.dataset.k === 'vol') sfx('good');
});
document.addEventListener('focusin', e => { if (SES && e.target.classList && e.target.classList.contains('tin')) SES.kin = e.target; });
document.addEventListener('keydown', e => {
  const s = SES, k = e.key, inField = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if (k === 'Escape') { if (!$('#modal').hidden) return ACT.closeModal(); if (sheetOpen()) return closeSheet(); if (s) return quitSession(); return; }
  if (!s || sheetOpen() || !$('#modal').hidden) return;
  if (k === 'Enter') { if (s.go) { e.preventDefault(); return ACT.cont(); } if (inField && e.target.classList.contains('cji')) { e.preventDefault(); const a = $$('.cji', sbody), i = a.indexOf(e.target); if (i < a.length - 1) a[i + 1].focus(); else checkWrite(false); return; } if (inField && e.target.id === 'tin') { e.preventDefault(); return (s.mode === 'review' || s.mode === 'cards') ? typeCheck() : checkWrite(false); } }
  if (inField || !S.keys || e.metaKey || e.ctrlKey || e.altKey) return; if (s.fin) return; const m = s.mode;
  if (m === 'review' || m === 'cards') { if (k === ' ' || k === 'Enter') { e.preventDefault(); flipCard(); } else if (k >= '1' && k <= '4') gradeCard(S.fourBtn ? +k : (k === '1' ? 1 : 3)); else if (k === 'ArrowRight') gradeCard(3); else if (k === 'ArrowLeft') gradeCard(1); else if (k === 'ArrowUp') { e.preventDefault(); gradeCard(4); } else if (k === 'ArrowDown') { e.preventDefault(); gradeCard(2); } else if (k === 'u' || k === 'U' || k === 'г' || k === 'Backspace') { e.preventDefault(); undo(); } else if (k === 's' || k === 'S') ACT.star(); else if (k === 'p' || k === 'P') speak(sayOf(s.q[s.pos]), { force: true }); }
  else if (m === 'blitz') { if (k === 'ArrowLeft') blitzAns(false); if (k === 'ArrowRight') blitzAns(true); }
  else if (m === 'auto' && k === ' ') { e.preventDefault(); ACT.hfPlay(); }
  else if (s.cur && s.cur.tf) { if (k === 'ArrowLeft') testTF(false); if (k === 'ArrowRight') testTF(true); }
  else if (s.cur && s.cur.gq && k >= '1' && k <= '3') genderPick('mfn'[+k - 1]);
  else if (k >= '1' && k <= '6' && s.cur && s.cur.opts && +k <= s.cur.opts.length) pick(+k - 1);
});
if (window.visualViewport) { const vv = visualViewport, f = () => { const e = $('#ses'); if (!SES) { e.style.height = e.style.top = ''; e.style.bottom = ''; return; } e.style.height = vv.height + 'px'; e.style.top = vv.offsetTop + 'px'; e.style.bottom = 'auto'; }; vv.addEventListener('resize', f); vv.addEventListener('scroll', f); }
window.addEventListener('rc-sheet-back', () => { if (refreshSection()) offlineRow(); });
window.addEventListener('rc-icon', () => { if (!refreshSection() && TAB === 'set') settingsSearch($('#setq') ? $('#setq').value : ''); });      // the App icon row shows the new picture
window.addEventListener('rc-storage-full', () => toast('Storage is full', 'Export a backup, then clear old data', 'info'));

// ----- boot
function pickTheme() {
  const av = available(); if (!av.length) return;
  if (S.themeRotate === 'daily') { const k = dkey(); let x = 0; for (const ch of k) x = (x * 31 + ch.charCodeAt(0)) >>> 0; S.theme = av[x % av.length].id; }
  else if (S.themeRotate === 'open') { const others = av.filter(t => t.id !== S.theme); S.theme = (others[rnd(others.length)] || av[0]).id; }
  if (!av.some(t => t.id === S.theme)) S.theme = av[0].id;
}
async function boot() {
  initFx($('#bg'));
  try { const a = await fetch('data/assets.json').then(r => r.ok ? r.json() : null).catch(() => null); if (a && a.themes) setAvail(a.themes); if (a && a.ver) window.__VER = a.ver; } catch (e) { }
  if (navigator.serviceWorker && navigator.serviceWorker.controller) fetch('__ver').then(r => r.ok ? r.text() : '').then(v => { if (/^\d{4}\.\d/.test(v)) window.__VER = v; }).catch(() => { });
  pickTheme(); applyTheme(true); applySettings(); iconApply(); iconRestore();
  if (await restoreIfEmpty()) { location.reload(); return; }
  try { await loadData(); } catch (e) { $('#v-home').innerHTML = '<div class="empty"><h2>Couldn’t load the cards</h2><p>Check your connection, then try again.</p><button class="btn p" style="margin-top:14px;flex:none" data-act="reboot">Try again</button></div>'; return; }
  try { await orBoot(); } catch (e) { }
  if (!LESSONS().includes(S.cur)) S.cur = 18; S.lessons = S.lessons.filter(n => byL[n] || isCustom(n));
  const used = useFreezes(); if (used) celebQ.push({ froze: used, st: streak() });
  showTab('home'); prepSentences().catch(() => { });
  if (!S.seen && !Object.keys(ST.cards).length) welcome(); else { if (!S.seen) setS('seen', 1); if (celebQ.length) setTimeout(showCeleb, 600); }
  if (S.fxTilt) enableTilt(true).then(ok => { if (ok) return; let tries = 0; const again = () => { if (!S.fxTilt || ++tries > 3) return document.removeEventListener('click', again); enableTilt(true).then(ok2 => { if (ok2) document.removeEventListener('click', again); }); }; document.addEventListener('click', again); });
  if (S.backupDays > 0 && Object.keys(ST.cards).length > 30 && Date.now() - (S.lastBackup || META.created || Date.now()) > S.backupDays * DAYMS && S.backupNag !== dkey()) { setS('backupNag', dkey()); setTimeout(() => toast('Time for a backup', 'Settings → Offline and data → Export a backup', 'shield'), 2500); }
  registerSW(toast);
  // A home-screen app is rarely restarted: it comes back from the background, often on a new day. Bring the screen up to date then.
  let day = dkey(), away = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { away = Date.now(); return; }
    const busy = !$('#ses').hidden || labBusy() || trBusy() || sheetOpen() || !$('#modal').hidden || document.body.classList.contains('gaze');
    if (dkey() !== day) {
      day = dkey(); const used = useFreezes(); if (used) celebQ.push({ froze: used, st: streak() });
      if (S.themeRotate === 'daily' && !busy) { const was = S.theme; pickTheme(); if (S.theme !== was) { applyTheme(); applySettings(); } }
      if (!busy && celebQ.length) setTimeout(showCeleb, 600);
    }
    if (!busy && Date.now() - away > 30e3) refreshView();
  });
}
boot();
