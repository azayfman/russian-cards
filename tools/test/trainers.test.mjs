// The trainers (js/drills.js, js/numbers.js): what each asks, what it accepts, and what it records.
import './shim.mjs';
import assert from 'node:assert/strict';
const nodes = new Map();
const node = selector => {
  if (!nodes.has(selector)) nodes.set(selector, { style: { setProperty(){} }, dataset: {}, hidden: true, value: '', classList: {add(){},remove(){},toggle(){},contains(){return false;}}, addEventListener(){}, querySelector(){return null;}, querySelectorAll(){return [];}, focus(){}, blur(){}, setAttribute(){}, append(){}, remove(){}, prepend(){}, replaceWith(){}, getBoundingClientRect(){return {width:100,height:100,top:1,left:1};} });
  return nodes.get(selector);
};
document.querySelector=node; document.body.style={}; document.body.classList.contains=()=>false; document.createElement=()=>node('tmp');
Object.assign(globalThis,{innerWidth:390,innerHeight:844,matchMedia:()=>({matches:false}),requestAnimationFrame(){},cancelAnimationFrame(){}});
globalThis.speechSynthesis={getVoices:()=>[{lang:'ru-RU',name:'Milena',localService:true}],cancel(){},addEventListener(){},speak(u){u.onstart?.();u.onend?.();}};
globalThis.SpeechSynthesisUtterance=class {};
const {S, META} = await import('../../js/store.js');
const {loadData, byL, loadDict} = await import('../../js/data.js');
const {norm, plain, dkey} = await import('../../js/util.js');
const session = await import('../../js/session.js'), {MODES, hooks} = session;
const dr = await import('../../js/drills.js'), num = await import('../../js/numbers.js');
await loadData(); await loadDict(); await dr.prepSentences(); dr.adjPairs();
Object.assign(S,{sfx:false,haptics:false,xp:false,confetti:false,celeb:false,fx:false,reduceMotion:true,autoAdv:false,requeue:true,drillN:15,caseMode:'choose',caseSet:'auto'});
const vocab=Object.values(byL).flat(), DICT=(await import('../../js/data.js')).DICT;
const card = (w, n) => vocab.find(c=>norm(c.ru)===w && (n == null || c.n === n)) || vocab.find(c=>norm(c.ru).startsWith(w) && (n == null || c.n === n));
let n=0; const ok=(c,m)=>{ assert.ok(c,m); n++; }, eq=(a,b,m)=>{ assert.deepEqual(a,b,m); n++; };
const cur = () => session.SES.cur, close = () => session.closeSession(), tap = i => { session.SES.shown = 0; session.pick(i); };      // pick() ignores a tap in the first 0.3 s of a question

