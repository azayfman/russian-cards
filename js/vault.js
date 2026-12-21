// Read-only OpenRussian reference, independent of the current study deck.
import { $, esc, ic, ruH, norm, fmtN, clamp, debounce } from './util.js';
import { SACT, sheet, sheetHead, isDocked } from './ui.js';
import { tinAttr } from './session.js';
import { loadVault, vaultReady, vaultMatches, vaultWord, orCardInfo } from './orus.js';

const PAGE = 50;
let query = '', page = 1;

function row(c, english) {
  // When the match is a synonym omitted from the card, show that sense.
  const meaning = english && !c.en.toLowerCase().includes(english)
    ? c.alt.split('; ').find(s => s.toLowerCase().includes(english)) || c.alt
    : c.en;
  const at = english ? meaning.toLowerCase().indexOf(english) : -1;
  const end = at + english.length;
  const text = at < 0 ? esc(meaning) : esc(meaning.slice(0, at))
    + `<mark>${esc(meaning.slice(at, end))}</mark>` + esc(meaning.slice(end));
  return `<button class="crow" data-sact="vaultWord" data-id="${esc(c.id)}">
    <span><b class="ru">${ruH(c.ru)}</b><small>${text}</small></span>
    <span class="tg">#${fmtN(c.o[1])}</span>${ic('next')}
  </button>`;
}

function pager(pages, top) {
  if (pages <= 1) return '';
  return `<div class="vaultPager">
    <button class="ibtn" data-step="-1" aria-label="Previous page"${page === 1 ? ' disabled' : ''}>${ic('prev')}</button>
    ${top ? `<label>Page <input class="inp" id="vaultPage" type="number" inputmode="numeric" min="1" max="${pages}" value="${page}" aria-label="Go to page"> of ${fmtN(pages)}</label>`
          : `<span>Page ${fmtN(page)} of ${fmtN(pages)}</span>`}
    <button class="ibtn" data-step="1" aria-label="Next page"${page === pages ? ' disabled' : ''}>${ic('next')}</button>
  </div>`;
}

export function renderVault(sections) {
  const root = $('#v-cards');
  root.innerHTML = `<div class="top"><h1 class="ru">Word vault<small id="vaultCount" role="status">Opening OpenRussian…</small></h1></div>
    ${sections}
    <div class="search">${ic('search')}<input class="inp" id="vaultQuery" type="search" maxlength="512" placeholder="Russian word or English meaning" aria-label="Search by Russian word or English meaning" value="${esc(query)}" ${tinAttr}></div>
    <div id="vaultNotice" role="status"></div>
    <div id="vaultList"></div>`;
  const field = $('#vaultQuery'), list = $('#vaultList'), count = $('#vaultCount'), notice = $('#vaultNotice');
  const current = () => field.isConnected && !root.hidden;
  let matches = [], ready = vaultReady();
  function draw() {
    const pages = Math.ceil(matches.length / PAGE);
    page = clamp(page, 1, Math.max(1, pages));
    const start = (page - 1) * PAGE, q = norm(query).trim();
    const english = /[а-я]/.test(q) ? '' : q;
    count.textContent = fmtN(matches.length) + (matches.length === 1 ? ' word' : ' words') + (q ? ' · Best matches first' : ' · Most common first');
    list.innerHTML = matches.length
      ? pager(pages, true) + `<div class="grp">${matches.slice(start, start + PAGE).map(c => row(c, english)).join('')}</div>` + pager(pages, false)
      : `<div class="empty"><h2>No words found</h2><p>Try another spelling or a shorter search.</p></div>`;
    const jump = $('#vaultPage');
    if (jump) {
      jump.onfocus = () => jump.select();
      jump.onkeydown = e => { if (e.key === 'Enter') jump.blur(); };
      jump.onchange = () => {
        const next = clamp(Math.trunc(jump.valueAsNumber) || page, 1, pages);
        if (next !== page) { page = next; draw(); }
        else jump.value = page;
      };
    }
  }
  function search() {
    if (!ready || !current()) return;
    matches = vaultMatches(query);
    draw();
  }
  const update = debounce(search, 90);
  field.oninput = () => {
    query = field.value;
    page = 1;
    update();
  };
  list.addEventListener('click', e => {
    const button = e.target.closest('[data-step]');
    if (!button || button.disabled) return;
    page += Number(button.dataset.step);
    draw();
    window.scrollTo(0, 0);
    const step = button.dataset.step;
    (list.querySelector(`[data-step="${step}"]:enabled`) || list.querySelector('button:enabled'))?.focus({preventScroll:true});
  });
  async function open() {
    const retry = $('button', notice);
    if (retry) { retry.disabled = true; retry.textContent = 'Opening…'; }
    count.textContent = 'Opening OpenRussian…';
    const complete = await loadVault(current, (n, total) => {
      count.textContent = `Opening ${fmtN(n)} of ${fmtN(total)} words…`;
    });
    if (!current()) return;
    notice.replaceChildren();
    if (!complete) {
      notice.innerHTML = `<p class="note">Some words aren’t saved on this device yet. Connect to the internet and try again.</p><button class="btn s sm">Try again</button>`;
      $('button', notice).onclick = open;
      if (!vaultMatches('').length) { count.textContent = 'Dictionary unavailable'; return; }
    }
    ready = true;
    search();
  }
  // On returning to this tab, draw synchronously so scroll restoration
  // sees the full page height. A docked definition stays open while typing.
  if (ready) search();
  else open();
}

Object.assign(SACT, {
  vaultWord(el) {
    const c = vaultWord(el.dataset.id);
    if (!c) return;
    const fromList = !!el.closest('#vaultList');
    if (fromList) $('#vaultList .sel')?.classList.remove('sel');
    sheet(`${sheetHead('OpenRussian')}
      <div class="panel vaultEntry"><div class="big ru">${ruH(c.ru)}</div>
        <div class="quick"><button class="chip" data-act="say" data-say="${esc(c.ru)}" data-force="1">${ic('speaker')}Listen</button>
        <button class="chip" data-act="say" data-say="${esc(c.ru)}" data-force="1" data-rate=".6">Slowly</button></div>
      </div>${orCardInfo(c, true)}`, () => el.classList.remove('sel'), {dock: fromList, push: !fromList});
    if (fromList && isDocked()) el.classList.add('sel');
  },
});
