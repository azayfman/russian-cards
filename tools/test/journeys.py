"""Interaction, accessibility and offline-safe practice with synthetic profiles.
Run python tools/test/journeys.py --chrome /path/to/chromium, --webkit or --firefox.
"""
from argparse import ArgumentParser
from base64 import b64encode
from pathlib import Path
import sys
import traceback

from flows import browser_args, engine_for, phone, locally, profile, act, inspect, wait_for_session, sync_playwright, watch_actions
from offline_browser import until
from recovery import history_recovery, practice_recovery, quota_recovery, writer_lease
from study_paths import (
    card_scroll, coaching_buttons, deck_tools, delayed_reference, early_trial, lesson_buttons, lesson_scopes, offline_fail,
    edit_pending_text, late_study, leave_plan, midnight_exam, search_dictionary, search_pages,
    section_retry, spelling_retry, today_buttons, quick_actions, bulk_actions,
)
from preferences import phone_icon, prior_sample, settings_and_recovery
from controls import (
    answers, card_list, dictionary, drill_controls,
    exam_menu, exam_plans, find_course, model_controls, read_passages,
    text_tools, translate_tools, voice_guard,
)


def tab(pg, name):
    pg.locator(f'[data-act=tab][data-v={name}]:visible').first.click()


def key(pg, name):
    """Activate using the keyboard and native button handling."""
    target=pg.locator(f'button[data-act="{name}"]:visible').first
    target.focus()
    target.press('Enter')


def word_vault(browser, url):
    with profile(browser,url) as pg:
        def section(name):
            pg.locator(f'[data-sact=cardSection][data-v={name}]').click()
        def result(q,cid):
            pg.locator('#vaultQuery').fill(q)
            pg.locator(f'#vaultList .crow:first-child[data-id="o:{cid}"]').wait_for()
        def state():
            return inspect(pg,"return [S.src,S.lessons,S.orBands,S.orSkip,ST.cards,!!d.SRC.or,d.deckCards().map(c=>c.id)]")
        initial=state()
        tab(pg,'cards')
        pg.locator('#brq').fill('дом')
        # Hold the first open, leave the view, then simulate a partial offline library.
        pg.evaluate("""() => {
          const real=window.fetch;
          window.fetch=async (u,opts)=>{
            if (String(u).endsWith('/or/index.json') && !window.allowIndex)
              await new Promise(done=>window.allowIndex=done);
            if (String(u).endsWith('/or/w11.json') && !window.allowLast)
              throw Error('missing offline file');
            return real(u,opts);
          };
        }""")
        section('vault')
        until(pg,"!!window.allowIndex")
        section('cards')
        pg.evaluate("window.allowIndex()")
        assert pg.locator('#brq').input_value()=='дом'
        section('vault')
        pg.locator('#vaultNotice button').wait_for()
        result('  ДОМ  ',100)
        pg.locator('#vaultQuery').fill('kickback scheme')
        pg.locator('#vaultList .crow[data-id="o:95328"]').wait_for(state='hidden')
        pg.locator('#vaultList .crow mark',has_text='kickback scheme').first.wait_for()
        pg.evaluate('window.allowLast=true')
        pg.locator('#vaultNotice button').click()
        pg.locator('#vaultList .crow[data-id="o:95328"]').wait_for()
        assert pg.locator('#vaultNotice').inner_text()==''
        result('GRAPNEL',1412)
        assert pg.locator('#vaultList mark').first.inner_text()=='grapnel'
        result('home',100)
        assert 'home' in pg.locator('#vaultList .crow small').first.inner_text()
        pg.locator('#vaultQuery').fill('елка')
        until(pg,"document.querySelector('#vaultList .crow b')?.textContent==='ёлка'")
        result('мо́чь',32)
        pg.locator('#vaultList .crow').first.click()
        assert pg.locator('#spc .orsenses').inner_text().startswith('to be able')
        assert pg.locator('#spc [data-act=say]').count()==2
        pg.locator('#spc .orpart button').first.click()
        assert pg.locator('#spc .big').inner_text()=='смочь'
        act(pg,'closeSheet')
        assert pg.locator('#spc .big').inner_text()=='мочь'
        pg.keyboard.press('Escape')
        pg.locator('#sheet').wait_for(state='hidden')
        pg.locator('#vaultQuery').fill('zzz-no-such-word[.')
        pg.locator('#vaultList .empty').wait_for()
        pg.locator('#vaultQuery').fill('')
        until(pg,"document.querySelector('#vaultCount').textContent.startsWith('89,863 words')")
        assert pg.locator('#vaultList .crow').count()==50
        pg.locator('#vaultList [data-step="1"]').last.click()
        assert pg.locator('#vaultPage').input_value()=='2'
        pg.locator('#vaultList [data-step="-1"]').first.click()
        assert pg.locator('#vaultPage').input_value()=='1'
        pg.locator('#vaultPage').fill('1798')
        pg.locator('#vaultPage').press('Enter')
        pg.locator('#vaultList .crow[data-id="o:95483"]').wait_for()
        assert pg.locator('#vaultList [data-step="1"]').first.is_disabled()
        assert state()==initial and inspect(pg,"return !d.CARDS['o:100']")
        section('cards')
        assert pg.locator('#brq').input_value()=='дом'
        tab(pg,'home')
        act(pg,'deck')
        pg.locator('[data-act=orSrc][data-v=or]:visible').first.click()
        until(pg,"document.querySelector('[data-act=orWod]')!==null")
        tab(pg,'cards')
        pg.locator('#orq').fill('книга')
        before=state()
        section('vault')
        result('пластическая хирургия',95483)
        section('cards')
        assert pg.locator('#orq').input_value()=='книга'
        assert pg.locator('#orScope').input_value()=='deck'
        assert state()==before

        # A tablet keeps the definition open alongside search. It must not
        # take focus from the field after the first character.
        pg.set_viewport_size({'width':1180,'height':820})
        section('vault')
        pg.locator('#vaultQuery').fill('')
        pg.locator('#vaultPage').wait_for()
        pg.evaluate('scrollTo(0,800)')
        until(pg,'scrollY>750')
        tab(pg,'home')
        tab(pg,'cards')
        until(pg,'scrollY>750')
        pg.locator('#vaultList .crow').first.click()
        until(pg,"document.documentElement.classList.contains('dock')")
        pg.locator('#vaultQuery').click()
        pg.keyboard.type('house',delay=50)
        pg.locator('#vaultList .crow:first-child[data-id="o:100"]').wait_for()
        assert pg.locator('#vaultQuery').input_value()=='house'
        pg.locator('#vaultList .crow').first.click()
        assert pg.locator('#spc .big').inner_text()=='дом'
        section('cards')
        pg.locator('#sheet').wait_for(state='hidden')
    return 'OpenRussian by headword and meaning, full list, partial retry and both study decks'


def comparison(browser, url):
    with profile(browser,url,18) as pg:
        tab(pg,'stats')
        key(pg,'trialOpen')
        assert pg.locator('#trialLesson').input_value()=='18'
        pg.locator('#trialRule').fill('Use the right case and meaning.')
        act(pg,'trialStart')
        pg.locator('#trialClock').wait_for()
        key(pg,'trialReveal')
        pg.locator('#trialModel').wait_for(timeout=2000)
        act(pg,'trialPause')
        assert inspect(pg,'return META.trials[0].index===0')
        key(pg,'trialResume')
        pg.locator('#trialClock').wait_for()
        pg.keyboard.press('Escape')
        until(pg,"document.activeElement?.dataset.act==='trialOpen'")
        # Advance the per-word timer until just before the final transition.
        # The browser exercises the actual timer, completion and return logic.
        inspect(pg,"""const {progress}=await import('./js/trial-model.js');
          const t=META.trials[0]; while(t.index<23) progress(t,20000);
          progress(t,19000);store.save();store.flush();""")
        pg.reload(wait_until='domcontentloaded')
        tab(pg,'stats')
        act(pg,'trialOpen')
        act(pg,'trialResume')
        pg.locator('#trialClock').wait_for()
        pg.locator('#practiceTrial').get_by_text('End comparison early',exact=False).first.wait_for()
        assert inspect(pg,'return META.trials[0].studied>0 && !META.trials[0].ended')
        assert not pg.locator('[data-act=trialResume]').count()
        for day, size in [(1,12),(7,24)]:
            pg.keyboard.press('Escape')
            pg.evaluate("""(days)=>{
              window.realTime ||= Date.now;
              Date.now=()=>window.realTime()+days*86400000;
            }""",day)
            act(pg,'trialOpen')
            key(pg,'trialResume')
            for i in range(size):
                pg.locator('[data-act=trialCheck]').wait_for()
                if i==size-1:
                    key(pg,'trialSkip')
                    continue
                if pg.locator('#trialAnswer').count():
                    key(pg,'trialCheck')
                    assert pg.locator('#trialHelp').inner_text()
                    pg.locator('#trialAnswer').fill('Synthetic answer not retained')
                key(pg,'trialCheck')
                if i==2:
                    key(pg,'trialPause')
                    key(pg,'trialResume')
                    assert not pg.locator('[data-act=trialCheck]').count()
                key(pg,'trialScore')
            pg.locator('.trialTable').first.wait_for()
            assert inspect(pg,"""return Object.keys(META.trials[0].responses).length""")==size+(12 if day==7 else 0)
        data=inspect(pg,"""const t=META.trials[0], j=await backup.fullState();
            return [!!t.ended,Object.keys(ST.cards).length,Object.values(t.responses).filter(x=>x.interrupted).length,
                JSON.stringify(j).includes('Synthetic answer not retained')];""")
        assert data==[True,0,2,False], data
        key(pg,'trialHome')
        key(pg,'trialPast')
        assert pg.locator('.trialTable').count()==2
        return '24 words, 12 + 24 checks, resume, hidden answers and course grades preserved'


def open_reply(pg):
    tab(pg,'course')
    pg.locator('[data-act=lessonHub][data-n="18"]:visible').first.click()
    key(pg,'replyOpen')
    pg.locator('#replyRead').wait_for()


