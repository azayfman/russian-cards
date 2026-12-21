import { CARDS, cardVersion } from './data.js';
import { S, ST, META } from './store.js';
import { headword, norm, plain, shuffle } from './util.js';
import { tokens, storyText, SOURCES } from './news-store.js';

let indexed, course;
function index() {
  if (indexed === cardVersion) return course;
  indexed = cardVersion;
  course = new Map();
  for (const c of Object.values(CARDS)) {
    if (c.t !== 'v') continue;
    const key = norm(headword(c.ru));
    if (!/^[а-я-]+$/.test(key)) continue;
    if (!course.has(key)) course.set(key,[]);
    course.get(key).push(c);
  }
  return course;
}
function missed(id) {
  return ST.cards[id]?.s === 3 || Object.values(META.evidence?.cards?.[id] || {}).some(r=>r?.[3] && r[4]<3);
}
export function lookup(word,words) {
  word = plain(word).toLowerCase();
  const [lemma=word,en,grammar,rank,form,dict] = words[word] || [];
  const key = norm(lemma);
  const matches = index().get(key) || index().get(norm(word)) || [];
  const card = matches.find(c=>c.n === S.cur) || matches.find(c=>missed(c.id)) || matches[0];
  const ids = matches.map(c=>c.id);
  if (dict) ids.push('o:'+dict);
  const weak = ids.some(missed);
  const known = !weak && ids.some(id=>ST.cards[id]?.s === 2);
  const current = !!card && card.n === S.cur;
  const status = weak ? 'missed' : current ? 'lesson' : known ? 'known' : 'new';
  return {key,card,current,known,weak,status,lemma,grammar,rank,form,meaning:en || card?.en || ''};
}

export function analyze(story,words) {
  const text = storyText(story), all = tokens(text);
  const vocab = new Map(), terms = new Set(), nouns = new Set(), weak = new Set(), lesson = new Set();
  let known = 0, uncommon = 0;
  for (const w of all) {
    if (!vocab.has(w)) vocab.set(w,lookup(w,words));
    const t = vocab.get(w);
    if (t.known) known++;
    if (t.key.length < 4) continue;
    if (t.weak) weak.add(t.key);
    if (t.current) lesson.add(t.key);
    if (!t.known && (!t.rank || t.rank > 3000)) uncommon++;
  }
  for (const w of tokens(story.title)) {
    const t = vocab.get(w);
    if (t.key.length < 4 || t.rank && t.rank <= 150 || /^(preposition|pronoun|conjunction|particle|adverb|numeral)/.test(t.grammar)) continue;
    terms.add(t.key);
    if (!t.grammar || t.grammar.startsWith('noun')) nouns.add(t.key);
  }
  const ratio = uncommon / (all.length || 1);
  const level = ratio < .18 ? 'Lighter' : ratio < .35 ? 'Moderate' : 'Challenging';
  const coverage = Math.round(100*known/(all.length || 1));
  const score = 7*Math.min(3,weak.size) + 5*Math.min(3,lesson.size) + coverage/12 + (story.body ? 3 : 0) - ratio*5;
  return {story,words,vocab,terms,nouns,weak,lesson,level,coverage,score,ratio,size:all.length,search:norm(text),related:[]};
}

// Filter and sort the complete local edition before paging. Comparisons,
// bookmarks and quizzes keep the original set and its publication order.
export const newsOrders = {
  newest:'Newest', oldest:'Oldest', articles:'Articles first', study:'For you',
  easy:'Easiest', short:'Shortest', source:'Source A–Z'
};
export function newsList(rows,{format,source,topic,query,unread,saved,order},read,pins) {
  const q=norm(query.trim());
  const shown=rows.filter(({story:r,search})=>
    (!source || source===r.source) && (!topic || topic===r.topic) &&
    (!saved || pins.has(r.id)) && (!unread || !read[r.id]) &&
    (format!=='Articles' || r.body) && (format!=='Headlines' || !r.body) &&
    (!q || search.includes(q) || norm(SOURCES[r.source][0]).includes(q)));
  const score=x=>x.score-(read[x.story.id]?10:0);
  const newest=(a,b)=>b.story.date-a.story.date;
  const byFormat=(a,b)=>Number(!!b.story.body)-Number(!!a.story.body);
  const sort={
    oldest:(a,b)=>a.story.date-b.story.date,
    articles:byFormat,
    study:(a,b)=>score(b)-score(a),
    easy:(a,b)=>a.ratio-b.ratio,
    short:(a,b)=>a.size-b.size,
    source:(a,b)=>SOURCES[a.story.source][0].localeCompare(SOURCES[b.story.source][0],'ru')
  }[order] || newest;
  return shown.sort((a,b)=>sort(a,b) || newest(a,b));
}

