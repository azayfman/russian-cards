import { $, $$, esc, ic, norm } from './util.js';
import { S } from './store.js';
import { TAB } from './views.js';
import { lessonName, D } from './data.js';
import { sheet, sheetHead, closeSheet, toast } from './ui.js';
import { addCardSheet, openCard } from './browse.js';
import { speak, stopSpeak, playbackSerial } from './audio.js';
import { SOURCES, TOPICS, downloadEdition, readNews, writeNews, bookmark } from './news-store.js';
import { analyze, compareHeadlines, sentences, questions, lookup, newsOrders, newsList } from './news-study.js';

const PERIOD = 30*60*1000;
let retryOnReconnect=false;
let edition, pins = new Map(), ready = false, busy = false, failed = false, temporary = false, lastCheck = 0;
let rows = [], current, selection, listY = 0, savedOnly=false, unread=false, topic = '', source = '', query = '', limit = 24;
let practice='natural';
let lines = [], position = 0, language = 'ru', listening = false, playback, quiz;
const formats=['All','Articles','Headlines'];
let prefs = {format:'All',order:'newest',auto:true, size:20, tint:'study', stress:false, read:{}};
const date = ms => new Date(ms).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const name = r => SOURCES[r.source][0];
const button = (action,label,cls='btn s sm',attrs='') =>
  `<button class="${cls}" data-act="newsAction" data-do="${action}" ${attrs}>${label}</button>`;
