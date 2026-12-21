// Same reconstruction and sentence boundaries as the Texts player.
import { readdirSync,readFileSync } from 'node:fs';
import { prepareRussian,splitReading } from '../js/pronunciation.js';
const read = file=>JSON.parse(readFileSync(file,'utf8'));
const rows = new Map();
function add(n,text,alt=false) {
  const key=text.trim().normalize('NFC').replace(/\s+/g,' ');
  if (!/[а-яё]/i.test(key)) return;
  if (!rows.has(key)) rows.set(key,{text:key,line:prepareRussian(key,true),alt,lessons:[]});
  const lessons=rows.get(key).lessons;
  if (!lessons.includes(n)) lessons.push(n);
}
for (const file of readdirSync('data/lab').sort()) {
  const data=read('data/lab/'+file);
  const lesson=/^[pqs]\d/.test(file) ? +data.n : file.split('.')[0];
  for (const row of data.items || []) {
    if (file.startsWith('s')) {
      add(lesson,row[2].replace('{}',row[3].trim()==='—'?'':row[3]).replace(/\s+([.,!?;:])/g,'$1'));
    } else if (file.startsWith('q')) {
      let speaker=-1;
      for (const s of splitReading(row[2])) {
        if (/^[—–]/.test(s)) speaker++;
        add(lesson,s,speaker%2===1);
      }
    } else {
      let speaker=-1;
      for (const para of row.ru) {
        const dialogue=/^[—–]/.test(para[0]?.trim());
        if (dialogue) speaker++;
        for (const s of para) add(lesson,s,dialogue && speaker%2===1);
      }
    }
  }
}
for (const file of readdirSync('data/tr').sort()) {
  const data=read('data/tr/'+file);
  for (const row of data.items || []) add(+data.n,row[2]);
}
for (const [n,items] of Object.entries(read('data/sentences.json'))) {
  for (const r of items) add(+n,r[0].replace(/[{}]/g,''));
}
for (const file of ['examples','card-examples']) {
  for (const [id,row] of Object.entries(read('data/'+file+'.json'))) add(+id.replace(/^v:/,'').split(':')[0],row[0]);
}
for (const [n,row] of Object.entries(read('data/prompts.json'))) add(+n,row[4][0]);
console.log(JSON.stringify([...rows.values()]));
