import { keypad } from './keyboard.js';
// Optional personal practice comparison, reached through Progress. All grades
// stay inside this feature. Saved results carry IDs and scores, never voice
// recordings or the learner's written responses.
import { $, esc, ic, ruH, fmtSec } from './util.js';
import { ALL_LESSONS, lessonLabel, lessonName } from './data.js';
import { META, S, save } from './store.js';
import { sheet, sheetOpen, sheetUpdate, sheetHead, confirmTap } from './ui.js';
import { compile, accepts } from './trmatch.js';
import { trialBank, trialWord, allocate, seenPrompts, subsequentPractice } from './trial-bank.js';
import { arm, taskAt, trialPrompt, checkAt, dueDay, sequence, attempts, totals, progress, METHODS, TASKS } from './trial-model.js';

const day=t=>new Date(t).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const label=t=>[t.n,t.extra].filter(Boolean).map(n=>lessonLabel(n)).join(' + ');
const current=()=>(META.trials||[]).find(t=>!t.ended);
const keep=t=>{ t.updated=Date.now(); save(); };
function nextCheck(t) {
  return checkAt(t,attempts(t,1).length===12 || Date.now()>=checkAt(t,7) ? 7 : 1);
}
const brief=t=>!t.studied ? `Study · ${t.index}/24 words` : dueDay(t) ? `Day ${dueDay(t)} check ready` :
  `Next check · ${day(nextCheck(t))}`;
export const trialRow=()=>{
  const t=current();
  return `<button class="row" data-act="trialOpen"><i class="lead">${ic('clock')}</i><span>Compare study methods<small>${t?esc(brief(t)):'Optional · cards and context · checks after 1 and 7 days'}</small></span>${ic('next')}</button>`;
};

