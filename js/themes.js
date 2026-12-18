// Painting themes. Each theme is a painting plus the colors, motion, particles, light and sound that go with it.
import { S } from './store.js';
import { collection } from './collection.js';

// fx fields: p particles kind, pn count, pc colours; flick candle/fire flicker; bolt lightning chance per second; glow pulse of hot areas;
// haze heat shimmer; water [top, bottom, strength] shimmer band; fog [strength, color]; rays [x, y, strength]; grade color wash.
const T = (id, name, artist, year, where, o) => ({ id, name, artist, year, where, tone: 'dark', focus: .5, pan: .55, sound: 'court', amb: 'wind', fx: {}, ...o });
export const THEMES = [
  T('stanczyk', 'Stańczyk', 'after Jan Matejko', '', 'A remaster of the 1862 canvas, with the ballroom opened', { group: 'Matejko', bg: '#0e0907', acc: '#e2b25a', acc2: '#b3271f', focus: .46, pan: .5, sound: 'court', amb: 'candle',
    note: 'The court jester sits alone with the news that Smolensk has been lost to Muscovy (1514), while the ball carries on in the next room. A comet crosses the window behind him.',
    fx: { p: 'dust', pn: 46, pc: ['#ffe2aa', '#ffd08a'], flick: .5, glow: .25, fog: [.12, '#3a1d12'], grade: '#2a0e06' } }),
  T('stanczyk-canvas', 'Stańczyk, the canvas', 'Jan Matejko', '1862', 'National Museum, Warsaw', { group: 'Matejko', bg: '#0d0806', acc: '#d9a654', acc2: '#a8261d', focus: .5, pan: .45, sound: 'bronze', amb: 'hall',
    note: 'The painting as Matejko left it, edge to edge: the jester, the letter on the table, the comet in the window and a sliver of the ball behind the curtain.',
    fx: { p: 'motes', pn: 34, pc: ['#ffe6b8', '#f3c98a'], flick: .35, glow: .2, fog: [.08, '#2a140c'], grade: '#1f0b05' } }),
  T('stanczyk-wide', 'Stańczyk in widescreen', 'after Jan Matejko', '', 'A 16:9 remaster of the canvas', { card: 'glass', group: 'Matejko', bg: '#0c0908', acc: '#e7c07a', acc2: '#9b2d22', focus: .5, pan: .6, sound: 'crystal', amb: 'night',
    note: 'The room widened to a cinema frame: more night in the window on the left, a carved door closing off the ball on the right.',
    fx: { p: 'dust', pn: 30, pc: ['#ffe2aa', '#cfe0ff'], flick: .3, glow: .22, rays: [.12, .14, .18], fog: [.1, '#1c1420'] } }),
  T('stanczyk-omen', 'The Omen', 'after Jan Matejko', '', 'A reworking of Stańczyk', { card: 'glass', group: 'Matejko', bg: '#0a0d16', acc: '#7fb6e6', acc2: '#c0392b', focus: .44, pan: .5, sound: 'celestial', amb: 'wind',
    note: 'Stańczyk under an eclipse: the window turns cold blue while the ballroom still burns red.', fx: { p: 'dust', pn: 40, pc: ['#bfe0ff', '#8fb8ff'], flick: .3, glow: .3, fog: [.16, '#12203a'], bolt: .02, rays: [.12, .12, .25] } }),
  T('stanczyk-haunting', 'The Haunting', 'after Jan Matejko', '', 'A reworking of Stańczyk', { group: 'Matejko', bg: '#090a12', acc: '#9cc3e8', acc2: '#8e2a2a', focus: .46, pan: .5, sound: 'crypt', amb: 'wind',
    note: 'A shadow stands at the jester’s shoulder. The room has gone quiet.', fx: { p: 'mist', pn: 26, pc: ['#9fb8d8', '#6d86b0'], flick: .25, fog: [.3, '#101a30'], glow: .2 } }),
  T('stanczyk-totality', 'Totality', 'after Jan Matejko', '', 'A reworking of Stańczyk', { card: 'ink', group: 'Matejko', bg: '#070507', acc: '#e0544a', acc2: '#7fb6e6', focus: .46, pan: .45, sound: 'crypt', amb: 'drone',
    note: 'The eclipse is complete. Only the red ring and the jester remain.', fx: { p: 'embers', pn: 22, pc: ['#ff6a4a', '#c0392b'], glow: .55, fog: [.2, '#1a0608'], flick: .2 } }),
  T('pandemonium', 'Pandemonium', 'John Martin', '1841', 'Louvre, Paris', { group: 'John Martin', bg: '#140906', acc: '#f0963a', acc2: '#e0452a', focus: .62, pan: .6, sound: 'ember', amb: 'fire',
    note: 'Milton’s capital of Hell, raised from a burning lake. Satan stands on the right, arm raised over his legions.', fx: { p: 'embers', pn: 70, pc: ['#ffb060', '#ff6a28', '#ffd9a0'], haze: .6, glow: .6, flick: .35, fog: [.18, '#3a1206'] } }),
  T('pandemonium-reforged', 'Pandemonium Reforged', 'after John Martin', '', 'A reworking of Pandemonium', { group: 'John Martin', bg: '#170805', acc: '#ff9a3c', acc2: '#ff5a2a', focus: .47, pan: .6, sound: 'ember', amb: 'fire',
    note: 'The infernal city on its terraces above the lava falls.', fx: { p: 'embers', pn: 90, pc: ['#ffb060', '#ff6a28', '#ffe0a8'], haze: .8, glow: .75, flick: .3, bolt: .015, fog: [.2, '#4a1606'] } }),
  T('pandemonium-storm', 'The Storm over Pandemonium', 'after John Martin', '', 'A reworking of Pandemonium', { group: 'John Martin', bg: '#180905', acc: '#ffa64a', acc2: '#ffe2b0', focus: .5, pan: .6, sound: 'storm', amb: 'storm',
    note: 'Lightning breaks over the terraces of the burning city.', fx: { p: 'embers', pn: 80, pc: ['#ffb060', '#ff7a30', '#fff0c8'], haze: .7, glow: .7, bolt: .16, flick: .3, fog: [.2, '#4a1606'] } }),
  T('pandemonium-arc', 'The Arc of Light', 'after John Martin', '', 'A reworking of Pandemonium', { group: 'John Martin', bg: '#170805', acc: '#ffb45a', acc2: '#ff6a2a', focus: .5, pan: .6, sound: 'ember', amb: 'fire',
    note: 'A shaft of light cuts through the smoke above the city.', fx: { p: 'embers', pn: 70, pc: ['#ffc070', '#ff7a30'], haze: .6, glow: .6, rays: [.7, .1, .5], flick: .25, fog: [.18, '#4a1606'] } }),
  T('pompeii', 'The Destruction of Pompeii and Herculaneum', 'John Martin', '1822', 'Tate Britain, London', { group: 'John Martin', bg: '#1a0f0c', acc: '#f2a58c', acc2: '#8fb8ff', focus: .5, pan: .7, sound: 'storm', amb: 'storm',
    note: 'Vesuvius seen from Stabiae: the sky has become a furnace, and lightning runs through the ash cloud.', fx: { p: 'ash', pn: 80, pc: ['#e8c8b8', '#ffb090', '#b8a8a0'], haze: .45, glow: .5, bolt: .12, flick: .3, fog: [.22, '#5a2a20'] } }),
  T('belshazzar', 'Belshazzar’s Feast', 'John Martin', '1820', 'Yale Center for British Art', { group: 'John Martin', bg: '#15100a', acc: '#e8b860', acc2: '#c0462c', focus: .42, pan: .7, sound: 'bronze', amb: 'hall',
    note: 'The writing appears on the wall of the great hall of Babylon. The feast stops.', fx: { p: 'dust', pn: 50, pc: ['#ffe0a0', '#ffc878'], flick: .45, glow: .4, bolt: .04, fog: [.15, '#3a2810'], rays: [.12, .3, .3] } }),
  T('sodom', 'The Destruction of Sodom and Gomorrah', 'John Martin', '1852', 'Laing Art Gallery, Newcastle', { group: 'John Martin', bg: '#170b08', acc: '#ffb050', acc2: '#e0452a', focus: .42, pan: .7, sound: 'ember', amb: 'fire',
    note: 'Fire falls on the cities of the plain while Lot and his daughters flee. His wife looks back.', fx: { p: 'embers', pn: 90, pc: ['#ffd080', '#ff7a30', '#fff0c0'], haze: .8, glow: .8, bolt: .08, flick: .4, fog: [.2, '#4a1a0a'] } }),
  T('wrath', 'The Great Day of His Wrath', 'John Martin', '1851–53', 'Tate Britain, London', { group: 'John Martin', bg: '#0b1416', acc: '#e89a5a', acc2: '#8fc6d8', focus: .5, pan: .7, sound: 'storm', amb: 'storm',
    note: 'The end of the world from the Book of Revelation: mountains fold over and a whole city falls into the abyss.', fx: { p: 'ash', pn: 70, pc: ['#c8d0d0', '#e8b890', '#8a9a9c'], haze: .3, glow: .45, bolt: .2, fog: [.28, '#182a2e'], flick: .2 } }),
  T('judgement', 'The Last Judgement', 'John Martin', '1853', 'Tate Britain, London', { group: 'John Martin', bg: '#12100e', acc: '#f0d8a8', acc2: '#c0392b', focus: .55, pan: .7, sound: 'celestial', amb: 'choir',
    note: 'The saved gather in light on the left; on the right the damned and their armies fall into the pit.', fx: { p: 'motes', pn: 60, pc: ['#fff4d8', '#ffe0b0'], rays: [.42, .22, .5], glow: .3, fog: [.25, '#2a2420'], bolt: .05 } }),
  T('plains', 'The Plains of Heaven', 'John Martin', '1851–53', 'Tate Britain, London', { group: 'John Martin', tone: 'light', bg: '#e6e4d4', acc: '#1f6fa8', acc2: '#b5771a', focus: .34, pan: .7, sound: 'celestial', amb: 'birds',
    note: 'The new earth after the Judgement: blue water, far mountains and a quiet light over everything.', fx: { p: 'motes', pn: 60, pc: ['#ffffff', '#fff6d0', '#d8ecff'], rays: [.3, .05, .45], water: [.5, .72, .5], glow: .2, fog: [.14, '#ffffff'] } }),
  T('babylon', 'The Fall of Babylon', 'John Martin', '1831', 'Mezzotint, Wellcome Collection', { card: 'ink', group: 'John Martin', bg: '#0d0c0b', acc: '#d8cfc0', acc2: '#b89060', focus: .6, pan: .7, sound: 'bronze', amb: 'storm',
    note: 'Cyrus the Great takes Babylon by night. Martin engraved it himself in mezzotint, all smoke and lightning.', fx: { p: 'ash', pn: 60, pc: ['#e8e0d0', '#a8a098'], bolt: .22, fog: [.25, '#22201c'], flick: .15, mono: 1 } }),
  // ----- Russian masters (Wikimedia Commons, public domain)
  T('ninth-wave', 'The Ninth Wave', 'Ivan Aivazovsky', '1850', 'Russian Museum, St Petersburg', { group: 'Russian masters', bg: '#141008', acc: '#f2c25a', acc2: '#3f9a8a', focus: .5, pan: .7, sound: 'sea', amb: 'sea',
    note: 'Девятый вал. After a night storm, survivors cling to a broken mast as the ninth and greatest wave rises in the dawn light.', fx: { p: 'spray', pn: 50, pc: ['#fff4d0', '#ffe0a0'], water: [.42, 1, .9], glow: .5, rays: [.5, .2, .5], fog: [.15, '#6a5a20'] } }),
  T('pine-forest', 'Morning in a Pine Forest', 'Ivan Shishkin and Konstantin Savitsky', '1889', 'Tretyakov Gallery, Moscow', { group: 'Russian masters', bg: '#0f140c', acc: '#e8c878', acc2: '#7fa860', focus: .52, pan: .7, sound: 'forest', amb: 'birds',
    note: 'Утро в сосновом лесу. Bear cubs climb a fallen pine while mist lifts out of the ravine.', fx: { p: 'motes', pn: 50, pc: ['#fff0c0', '#e8f0b0'], rays: [.62, .1, .55], fog: [.35, '#c8c8a0'], glow: .2 } }),
  T('dnieper', 'Moonlit Night on the Dnieper', 'Arkhip Kuindzhi', '1880', 'Russian Museum, St Petersburg', { card: 'glass', group: 'Russian masters', bg: '#050908', acc: '#bfe6c8', acc2: '#f2e6a8', focus: .5, pan: .6, sound: 'celestial', amb: 'night',
    note: 'Лунная ночь на Днепре. Kuindzhi showed this one painting alone, in a dark room, and people looked behind the canvas for a lamp.', fx: { p: 'stars', pn: 70, pc: ['#e8fff0', '#ffffff'], water: [.55, .8, .45], glow: .65, fog: [.1, '#0a2018'] } }),
  T('bogatyrs', 'Bogatyrs', 'Viktor Vasnetsov', '1881–98', 'Tretyakov Gallery, Moscow', { group: 'Russian masters', bg: '#12140f', acc: '#e0b060', acc2: '#a03a2a', focus: .5, pan: .7, sound: 'steppe', amb: 'wind',
    note: 'Богатыри. Dobrynya Nikitich, Ilya Muromets and Alyosha Popovich keep watch on the border of the Russian land.', fx: { p: 'seeds', pn: 46, pc: ['#f0e8c8', '#d8d0a8'], fog: [.14, '#8a9080'], glow: .15 } }),
  T('demon', 'The Demon Seated', 'Mikhail Vrubel', '1890', 'Tretyakov Gallery, Moscow', { card: 'ink', group: 'Russian masters', bg: '#0f0a12', acc: '#d89a6a', acc2: '#7a6ad8', focus: .42, pan: .6, sound: 'crypt', amb: 'drone',
    note: 'Демон сидящий. Vrubel’s demon from Lermontov’s poem: not evil, but a sorrowing spirit among crystal flowers.', fx: { p: 'sparks', pn: 46, pc: ['#ffb080', '#b8a0ff', '#ff8aa0'], glow: .5, fog: [.14, '#2a1a3a'] } }),
  T('swan-princess', 'The Swan Princess', 'Mikhail Vrubel', '1900', 'Tretyakov Gallery, Moscow', { group: 'Russian masters', bg: '#0c1018', acc: '#cfe0f0', acc2: '#e8a8b8', focus: .5, pan: .2, sound: 'crystal', amb: 'sea',
    note: 'Царевна-Лебедь. The princess from Pushkin’s Tale of Tsar Saltan, turning back for one look as dusk falls.', fx: { p: 'snow', pn: 50, pc: ['#ffffff', '#e0ecff'], glow: .35, fog: [.18, '#28324a'], water: [.8, 1, .3] } }),
  T('golden-autumn', 'Golden Autumn. Slobodka', 'Isaac Levitan', '1889', 'Russian Museum, St Petersburg', { group: 'Russian masters', tone: 'light', bg: '#ece6d2', acc: '#b86a10', acc2: '#2a6a9a', focus: .4, pan: .7, sound: 'forest', amb: 'birds',
    note: 'Золотая осень. Слободка. Log huts along a village road, and one birch gone gold under a pale autumn sky.', fx: { p: 'leaves', pn: 40, pc: ['#f2b020', '#e88a10', '#f8d860'], glow: .15, rays: [.2, .05, .25] } }),
  T('barge-haulers', 'Barge Haulers on the Volga', 'Ilya Repin', '1870–73', 'Russian Museum, St Petersburg', { group: 'Russian masters', bg: '#17140e', acc: '#e8c080', acc2: '#5a9ac0', focus: .42, pan: .8, sound: 'steppe', amb: 'sea',
    note: 'Бурлаки на Волге. Eleven men drag a barge upstream in the heat. Repin made studies of the haulers from life on the Volga.', fx: { p: 'dust', pn: 40, pc: ['#fff0c8', '#f0d8a0'], haze: .45, water: [.35, .6, .3], glow: .15, fog: [.1, '#c8b080'] } }),
  T('morozova', 'Boyarynya Morozova', 'Vasily Surikov', '1887', 'Tretyakov Gallery, Moscow', { group: 'Russian masters', bg: '#12141a', acc: '#e8d8b0', acc2: '#b83a3a', focus: .45, pan: .8, sound: 'winter', amb: 'winter',
    note: 'Боярыня Морозова. The Old Believer noblewoman is hauled through Moscow in chains, two fingers raised in defiance.', fx: { p: 'snow', pn: 90, pc: ['#ffffff', '#e8eef8'], fog: [.2, '#aab0c0'], glow: .1 } }),
  T('apotheosis', 'The Apotheosis of War', 'Vasily Vereshchagin', '1871', 'Tretyakov Gallery, Moscow', { group: 'Russian masters', bg: '#17130c', acc: '#e8c070', acc2: '#6a9ac8', focus: .5, pan: .6, sound: 'steppe', amb: 'wind',
    note: 'Апофеоз войны. Dedicated by the painter “to all great conquerors, past, present and to come.”', fx: { p: 'dust', pn: 56, pc: ['#f0d8a0', '#e0c080'], haze: .7, fog: [.16, '#c8a860'], glow: .1 } }),
  T('last-day-pompeii', 'The Last Day of Pompeii', 'Karl Bryullov', '1830–33', 'Russian Museum, St Petersburg', { group: 'Russian masters', bg: '#150a08', acc: '#f0b070', acc2: '#e0452a', focus: .48, pan: .6, sound: 'ember', amb: 'storm',
    note: 'Последний день Помпеи. The painting that made Russian art famous in Europe; Pushkin and Gogol both wrote about it.', fx: { p: 'embers', pn: 70, pc: ['#ffc080', '#ff6a30', '#e8d8c8'], haze: .5, glow: .6, bolt: .14, flick: .35, fog: [.2, '#4a160a'] } }),
  T('maslenitsa', 'Maslenitsa', 'Boris Kustodiev', '1916', 'Tretyakov Gallery, Moscow', { group: 'Russian masters', tone: 'light', bg: '#e9eaf2', acc: '#c23a5a', acc2: '#2a6ab0', focus: .5, pan: .85, sound: 'winter', amb: 'winter',
    note: 'Масленица. Shrovetide week: sleighs, bells, a fairground and pink evening snow over a provincial town.', fx: { p: 'snow', pn: 70, pc: ['#ffffff', '#fff0f4'], glow: .2, fog: [.1, '#ffffff'] } }),
  T('birch-grove', 'Birch Grove', 'Arkhip Kuindzhi', '1879', 'Tretyakov Gallery, Moscow', { group: 'Russian masters', bg: '#0d130b', acc: '#c8dc78', acc2: '#e8c860', focus: .5, pan: .6, sound: 'forest', amb: 'birds',
    note: 'Берёзовая роща. Sunlight so strong it seems to come from behind the canvas.', fx: { p: 'motes', pn: 50, pc: ['#ffffe0', '#f0ffd0'], rays: [.5, 0, .45], glow: .3, water: [.6, .8, .2] } }),
  T('grey-wolf', 'Ivan Tsarevich Riding the Grey Wolf', 'Viktor Vasnetsov', '1889', 'Tretyakov Gallery, Moscow', { group: 'Russian masters', bg: '#0b0f0c', acc: '#e0c080', acc2: '#d88aa0', focus: .5, pan: .2, sound: 'forest', amb: 'night',
    note: 'Иван-царевич на Сером волке. The prince and Elena the Fair flee through the dark forest on the back of the wolf.', fx: { p: 'fireflies', pn: 36, pc: ['#e8ffb0', '#fff0a0'], fog: [.3, '#1a2a20'], glow: .2 } }),
  T('overseas-guests', 'Guests from Overseas', 'Nicholas Roerich', '1901', 'Tretyakov Gallery, Moscow', { group: 'Russian masters', bg: '#0c1420', acc: '#f0c060', acc2: '#e0503a', focus: .5, pan: .6, sound: 'sea', amb: 'sea',
    note: 'Заморские гости. Varangian ships sail down a northern river toward the land of the Slavs.', fx: { p: 'spray', pn: 36, pc: ['#ffffff', '#d8ecff'], water: [.5, 1, .55], glow: .2 } }),
  T('composition-vii', 'Composition VII', 'Wassily Kandinsky', '1913', 'Tretyakov Gallery, Moscow', { card: 'plain', group: 'Russian masters', bg: '#10101a', acc: '#f2c230', acc2: '#e0452a', focus: .5, pan: .8, sound: 'glass', amb: 'none',
    note: 'Композиция VII. Kandinsky made more than thirty studies and then painted the final canvas in four days.', fx: { p: 'confetti', pn: 50, pc: ['#f2c230', '#e0452a', '#2a7ad8', '#3ab878', '#ffffff'], glow: .25 } }),
  T('rye', 'Rye', 'Ivan Shishkin', '1878', 'Tretyakov Gallery, Moscow', { group: 'Russian masters', tone: 'light', bg: '#e8e6d0', acc: '#a8720c', acc2: '#2a6a9a', focus: .5, pan: .7, sound: 'forest', amb: 'birds',
    note: 'Рожь. A road through a ripe field under tall pines. On a sketch Shishkin wrote: “Expanse, space, land. Rye. God’s grace. Russian wealth.”', fx: { p: 'seeds', pn: 46, pc: ['#fff4c0', '#f0e0a0'], haze: .25, glow: .15, rays: [.5, 0, .25] } }),
  T('flying-carpet', 'The Flying Carpet', 'Viktor Vasnetsov', '1880', 'Nizhny Novgorod Art Museum', { card: 'glass', group: 'Russian masters', bg: '#0f1218', acc: '#f0b860', acc2: '#d8603a', focus: .5, pan: .7, sound: 'celestial', amb: 'wind',
    note: 'Ковёр-самолёт. Ivan Tsarevich comes home on the flying carpet with the Firebird in its cage.', fx: { p: 'stars', pn: 40, pc: ['#fff0c0', '#ffffff'], glow: .4, fog: [.2, '#3a3020'], water: [.75, 1, .3] } }),
  T('moscow-courtyard', 'Moscow Courtyard', 'Vasily Polenov', '1878', 'Tretyakov Gallery, Moscow', { group: 'Russian masters', tone: 'light', bg: '#e6ecd8', acc: '#2f7a3a', acc2: '#b85a2a', focus: .5, pan: .5, sound: 'court', amb: 'birds',
    note: 'Московский дворик. An ordinary yard off the Arbat on a summer morning, painted from Polenov’s own window.', fx: { p: 'motes', pn: 40, pc: ['#ffffe8', '#f8ffd8'], glow: .2, rays: [.3, 0, .25] } }),
  T('black-sea', 'The Black Sea', 'Ivan Aivazovsky', '1881', 'Tretyakov Gallery, Moscow', { card: 'glass', group: 'Russian masters', bg: '#080d10', acc: '#a8d0d8', acc2: '#e8d8a0', focus: .5, pan: .6, sound: 'sea', amb: 'sea',
    note: 'Чёрное море. Nothing but water and sky as a storm begins. Kramskoi called it one of the most magnificent paintings he knew.', fx: { p: 'spray', pn: 46, pc: ['#e8f4f8', '#b8d0d8'], water: [.45, 1, 1], fog: [.2, '#1a2a30'], bolt: .03 } }),
  T('alyonushka', 'Alyonushka', 'Viktor Vasnetsov', '1881', 'Tretyakov Gallery, Moscow', { group: 'Russian masters', bg: '#0f120d', acc: '#e0a870', acc2: '#8ab070', focus: .5, pan: .2, sound: 'forest', amb: 'birds',
    note: 'Алёнушка. The orphan girl of the folk tale sits by a dark pond, grieving for her brother Ivanushka.', fx: { p: 'leaves', pn: 26, pc: ['#e8b040', '#c88a20', '#a8b860'], water: [.78, 1, .45], fog: [.2, '#2a3020'], glow: .1 } }),
  T('trinity', 'The Trinity', 'Andrei Rublev', '1411 or 1425–27', 'Trinity Lavra of St Sergius, Sergiev Posad (Tretyakov Gallery until 2023)', { group: 'Russian masters', tone: 'light', bg: '#ebe2c8', acc: '#a8700c', acc2: '#2a5a9a', focus: .5, pan: .15, sound: 'icon', amb: 'choir',
    note: 'Троица. The most celebrated of all Russian icons: three angels at Abraham’s table, in a circle with no beginning or end.', fx: { p: 'motes', pn: 50, pc: ['#fff0b0', '#ffe080'], glow: .45, rays: [.5, .1, .25] } }),
  T('unknown-woman', 'Portrait of an Unknown Woman', 'Ivan Kramskoi', '1883', 'Tretyakov Gallery, Moscow', { group: 'Russian masters', bg: '#100e12', acc: '#e0c8a0', acc2: '#7a8ad0', focus: .5, pan: .4, sound: 'court', amb: 'winter',
    note: 'Неизвестная. Nobody knows who she was. She looks down from an open carriage on Nevsky Prospect on a frosty day.', fx: { p: 'snow', pn: 50, pc: ['#ffffff', '#e8e8f8'], fog: [.25, '#c8b8b0'], glow: .15 } }),
  ...collection,
];
export const themeById = id => THEMES.find(t => t.id === id) || THEMES[0];
export let AVAIL = null;         // ids whose painting files are present (set at boot)
export const setAvail = a => { AVAIL = new Set(a); };
export const available = () => THEMES.filter(t => !AVAIL || AVAIL.has(t.id));

