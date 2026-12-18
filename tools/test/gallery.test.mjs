import './shim.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { S, flush } from '../../js/store.js';
import { THEMES, setAvail, palette } from '../../js/themes.js';
import { findWorks, works, galleryWorks, toggleFavorite, favorites, rotationLabel, pickTheme } from '../../js/paintings.js';

const manifest = JSON.parse(readFileSync(new URL('../../data/assets.json', import.meta.url)));
const ids = pool => pool.map(t => t.id);
assert.ok(THEMES.length >= 253);
assert.equal(new Set(ids(THEMES)).size, THEMES.length);
assert.deepEqual(ids(galleryWorks()), ids(THEMES));
assert.deepEqual(ids(works).sort(), [...manifest.themes].sort());
for (const path of ['css/gallery.css', 'js/gallery.js', 'js/paintings.js', 'js/collection.js', 'js/inspiraggio.js', 'js/offline-ui.js']) {
  assert.ok(manifest.core.includes(path), path);
}
for (const t of works) {
  assert.ok(t.artist && t.style && t.yearNumber && t.focus >= 0 && t.focus <= 1, t.id);
  assert.match(palette(t)['--bg'], /^#[0-9a-f]{6}$/i, t.id);
  for (const file of ['thumb', 'bg', 'depth']) {
    const path = 'themes/' + t.id + '/' + file + '.webp';
    assert.ok(manifest.lazy.includes(path), path);
  }
}

const search = query => ids(findWorks(works, { query }));
assert.deepEqual(search('звездная ночь'), ['starry-night', 'rhone']);
assert.deepEqual(search('Звёздная ночь'), search('звездная ночь'));
assert.deepEqual(search('stanczyk'), search('Stańczyk'));
assert.ok(search('stanczyk').includes('stanczyk'));
assert.deepEqual(search('1889, VAN GOGH'), ['starry-night', 'irises']);
assert.ok(search('cafe').includes('cafe-terrace'));
assert.ok(search('Куинджи').includes('dnieper'));
const monet = { style: 'Impressionism', artist: 'Claude Monet', century: '19th century' };
assert.deepEqual(ids(findWorks(works, monet)), ['impression-sunrise', 'woman-parasol']);
assert.deepEqual(findWorks(works, { ...monet, style: 'Baroque' }), []);
assert.equal(findWorks(works, { sort: 'old' })[0].id, 'pantocrator');
assert.equal(findWorks(works, { sort: 'new' })[0].id, 'american-gothic');
const series = findWorks(works, {series:'Inspiraggio'});
assert.equal(series.length, 151);
assert.deepEqual(search('Inspiraggio'), ids(series));
assert.ok(search('Inspiraggio Босх').includes('delights'));
assert.deepEqual(ids(findWorks(works, {series:'Inspiraggio', artist:'Ivan Shishkin'})), ['oak-grove']);
assert.ok(search('Падший ангел').includes('fallen-angel'));
const sources = readFileSync(new URL('../../themes/SOURCES.md', import.meta.url), 'utf8');
for (const t of series) {
  const ref = sources.split('\n').find(row => row.startsWith('| [') && row.includes('](' + t.id + '/bg.webp)'));
  assert.ok(ref?.includes('commons.wikimedia.org/wiki/File') && ref.includes('youtube.com/watch?v='), t.id);
}

assert.deepEqual(favorites(), []);
assert.equal(rotationLabel(), 'All paintings');
S.themeCycle = ['stanczyk'];
toggleFavorite('starry-night');
assert.deepEqual(S.themeCycle, []);
assert.equal(rotationLabel(), '1 favorite');
toggleFavorite('mona-lisa');
flush();
assert.deepEqual(JSON.parse(localStorage.getItem('rc3')).set.themeFavorites, S.themeFavorites);
assert.equal(rotationLabel(), '2 favorites');
assert.deepEqual(ids(findWorks(works, { liked: true, query: 'Gogh' })), ['starry-night']);
toggleFavorite('starry-night');
assert.deepEqual(ids(favorites()), ['mona-lisa']);

const liked = ['starry-night', 'mona-lisa', 'great-wave'];
let state = { theme: 'stanczyk', themeRotate: 'open', themeFavorites: liked };
// Simulate multiple complete shuffles, reloading the saved settings on each launch.
for (let pass = 0; pass < 10; pass++) {
  const seen = new Set();
  for (let i = 0; i < liked.length; i++) {
    const previous = state.theme;
    pickTheme(state);
    assert.notEqual(state.theme, previous);
    seen.add(state.theme);
    state = JSON.parse(JSON.stringify(state));
  }
  assert.deepEqual(seen, new Set(liked));
}
state.themeRotate = 'daily';
pickTheme(state, works, '2026-07-01');
const first = state.theme;
pickTheme(state, works, '2026-07-01');
assert.equal(state.theme, first);
pickTheme(state, works, '2026-07-02');
assert.notEqual(state.theme, first);
assert.ok(liked.includes(state.theme));
state.themeRotate = 'off';
state.theme = 'stanczyk';
pickTheme(state);
assert.equal(state.theme, 'stanczyk');

// A partial installation must never select unavailable artwork, even from a saved queue.
setAvail(['stanczyk', 'mona-lisa']);
assert.equal(galleryWorks().length, 2);
state = { theme: 'stanczyk', themeRotate: 'open', themeFavorites: liked, themeCycle: ['great-wave'] };
pickTheme(state);
assert.equal(state.theme, 'mona-lisa');
pickTheme(state);
assert.equal(state.theme, 'mona-lisa');
state.themeFavorites = ['missing'];
pickTheme(state);
assert.equal(state.theme, 'stanczyk');
state.themeFavorites = [];
pickTheme(state);
assert.equal(state.theme, 'mona-lisa');
console.log('Gallery tests passed for ' + works.length + ' themes, search, favorites and rotation.');