def speech(browser,url):
    with profile(browser,url) as pg:
        open_reply(pg)
        # No access to a real microphone. Feed a synthetic oscillator to
        # the engine's MediaRecorder, including its native format/decoder.
        pg.evaluate("""()=>{
          Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{
            getUserMedia:async()=>{
              const a=window.qaCtx=new AudioContext();
              const osc=a.createOscillator(), stream=a.createMediaStreamDestination();
              osc.connect(stream);osc.start();await a.resume();
              return window.qaStream=stream.stream;
            }
          }});
        }""")
        key(pg,'replyListen')
        pg.locator('#replyOpts').wait_for()
        pg.locator('[data-act=replyPick][data-v="0"]').click()
        assert inspect(pg,'return META.replies[0].plays===1 && META.replies[0].detail===1')
        pg.locator('#replyDraft').fill('Test only, never in the backup')
        native=pg.evaluate("typeof MediaRecorder==='function'")
        if not native:
            # Some headless WebKit builds omit MediaRecorder. Check the
            # unsupported UI first, then feed the real player a local MP3.
            key(pg,'replyRecord')
            assert 'unavailable' in pg.locator('#takeNote').inner_text()
            pg.evaluate("""async()=>{
              const clip=await (await fetch('audio/replies/18.mp3')).blob();
              window.MediaRecorder=class {
                mimeType='audio/mpeg'; state='inactive';
                start(){this.state='recording'}
                stop(){this.state='inactive';queueMicrotask(()=>{
                  this.ondataavailable({data:clip});this.onstop();
                })}
              };
            }""")
        key(pg,'replyRecord')
        until(pg,"document.querySelector('#replyRec')?.textContent==='Stop'",6000)
        pg.wait_for_timeout(800)
        key(pg,'replyRecord')
        until(pg,"document.querySelector('#replyPlay')?.disabled===false",6500)
        assert pg.evaluate("qaStream.getTracks().every(t=>t.readyState==='ended')")
        key(pg,'replyPlay')
        until(pg,"document.querySelector('#takeNote')?.textContent.includes('Replay finished')",8500)
        key(pg,'replyDrop')
        assert pg.locator('#replyPlay').is_disabled()
        key(pg,'replyReveal')
        pg.locator('[data-act=replyRate][data-v="1"]').click()
        until(pg,"document.activeElement?.dataset.act==='replyOpen'")
        assert inspect(pg,"""return META.replies[0].fresh && META.replies[0].rated===1 &&
          !JSON.stringify(await backup.fullState()).includes('Test only, never in the backup');""")
        key(pg,'replyOpen')
        pg.locator('[data-act=replyListen][data-slow]').click()
        pg.locator('#replyOpts').wait_for()
        assert not inspect(pg,'return META.replies[0].fresh')
        pg.evaluate('qaCtx.close()')
        key(pg,'closeSheet')
        key(pg,'closeSheet')
        pg.locator('#sheet').wait_for(state='hidden')
        # The Speak trainer has a different comparison and scoring path.
        inspect(pg,"""const a=await import('./js/audio.js');
          const words=d.byL[18].filter(c=>a.hasNative(c.ru)).slice(0,3);
          S.native=true;se.startSession('speak',words)""")
        key(pg,'say')
        key(pg,'rec')
        until(pg,"document.querySelector('#recbtn')?.getAttribute('aria-pressed')==='true'")
        assert pg.locator('#sbody [data-act=say]').is_disabled()
        pg.wait_for_timeout(650)
        key(pg,'rec')
        wait_for_session(pg,'ses.cur.heardSelf')
        assert pg.evaluate("qaStream.getTracks().every(t=>t.readyState==='ended')")
        key(pg,'recPlay')
        until(pg,"document.querySelector('#rechint')?.textContent.includes('Playing your recording')")
        pg.evaluate('qaCtx.close()')
        key(pg,'rec')
        until(pg,"document.querySelector('#recbtn')?.getAttribute('aria-pressed')==='true'")
        assert pg.locator('#recplay').is_disabled()
        assert pg.locator('[data-act=spk][data-g="3"]').is_disabled()
        key(pg,'spk')  # Skip during recording.
        wait_for_session(pg,'ses.pos===1 && !ses.right && !ses.wrong')
        assert pg.evaluate("qaStream.getTracks().every(t=>t.readyState==='ended')")
        pg.evaluate('qaCtx.close()')
        key(pg,'rec')
        until(pg,"document.querySelector('#recbtn')?.getAttribute('aria-pressed')==='true'")
        pg.wait_for_timeout(650)
        key(pg,'rec')
        pg.locator('[data-act=spk][data-g="3"]:enabled').click()
        assert inspect(pg,'return ses.right===1 && ses.wrong===0')
        pg.evaluate('qaCtx.close()')
        source='native recorder with synthetic signal' if native else 'unsupported recording fallback and simulated capture'
        return 'Cue at two speeds, '+source+', replay, discard, privacy, Speak retake, skip and grading'


def voice_pack(browser,url):
    with profile(browser,url,no_voice=True) as pg:
        tab(pg,'set')
        pg.locator('#setq').fill('Denis')
        def control(action):
            pg.locator(f'[data-act=voicePack][data-do={action}]').click()
        # Reject a partial response. No installation flag or leftover cache.
        pg.route('**/voice/denis.onnx',lambda route:route.fulfill(body=b'partial'),times=1)
        control('install')
        until(pg,"document.querySelector('.voice-pack').innerText.includes('failed')")
        assert not pg.evaluate("async()=> (await caches.keys()).some(k=>k.startsWith('rc-voice-'))")
        pg.locator('[data-act=voicePack][data-do=install]').press('Enter')
        until(pg,"document.querySelector('.voice-pack [data-do=test]')",timeout=60000)
        control('off')
        assert pg.locator('.voice-pack [data-do=on]').is_visible()
        control('on')
        # Abort cold synthesis and ensure a new play gets its own samples.
        control('test')
        control('off')
        control('on')
        control('test')
        until(pg,"document.querySelector('.voice-pack').innerText.includes('played offline')",timeout=80000)
        assert inspect(pg,'''const a=await import('./js/audio.js');
          const opts={force:true,passage:true,localOnly:true,dynamic:true};
          const interrupted=a.speak('Мы идём в школу.',opts);
          const next=a.speak('До́брое у́тро.',opts);
          return !await interrupted && await next''')
        # A bad extra model must not wipe the shared dictionary or Denis.
        pg.locator('#setq').fill('Natasha')
        pg.route('**/voice/natasha.onnx',lambda route:route.fulfill(body=b'partial'),times=1)
        control('install')
        until(pg,"document.querySelector('.voice-pack').innerText.includes('failed')")
        assert inspect(pg,"return (await import('./js/neural.js')).voiceState().enabled")
        control('install')
        until(pg,"document.querySelector('.voice-pack [data-do=test]')",timeout=60000)
        pg.locator('#setq').fill('Denis')
        control('remove')
        until(pg,"document.querySelector('.voice-pack [data-do=install]')")
        assert inspect(pg,'''const v=await import('./js/neural.js');
          const a=await import('./js/audio.js');
          return v.enabledVoices().join()==='natasha' && await a.speak('Она́ до́ма.',{force:true,passage:true,localOnly:true})''')
        pg.locator('#setq').fill('Natasha')
        control('remove')
        until(pg,"document.querySelector('.voice-pack [data-do=install]')")
        assert not pg.evaluate("async()=> (await caches.keys()).some(k=>k.startsWith('rc-voice-'))")
        return 'Verified voice install, Web Audio sample, cancellation, replacement and removal'


def voice_fallback(browser,url):
    with profile(browser,url,no_voice=True) as pg:
        inspect(pg,'S.native=false')  # Explicit device-only mode with no Russian voice.
        open_reply(pg)
        pg.locator('[data-act=replyCue][data-k=scenario]').click()
        until(pg,"document.querySelector('[data-k=scenario]')?.getAttribute('aria-pressed')==='true'")
        key(pg,'replyListen')
        until(pg,"document.querySelector('#replyStatus')?.textContent.includes('No audio played')")
        key(pg,'replyRead')
        pg.evaluate("""()=>{window.MediaRecorder ||= class {};Object.defineProperty(navigator,'mediaDevices',{value:{
          getUserMedia:async()=>{throw new DOMException('Denied','NotAllowedError')}
        }})}""")
        key(pg,'replyRecord')
        until(pg,"document.querySelector('#takeNote')?.textContent.includes('unavailable')")
        key(pg,'replyReveal')
        key(pg,'replyRate')
        assert inspect(pg,'return META.replies[0].plays===0 && META.replies[0].detail===-1 && META.replies[0].rated===0')
        pg.keyboard.press('Escape')
        return 'Missing audio and microphone permission denied. Reading is unassessed for listening.'


def review(browser,url):
    with profile(browser,url) as pg:
        key(pg,'todayGo')
        card=pg.locator('#fc')
        card.wait_for()
        ids=inspect(pg,'return ses.opts.today.ids')
        assert len(ids)==len(set(ids))==20
        before=pg.locator('#qStress').get_attribute('aria-pressed')
        key(pg,'qStress')
        assert before!=pg.locator('#qStress').get_attribute('aria-pressed')
        assert not inspect(pg,'return ses.flipped')
        key(pg,'sesMenu')
        pg.locator('#sheet').wait_for()
        pg.keyboard.press('Escape')
        until(pg,"document.activeElement?.dataset.act==='sesMenu'")
        key(pg,'flip')
        assert inspect(pg,'return ses.flipped')
        assert pg.locator('.face.front').evaluate('(el)=>el.inert')
        assert not pg.locator('.face.back').evaluate('(el)=>el.inert')
        assert pg.locator('.flip-access').bounding_box()['width']>40
        right=pg.locator('[data-act=grade][data-g="3"]')
        right.press('Enter')
        wait_for_session(pg,'ses.pos===1 && !ses.busy')
        key(pg,'undo')
        wait_for_session(pg,'ses.pos===0 && !ses.busy')
        pg.wait_for_timeout(350)
        right.click()
        wait_for_session(pg,'ses.pos===1 && !ses.busy')
        first=inspect(pg,'store.flush();return Object.keys(ses.opts.today.answers)')
        assert len(first)==1 and first[0] in ids
        pg.reload(wait_until='domcontentloaded')
        act(pg,'todayGo')
        wait_for_session(pg,'ses.mode==="review"')
        resumed=inspect(pg,'return ses.q.map(c=>c.id)')
        assert resumed==[x for x in ids if x!=first[0]], (ids,resumed)
        return '20 cards, stress, menu focus, keyboard reveal, grade, undo, reboot and 19 preserved IDs'


