"""Menu, mode and drill button checks. Run through journeys.py with --only.
All actions, including deletion and reset, use isolated throwaway profiles.
"""
from flows import inspect, profile, wait_for_session
from offline_browser import until


def control(pg,name,attrs=''):
    group = 'sact' if name.startswith('~') else 'act'
    return pg.locator(f'[data-{group}="{name.lstrip("~")}"]{attrs}:not([inert] *):visible').first


def tap(pg,name,attrs=''):
    control(pg,name,attrs).click()


def view(pg,name):
    tap(pg,'tab',f'[data-v="{name}"]')


def find_course(browser,url):
    with profile(browser,url) as pg:
        tap(pg,'wod')
        tap(pg,'globalSearch')
        search=pg.locator('#allSearch')
        search.fill('дом')
        tap(pg,'~sgrp','[data-g=Examples]')
        tap(pg,'~sprev')
        tap(pg,'closeSheet')
        assert search.input_value()=='дом'
        search.fill('Lesson 18')
        tap(pg,'~shub','[data-n="18"]')
        tap(pg,'phrases')
        tap(pg,'phShow')
        tap(pg,'phRow')
        assert pg.locator('#spc .open').count()
        tap(pg,'lSent','[data-m=build]')
        wait_for_session(pg,"ses.mode==='build'")
        tap(pg,'btl')
        tap(pg,'unbtl')
        assert not control(pg,'unbtl').count()
        inspect(pg,'se.closeSession()')
        view(pg,'course')
        tap(pg,'grammarIndex')
        tap(pg,'gref')
        tap(pg,'closeSheet')
        tap(pg,'grammar','[data-n="18"]')
        control(pg,'grammarIndex').wait_for()
        pg.keyboard.press('Escape')
        if control(pg,'closeSheet').count():
            tap(pg,'closeSheet')
        tap(pg,'lessonHub','[data-n="17"]')
        tap(pg,'lCur')
        assert inspect(pg,'return S.cur')==17
        tap(pg,'lDeck')
        assert not inspect(pg,'return S.lessons.includes(17)')
        tap(pg,'lDeck')
        assert inspect(pg,'return S.lessons.includes(17)')
        return 'Search, expand, preview and back, phrases, sentence building, grammar and current lesson'


def card_list(browser,url):
    with profile(browser,url) as pg:
        tap(pg,'deck')
        tap(pg,'dmod')
        assert inspect(pg,'return S.lessons.includes(1)')
        tap(pg,'lesson','[data-n="1"]')
        assert not inspect(pg,'return S.lessons.includes(1)')
        for state in ('true','false'):
            tap(pg,'dtype','[data-k=c]')
            assert control(pg,'dtype','[data-k=c]').get_attribute('aria-checked')==state
        for state in ('new','all'):
            tap(pg,'dstat',f'[data-v={state}]')
            assert control(pg,'dstat',f'[data-v={state}]').get_attribute('aria-pressed')=='true'
        tap(pg,'dq','[data-q=all]')
        tap(pg,'closeSheet')
        view(pg,'cards')
        tap(pg,'brMore')
        assert pg.locator('#clist [data-act=card]').count()>60
        tap(pg,'brFilter')
        tap(pg,'brSort','[data-v=az]')
        pg.locator('#brL').select_option('1')
        tap(pg,'closeSheet')
        assert 0<pg.locator('#clist [data-act=card]').count()<60
        tap(pg,'brClear')
        assert pg.locator('#clist [data-act=card]').count()==60
        # Complete a pending search between pointerdown and pointerup.
        # The tapped card must open before the filtered rows replace it.
        row=pg.locator('#clist [data-act=card]').first
        original=row.get_attribute('data-id')
        row.hover()
        pg.mouse.down()
        pg.locator('#brq').evaluate("""el=>{
            el.value='snowmobilerare';
            el.dispatchEvent(new Event('input',{bubbles:true}));
        }""")
        pg.wait_for_timeout(220)
        assert row.get_attribute('data-id')==original
        pg.mouse.up()
        assert control(pg,'cstar').get_attribute('data-id')==original
        tap(pg,'closeSheet')
        pg.locator('#clist [data-act=card]').first.wait_for(state='detached')
        pg.locator('#brq').fill('карта')
        pg.locator('#clist [data-act=card]').first.wait_for()
        tap(pg,'brFilter')
        tap(pg,'brBulk')
        tap(pg,'bulk','[data-b=star]')
        card=control(pg,'card')
        cid=card.get_attribute('data-id')
        card.click()
        def check():
            return pg.evaluate("async id => (await import('./js/store.js')).ST.cards[id]",cid)
        assert check()['st']
        tap(pg,'cflag')
        pg.locator('#spc summary').last.click()
        tap(pg,'csusp')
        assert check()['su']
        tap(pg,'cdue','[data-d="0"]')
        assert not check().get('su')
        tap(pg,'cknown')
        tap(pg,'~creset')
        pg.wait_for_timeout(660)
        tap(pg,'~creset')
        assert check()['s']==0 and check()['st'] and check()['fl']
        return 'Deck filters, larger list, sorting, bulk star, flag, suspension, due date and reset'


