// Collect the same prompts as the app. This offline build runs with empty
// storage and reads only checked-in course data.
import './test/shim.mjs';
import { loadData, loadDict, CARDS, D, ALL_LESSONS, byL, byLx, byLn, sayOf } from '../js/data.js';
import { markedSpeech, sayEn, ACU, vowelCount } from '../js/util.js';
import { recUrls } from '../js/audio.js';
import { soloWord, movedForms, ABC } from '../js/drill-words.js';

await loadData();
await loadDict();
const lines = {ru:new Map(), en:new Map()}, lessons = {};
function lesson(n) {
  const native = new Set(), ru = new Set(), en = new Set();
  function word(text) {
    const files = recUrls(text);
    if (files) {
      for (const url of files) native.add(url.slice('audio/w/'.length,-4));
      return;
    }
    const line = markedSpeech(text);
    if (!line) return;
    if (!lines.ru.has(line)) lines.ru.set(line,n);
    ru.add(line);
  }
  function card(c) {
    word(sayOf(c));
    const gloss = sayEn(c.en);
    if (gloss) {
      if (!lines.en.has(gloss)) lines.en.set(gloss,n);
      en.add(gloss);
    }
    if (c.t !== 'v') return;
    const head = soloWord(c.ru);
    if (!head) return;
    word(head);
    if (head.includes(ACU) && vowelCount(head)>=2 && !head.includes('-'))
      for (const [form] of movedForms(c,head)) word(form);
  }
  if (!n) {
    for (const [,name] of ABC) word(name);
  } else {
    for (const c of [...(byL[n] || []), ...(byLx[n] || []), ...(byLn[n] || [])]) card(c);
    for (const id of [...(D.vl[n] || []), ...(D.vx?.[n] || [])]) {
      const c=CARDS['c:'+id];
      card(c);
      c.vb.np.forEach((form,i) => { if (form) card(CARDS['f:'+id+':'+i]); });
    }
  }
  lessons[n] = {native:[...native], ru:[...ru], en:[...en]};
}
for (const n of [...ALL_LESSONS(),0]) lesson(n);
console.log(JSON.stringify({ru:[...lines.ru], en:[...lines.en], lessons}));
