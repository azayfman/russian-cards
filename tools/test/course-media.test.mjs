// Example sentences linked to their cards (the examples block of tools/build_site.py) and the recordings index
// (tools/fetch_audio.py: data/audio.json, audio/SOURCES.txt, audio/w): every example reaches a card through the app's own
// lookup, and every recording, source line and credit agrees with the others and with the course's stress.
import './shim.mjs';
import { nounArt, sheetPath, nounPicture, grid } from '../../js/noun-pictures.js';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
Object.assign(globalThis, { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: false }), requestAnimationFrame() { }, cancelAnimationFrame() { } });
const nd = { style: { setProperty() { } }, dataset: {}, classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } }, addEventListener() { }, querySelector() { return null; }, querySelectorAll() { return []; }, setAttribute() { }, focus() { } };
document.querySelector = () => nd; document.createElement = () => nd; document.body.style = {};
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const DM = await import('../../js/data.js'); await DM.loadData();
const { prepSentences, headAcc } = await import('../../js/drills.js'); await prepSentences();
const { hooks, faces } = await import('../../js/session.js');
const { norm, plain } = await import('../../js/util.js');
const A = '\u0301', LET = /[а-яёА-ЯЁ\u0301a-zA-Z-]/;
const examples = JSON.parse(read('data/examples.json')), senses = JSON.parse(read('data/card-examples.json'));
const {wordAt, contextGap}=await import('../../js/coach.js');
const matched=new Set(), phrases=JSON.parse(read('data/sentences.json')), drillFiles=new Map();
function checkOrigin(card, [ru,en,,ref]) {
  if (ref===null) return assert.ok(senses[card.id],card.id);
  if (typeof ref==='string') {
    const x=JSON.parse(read('data/tr/t'+card.n+'.json')).items.find(x=>x[0]===ref);
    return assert.deepEqual(x?.slice(2,4),[ru,en],card.id+' translation');
  }
  assert.ok(Array.isArray(ref),card.id+' needs an example source');
  const [kind,n,key]=ref;
  if (kind==='entry') {
    assert.equal(key,card.id);
    return assert.equal(ru,card.ex);
  }
  assert.ok(n<=card.n,card.id+' reaches ahead to '+n);
  let row;
  if (kind==='phrase') {
    const p=phrases[n][key-1];
    row=[p[0].replace(/[{}]/g,''),p[1]];
  } else {
    assert.equal(kind,'drill');
    if (!drillFiles.has(n)) drillFiles.set(n,new Map(JSON.parse(read('data/lab/s'+n+'.json')).items.map(x=>[x[0],x])));
    const x=drillFiles.get(n).get(key);
    row=[x[2].replace('{}',x[3]),x[6]];
  }
  assert.deepEqual(row,[ru,en],card.id+' source '+ref.join(' / '));
}

