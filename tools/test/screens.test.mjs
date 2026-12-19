// The screens package: Cards tab (import, tables, bulk), global search, Progress and Settings figures.   node tools/test/screens.test.mjs
import './shim.mjs';
import assert from 'node:assert/strict';
const nodes = new Map();
const node = selector => {
  if (!nodes.has(selector)) nodes.set(selector, { style: { setProperty() { } }, dataset: {}, hidden: true, classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } }, addEventListener() { }, querySelector(s) { return node(selector + ' ' + s); }, querySelectorAll() { return []; }, focus() { }, blur() { }, setAttribute() { }, append() { }, remove() { }, prepend() { }, insertAdjacentHTML() { }, getBoundingClientRect() { return { width: 100, height: 100, top: 1, left: 1 }; } });
  return nodes.get(selector);
};
document.querySelector = node; document.body.style = {}; document.createElement = () => node('tmp');
const heard = {}; document.addEventListener = globalThis.addEventListener = (k, f) => { (heard[k] ??= []).push(f); };
Object.assign(globalThis, { innerWidth: 430, innerHeight: 932, matchMedia: () => ({ matches: false }), requestAnimationFrame() { }, cancelAnimationFrame() { } });
globalThis.speechSynthesis = { getVoices: () => [], cancel() { }, addEventListener() { }, speak(u) { u.onend && u.onend(); } }; globalThis.SpeechSynthesisUtterance = class { };
let checks = 0; const ok = (c, m) => { checks++; assert.ok(c, m); }, eq = (a, b, m) => { checks++; assert.deepEqual(a, b, m); };

const { S, ST, META } = await import('../../js/store.js');
const { loadData, CARDS, byL, loadDict, DICT, customDecks, CUSTOM0 } = await import('../../js/data.js');
await loadData(); await loadDict();
const br = await import('../../js/browse.js');
const D = (await import('../../js/data.js')).DICT;

// ----- importing lists of words (custom-cards#2, #3)
const pairs = r => r.map(x => x.join(' = '));
{
  const anki = '#separator:tab\n#html:true\n#tags column:3\nмолоко́\tmilk\tL1 food\n<b>хлеб</b>\tbread&nbsp;(loaf)\t\n"он сказа́л ""да"""\the said yes\t\nздра́вствуйте\thello<br>(formal)\t\nсобака\t<div>dog</div>\tanimals\n"Как дела́?\nХорошо́"\t"How are you? / Fine"\t\n';
  eq(br.freshRows([['всё','all'],['все','all'],['все','All'],["за'мок",'lock'],['замо́к','lock']], [{ru:'за́мок',en:'lock'}]),
     [['всё','all'],['все','all'],['замо́к','lock']], 'skip repeated rows, preserve ё and different stress');
  eq(pairs(br.parseLines(anki)), ['молоко́ = milk', 'хлеб = bread (loaf)', 'он сказа́л "да" = he said yes', 'здра́вствуйте = hello / (formal)', 'собака = dog', 'Как дела́? / Хорошо́ = How are you? / Fine'], 'Anki plain text with HTML and tags');
  const full = '#separator:tab\n#html:false\n#guid column:1\n#notetype column:2\n#deck column:3\nb3Xk!q9\tBasic\tRussian::L1\tмолоко\tmilk\n';
  eq(pairs(br.parseLines(full)), ['молоко = milk'], 'guid, notetype and deck columns dropped');
  eq(pairs(br.parseLines('Russian,English\n"молоко, свежее","milk, fresh"\n"Я не знаю, что делать",I do not know what to do\n')), ['молоко, свежее = milk, fresh', 'Я не знаю, что делать = I do not know what to do'], 'quoted CSV with a header row');
  ok(br.parseLines('Russian,English\nмолоко,milk\n').skipped === 1, 'the header row is counted as skipped');
  eq(pairs(br.parseLines('молоко,milk;хлеб,bread;дом,house, home;')), ['молоко = milk', 'хлеб = bread', 'дом = house, home'], 'Quizlet rows separated by semicolons');
  eq(pairs(br.parseLines('кот = cat\nсобака - dog\nmilk\tмолоко\n# a note\n')), ['кот = cat', 'собака = dog', 'молоко = milk'], 'pasted lines, either order');
  eq(pairs(br.parseLines('\uFEFFмолоко\tmilk\r\nхлеб\tbread\r\n')), ['молоко = milk', 'хлеб = bread'], 'BOM and CRLF');
  eq(br.splitRows('a,"b,""c""\nd",e\nf,g', ','), [['a', 'b,"c"\nd', 'e'], ['f', 'g']], 'RFC 4180 rows');
  eq(br.unhtml('a&amp;b &#1084;&#x43E; <i>x</i>'), 'a&b мо x', 'entities and tags');
  eq(br.unhtml('&#99999999; &#xd800;'), '&#99999999; &#xd800;', 'malformed entities cannot interrupt an import');
  // the file's own encoding: Windows-1251 from a Russian Excel, UTF-16 by its mark
  const cp = Uint8Array.from([0xEC, 0xEE, 0xEB, 0xEE, 0xEA, 0xEE, 0x09, 0x6D, 0x69, 0x6C, 0x6B]);
  eq(await br.readText({ arrayBuffer: async () => cp.buffer }), 'молоко\tmilk', 'cp1251 decoded');
  const u16 = new Uint8Array([0xFF, 0xFE, ...[...'дом\thouse'].flatMap(ch => [ch.charCodeAt(0) & 255, ch.charCodeAt(0) >> 8])]);
  eq(await br.readText({ arrayBuffer: async () => u16.buffer }), 'дом\thouse', 'UTF-16 decoded');
}

