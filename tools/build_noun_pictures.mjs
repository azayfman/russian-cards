// Run only when the curated list changes. Requires curl and ImageMagick's montage.
// An optional directory of downloaded PNGs lets subsequent runs reuse originals.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { grid, nounArt, sheetPath } from '../js/noun-pictures.js';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const dir = 'art/nouns', revision = '1ffb34c752ecf5d402f04cfb4b392c77f57c54bc';
mkdirSync(dir, {recursive:true});
const cache = process.argv[2] || mkdtempSync(join(dir, '.sources-'));
mkdirSync(cache, {recursive:true});
const credits = ['# Flashcard picture credits', '',
  'The original PNGs are resized and packed into transparent WebP sheets for offline study. Each row links to its original image. Locations count from the top left, starting at 1.', ''];
const platforms = {
  fluent: [
    '## Microsoft Fluent Emoji',
    `[Fluent Emoji on GitHub](https://github.com/microsoft/fluentui-emoji/tree/${revision}) · Copyright © Microsoft Corporation · [MIT license](MICROSOFT-LICENSE.txt).`
  ],
  arasaac: [
    '## ARASAAC',
    'Sergio Palao created these pictograms for [ARASAAC](https://arasaac.org/). The Government of Aragón owns them. The pictograms and their WebP sheets are available under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). See the [original terms](https://arasaac.org/terms-of-use).'
  ]
};
function source(key) {
  if (typeof key === 'number') return [key, `https://static.arasaac.org/pictograms/${key}/${key}_300.png`];
  const [name, variant] = key.split('/');
  const file = name.toLowerCase().replaceAll(' ', '_') + '_3d' + (variant ? '_default' : '') + '.png';
  return [name, encodeURI(`https://raw.githubusercontent.com/microsoft/fluentui-emoji/${revision}/assets/${key}/3D/${file}`)];
}
try {
  const size = grid * grid;
  for (const [platform, rows] of Object.entries(nounArt)) {
    const [title, note] = platforms[platform];
    credits.push(title, '', note, '', '| Russian | Original | Sheet | Row | Column |', '| --- | --- | --- | --- | --- |');
    for (let i = 0; i < rows.length; i += size) {
      const sheet = sheetPath(platform, i), file = sheet.split('/').pop();
      const files = rows.slice(i, i + size).map(([key, ...ids], j) => {
        const [name, url] = source(key);
        const path = join(cache, name + '.png');
        if (!existsSync(path)) execFileSync('curl', ['-fsSL', '--retry', '2', '--remove-on-error', url, '-o', path]);
        const words = [...new Set(ids.map(id => id.split(':').slice(id.startsWith('v:') ? 2 : 1).join(':').split(' (')[0]))];
        credits.push(`| ${words.join(', ')} | [${name}](${url}) | [${file}](${file}) | ${Math.floor(j/grid)+1} | ${j%grid+1} |`);
        return path;
      });
      // Fill every sheet to the same dimensions so the CSS coordinates stay exact.
      while (files.length < size) files.push('null:');
      execFileSync('montage', ['-background', 'none', ...files, '-tile', grid+'x'+grid, '-geometry', '184x184+4+4', '-quality', '88', sheet]);
    }
    credits.push('');
  }
  writeFileSync(join(dir, 'SOURCES.md'), credits.join('\n'));
} finally {
  if (!process.argv[2]) rmSync(cache, {recursive:true,force:true});
}