def drill_controls(browser,url):
    with profile(browser,url) as pg:
        inspect(pg,"Object.assign(S,{autoAdv:false,autoSpeak:false,practiceSrs:false})")
        def start(mode):
            inspect(pg,"if (ses) se.closeSession();await (await import('./js/drills.js')).prepDrill('"+mode+"');se.startSession('"+mode+"')")
            wait_for_session(pg,"ses.mode==='"+mode+"'")
        # The daily order used to leave its drawer over the session.
        inspect(pg,"META.quests[util.dkey()]={ids:[['drill',1],['today',1]],prog:{},done:{}};store.save();store.flush()")
        pg.reload(wait_until='domcontentloaded')
        tap(pg,'orders')
        assert control(pg,'todayGo').count()==1
        tap(pg,'trainers')
        tap(pg,'start','[data-m=stress]')
        tap(pg,'sy')
        control(pg,'cont').wait_for()
        start('spell')
        tap(pg,'tl')
        tap(pg,'untl')
        assert not control(pg,'untl').count()
        tap(pg,'skip')
        control(pg,'cont').wait_for()
        start('gender')
        tap(pg,'gpick')
        control(pg,'cont').wait_for()
        start('match')
        tap(pg,'mt','[data-i="0"]')
        tap(pg,'mt','[data-i="1"]')
        assert control(pg,'mt').count()
        start('blitz')
        tap(pg,'tf')
        wait_for_session(pg,'ses.right+ses.wrong===1')
        start('auto')
        tap(pg,'hfPlay')
        tap(pg,'hfNext')
        tap(pg,'hfPrev')
        wait_for_session(pg,"ses.mode==='auto' && ses.pos===0")
        start('learn')
        tap(pg,'~dunno')
        tap(pg,'cont')
        tap(pg,'pick')
        wait_for_session(pg,'ses.right+ses.wrong>=2')
        tap(pg,'sesMenu')
        tap(pg,'restart')
        wait_for_session(pg,'ses.right+ses.wrong===0')
        return 'Stress and letter tiles, undo, gender, matching, timed choices, hands-free navigation and restart'