const icon = (action,label,glyph,attrs='') => button(action,ic(glyph),'ibtn',`aria-label="${label}" title="${label}" ${attrs}`);
const link = (url,label) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${esc(label)} ↗</a>`;
const pressed = flag => `aria-pressed="${!!flag}"`;
const toggle = (action,text,on) => button(action,text,'ns-opt',pressed(on));
const storyId = r => `data-id="${r.id}"`;
function savePrefs() {
  try { localStorage.setItem('rc-news-prefs',JSON.stringify(prefs)); }
  catch { toast('News preferences will last only for this session'); }
}

export async function bootNews() {
  try {
    const p = JSON.parse(localStorage.getItem('rc-news-prefs'));
    if (p) {
      if (formats.includes(p.format)) prefs.format=p.format;
      if (typeof p.order==='string' && Object.hasOwn(newsOrders,p.order)) prefs.order=p.order;
      prefs.auto = p.auto !== false;
      prefs.stress = !!p.stress;
      if (Number.isInteger(p.size) && p.size>=16 && p.size<=30) prefs.size = p.size;
      if (['study','new','none'].includes(p.tint)) prefs.tint = p.tint;
      if (p.read && typeof p.read==='object') prefs.read = p.read;
    }
  } catch { /* defaults */ }
  const root = $('#v-news');
  root.addEventListener('input',e=>{
    if (e.target.id==='ns-query') { query=e.target.value; limit=24; updateList(); }
  });
  root.addEventListener('change',e=>{
    if (e.target.id==='ns-order') {
      prefs.order=e.target.value;
      savePrefs(); limit=24; updateList();
    }
    if (e.target.id==='ns-source') { source=e.target.value; limit=24; updateList(); }
  });
  try { ({edition,pins} = await readNews()); } catch { temporary = true; }
  ready = true;
  if (TAB==='news' && !current) renderNews();
  const auto = force => {
    if (prefs.auto && !document.hidden && (force || Date.now()-lastCheck>=PERIOD)) refresh();
    else updateStatus();
  };
  window.addEventListener('online',()=>{
    if (busy) retryOnReconnect=true;
    else auto(true);
  });
  window.addEventListener('offline',updateStatus);
  window.addEventListener('pageshow',e=>{ if (e.persisted) auto(true); });
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) leaveNews();
    else auto(Date.now()-lastCheck>60000);
  });
  setInterval(()=>auto(false),60000);
  if (prefs.auto) refresh();
}

async function refresh(manual=false) {
  if (!ready || busy) return;
  if (navigator.onLine===false) {
    if (manual) toast('Offline', 'Your downloaded stories are still here.');
    updateStatus();
    return;
  }
  const ctrl = new AbortController(), timer = setTimeout(()=>ctrl.abort(),20000);
  busy = true; lastCheck=Date.now(); failed=false; updateStatus();
  try {
    const next = await downloadEdition(ctrl.signal);
    if (edition && next.generated < edition.generated) throw new Error('Older edition');
    if (next.generated !== edition?.generated || temporary) {
      try {
        await writeNews('latest',next);
        temporary = false;
      } catch { temporary = true; }
      edition = next;
      if (TAB==='news' && !current) {
        indexRows();
        updateList();
      }
    }
    if (manual) toast(temporary ? 'Read this edition until you close the app' : 'News is up to date');
  } catch {
    failed = true;
    if (manual) toast('Couldn’t refresh news', 'Try again later. Your downloads are unchanged.');
  } finally {
    busy = false; clearTimeout(timer); updateStatus();
    if (!current && TAB==='news' && !rows.length) updateList();
    if (retryOnReconnect) {
      retryOnReconnect=false;
      if (prefs.auto && failed) refresh();
    }
  }
}
function updateStatus() {
  const status = $('#ns-status'), control = $('#v-news [data-do="refresh"]');
  if (!status) return;
  const state = navigator.onLine===false ? 'Offline' : busy ? 'Checking for news…' : failed ? 'Update failed' :
    edition && Date.now()-edition.generated>3*3600000 ? 'Older edition' : !prefs.auto ? 'Manual updates' : '';
  status.textContent = [state,edition && date(edition.generated),temporary && 'Session only'].filter(Boolean).join(' · ');
  if (control) control.disabled = busy || !ready;
}
function indexRows() {
  const list = new Map();
  for (const r of edition?.stories || []) list.set(r.id,analyze(r,edition.words));
  for (const [id,pin] of pins) list.set(id,analyze(pin.stories[0],pin.words));
  rows = [...list.values()].sort((a,b)=>b.story.date-a.story.date);
  compareHeadlines(rows);
}
function saveButton(r) {
  const saved = pins.has(r.id);
  return icon('save',saved?'Remove bookmark':r.body?'Save article':'Save headline','star',storyId(r)+' '+pressed(saved));
}
const compareButton = x => x.related.length ? button('compare',ic('layers')+' Compare '+(1+x.related.length)+' reports','ns-compare',storyId(x.story)) : '';
const minutes = x => Math.max(1,Math.ceil(x.size/120))+' min';
const formatLabel = r => r.body ? 'Full article' : 'Headline only';
const badge = r => `<span class="ns-format ${r.body?'ns-full':'ns-link'}">${r.body?ic('book'):ic('external')}${formatLabel(r)}</span>`;
function preview(x) {
  const r = x.story;
  const reason = x.weak.size ? 'Review '+[...x.weak].slice(0,2).join(', ') :
    x.lesson.size ? 'Lesson '+S.cur+' · '+[...x.lesson].slice(0,2).join(', ') : x.coverage+'% in review · '+x.level;
  const details=[r.topic,r.body && minutes(x),prefs.order==='study' ? esc(reason) : x.level,r.english && 'EN',prefs.read[r.id] && '✓ Read'];
  return `<article class="ns-row ${r.body?'ns-article-row':'ns-headline-row'}">
    ${button('open',`<span class="ns-meta">${badge(r)}<b>${name(r)}</b></span>
      <span class="ru" lang="ru">${esc(r.title)}</span>
      <small>${[date(r.date),...details].filter(Boolean).join(' · ')}</small>`,'ns-open',storyId(r))}
    ${saveButton(r)}
    ${compareButton(x)}</article>`;
}
function updateList() {
  const list = $('#ns-list');
  if (!list) return;
  const shown=newsList(rows,{source,topic,query,unread,saved:savedOnly,format:prefs.format,order:prefs.order},prefs.read,pins);
  const full=shown.filter(x=>x.story.body).length, links=shown.length-full;
  const counts=[];
  if (full) counts.push(full+(full===1?' article':' articles'));
  if (links) counts.push(links+(links===1?' headline':' headlines'));
  $('#ns-total').textContent=counts.join(' · ') || '0 results';
  $('#ns-ranking').hidden=prefs.order!=='study';
  const filtered=!!(query || topic || source || unread || savedOnly || prefs.format!=='All');
  $('#ns-clear').hidden=!filtered || !shown.length;
  if (!shown.length) {
    const text = !rows.length ? (!ready || busy ? 'Loading the latest edition…' : 'Connect to download the first edition.') :
      savedOnly && !pins.size ? 'Tap a star to keep an item after the next update.' : 'No stories match your filters.';
    list.innerHTML = `<div class="empty"><h2>${savedOnly?'Saved stories':'News'}</h2><p>${text}</p>
      ${filtered && rows.length ? button('reset','Clear filters') : !rows.length && ready && !busy ? button('refresh','Try update') : ''}</div>`;
    return;
  }
  list.innerHTML = shown.slice(0,limit).map(preview).join('') +
    (shown.length>limit ? button('more','Show more · '+(shown.length-limit)+' left','btn s full') : '');
}
export function renderNews() {
  if (current) { renderReader(); return; }
  indexRows();
  const root = $('#v-news');
  root.innerHTML = `<div class="top"><h1><span lang="ru">Новости</span><small id="ns-status" role="status"></small></h1>
    ${icon('refresh','Refresh news','repeat')}${icon('settings','Reading and updates','sliders')}</div>
    <div class="seg ns-modes" role="group" aria-label="Story format">${formats.map(m=>button('mode',m,m===prefs.format?'on':'',pressed(prefs.format===m))).join('')}</div>
    <div class="ns-search"><div class="search">${ic('search')}<input id="ns-query" class="inp" type="search" placeholder="Search news" aria-label="Search news" value="${esc(query)}"></div>
    <select class="inp" id="ns-source" aria-label="Source"><option value="">All sources</option>${Object.entries(SOURCES).sort((a,b)=>a[1][0].localeCompare(b[1][0])).map(([k,v])=>
      `<option value="${k}"${k===source?' selected':''}>${v[0]}</option>`).join('')}</select></div>
    <div class="ns-controls">
      <label class="ns-sort">${ic('sort')}<select class="inp" id="ns-order" aria-label="Sort news">${Object.entries(newsOrders).map(([value,label])=>
        `<option value="${value}"${value===prefs.order?' selected':''}>${label}</option>`).join('')}</select></label>
      ${toggle('unread','Unread',unread)}${toggle('saved',ic('star')+' Saved',savedOnly)}
    </div>
    <div class="ns-topics">${['',...TOPICS].map(t=>toggle('topic',t||'All topics',topic===t)).join('')}</div>
    <p class="note" id="ns-ranking" hidden>For you ranks stories using lesson ${S.cur}, missed words, review progress and reading difficulty.</p>
    <div class="ns-count"><span id="ns-total" role="status"></span>
      <span id="ns-clear" hidden>${button('reset','Clear filters','ns-compare')}</span>
      ${button('settings',ic('info')+' Offline info','ns-compare ns-offline')}</div>
    <div id="ns-list" class="grp"></div>`;
  updateStatus(); updateList();
  const strip = $('.ns-topics',root), active = $('[aria-pressed=true]',strip);
  if (active) strip.scrollLeft = active.offsetLeft-12;
}
function settings() {
  const saved = edition?.stories.filter(r=>r.body).length || 0;
  sheet(`${sheetHead('News & offline reading')}<div class="ns-info">
    <p class="note">${temporary ? 'Storage unavailable. This edition may disappear when you close the app.' :
      edition ? 'This device has '+saved+' full articles from the '+date(edition.generated)+' edition.' : 'Connect once to download articles.'}
      Choose Articles for full text. Headline only means you can study the title here and open the full story online. Your format and sort order are remembered. Star an item to keep it through future updates.</p>
    <div class="ns-tools">${toggle('auto','Auto-update '+(prefs.auto?'on':'off'),prefs.auto)}${button('refresh','Update now')}</div>
    <p class="note">When enabled, News checks GitHub at launch, on return and every 30 minutes while open. No study data goes with the request. Bookmarks stay on this device and are excluded from backups. Clearing site data removes them.</p>
    <div class="mod">Reading aids</div>
    <div class="ns-tools">${toggle('stress','Stress marks',prefs.stress)}${button('smaller','A−')}${button('larger','A+')} ${prefs.size} px</div>
    <div class="ns-tools">${['study','new','none'].map((key,i)=>button('tint',['Study words','New words','No color'][i],'ns-opt',pressed(prefs.tint===key)+' data-value="'+key+'"')).join('')}</div>
    <p class="note">Dotted lines show current lesson words. Double lines mark recent misses. New words have no established review record. Difficulty estimates use frequency and your review history. Stress and grammar estimates can be ambiguous.</p>
    <p class="note">Dictionary and word forms adapted from ${link('https://en.openrussian.org/','OpenRussian')} and ${link('https://opencorpora.org/','OpenCorpora')} · ${link('https://creativecommons.org/licenses/by-sa/4.0/','CC BY-SA 4.0')}. Topic and comparison suggestions are automatic.</p></div>`);
}

function openStory(x) {
  if (!current) listY = window.scrollY;
  leaveNews(); current=x; language='ru'; listening=false; position=0; quiz=null;
  lines=sentences(x.story);
  prefs.read[x.story.id]=Date.now();
  prefs.read=Object.fromEntries(Object.entries(prefs.read).sort((a,b)=>b[1]-a[1]).slice(0,600));
  savePrefs(); renderReader(); window.scrollTo(0,0);
}
export function newsBack() {
  if (!current) return;
  leaveNews();
  if (quiz) { quiz=null; renderReader(); window.scrollTo(0,0); return; }
  current=null; lines=[]; selection=null;
  renderNews(); window.scrollTo(0,listY);
}
function credit(r) {
  const license = r.source==='voices' && r.body ? ' · Text only, reformatted · '+link('https://creativecommons.org/licenses/by/3.0/','CC BY 3.0') : '';
  return `<div class="ns-credit">${link(r.url,name(r))} · ${date(r.date)}${r.credit ? '<br>'+esc(r.credit) : ''}${license}${r.original ? ' · '+link(r.original,'English original') : ''}</div>`;
}
function passage() {
  if (listening) return '<p class="ns-blind">Listen first. Tap Show text to check what you heard.</p>';
  if (language==='en') return `<div class="ns-en" lang="en">${esc(current.story.english)}</div>`;
  // Escape plain text in pieces. A publisher never supplies markup or action names.
  let prose = '', para = 0;
  for (const [i,line] of lines.entries()) {
    if (line.para!==para) {
      prose += (para ? '</p>' : '')+'<p>';
      para=line.para;
    }
    let content='', end=0;
    for (const m of line.text.matchAll(/[а-яё]+(?:-[а-яё]+)*/giu)) {
      content+=esc(line.text.slice(end,m.index));
      const word=m[0], t=current.vocab.get(word.toLowerCase());
      let text=word;
      if (prefs.stress && t?.form && norm(t.form)===norm(word) && !/^[А-ЯЁ]{2}/.test(word)) {
        text=t.form.toLowerCase();
        if (word[0]===word[0].toUpperCase()) text=text[0].toUpperCase()+text.slice(1);
      }
      content+=button('word',esc(text),'ns-word '+(t?.status || ''),`data-word="${word}" data-line="${i}"`);
      end=m.index+word.length;
    }
    content+=esc(line.text.slice(end));
    const tag = i ? 'span' : 'h2';
    prose+=`<${tag} data-sentence="${i}" class="${position===i?'ns-active':''}">${content}</${tag}> `;
  }
  return `<div class="ru ns-text tint-${prefs.tint}" lang="ru">${prose}${para?'</p>':''}</div>`;
}
function controls() {
  return `${icon('previous','Previous sentence','prev',position?'':'disabled')}
    ${playback ? icon('stop','Stop reading','pause') : icon('play','Read from here','play')}
    ${icon('next','Next sentence','next',position===lines.length-1?'disabled':'')}
    <span aria-live="polite">${playback?.hint || `${position+1} / ${lines.length}`}</span>
    ${icon('repeat','Read one sentence','speaker')}`;
}
function renderReader() {
  const r = current.story;
  $('#v-news').innerHTML = `<div class="ns-head">${button('back',ic('prev')+(quiz?'Reader':'News'),'ns-back')}
    <span>${quiz ? 'DLPT-style practice' : formatLabel(r)+(r.body?' · '+minutes(current):'')}</span>${saveButton(r)}${icon('settings','Reading and updates','sliders')}</div>
    ${quiz ? practiceView() : `<div class="ns-audio" id="ns-audio">${controls()}</div>
    <article class="grp ns-article" style="--ns-size:${prefs.size}px">
      ${credit(r)}
      <div class="ns-tools">
        ${toggle('slow','0.8× speed',practice==='slow')}
        ${toggle('words','Word by word',practice==='words')}
        ${toggle('shadow','Repeat after',practice==='shadow')}
        ${toggle('blind',listening?'Show text':'Listen first',listening)}
        ${r.english ? toggle('language',language==='ru'?'English':'Русский',language==='en') : ''}
        ${button('quiz','Practice','ns-opt')}${compareButton(current)}
      </div>
      <div class="ns-hint">${current.level} · ${current.coverage}% of words in review</div>
      ${language==='ru' && !listening ? '<div class="ns-hint">Tap a word for meaning, audio or a card.</div>' : ''}
      ${passage()}
      ${!r.body ? '<p class="note">Headline only. '+link(r.url,'Read the full story online')+'</p>' : ''}
      ${r.body ? button('quiz',ic('target')+' Practice this article','btn p full') : ''}
    </article>`}`;
}

function highlight(scroll=false) {
  const bar = $('#ns-audio');
  if (!bar) return;
  bar.innerHTML=controls();
  $('.ns-active')?.classList.remove('ns-active');
  const line = $('[data-sentence="'+position+'"]', $('#v-news'));
  line?.classList.add('ns-active');
  if (line && scroll) {
    const box = line.getBoundingClientRect();
    if (box.top<bar.getBoundingClientRect().bottom || box.bottom>innerHeight-110) line.scrollIntoView({block:'center'});
  }
}
export function leaveNews() {
  if (!playback) return;
  if (playback.serial===playbackSerial()) stopSpeak();
  playback=null; highlight();
}
async function readAloud(single,word) {
  leaveNews();
  const run = playback = {};
  while (playback===run) {
    const text = word || lines[position].text;
    // A full news sentence can take longer than the short word playback limit.
    let began;
    run.hint='Preparing…';
    const promise = speak(text,{force:true,passage:true,dynamic:true,localOnly:true,articleId:current.story.id,
      rate:practice==='slow' ? .8 : 1,wordByWord:!word && practice==='words',
      onstart:()=>{ if (playback===run) { began=Date.now(); run.hint=''; highlight(); } },
      max:Math.max(12000,5000+text.length*260)});
    run.serial = playbackSerial(); highlight(!word);
    const ok = await promise.catch(()=>false);
    if (playback!==run) return;
    if (run.serial!==playbackSerial() || document.hidden || TAB!=='news') break;
    if (!ok) { toast('Russian speech unavailable', 'Check Settings → Voice for the offline voice or a local Russian voice.'); break; }
    if (!word && practice==='shadow' && began) {
      run.hint='Your turn'; highlight();
      await new Promise(r=>setTimeout(r,Math.min(30000,Math.max(1400,Date.now()-began+700))));
      if (playback!==run || run.serial!==playbackSerial() || document.hidden || TAB!=='news') break;
    }
    if (single || position+1>=lines.length) break;
    position++;
  }
  if (playback===run) { playback=null; highlight(); }
}
function wordSheet(el) {
  leaveNews();
  position=+el.dataset.line; highlight();
  const word=el.dataset.word;
  const t=selection=lookup(word,current.words), card=t.card;
  const lesson=card && D.lessons[card.n] ? `<button class="btn s sm" data-act="lessonHub" data-n="${card.n}">${esc(lessonName(card.n))}</button>` : '';
  sheet(`${sheetHead('Word in context')}
    <h2 class="ru" lang="ru">${esc(word)}${norm(t.lemma)!==norm(word) || t.lemma.includes('\u0301') ? ' → '+esc(t.lemma) : ''}</h2>
    <p class="note">${esc(t.grammar || 'No grammar match')} · ${t.weak ? 'Recently missed' : t.known ? 'In review' : 'New to review'}${t.current?' · Current lesson':''}</p>
    <p class="ns-meaning">${esc(t.meaning || 'No English entry. You can enter your own meaning on a new card.')}</p>
    ${card && card.en!==t.meaning ? '<p class="note">Course · '+esc(card.en)+'</p>' : ''}
    <div class="ns-tools">${button('sayWord',ic('speaker')+' Word','btn s sm','data-word="'+word+'"')}${button('sayLine',ic('play')+' Sentence')}
    ${card ? button('card','Open card') : ''}${lesson}${button('add','+ Flashcard','btn p sm')}</div>
    <p lang="ru" class="ru ns-context">${esc(lines[position].text)}</p>`,leaveNews);
}
function compare(x) {
  const items = x.related.map(({row,shared})=>{
    const distinct = [...row.terms].filter(k=>!x.terms.has(k));
    return `<div class="ns-pair"><div class="ns-meta">${badge(row.story)}<b>${name(row.story)}</b></div>
      ${button('other',esc(row.story.title),'ns-open ru',storyId(row.story)+' lang="ru"')}
      <p class="note">Shared · ${esc(shared.join(', '))}</p>
      ${distinct.length ? '<p class="note">Only in this headline · '+esc(distinct.join(', '))+'</p>' : ''}</div>`;
  });
  sheet(`${sheetHead('Compare coverage')}<b>${name(x.story)}</b><p class="ru ns-context" lang="ru">${esc(x.story.title)}</p>
    <p class="note">These headlines share vocabulary and may cover the same event. Tap another headline to open it.</p>${items.join('')}`);
}
function practiceView() {
  const q=quiz.items[quiz.index];
  if (!q) return `<div class="grp ns-article"><h2>${quiz.score} of ${quiz.items.length} correct</h2>
    <p class="note">Practice results stay separate from your card schedule.</p>
    <div class="ns-tools">${button('quiz','Try again')}${button('back','Back to reader','btn p sm')}</div></div>`;
  const answered = quiz.answer!==null;
  return `<div class="grp ns-article"><div class="ns-hint">${quiz.index+1} of ${quiz.items.length} · ${name(current.story)}</div>
    <h2>${esc(q.prompt)}</h2><p class="ru ns-context" lang="ru">${esc(q.cue)}</p>
    ${q.choices.map((s,i)=>button('answer',(answered && s===q.answer?'✓ ':'')+esc(s),'ns-choice',`data-choice="${i}" ${answered?'disabled':''} ${pressed(quiz.answer===s)}`)).join('')}
    ${answered ? `<div role="status" class="ns-feedback"><b>${quiz.answer===q.answer?'Correct':'Answer · '+esc(q.answer)}</b><p>${esc(q.why)}</p></div>${button('advance',quiz.index===quiz.items.length-1?'Results':'Continue','btn p full')}` : ''}</div>`;
}
const saving = new Set();
async function toggleSave(x) {
  const id=x.story.id;
  if (saving.has(id)) return;
  saving.add(id);
  const pin=pins.has(id) ? null : bookmark(x.story,x.words);
  try {
    await writeNews(id,pin);
    if (pin) pins.set(id,pin); else pins.delete(id);
    for (const el of $$('#v-news [data-do="save"][data-id="'+id+'"]')) el.outerHTML=saveButton(x.story);
    if (!current && (savedOnly || !pin)) { indexRows(); updateList(); }
    toast(pin ? (x.story.body?'Saved for offline reading':'Headline saved · Full story online') : 'Bookmark removed');
  } catch { toast('Couldn’t change bookmark', 'Check free space and browser storage permissions.'); }
  finally { saving.delete(id); }
}

export const NEWS_ACT = {
  newsAction(el) {
    const a=el.dataset.do;
    const x=el.dataset.id ? (current?.story.id===el.dataset.id ? current : rows.find(y=>y.story.id===el.dataset.id)) : current;
    if (a==='refresh') { if (el.closest('#sheet')) closeSheet(); refresh(true); return; }
    if (a==='settings') { leaveNews(); settings(); return; }
    if (a==='save') { if (x) toggleSave(x); return; }
    if (a==='mode') {
      prefs.format=el.textContent;
      for (const b of $$('.ns-modes button')) {
        b.classList.toggle('on',b===el);
        b.setAttribute('aria-pressed',String(b===el));
      }
      savePrefs(); limit=24; updateList(); return;
    }
    if (a==='unread' || a==='saved') {
      if (a==='unread') unread=!unread;
      else savedOnly=!savedOnly;
      el.setAttribute('aria-pressed',String(a==='unread'?unread:savedOnly));
      limit=24; updateList(); return;
    }
    if (a==='reset') {
      topic=source=query=''; unread=savedOnly=false; prefs.format='All'; savePrefs();
      limit=24; renderNews(); return;
    }
    if (a==='topic') {
      topic=el.textContent==='All topics'?'':el.textContent;
      for (const b of $$('.ns-topics button')) b.setAttribute('aria-pressed',String(b===el));
      limit=24; updateList(); return;
    }
    if (a==='more') { limit+=24; updateList(); return; }
    if (a==='compare') { leaveNews(); if (x) compare(x); return; }
    if (a==='other') closeSheet();
    if (a==='open' || a==='other') { if (x) openStory(x); return; }
    if (a==='back') { newsBack(); return; }
    if (['auto','smaller','larger','stress','tint'].includes(a)) {
      if (a==='auto') { prefs.auto=!prefs.auto; if (prefs.auto) refresh(); }
      if (a==='stress') prefs.stress=!prefs.stress;
      if (a==='tint') prefs.tint=el.dataset.value;
      if (a==='smaller' || a==='larger') prefs.size=Math.max(16,Math.min(30,prefs.size+(a==='larger'?2:-2)));
      savePrefs(); settings(); if (current) renderReader(); else updateStatus(); return;
    }
    if (!current) return;
    if (a==='word') { wordSheet(el); return; }
    if (a==='card') { leaveNews(); openCard(selection.card.id); return; }
    if (a==='add') {
      leaveNews(); addCardSheet();
      $('#acr').value=selection.lemma.replace(/\u0301/g,"'");
      $('#ace').value=selection.meaning;
      $('#acx').value=lines[position].text.replace(/\u0301/g,"'");
      return;
    }
    if (a==='sayWord' || a==='sayLine' || a==='play' || a==='repeat') { readAloud(a!=='play',el.dataset.word); return; }
    leaveNews();
    if (['words','shadow','slow'].includes(a)) {
      practice=practice===a?'natural':a;
      for (const btn of el.parentNode.querySelectorAll('[data-do=words],[data-do=shadow],[data-do=slow]'))
        btn.setAttribute('aria-pressed',String(btn.dataset.do===practice));
      return;
    }
    if (a==='previous' || a==='next') { position+=a==='next'?1:-1; highlight(true); return; }
    if (a==='blind') { listening=!listening; language='ru'; }
    if (a==='language') { language=language==='ru'?'en':'ru'; listening=false; }
    if (a==='quiz') {
      const items=questions(current,rows);
      if (!items.length) { toast('Too little text for practice','Choose a longer article.'); return; }
      quiz={items,index:0,score:0,answer:null};
    }
    if (a==='answer' && quiz.answer===null) {
      const q=quiz.items[quiz.index];
      quiz.answer=q.choices[+el.dataset.choice];
      if (quiz.answer===q.answer) quiz.score++;
    }
    if (a==='advance') { quiz.index++; quiz.answer=null; }
    if (a!=='stop') { renderReader(); window.scrollTo(0,0); }
  }
};
