// This optional cache is independent of the service worker and the learner's backup.
// Story ids are derived from the publisher URL. A bookmark includes its own glossary.
export const SOURCES = {
  voices:['Global Voices','ru.globalvoices.org'], bank:['Банк России','www.cbr.ru'], science:['N + 1','nplus1.ru'],
  bbc:['BBC','www.bbc.com'], dw:['DW','www.dw.com'], euro:['Euronews','ru.euronews.com'], rfi:['RFI','www.rfi.fr'],
  meduza:['Медуза','meduza.io'], zona:['Медиазона','zona.media'], radio:['Радио Свобода','www.svoboda.org'],
  tass:['ТАСС','tass.ru'], ria:['РИА Новости','ria.ru'], kom:['Коммерсантъ','www.kommersant.ru'],
  rbc:['РБК','www.rbc.ru'], un:['ООН','news.un.org'], tech:['Хабр','habr.com'], ua:['Украинская правда','www.pravda.com.ua']
};
export const TOPICS = ['World','Politics','Security','Economy','Society','Science','Culture','Sport'];
export const NEWS_URL = 'https://raw.githubusercontent.com/azayfman/russian-cards/news-data/latest.json';
export const tokens = text => text.toLowerCase().match(/[а-яё]+(?:-[а-яё]+)*/gu) || [];
export const storyText = r => r.title + (r.body ? '\n' + r.body : '');
const validText = (value,n) => typeof value === 'string' && value.length <= n;
function sourceUrl(value,host) {
  if (!validText(value,1800) || !value.startsWith('https://' + host + '/')) return false;
  try { return new URL(value).origin === 'https://' + host; } catch { return false; }
}
function validStory(r) {
  return r && typeof r.id === 'string' && /^[a-f0-9]{20}$/.test(r.id) && typeof r.source === 'string' && Object.hasOwn(SOURCES,r.source) && TOPICS.includes(r.topic)
    && validText(r.title,400) && r.title.trim() && Number.isSafeInteger(r.date) && r.date > 0
    && sourceUrl(r.url,SOURCES[r.source][1]) && validText(r.credit ?? '',1000)
    && validText(r.english ?? '',40000) && validText(r.body ?? '',40000)
    && (!r.body || ['voices','bank','science'].includes(r.source) && !!r.credit)
    && (!r.english || r.source==='voices' && !!r.original)
    && (!r.original || sourceUrl(r.original,'globalvoices.org'));
}
export function checkEdition(data) {
  const valid = data?.version === 1 && Number.isSafeInteger(data.generated) && data.generated > 0
    && data.generated <= Date.now() + 86400000
    && Array.isArray(data.stories) && data.stories.length > 0 && data.stories.length <= 500
    && data.stories.every(validStory) && new Set(data.stories.map(s=>s.id)).size === data.stories.length
    && data.words && typeof data.words==='object' && !Array.isArray(data.words) && Object.entries(data.words).every(([word,g]) =>
      /^[а-яё-]{1,55}$/.test(word) && Array.isArray(g) && g.length >= 5 && [0,1,2,4].every(k=>validText(g[k],300))
      && Number.isSafeInteger(g[3]) && (g[5] === undefined || Number.isSafeInteger(g[5])));
  if (!valid) throw new Error('Invalid reading edition');
  return data;
}
export function bookmark(story, words) {
  const gloss = {};
  for (const word of tokens(storyText(story))) if (words[word]) gloss[word] = words[word];
  return {version:1, generated:Date.now(), stories:[story], words:gloss};
}

export async function downloadEdition(signal) {
  const response = await fetch(NEWS_URL,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-cache',signal});
  if (!response.ok || +response.headers.get('content-length') > 5000000) throw new Error('News unavailable');
  const text = await response.text();
  if (text.length > 5000000) throw new Error('Edition too large');
  return checkEdition(JSON.parse(text));
}

let database;
function open() {
  return database ??= new Promise((resolve,reject)=>{
    const request = indexedDB.open('rc-news',1);
    request.onupgradeneeded = () => request.result.createObjectStore('editions');
    request.onerror = request.onblocked = () => reject(new Error('News storage unavailable'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = null; };
      resolve(db);
    };
  }).catch(e=>{ database = null; throw e; });
}
async function transact(mode, run) {
  const db = await open();
  return new Promise((resolve,reject)=>{
    const tx = db.transaction('editions',mode);
    const request = run(tx.objectStore('editions'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}
export async function readNews() {
  const rows = await transact('readonly',store=>store.getAll());
  const pins = new Map();
  let edition;
  for (const row of rows) {
    try {
      const checked = checkEdition(row.data);
      if (row.key === 'latest') edition = checked;
      else if (row.key === checked.stories[0].id) pins.set(row.key,checked);
    } catch { /* One corrupt entry must not hide the other downloads. */ }
  }
  return {edition,pins};
}
export function writeNews(key,data) {
  return transact('readwrite',store=>data ? store.put({key,data},key) : store.delete(key));
}