// ----- examples: each entry is shown on a card, its target form stands in its sentence, and all course entries have a usable gap
const cards = [...new Set([...Object.values(DM.byL).flat(), ...Object.values(DM.byLx).flat(), ...Object.values(DM.byLn || {}).flat()])];
const shown = new Set(); let official = 0, withEx = 0;
const exOf = w => cards.filter(c => norm(c.ru) === w).map(c => hooks.exampleFor(c));
for (const c of cards) {
  const e = hooks.exampleFor(c), k = c.n + ':' + norm(plain(headAcc(c.ru)) || c.key);
  if (DM.byL[c.n]?.includes(c)) {
    official++;
    checkOrigin(c,e);
    const gap=contextGap(e);
    assert.ok(gap, `${c.id} needs an example with a whole word or phrase to complete`);
    assert.equal(wordAt(gap.text,e[2]),-1,`${c.id} gives away the target`);
    if (/^(и|ни)…/.test(c.ru)) assert.equal(gap.count,2);
    if (senses[c.id]) {
      assert.deepEqual(e,senses[c.id],`${c.id} has lost its specific example`);
      matched.add(c.id);
    }
    withEx++;
  }
  if (e && examples[k] && examples[k][0] === e[0]) shown.add(k);
}
// Built-in notes: each belongs to a real card and appears with the answer, never on the question side.
const { stH } = await import('../../js/util.js');
for (const [id, text] of Object.entries(DM.CARD_NOTES)) {
  const c = DM.CARDS[id]; assert.ok(c, id + ' has a note but no card');
  const [front, back] = faces(c), html = stH(text);
  assert.ok(back.includes(html) && !front.includes(html), id + ' shows its note only with the answer');
}
// The news words (course.json "news") are cards once js/data.js builds them (byLn); until then their examples wait for them.
const course = JSON.parse(read('data/course.json')), newsKeys = new Set();
if (!DM.byLn) for (const [n, rows] of Object.entries(course.news || {})) for (const r of rows) newsKeys.add(n + ':' + norm(plain(headAcc(r[0])) || norm(r[0])));
const unseen = Object.keys(examples).filter(k => !shown.has(k) && !newsKeys.has(k));
assert.equal(unseen.length, 0, 'examples no card shows: ' + unseen.slice(0, 10).join(', '));
for (const [k, e] of Object.entries(examples)) {
  if (!e[2]) continue;
  let at = e[0].indexOf(e[2]); while (at >= 0 && (LET.test(e[0][at - 1] || ' ') || LET.test(e[0][at + e[2].length] || ' '))) at = e[0].indexOf(e[2], at + 1);
  assert.ok(at >= 0, `${k}: target «${e[2]}» is not a word of «${e[0]}»`);
  assert.ok(plain(e[0]).replace(/[^а-яё ]/gi, '').trim().split(/\s+/).length > e[2].split(/\s+/).length, `${k}: the sentence is only the card's own words`);
}
assert.equal(official,DM.LESSONS().flatMap(n=>DM.byL[n]).length);
assert.equal(withEx,official);
assert.deepEqual(matched,new Set(Object.keys(senses)));
const one = (w, re, why) => { const es = exOf(w); assert.ok(es.length && es.every(e => e && re.test(e[0])), why + ': ' + JSON.stringify(es.map(e => e && e[0]))); };
one('по-испански', /по-испа́нски/, 'по-испански shows по-испански, not «испанский язык»');
one('англичанин', /англича́нин/, 'англичанин shows англичанин, not англичанка');
one('англичанка', /англича́нка/, 'англичанка has its own sentence');
one('теплый', /тёпл(?:ый|ая|ое|ые|ого|ой|ом|ую|ым|ых)(?![а-яё])/i, 'тёплый shows the adjective, not the adverb тепло');
one('убивать / убить', /уби/, 'a pair card finds a sentence with either member');

// Homonyms and numerals can match a form or a common stem and still
// demonstrate the wrong meaning. Check both the gap and its English cue.
for (const [n,word,answer,cue] of [
  [13,'2 (два) часа','два часа',/two o.clock/i],
  [13,'5 часов','пять часов',/five o.clock/i],
  [13,'6 часов утра','шесть часов утра',/six in the morning/i],
  [13,'6 часов вечера','шесть часов вечера',/six p\.m\./i],
  [27,'тихий','тихих',/quiet/i],
  [28,'за + Instr.','за детьми',/pick up the kids/i],
  [29,'ванна','ванна',/bathtub/i],
  [29,'против + Gen.','против',/against/i],
  [32,'пехота','пехоте',/infantry/i],
  [35,'посадка','посадки',/landing/i],
  [103,'суша','сушу',/land/i],
  [104,'очищать / очистить','очистили',/cleared/i],
  [108,'художественный','художественный',/art museum/i]
]) {
  const id=`v:${n}:${word}`, card=DM.CARDS[id];
  assert.ok(card,id);
  const ex=hooks.exampleFor(card);
  assert.equal(plain(ex[2]),answer,id);
  assert.match(ex[1],cue,id);
  assert.equal(contextGap(ex).text.replace('_____',ex[2]),ex[0],id);
}