def recorded_test(browser,url):
    with profile(browser,url,no_voice=True) as pg:
        inspect(pg,"""const a=await import('./js/audio.js');
          const words=d.byL[18].filter(c=>a.hasNative(c.ru)).slice(0,2);
          Object.assign(S,{testN:2,testListen:true,testEnRu:false,testRuEn:false,testLimit:1});
          se.startSession('test',words,{lesson:18});""")
        pg.locator('[data-mode=recorded]').click()
        pg.locator('[data-mode=begin]').wait_for()
        assert inspect(pg,'return ses.preflight && !ses.boxEnd')
        pg.locator('[data-mode=begin]').click()
        wait_for_session(pg,'ses.cur?.heard && !ses.audioHold')
        assert inspect(pg,'return ses.recordingsOnly && ses.boxEnd>Date.now()')
        key(pg,'promptPlay')
        wait_for_session(pg,'ses.cur.audioAttempt>=2 && ses.cur.heard && !ses.audioHold')
        pg.locator('#tin').fill(inspect(pg,'return ses.cur.ans'))
        key(pg,'check')
        wait_for_session(pg,'ses.pos===1 && ses.cur?.heard && !ses.cur.done')
        key(pg,'skip')
        wait_for_session(pg,'ses.fin')
        assert inspect(pg,'return ses.right===1 && ses.wrong===1')
        key(pg,'quit')
        pg.locator('#ses').wait_for(state='hidden')
        return 'Verified sound before clock, 1 correct, 1 intentional skip on a playable item'

def failed_recording(browser,url):
    with profile(browser,url,no_voice=True) as pg:
        inspect(pg,"""const a=await import('./js/audio.js');
          const words=d.byL[18].filter(c=>a.hasNative(c.ru)).slice(0,3);
          Object.assign(S,{testN:2,testListen:true,testEnRu:false,testRuEn:false,testLimit:1});
          se.startSession('test',words,{lesson:18});""")
        pg.locator('[data-mode=recorded]').click()
        pg.locator('[data-mode=begin]').click()
        wait_for_session(pg,'ses.cur?.heard && !ses.audioHold')
        missing=inspect(pg,"""const a=await import('./js/audio.js');
          const missing=ses.q[1], url=a.recUrls(missing.ru)[0];
          const real=window.fetch;window.fetch=(u,o)=>u===url?
             Promise.reject(new Error('Simulated missing file')):real(u,o);
          return missing.id;""")
        pg.locator('#tin').fill(inspect(pg,'return ses.cur.ans'))
        key(pg,'check')
        pg.locator('[data-act=omitAudio]').wait_for()
        assert inspect(pg,'return ses.pos===1 && ses.right===1 && ses.wrong===0 && ses.audioHold>0')
        assert pg.locator('#sfoot [data-act=skip]').is_disabled()
        key(pg,'omitAudio')
        wait_for_session(pg,'ses.cur?.heard && !ses.audioHold')
        assert inspect(pg,'return ses.cur.base.id')!=missing
        pg.locator('#tin').fill(inspect(pg,'return ses.cur.ans'))
        key(pg,'check')
        wait_for_session(pg,'ses.fin')
        assert inspect(pg,'return ses.right===2 && ses.wrong===0')
        assert not inspect(pg,'return !!skills.evidence().cards['+repr(missing)+']')
        return 'Mid-test failure pauses timer, blocks skip, replaces word and leaves no skill miss'

def translation(browser,url):
    with profile(browser,url) as pg:
        inspect(pg,"""Object.assign(S,{trDir:'en',trN:5,kbd:true,autoAdv:false});""")
        tab(pg,'lab')
        key(pg,'trGo')
        pg.locator('#trin').wait_for()
        assert pg.locator('#tabs').evaluate('el=>el.inert')
        orig=pg.locator('#trStress').get_attribute('aria-pressed')
        key(pg,'trStress')
        assert pg.locator('#trStress').get_attribute('aria-pressed')!=orig
        pg.locator('[data-act=trKb][data-k="а"]').first.click()
        assert pg.locator('#trin').input_value()=='а'
        key(pg,'trMenu')
        pg.locator('#trmenu').wait_for()
        pg.keyboard.press('Escape')
        until(pg,"document.activeElement?.dataset.act==='trMenu'")
        assert pg.locator('#trin').input_value()=='а'
        key(pg,'padLayout')
        pg.locator('[data-act=trKb][data-k="1"]').click()
        key(pg,'padLayout')
        assert pg.locator('#trin').input_value()=='а1'
        pg.locator('[data-act=trKb][data-k=bs]').click()
        pg.locator('#trin').evaluate("el=>el.setSelectionRange(0,1)")
        pg.locator('[data-act=trKb][data-k="ё"]').click()
        assert pg.locator('#trin').input_value()=='ё'
        key(pg,'padDevice')
        state="const tr=(await import('./js/translate.js')).trTest.state();"
        pg.locator('#trin').fill(inspect(pg,state+'return tr.cur.x.it[2]'))
        pg.locator('#trin').press('Enter')
        assert inspect(pg,state+'return tr.right===1 && tr.wrong===0')
        key(pg,'trCont')
        pg.locator('#trin').wait_for()
        key(pg,'trQuit')
        key(pg,'trQuit')
        until(pg,"document.querySelector('#trs').hidden && !document.querySelector('#tabs').inert")
        return 'Russian keys, retained draft, options, stress state, Enter, feedback, next and close'


def guided_lesson(browser,url):
    """One whole part by tap and keyboard, left in the middle and picked up again, with a miss that comes back."""
    state="const g=(await import('./js/guide.js')).guideTest, s=g.state();"
    with profile(browser,url) as pg:
        def step(right=True):
            kind=inspect(pg,state+'return s.q.kind')
            if kind in ('mean','hear','word','fill'):
                i=inspect(pg,state+'return s.q.opts.findIndex(o=>(o===s.q.ans)==='+('true' if right else 'false')+')')
                pg.locator('[data-act=guidePick]').nth(i).click()
            elif kind=='build':
                if right:
                    order=inspect(pg,state+"""const used=[];
                      for (const w of (await import('./js/guide-plan.js')).tokens(s.q.it[2])) used.push(s.q.tiles.findIndex((x,j)=>x===w && !used.includes(j)));
                      return used""")
                    for i in order:
                        pg.locator(f'#gdtiles [data-act=guideTile][data-i="{i}"]').click()
                    key(pg,'guideCheck')
                else:
                    key(pg,'guideSkip')
            elif kind in ('write','say'):
                pg.locator('#gdin').fill(inspect(pg,state+"return s.q.it ? s.q.it[2] : s.L.words[s.q.w].ru.split(' / ')[0].replace(/\\s*\\(.*\\)/,'')") if right else 'неверно')
                pg.locator('#gdin').press('Enter')
            if kind not in ('meet','note'):
                assert inspect(pg,state+'return s.q.done && s.q.ok')==right, kind
            return kind
        control=lambda name: pg.locator(f'[data-act="{name}"]:visible').first
        control('guide').click()
        pg.locator('#gdlist').wait_for()
        control('guideGo').click()
        pg.locator('#gdbody .gdq').wait_for()
        assert pg.locator('#tabs').evaluate('el=>el.inert')
        cards=inspect(pg,'return JSON.stringify(ST.cards)')
        for _ in range(5):
            step(); key(pg,'guideNext')
        at=inspect(pg,state+'return s.i')
        key(pg,'guideQuit')
        until(pg,"document.querySelector('#gds').hidden && !document.querySelector('#tabs').inert")
        assert inspect(pg,'return META.guide[18].now.i')==at
        control('guide').click()
        control('guideGo').click()
        until(pg,"!document.querySelector('#gds').hidden")
        assert inspect(pg,state+'return s.i')==at, 'the part starts where it was left'
        kinds=set(); missed=set()
        for _ in range(70):
            if inspect(pg,state+'return s.fin'): break
            again,kind=inspect(pg,state+'return [s.q.again,s.q.kind]')
            wrong=kind in ('fill','build','say') and kind not in missed and not again
            step(not wrong); kinds.add(kind)
            if wrong: missed.add(kind)
            if wrong and kind=='say':
                control('guideOver').click()
                assert inspect(pg,state+'return s.q.ok')
            key(pg,'guideNext')
        pg.locator('.gdend').wait_for()
        right,asked,_=inspect(pg,'return META.guide[18].d[0]')
        assert right==asked-2 and not inspect(pg,'return META.guide[18].now'), 'two misses, one answer counted as right'
        assert {'meet','mean','word','note','fill','build','write','say'}<=kinds, kinds
        assert inspect(pg,'return JSON.stringify(ST.cards)')==cards, 'card schedules stay as they were'
        control('guideGo').click()
        until(pg,"document.querySelector('#gdcount').textContent.startsWith('1/')")
        assert inspect(pg,state+'return s.k')==1
        pg.keyboard.press('Escape')
        until(pg,"document.querySelector('#gds').hidden")
        return 'A part from first word to last sentence, resumed in the middle, misses asked again, cards untouched'


def forward_mock(browser,url):
    with profile(browser,url) as pg:
        tab(pg,'lab')
        key(pg,'labExam')
        pg.locator('[data-k=labExForward]').click()
        assert inspect(pg,'return S.labExForward')
        key(pg,'labExGo')
        pg.locator('#lsub').wait_for()
        assert pg.locator('#lsub').is_disabled()
        state='const s=lab.labTest.ls();'
        n=inspect(pg,state+'return s.ex.parts.length')
        assert n>1
        for page_index in range(n):
            length=inspect(pg,state+'return s.pick.length')
            assert not pg.locator('[data-act=labExPrev]:visible,[data-act=labExMap]:visible').count()
            assert inspect(pg,state+'return s.ex.pi')==page_index
            for question in range(length):
                pg.locator(f'[data-act=labPick][data-q="{question}"][data-i="0"]').first.press('Enter')
            assert pg.locator('#lsub').is_enabled()
            if page_index==0:
                key(pg,'labExNext')
                key(pg,'labQuit')
                key(pg,'labQuit')
                pg.locator('#lab').wait_for(state='hidden')
                key(pg,'labExam')
                pg.locator('[data-act=labExGo][data-resume="1"]').click()
                pg.locator('#lsub').wait_for()
                assert inspect(pg,state+'return s.ex.forward && s.ex.pi===1')
            elif page_index<n-1:
                key(pg,'labExNext')
            else:
                key(pg,'labExEnd')
        key(pg,'labExStay')
        key(pg,'labExEnd')
        key(pg,'labExDone')
        pg.locator('[data-act=labExOpen]').first.wait_for()
        result=inspect(pg,state+'return [s.fin,s.ex.res.forward,s.ex.res.parts.length,s.total]')
        assert result[:3]==[True,True,n],result
        genres=pg.locator('.exsum .genres small').all_text_contents()
        assert len(genres)>1 and sum(int(g.split()[2]) for g in genres)==result[3],genres
        assert sum(int(g.split()[0]) for g in genres)==inspect(pg,state+'return s.ex.best')
        key(pg,'labExOpen')
        key(pg,'labExRes')
        key(pg,'labQuit')
        key(pg,'labExam')
        act(pg,'labExPast')
        pg.locator('[data-act=labExOpen]').first.wait_for()
        assert pg.locator('.exsum .genres small').all_text_contents()==genres
        return f'{n} pages and {result[3]} answers, locked navigation, resume, submission, genre breakdown and review'