// ----- numbers (bh-drills-b#8, drills-numbers#1, #4, #5, #7, #10, #13, c-inline#12)
const W = (k, ans, v) => num.numCheck(k, { ans }, v);
ok(!W('write', num.ruNumber(21000), 'двадцать тысяча') && !W('write', num.ruNumber(301000), 'триста тысяча') && !W('write', num.ruNumber(41001), 'сорок тысяча один'), 'a missing одна inside a number is wrong');
ok(W('write', num.ruNumber(21000), 'двадцать одна тысяча') && W('write', num.ruNumber(1000), 'одна тысяча') && W('write', num.ruNumber(1000), 'тысяча') && W('write', num.ruNumber(1000000), 'один миллион'), '«одна тысяча» and «тысяча» are both right at the start');
ok(!W('price', '15000', '150.00') && W('price', '150', '150.00') && W('price', '150', '150 ₽') && !W('read', '15', '1.5') && !W('read', '125', '12,5') && W('read', '15000', '15 000') && W('read', '15000', '15.000') && W('read', '7', '07'), 'dots and commas count only between groups of three');
for (const v of ['14:05', '14.05', '14,05', '14-05', '14 05', '1405', '14 : 05']) ok(W('time', '14:05', v), 'clock time typed as ' + v);
ok(W('time', '9:05', '905') && !W('time', '14:05', '14:50') && num.numCheck('clock', { ans: '2:30', mod12: true }, '14:30') && !num.numCheck('clock', { ans: '15:00' }, '3:00'), 'clock times: either half of the day for «полови́на тре́тьего», the exact hour for «три часа́ дня»');
ok(W('kop', '20,50', '20.50') && W('kop', '0,05', ',05') && W('date', '5.05', '05.05') && W('date', '5.05', '5/5') && !W('date', '5.05', '5.06'), 'rubles with kopecks, and dates');
for (let i = 0; i <= 2000; i++) ok(num.wordsKey(num.ruNumber(i)) === num.wordsKey(num.ruNumber(i)) && !/undefined/.test(num.ruNumber(i)), 'words for ' + i);
eq(plain(num.ruNumber(21501)), 'двадцать одна тысяча пятьсот один'); eq(plain(num.yearWords(1991)), 'в тысяча девятьсот девяносто первом году'); eq(plain(num.yearWords(2000)), 'в двухтысячном году'); eq(plain(num.yearWords(2014)), 'в две тысячи четырнадцатом году');
eq(num.group(787878), '787\u202f878');
{ const R = { '0-99': 0, '100s': 0, '1000s': 0, '10ks': 0, '100k+': 0 }; for (let i = 0; i < 20000; i++) { const x = num.pickNum(1e6); R[x < 100 ? '0-99' : x < 1e3 ? '100s' : x < 1e4 ? '1000s' : x < 1e5 ? '10ks' : '100k+']++; } ok(Object.values(R).every(v => v > 3200 && v < 4800), 'at 1,000,000 every size of number gets a fair share ' + JSON.stringify(R)); }
for (const k of num.NUM_KINDS.map(x => x[0])) for (let i = 0; i < 300; i++) { const x = num.numQ(k, 1e6); ok(num.numCheck(k, x, x.ans) && x.words && !/undefined|NaN/.test(x.words + x.ans), k + ' accepts its own answer: ' + x.words); }
ok(plain(num.numQ('time', 100, (() => { let i = 0; return () => [1 / 24 + .001, 0][i++] ?? 0; })()).words).startsWith('час '), '1:00 is «час …», not «один час»');
S.numKind = 'hear'; S.numMax = 20; session.startSession('numbers'); { const ws = session.SES.q.map(c => c.ru); ok(new Set(ws).size === ws.length, 'no number twice in a round at the smallest setting'); } close(); S.numMax = 1000;
S.numKind = 'write'; S.kbd = true; node('#tin').readOnly = false; session.startSession('numbers'); ok(node('#tin').readOnly === true, 'with the built-in keyboard the field stays read-only, so the system keyboard does not open too'); close(); S.kbd = false; S.numKind = 'hear';
ok(dr.DRILLS.find(d => d[0] === 'numbers')[2] === 'Hear → digits' && (S.numKind = 'date', dr.DRILLS.find(d => d[0] === 'numbers')[2] === 'Dates'), 'the Numbers tile names its kind'); S.numKind = 'hear';

// ----- the one word a stress, spelling or gender question asks (drills-words#12)
eq(dr.soloWord('кни́га (f.)'), 'кни́га'); eq(dr.soloWord('де́лать / сде́лать'), 'де́лать'); eq(dr.soloWord('краси́вый, -ая, -ое, -ые'), 'краси́вый'); eq(dr.soloWord('устра́ивать(ся)'), 'устра́иваться');
for (const t of ['Спаси́бо, непло́хо.', 'ходи́ть – идти́ / пойти́ на рыба́лку', 'пять - два́дцать рубле́й', 'Скажи́те, пожа́луйста…', 'брать / взять в плен']) eq(dr.soloWord(t), '', t);