// ----- recordings: one file per entry, one source line per file, credits that add up, no other stress than the course's
const audio = JSON.parse(read('data/audio.json')), W = audio.w;
const files = new Set(readdirSync(new URL('../../audio/w/', import.meta.url)).filter(f => f.endsWith('.mp3')).map(f => f.slice(0, -4)));
const fids = Object.values(W).map(v => v[0]);
assert.equal(new Set(fids).size, fids.length, 'two words share a file');
assert.deepEqual(fids.filter(f => !files.has(f)), [], 'entries without their file');
assert.deepEqual([...files].filter(f => !fids.includes(f)), [], 'files no entry uses');
const key = s => plain(s).toLowerCase().replace(/ё/g, 'е').trim();
const src = read('audio/SOURCES.txt').split('\n').filter(l => /^\w+\.mp3\t/.test(l)).map(l => l.split('\t'));
assert.equal(src.length, fids.length, 'one source line per recording');
const sources = new Set(src.map(r=>r[2]));
for (const [sha,[file,start,end,wind]] of Object.entries(JSON.parse(read('tools/content/word-trims.json')))) {
  assert.match(sha,/^[a-f0-9]{64}$/);
  assert.ok(sources.has(file),file+' needs a source credit');
  assert.ok(start>=0 && end>start && Number.isFinite(end));
  assert.equal(typeof wind,'boolean');
}
for (const [f, word, title, by, lic] of src) {
  const k = key(word); assert.ok(W[k] && W[k][0] + '.mp3' === f, `SOURCES.txt ${f} ${word} is not the file of that word`);
  assert.ok(/^File:/.test(title) && by && lic, `SOURCES.txt ${f}: title, speaker and licence`);
  const c = audio.credits[W[k][1]]; assert.ok(c.by === by && c.lic === lic, `${word}: credit ${c.by} / ${c.lic} but SOURCES.txt says ${by} / ${lic}`);
}
const n = audio.credits.reduce((a, c) => a + c.n, 0);
assert.equal(n, fids.length, 'credits count every recording');
for (const [i, c] of audio.credits.entries()) assert.equal(c.n, Object.values(W).filter(v => v[1] === i).length, `credit ${c.by}: count`);
const rows = audio.credits.map(c => c.by + '|' + c.lic); assert.equal(new Set(rows).size, rows.length, 'a speaker and licence listed twice');
for (const c of audio.credits) {
  assert.ok(c.by && !/^\[\d+\]$|^User:|\(|^The |^Audio sample/.test(c.by), 'a speaker name as Commons wrote it: ' + c.by);
  assert.ok(/^Public domain$/.test(c.lic) || /^https?:\/\/creativecommons\.org\//.test(c.url), 'a licence without its link: ' + c.by + ' ' + c.lic);
}
for (const p of ['Pogrebnoj-Alexandroff', 'Shtooka']) assert.equal(new Set(audio.credits.filter(c => c.by.includes(p)).map(c => c.by)).size, 1, 'one name for ' + p);
// the course's own spellings of each key, with their stress (a mark, ё or a lone vowel)
const spell = {}, D = DM.D;
const addW = w => { w = w.replace(/^[\s.,!?…:;«»"()\[\]–-]+|[\s.,!?…:;«»"()\[\]–-]+$/g, ''); if (w && /^[а-яёА-ЯЁ\u0301\- ]+$/.test(w)) (spell[key(w)] ??= new Set()).add(w.toLowerCase()); };
for (const sec of ['vocab', 'extra']) for (const rows of Object.values(D[sec] || {})) for (const r of rows)
  for (let part of r[0].replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\+\s*[A-Za-z.]+/g, ' ').split(/\s*(?:\/|,|;|–| - )\s*/)) {
    part = part.replace(/[A-Za-z.]+/g, ' ').replace(/\s+/g, ' ').trim(); addW(part); part.split(' ').forEach(addW);
  }
for (const v of Object.values(D.verbs)) [v.i, ...v.np, ...v.pa, ...v.im].filter(Boolean).forEach(addW);
const stressAt = w => { const p = plain(w), i = w.indexOf(A); if (i > 0) return plain(w.slice(0, i)).length - 1; if (p.includes('ё')) return p.indexOf('ё'); const v = [...p].flatMap((ch, j) => 'аеиоуыэюя'.includes(ch) ? [j] : []); return v.length === 1 ? v[0] : -1; };
for (const [f, word, title] of src) {
  const t = (/LL-Q7737 \(rus\)-.+?-(.+)\.\w+$/.exec(title) || /Ru-(.+)\.\w+$/i.exec(title) || [])[1];
  if (!t || !(t.includes(A) || /ё/i.test(t)) || t.includes(' ')) continue;
  const tw = t.toLowerCase(), ts = stressAt(tw), sp = [...(spell[key(word)] || [])];
  assert.ok(!sp.length || sp.some(s => { const cs = stressAt(s); return cs < 0 || (cs === ts && /ё/.test(s) === /ё/.test(tw)); }), `${f} ${title} is stressed otherwise than the course (${sp.join(', ')})`);
}
assert.equal(src.find(r=>r[1]==='вина')?.[2], 'File:Ru-вина́.ogg', 'guilt needs final stress');
assert.equal(src.find(r=>r[1]==='болото')?.[2], 'File:Ru-боло́то.ogg');
assert.equal(src.find(r=>r[1]==='лагерь')?.[2], 'File:Ru-лагерь.ogg');
for (const k of ['пора', 'была', 'должно', 'счастливо', 'аренда']) assert.ok(!W[k], k + ': the recording of another stress, or a fragment, is gone');
console.log(`Examples: ${Object.keys(examples).length} entries, all shown; ${withEx} of ${official} official cards have one. Recordings: ${fids.length} files, ${audio.credits.length} credit rows, sources and stress agree.`);

// ----- pictures: offline sheets, per-image credits, and a single noun for every assigned card
const { S, saneSet } = await import('../../js/store.js');
const { CARDS } = DM;
const ids = new Set(), media = JSON.parse(read('data/assets.json')).core;
const entries = read('art/nouns/SOURCES.md').split('\n').filter(l => l.startsWith('| ') && l.includes('](https://'));
let index = 0;
for (const [platform, rows] of Object.entries(nounArt)) {
  for (const [i, [source, ...cards]] of rows.entries()) {
    const file = sheetPath(platform, i), line = entries[index++];
    assert.ok(media.includes(file), file);
    assert.ok(line.includes('['+String(source).split('/')[0]+'](') && line.includes('('+file.split('/').pop()+')'), line);
    assert.ok(line.endsWith(`| ${Math.floor(i / grid) % grid + 1} | ${i % grid + 1} |`),line);
    for (const id of cards) {
      const c = CARDS[id];
      assert.ok(c && c.t === 'v' && c.pos === 'n', id);
      assert.match(c.ru.replace(/\([^)]*\)/g, '').trim(), /^[а-яё́-]+$/iu, id);
      assert.ok(!ids.has(id), 'Repeated picture for '+id);
      ids.add(id);
      assert.ok(nounPicture(c).includes(file), id);
    }
  }
}
assert.equal(index, entries.length);
assert.equal(S.nounPictures, 'back');
assert.deepEqual(saneSet({nounPictures:'bad'}), {});
for (const c of Object.values(CARDS)) {
  if (c.t === 'v' && !ids.has(c.id)) assert.equal(nounPicture(c), '', c.id);
}
const house = CARDS['v:1:дом'], phrase = CARDS['v:3:До свидания.'];
const sides = c => faces(c).slice(0, 2).map(s => s.includes('noun-picture'));
for (S.dir of ['ru', 'en']) for (S.cardExtras of [false, true]) {
  for (const [mode, expected] of [['back',[false,true]], ['both',[true,true]], ['off',[false,false]]]) {
    S.nounPictures = mode;
    assert.deepEqual(sides(house), expected);
    assert.deepEqual(sides(phrase), [false,false]);
    assert.deepEqual(sides(CARDS['v:1:урок']), [false,false]);
  }
}
console.log(ids.size+' noun cards, '+index+' pictures, both directions and all picture settings.');
