import './shim.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync,readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { prepareRussian, splitReading } from '../../js/pronunciation.js';
import { phoneIds, voiceChunks } from '../../js/phonetics.js';
import { englishSpeech, mixedSpeech, hasLatin } from '../../js/english.js';
import { voiceIds, chooseVoice, speakerCue, articleVoice } from '../../js/voice-choice.js';
import { voiceFiles } from '../../js/voice-files.js';
import { loadReadings, readingClip, lessonAudio } from '../../js/data.js';

const base=new URL('../../',import.meta.url);
const disk=p=>readFileSync(new URL(p,base));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
for (const [path,size,digest] of voiceFiles) {
  const file=disk(path);
  assert.equal(file.length,size);
  assert.equal(sha(file),digest);
}
assert.deepEqual(voiceFiles.filter(([path])=>path.endsWith('.onnx')).map(([path])=>path),voiceIds.map(id=>'voice/'+id+'.onnx'));
for (const line of ['Она́ ушла.', '«ОНА!»', 'Я очень рада, что он дома.', 'Я не была дома.', 'Я пришла.']) assert.equal(speakerCue(line),'f',line);
for (const line of ['Он здесь.', 'Я пошёл в парк.', 'Я учился, когда она пришла.']) assert.equal(speakerCue(line),'m',line);
for (const line of ['Я дома.', 'Они и её кот.', 'Он и она.', 'Зона, окно и закон.', 'Оно было здесь.']) assert.equal(speakerCue(line),null,line);
assert.equal(chooseVoice('Я дома.',[]),undefined);
assert.equal(chooseVoice('Она дома.',['denis']), 'denis');
assert.equal(chooseVoice('Она дома.',voiceIds,()=>0),'irina');
assert.equal(chooseVoice('Она́ дома.',voiceIds,()=>.99),'irina');
assert.equal(chooseVoice('Она читает.',voiceIds,()=>.99),'natasha');
assert.equal(chooseVoice('Он читает.',voiceIds,()=>.99),'ruslan');
assert.equal(chooseVoice('Она читает.',['dmitri','denis'],()=>0),'dmitri');
for (const [i,id] of voiceIds.entries()) assert.equal(chooseVoice('Привет '+i,voiceIds,()=>i/voiceIds.length),id);
const storyId='ab'.repeat(10);
assert.equal(articleVoice(storyId,[]),undefined);
assert.equal(articleVoice(storyId,['irina']),'irina');
assert.equal(articleVoice(storyId,['denis','irina']),'irina');
assert.equal(articleVoice('00'.repeat(10),['denis','irina']),'denis');
const indexEn=gunzipSync(disk('data/english.bin')).toString();
const spoken=line=>englishSpeech(line,indexEn).replace(/́/g,'');
assert.equal(spoken('Об этом пишет The New York Times.'),'Об этом пишет зэ нью йорк таймс.');
assert.equal(spoken('Global Voices и Reuters'),'глоубал войсиз и ройтерс');
assert.equal(spoken('Google, OpenAI, BBC и NASA.'),'гугл, оупен эй ай, би би си и наса.');
assert.equal(spoken('В США, U.S. и ЕС.'),'В США, ю эс и ЕС.');
assert.equal(spoken('Science Advances'), 'сайенс эдвэнсиз');
assert.equal(spoken('Читаю книгу.'),'Читаю книгу.');
assert.equal(spoken('They’re'),'зэр');
assert.equal(spoken('Wunderflanix'),'вундерфланикс');
assert(!hasLatin(spoken('Cúán de Búrca, Spotify, Fact-Watch, YouTube, Instagram.')));
const fetchFile=globalThis.fetch;
let loads=0;
globalThis.fetch=async path=>{
  assert.equal(path,'data/english.bin');
  if (!loads++) throw Error('First request interrupted');
  return new Response(disk(path));
};
try {
  assert.equal(await mixedSpeech('Она читает.'),'Она читает.');
  assert.equal(loads,0);
  assert.equal(await mixedSpeech('Google'),'гу́гл');
  assert.equal(await mixedSpeech('knowledge'),englishSpeech('knowledge',indexEn));
  assert.equal(await mixedSpeech('Students'),englishSpeech('Students',indexEn));
  assert.equal(loads,2);
} finally { globalThis.fetch=fetchFile; }
const dict=JSON.parse(gunzipSync(disk('voice/ru.bin')));
const ids=text=>phoneIds(prepareRussian(text,true),dict);
assert.deepEqual(ids('Google'),ids('гу́гл'));
assert.deepEqual(ids('BBC'),ids('би би си'));
assert.deepEqual(voiceChunks('. Снова новости.'),['Снова новости.']);
assert.ok(Object.keys(dict.words).length>350000);
for (const pair of ['за́мок замо́к','сто́ит стои́т','пла́чу плачу́','му́ка мука́']) {
  const [first,second]=pair.split(' ');
  assert.notDeepEqual(ids(first),ids(second),pair);
}
assert.match(prepareRussian('Древний замок. В двери новый замок.'),/за́мок.*замо́к/);
assert.equal(prepareRussian('Я вижу за́мок на двери.'),'Я вижу за́мок на двери.');
assert.match(prepareRussian('Все еще идет дождь.'),/^Всё ещё идёт/);
assert.match(prepareRussian('Я плачу за хлеб.'),/плачу́/);
assert.match(prepareRussian('Сколько стоит хлеб?'),/сто́ит/);
const bare=s=>prepareRussian(s).replace(/́/g,'');
assert.equal(bare('14.03.2026 в 09:05'),'четырнадцатого марта две тысячи двадцать шестого года в девять ноль пять');
assert.equal(bare('1 июня с 10:00 до 18:00.'),'первого июня с десяти до восемнадцати.');
assert.equal(bare('РФ — 11 000 человек, 21%.'),'эр эф, одиннадцать тысяч человек, двадцать один процент.');
assert.equal(bare('В 2024 году.'),'В две тысячи двадцать четвёртом году.');
assert.equal(bare('5–7 лет.'),'от пяти до семи лет.');
assert.equal(bare('2,5%'),'две целых пять десятых процента');
assert.deepEqual(splitReading('— Как дела? — Хорошо!'),['— Как дела?','— Хорошо!']);
const long=prepareRussian('В Москве сегодня идёт дождь, '.repeat(100));
assert.ok(voiceChunks(long).every(s=>s.length<=112 && ids(s).length>4));
assert.equal(voiceChunks(long).join(' '),long);