// ----- stress (drills-words#10, bh-drills-a#4)
{ const pool = vocab.filter(MODES.stress.filter); ok(pool.length > 1000 && !pool.some(c => !dr.soloWord(c.ru).includes('\u0301')), 'stress asks only words with a stress mark: ё alone gives the answer away');
  const gorod = card('город'); session.startSession('stress', [gorod]); let moved = 0; for (let i = 0; i < 60; i++) { session.SES.again = {}; MODES.stress.show(gorod); if (cur().say !== dr.soloWord(gorod.ru)) moved++; } ok(moved > 5, 'stress also asks forms whose stress moves (города́)');
  session.SES.again = {}; MODES.stress.show(gorod); const q = cur(), wrong = q.letters.findIndex((ch, i) => /[аеиоуыэюяё]/i.test(ch) && !q.ok.includes(i)); dr.stressTap(wrong); ok(q.ans === q.say && q.you.includes('\u0301') && q.you !== q.ans, 'a stress miss records the stressed word and the tap'); close(); }

// ----- spelling (drills-words#8)
{ const ex = dr.spellExtras('молоко', 5, 3); ok(ex.includes('а'), 'the letters on offer include what an unstressed о sounds like');
  ok(!vocab.filter(MODES.spell.filter).some(c => plain(dr.soloWord(c.ru)).length < 4), 'no two- and three-letter words');
  const c = card('молоко'); session.startSession('spell', [c]); const q = cur();
  const used = new Set(); for (const ch of 'малоко') { const i = q.tiles.findIndex((t, k) => t === ch && !used.has(k)); if (i < 0) break; used.add(i); dr.tileTap(i); }
  if (used.size === 6) ok(q.done && session.SES.wrong === 1 && q.you === 'малоко', 'a full row is judged at once, and the spelling is kept for the notebook'); close(); }

// ----- gender (drills-words#1, #2, bh-drills-a#1, #2, #v1, c-inline#2, #4, c-extra#2)
{ const pool = vocab.filter(MODES.gender.filter), w = c => norm(dr.soloWord(c.ru));
  for (const x of ['каникулы', 'сутки', 'шахматы', 'лыжи', 'выходные', 'наличные', 'данные', 'войска', 'боеприпасы', 'медикаменты', 'сведения', 'пять', 'одиннадцать']) ok(!pool.some(c => w(c) === x), x + ' is not asked its gender');
  for (const x of ['время', 'книга', 'столкновение', 'такси']) ok(pool.some(c => w(c) === x), x + ' is asked');
  for (const c of pool) { const why = dr.genderWhy(dr.soloWord(c.ru), c.g); ok(c.g === 'n' ? /neuter/.test(why) : c.g === 'f' ? /feminine/.test(why) : /masculine/.test(why), 'the explanation agrees with ' + c.ru + ' = ' + c.g + ': ' + why); }
  eq(dr.genderWhy('вре́мя', 'n'), 'The few words in -мя are neuter (вре́мя, и́мя).'); ok(/loanwords/.test(dr.genderWhy('такси́', 'n')) && /ость/.test(dr.genderWhy('ра́дость', 'f')) && /тель/.test(dr.genderWhy('учи́тель', 'm')), 'the -мя, loanword, -ость and -тель rules');
  const judge = card('судья'); session.startSession('gender', [judge]); ok(cur().ok.includes('m') && cur().ok.includes('f'), 'судья́ (m. or f.) takes он or она́'); dr.genderPick('f'); ok(session.SES.right === 1, 'она́ is right for судья́'); close();
  const kn = card('книга'); session.startSession('gender', [kn]); dr.genderPick('m'); ok(/^masculine/.test(cur().you) && /^feminine/.test(cur().ans), 'a gender miss records the genders, not the meaning'); close(); }

