import { $, $$, esc, ic } from './util.js';
import { S, setS } from './store.js';
import { sheet, sheetHead, currentTheme } from './ui.js';
import { favorites, findWorks, galleryWorks, toggleFavorite, rotationLabel, works } from './paintings.js';
import { mediaChanged } from './offline.js';
import { hap, sfx } from './audio.js';

const initial=()=>({query:'',liked:false,style:'',artist:'',century:'',sort:'',filters:false});
let state=initial(), pool=[];
const switches=['artist','style','century','sort'];
const featured=['stanczyk','starry-night','great-wave','mona-lisa','ninth-wave','pearl-earring','wanderer','impression-sunrise','the-kiss','pine-forest','night-watch','dnieper','peaches','hunters','pandemonium','almond'];
const label = t => t.artist+(t.year?' · '+t.year:'');
const portraitTop={
  'world-light':12,salvator:22,flagellation:20,'death-girl':40,fiddle:21,unicorn:12,musician:16,
  scream:52,pieta:17,napoleon:28,magdalene:22,cyclops:19,duchess:22,judith:36,'american-gothic':25,
  durer:17,ginevra:15,ferronniere:17,medusa:35,vertumnus:18,'prado-lisa':15,isleworth:16,pantocrator:22,
  'young-rembrandt':22,'bat-woman':26,nightmare:38,saturn:18,'young-faun':16,'hell-portrait':25,
  'jane-grey':39,venus:30,goliath:17,maiden:45,legions:29,ventura:17,drawing:24,
  lucifer:28,acrobats:31,apparition:40,mocking:18,'sistine-judgment':30,'isle-dead':53,'mona-lisa':8,'pearl-earring':25,ermine:10,'straw-hat':12,cavalier:18,
  adele:12,'the-kiss':20,'girl-reading':26,'unknown-woman':18,peaches:20,'woman-parasol':28,
  'christ-desert':26, 'prodigal-son':20, 'swan-princess':20, 'grey-wolf':30};