// ----- colour maths
const hex = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const toHex = c => '#' + c.map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const A = hex(a), B = hex(b); return toHex(A.map((x, i) => x + (B[i] - x) * t)); };
const rgba = (h, a) => { const c = hex(h); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };
const lum = h => { const c = hex(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
// Nudge a colour toward white or black until it reads against bg.
function readable(col, bg, want = 4.5) { const dark = lum(bg) < .4; let c = col; for (let i = 0; i < 12 && contrast(c, bg) < want; i++) c = mix(c, dark ? '#ffffff' : '#000000', .12); return c; }

export const ACCENTS = { gold: '#e2b25a', crimson: '#d24a3a', azure: '#4a9be0', emerald: '#3fb27a', violet: '#9a7ae8', rose: '#e87aa0', amber: '#f09a30', silver: '#c8ccd4' };
export function palette(t) {
  const light = t.tone === 'light', bg = t.bg;
  let acc = S.accent && S.accent !== 'theme' && ACCENTS[S.accent] ? ACCENTS[S.accent] : t.acc;
  // the accent is also small text (tab labels, counters, links): on light themes it must read at 4.5:1 against the background itself
  if (light) acc = readable(acc, bg, 4.5); else acc = readable(acc, mix(bg, acc, .08), 5);
  const ink = light ? mix('#14110c', bg, .04) : mix('#fbf3e2', acc, .06), card = mix('#f2e6cc', acc, .06), dk = mix('#000000', acc, .16);
  const surf = light ? mix('#ffffff', bg, .25) : bg;      // what text in panels mostly sits on
  const p = {
    '--bg': bg, '--ink': ink, '--mute': mix(ink, bg, light ? .34 : .36), '--faint': mix(ink, bg, .42),
    // button text: whichever of near-black and white reads better on this accent (a fixed luminance cut gave white on azure, 2.98:1)
    '--acc': acc, '--acc2': t.acc2, '--acc-ink': contrast(dk, acc) >= contrast('#ffffff', acc) ? dk : '#ffffff', '--glow': rgba(acc, light ? .35 : .55),
    // the stressed vowel in the second accent colour (Stress tint), made readable for each surface it lands on
    '--st-ui': readable(t.acc2, surf, 4.8), '--st-light': readable(t.acc2, card, 4.8), '--st-dark': readable(t.acc2, '#17130f', 4.8),
    '--line': rgba(light ? ink : acc, light ? .16 : .22), '--line2': rgba(light ? ink : acc, light ? .3 : .42),
    // panels let the painting through, but not so much that muted text in them drops under 4.5:1 over a bright sky
    '--panel': rgba(light ? mix('#ffffff', bg, .25) : mix(bg, acc, .05), light ? .86 : .84), '--panel2': rgba(light ? '#ffffff' : mix(bg, acc, .12), light ? .92 : .88),
    '--bar': rgba(light ? mix('#ffffff', bg, .4) : mix(bg, '#000000', .1), light ? .82 : .78), '--field': light ? 'rgba(0,0,0,.07)' : 'rgba(0,0,0,.34)', '--ses': rgba(bg, light ? .72 : .6),
    '--good': light ? '#246f39' : '#7fc48a', '--bad': light ? '#b8372a' : '#e8705a', '--warn': light ? '#8a5f08' : '#e9b949', '--young': light ? '#236a83' : '#6fb7c9', '--learn': light ? '#8a5f08' : '#e9b949',
    '--shadow': light ? '0 14px 40px rgba(60,50,30,.28)' : '0 14px 40px rgba(0,0,0,.5)', '--shadow2': light ? '0 4px 14px rgba(60,50,30,.18)' : '0 4px 14px rgba(0,0,0,.4)',
    '--card': card, '--card2': mix('#e4d3b0', acc, .08), '--card-ink': '#2a1c10', '--card-mute': '#5e4c33', '--card-line': 'rgba(72,48,22,.25)',
  };
  // High contrast lives in app.css (.hc on body), which is where it takes effect; it was also written here, on html, where the body rule overrode it
  return p;
}