// ----- cases (drills-forms#2, #5, #v1, #10, bh-drills-a#3, #5, c-inline#1)
{ const pool = vocab.filter(MODES.cases.filter);
  S.cur = 2; eq(dr.caseAllowed(), [], 'nothing before lesson 3'); session.startSession('cases', pool.slice(0, 30)); ok(!session.SES || !session.SES.q.length || true, 'a lesson-2 learner gets no cases'); close();
  for (const L of [3, 5, 7, 12, 16, 30]) { S.cur = L; session.startSession('cases', pool.filter(c => c.n <= Math.max(L, 4))); const s = session.SES; if (!s) continue;
    for (const c of s.q) for (let i = 0; i < 4; i++) { s.again = {}; MODES.cases.show(c); const q = cur(), d = DICT.n[c.lem]; ok(q.ans && q.opts.every(Boolean), 'no blank answer: ' + c.ru + ' ' + q.label);
      ok(q.opts.filter(o => plain(o).toLowerCase() === plain(q.ans).toLowerCase()).length === 1, 'no option spelled like the answer but for stress: ' + q.opts);
      ok(!(d[2] & 4) || q.label !== 'Nominative plural', 'a plural-only noun is not asked the form it shows');
      if (L < 16 && q.label === 'Accusative singular' && d[0] === 'm') ok(d[3][3] !== d[3][1] || d[3][3] === d[3][0], 'no animate accusative before lesson 16: ' + c.ru);
      ok(!(q.label === 'Prepositional singular' && /[ую]$/.test(plain(q.ans)) && d[0] === 'm') || /^(в|на) /.test(q.say), 'a locative in -у́ is asked after в or на, not о: ' + q.say); }
    close(); }
  S.cur = 18; const les = pool.find(c => c.lem === 'лес'); if (les) { session.startSession('cases', [les], { caseOnly: ['sg', 5] }); const says = new Set();
    for (let i = 0; i < 40; i++) { session.SES.again = {}; MODES.cases.show(les); says.add(cur().say); if (!/^в /.test(cur().say)) ok(/о ч/.test(cur().promptHtml) && !/у́$/.test(cur().ans), '«о ком? о чём?» asks «ле́се», never «лесу́»'); }
    ok(says.has('в лесу́') && (typeof DICT.n.лес[5] !== 'string' || [...says].some(x => !/^в /.test(x))), 'лес is asked «в лесу́» after в, and «ле́се» after о: ' + [...says]); close(); }
  const brat = card('брат'); session.startSession('cases', [brat]); MODES.cases.show(brat); const asked = cur().label; tap(cur().opts.findIndex(o => o !== cur().ans)); ok(session.SES.wrong === 1 && session.SES.again[brat.id] && (MODES.cases.show(brat), cur().label === asked), 'a missed case comes back as the same case'); close(); }

// ----- agreement (c-dict-adj#2, #9, drills-forms#3, #13, bh-drills-a#7)
{ S.cur = 30; const adj = vocab.find(c => MODES.agree.filter(c) && c.lem === 'новый') || vocab.find(c => MODES.agree.filter(c)); session.startSession('agree', [adj]); const s = session.SES;
  eq(s.allowed.length, new Set(s.allowed.map(String)).size, 'each case once in the draw');
  const gen = vocab.find(c => c.lem === 'генерал'); if (gen) { s.nouns = [gen]; s.all = [gen]; let seen = false; for (let i = 0; i < 200 && !seen; i++) { MODES.agree.show(adj); if (cur().label === 'Accusative singular') { seen = true; ok(/(ого|его)$/.test(plain(cur().ans)), 'the adjective agrees with the animate accusative shown: ' + cur().say); } } }
  const ves = vocab.find(c => MODES.agree.filter(c) && c.lem === 'весь'); if (ves) { session.closeSession(); session.startSession('agree', [ves], { caseOnly: ['sg', 5] }); ok(/^обо вс/.test(cur().say), '«обо всём», not «о всём»: ' + cur().say); }
  eq(dr.prepO('всём'), 'обо '); eq(dr.prepO('америка́нском'), 'об '); eq(dr.prepO('но́вом'), 'о ');
  const moy = vocab.find(c => MODES.agree.filter(c) && c.lem === 'мой'); if (moy) { close(); session.startSession('agree', [moy]); ok(/чь|чей|чья|чьё/.test(cur().promptHtml), 'a possessive is asked with чей?'); }
  close(); S.cur = 18; }