def model_controls(browser,url):
    """The two model buttons are wired directly in the trainer."""
    with profile(browser,url,1) as pg:
        inspect(pg,"""Object.assign(S,{autoAdv:false,autoSpeak:false,celeb:false,sfx:false});
            se.startSession('scriptw',[d.CARDS['v:1:дом']],{noSrs:true})""")
        pg.locator('#swshow').tap()
        assert 'дом' in pg.locator('#swmodel').inner_text().lower()
        pg.locator('#swopts [data-act=pick]').filter(has_text='Matched').tap()
        wait_for_session(pg,'ses.right===1 && ses.selfCount===1')
        assert inspect(pg,"return !skills.evidence().cards['v:1:дом'] && !ST.cards['v:1:дом']")
        tap(pg,'cont')
        pg.locator('#sbody .sum').wait_for()
        assert 'Self-rated practice' in pg.locator('#sbody').inner_text()
        inspect(pg,'se.closeSession()')

        # Both plays should use the actual course audio. Ignore the short
        # sound effects and compare the decoded samples including the tail.
        pg.add_init_script("""(() => {
            window.dictationPlays=[];
            const proto=AudioBufferSourceNode.prototype, start=proto.start;
            proto.start=function(...args){
              if (this.buffer?.duration>.35) dictationPlays.push(this.buffer.getChannelData(0).slice());
              return start.apply(this,args);
            };
            Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[],cancel(){},addEventListener(){}}});
        })()""")
        pg.reload(wait_until='domcontentloaded')
        control(pg,'todayGo').wait_for()
        inspect(pg,"""Object.assign(S,{tts:true,localVoiceOnly:true,autoAdv:false,sfx:false,celeb:false});
            await(await import('./js/drills.js')).prepDrill('dictation');se.startSession('dictation')""")
        wait_for_session(pg,'ses.cur.heard')
        prompt=inspect(pg,'return ses.cur.say')
        pg.locator('#dtiles').tap()
        wait_for_session(pg,'ses.cur.build && ses.cur.heard')
        assert inspect(pg,'return ses.cur.say')==prompt
        order=inspect(pg,"""const {w,tiles}=ses.cur,used=[];
            return w.map(x=>{const i=tiles.findIndex((y,j)=>y===x&&!used.includes(j));used.push(i);return i})""")
        for i in order:
            pg.locator(f'#bank [data-act=btl][data-i="{i}"]').tap()
        tap(pg,'check')
        wait_for_session(pg,'ses.right===1')
        assert pg.evaluate("""()=>{
          const [a,b]=dictationPlays;
          return dictationPlays.length===2 && a.length===b.length && a.some(x=>Math.abs(x)>.01) &&
            a.every((x,i)=>x===b[i]);
        }"""),pg.evaluate("dictationPlays.map(a=>a.length)")
        return 'Cursive model and self-rating, dictation replay, Show the words and checked word order'


def answers(browser,url):
    with profile(browser,url) as pg:
        inspect(pg,"""Object.assign(S,{introNew:true,typeInReview:true,dir:'en',kbd:true,
                   autoSpeak:false,autoAdv:false});se.startSession('review',d.byL[18].slice(0,2))""")
        tap(pg,'introKnow')
        tap(pg,'introGo')
        tap(pg,'star')
        tap(pg,'kb')
        assert pg.locator('#tin').input_value()
        tap(pg,'typeCheck')
        tap(pg,'grade','[data-g="3"]')
        wait_for_session(pg,'ses.hist.length>=2')
        inspect(pg,"se.closeSession();se.startSession('write')")
        tap(pg,'hint')
        if not pg.locator('#tin').is_editable():
            tap(pg,'padDevice')
        pg.locator('#tin').fill('тест ответа')
        tap(pg,'check')
        tap(pg,'override')
        wait_for_session(pg,'ses.right===1 && !ses.wrong')
        tap(pg,'cont')
        tap(pg,'skip')
        tap(pg,'sesMenu')
        tap(pg,'endNow')
        wait_for_session(pg,'ses.fin')
        tap(pg,'redo')
        wait_for_session(pg,"!ses.fin && ses.q.length===1")
        return 'New card intro, built-in keyboard, star, type, spelling hint, self-correction and redo'