// ----- the table a card shows (browse#1, browse#8, browse#10, c-dict-nouns#10)
{
  const find = (n, w) => byL[n].find(c => c.ru.replace(/\u0301/g, '').startsWith(w));
  const rus = find(5, 'русский'), pyat = find(3, 'пять');
  if (rus) { const t = br.tableFor(rus, D); ok(t.ad && !t.nd, 'русский shows its adjective forms'); }
  if (pyat) eq(br.tableFor({ ...pyat, pos: '#' }, D), {}, 'a numeral shows no invented table');      // build_course.py tags cardinals '#'
  const anyNoun = Object.values(CARDS).find(c => c.t === 'v' && c.pos === 'n' && c.lem && D.n[c.lem]);
  ok(br.tableFor(anyNoun, D).nd, 'a noun shows its declension');
  const adj = Object.values(CARDS).find(c => c.t === 'v' && c.pos === 'a' && c.lem && D.a[c.lem] && D.a[c.lem][2][0][1]);
  const h = br.adjTable(D.a[adj.lem]);
  ok(h.includes('Acc. <small>inan.</small>') && h.includes('Acc. <small>anim.</small>'), 'both accusatives');
  ok(!br.nounTable(['', 0, 2, ['a', '', '', '', '', ''], ['', '', '', '', '', '']]).includes('> ·'), 'no leading dot in the note');
  const byt = Object.values(CARDS).find(c => c.t === 'c' && c.vb && c.vb.i.replace(/\u0301/g, '') === 'быть');
  if (byt) ok(br.verbTable(byt.vb).startsWith('<div class="cjh">Future'), 'быть lists future forms');
}

// ----- deck numbers (custom-cards#6, sync#5): two devices must not both make deck 1001
{
  const ids = new Set(); for (let i = 0; i < 200; i++) ids.add(br.newDeckId());
  ok(ids.size === 200 && [...ids].every(id => id > CUSTOM0 && Number.isSafeInteger(id)), 'random deck ids');
}

// ----- bulk actions act on what the list shows (bh-views-browse#2)
{
  Object.assign(br.BR, { q: 'больни', lesson: 'deck', status: 'all', type: 'all', sort: 'book' }); S.lessons = [1];
  const cs = br.brList(); ok(cs.length > 0 && cs.wide, 'a search outside the deck widens, and the bulk sheet gets the same cards');
  br.BR.q = '';
}

// ----- your own cards go with what points at them (custom-cards#10, state-integrity#10)
{
  const u = br.newCustom("тестовое сло'во", 'test word', CUSTOM0); ok(u && CARDS[u.id] && u.ru.includes('\u0301'), 'a custom card, stress from the apostrophe');
  ST.cards[u.id] = { s: 2, i: 5, d: Date.now(), r: 1, l: 1 }; META.evidence = { cards: { [u.id]: { read: [1, 2] } }, topics: {}, pairs: { [JSON.stringify([u.id, 'x'])]: [1, 2] }, misses: [{ id: u.id }, { id: 'v:1:x' }] };
  br.deleteCustoms([u.id]);
  ok(!CARDS[u.id] && !ST.cards[u.id] && !META.evidence.cards[u.id] && META.evidence.misses.length === 1 && !Object.keys(META.evidence.pairs).length, 'deleting it clears its schedule, notebook rows and pairs');
}