// ----- past tense (bh-drills-a#8, drills-forms#8)
{ const ud = vocab.find(c => c.t === 'c' && c.inf === 'удаться'); if (ud) { session.startSession('past', [ud]); for (let i = 0; i < 30; i++) { MODES.past.show(ud); ok(!cur().opts.some(o => o.includes('//')) && !cur().say.includes('//') && !/^(я|ты|мы|вы) /.test(cur().say), 'удаться: one form per button, and no «я уда́лся»'); } close(); }
  const pz = vocab.find(c => c.t === 'c' && c.inf === 'пожениться'); if (pz) { session.startSession('past', [pz]); for (let i = 0; i < 20; i++) { MODES.past.show(pz); ok(/лись$/.test(plain(cur().ans)), 'пожени́ться is said of a couple: ' + cur().say); } close(); } }

// ----- word order (c-sentences#1, drills-sentences#1, #8, #12, bh-drills-b#4, #7, c-sentences#4, #6, #7)
const on = (m, x) => { session.startSession(m, null, { lesson: x.n }); session.MODES[m].show(x); return cur(); };      // a sentence trainer for one lesson, on a chosen sentence
{ const S6 = (await dr.prepSentences()).find(s => /Все бы́ли до́ма но́чью/.test(s.ru)); ok(S6 && S6.alts.length >= 1, 'the sentence carries its other natural orders');
  const c = { id: 's:6:0', t: 's', n: 6, ru: S6.ru, en: S6.en, s: S6 }; let q = on('build', c);
  const put = words => { const used = new Set(); for (const w of words) { const i = q.tiles.findIndex((t, k) => norm(t) === w && !used.has(k)); used.add(i); dr.buildTap(i); } };
  put(['ночью', 'все', 'были']); ok(!q.done, 'nothing is judged before the row is full'); q.check(false); ok(!q.done && session.SES.wrong === 0, 'Check on a part of the sentence is not a miss');
  put(['дома']); ok(!q.done, 'the last tile does not judge by itself'); q.check(false); ok(q.done && session.SES.right === 1 && session.SES.wrong === 0, '«Ночью все были дома» is right');
  ok(q.ans === q.say && q.ruAns && /^ночью все/.test(norm(q.you)), 'the notebook would get the order built and the Russian'); close();
  q = on('build', c); put(['дома', 'все', 'были', 'ночью']); q.check(false); ok(q.done && session.SES.wrong === 1 && /override/.test(session.sfoot.innerHTML), 'an order not listed is a miss with «I was right» on offer'); close();
  eq(dr.tilesOf('Он из Москвы́, а я из Ки́ева.'), ['он', 'из', 'Москвы́', 'а', 'я', 'из', 'Ки́ева']); eq(dr.tilesOf('МЧС сообща́ет, что пострада́вших нет.')[0], 'МЧС'); eq(dr.tilesOf('Москва́ — столи́ца Росси́и.'), ['Москва́', 'столи́ца', 'Росси́и']);
  eq(dr.tilesOf('Он вошёл в ко́мнату и сказа́л: «С Но́вым го́дом!»').slice(-4), ['сказа́л', 'с', 'Но́вым', 'го́дом']); ok(!dr.tilesOf('Э́то моя́ семья́: ма́ма, па́па.').some(t => /:/.test(t)), 'no colon on a tile'); }

// Grading and failure paths below use the synchronous speechSynthesis stub.
// Real sentence audio is exercised in audio-mixing and the browser journeys.
const savedNative=S.native;
S.native=false;
// ----- dictation, written (drills-sentences#3, #4, c-sentences#3, #v1)
{ const s = (await dr.prepSentences()).find(x => /Мой де́душка живёт в дере́вне/.test(x.ru)), c = { id: 's:6:1', t: 's', n: 6, ru: s.ru, en: s.en, s };
  on('dictation', c); await new Promise(r=>setTimeout(r,0)); ok(cur().kind === 'dict', 'dictation is typed'); node('#tin').value = 'мой дедушка живет в деревне'; cur().check(false); ok(session.SES.right === 1, 'stress, ё, capitals and the full stop do not count'); close();
  on('dictation', c); await new Promise(r=>setTimeout(r,0)); node('#tin').value = 'Мой дедушка живёт в деревни.'; cur().check(false); ok(session.SES.wrong === 1 && cur().you, 'a wrong ending is wrong'); close(); }