def dictionary(browser,url):
    with profile(browser,url) as pg:
        # Exercise a failed download and the actual Retry button without
        # disabling the whole app. No test depends on outside data.
        pg.evaluate("""() => {
          const real=window.fetch;
          window.fetch=(url,opts)=>window.noWords && String(url).endsWith('/or/w00.json')
            ? Promise.reject(Error('offline')) : real(url,opts);
          window.noWords=true;
        }""")
        tap(pg,'deck')
        tap(pg,'orSrc','[data-v=or]')
        control(pg,'orRetry').wait_for()
        pg.evaluate('window.noWords=false')
        tap(pg,'orRetry')
        tap(pg,'orWod')
        assert pg.locator('.wod .m').inner_text()!='Tap to see what it means'
        tap(pg,'orDeck')
        tap(pg,'orQuick','[data-q="1000"]')
        tap(pg,'orAllOf','[data-g=orCats]')
        tap(pg,'orTog','[data-g=orCats][data-v=noun]')
        tap(pg,'orSkip')
        tap(pg,'orQuick','[data-q="1000"]')
        tap(pg,'closeSheet')
        tap(pg,'homeTab','[data-v=drills]')
        tap(pg,'homeTab','[data-v=modes]')
        tap(pg,'focusMode')
        tap(pg,'focusMode')
        tap(pg,'custom')
        tap(pg,'orPreview')
        wait_for_session(pg,"ses.mode==='cards' && ses.q.every(c=>c.id.startsWith('o:'))")
        inspect(pg,'se.closeSession()')
        view(pg,'cards')
        tap(pg,'orSort','[data-v=az]')
        tap(pg,'orMore')
        assert pg.locator('#orlist [data-act=card]').count()>60
        pg.locator('#orq').fill('дом')
        # Change a search while the next chunk is outstanding. An obsolete
        # completion must not expand the scope of the next bulk operation.
        pg.evaluate("""()=>{
          const real=window.fetch;
          window.fetch=async (path,opts)=>{
            if (!window.pass && String(path).includes('/or/w01.json')) {
              await new Promise(resolve=>{ window.releaseWordLoad=resolve });
            }
            return real(path,opts);
          };
        }""")
        # Repeating this action after editing the search is intentional,
        # even at the very same coordinates within the double-tap guard.
        pg.evaluate("""()=>{
          const t = Date.now();
          window.realNow=Date.now;
          Date.now=()=>t;
        }""")
        tap(pg,'orAll')
        until(pg,"!!window.releaseWordLoad")
        pg.locator('#orq').fill('учитель')
        pg.evaluate("window.pass=true;window.releaseWordLoad()")
        until(pg,"!document.querySelector('#orcount').textContent.includes('loading')")
        assert pg.locator('#orScope').input_value()=='deck'
        pg.locator('#orq').fill('дом')
        tap(pg,'orAll')
        pg.evaluate('Date.now=window.realNow')
        until(pg,"document.querySelector('#orScope').value==='all'",30000)
        assert pg.locator('#orlist [data-act=card]').count()
        tap(pg,'orBulk')
        # A background search can update the visible list while the menu
        # is up. An already opened action still applies to the original list.
        pg.locator('#orq').evaluate('''el=>{el.value="snowmobilerare";el.dispatchEvent(new Event('input',{bubbles:true}))}''')
        until(pg,"document.querySelector('#orlist .empty') !== null")
        tap(pg,'orBulkDo','[data-b=star]')
        assert inspect(pg,"return Object.keys(ST.cards).some(k=>k.startsWith('o:') && ST.cards[k].st)")
        view(pg,'home')
        tap(pg,'orSrc','[data-v=course]')
        control(pg,'todayGo').wait_for()
        assert inspect(pg,"return S.src==='course' && !orr.orOn()")
        return 'Dictionary retry, switches, preview, sort, full search, bulk star and return to course'