def slow_start(browser,url):
    """The early watchdog must work even if no module code runs."""
    ctx=browser.new_context(**phone(browser.browser_type,320,568))
    try:
        errors=[]
        ctx.on('weberror',lambda e:errors.append(str(e.error)))
        pg=ctx.new_page()
        pg.set_default_timeout(20000)
        pg.route('**/js/launch.js',lambda route:route.abort(),times=1)
        pg.goto(url,wait_until='domcontentloaded')
        pg.get_by_role('button',name='Reload',exact=True).tap()
        pg.locator('#wcur').select_option('18')
        pg.locator('[data-act=wgo]').tap()
        pg.locator('[data-act=todayGo]').first.wait_for()
        assert not errors,errors
        return 'Reload after a failed launch script, complete setup and reach Today'
    finally:
        ctx.close()


def setup(browser,url):
    choices=[(1,320,568),(20,768,684),(109,568,320)]
    zoomed=False
    for lesson,w,h in choices:
        ctx=browser.new_context(**phone(browser.browser_type,w,h),reduced_motion='reduce')
        errors=[]
        watch_actions(ctx)
        ctx.on('weberror',lambda exc:errors.append(str(exc.error)))
        try:
            pg=ctx.new_page()
            pg.set_default_timeout(15000)
            if lesson==1:
                # A failed modulepreload can survive reload on WebKit. Keep
                # the server unavailable until the retry button appears.
                def unavailable(route):
                    route.fulfill(status=503,body='Unavailable',content_type='text/plain',
                                  headers={'Cache-Control':'no-store'})
                pg.route('**/js/main.js',unavailable)
            pg.goto(url,wait_until='domcontentloaded')
            if lesson==1:
                retry=pg.get_by_role('button',name='Retry opening the app')
                retry.wait_for()
                pg.unroute('**/js/main.js',unavailable)
                retry.tap()
            pg.locator('#wcur').wait_for()
            viewport=pg.locator('meta[name=viewport]').get_attribute('content')
            assert 'user-scalable=no' not in viewport and 'maximum-scale=1' not in viewport
            pg.evaluate("document.documentElement.style.fontSize='200%'")
            pg.locator('#wcur').select_option(str(lesson))
            pg.locator('#wmin').select_option('10')
            if lesson==20:
                pg.evaluate("Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[]}})")
                pg.locator('[data-act=testVoice]').press('Enter')
                pg.get_by_text('No voice played.',exact=False).first.wait_for()
                tomorrow=inspect(pg,'return util.calendarKey(Date.now(),1)')
                pg.locator('#wdate').fill(tomorrow)
            start=pg.locator('[data-act=wgo]')
            box=start.bounding_box()
            assert box['y']>=-1 and box['y']+box['height']<=h+1 and box['x']+box['width']<=w+1, box
            start.tap()
            pg.locator('[data-act=todayGo]').first.wait_for()
            got=inspect(pg,'return [S.cur,S.todayMin,S.lessons, d.REV(S.cur)||[S.cur],S.exams[S.cur]||null]')
            assert got[:2]==[lesson,10] and got[2]==got[3],got
            if lesson==20:
                assert got[4]==tomorrow
            if browser.browser_type.name=='chromium' and lesson==1:
                client=ctx.new_cdp_session(pg)
                client.send('Emulation.setPageScaleFactor',{'pageScaleFactor':2})
                until(pg,'visualViewport.scale>1.95')
                zoomed=True
                client.send('Emulation.setPageScaleFactor',{'pageScaleFactor':1})
            assert not errors,errors
        finally:
            ctx.close()
    return 'Retry after unavailable startup script, L1, review L20, T9, date and 200% root text'+(', 2x viewport zoom' if zoomed else '')


def reply_recovery(browser,url):
    with profile(browser,url) as pg:
        inspect(pg,"""S.kbd=true;
          const real=window.fetch; let fail=true;
          window.fetch=(u,o)=>{if (u==='data/prompts.json' && fail) {
            fail=false;return Promise.reject(new Error('Offline'));
          } return real(u,o);};""")
        tab(pg,'course')
        pg.locator('[data-act=lessonHub][data-n="18"]:visible').first.click()
        key(pg,'replyOpen')
        key(pg,'replyRetry')
        key(pg,'replyRead')
        pg.locator('#replyBox [data-act=padText][data-k="я"]').click()
        assert pg.locator('#replyDraft').input_value()=='я'
        key(pg,'padDevice')
        pg.locator('#replyDraft').fill('Только в памяти')
        key(pg,'closeSheet')
        assert not pg.locator('#replyBox').count()
        assert not inspect(pg,"return JSON.stringify(await backup.fullState()).includes('Только в памяти')")
        return 'Unavailable prompt, retry, Cyrillic keyboard and draft disposal'

def examples(browser,url):
    with profile(browser,url,28) as pg:
        pg.add_init_script("""const real=window.fetch;
        window.fetch=(u,o)=>u==='data/card-examples.json' && !window.restoreExamples
          ? Promise.reject(new Error('Offline')) : real(u,o);""")
        pg.reload(wait_until='domcontentloaded')
        tab(pg,'cards')
        card_id='v:28:за + Instr.'
        pg.locator('#brq').fill('за + Instr.')
        pg.locator(f'[data-act="card"][data-id="{card_id}"]:visible').first.click()
        pg.locator('[data-act=retryExample]').wait_for()
        pg.locator('#cnote').fill('My edition')
        pg.evaluate('window.restoreExamples=true')
        key(pg,'retryExample')
        btn=pg.get_by_role('button',name='Fill in the blank')
        btn.wait_for()
        assert pg.locator('#cnote').input_value()=='My edition'
        assert 'за детьми' in pg.locator('#spc').inner_text().replace('́','')
        pg.locator('#spc summary').filter(has_text='Source').click()
        assert 'Lesson translation · 55Wj' in pg.locator('#spc').inner_text()
        btn.press('Enter')
        wait_for_session(pg,"ses.mode==='context'")
        assert inspect(pg,"return ses.cur.ans")=='за детьми́'
        assert '_____' in pg.locator('#ses .q-main').inner_text()
        assert 'детьми' not in pg.locator('#ses .q-main').inner_text()
        return 'Card retry, preserved note and context-specific exercise'


def data_screen(pg):
    tab(pg,'set')
    pg.locator('[data-act=setSec]').filter(has_text='Offline and data').first.click()


def delay_save(pg, prefix='undo'):
    """Pause the notification after a real IndexedDB commit."""
    pg.evaluate("""prefix=>{
        window.releaseSave = null;
        const proto=IDBTransaction.prototype,
          desc=Object.getOwnPropertyDescriptor(proto,'oncomplete'),
          put=IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put=function(value,key) {
          if (String(key).startsWith(prefix)) {
            this.transaction.hold=true;
            IDBObjectStore.prototype.put=put;
          }
          return put.apply(this,arguments);
        };
        Object.defineProperty(proto,'oncomplete',{...desc,set(cb){
          if (!this.hold) return desc.set.call(this,cb);
          Object.defineProperty(proto,'oncomplete',desc);
          return desc.set.call(this,(...args)=>window.releaseSave=()=>cb(...args));
        }});
    }""",prefix)


def cancel_recovery(browser,url):
    with profile(browser,url) as pg:
        baseline=inspect(pg,"""srs.applySrs(d.byL[18][0].id,3);
            store.flush();
            if (!await backup.keepUndo('Earlier copy')) throw Error('Initial Undo');
            return JSON.stringify(ST.cards);""")
        def unchanged():
            state=inspect(pg,"""const old=await backup.readUndo();
                return [JSON.stringify(ST.cards),old?.label,META.resetAt||0]""")
            assert state==[baseline,'Earlier copy',0],state
        data_screen(pg)
        key(pg,'resetAll')
        pg.locator('#dgo:enabled').wait_for()
        delay_save(pg)
        key(pg,'dangerGo')
        until(pg,'!!window.releaseSave')
        assert pg.locator('#dgo').is_disabled()
        pg.locator('#spc [data-act=closeSheet]').filter(has_text='Cancel').click()
        pg.evaluate('window.releaseSave()')
        unchanged()
        key(pg,'import')
        # A delayed file read must never open a second confirmation,
        # consume a stale form, or merge data after Escape.
        file=pg.locator('#impf')
        other=inspect(pg,"""return JSON.stringify({v:3,cards:{[d.byL[18][1].id]:
            {...ST.cards[d.byL[18][0].id],no:'from another device'}}})""")
        file.set_input_files({'name':'copy.json','mimeType':'application/json','buffer':other.encode()})
        pg.evaluate("""()=>{
          const read=File.prototype.text;
          File.prototype.text=function(){
            File.prototype.text=read;
            return new Promise(resolve=>window.releaseFile=()=>resolve(read.call(this)));
          };
        }""")
        pg.locator('#spc [data-act=impGo][data-r]').click()
        until(pg,'!!window.releaseFile')
        assert pg.locator('[data-act=impGo]:disabled').count()==2
        pg.keyboard.press('Escape')
        pg.evaluate("window.releaseFile()")
        pg.wait_for_timeout(120)
        assert pg.locator('#dgo,#impt').count()==0
        unchanged()
        key(pg,'import')
        pg.locator('#impt').fill(other)
        delay_save(pg)
        pg.locator('#spc [data-act=impGo]:not([data-r])').click()
        until(pg,'!!window.releaseSave')
        assert pg.locator('#impt').is_disabled()
        assert pg.locator('[data-act=undoGo]').is_disabled()
        pg.keyboard.press('Escape')
        pg.evaluate('window.releaseSave()')
        unchanged()
        reopen_title=pg.locator('#spc h2')
        assert 'Offline and data' in reopen_title.inner_text()
        pg.reload()
        pg.locator('[data-act=todayGo]').first.wait_for()
        unchanged()
        return 'Cancel during Undo save, Escape during file read or merge, previous copy, grades and reload'