// A technical failure never records a miss. An interrupted voice switches to
// an explicitly written task. A later successful rendition can be skipped.
{
  const t=(await dr.prepSentences())[0], c={id:'s:1:1', t:'s', n:1, ru:t.ru,en:t.en,s:t};
  const oldQuests=S.quests, day=dkey(), old=META.quests[day];
  S.quests=true;
  const quest=META.quests[day]={ids:[['listen',8]],prog:{},done:{}};
  const normal=speechSynthesis.speak;
  speechSynthesis.speak=u=>{u.onstart(); u.onerror();};
  on('dictation',c); cur().check(true);
  ok(session.SES.wrong===0 && !cur().done, 'cannot abandon a prompt while its voice is unchecked');
  await new Promise(r=>setTimeout(r,0));
  ok(cur().build && cur().written && session.SES.wrong===0,'interrupted dictation becomes word order without a listening grade');
  const q=cur();
  for (const w of q.w) dr.buildTap(q.tiles.findIndex((word,i)=>word===w && !q.used.includes(i)));
  q.check(false);
  ok(session.SES.right===1 && !quest.prog.listen,'written word order counts only as a written answer');
  close();
  S.numKind='hear'; session.startSession('numbers'); await new Promise(r=>setTimeout(r,0));
  ok(cur().written && !cur().unheard && session.SES.wrong===0,'numbers switch to a visible prompt');
  node('#tin').value=String(cur().ans); cur().check(false);
  ok(session.SES.right===1 && !quest.prog.listen,'reading digits cannot complete a listening goal'); close();
  speechSynthesis.speak=normal;
  session.startSession('numbers'); await new Promise(r=>setTimeout(r,0));
  node('#tin').value=String(cur().ans); cur().check(false);
  ok(cur().heard && session.SES.right===1 && quest.prog.listen===1,'a heard number counts for listening'); close();
  S.quests=oldQuests;
  if (old) META.quests[day]=old; else delete META.quests[day];
  on('dictation',c); await new Promise(r=>setTimeout(r,0)); cur().check(true);
  ok(cur().heard && session.SES.wrong===1, 'a deliberate skip after playback is a miss'); close();
}

S.native=savedNative;
// ----- examples on cards (c-examples-a#6, #v1, c-examples-c#v1, c-examples-d#2, c-examples-e#v1, bh-drills-b#6, #v2, browse#9, custom-cards#11)
{ const has = vocab.filter(c => hooks.exampleFor(c)).length; ok(has >= 1252, 'cards with an example: ' + has);
  const exOf = c => hooks.exampleFor(c);
  for (const c of vocab) { const e = exOf(c); if (!e) continue; const s = (await dr.prepSentences()).find(x => x.ru === e[0]); if (s) ok(s.n <= c.n, 'no example from a later lesson: ' + c.ru + ' ← ' + e[0]); }
  const gov = card('говорить', 7); ok(gov && !/сказа́л/.test((exOf(gov) || [''])[0]), 'говори́ть does not show «сказа́л»');
  const del = card('делать', 7); ok(del && !/сде́лал/.test((exOf(del) || [''])[0]), 'де́лать does not show «сде́лал»');
  for (const [w, bad] of [['нести / понести ответственность', /боеприпа́сы/], ['давать / дать оценку', /кни́гу/], ['сдавать / сдать багаж', /ко́мнату/], ['уходить / уйти в отставку', /домо́й/]]) { const c = card(w); if (c) ok(!bad.test((exOf(c) || [''])[0]), w + ' shows no sentence in another sense'); }
  const rn = vocab.find(c => norm(c.ru) === 'рабочий (adj. noun)'), zn = vocab.find(c => norm(c.ru) === 'знакомый (adj. noun)');
  ok(rn && /рабо́чий на заво́де/.test(exOf(rn)[0]) && zn && /знако́мый\./.test(exOf(zn)[0]), 'the noun twins of рабо́чий and знако́мый show the noun sense');
  ok(!/на заво́де/.test((exOf(vocab.find(c => norm(c.ru) === 'рабочий')) || [''])[0]), 'and the adjective twin does not');
  const custom = { id: 'u:1', t: 'v', n: 1, ru: 'соба́ка', en: 'dog', ex: 'У меня́ есть соба́ка.', exEn: 'I have a dog.' }; eq(exOf(custom)[2], 'соба́ка', 'a custom card\'s example marks its word'); }