def text_tools(browser,url):
    with profile(browser,url) as pg:
        view(pg,'lab')
        tap(pg,'labGuide')
        tap(pg,'closeSheet')
        tap(pg,'labScope')
        tap(pg,'set','[data-v=pick]')
        tap(pg,'labPickAll')
        tap(pg,'labPickL','[data-n="18"]')
        tap(pg,'set','[data-v=cur]')
        tap(pg,'closeSheet')
        tap(pg,'labTopics')
        control(pg,'labGo','[data-n="18"]').wait_for()
        tap(pg,'closeSheet')
        tap(pg,'labSet')
        tap(pg,'closeSheet')
        tap(pg,'labGo','[data-m=quick]:not([data-hear])')
        tap(pg,'labStress')
        # Roles are shuffled on screen. Check a near miss through the real controls.
        slot=inspect(pg,'return lab.labTest.ls().cur.order.indexOf(1)')
        tap(pg,'labStrike',f'[data-i="{(slot+1)%4}"]')
        tap(pg,'labPick',f'[data-i="{slot}"]')
        assert not pg.locator('#lch .rl').count()
        tap(pg,'labQCheck')
        assert 'Near miss' in pg.locator('#lch .you .r1').text_content()
        assert inspect(pg,'return lab.labTest.ls().score')==0
        tap(pg,'labEn')
        assert pg.locator('#len').is_visible()
        tap(pg,'labCont')
        tap(pg,'labMenu')
        tap(pg,'labEnd')
        tap(pg,'labMore')
        tap(pg,'labQuit')
        tap(pg,'labStats')
        tap(pg,'labWipe')
        tap(pg,'closeSheet')
        tap(pg,'labOwn')
        pg.locator('#ownt').fill('Сегодня на улице солнечно. Мы идём в парк.')
        tap(pg,'labOwnGo')
        tap(pg,'labPractice','[data-k=shadow]')
        tap(pg,'labPractice','[data-k=words]')
        tap(pg,'labPractice','[data-k=natural]')
        tap(pg,'labSpeed')
        tap(pg,'labPlay')
        assert 'солнечно' in pg.locator('#lbody').inner_text().replace('́','')
        tap(pg,'labQuit')
        tap(pg,'labHear')
        control(pg,'labRead').wait_for()
        tap(pg,'closeSheet')
        return 'Lesson selection, topic list, quick read, strikeout, English, second round and pasted text'


def read_passages(browser,url):
    with profile(browser,url) as pg:
        view(pg,'lab')
        tap(pg,'labPass')
        tap(pg,'labRead')
        state='const s=lab.labTest.ls();'
        for decision in ['labEnYes','labEnNo']:
            control(pg,'labSubmit').wait_for()
            tap(pg,'labJump')
            tap(pg,'labTop')
            assert control(pg,'labSubmit').is_disabled()
            slots=inspect(pg,state+'return s.ord.map((order,i)=>order.indexOf(i===0?1:0))')
            for q,slot in enumerate(slots):
                tap(pg,'labPick',f'[data-q="{q}"][data-i="{slot}"]')
            tap(pg,'labSubmit')
            tap(pg,decision)
            assert '1 near miss' in pg.locator('#lbody .pscore').text_content()
            assert pg.locator('#pq0 .you .why').text_content()==inspect(pg,state+'return s.P.q[0][2][1][1]')
            assert inspect(pg,state+'return s.en')==(decision=='labEnYes')
            tap(pg,'labEnTog')
            tap(pg,'labEv')
            assert pg.locator('#lbody .sn.ev').count()
            tap(pg,'labEvSay')
            if decision=='labEnYes':
                # Select a glossary word that has no course card yet.
                find=r"""const words=document.querySelectorAll('#lbody .gl .w[data-g]');
                  return Array.from(words).findIndex(w=>{
                    const base=/^([а-яё́ -]+): /i.exec(w.dataset.g)?.[1]||w.textContent;
                    return !lab.courseCard(base);
                  });"""
                index=inspect(pg,find)
                assert index>=0
                word=pg.locator('#lbody .gl .w[data-g]').nth(index)
                word.press('Enter')
                until(pg,"document.activeElement?.dataset.act==='labSave'")
                pg.keyboard.press('Escape')
                assert not pg.locator('#lgl').is_visible()
                assert word.evaluate('w=>w===document.activeElement')
                # A keyboard user can scroll away from the focused word before
                # activating it. Opening the glossary must bring it back.
                word.evaluate('''w=>{
                    const pane=document.querySelector('#lbody');
                    pane.scrollTop=pane.scrollHeight;
                }''')
                visible='w=>w.getBoundingClientRect().bottom>document.querySelector("#lbody").getBoundingClientRect().top'
                assert not word.evaluate(visible)
                pg.keyboard.press('Space')
                until(pg,"document.activeElement?.dataset.act==='labSave'")
                assert word.evaluate(visible)
                pg.keyboard.press('Escape')
                assert word.evaluate('w=>w===document.activeElement')
                word.click()
                tap(pg,'labSave')
                assert inspect(pg,'return ST.custom.length===1 && !!ST.custom[0].ex')
                tap(pg,'labRen')
                tap(pg,'labRenPick','[data-i="-1"]')
                pg.locator('#rent').fill('Review answer for comparison.')
                tap(pg,'labRenCheck')
                tap(pg,'labRenDone')
                tap(pg,'labNextPass')
        tap(pg,'labQuit')
        return 'Two passages, question jumps, evidence, comparison and both translation choices'