def reset_recovery(browser,url):
    with profile(browser,url) as pg:
        inspect(pg,"""const c=d.byL[18][0];
            srs.applySrs(c.id,3);srs.patchCard(c.id,{no:'Keep this note'});
            skills.track(c,'listen',false,{test:true,expected:c.en});
            store.flush();""")
        def intact():
            return inspect(pg,"""const c=d.byL[18][0],v=ST.cards[c.id];
                return [v.s>0,v.no,!!skills.evidence().cards[c.id]]""")
        assert intact()==[True,'Keep this note',True]
        data_screen(pg)
        key(pg,'resetAll')
        pg.locator('#dgo:enabled').wait_for()
        pg.evaluate("""()=>{
            const put=IDBObjectStore.prototype.put;
            window.restorePut=()=>{IDBObjectStore.prototype.put=put};
            IDBObjectStore.prototype.put=function(value,key) {
              if (key==='undo') throw Error('Simulated unavailable Undo store');
              return put.apply(this,arguments);
            };
        }""")
        key(pg,'dangerGo')
        pg.locator('#dgo:enabled').filter(has_text='without a copy').wait_for()
        assert intact()==[True,'Keep this note',True]
        pg.evaluate("window.restorePut()")
        pg.keyboard.press('Escape')
        key(pg,'resetDeck')
        pg.wait_for_timeout(660)
        key(pg,'resetDeck')
        pg.locator('[data-act=resetDeck]:enabled').first.wait_for()
        assert intact()==[False,'Keep this note',False]
        key(pg,'import')
        pg.locator('#spc [data-act=undoGo]').wait_for()
        key(pg,'undoGo')
        pg.locator('#sheet').wait_for(state='hidden')
        assert intact()==[True,'Keep this note',True]
        data_screen(pg)
        key(pg,'resetAll')
        pg.locator('#dgo:enabled').wait_for()
        key(pg,'dangerGo')
        pg.locator('#spc [data-act=undoGo]').wait_for()
        assert intact()==[False,'Keep this note',False]
        key(pg,'undoGo')
        pg.locator('#sheet').wait_for(state='hidden')
        assert intact()==[True,'Keep this note',True]
        return 'Undo unavailable, safe retry, deck and full reset, Undo, skill and note retention'


def handoff_recovery(browser,url):
    with profile(browser,url) as pg:
        # Pause a real review-log write, after the app has started
        # replacing schedules. Keep the second tab waiting until done.
        raw=inspect(pg,"""const id=d.byL[18][1].id;
          srs.applySrs(d.byL[18][2].id,3);
          store.flush();
          return JSON.stringify({v:3,cards:{[id]:{s:2,no:'restored'}},
            revlog:[[Date.now(),id,3]],set:{cur:18,seen:true}});""")
        other=pg.context.new_page()
        other.goto(url)
        switch=other.locator('.writer-wait button')
        switch.wait_for()
        pg.bring_to_front()
        data_screen(pg)
        key(pg,'import')
        pg.locator('#impt').fill(raw)
        pg.locator('#spc [data-act=impGo][data-r]').click()
        pg.locator('#dgo:enabled').wait_for()
        delay_save(pg,'log:')
        key(pg,'dangerGo')
        until(pg,'!!window.releaseSave')
        pg.keyboard.press('Escape')
        assert pg.locator('#dataApplying').is_visible()
        pg.evaluate("""()=>window.addEventListener('storage',e=>{
          if(e.key==='rc-handoff')window.requested=true;
        })""")
        switch.click()
        until(pg,'!!window.requested',timeout=2500)
        assert pg.locator('#dataApplying').is_visible()
        pg.evaluate("window.releaseSave()")
        other.locator('#tabs').wait_for()
        pg.locator('.writer-wait button').wait_for()
        result=inspect(other,"""const id=d.byL[18][1].id;
          return [ST.cards[id]?.no, Object.keys(ST.cards).length, (await store.readLog())[0]?.[1]===id,
            backup.lastRestore()?.cards, (await backup.readUndo())?.data.cards[d.byL[18][2].id]?.s>0]""")
        assert result==['restored',1,True,1,True],result
        return 'Tab takeover waits for scheduled cards, review history and Undo to finish saving'


def recovery_buttons(browser,url):
    with profile(browser,url) as pg:
        inspect(pg,"""const card=d.byL[18][1];
            skills.track(card,'listen',false,{test:true,expected:card.en});
            srs.applySrs(card.id,1);
            srs.patchCard(card.id,{ref:'Edition B · printed page 120',no:'Сло́во'});
            store.flush();
            S.githubToken='never-export-this'; S.syncPass='never-export-this';
            localStorage.setItem('rc-sync-id','never-export-this');""")
        data_screen(pg)
        key(pg,'dataRecovery')
        with pg.expect_download() as file:
            key(pg,'export')
        raw=file.value.path().read_bytes()
        assert b'never-export-this' not in raw and b'printed page 120' in raw
        assert file.value.suggested_filename.endswith('.json')
        expected=inspect(pg,"""const id=d.byL[18][1].id;
          return [ST.cards[id].d,ST.cards[id].ref,ST.cards[id].no,skills.evidence().cards[id].listen];""")
    with profile(browser,url,9) as pg:
        saved=inspect(pg,"""S.src='or';await orr.orBoot();await orr.orSettled();
            const c=d.deckCards()[0];
            srs.applySrs(c.id,1);
            skills.track(c,'listen',false,{test:true,expected:c.en});
            S.src='course';orr.orOn();
            srs.applySrs(d.byL[9][0].id,3);
            store.flush();
            return [c.id,ST.cards[c.id].d,skills.evidence().cards[c.id].listen];""")
        def dictionary_history():
            pg.evaluate("id=>window.dictWord=id",saved[0])
            result=inspect(pg,"""const id=window.dictWord;
                return [id,ST.cards[id]?.d,skills.evidence().cards[id]?.listen]""")
            assert result==saved,(result,saved)
        data_screen(pg)
        key(pg,'import')
        pg.locator('#impf').set_input_files({'name':'backup.json','mimeType':'application/json','buffer':raw})
        pg.locator('[data-act=impGo][data-r="1"]').click()
        pg.locator('#dgo').wait_for()
        assert pg.locator('#dgo').is_disabled()
        pg.locator('#dgo:enabled').wait_for()
        key(pg,'dangerGo')
        pg.locator('#spc [data-act=undoGo]').wait_for()
        assert inspect(pg,"return S.cur===18 && backup.lastRestore()?.cards===1")
        pg.reload(wait_until='domcontentloaded')
        data_screen(pg)
        actual=inspect(pg,"""const id=d.byL[18][1].id;
          return [ST.cards[id].d,ST.cards[id].ref,ST.cards[id].no,skills.evidence().cards[id].listen];""")
        assert actual==expected,(actual,expected)
        key(pg,'import')
        key(pg,'undoGo')
        pg.locator('#sheet').wait_for(state='hidden')
        assert inspect(pg,"return S.cur===9 && !!ST.cards[d.byL[9][0].id] && !ST.cards[d.byL[18][1].id]")
        dictionary_history()
        pg.reload(wait_until='domcontentloaded')
        data_screen(pg)
        key(pg,'import')
        pg.locator('#impt').fill(raw.decode())
        pg.locator('[data-act=impGo]:not([data-r])').click()
        pg.locator('#sheet').wait_for(state='hidden')
        assert inspect(pg,"return S.cur===9 && !!ST.cards[d.byL[9][0].id] && !!ST.cards[d.byL[18][1].id]")
        dictionary_history()
        return 'Downloaded file, Replace, note, reference, schedule, listening, reload, Dictionary Undo and paste Merge'


def paintings(browser,url):
    with profile(browser,url) as pg:
        # First paint uses a still under reduced motion, or if WebGL fails.
        until(pg,"document.querySelector('#bgimg').style.backgroundImage.includes('bg.webp')")
        assert not pg.locator('#bg.on').count()
        pg.emulate_media(reduced_motion='no-preference')
        key(pg,'themes')
        wall=pg.locator('#gallery-wall')
        shown=wall.locator('[data-act=theme]')
        batch=shown.count()
        total=int(pg.locator('#gallery-all').inner_text().split()[-1])
        assert 0<batch<total
        key(pg,'galleryMore')
        until(pg,f"document.activeElement===document.querySelectorAll('#gallery-wall .tcard')[{batch}]")
        assert shown.count()==batch*2
        # Scroll all the way to the last work. A fresh search must include
        # it even before its row has been built in the new layout.
        while shown.count()<total:
            before=shown.count()
            pg.locator('#sp').evaluate('el=>el.scrollTop=el.scrollHeight')
            until(pg,f"document.querySelectorAll('#gallery-wall .tcard').length>{before}")
        ids=shown.evaluate_all('els=>els.map(el=>el.dataset.id)')
        assert len(set(ids))==len(ids)==total and pg.locator('#gallery-more').is_hidden()
        last=ids[-1]
        title=shown.last.locator('b').inner_text()
        heart=wall.locator(f'[data-act=artFavorite][data-id={last}]')
        heart.press('Enter')
        assert heart.get_attribute('aria-pressed')=='true'
        pg.locator('#gallery-liked').click()
        assert shown.count()==1 and shown.first.get_attribute('data-id')==last
        heart.press('Enter')
        assert pg.evaluate("document.activeElement===document.querySelector('.art-empty button')")
        key(pg,'galleryClear')
        assert shown.count()==batch
        pg.locator('#gallery-search').fill(title)
        assert heart.get_attribute('aria-pressed')=='false'
        key(pg,'art')
        pg.locator('#spc .artcap').wait_for()
        key(pg,'closeSheet')
        assert pg.locator('#gallery-search').input_value()==title and heart.count()==1
        pg.locator('#gallery-search').fill('no matching art')
        key(pg,'galleryClear')
        assert pg.locator('#gallery-search').input_value()==''
        pg.locator('#gallery-search').fill('abbey')
        art=pg.locator('[data-act=theme][data-id=abbey]')
        art.wait_for()
        # A user should be able to activate a painting by its visible
        # caption, including the short artist name used in the grid.
        caption=' '.join(art.inner_text().split())
        assert pg.get_by_role('button',name=caption,exact=True).count()==1
        pg.locator('[data-act=artFavorite][data-id=abbey]').click()
        pg.locator('#gallery-liked').click()
        art.click()
        assert inspect(pg,"return S.theme==='abbey' && S.themeFavorites.includes('abbey')")
        pg.locator('#gallery-layout').click()
        caption=' '.join(art.inner_text().split())
        assert pg.get_by_role('button',name=caption,exact=True).count()==1
        details=pg.locator('#art-current [data-act=art]')
        assert pg.get_by_role('button',name=' '.join(details.inner_text().split()),exact=True).count()==1
        assert details.get_attribute('aria-description')=='About this painting'
        pg.locator('#art-filters').click()
        pg.locator('#art-filters').click()
        key(pg,'gaze')
        pg.locator('#gaze').wait_for()
        pg.locator('#gaze').press('Enter')
        pg.locator('#gaze').wait_for(state='hidden')
        until(pg,"!!document.querySelector('#bg.on') || document.querySelector('#bgimg').style.backgroundImage.includes('abbey/bg.webp')")
        gl=inspect(pg,"return (await import('./js/fx.js')).fxOk()")
        if gl:
            until(pg,"!!document.querySelector('#bg.on')")
            assert pg.evaluate("document.querySelector('#bg').getContext('webgl').getError()===0")
        pg.emulate_media(reduced_motion='reduce')
        until(pg,"!document.querySelector('#bg.on') && document.querySelector('#bgimg').style.backgroundImage.includes('abbey/bg.webp')")
        pg.reload(wait_until='domcontentloaded')
        key(pg,'themes')
        assert inspect(pg,"return S.theme==='abbey' && S.themeFavorites.includes('abbey')")
        return 'Full gallery, scrolling, keyboard, last favorite, search, layout, filters, full screen, reduced motion, reload, WebGL='+str(gl)


