// Gallery metadata, offline search and rotation. The original themes keep their IDs.
import { available, THEMES } from './themes.js';
import { S, save } from './store.js';
import { dkey, shuffle } from './util.js';

const styles = {
  'ninth-wave':'Romanticism', 'black-sea':'Romanticism', dnieper:'Romanticism',
  'birch-grove':'Realism', 'pine-forest':'Realism', 'golden-autumn':'Realism',
  'barge-haulers':'Realism', morozova:'Realism', apotheosis:'Realism',
  'last-day-pompeii':'Romanticism', 'unknown-woman':'Realism', 'moscow-courtyard':'Realism',
  demon:'Symbolism', 'swan-princess':'Symbolism', 'overseas-guests':'Symbolism',
  'composition-vii':'Abstract art', trinity:'Icon painting', rye:'Realism',
  bogatyrs:'Romanticism', 'grey-wolf':'Romanticism', 'flying-carpet':'Romanticism',
  alyonushka:'Romanticism', maslenitsa:'Art Nouveau'
};
const subjects = {
  'ninth-wave':'storm sea ocean sunrise shipwreck', 'black-sea':'ocean clouds',
  'pine-forest':'morning landscape bears trees', dnieper:'moon night river landscape',
  bogatyrs:'warriors folklore horses', 'golden-autumn':'trees landscape village slobodka fall',
  'birch-grove':'trees forest landscape', 'grey-wolf':'folklore forest fairy tale',
  'flying-carpet':'folklore fairy tale', alyonushka:'pond folklore forest fairy tale',
  'swan-princess':'folklore fairy tale', 'composition-vii':'expressionism modernism',
  'barge-haulers':'river workers', 'moscow-courtyard':'summer landscape',
  rye:'fields landscape', trinity:'medieval icon angels religious',
  maslenitsa:'winter snow festival', 'unknown-woman':'portrait winter',
  'last-day-pompeii':'volcano history', apotheosis:'battle skulls war'
};
const aliases = {
  Caravaggio:'Караваджо Michelangelo Merisi da Caravaggio Italian',
  'Hieronymus Bosch':'Иероним Босх Dutch Netherlandish', 'Franz von Stuck':'Франц фон Штук Stuck German',
  'Francisco Goya':'Франсиско Гойя Spanish', 'Edvard Munch':'Эдвард Мунк Norwegian',
  'William-Adolphe Bouguereau':'Вильям Адольф Бугро French', 'Alexandre Cabanel':'Александр Кабанель French',
  'Nikolai Ge':'Николай Ге Nikolay Ghe Russian', 'John Atkinson Grimshaw':'Джон Эткинсон Гримшоу English',
  'Gustave Doré':'Гюстав Доре French', 'William Blake':'Уильям Блейк English',
  Michelangelo:'Микеланджело Буонарроти Italian', 'Sandro Botticelli':'Сандро Боттичелли Italian',
  'Jan van Eyck':'Ян ван Эйк Flemish',
  'John Everett Millais':'Джон Эверетт Милле British', 'Hugo Simberg':'Хуго Симберг Finnish',
  'Arnold Böcklin':'Арнольд Бёклин Bocklin Boecklin Swiss', 'Gustave Courbet':'Гюстав Курбе French',
  'Jan Matejko':'Ян Матейко Станчик Stańczyk Poland Polish history',
  'John Martin':'Джон Мартин English British', 'Ivan Aivazovsky':'Иван Айвазовский Aivazovski seascape',
  'Ivan Shishkin and Konstantin Savitsky':'Иван Шишкин Константин Савицкий',
  'Arkhip Kuindzhi':'Архип Куинджи', 'Viktor Vasnetsov':'Виктор Васнецов',
  'Mikhail Vrubel':'Михаил Врубель', 'Isaac Levitan':'Исаак Левитан Isaak',
  'Ilya Repin':'Илья Репин', 'Vasily Surikov':'Василий Суриков',
  'Vasily Vereshchagin':'Василий Верещагин', 'Karl Bryullov':'Карл Брюллов',
  'Boris Kustodiev':'Борис Кустодиев', 'Nicholas Roerich':'Николай Рерих',
  'Wassily Kandinsky':'Василий Кандинский Vasily', 'Vasily Polenov':'Василий Поленов',
  'Andrei Rublev':'Андрей Рублёв', 'Ivan Kramskoi':'Иван Крамской Kramskoy',
  'Valentin Serov':'Валентин Серов', 'Alexei Savrasov':'Алексей Саврасов',
  'Vincent van Gogh':'Винсент Ван Гог Dutch', 'Leonardo da Vinci':'Леонардо да Винчи Italian',
  'Johannes Vermeer':'Ян Вермеер Dutch', 'Claude Monet':'Клод Моне French',
  'Katsushika Hokusai':'Кацусика Хокусай Japanese', 'Gustav Klimt':'Густав Климт Austrian',
  'Caspar David Friedrich':'Каспар Давид Фридрих German', 'Rembrandt van Rijn':'Рембрандт Dutch',
  'Pierre-Auguste Renoir':'Пьер Огюст Ренуар French', 'Edgar Degas':'Эдгар Дега French',
  Raphael:'Рафаэль Italian', 'J. M. W. Turner':'Уильям Тёрнер JMW English British'
};
export const fold = text => String(text).toLowerCase().replace(/ё/g,'е').replace(/ł/g,'l')
  .normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();