def translate_tools(browser,url):
    with profile(browser,url) as pg:
        view(pg,'lab')
        tap(pg,'trSetup')
        tap(pg,'trSet','[data-v=pick]')
        tap(pg,'trMod')
        tap(pg,'trLes','[data-n="18"]')
        tap(pg,'trSet','[data-v=cur]')
        tap(pg,'trDiff')
        tap(pg,'trDiff')
        tap(pg,'trSecs')
        tap(pg,'trSec')
        tap(pg,'trSecAll')
        tap(pg,'trSecL')
        if control(pg,'trSecAll').count():
            tap(pg,'trSecAll')
        tap(pg,'closeSheet')
        tap(pg,'trGo')
        pg.locator('#trin').fill('A deliberately different translation')
        tap(pg,'trCheck')
        tap(pg,'trOver')
        tap(pg,'trCont')
        tap(pg,'trSkip')
        tap(pg,'trSay')
        tap(pg,'trMenu')
        tap(pg,'trEnd')
        tap(pg,'trRedo')
        tap(pg,'trSkip')
        tap(pg,'trQuit')
        tap(pg,'trMore')
        tap(pg,'trQuit')
        tap(pg,'trSetup')
        tap(pg,'trOks')
        pg.evaluate("""()=>Object.defineProperty(navigator,'clipboard',{configurable:true,
          value:{writeText:async text=>{window.copied=text}}})""")
        control(pg,'trOkCopy').press('Enter')
        assert pg.evaluate("window.copied?.includes('deliberately different')")
        tap(pg,'trOkDel')
        assert not control(pg,'trOkDel').count()
        tap(pg,'closeSheet')
        tap(pg,'trWipe')
        tap(pg,'closeSheet')
        return 'Translation scope, levels, sections, self-correction, redo, new round and accepted answers'


def exam_menu(browser,url):
    with profile(browser,url) as pg:
        view(pg,'lab')
        tap(pg,'labExam')
        tap(pg,'labExGo')
        tap(pg,'labExMap')
        tap(pg,'labExJump','[data-i="1"]')
        assert inspect(pg,'return lab.labTest.ls().ex.pi')==1
        tap(pg,'labExPrev')
        assert inspect(pg,'return lab.labTest.ls().ex.pi')==0
        tap(pg,'labExNext')
        tap(pg,'labExMap')
        tap(pg,'labExFirst')
        assert inspect(pg,'return lab.labTest.ls().ex.pi')==0
        tap(pg,'labMenu')
        tap(pg,'labEnd')
        tap(pg,'labExam')
        drop=control(pg,'labExDrop')
        drop.dblclick(delay=30)
        assert control(pg,'labExGo','[data-resume]').count()
        pg.wait_for_timeout(650)
        drop.click()
        assert not control(pg,'labExGo','[data-resume]').count()
        return 'Practice exam map, previous page, first blank, pause and double-tap-safe discard'