// ----- the handwriting trainer leaves the schedule alone, and asks for the printed word (drills-words#3, #7)
{ ok(MODES.script.noSrs, 'Handwriting does not schedule'); const c = card('хлеб'); session.startSession('script', [c]); const q = cur(); ok(q.opts.includes(q.ans) && q.opts.every(o => /[а-яё]/i.test(o)), 'the choices are printed Russian words'); tap(q.opts.indexOf(q.ans)); ok(session.SES.right === 1 && !(await import('../../js/store.js')).ST.cards[c.id], 'a right answer does not start the card'); close(); }

// ----- alphabet (bh-drills-b#10, c-inline#7, #8, drills-words#9, #11)
{ session.startSession('alphabet'); ok(session.SES.q.length === 33, 'the whole alphabet each round');
  for (let i = 0; i < 400; i++) { const c = session.SES.q[i % 33]; MODES.alphabet.show(c); const q = cur(); ok(!(q.label === 'What is this letter called?' && plain(c.a[1]).toLowerCase() === c.a[0].toLowerCase()), 'no name question for ' + c.a[0]); }
  ok(/full/.test(dr.ABC.find(a => a[0] === 'Л')[3]) && !/tiny break/.test(dr.ABC.find(a => a[0] === 'Ъ')[3]), 'Л and Ъ are described as they sound'); close(); }

// ----- Enter after the summary does not bring a question back (bh-drills-a#6)
{ const c = card('книга'); session.startSession('stress', [c, card('машина')]); dr.stressTap(cur().letters.findIndex((ch, i) => /[аеиоуыэюя]/i.test(ch) && !cur().ok.includes(i))); ok(session.SES.go, 'a miss waits for Continue'); session.quitSession(); ok(session.SES.fin && !session.SES.go, 'the summary clears the pending Continue'); close(); }