def music(browser, url):
    with profile(browser,url) as pg:
        # An older install/backup enabled an exclusive category by default.
        inspect(pg,"""Object.assign(S,{playSilent:true,sfx:true,sfxUi:true,tts:true,ambience:false,freeze:true,celeb:true});
          // An automatic streak protection notice can appear before the first gesture.
          META.log[util.dk(util.dayAdd(Date.now(),-2))]={n:S.goal};
          META.freezes=1;
          delete S.musicMode; store.save();store.flush()""")
        pg.add_init_script("""(()=>{
          const log=window.soundLog={types:[],contexts:[],resumes:0,utterances:[],keys:[],tones:0,played:0};
          let type='auto';
          const ignored=sessionStorage.getItem('ignoreAmbient');
          const match=window.matchMedia.bind(window);
          if(ignored) window.matchMedia=q=>q==='(pointer: coarse)' ? {matches:true} : match(q);
          Object.defineProperty(navigator,'audioSession',{value:{
            get type(){return type},set type(v){if(!ignored) type=v;log.types.push(v)}
          }});
          Object.defineProperty(navigator,'mediaSession',{value:{
            setActionHandler(k,f){log.keys.push(k); (window.remoteKeys??={})[k]=f},
            set playbackState(v){log.keys.push(v);window.playState=v}
          }});
          const Native=window.AudioContext;
          const Media=window.Audio;
          window.Audio=class extends Media { constructor(url){super(url);log.elements=(log.elements||0)+1} };
          window.AudioContext=class extends Native {
            constructor(opts){super(opts);log.contexts.push(type);window.lastAudio=this}
            resume(){log.resumes++;return super.resume()}
            createOscillator(){log.tones++;return super.createOscillator()}
            createBufferSource(){
              const source=super.createBufferSource();
              source.addEventListener('ended',()=>log.played++);
              return source;
            }
          };
          Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class {constructor(t){this.text=t}}});
          Object.defineProperty(window,'speechSynthesis',{value:{
            getVoices:()=>[{lang:'ru-RU',localService:true,name:'Offline'}],addEventListener(){},cancel(){},
            speak(u){log.utterances.push(u.text);u.onstart?.();setTimeout(()=>u.onend?.(),10)}
          }});
        })()""")
        # A separate document plays a real looping stream. This checks
        # browser playback and our API calls, not native OS audio focus.
        # Give the other player a self-contained track. WebKit seeks on
        # each loop and the local test HTTP server can't serve byte ranges.
        fixture=Path(__file__).resolve().parents[2]/'audio/replies/18.mp3'
        other=pg.context.new_page()
        other.set_content("""<audio loop></audio>
          <button onclick="document.querySelector('audio').play()">Play</button>""")
        other.evaluate("""data=>{
          const a=window.song=document.querySelector('audio');
          window.pauses=window.progress=0;
          a.onpause=()=>pauses++;
          a.ontimeupdate=()=>progress++;
          const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
          a.src=URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));
        }""",b64encode(fixture.read_bytes()).decode('ascii'))
        def playing(since=0):
            until(other,'song.error || pauses || progress>'+str(since),5000)
            assert other.evaluate('!song.error && !song.paused && !pauses'), (
              since,other.evaluate('[song.paused,pauses,progress,song.currentTime,song.duration,song.readyState,song.error?.message]'))
            return other.evaluate('progress')
        other.locator('button').click()
        playing()
        pg.bring_to_front()
        pg.reload(wait_until='domcontentloaded')
        pg.locator('#tabs [data-act=tab]').first.wait_for()
        assert inspect(pg,"return !('playSilent' in S) && !S.musicMode && S.sfx && S.tts")
        pg.locator('#modal h2',has_text='Streak saved').wait_for()
        assert pg.evaluate("soundLog.types.join()==='ambient' && !soundLog.contexts.length"),pg.evaluate('soundLog')
        playing()
        inspect(pg,"S.sfx=false")
        key(pg,'closeModal')
        inspect(pg,"S.sfx=true;S.celeb=false")
        pg.keyboard.press('Shift')
        pg.locator('h1').first.click()
        assert pg.evaluate("!soundLog.contexts.length && !soundLog.utterances.length")
        tab(pg,'set')
        pg.locator('[data-act=setSec][data-i="8"]').click()
        until(pg,"lastAudio.state==='running'")
        assert pg.evaluate("soundLog.contexts.join()==='ambient' && !soundLog.utterances.length")
        # Keep Music mode off. The native word, a word without a recording,
        # a verb form, and hands-free English must all use the same graph.
        before=playing()
        assert inspect(pg,'''const a=await import('./js/audio.js');
          if (S.musicMode || !S.sfx || !S.native || S.hfControls) return false;
          const tones=soundLog.tones;
          const v=await import('./js/neural.js');
          await v.installVoice();
          if (!v.useNeural() || !await a.speak('Вчера́ шёл снег.',{force:true,passage:true,dynamic:true,localOnly:true})) return false;
          await v.setVoiceMode('remove');
          for (const [text,opts] of [['а́вгуст',{force:true}],['дублёнка',{}],
              ['я живу́',{force:true,rate:.65}],
              [Object.keys((await d.getJSON('data/readings.json')).lines).find(line=>line.length>18 && line.length<32),{force:true,passage:true}],
              ['sheepskin coat',{force:true,lang:'en-US'}]]) {
            if (!await a.speak(text,{...opts,onstart(){a.sfx('good')}})) return false;
          }
          return soundLog.tones>tones && soundLog.played>=6''')
        assert pg.evaluate('''soundLog.contexts.length===1 && !soundLog.utterances.length &&
          !soundLog.elements && !soundLog.keys.length'''),pg.evaluate('soundLog')
        # A background tab can batch its timeupdate events. Any actual pause
        # remains a failure, even if a browser automatically resumes later.
        after=playing(before)
        count=pg.evaluate("""async()=>{
          await lastAudio.suspend();
          const before=soundLog.resumes;
          for(const hidden of [true,false]){
            Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
            document.dispatchEvent(new Event('visibilitychange'));
          }
          return before;
        }""")
        pg.wait_for_timeout(180)
        assert pg.evaluate("lastAudio.state==='suspended'") and pg.evaluate('soundLog.resumes') == count
        pg.locator('#secbody [data-k=musicMode]').click()
        key(pg,'closeSheet')
        tab(pg,'home')
        key(pg,'wod')
        inspect(pg,"""Object.assign(S,{autoSpeak:true,native:false});se.startSession('cards',d.byL[18].slice(0,2))""")
        pg.locator('#fc').click()
        assert inspect(pg,"return S.musicMode && S.sfx && S.autoSpeak")
        assert pg.evaluate("lastAudio.state==='suspended' && !soundLog.utterances.length")
        # Explicit pronunciation and listening still work in quiet mode.
        key(pg,'say')
        until(pg,"soundLog.utterances.some(t=>t.trim())")
        assert inspect(pg,"""se.closeSession();
            const a=await import('./js/audio.js');
            for (const rate of [1,.65,1.25]) if (!await a.speak('а́вгуст',{force:true,rate,recordingsOnly:true})) return false;
            return true""")
        # Losing focus halfway through a real clip must not retry the
        # same sound in a media element behind the foreground player.
        assert inspect(pg,"""const a=await import('./js/audio.js');
          let paused;
          const heard=await a.speak('а́вгуст',{force:true,recordingsOnly:true,
            onstart(){paused=window.lastAudio.suspend()}});
          await paused;
          return !heard && !!paused && window.lastAudio.state==='suspended'""")
        inspect(pg,"se.startSession('auto',d.byL[18].slice(0,2))")
        until(pg,"soundLog.utterances.length>1")
        pg.evaluate("""()=>{
          Object.defineProperty(lastAudio,'state',{value:'interrupted',configurable:true});
          lastAudio.dispatchEvent(new Event('statechange'));
          delete lastAudio.state;
        }""")
        wait_for_session(pg,"!ses.playing && ses.pos===0")
        key(pg,'hfPlay')
        wait_for_session(pg,"ses.playing")
        inspect(pg,"se.closeSession();store.flush()")
        log=pg.evaluate('soundLog')
        assert not log.get('elements'),log
        assert not log['keys'] and all(t.strip() for t in log['utterances']),log
        assert log['types']==['ambient'] and set(log['contexts'])=={'ambient'},log
        after=playing(after)
        pg.reload(wait_until='domcontentloaded')
        pg.locator('#tabs [data-act=tab]').first.wait_for()
        assert inspect(pg,"return S.musicMode")
        tab(pg,'set')
        assert pg.evaluate("!soundLog.contexts.length && !soundLog.utterances.length")
        playing()
        # Hands-free leaves the other app's headset controls alone by
        # default, even with Music mode off and automatic speech enabled.
        inspect(pg,'''Object.assign(S,{musicMode:false,native:true,sfx:true,hfFront:10,dir:'ru'});
          se.startSession('auto',d.byL[18].slice(0,2))''')
        wait_for_session(pg,'!ses.ownsMedia && ses.playing')
        until(pg,"soundLog.played>0")
        assert pg.evaluate("!soundLog.keys.length && !soundLog.elements && !soundLog.utterances.length")
        playing()
        # A missing download should pause on the unheard word. The Play
        # button retries it without using the device voice or media player.
        played=pg.evaluate("soundLog.played")
        inspect(pg,'''se.closeSession();
          const realFetch=window.fetch;
          window.fetch=(input,...args)=>{
            if (String(input).includes('audio/')) {
              window.fetch=realFetch;
              return Promise.resolve(new Response(null,{status:503}));
            }
            return realFetch(input,...args);
          };
          se.startSession('auto',d.byL[19].slice(0,2))''')
        wait_for_session(pg,"!ses.playing && !ses.ownsMedia && ses.pos===0")
        assert pg.evaluate("!soundLog.keys.length && !soundLog.elements && !soundLog.utterances.length")
        key(pg,'hfPlay')
        wait_for_session(pg,"ses.playing && ses.pos===0")
        until(pg,"soundLog.played>"+str(played))
        playing()
        # When explicitly enabled, controls are released on every hide.
        inspect(pg,'''se.closeSession();Object.assign(S,{hfControls:true,native:false,sfx:false});
          se.startSession('auto',d.byL[18].slice(0,2))''')
        wait_for_session(pg,'ses.ownsMedia && ses.playing')
        for already_paused in [False,True]:
            if already_paused:
                key(pg,'hfPlay')
                wait_for_session(pg,'!ses.playing')
            assert pg.evaluate('''()=>{
                const play=remoteKeys.play;
                if (typeof play!=='function' || typeof remoteKeys.nexttrack!=='function') return false;
                for (const hidden of [true,false]) {
                    Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
                    document.dispatchEvent(new Event('visibilitychange'));
                }
                play();
                return playState==='none' && Object.values(remoteKeys).every(f=>f===null);
            }''')
            assert inspect(pg,'return !ses.playing && !ses.ownsMedia && ses.pos===0')
            key(pg,'hfPlay')
            wait_for_session(pg,'ses.playing && ses.ownsMedia')
        inspect(pg,'se.closeSession();S.sfx=true')
        assert pg.evaluate("playState==='none' && Object.values(remoteKeys).every(f=>f===null)")
        # With no usable Audio Session API, use plain Web Audio. Do
        # not turn on Music mode behind the learner's back.
        inspect(pg,"sessionStorage.setItem('ignoreAmbient','1');delete S.musicMode;store.save();store.flush()")
        pg.reload(wait_until='domcontentloaded')
        pg.locator('#tabs [data-act=tab]').first.wait_for()
        tab(pg,'set')
        assert inspect(pg,"S.native=true;return !S.musicMode && S.sfx")
        assert inspect(pg,'''const a=await import('./js/audio.js');a.sfx('good');
          return await a.speak('дублёнка',{force:true})''')
        assert pg.evaluate('''soundLog.tones && soundLog.played && !soundLog.utterances.length &&
          !soundLog.elements && !soundLog.keys.length && soundLog.types.every(t=>['ambient','transient'].includes(t))''')
        playing(after)
        other.close()
        return 'Default speech and effects alongside a playing stream, optional quiet mode, headset opt-in and interruptions'


