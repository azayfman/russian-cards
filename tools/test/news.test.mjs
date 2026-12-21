import './shim.mjs';
import assert from 'node:assert/strict';
import { bookmark, checkEdition, downloadEdition, NEWS_URL } from '../../js/news-store.js';
import { analyze, newsList, compareHeadlines, lookup, questions, sentences } from '../../js/news-study.js';
import { CARDS } from '../../js/data.js';
import { S, ST, META } from '../../js/store.js';

const school = {id:'v:7:школа',n:7,t:'v',ru:'шко́ла',en:'school'};
CARDS[school.id] = school;
S.cur = 7;
const words = {школы:['шко́ла','school','noun',1200,'',10],город:['го́род','city','noun',500,'',11],
  получат:['получи́ть','receive','verb',340,'',12],камеры:['ка́мера','camera','noun',4000,'',13]};
const story = {id:'1'.repeat(20),source:'bank',date:Date.now(),topic:'Economy',title:'Школы получат камеры',
  body:'Город купил 12 камер для школы. В начале учебного года их передадут всем ученикам.',
  credit:'Publisher',url:'https://www.cbr.ru/press/'};
const pin = bookmark(story,{...words,лишний:['extra']});
assert.equal(checkEdition(pin).stories[0],story);
assert.equal(pin.words.лишний,undefined);
assert.equal(lookup('Школы',words).status,'lesson');
ST.cards[school.id] = {s:2};
assert(lookup('школы',words).known);
META.evidence = {cards:{[school.id]:{read:[1,2,1,1,0]}}};
assert.equal(lookup('школы',words).status,'missed');
assert.equal(lookup('школы',words).card,school);
assert.equal(sentences(story).length,3);
const stray=sentences({...story,body:'Первая часть.\n. За день до этого.'});
assert.equal(stray.length,3);
assert(stray[2].text.includes('За день до этого'));
const row = analyze(story,words);
const others = ['Камеры отправят в школы','Школы получат награды','Праздник в городе','Местный аэропорт'].map((title,i)=>
  analyze({...story,id:String(i+2).repeat(20),title,source:'bbc'},words));
const rows=[row,...others];
const headline=analyze({...story,id:'b'.repeat(20),title:'Снег',source:'bbc',body:'',date:story.date+2},words);
const list=(opts={})=>newsList([headline,row],{query:'',...opts},{[row.story.id]:1},new Map([[row.story.id,true]]));
assert.deepEqual(list(),[headline,row]);
for (const order of ['articles','oldest']) assert.deepEqual(list({order}),[row,headline]);
assert.deepEqual(list({order:'short'}),[headline,row]);
assert.deepEqual(list({format:'Headlines'}),[headline]);
assert.deepEqual(list({format:'Articles',saved:true}),[row]);
assert.deepEqual(list({format:'Articles',saved:true,unread:true}),[]);
assert.deepEqual(list({format:'Headlines',source:'bank'}),[]);
assert.deepEqual(list({unread:true,query:'СНЕГ'}),[headline]);
compareHeadlines(rows);
assert.equal(row.related.length,1);
assert.equal(row.related[0].row,others[0]);
const qs = questions(row,rows);
assert(qs.length>=3);
for (const q of qs) {
  assert(q.choices.length>=3 && q.choices.includes(q.answer));
  assert.equal(new Set(q.choices).size,q.choices.length);
}
for (const url of ['javascript:alert(1)','https://www.cbr.ru@evil.example/','http://www.cbr.ru/','https://www.cbr.ru.example/']) {
  assert.throws(()=>checkEdition({...pin,stories:[{...story,url}]}));
}
for (const value of [{},null,{...pin,stories:[]},{...pin,words:{x:[]}}, {...pin,stories:[story,story]}]) {
  assert.throws(()=>checkEdition(value));
}
globalThis.fetch = async (url,opts)=>{
  assert.equal(url,NEWS_URL);
  assert.equal(opts.credentials,'omit');
  assert.equal(opts.referrerPolicy,'no-referrer');
  assert.equal(opts.redirect,'error');
  return Response.json(pin);
};
assert.deepEqual(await downloadEdition(),pin);
globalThis.fetch = async ()=>new Response('bad',{status:502});
await assert.rejects(downloadEdition());
console.log('News source boundaries, morphology, study progress, bookmarks, matching and questions passed.');