let view;
const active=()=>view && $('#practiceTrial');
function render(title,html,focus=true) {
  if (!active()) return;
  sheetUpdate(`<div id="practiceTrial">${sheetHead(title)}${html}</div>`);
  const panel=$('#sp'); panel.scrollTop=0;
  if (focus) panel.focus({preventScroll:true});
}
function setup(note='') {
  const previous=META.trials||[];
  view.t=null; view.bank=null;
  const options=n=>ALL_LESSONS().map(id=>`<option value="${id}"${n===id?' selected':''}>${esc(lessonLabel(id)+' · '+lessonName(id))}</option>`).join('');
  render('Compare study methods',`<p>Which helps you remember more after a week?</p>
    <p class="note">Study 12 words on cards and 12 in context. We pair similar words using your prior practice, word length, part of speech and past misses. The starting method reverses next time.</p>
    ${note?`<p class="sound-status" role="status">${esc(note)}</p>`:''}
    <div class="grp">
      <label class="row col"><span>Course lesson</span><select class="inp" id="trialLesson">${options(view.n)}</select></label>
      <label class="row col"><span>Include another lesson if needed</span><select class="inp" id="trialExtra"><option value="0">Just the chosen lesson</option>${options(view.extra)}</select></label>
      <label class="row col"><span>Active study time</span><select class="inp" id="trialTime">${[20,30,45].map(s=>`<option value="${s}"${s===view.duration?' selected':''}>${s*24/60} min · ${s} s per word</option>`).join('')}</select></label>
    </div>
    <label class="row col"><span>Teacher’s scoring criteria (optional)</span><textarea class="inp" id="trialRule" rows="3" maxlength="600" placeholder="What must a correct answer include?">${esc(view.rubric)}</textarea></label>
    <button class="btn p full" data-act="trialStart">Start comparison</button>
    <p class="note">After 24 hours, check half the pairs. After 7 days, check all pairs on different prompts. Write, read and speak without a model. Score your first attempt only. Your normal grades and schedule stay separate.</p>
    <p class="note">We keep the 12 latest comparisons. Your criteria, word and prompt IDs, timing and scores travel with backups and optional sync. Written and spoken responses are never saved. Keep the same criteria and study on one device at a time.</p>
    ${history(previous)}`);
}
function history(list=META.trials||[]) {
  return list.some(t=>t.ended)?`<h3>Past comparisons</h3><div class="grp">${list.filter(t=>t.ended).map(t=>`<button class="row" data-act="trialPast" data-id="${t.id}"><span>${esc(label(t))}<small>${esc(day(t.created))} · ${attempts(t,7).length}/24 on day 7</small></span>${ic('next')}</button>`).join('')}</div>`:'';
}
function overview(t,note='') {
  const d=dueDay(t), when=t.studied?day(nextCheck(t)):'';
  const done=attempts(t,7).length===24;
  render('Compare study methods',`<p>${esc(label(t))} · ${t.ended?done?'Complete':'Ended early':esc(brief(t))}</p>
    ${note?`<p class="sound-status" role="status">${esc(note)}</p>`:''}
    ${!t.ended && (!t.studied || d)?`<button class="btn p full" data-act="trialResume">${t.studied?'Start or resume day '+d:'Resume study'}</button>`:''}
    ${!t.ended && t.studied && !d?`<p class="note">Return to Progress on ${esc(when)}. Your results stay here. If you miss the first check, you can still take the second.</p>`:''}
    ${results(t)}
    ${!t.ended ? `<button class="row" data-act="trialEnd"><span>End comparison early<small>Keep completed attempts. No effect on your course grades.</small></span></button>` : `<button class="btn s full" data-act="trialHome">Back to comparisons</button>`}
    ${!t.ended && META.trials?.length>1?history():''}`);
}
async function load(t) {
  const v=view;
  if (!v) return false;
  if (v.bank && v.t===t) return true;
  v.t=t; v.bank=null;
  render('Compare study methods','<p role="status">Loading course examples…</p>');
  try {
    const bank=await trialBank(t.n,t.extra);
    if (!active() || view!==v) return false;
    if (!t.items.every((x,i)=>trialWord(x) && bank.prompts.has(x.late) && (!x.early || bank.prompts.has(x.early)) &&
        (!arm(t,i) || bank.examples.has(trialWord(x).id)))) throw Error('Missing material');
    v.bank=bank;
    return true;
  } catch {
    if (view===v) { v.bank=null; overview(t,'Some prompts are unavailable. Check the offline copy and try again.'); }
    return false;
  }
}
function results(t) {
  const times=totals(t);
  const rows=[1,7].map(d=>{
    const all=attempts(t,d);
    const ratio=a=>a.length?a.filter(r=>r.result).length+'/'+a.length:'—';
    if (!all.length) return `<p class="note">Day ${d} · 0/${d===1?12:24} attempts</p>`;
    const clean=all.filter(r=>!r.seen && !r.practiced && !r.interrupted);
    const pair=(name,rs)=>`<tr><th scope="row">${name}</th>${METHODS.map((m,g)=>`<td>${ratio(rs.filter(r=>arm(t,r.i)===g))}</td>`).join('')}</tr>`;
    const age=all.map(r=>(r.at-t.studied)/3600000);
    const misses=all.filter(r=>!r.result);
    const previouslyTested=r=>t.responses['1.'+r.i]!=null;
    return `<h3>Day ${d} · ${all.length}/${d===1?12:24} attempts</h3>
    <p class="note">${Math.floor(Math.min(...age))}–${Math.ceil(Math.max(...age))} h after study · ${fmtSec(Math.round(all.reduce((sum,r)=>sum+r.ms,0)/1000))} active</p>
    <table class="trialTable"><caption>First attempts scored correct</caption><thead><tr><th>Task</th><th>Cards</th><th>Context</th></tr></thead><tbody>
      ${pair('All attempts',all)}
      ${TASKS.map((name,k)=>pair(name,all.filter(r=>taskAt(r.i,d)===k))).join('')}
      ${pair('No known repeats',clean)}
      ${d===7?pair('Checked on day 1',all.filter(previouslyTested))+pair('First check',all.filter(r=>!previouslyTested(r))):''}
    </tbody></table>
    <p class="note">${all.filter(r=>r.auto===1).length} exact or accepted typed answers · ${all.filter(r=>r.skipped).length} skipped · ${all.length-clean.length} repeated, interrupted or practiced again.</p>
    ${misses.length?`<details><summary>Review ${misses.length} missed</summary>${misses.map(r=>{
      const item=t.items[r.i], c=trialWord(item), row=view.bank?.prompts.get(trialPrompt(t,r.i,d));
      return `<p class="note">${METHODS[arm(t,r.i)]} · ${TASKS[taskAt(r.i,d)]}<br><b lang="ru">${esc(c?.ru||item.id)}</b> · ${esc(c?.en||'')}${row?`<br><span lang="ru">${esc(row[2])}</span><br>${esc(row[3])}`:''}</p>`;
    }).join('')}</details>`:''}`;
  }).join('');
  return `<p class="note">Study time · Cards ${fmtSec(Math.round(times[0]/1000))} · Context ${fmtSec(Math.round(times[1]/1000))}</p>
    ${t.rubric?`<p class="note">Your criteria · ${esc(t.rubric)}</p>`:'<p class="note">Personal scoring · no teacher criteria entered.</p>'}
    ${rows}<p class="note">Small personal samples can vary. A first check can help memory at the second. Compare the two groups separately. Unknown practice outside this app cannot be ruled out.</p>`;
}