// ----- global search (search#8, search#10, search#v1, search#4)
{
  const sr = await import('../../js/search.js');
  eq(sr.skey('  По-ру́сски, «спаси́бо»!  '), 'по русски спасибо', 'query key: no stress, punctuation and hyphens as spaces');
  eq(sr.skey('don’t'), "don't", 'curly apostrophe');
  ok(sr.wordScore('книга на столе', ['стол', 'книга']) > 0 && !sr.wordScore('книга', ['книга', 'стол']), 'every word must appear, in any order');
  ok(sr.wordScore('по русски', ['по']) > sr.wordScore('помощь', ['по']), 'a whole word ranks above a part of one');
  ok(!sr.wordScore('опора', ['по']) && sr.wordScore('потом', ['по']) === 2, 'a word of one or two letters must start a word');
  eq(sr.fromLayout('ljv'), 'дом', 'the Russian layout typed on an English keyboard');
  eq(sr.translit('privet'), 'привет', 'transliteration');
  const noun = Object.values(CARDS).find(c => c.t === 'v' && c.pos === 'n' && c.lem && D.n[c.lem] && D.n[c.lem][3][1]);
  const fs = sr.formsOf(noun, D);
  ok(fs.length && fs.every(([k]) => /[а-яё]/.test(k)), 'only Russian forms are indexed, not gender letters or flags');
  ok(fs.some(([, l]) => /gen\. sg\./.test(l)), 'a form says which form it is');
  ok(sr.hl('Я чита́ю кни́гу', ['книгу'], true).includes('<mark') && sr.hl('Я чита́ю кни́гу', ['книгу'], true).includes('class="st"'), 'the match is marked, stress kept as in the app');
  ok(sr.snippet('a '.repeat(80) + 'книга ' + 'b '.repeat(80), ['книга']).startsWith('…'), 'a snippet starts near the match');
}

// ----- Progress (stats#1, stats#v1, visual#2)
{
  const st = await import('../../js/stats.js');
  const ids = Object.keys(CARDS).filter(id => id.startsWith('v:')).slice(0, 4);
  ST.cards[ids[0]] = { s: 2, i: 9, d: Date.now(), r: 6, l: 4, su: 1 }; ST.cards[ids[1]] = { s: 2, i: 9, d: Date.now(), r: 6, l: 2 }; ST.cards[ids[2]] = { s: 2, i: 9, d: Date.now(), r: 6, l: 1 };
  const h = st.hardest(); ok(!h.includes(ids[0]) && h[0] === ids[1] && h.includes(ids[2]), 'the list leaves out suspended cards, most forgotten first; Study them studies this same list');
  // a word marked as known, then checked once: its first row is a checkup, the next is a review
  ST.cards[ids[3]] = { s: 2, i: 30, d: Date.now(), r: 2, l: 0 };
  const rows = [[1, ids[3], 3, 2, 40, 900, 'review', 25], [2, ids[3], 3, 2, 80, 900, 'review', 40], [3, ids[1], 3, 2, 9, 900, 'review', 5, 0], [4, ids[1], 3, 2, 9, 900, 'review', 9, 5]];
  eq([...st.priorChecks(rows)], [0, 2], 'first checkups of words known before');
  const b = st.bars([0, 5, 10], ['a', '', 'c']);
  ok((b.match(/height:14px/g) || []).length === 3, 'every column has a label slot, so the bars share one baseline');
  ok(b.includes('height:72px') && b.includes('height:0px'), 'bar heights in pixels of the room left');
}

// ----- Settings (settings-ux#2, copy#13, docs#1)
{
  const se = await import('../../js/settings.js'), ui = await import('../../js/ui.js');
  const rows = se.SECTIONS().flatMap(g => g[2]().filter(Boolean).map(r => [g[0], r]));
  const find = q => rows.filter(([g, r]) => se.rowScore(r, g, q.split(' '))).map(([, r]) => (/data-k="([^"]+)"/.exec(r) || /data-act="([^"]+)"/.exec(r) || [])[1]);
  ok(find('font').includes('ruFont'), 'font finds the typeface');
  ok(find('delete').includes('resetAll'), 'delete finds Reset all progress');
  ok(find('notification').includes('reminder'), 'notification finds the reminder');
  ok(find('vibrate').includes('haptics'), 'vibrate finds haptics');
  ok(find('hands-free').length >= 5, 'a section name finds its rows');
  ok(!find('xp').includes('export'), 'xp does not match inside Export');
  ok(se.rowScore(ui.tog('fx', 'Living painting', 'x'), 'Motion', ['painting']) > se.rowScore(ui.tog('themeRotate', 'Change', 'Heart paintings in the gallery'), 'Look', ['painting']), 'a row named by the word ranks above one that mentions it');
  S.timebox = 0; eq(ui.stepTxt('timebox', se.SPEC.timebox), 'Off', 'zero says Off'); S.matureIvl = 21; eq(ui.stepTxt('matureIvl', se.SPEC.matureIvl), '21 days', 'days in full');
  const cr = se.credits(); ok(cr.filter(c => c.by === 'Shtooka Project').length === 1 && !cr.some(c => c.by === '[1]'), 'one Shtooka Project row, no speaker called [1]');
}

console.log(`screens: all ${checks} checks passed`);