assert.ok(await loadReadings());
const index=JSON.parse(disk('data/readings.json'));
const lines=JSON.parse(execFileSync(process.execPath,['tools/reading_lines.mjs'],{cwd:base,maxBuffer:32e6}));
assert.equal(lines.length,Object.keys(index.lines).length);
assert.ok(lines.length>17000 && lines.filter(r=>r.alt).length>100);
const lessons=new Map();
for (const row of lines) {
  const clip=readingClip(row.text);
  assert.ok(clip,row.text);
  assert.equal(clip.voice,row.alt?'dmitri':'denis');
  assert.ok(!/\d/.test(row.line),row.line);
  for (const n of row.lessons) {
    if (!lessons.has(n)) lessons.set(n,new Set(lessonAudio([n])));
    assert.ok(lessons.get(n).has(clip.url),row.text);
  }
}
const dir='audio/reading/';
const files=readdirSync(new URL(dir,base)).filter(x=>x.endsWith('.mp3'));
assert.deepEqual(files.sort(),index.packs.map(x=>x+'.mp3').sort());
const slices=index.packs.map(()=>[]);
for (const [i,start,end] of Object.values(index.lines)) slices[i].push([start,end]);
for (const [i,name] of index.packs.entries()) {
  const bytes=disk(dir+name+'.mp3');
  assert.equal(sha(bytes).slice(0,16),name.split('-').at(-1));
  let p=0;
  for (const [start,end] of slices[i].sort((a,b)=>a[0]-b[0])) {
    assert.equal(start,p);
    assert.equal(bytes[start],255);
    assert.equal(bytes[start+1]&224,224);
    assert.ok(end-start>=800 && end<=bytes.length);
    p=end;
  }
  assert.equal(bytes.length,p);
}
console.log(lines.length,'course prompts,',files.length,'packs, stress, numbers, phrase limits and voice integrity passed.');