// Matching is only a suggestion. Require two specific headline terms, increasing
// the threshold for common terms. Never merge away either outlet's headline.
export function compareHeadlines(rows) {
  const counts = new Map();
  for (const row of rows) {
    row.related = [];
    for (const key of row.terms) counts.set(key,(counts.get(key)||0)+1);
  }
  for (let i=0;i<rows.length;i++) {
    const a = rows[i];
    for (let j=i+1;j<rows.length;j++) {
      const b = rows[j];
      if (a.story.source===b.story.source || Math.abs(a.story.date-b.story.date) > 48*3600000) continue;
      const shared = [...a.terms].filter(k=>b.terms.has(k));
      const anchors = shared.filter(k=>a.nouns.has(k) && b.nouns.has(k));
      if (!anchors.length || shared.length < 2) continue;
      if (shared.length === 2 && (anchors.length < 2 || anchors.every(k=>counts.get(k)>Math.max(5,rows.length/24)))) continue;
      a.related.push({row:b,shared});
      b.related.push({row:a,shared});
    }
  }
  for (const a of rows) a.related.sort((a,b)=>b.shared.length-a.shared.length);
}

let segmenter;
export function sentences(story) {
  if (typeof Intl.Segmenter === 'function') segmenter ??= new Intl.Segmenter('ru',{granularity:'sentence'});
  const result = [{text:story.title,para:0}];
  (story.body || '').split('\n').forEach((paragraph,i)=>{
    const parts = segmenter ? [...segmenter.segment(paragraph)].map(p=>p.segment) : paragraph.split(/(?<=[.!?…])\s+(?=[А-ЯЁ«])/u);
    // Some feeds put stray punctuation at the start of a paragraph.
    // Keep it on screen without giving the player a silent sentence.
    let prefix='';
    for (const part of parts) {
      const text=part.trim();
      if (!text) continue;
      if (!/[а-яё0-9\p{Script=Latin}]/iu.test(text)) {
        if (result.at(-1).para===i+1) result.at(-1).text+=text;
        else prefix+=text+' ';
        continue;
      }
      result.push({text:prefix+text,para:i+1});
      prefix='';
    }
  });
  return result;
}

function question(prompt,cue,answer,others,why) {
  const wrong = shuffle([...new Set(others)].filter(x=>x && x!==answer)).slice(0,3);
  if (wrong.length < 2) return null;
  return {prompt,cue,answer,choices:shuffle([answer,...wrong]),why};
}
// Every answer comes from the downloaded text. No generated facts or remote grading.
export function questions(row,rows) {
  const lines = sentences(row.story).map(x=>x.text);
  const other = rows.filter(x=>x!==row && !row.related.some(match=>match.row===x));
  const qs = [];
  const lead = lines.slice(1).find(s=>s.length >= 55 && s.length <= 460);
  if (lead) qs.push(question('Main idea · Which headline goes with this passage?',lead,lines[0],
    other.map(x=>x.story.title).filter(t=>t.length<=180),row.story.title));
  const candidates = lines.filter(s=>s.length >= 8 && s.length < 420);
  const number = candidates.find(s=>/\d+(?:[.,]\d+)?/.test(s));
  if (number) {
    const fact = number.match(/\d+(?:[.,]\d+)?/)[0];
    const value = Number(fact.replace(',','.'));
    const alternatives = [-2,-1,1,2,3].map(n=>value+n).filter(n=>n>0)
      .map(n=>String(+n.toFixed(5)).replace('.',fact.includes(',')?',':'.'));
    qs.push(question('Detail · Which number appeared here?',number.replace(fact,'_____'),fact,alternatives,number));
  }
  const gloss = t=>t.meaning.split(';')[0].trim();
  const words = [...row.vocab].filter(([w,t])=>w.length>=4 && t.meaning && gloss(t).length<=90)
    .sort((a,b)=>Number(b[1].weak)-Number(a[1].weak) || Number(b[1].current)-Number(a[1].current));
  const pool = [...words];
  for (const x of other.slice(0,20)) pool.push(...x.vocab);
  for (const [word,t] of words) {
    const line = candidates.find(s=>tokens(s).includes(word));
    if (!line) continue;
    const re = new RegExp('(^|[^а-яё-])('+word+')(?=[^а-яё-]|$)','iu');
    const answer = line.match(re)?.[2];
    if (!answer) continue;
    const meanings = pool.filter(([,v])=>v.key!==t.key && v.meaning && gloss(v).length<=90).map(([,v])=>gloss(v));
    qs.push(question('Vocabulary · What can “'+answer+'” mean?',line,gloss(t),meanings,t.lemma+' — '+t.meaning));
    const wrong = pool.filter(([,v])=>v.key!==t.key && v.grammar===t.grammar).map(([w])=>w);
    qs.push(question('Wording · Which word did the source use?',line.replace(re,'$1_____'),answer,
      wrong.length>=3 ? wrong : words.map(([w])=>w).filter(w=>w!==word),line));
    break;
  }
  const items = qs.filter(Boolean);
  if (!items.length) {
    const term = tokens(lines[0]).sort((a,b)=>b.length-a.length)[0];
    if (term) {
      const alternative = other.flatMap(x=>tokens(x.story.title)).filter(w=>w.length>=4 && !tokens(lines[0]).includes(w));
      const cloze = question('Wording · Which word did the source use?',
        lines[0].replace(new RegExp(term,'iu'),'_____'),term,alternative,lines[0]);
      if (cloze) items.push(cloze);
    }
  }
  return items;
}