export const works = THEMES.map(t=>{
  const artist=t.artist.replace(/^after /,'');
  const style=t.style || styles[t.id] || (t.group==='Matejko'?'Historicism':'Romanticism');
  const year=Number(t.year.match(/\d{3,4}/)?.[0]) || (t.id==='isleworth'?1500:t.id==='argus'?1880:artist==='Jan Matejko'?1862:1841);
  const century=Math.ceil(year/100)+'th century';
  const era=year<1400?'Medieval Middle Ages':year<1600?'Renaissance':year<1700?'Baroque':
    year<1800?'18th century':year<1860?'19th century':'Modern art';
  const text=fold([t.name,t.artist,t.year,year,style,century,Math.floor(year/100)*100+'s',
    Math.floor(year/10)*10+'s',era,t.group,t.where,t.tags,t.note,aliases[artist],subjects[t.id],
    artist==='John Martin' && t.id.startsWith('pandemonium')?'Pandemonium':'',
    t.artist!==artist?'remix reworking variation':''].join(' '));
  return {...t,style,artistKey:artist,yearNumber:year,century,text};
});
export const galleryWorks = () => {
  const ids=new Set(available().map(t=>t.id));
  return works.filter(w=>ids.has(w.id));
};
export function favorites(settings=S, pool=available()) {
  const saved=new Set(Array.isArray(settings.themeFavorites)?settings.themeFavorites:[]);
  return pool.filter(t=>saved.has(t.id));
}
export function toggleFavorite(id) {
  const ids=new Set(favorites(S,THEMES).map(t=>t.id));
  if (ids.has(id)) ids.delete(id); else if (available().some(t=>t.id===id)) ids.add(id);
  S.themeFavorites=[...ids];
  S.themeCycle=[];
  save();
}
export function rotationLabel() {
  const n=favorites().length;
  return n ? n+(n===1?' favorite':' favorites') : 'All paintings';
}
// Use the same catalog for the offline lookup and the shuffle.
export function rotationPool(settings=S, pool=available()) {
  const liked = favorites(settings,pool);
  return liked.length ? liked : pool;
}
// Deal a shuffled set before repeating. The last painting in one pass cannot
// also open the next pass when there's another choice.
export function pickTheme(settings=S,pool=available(),day=dkey(),saved=null) {
  if (!pool.length) return;
  const before=settings.theme;
  // Filter AFTER checking favorites. Going offline must never replace a
  // favorite with an unrelated painting or consume an unavailable choice.
  const all=rotationPool(settings,pool).map(t=>t.id);
  const ids=saved ? all.filter(id=>saved.has(id)) : all;
  if (settings.themeRotate==='daily') {
    if (!ids.length || (settings.themePickDay===day && pool.some(t=>t.id===before) && (!saved || saved.has(before)))) return;
    const n=Math.floor(Date.parse(day+'T00:00:00Z')/86400000);
    settings.theme=ids[((n%ids.length)+ids.length)%ids.length];
  } else if (settings.themeRotate==='open') {
    // A manual selection holds for the rest of this visit only.
    if (!ids.length) return;
    const remaining=Array.isArray(settings.themeCycle)?settings.themeCycle:[];
    const queue=[...new Set(remaining.filter(id=>all.includes(id) && id!==before))];
    const next=queue.findIndex(id=>!saved || saved.has(id));
    if (next>=0) settings.theme=queue.splice(next,1)[0];
    else {
      const pass=shuffle(ids);
      if (pass.length>1 && pass[0]===before) pass.push(pass.shift());
      settings.theme=pass.shift();
      queue.push(...pass);
    }
    settings.themeCycle=queue;
  } else if (!pool.some(t=>t.id===before)) settings.theme=pool[0].id;
  if (settings===S && (before!==S.theme || S.themeRotate==='open')) save();
}

export function findWorks(pool,{query='',artist='',style='',century='',sort='',liked=false}={}) {
  const tokens=fold(query).split(' ').filter(Boolean);
  const list=(liked?favorites(S,pool):pool).filter(t=>
    (!artist || t.artistKey===artist) && (!style || t.style===style) &&
    (!century || t.century===century) && tokens.every(word=>t.text.includes(word)));
  if (sort==='title') list.sort((a,b)=>a.name.localeCompare(b.name));
  if (sort==='artist') list.sort((a,b)=>a.artistKey.localeCompare(b.artistKey)||a.yearNumber-b.yearNumber);
  if (sort==='old' || sort==='new') list.sort((a,b)=>(a.yearNumber-b.yearNumber)*(sort==='old'?1:-1));
  return list;
}