def launch_rotation(browser, url):
    with profile(browser,url) as pg:
        def current(expected):
            until(pg, f"""window.__rcBoot===2 && document.documentElement.dataset.theme==='{expected}' &&
                  document.querySelector('#bgimg').style.backgroundImage.includes('{expected}/bg.webp')""")
            assert inspect(pg,"return S.theme") == expected

        def resume():
            pg.evaluate("""() => {
              for (const hidden of [true,false,false]) {
                Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
                document.dispatchEvent(new Event('visibilitychange'));
              }
            }""")

        key(pg,'themes')
        for theme in ['great-wave','abbey']:
            pg.locator('#gallery-search').fill('great wave' if theme=='great-wave' else theme)
            pg.locator(f'#gallery-wall [data-act=artFavorite][data-id={theme}]').click()
        pg.locator('select[data-k=themeRotate]').select_option('open')
        pg.locator('#gallery-wall [data-act=theme][data-id=abbey]').click()
        current('abbey')
        assert inspect(pg,"return S.themeRotate==='open' && S.themePickDay===util.dkey() && S.themeFavorites.length===2")
        for theme in ['great-wave','abbey','great-wave']:
            pg.reload(wait_until='domcontentloaded')
            current(theme)
        resume() # An ordinary browser tab going in and out of the background.
        current('great-wave')
        pg.evaluate("Object.defineProperty(navigator,'standalone',{configurable:true,value:true})")
        resume()
        current('abbey')
        key(pg,'themes')
        resume()
        current('great-wave')
        assert pg.locator('#gallery-wall [data-act=theme][data-id=great-wave]').get_attribute('aria-pressed')=='true'
        pg.locator('select[data-k=themeRotate]').select_option('daily')
        pg.locator('#gallery-search').fill('abbey')
        pg.locator('#gallery-wall [data-act=theme][data-id=abbey]').click()
        pg.reload(wait_until='domcontentloaded')
        current('abbey')
        inspect(pg,"S.themeRotate='open'; se.startSession('review',d.byL[18].slice(0,3))")
        pg.locator('#ses').wait_for()
        pg.evaluate("Object.defineProperty(navigator,'standalone',{configurable:true,value:true})")
        resume()
        current('abbey')
        return 'Manual favorite, repeated launches, ordinary tab, home-screen resume, gallery, daily hold and study session'


def sync_devices(browser,url):
    # All device exchange is in memory. Also block the external endpoint in
    # the test profile so even a regression in the mock cannot send a request.
    remote={'id':'abcdef1234567890','public':False,'files':{}}
    def connect(pg,remote):
        pg.route('https://api.github.com/**',lambda r:r.abort())
        pg.evaluate("""remote=>{
          window.remote=remote;
          const real=window.fetch;
          window.fetch=async(u,o)=>{
            if (!String(u).startsWith('https://api.github.com/gists')) return real(u,o);
            if (o.credentials!=='omit' || o.headers.Authorization!=='Bearer test-dummy') throw Error('Bad request');
            if (o.body) {
              const body=JSON.parse(o.body);
              if (o.method==='POST' && body.public!==false) throw Error('Not secret');
              await new Promise(resolve=>{ window.finishSync=resolve; });
              Object.assign(window.remote.files,body.files);
            }
            return new Response(JSON.stringify(window.remote),{status:200});
          };
        }""",remote)
        data_screen(pg)
        key(pg,'syncDevices')
        if remote['files']:
            pg.locator('#syncId').fill(remote['id'])
        else:
            pg.locator('#syncAgain').fill('temporary test phrase')
        pg.locator('#syncPass').fill('temporary test phrase')
        pg.locator('#syncToken').fill('test-dummy')
        pg.locator('#runSync').click()
        until(pg,"!!window.finishSync")
        assert pg.locator('#runSync').is_disabled()

    def finish(pg):
        pg.evaluate("window.finishSync()")
        until(pg,"document.querySelector('#syncResult')?.textContent.startsWith('Synced.')")
        assert pg.locator('#syncId').input_value()==remote['id']
        assert pg.locator('#syncPass').input_value()==pg.locator('#syncToken').input_value()==''
        assert pg.locator('#runSync').is_enabled()
        assert not inspect(pg,"return /temporary test phrase|test-dummy/.test(JSON.stringify([localStorage,await backup.fullState()]))")

    check="""const id=window.sampleWord;
        return [ST.cards[id].d,ST.cards[id].s,ST.cards[id].no,skills.evidence().cards[id].listen,
                skills.evidence().misses.filter(m=>m.id===id).length]"""
    with profile(browser,url) as a:
        word=inspect(a,"""S.src='or';await orr.orBoot();await orr.orSettled();
          const w=d.deckCards()[0];window.sampleWord=w.id;
          skills.track(w,'listen',false,{test:true,expected:w.en,context:'Class test'});
          srs.applySrs(w.id,1);
          srs.patchCard(w.id,{no:'private dictionary note'});
          store.flush();return w.id;""")
        expected=inspect(a,check)
        assert expected[-1]==1
        connect(a,remote)
        key(a,'closeSheet')
        key(a,'resetAll')
        assert not a.locator('#dgo').count()
        key(a,'syncDevices')
        assert a.locator('#runSync').is_disabled()
        finish(a)
        remote=a.evaluate('window.remote')
        assert remote['files'] and 'private dictionary note' not in str(remote)
    with profile(browser,url,6) as b:
        b.evaluate("id=>window.sampleWord=id",word)
        assert inspect(b,"return !d.CARDS[window.sampleWord]")
        connect(b,remote)
        finish(b)
        assert inspect(b,check)==expected
        b.reload(wait_until='domcontentloaded')
        b.locator('#tabs').wait_for()
        b.evaluate("id=>window.sampleWord=id",word)
        assert inspect(b,check)==expected
        assert inspect(b,"return S.src==='course' && S.cur===6 && !d.CARDS[window.sampleWord]")
        return 'Two profiles, paused upload, close and reopen, encrypted merge into unloaded Dictionary and reboot'