def settings_search(pg,text):
    pg.locator('#setq').fill(text)


def voice_guard(browser,url):
    with profile(browser,url) as pg:
        # The simulated remote voice is ranked higher and explicitly saved.
        # Local-only speech must never reach it, even when no local voice exists.
        inspect(pg,"Object.assign(S,{voice:'Premium',tts:true,localVoiceOnly:true});store.save();store.flush()")
        pg.add_init_script("""window.utterances=[];window.calls=[];window.voices=[{lang:'ru-RU',name:'Premium',localService:false}];
        Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class{constructor(t){this.text=t}}});
        Object.defineProperty(window,'speechSynthesis',{value:{
          cancel(){},getVoices(){return voices},addEventListener(k,f){if(k==='voiceschanged')window.updated=f},
          speak(u){utterances.push(u.text);calls.push(u.voice?.name||'default');u.onstart?.();setTimeout(()=>u.onend?.(),40)}
        }});""")
        pg.reload(wait_until='domcontentloaded')
        view(pg,'set')
        settings_search(pg,'voice')
        tap(pg,'testVoice')
        assert pg.evaluate('calls')==[]
        pg.evaluate("voices.push({lang:'ru-RU',name:'Local',localService:true});updated()")
        tap(pg,'testVoice')
        until(pg,'calls.length>0')
        assert pg.evaluate('calls')==['Local']
        tap(pg,'audioCredits')
        assert 'CC BY' in pg.locator('#spc').inner_text()
        tap(pg,'closeSheet')
        view(pg,'lab')
        tap(pg,'labOwn')
        assert not pg.locator('#ownRemote').count()
        draft='Сегодня на улице солнечно. Мы идём в парк.'
        pg.locator('#ownt').fill(draft)
        tap(pg,'labOwnGo')
        tap(pg,'labPlay')
        control(pg,'labPlayBack',':enabled').press('Enter')
        tap(pg,'labQuit')
        assert not pg.evaluate("localStorage.getItem('rc3o')")
        assert inspect(pg,"return !lab.labTest.sp().list.length")
        assert pg.evaluate("calls.length>1 && calls.every(x=>x==='Local')")
        inspect(pg,"S.localVoiceOnly=false")
        pg.evaluate("calls=[];utterances=[];voices.splice(1);updated()")
        tap(pg,'labOwn')
        assert not pg.locator('#ownRemote').is_checked()
        pg.locator('#ownt').fill(draft)
        pg.locator('#ownKeep').check()
        tap(pg,'labOwnGo')
        tap(pg,'labPlay')
        assert 'No on-device' in pg.locator('#lplt').inner_text()
        # Turning off local-only must not submit any utterance, even a silent one.
        assert pg.evaluate("utterances.length===0")
        pg.evaluate("calls=[];utterances=[]")
        tap(pg,'labOwn')
        assert pg.locator('#ownt').input_value()==draft
        assert draft not in inspect(pg,"return JSON.stringify(await backup.fullState())")
        tap(pg,'labOwnClear')
        assert pg.locator('#ownt').input_value()==''
        assert not pg.evaluate("localStorage.getItem('rc3o')")
        pg.locator('#ownt').fill(draft)
        pg.locator('#ownRemote').check()
        tap(pg,'labOwnGo')
        tap(pg,'labPlay')
        until(pg,'calls.length>0')
        assert pg.evaluate("calls.every(x=>x==='Premium') && utterances[0].includes('Сегодня')")
        tap(pg,'labOwn')
        assert not pg.locator('#ownRemote').is_checked()
        assert pg.locator('#ownt').input_value()==''
        tap(pg,'closeSheet')
        pg.evaluate("calls=[];voices.push({lang:'ru-RU',name:'Local',localService:true});updated()")
        inspect(pg,"S.localVoiceOnly=true;S.native=false")
        inspect(pg,"""S.kbd=S.labDict=true;META.stages={'18:num24':[5,0,Date.now()]};
          return lab.LAB_ACT.labGo({dataset:{m:'fill',only:'yjYm',n:18,adaptive:1}})""")
        tap(pg,'labDictPlay')
        until(pg,"!document.querySelector('[data-act=labCheck]').disabled")
        tap(pg,'labKb','[data-k="а"]')
        assert pg.locator('#ltin').input_value()=='а'
        tap(pg,'labSkip')
        tap(pg,'labCont')
        tap(pg,'labRedo')
        tap(pg,'labQuit')
        inspect(pg,"""META.stages={'14:smotret':[3,0,Date.now()]};
          return lab.LAB_ACT.labGo({dataset:{m:'fill',only:'anpp',n:14,adaptive:1}})""")
        tap(pg,'labEmpty')
        assert inspect(pg,"return lab.labTest.ls().right===1")
        assert pg.evaluate("calls.length>1 && calls.every(x=>x==='Local')")
        return 'On-device and opt-in speech, pasted text privacy, dictation replay, keyboard and empty gap'