const image = t => `<img loading="lazy" decoding="async" alt="" src="themes/${t.id}/thumb.webp" style="object-position:${t.focus*100}% ${portraitTop[t.id]??50}%">`;
function compactLabel(t) {
  const names={'Vincent van Gogh':'Van Gogh','Leonardo da Vinci':'Da Vinci','Jan van Eyck':'Van Eyck',
    'Rembrandt van Rijn':'Rembrandt','Hans Holbein the Younger':'Holbein','Pieter Bruegel the Elder':'Bruegel',
    'Giotto di Bondone':'Giotto','Élisabeth Vigée Le Brun':'Vigée Le Brun',
    'Ivan Shishkin and Konstantin Savitsky':'Shishkin & Savitsky','Unknown artist':'Unknown'};
  const name=names[t.artistKey]||t.artistKey.split(' ').at(-1);
  return name+(t.year && name.length<12?' · '+t.year.replace(/^c\. /,''):'');
}
function heart(t,on) {
  return `<button class="art-heart" data-act="artFavorite" data-id="${t.id}" aria-label="${esc('Favorite '+t.name)}" aria-pressed="${on}">${ic('heart',on?'fill':'')}</button>`;
}
function choices(key,name,items) {
  const rows=items || [...new Set(pool.map(t=>t[key==='artist'?'artistKey':key]))].sort((a,b)=>a.localeCompare(b)).map(s=>[s,s]);
  return `<select class="inp" aria-label="${name}" data-art-filter="${key}"><option value="">${name}</option>
    ${rows.map(([k,v])=>`<option value="${esc(k)}"${state[key]===k?' selected':''}>${esc(v)}</option>`).join('')}</select>`;
}
function current() {
  const t=currentTheme();
  return `<button class="art-details" data-act="art" aria-description="About this painting" title="About this painting">${image(t)}
    <span><b>${esc(t.name)}</b> <small>${esc(label(t))}</small></span>${ic('info')}</button>
    <button class="art-look" data-act="gaze" aria-label="View painting full screen">${ic('eye')}</button>`;
}
function card(t,saved) {
  const caption=esc(t.name), active=S.theme===t.id;
  return `<div class="art-piece">
    <button class="tcard" data-act="theme" data-id="${t.id}" aria-pressed="${active}" title="${caption} · ${esc(label(t))}">
      <span class="art-frame">${image(t)}<i>${ic('check')}</i></span>
      <span class="art-label"><b>${caption}</b><small>${esc(S.galleryView==='list'?label(t):compactLabel(t))}</small><small class="art-style">${esc(t.style)}</small></span>
    </button>${heart(t,saved.has(t.id))}</div>`;
}
function resetScroll() {
  const sp=$('#sp'), bar=$('#gallery-bar');
  if (bar) sp.scrollTop=Math.min(sp.scrollTop,Math.max(0,bar.offsetTop-6));
}
function updateHeader() {
  const n=favorites().length;
  $('#favorite-total').textContent=n;
  $('#gallery-liked').setAttribute('aria-label','Favorites '+n);
  $('#rotation-source').textContent=n===1?'Add a second favorite to shuffle':n?'From '+rotationLabel():'All paintings';
  $('#gallery-all').setAttribute('aria-pressed',!state.liked);
  $('#gallery-liked').setAttribute('aria-pressed',state.liked);
  const count=switches.filter(key=>state[key]).length;
  const f=$('#art-filters');
  f.setAttribute('aria-expanded',state.filters);
  f.setAttribute('aria-label',count ? 'Filters and sorting, '+count+' active' : 'Filters and sorting');
  f.classList.toggle('active',!!count);
  $('#filter-count').textContent=count||'';
  $('#gallery-controls').hidden=!state.filters;
  $('#gallery-layout').innerHTML=ic(S.galleryView==='list'?'grid':'list');
  $('#gallery-layout').setAttribute('aria-label',S.galleryView==='list'?'Grid view':'List view');
}
// Keep search and rotation on the full catalog. Creating two buttons,
// icons and an image for every painting stalls the first frame on phones.
const batch = 30;
let results = [];
function appendWorks(count=batch) {
  const wall=$('#gallery-wall'), more=$('#gallery-more');
  const start=wall.childElementCount;
  const saved=new Set(favorites().map(t=>t.id));
  const chunk=results.slice(start,start+count);
  wall.insertAdjacentHTML('beforeend',chunk.map(t=>card(t,saved)).join(''));
  more.hidden=wall.childElementCount>=results.length;
}
function nearEnd({currentTarget:sp}) {
  if (!sp.scrollTop) return;
  const more=$('#gallery-more');
  // Don't move a focused keyboard control. Enter advances to the next row.
  if (more && !more.hidden && document.activeElement!==more &&
      sp.scrollTop+sp.clientHeight*2>=sp.scrollHeight) appendWorks();
}
function renderResults(reset=true) {
  updateHeader();
  results=findWorks(pool,state);
  const wall=$('#gallery-wall'), limit=reset?batch:Math.max(batch,wall.childElementCount);
  const saved=favorites().length;
  wall.classList.toggle('art-list',S.galleryView==='list');
  const filtered=state.query || switches.some(k=>state[k]);
  const empty=state.liked && !saved;
  $('#art-result-count').textContent=filtered?results.length+' of '+(state.liked?saved:pool.length)+' works':'';
  $('#art-summary').hidden=!filtered;
  wall.textContent='';
  appendWorks(limit);
  if (!results.length) wall.innerHTML=
    `<div class="art-empty">${ic(empty?'heart':'search')}<b>${empty?'No favorites yet':'No paintings found'}</b>
      <p>${empty?'Tap the heart on a painting to add it to your rotation.':'Try another title, artist, style or century.'}</p>
      <button class="chip" data-act="galleryClear">${empty?'Browse all':'Clear search and filters'}</button></div>`;
  if (reset) resetScroll();
}
export function markActiveTheme() {
  if (!$('#gallery')) return;
  $('#art-current').innerHTML=current();
  for (const b of $$('#gallery-wall .tcard')) b.setAttribute('aria-pressed',b.dataset.id===S.theme);
}
export function themeSheet(onClose) {
  state=initial();
  const av=galleryWorks(), priority=[...new Set([S.theme,...featured])];
  pool=[...priority.map(id=>av.find(t=>t.id===id)).filter(Boolean),...av.filter(t=>!priority.includes(t.id))];
  sheet(`<div id="gallery">${sheetHead('Paintings','Done')}
    <div id="art-current">${current()}</div>
    <div class="art-rotation"><span>Change painting<small id="rotation-source"></small></span>
      <select class="inp" aria-label="Change painting" aria-describedby="rotation-source" data-k="themeRotate">
        ${[['off','Never'],['daily','Every day'],['open','Each launch']].map(([k,v])=>`<option value="${k}"${S.themeRotate===k?' selected':''}>${v}</option>`).join('')}
      </select></div>
    <div id="gallery-bar">
      <div class="search">${ic('search')}<input id="gallery-search" class="inp" type="search" autocomplete="off" placeholder="Title, artist, style, era…" aria-label="Search paintings"></div>
      <div class="art-toolbar">
        <button id="gallery-all" data-act="galleryTab">All ${pool.length}</button>
        <button id="gallery-liked" data-act="galleryTab">${ic('heart')}Favorites <span id="favorite-total"></span></button>
        <button id="art-filters" data-act="galleryFilter" aria-controls="gallery-controls" aria-label="Filters and sorting">${ic('sliders')}<span id="filter-count"></span></button>
        <button id="gallery-layout" data-act="galleryLayout"></button>
      </div>
      <div id="gallery-controls" hidden>
        ${choices('artist','Artist')}${choices('style','Style')}${choices('century','Era')}
        ${choices('sort','Sort by',[['title','Title'],['artist','Artist'],['old','Oldest first'],['new','Newest first']])}
      </div>
      <div id="art-summary" hidden><span id="art-result-count" role="status"></span><button data-act="galleryClear">Clear</button></div>
    </div>
    <div id="gallery-wall"></div>
    <button class="btn s" id="gallery-more" data-act="galleryMore" aria-controls="gallery-wall" hidden>Show more paintings</button>
  </div>`,onClose,{push:!$('#sheet').hidden});
  $('#sp').addEventListener('scroll',nearEnd,{passive:true});
  renderResults();
}
const credit = {
  maiden: 'Photograph by Rama, Musée d’Orsay. WebP, preview and depth adaptations under CC BY-SA 2.0 France.',
  chloroform: 'Wellcome Collection, V0017053. WebP, preview and depth adaptations under CC BY 4.0.'
};
export function artSheet() {
  const t=works.find(x=>x.id===currentTheme().id);
  sheet(`${sheetHead('The painting')}<div class="artview" id="artview"><img src="themes/${t.id}/bg.webp" alt="${esc(t.name)} by ${esc(t.artist)}"></div>
    <div class="artcap"><div class="art-title"><b>${esc(t.name)}</b>${heart(t,favorites().some(f=>f.id===t.id))}</div>
    ${esc(label(t))}<div class="art-facts">${esc([t.style,t.where].filter(Boolean).join(' · '))}</div>
    <p>${esc(t.note)}</p><small>Swipe to look around. ${esc(credit[t.id] || 'The original work is in the public domain.')}</small></div>`,null,{push:true});
  const go=()=>{const v=$('#artview');if (v) v.scrollLeft=(v.scrollWidth-v.clientWidth)*t.focus;};
  requestAnimationFrame(go);
  $('#artview img').addEventListener('load',go);
}
// Sheets restore their markup on Back. Rehydrate fields and any changed hearts.
window.addEventListener('rc-sheet-back',()=>{
  if (!$('#gallery')) return;
  $('#gallery-search').value=state.query;
  for (const select of $$('[data-art-filter]')) select.value=state[select.dataset.artFilter];
  $('#gallery select[data-k="themeRotate"]').value=S.themeRotate;
  markActiveTheme();renderResults(false);
});
document.addEventListener('input',e=>{
  if (e.target.id!=='gallery-search') return;
  state.query=e.target.value;
  renderResults();
});
document.addEventListener('change',e=>{
  const key=e.target.dataset.artFilter;
  if (!switches.includes(key)) return;
  state[key]=e.target.value;
  renderResults();
});
export const GALLERY_ACT={
  galleryMore(){
    const wall=$('#gallery-wall'), start=wall.childElementCount;
    appendWorks();
    const piece=wall.children[start];
    if (piece) {
      $('.tcard',piece).focus({preventScroll:true});
      piece.scrollIntoView({block:'nearest'});
    }
  },
  galleryTab(el){
    state.liked=el.id==='gallery-liked';
    renderResults();
  },
  galleryFilter(){state.filters=!state.filters;updateHeader();resetScroll();},
  galleryLayout(){setS('galleryView',S.galleryView==='list'?'grid':'list');renderResults();},
  galleryClear(){
    const liked=state.liked && favorites().length>0;
    state={...initial(),liked};
    $('#gallery-search').value='';
    for (const el of $$('[data-art-filter]')) el.value='';
    renderResults();
  },
  artFavorite(el,event){
    const id=el.dataset.id;
    toggleFavorite(id); mediaChanged('favorites');
    const on=favorites().some(t=>t.id===id);
    el.setAttribute('aria-pressed',on);
    el.innerHTML=ic('heart',on?'fill':'');
    hap();sfx('star');
    if ($('#gallery')) {
      if (!state.liked) { updateHeader(); return; }
      const pos=$$('#gallery-wall .art-heart').indexOf(el);
      renderResults(false);
      if (event?.detail===0) {
        const hearts=$$('#gallery-wall .art-heart');
        const next=hearts[Math.min(pos,hearts.length-1)] || $('.art-empty button');
        next?.focus();
      }
    }
  }
};