function study() {
  const v=view, t=v.t;
  if (t.studied || t.ended || !v.bank) return overview(t);
  if (document.hidden) return overview(t,'Paused while the app was in the background.');
  const c=trialWord(t.items[t.index]), group=arm(t,t.index), ex=v.bank.examples.get(c.id);
  render('Study · '+(t.index+1)+'/24',`<div class="trialBar"><b>${METHODS[group]}</b>
    <span id="trialSeconds"></span>
    <button class="btn s sm" data-act="trialPause">${ic('pause')} Pause</button></div>
    <progress id="trialClock" max="${1000*t.duration}" value="${t.ms}" aria-label="Word study time"></progress>
    <div class="panel trialCue"><span class="note">Say this in Russian</span><p>${esc(c.en)}</p>
      <button class="btn s full" id="trialShow" data-act="trialReveal">Show answer</button>
      <div id="trialModel" hidden aria-live="polite"><p>${ruH(c.ru)}</p>
      ${group?`<p>${ruH(ex[0])}</p><p>${esc(ex[1])}</p><div class="note">Say the sentence again, changing one detail.</div>`:
      '<div class="note">Repeat the word and its meaning aloud.</div>'}</div></div>
    <p class="note">The answer appears halfway through. The next word starts automatically.</p>`);
  v.last=performance.now(); v.saved=t.ms;
  updateClock(t);
  v.interval=setInterval(tick,200);
}
function updateClock(t) {
  $('#trialClock').value=t.ms;
  $('#trialSeconds').textContent=Math.ceil(t.duration-t.ms/1000)+' s';
  if (t.ms>=500*t.duration) reveal();
}
function reveal() {
  const show=$('#trialShow'), answer=$('#trialModel');
  if (answer && answer.hidden) {
    if (document.activeElement===show) $('#sp').focus({preventScroll:true});
    answer.hidden=false; show.hidden=true;
  }
}
function tick() {
  const v=view;
  if (!v?.interval) return;
  if (!active() || !$('#trialClock') || document.hidden) return pause();
  const t=v.t, before=t.index, now=performance.now(), elapsed=now-v.last;
  v.last=now;
  // Long stalls or system sleep must not consume a whole word.
  if (elapsed>2500) return pause();
  progress(t,elapsed);
  if (t.index!==before) {
    clearInterval(v.interval); v.interval=null;
    keep(t); study();
  } else {
    updateClock(t);
    if (t.ms-v.saved>=3000) { keep(t); v.saved=t.ms; }
  }
}
function finishClock(v) {
  const q=v.check;
  if (!q?.start) return;
  q.r.ms+=Math.max(0,Math.round(performance.now()-q.start));
  q.start=0;
}
function pause(dispose=false) {
  const v=view;
  if (!v) return;
  const playing=v.interval || v.check;
  if (v.interval) { clearInterval(v.interval); v.interval=null; }
  if (v.check) { finishClock(v); v.check=null; }
  if (playing) keep(v.t);
  if (dispose) { view=null; return; }
  if (playing && active()) overview(v.t,'Paused. Resume when you’re ready.');
}
document.addEventListener('visibilitychange',()=>{ if (document.hidden) pause(); });
window.addEventListener('pagehide',()=>pause());