def exam_plans(browser,url):
    with profile(browser,url) as pg:
        inspect(pg,"""lab.labTest.lb().tag['18:num24']=[1,2];
          for (const c of d.examCards(18)) skills.track(c,'read',true);
          const c=d.examCards(18)[0];
          skills.track(c,'write',true,{self:true});skills.track(c,'write',true,{retry:true})""")
        view(pg,'stats')
        pg.locator('#v-stats .skill-record summary').press('Enter')
        report=pg.locator('#v-stats .skill-record').inner_text()
        assert '52/52 on first exposure' in report and '1 self-rated' in report and '1 retry' in report,report
        view(pg,'course')
        tap(pg,'lessonHub','[data-n="18"]')
        tap(pg,'examPrep')
        tap(pg,'grammar')
        control(pg,'grammarIndex').wait_for()
        tap(pg,'closeSheet')
        field=pg.locator('#prepDate')
        field.wait_for()
        assert pg.locator('#prepScore').inner_text()=='10%'
        assert 'Skill estimate 33%' in pg.locator('#prepParts').inner_text()
        future=inspect(pg,'return util.calendarKey(Date.now(),4)')
        field.fill(future)
        field.dispatch_event('change')
        assert 'Memory on test day' in pg.locator('#prepParts').inner_text()
        date=field.get_attribute('min')
        field.fill(date)
        field.dispatch_event('change')
        assert inspect(pg,'return S.exams[18] || null')==date, 'date ignored after returning from Grammar'
        tap(pg,'prepClear')
        assert 'Memory now' in pg.locator('#prepParts').inner_text()
        assert not inspect(pg,'return S.exams[18]')
        pg.locator('#prepLesson').select_option('109')
        tap(pg,'prepScope')
        control(pg,'prepScope','[aria-pressed=true]').wait_for()
        assert inspect(pg,'return S.examNews')
        tap(pg,'prepScope')
        control(pg,'prepScope','[aria-pressed=false]').wait_for()
        assert not inspect(pg,'return S.examNews')
        field.fill(date)
        field.dispatch_event('change')
        tap(pg,'closeSheet')
        view(pg,'home')
        assert 'Preparation estimate' in pg.locator('#v-home').inner_text()
        view(pg,'course')
        tap(pg,'lessonHub','[data-n="109"]')
        tap(pg,'examClear','[data-n="109"]')
        assert not inspect(pg,'return S.exams[109]')
        tap(pg,'examPrep')
        tap(pg,'prepRound','[data-m=learn]')
        wait_for_session(pg,"ses.mode==='cards' && ses.q.every(c=>c.n===109 && !c.news)")
        return 'Exam date after grammar reference, date removal, lesson switching, News toggle and plan scope'