def personal_cards(browser,url):
    with profile(browser,url,1) as pg:
        tab(pg,'cards')
        act(pg,'addCard')
        key(pg,'addOne')
        assert inspect(pg,"return ST.custom.length")==0
        pg.locator('#acr').fill("снегохо'д")
        pg.locator('#acr').press('Enter')
        assert pg.evaluate("document.activeElement.id")=='ace'
        pg.locator('#ace').fill('snowmobile')
        pg.locator('#ace').press('Enter')
        assert inspect(pg,"return ST.custom[0].ru")=='снегохо́д'
        pg.locator('#acb').fill("снегохо'д = Snowmobile\nкато'к = rink\nкато'к = rink")
        key(pg,'addBulk')
        assert inspect(pg,"return ST.custom.length")==2
        act(pg,'addCard')
        f={'name':'winter.csv','mimeType':'text/csv','buffer':
           'Russian,English\nмороз,frost\nмороз,frost\nсосулька,icicle\n'.encode('cp1251')}
        pg.locator('#acf').set_input_files(f)
        pg.locator('[data-sact=importFile]').click()
        pg.locator('#acf').wait_for(state='detached')
        assert inspect(pg,"return ST.custom.map(x=>x.ru)")==['снегохо́д','като́к','мороз','сосулька']
        act(pg,'addCard')
        pg.locator('#acf').set_input_files(f)
        pg.locator('[data-sact=importFile]').click()
        pg.locator('[data-sact=importFile]:enabled').wait_for()
        assert inspect(pg,"return ST.custom.length")==4
        key(pg,'closeSheet')
        pg.locator('#brq').fill('snowmobile')
        pg.locator('#clist [data-act=card]').filter(has_text='snowmobile').first.click()
        act(pg,'cstar')
        pg.locator('#cnote').fill('Winter')
        pg.locator('#spc summary').last.click()
        act(pg,'cknown')
        assert inspect(pg,"return ST.cards[ST.custom[0].id].s")>0
        act(pg,'cedit')
        pg.locator('#ace').fill('snow machine')
        key(pg,'saveEdit')
        assert inspect(pg,"return ST.cards[ST.custom[0].id].s")>0
        act(pg,'cedit')
        pg.locator('#acr').fill('фуникулёр')
        pg.locator('#ace').fill('funicular')
        key(pg,'saveEdit')
        inspect(pg,'store.flush()')
        pg.reload(wait_until='domcontentloaded')
        tab(pg,'cards')
        assert inspect(pg,"const r=ST.cards[ST.custom[0].id];return [r.s,!!r.rs,!!r.st,r.no]")==[0,True,True,'Winter']
        pg.locator('#brq').fill('funicular')
        pg.locator('#clist [data-act=card]').filter(has_text='funicular').first.click()
        act(pg,'cdel')
        act(pg,'cedit')
        key(pg,'closeSheet')
        assert not pg.locator('[data-act=cdel]').get_attribute('data-armed')
        key(pg,'cdel')
        assert inspect(pg,'return ST.custom.length')==4
        pg.wait_for_timeout(640)
        key(pg,'cdel')
        assert inspect(pg,'return ST.custom.length')==3
        return 'Personal cards, form keys, repeat file/paste, schedule after reboot, safe deletion'

def news(browser,url):
    with profile(browser,url) as pg:
        def tap(action, text=None):
            target=pg.locator(f'[data-do="{action}"]:visible')
            if text:
                target=target.filter(has_text=text)
            target.first.click()
        def count(n):
            until(pg,f"document.querySelectorAll('#ns-list article').length==={n}")
        until(pg,"window.newsChecks.length===1")
        assert pg.evaluate("newsChecks[0]==='omit'")
        tab(pg,'news')
        count(4)
        assert pg.locator('#ns-list .ns-full').count()==1
        assert pg.locator('#ns-list .ns-link').count()==3
        order=pg.locator('#ns-order')
        order.select_option('oldest')
        assert pg.locator('.ns-open').first.locator('.ns-link').count()==1
        order.select_option('articles')
        assert pg.locator('.ns-open').first.locator('.ns-full').count()==1
        tap('mode','Headlines')
        count(3)
        tap('saved')
        count(0)
        tap('saved')
        tap('mode','All')
        pg.locator('#ns-source').select_option('bbc')
        count(3)
        pg.locator('#ns-query').fill('парК')
        count(1)
        pg.locator('#ns-query').fill('лампа')
        count(0)
        tap('reset')
        tap('topic','Science')
        count(1)
        tap('topic','All topics')
        tap('compare')
        assert 'телескоп' in pg.locator('.ns-pair').first.inner_text()
        tap('other')
        assert 'Headline only' in pg.locator('.ns-article').inner_text()
        tap('back')
        tap('unread')
        count(3)
        tap('unread')
        order.select_option('study')
        assert pg.locator('#ns-ranking').is_visible()
        tap('mode','Articles')
        count(1)
        tap('open')
        tap('save')
        until(pg,"document.querySelector('[data-do=save]').getAttribute('aria-pressed')==='true'")
        tap('language')
        assert 'received' in pg.locator('.ns-en').inner_text()
        tap('language')
        for mode in ('words','shadow','slow'):
            tap(mode)
            assert pg.locator(f'.ns-tools [data-do={mode}]').get_attribute('aria-pressed')=='true'
        tap('slow')
        tap('blind')
        assert not pg.locator('.ns-text').count()
        tap('next')
        assert '2 / 3' in pg.locator('#ns-audio').inner_text()
        tap('previous')
        tap('blind')
        tap('settings')
        tap('stress')
        tap('larger')
        tap('tint','New words')
        act(pg,'closeSheet')
        assert pg.locator('.ns-text.tint-new').evaluate("e=>getComputedStyle(e).fontSize")== '22px'
        pg.locator('[data-word="телескоп"]').first.click()
        assert 'telescope' in pg.locator('#spc').inner_text()
        tap('add')
        assert pg.locator('#acr').input_value()=="телеско'п"
        assert pg.locator('#ace').input_value()=='telescope'
        assert 'школьников' in pg.locator('#acx').input_value()
        act(pg,'addOne')
        assert inspect(pg,"return ST.custom.some(c=>c.en==='telescope' && c.ex.includes('школьников'))")
        key(pg,'closeSheet')
        pg.locator('.ns-meaning').wait_for()
        key(pg,'closeSheet')
        tap('quiz')
        for i in range(4):
            tap('answer')
            assert pg.locator('.ns-feedback').inner_text()
            tap('advance')
        assert 'of 4 correct' in pg.locator('.ns-article').inner_text()
        tap('back')
        tap('back')
        # New edition no longer includes the saved article.
        pg.evaluate("""edition.generated++; edition.stories.shift(); edition.words={};
            window.dispatchEvent(new Event('online'));""")
        until(pg,"newsChecks.length===2 && !document.querySelector('[data-do=refresh]').disabled")
        tap('saved')
        count(1)
        pg.add_init_script("""(() => {
          Object.defineProperty(navigator,'onLine',{configurable:true,value:false});
          window.spoken=[];
          Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class {constructor(t){this.text=t}}});
          Object.defineProperty(window,'speechSynthesis',{value:{
            getVoices:()=>[{lang:'ru-RU',localService:true,name:'Offline'}],addEventListener(){},cancel(){},
            speak(u){spoken.push(u.text);u.onstart?.();setTimeout(()=>u.onend?.(),80)}
          }});
        })()""")
        pg.reload(wait_until='domcontentloaded')
        tab(pg,'news')
        assert order.input_value()=='study'
        assert pg.locator('.ns-modes .on').inner_text()=='Articles'
        tap('saved')
        count(1)
        assert pg.evaluate('newsChecks.length===0')
        tap('open')
        tap('play')
        until(pg,'spoken.length===3')
        until(pg,"document.querySelector('#ns-audio [data-do=play]')")
        tap('previous')
        tap('previous')
        tap('words')
        tap('play')
        # A multi-word heading must advance into the body, then stop cleanly.
        until(pg,"spoken.includes('Школьники')")
        tap('stop')
        before=pg.evaluate("spoken.length")
        pg.wait_for_timeout(550)
        assert pg.evaluate("spoken.length")==before
        tap('words')
        pg.locator('[data-word="телескоп"]').first.click()
        assert 'telescope' in pg.locator('#spc').inner_text()
        act(pg,'closeSheet')
        tap('back')
        tap('save')
        count(0)
        tap('reset')
        count(3)
        pg.evaluate("""Object.defineProperty(navigator,'onLine',{value:true});
            edition.stories[0].url='javascript:alert(1)'""")
        tap('refresh')
        until(pg,"document.querySelector('#ns-status').textContent.includes('failed')")
        count(3)
        tap('settings')
        tap('auto')
        act(pg,'closeSheet')
        pg.evaluate("window.dispatchEvent(new Event('online'))")
        assert pg.evaluate("newsChecks.length===1")
        return 'Launch, offline articles, word cards, speech, practice, compare, reconnect and rollback'


def main():
    ap=ArgumentParser(description=__doc__)
    browser_args(ap)
    ap.add_argument('--only',nargs='*')
    args=ap.parse_args()
    root=Path(__file__).resolve().parents[2]
    cases=(
        news, word_vault,
        quick_actions, bulk_actions, card_scroll, search_pages, search_dictionary,
        midnight_exam, leave_plan, edit_pending_text,
        late_study, section_retry,
        handoff_recovery, cancel_recovery, reset_recovery, history_recovery,
        quota_recovery, practice_recovery, writer_lease,
        delayed_reference,
        spelling_retry,
        prior_sample,
        lesson_scopes,
        deck_tools, offline_fail, early_trial,
        today_buttons, coaching_buttons, lesson_buttons,
        phone_icon, settings_and_recovery,
        exam_plans, exam_menu, voice_guard, text_tools,
        read_passages, translate_tools, dictionary, drill_controls,
        model_controls, answers, find_course, card_list, personal_cards,
        sync_devices, recovery_buttons, paintings, launch_rotation, examples,
        setup, slow_start, reply_recovery, translation, guided_lesson, forward_mock,
        failed_recording, speech, music, voice_fallback, voice_pack, review,
        recorded_test, comparison,
    )
    if args.only and set(args.only)-{x.__name__ for x in cases}:
        ap.error('Unknown case')
    failed=0
    with locally(root) as url, sync_playwright() as pw:
        engine,options=engine_for(pw,args)
        browser=engine.launch(**options)
        print(browser.browser_type.name,browser.version,flush=True)
        try:
            for case in cases:
                if args.only and case.__name__ not in args.only: continue
                try:
                    print('PASS',case.__name__,case(browser,url),flush=True)
                except Exception:
                    traceback.print_exc()
                    print('FAIL',case.__name__,flush=True)
                    failed+=1
        finally:
            browser.close()
    return bool(failed)


if __name__=='__main__':
    sys.exit(main())