function question(d) {
  const v=view, t=v.t, i=sequence(t,d)[0];
  if (i==null || t.ended || document.hidden) return overview(t);
  const item=t.items[i], id=trialPrompt(t,i,d), row=v.bank.prompts.get(id);
  const key=d+'.'+i, task=taskAt(i,d);
  const resumed=!!t.responses[key];
  const r=t.responses[key] ||= {at:Date.now(),ms:0,result:null,seen:seenPrompts().has(id),
    practiced:subsequentPractice(item,t.studied),interrupted:false,shown:false,auto:null,skipped:false};
  if (resumed) r.interrupted=true;
  v.check={d,i,r,row,task,lang:task===1?'en':'ru',start:r.shown?0:performance.now()};
  keep(t); showQuestion();
}
function showQuestion(answer='') {
  const v=view, {d,r,task,row,lang}=v.check, t=v.t;
  const count=attempts(t,d).length+1;
  const title=`Day ${d} · ${count}/${d===1?12:24}`;
  const prompt=task===1?ruH(row[2]):esc(row[3]);
  const model=task===1?esc(row[3]):ruH(row[2]);
  render(title,`<div class="trialBar"><b>${TASKS[task]}</b><button class="btn s sm" data-act="trialPause">Pause</button></div>
    <div class="panel trialCue"><p>${prompt}</p></div>
    ${r.shown?`${answer?`<p>Your answer</p><p class="trialAnswer" lang="${lang}">${esc(answer)}</p>`:''}
      <p>Model</p><p class="trialAnswer">${model}</p>
      ${r.auto!=null?`<p role="status">${r.auto?'Accepted wording.':'Different wording. Compare the meaning and form.'}</p>`:''}
      <p class="note">${t.rubric?esc(t.rubric):'Count a first attempt if the meaning and requested form were right.'}</p>
      <button class="btn p full" data-act="trialScore" data-ok="1">I got it right</button>
      <button class="btn s full" data-act="trialScore" data-ok="0">I missed it</button>`:
      `${task===2?'<p>Say the whole sentence aloud before you check. No microphone needed.</p>':
        `<label class="row col"><span>Write your answer in ${lang==='ru'?'Russian':'English'}</span><textarea id="trialAnswer" ${S.kbd&&lang==='ru'?'data-cyrillic readonly inputmode="none"':''} lang="${lang}" class="inp" rows="3" maxlength="700" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="none"></textarea></label>
        ${S.kbd&&lang==='ru'?keypad('padText'):''}
        <div id="trialHelp" role="status"></div>`}
      <button class="btn p full" data-act="trialCheck">${task===2?'I said it · show model':'Compare answer'}</button>
      <button class="btn s full" data-act="trialSkip">Skip · count as missed</button>`}`);
}
function score(ok,skip=false) {
  const v=view, q=v?.check;
  if (!q || q.r.result!=null || q.r.shown===skip) return;
  finishClock(v);
  q.r.result=Number(ok); q.r.skipped=skip;
  v.check=null;
  if (attempts(v.t,7).length===24) v.t.ended=Date.now();
  keep(v.t);
  if (q.d===dueDay(v.t)) question(q.d);
  else overview(v.t);
}
async function openTrial(t) {
  if (!t) return setup();
  if (await load(t)) overview(t);
}
export const TRIAL_ACT = {
  trialOpen(el) {
    view={n:+el?.dataset.n||S.cur,extra:0,duration:20,rubric:''};
    sheet('<div id="practiceTrial"></div>',()=>pause(true),{push:sheetOpen()});
    openTrial(current());
  },
  trialHome() { openTrial(current()); },
  trialPast(el) { openTrial(META.trials.find(t=>t.id===el.dataset.id)); },
  async trialStart(el) {
    const v=view;
    if (!v || el.disabled) return;
    v.n=+$('#trialLesson').value; v.extra=+$('#trialExtra').value;
    v.duration=+$('#trialTime').value; v.rubric=$('#trialRule').value;
    if (v.extra===v.n) return setup('Choose a different second lesson or use just the first.');
    el.disabled=true; el.textContent='Pairing words…';
    // Use one lesson and rubric snapshot. Navigating back or opening
    // a different comparison while loading must not start a stale one.
    for (const field of $('#practiceTrial').querySelectorAll('input,textarea,select,button[data-act=trialPast]')) field.disabled=true;
    let bank;
    try { bank=await trialBank(v.n,v.extra); }
    catch { if (active() && view===v) setup('Couldn’t load those lessons. Check the offline copy or your connection.'); return; }
    if (!active() || view!==v || !el.isConnected) return;
    if (current()) return openTrial(current());
    const t=allocate(bank,{n:v.n,extra:v.extra,duration:v.duration,rubric:v.rubric,
      reverse:META.trials?.length?!META.trials[0].reverse:false});
    if (!t) return setup('Too few fresh prompts for 12 pairs. Add another lesson or choose a review group.');
    v.bank=bank; v.t=t;
    META.trials=[t,...(META.trials||[])].slice(0,12);
    keep(t); study();
  },
  async trialResume() {
    const v=view, t=v.t;
    if (!v.bank && !await load(t)) return;
    if (view!==v || !active()) return;
    if (!t.studied) return study();
    const d=dueDay(t);
    if (d) question(d); else overview(t);
  },
  trialEnd(el) {
    confirmTap(el,()=>{
      const t=view.t; t.ended=Date.now(); keep(t); setup('Comparison ended. Your attempts are under Past comparisons.');
    },'end early and keep the results');
  },
  trialPause() { pause(); },
  trialReveal() { reveal(); },
  trialCheck() {
    const v=view, q=v?.check;
    if (!q || q.r.shown) return;
    const answer=$('#trialAnswer')?.value.trim()||'';
    if (q.task!==2) {
      if (!answer) { $('#trialHelp').textContent='Write an answer or choose Skip.'; $('#trialAnswer').focus(); return; }
      const col=q.lang==='ru'?2:3;
      try { q.r.auto=Number(accepts(compile(q.lang,q.row[col],q.row[col+2].filter(p=>typeof p==='string')),answer)); }
      catch { q.r.auto=null; } // An unsupported pattern still permits manual scoring.
    }
    finishClock(v); q.r.shown=true; keep(v.t); showQuestion(answer);
  },
  trialSkip() { score(false,true); },
  trialScore(el) { score(el.dataset.ok==='1'); },
};
