// The dictionary holds real IPA sequences. Fall back to spelling rules for
// unseen names, foreign terms and inflected words outside the dictionary.
const vowels = 'аеиоуыэюяё';
const isVowel = c=>!!c && vowels.includes(c);
const consonant = {б:'b',в:'v',г:'ɡ',д:'d',ж:'ʒ',з:'z',й:'j',к:'k',л:'ɭ',м:'m',н:'n',п:'p',р:'r',с:'s',т:'t',ф:'f',х:'x',ц:'ts',ч:'tʃʲ',ш:'ʃ',щ:'ɕː'};
const devoiced = {б:'п',в:'ф',г:'к',д:'т',ж:'ш',з:'с'};
const full = {а:'ɑ',я:'ɑ',о:'o',ё:'ɵ',и:'i',у:'u',ю:'u',э:'ɛ',е:'e',ы:'y'};
const weak = {а:'a',я:'ʌ',о:'ʌ',ё:'ɵ',и:'ɪ',у:'u',ю:'u',э:'ɛ',е:'i',ы:'y'};
const latin = 'эй би си ди и эф джи эйч ай джей кей эл эм эн о пи кью ар эс ти ю ви даблъю экс уай зэд'.split(' ');
const number = ['ноль','один','два','три','четыре','пять','шесть','семь','восемь','девять'];

function spell(marked) {
  const w=marked.replace(/́/g,'');
  const indices=[...w].flatMap((c,i)=>isVowel(c)?[i]:[]);
  const stress=marked.includes('́') ? marked.indexOf('́')-1 : w.includes('ё') ? w.indexOf('ё') : indices.at(-2) ?? indices[0];
  let out='';
  for (let i=0;i<w.length;i++) {
    const c=w[i], next=w[i+1]||' ', prev=w[i-1];
    if (isVowel(c)) {
      const glide='еёюя'.includes(c) && (!prev || isVowel(prev) || 'ъь'.includes(prev));
      out+=(i===stress?'ˈ':'')+(glide?'j':'')+(i===stress?full[c]:weak[c]);
    } else if (consonant[c]) {
      const soft='иеёьюя'.includes(next) && !'жшцйщч'.includes(c);
      const letter=devoiced[c] && ' пткфсшчщцх'.includes(next) ? devoiced[c] : c;
      out+=(soft && c==='л' ? 'l' : consonant[letter])+(soft?'ʲ':'');
    }
  }
  return out;
}
export function wordPhones(w,words) {
  if (Object.hasOwn(words,w)) return words[w];
  if (w.includes('́')) {
    const bare=w.replace(/́/g,'');
    if (words[bare]) {
      const syllable=w.slice(0,w.indexOf('́')).match(/[аеёиоуыэюя]/gu)?.length;
      const before=words[bare].split('ˈ')[0].match(/[aeiouyɑɛʌɪəɵ]/gu)?.length || 0;
      if (syllable===before+1) return words[bare];
    }
  }
  return spell(w);
}
export function phoneIds(text,dict) {
  const words = text.toLowerCase().match(/[а-яё́]+|[a-z]+|\d+|[.!?,:;…]/gu) || [];
  const ipa=[];
  const add=w=>ipa.push(wordPhones(w,dict.words));
  for (const word of words) {
    if (/^[а-яё]/.test(word)) add(word);
    else if (/^[a-z]/.test(word)) for (const c of word) add(latin[c.charCodeAt(0)-97]);
    else if (/^\d/.test(word)) for (const c of word) add(number[c]);
    else if (ipa.length) ipa[ipa.length-1]+=word==='…' ? '.' : word;
  }
  const map=dict.phones, ids=[...map['^'],...map._];
  for (const p of ipa.join(' ')) if (map[p]) ids.push(...map[p],...map._);
  if (ids.length<4 || ids.length>900) throw Error('Unsupported pronunciation length');
  return [...ids,...map.$];
}

// Bound the memory used by VITS on phones. Prefer a clause break.
export function voiceChunks(text) {
  const chunks=[];
  for (const s of text.split(/(?<=[.!?…])\s+/u)) {
    let rest=s.trim();
    while (rest.length>112) {
      const prefix=rest.slice(0,112);
      const last=Math.max(prefix.lastIndexOf(', '),prefix.lastIndexOf('; '),prefix.lastIndexOf(': '));
      const cut=last>=42 ? last+1 : prefix.lastIndexOf(' ');
      if (cut<=0) throw Error('Word too long');
      chunks.push(rest.slice(0,cut));
      rest=rest.slice(cut).trim();
    }
    if (rest) chunks.push(rest);
  }
  return chunks;
}