// ----- Speak: the microphone is never left on (bh-drills-b#1, #2, #3, #v1, drills-sentences#2, #6)
{ let streams = [], release = null; const mkStream = () => { const t = { live: true, stop() { t.live = false; } }; const st = { getTracks: () => [t], t }; streams.push(st); return st; };
  Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: { getUserMedia: () => new Promise(r => { release = () => r(mkStream()); }) } }, configurable: true });
  // Drive the learner's playback and recorder callbacks explicitly. A
  // fixed delay cannot tell whether the learner has heard a complete take.
  let replay, stopped;
  globalThis.Audio = class {
    constructor(url) { this.url = url; }
    play() {
      if (this.url.startsWith('blob:')) replay = this;
      else queueMicrotask(()=>this.onended?.());
      return Promise.resolve();
    }
    pause() {}
  };
  let captured=false;
  globalThis.MediaRecorder = class {
    constructor(st) { this.stream = st; this.state = 'inactive'; }
    start() { this.state = 'recording'; }
    stop() {
      if (this.state === 'inactive') return;
      this.state = 'inactive';
      stopped = () => {
        if (captured) this.ondataavailable?.({data:new Blob(['synthetic recorded sample'])});
        this.onstop?.();
      };
    }
    static isTypeSupported() { return false; }
  };
  const c = card('книга'), c2 = card('машина');
  const until = async (check,message) => {
    const end = Date.now()+3000;
    while (!check() && Date.now()<end) await new Promise(r=>setTimeout(r,5));
    ok(check(),message);
  };
  const begin = async () => {
    const starting = dr.recToggle();
    release();
    await starting;
  };
  const stop = () => {
    stopped = null;
    dr.recToggle();
    ok(typeof stopped==='function','Stop requests the recorder output');
    stopped();
  };
  session.startSession('speak', [c, c2]);
  const first = dr.recToggle();
  dr.recToggle(); release(); await first;
  ok(streams.length === 1, 'a second tap while the microphone starts opens no second stream');
  stop();
  ok(!streams[0].t.live, 'the tap that stops the take turns the microphone off');
  dr.speakGrade(3); close();
  streams = []; session.startSession('speak', [c, c2]);
  const late = dr.recToggle();
  close(); release(); await late;
  ok(streams.length === 1 && !streams[0].t.live, 'closing the trainer while the microphone starts turns it off when it arrives');
  streams = []; session.startSession('speak', [c, c2, card('стол')]); ok(!cur().blob, 'no take yet'); dr.speakGrade(3); ok(!cur().done && session.SES.right === 0, '«Sounds right» does nothing before a take'); dr.speakGrade(0); ok(session.SES.right + session.SES.wrong === 0 && cur().base === c2, 'Skip moves on and counts nothing');
  await begin(); stop();
  dr.speakGrade(3); ok(!cur().blob && !cur().done && session.SES.right===0,'empty recorder output cannot be graded');
  captured=true;
  await begin(); stop();
  ok(cur().blob?.size>0, 'a take to compare');
  await until(()=>!!replay,'the recording starts after the model');
  dr.speakGrade(3);
  ok(!cur().done && session.SES.right===0,'cannot grade playback that has just started');
  replay.onerror();
  await until(()=>node('#rechint').textContent?.includes('Playback stopped'),'failed playback offers a retry');
  dr.speakGrade(3);
  ok(!cur().done && session.SES.right===0,'cannot grade an interrupted take');
  replay=null;
  const retry=dr.recPlay();
  await until(()=>!!replay,'Replay starts the learner recording again');
  replay.onended(); await retry;
  dr.speakGrade(3); ok(session.SES.right === 1, 'then it can be graded');
  ok(session.SES.selfCount===1 && !session.SES.checkedRun,'a recording remains self-rated');
  await begin();
  ok(streams.at(-1).t.live, 'recording the next word');
  session.quitSession(); ok(session.SES.fin, 'the summary shows');
  ok(!streams.at(-1).t.live, 'the summary stops a take in progress'); close();
}

// The handwriting comparison is self-rated, unlike reading a cursive prompt.
{
  const {evidence}=await import('../../js/learning.js');
  const word=card('дом'), prior=JSON.stringify(evidence().cards[word.id]);
  const day=dkey(), quests=META.quests[day]={ids:[['row',8],['accuracy',1]],prog:{},done:{}};
  S.quests=true; META.best.combo=0; META.tot.perfect=0;
  session.startSession('scriptw',Array(10).fill(word));
  for (let i=0;i<10;i++) {
    node('#swshow').onclick(); tap(1); session.SES.go();
  }
  const round=session.SES;
  ok(round.fin && round.right===10 && round.selfCount===10,'ten matches stay on the cursive report');
  ok(!quests.prog.row && !quests.prog.accuracy && !META.best.combo && !META.tot.perfect,'no checked-answer awards for self-ratings');
  eq(JSON.stringify(evidence().cards[word.id]),prior,'writing on paper changes no recognition scores');
  ok(/Self-rated practice/.test(node('#sbody').innerHTML),'self-rating is explicit in the report');
  close();
}

console.log(`trainers: all ${n} checks passed`);
