// Source roles never change when answer buttons are shuffled for display.
// Check all options, then estimate each punctuation shortcut with uniform ties.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const root=fileURLToPath(new URL('../../',import.meta.url));
const author=join(root,'tools/content/lab'), built=join(root,'data/lab');
const count=(bag,value)=>bag.set(value,(bag.get(value)||0)+1);
const authored=new Map(), served=new Map();
const key=(family,question,options)=>JSON.stringify([family,question,options]);
for (const filename of readdirSync(author).filter(x=>/^[qpel]x?\d+[a-z]*\.txt$/.test(x))) {
  const lines=readFileSync(join(author,filename),'utf8').split(/\r?\n/).map(l=>l.trim());
  let prompt, answers;
  for (const l of lines) {
    if (l.startsWith('? ')) {
      prompt=l.slice(2).replace(/^\[\w+\]\s*/,'').trim();
      answers=Array(4).fill(null);
    } else if (prompt && /^[+~x-] /.test(l)) {
      const i='+~-x'.indexOf(l[0]);
      assert.equal(answers[i],null,filename+' '+prompt);
      answers[i]=l.slice(2).split('//')[0].trim();
      if (answers.every(Boolean)) {
        count(authored,key(filename[0],prompt,answers));
        prompt=null;
      }
    }
  }
}
const groups={q:[],p:[],l:[],e:[]};
for (const filename of readdirSync(built).filter(x=>/^[qpel]x?\d+p?\.json$/.test(x))) {
  const {items}=JSON.parse(readFileSync(join(built,filename),'utf8'));
  const family=filename[0];
  for (const item of items) {
    const rows=family==='q'?[[item[1],item[4],item[5]]]:item.q;
    for (const [,question,choices] of rows) {
      const options=choices.map(x=>Array.isArray(x)?x[0]:x);
      assert.equal(new Set(options.map(x=>x.trim().toLowerCase())).size,4,filename+' '+question);
      count(served,key(family,question,options));
      groups[family].push(options.map(t=>(t.match(/[,;:—]/g)||[]).length));
    }
  }
}
const mismatches=[...new Set([...authored.keys(),...served.keys()])].filter(k=>authored.get(k)!==served.get(k));
assert.equal(mismatches.length,0,'Authoring files and build disagree. '+mismatches.slice(0,2).join(' / '));
let total=0;
for (const [family,items] of Object.entries(groups)) {
  total+=items.length;
  for (const choose of [Math.max,Math.min]) {
    const rate=items.reduce((sum,scores)=>{
      const best=choose(...scores);
      return sum+(scores[0]===best?1/scores.filter(v=>v===best).length:0);
    },0)/items.length;
    assert.ok(rate>=.19 && rate<=.30,`${family} ${choose.name} punctuation alone scores ${(rate*100).toFixed(1)}%`);
  }
}
assert.ok(total>=1519);
console.log(`${total} questions match their sources. Most and least punctuation stay close to chance.`);
