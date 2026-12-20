"""Multi-step study controls through browser events on disposable course data."""
from controls import control, tap, view
from flows import inspect, profile, wait_for_session
from offline_browser import until


def quick_actions(browser,url):
    """Keep the enabled controls usable while entrance and exit animations run."""
    with profile(browser,url) as pg:
        pg.emulate_media(reduced_motion='no-preference')
        inspect(pg,"""Object.assign(S,{celeb:false,focusMode:false,reduceMotion:false,fxTransitions:true,
          autoSpeak:false,srs:true,undo:true,confirmQuit:false,typeInReview:false,introNew:false,revealFirst:false});
          (await import('./js/ui.js')).applySettings()""")
        # A delayed Course scroll must not move another tab. Remember both
        # positions when quickly changing between populated and hidden views.
        view(pg,'cards')
        cards=pg.locator('#v-cards')
        cards.wait_for()
        pg.evaluate('window.scrollTo(0,450)')
        y=pg.evaluate('window.scrollY')
        assert y>100
        pg.evaluate("""()=>{for(const k of ['course','cards']){
            document.querySelector('#tabs [data-v='+k+']').click();
        }}""")
        pg.wait_for_timeout(300)
        assert abs(pg.evaluate('window.scrollY')-y)<=2
        view(pg,'course')
        until(pg,"window.scrollY>100")
        view(pg,'home')
        tap(pg,'todayLen')
        # A closing drawer keeps its backdrop but cannot consume a second
        # action. Reopening right away must cancel the outgoing timer.
        assert pg.evaluate("""async()=>{
          const ui=await import('./js/ui.js');
          const drawer=document.querySelector('#sp');
          ui.closeSheet();
          await Promise.resolve();
          if(ui.sheetOpen() || !drawer.inert || getComputedStyle(drawer).pointerEvents!=='none')return false;
          document.querySelector('[data-act=todayLen]').click();
          return ui.sheetOpen() && !drawer.inert;
        }""")
        pg.wait_for_timeout(300)
        control(pg,'todayScope','[data-k=lesson]').wait_for()
        pg.keyboard.press('Escape')
        pg.locator('#sheet').wait_for(state='hidden')
        inspect(pg,"se.startSession('review',d.byL[18].slice(0,3))")
        grade=pg.locator('#sfoot [data-g="3"]')
        back=pg.locator('#sfoot [data-act=undo]')
        # Dispatch in one task to get inside the exit delay on a busy CI worker.
        assert pg.evaluate("""()=>{
          const good=document.querySelector('#sfoot [data-g="3"]');
          good.click();good.click();
          const back=document.querySelector('#sfoot [data-act=undo]');
          if(back.disabled)return false;
          back.click();
          return true;
        }""")
        pg.wait_for_timeout(300)
        assert inspect(pg,"return !ses.busy && !ses.pos && !ses.right && !ses.hist.length && !ST.cards[ses.q[0].id]?.s")
        grade.tap()
        wait_for_session(pg,'ses.pos===1 && ses.right===1 && !ses.busy')
        assert back.is_enabled()
        assert inspect(pg,"""document.querySelector('#sfoot [data-g="3"]').click();
           document.querySelector('#ses [data-act=quit]').click();
           return ses.fin && !ses.busy && ses.right===2""")
        back.press('Enter')
        wait_for_session(pg,'!ses.busy && !ses.fin && ses.pos===1 && ses.right===1 && ses.hist.length===1')
        assert inspect(pg,"return !!ST.cards[ses.q[0].id]?.s && !ST.cards[ses.q[1].id]?.s")
        return 'Fast tab changes, immediate panel reopen, double grade, instant Undo and Back from early summary'


def today_buttons(browser,url):
    with profile(browser,url) as pg:
        inspect(pg,"S.newPerDay=1;S.autoSpeak=false")
        tap(pg,'todayLen')
        tap(pg,'todayScope','[data-k=lesson]')
        tap(pg,'todayMin','[data-v="10"]')
        tap(pg,'orders')
        tap(pg,'todayGo')
        wait_for_session(pg,"ses.mode==='review' && ses.q.length===1")
        control(pg,'flip').press('Enter')
        tap(pg,'grade','[data-g="3"]')
        wait_for_session(pg,'ses.fin')
        # Force the end-of-time choice. An on-time next step would continue.
        inspect(pg,"""META.td.notified=1; S.celeb=true;
            (await import('./js/game.js')).celebQ.push({goal:1})""")
        tap(pg,'~nextStep')
        tap(pg,'closeModal')
        tap(pg,'todayStop')
        inspect(pg,'S.celeb=false')
        assert inspect(pg,'return META.td.steps[0].done')
        start=control(pg,'todayNew')
        start.dblclick(delay=30)
        assert inspect(pg,'return !!META.td')
        # A scheduled review comes due while the remaining steps are skipped.
        inspect(pg,"""const id=d.byL[18][0].id;srs.applySrs(id,3);ST.cards[id].s=2;
            ST.cards[id].d=Date.now()-1000;store.save('both')""")
        for _ in range(12):
            if not control(pg,'todaySkip').count():
                break
            control(pg,'todaySkip').press('Enter')
        assert 'Plan paused' in pg.locator('#modal').inner_text()
        tap(pg,'closeModal')
        assert not inspect(pg,'return !!META.quests[META.td.d].done.today')
        assert inspect(pg,'return store.saneToday(META.td).steps.some(x=>x.skipped)')
        tap(pg,'todayAgain')
        wait_for_session(pg,"ses.mode==='review'")
        inspect(pg,'se.closeSession()')
        tap(pg,'orders')
        tap(pg,'todayGo')
        until(pg,"window.document.querySelector('.tday') && ['#lab','#ses','#trs','#sheet'].some(s=>{const e=document.querySelector(s);return e&&!e.hidden})")
        assert inspect(pg,'return META.td.steps[0].done && META.td.steps.some(s=>!s.done) && !META.td.steps.some(s=>s.skipped)')
        pg.reload()
        control(pg,'todayGo').wait_for()
        inspect(pg,"""S.homeToday=false;
          for (const c of Object.values(ST.cards)) c.d=Date.now()+86400000;
          store.logDay().nw=S.newPerDay;store.logDay().onw=0;""")
        view(pg,'set')
        view(pg,'home')
        tap(pg,'moreNew')
        wait_for_session(pg,'ses.q.length>0')
        inspect(pg,"se.closeSession();store.logDay().onw=S.newPerDay")
        tap(pg,'deck')
        tap(pg,'orSrc','[data-v=or]')
        tap(pg,'orMoreNew')
        wait_for_session(pg,"ses.q.length>0 && ses.q[0].id.startsWith('o:')")
        return 'Plan length and scope, time limit, safe restart, skip, due again and independent new card limits'


def coaching_buttons(browser,url):
    with profile(browser,url) as pg:
        inspect(pg,"""const a=d.byL[18][1], b=d.byL[18][3];store.logDay().n=3;
          for(let i=0;i<3;i++) skills.track(a,'write',false,{topic:'stress',other:b,you:b.ru,expected:a.ru});
          srs.applySrs(a.id,1);ST.cards[a.id].l=3;ST.cards[a.id].le=1;store.save('both');""")
        view(pg,'stats')
        tap(pg,'~stDay')
        tap(pg,'notebook')
        tap(pg,'confusions')
        tap(pg,'pairForget')
        assert inspect(pg,'return Object.keys(META.evidence.pairs).length')==0
        tap(pg,'pairRound')
        wait_for_session(pg,"ses.mode==='contrast'")
        inspect(pg,"se.closeSession()")
        control(pg,'notebook').press('Enter')
        tap(pg,'practiceTopic')
        wait_for_session(pg,"ses.mode==='stress'")
        inspect(pg,"se.closeSession()")
        tap(pg,'~stHard')
        wait_for_session(pg,"ses.q.length>0")
        inspect(pg,"se.closeSession()")
        view(pg,'cards')
        card_id=inspect(pg,"return d.byL[18][1].id")
        tap(pg,'card',f'[data-id="{card_id}"]')
        pg.locator('#spc summary').last.click()
        tap(pg,'~cunleech')
        assert not inspect(pg,"return ST.cards[d.byL[18][1].id].le")
        return 'Activity, mistake notebook, personal mix-up, pair practice, weak topic and difficult cards'


def lesson_buttons(browser,url):
    with profile(browser,url) as pg:
        view(pg,'course')
        for button in ['lStudy','lMode','lTest']:
            tap(pg,'lessonHub','[data-n="18"]')
            tap(pg,button)
            wait_for_session(pg,"ses.q.length>0 && ses.q.every(c=>c.n===18)")
            inspect(pg,"se.closeSession()")
        view(pg,'home')
        tap(pg,'custom')
        tap(pg,'cstudy','[data-q=preview]')
        wait_for_session(pg,"ses.opts.noSrs")
        inspect(pg,"""se.closeSession();Object.assign(S,{testN:1,testListen:false,
          testRuEn:false,testEnRu:false,testTF:true,testMC:false});se.startSession('test',[d.byL[18][0]])""")
        tap(pg,'ttf')
        wait_for_session(pg,'ses.fin')
        tap(pg,'again')
        wait_for_session(pg,"ses.mode==='test' && !ses.fin")
        inspect(pg,"se.closeSession();S.testTF=false;S.testRuEn=true;se.startSession('test',[d.byL[18][0]])")
        pg.locator('#tin').fill('my own answer')
        control(pg,'check').press('Enter')
        wait_for_session(pg,'ses.fin')
        tap(pg,'~paperOk')
        assert inspect(pg,'return ses.right===1 && !ses.wrong')
        return 'Study, lesson practice, class test, preview, true or false and manual correction'


def bulk_actions(browser,url):
    with profile(browser,url) as pg:
        view(pg,'cards')
        query=pg.locator('#brq')
        query.fill('snowmobilerare')
        tap(pg,'brFilter')
        tap(pg,'brBulk')
        assert 'No matching cards' in pg.locator('#spc').inner_text()
        assert not pg.locator('#spc [data-act=bulk]').count()
        tap(pg,'brFilter')
        tap(pg,'closeSheet')
        query.fill('')
        tap(pg,'brFilter')
        pg.locator('#brL').select_option('all')
        pg.locator('#brT').select_option('f')
        tap(pg,'brBulk')
        assert 'first 200' in control(pg,'bulk','[data-b=study]').inner_text()
        assert not pg.locator('#spc [data-b=test],#spc [data-b=export]').count()
        tap(pg,'bulk','[data-b=study]')
        wait_for_session(pg,"ses.mode==='cards' && ses.total===200 && ses.q.every(c=>c.t==='f')")
        inspect(pg,'se.closeSession()')

        def menu(kind):
            tap(pg,'brFilter')
            pg.locator('#brL').select_option('18')
            pg.locator('#brT').select_option(kind)
            tap(pg,'brBulk')

        menu('c')
        assert not pg.locator('#spc [data-b=export]').count()
        tap(pg,'bulk','[data-b=test]')
        wait_for_session(pg,"ses.mode==='test' && ses.total>0 && ses.q.every(c=>c.t==='c')")
        inspect(pg,'se.closeSession()')
        menu('v')
        ids=inspect(pg,"return (await import('./js/browse.js')).brList().map(c=>c.id)")
        assert len(ids)>1
        with pg.expect_download() as event:
            tap(pg,'bulk','[data-b=export]')
        lines=event.value.path().read_text('utf-8').splitlines()
        assert len(lines)==len(ids) and all(x.count('\t')==1 for x in lines)
        menu('v')
        # Simulate list growth after the count was shown to the user.
        assert inspect(pg,"""const br=await import('./js/browse.js');
          br.BR.lesson='all';return br.brList().length""")>len(ids)
        tap(pg,'bulk','[data-b=star]')
        starred=inspect(pg,'return Object.keys(ST.cards).filter(k=>ST.cards[k].st)')
        assert set(starred)==set(ids)
        return 'Empty actions, forms and table limits, text export and exact scope after list growth'


def deck_tools(browser,url):
    with profile(browser,url,1) as pg:
        view(pg,'cards')
        tap(pg,'addCard')
        pg.locator('#acd').select_option('new')
        pg.locator('#acb').fill("ка'ток = winter rink\nснегохо'д = winter vehicle\nайсбе'рг = iceberg")
        pg.once('dialog',lambda d:d.accept('Cold'))
        tap(pg,'addBulk')
        assert inspect(pg,"return ST.custom.length===3 && ST.decks.length===1")
        deck=inspect(pg,'return ST.decks[0].id')
        attr=f'[data-n="{deck}"]'
        view(pg,'course')
        tap(pg,'lessonHub',attr)
        pg.once('dialog',lambda d:d.accept('Winter'))
        tap(pg,'~deckRen')
        assert inspect(pg,"return ST.decks[0].name")=='Winter'
        view(pg,'cards')
        pg.locator('#brq').fill('winter')
        tap(pg,'brFilter')
        pg.locator('#brL').select_option(str(deck))
        tap(pg,'brBulk')
        # The previous sheet's trigger can lie within 9 px of Delete.
        # Wait out the tap-through guard before testing the double tap.
        pg.wait_for_timeout(260)
        remove=control(pg,'~bulkDel','[data-n="2"]')
        remove.dblclick(delay=25)
        assert remove.get_attribute('data-armed')
        assert inspect(pg,'return ST.custom.length')==3
        # Changing the query while confirmation is armed must not delete
        # the additional card that has just become visible.
        assert inspect(pg,"""const br=await import('./js/browse.js');
          br.BR.q='';return br.brList().length""")==3
        pg.wait_for_timeout(670)
        tap(pg,'~bulkDel')
        assert inspect(pg,"return ST.custom.map(x=>x.en)")==['iceberg']
        view(pg,'course')
        tap(pg,'lessonHub',attr)
        # Held Enter must not confirm a deletion after the 600 ms delay.
        delete=control(pg,'~deckDel')
        delete.focus()
        pg.keyboard.down('Enter')
        pg.wait_for_timeout(680)
        pg.keyboard.down('Enter')
        pg.keyboard.up('Enter')
        assert inspect(pg,'return ST.custom.length===1 && ST.decks.length===1')
        delete.press('Enter')
        assert inspect(pg,f"""return !ST.decks.length && !ST.custom.length && ST.del.length===3 &&
           !S.lessons.includes({deck}) && S.lessons.includes(1) && d.byL[1].length>0""")
        pg.reload()
        control(pg,'todayGo').wait_for()
        assert inspect(pg,"return !ST.decks.length && !ST.custom.length")
        return 'Create and rename deck, filtered bulk delete, accidental double tap, deck deletion and reload'


def offline_fail(browser,url):
    with profile(browser,url) as pg:
        pg.add_init_script("""{
            const orig=window.fetch;
            window.fetch=async (u,o)=>{
              if(String(u).includes('data/course.json') && !sessionStorage.failed) {
                sessionStorage.failed='yes';
                return new Response('Temporary error',{status:503});
              }
              return orig(u,o);
            }
        }""")
        pg.reload()
        control(pg,'reboot').wait_for()
        assert 'load the cards' in pg.locator('#v-home').inner_text()
        with pg.expect_navigation(wait_until='domcontentloaded'):
            tap(pg,'reboot')
        control(pg,'todayGo').wait_for()
        assert inspect(pg,'return S.cur===18')
        return 'Recovery after the course failed to download without losing preferences'


def early_trial(browser,url):
    with profile(browser,url) as pg:
        view(pg,'stats')
        tap(pg,'trialOpen')
        tap(pg,'trialStart')
        pg.locator('#trialClock').wait_for()
        tap(pg,'trialPause')
        tap(pg,'trialEnd')
        assert not inspect(pg,'return !!META.trials[0].ended')
        pg.wait_for_timeout(650)
        tap(pg,'trialEnd')
        tap(pg,'trialPast')
        assert inspect(pg,'return !!META.trials[0].ended && !Object.keys(ST.cards).length')
        return 'End comparison early, retain history and keep course grades separate'


def lesson_scopes(browser,url):
    with profile(browser,url,20) as pg:
        group=inspect(pg,"return d.REV(20)")
        assert len(group)>1 and 1 not in group
        tap(pg,'deck')
        tap(pg,'dq','[data-q=now]')
        tap(pg,'closeSheet')
        view(pg,'course')
        tap(pg,'lessonHub','[data-n="1"]')
        tap(pg,'lCur')
        assert control(pg,'lCur').get_attribute('aria-pressed')=='true'
        assert inspect(pg,'return d.REV(20)')==group
        tap(pg,'closeSheet')
        tap(pg,'lessonHub','[data-n="20"]')
        tap(pg,'lCur')
        tap(pg,'lDeck')
        assert control(pg,'lDeck').get_attribute('aria-pressed')=='false'
        tap(pg,'closeSheet')
        view(pg,'home')
        inspect(pg,"Object.assign(S,{labScope:'pick',labL:[1,2],labSrc:'exam',labCur:1,trScope:'upto',todayScope:'mixed',trD:[1,2]})")
        tap(pg,'deck')
        assert 'exam ladder' in control(pg,'alignLessons').inner_text()
        tap(pg,'alignLessons')
        assert control(pg,'alignLessons').is_disabled()
        tap(pg,'closeSheet')
        pg.reload()
        control(pg,'deck').wait_for()
        assert inspect(pg,"return [S.cur,S.lessons,S.labScope,S.labCur,S.labSrc,S.trScope,S.todayScope,S.labL,S.trD]")==[20,group,'cur',0,'lesson','cur','lesson',[1,2],[1,2]]
        view(pg,'lab')
        control(pg,'trSetup').wait_for()
        tr=inspect(pg,"const t=(await import('./js/translate.js')).trTest; await t.index();return [t.scopeLessons(),t.pool().length]")
        assert tr[0]==group and tr[1]>0,tr
        assert f'{tr[1]} sentences · {2*tr[1]} prompts' in pg.locator('#v-lab').inner_text()
        return 'Review membership intact, deck, Texts, Translation and future plans aligned, filters preserved'


def spelling_retry(browser,url):
    with profile(browser,url,1) as pg:
        card="""const house=d.byL[1].find(c=>c.key==='дом' || c.ru==='дом');"""
        inspect(pg,card+"""Object.assign(S,{autoSpeak:false,autoAdv:false,typo:'en',typeDir:'ru',dir:'ru',
              introNew:false,typeInReview:true,kbd:false,practiceSrs:false});
              se.startSession('write',[house])""")
        pg.locator('#tin').fill('houes')
        control(pg,'check').press('Enter')
        assert 'Check the spelling' in pg.locator('#res').inner_text()
        assert inspect(pg,'return !ses.cur.done && !ses.hist.length && !Object.keys(skills.evidence().cards).length')
        pg.locator('#tin').fill('house')
        control(pg,'check').press('Enter')
        assert inspect(pg,'return ses.right===1 && ses.hist[0].trk[2].aided')
        inspect(pg,card+"se.closeSession();se.startSession('cards',[house])")
        pg.locator('#tin').fill('houes')
        control(pg,'typeCheck').press('Enter')
        assert 'Check the spelling' in pg.locator('#fcspell').inner_text()
        assert inspect(pg,'return !ses.flipped && !ses.typedRes')
        control(pg,'typeCheck').press('Enter')
        assert inspect(pg,'return ses.flipped && ses.typedRes.ok && ses.typedRes.spelling')
        tr="const t=(await import('./js/translate.js')).trTest;"
        inspect(pg,"se.closeSession();"+tr+"t.store().due['1r:zT5A']=[t.dn(),0]")
        view(pg,'lab')
        control(pg,'trGo','[data-due="1"]').press('Enter')
        pg.locator('#trin').fill('Is this a houes?')
        control(pg,'trCheck').press('Enter')
        assert 'Check the spelling' in pg.locator('#trfb').inner_text()
        assert inspect(pg,tr+"return !t.state().cur.done && !t.store().n['1r'] && t.store().due['1r:zT5A'][1]===0")
        pg.locator('#trin').fill('Is this a horse?')
        control(pg,'trCheck').press('Enter')
        assert inspect(pg,tr+"return t.state().cur.done && !t.state().cur.ok && t.store().n['1r'][1]===1")
        return 'Write, review and Translation retry before grading, a real-word substitution still rejected'


def delayed_reference(browser,url):
    with profile(browser,url,18) as pg:
        # Intercept the file in the window even when the worker holds a copy.
        pg.add_init_script("""(() => {
            const real = window.fetch;
            window.grammarRequests=0;
            let resolve;
            const gate = new Promise(r=>{resolve=r});
            window.releaseGrammar=resolve;
            window.fetch=async (path,o)=>{
                if (String(path).endsWith('data/grammar.json')) {
                    window.grammarRequests++;
                    if (window.grammarRequests===1) throw new Error('temporary failure');
                    await gate;
                }
                return real(path,o);
            };
        })()""")
        pg.reload(wait_until='domcontentloaded')
        view(pg,'course')
        tap(pg,'grammarIndex')
        until(pg,"window.grammarRequests===1")
        pg.locator('#toasts .toast').filter(has_text='Grammar unavailable').first.wait_for()
        assert not control(pg,'gref').count()
        tap(pg,'grammarIndex')
        until(pg,"window.grammarRequests===2")
        tap(pg,'lessonHub','[data-n="18"]')
        tap(pg,'closeSheet')
        tap(pg,'lessonHub','[data-n="109"]')
        pg.evaluate('window.releaseGrammar()')
        assert inspect(pg,"const g=await d.loadGrammar();return !!g.lessons[18] && !g.lessons[109]")
        assert pg.evaluate('window.grammarRequests')==2
        assert 'Thematic unit 9' in pg.locator('#spc .sph').inner_text()
        assert not pg.locator('#lh-gram').is_visible()
        tap(pg,'closeSheet')
        tap(pg,'lessonHub','[data-n="18"]')
        tap(pg,'grammar')
        assert pg.locator('#spc .gr').inner_text()
        pg.keyboard.press('Escape')
        tap(pg,'phrases')
        assert 'written for this app' in pg.locator('#spc .note').first.inner_text()
        return 'Lost grammar download, retry, one shared request and rapid lesson switching'


def late_study(browser,url):
    for button,path,screen in [
        ('examPrep','data/grammar.json','stats'),
        ('labGo','data/lab/s18.json','lab'),
        ('trGo','data/tr/t18.json','lab')
    ]:
        with profile(browser,url) as pg:
            pg.evaluate("""path=>{
              const gate=new Promise(res=>window.resume=res),read=window.fetch;
              window.requests=0;
              window.fetch=async(u,o)=>{
                if(String(u).endsWith(path)){
                  window.requests++; await gate;
                  const response=await read(u,o);
                  const json=response.json.bind(response);
                  response.json=async()=>{
                    const result=await json();
                    window.received=true;
                    return result;
                  };
                  return response;
                }
                return read(u,o);
              };
            }""",path)
            view(pg,screen)
            attrs='[data-m=fill]' if button=='labGo' else ''
            control(pg,button,attrs).press('Enter')
            until(pg,'!!window.requests')
            pg.locator('#toasts .loading').wait_for()
            # Leave and return before the slow request completes. An old
            # result must stay canceled even if its source is visible again.
            control(pg,'tab','[data-v=cards]').press('Enter')
            assert not pg.locator('#toasts .loading').count()
            control(pg,'tab',f'[data-v={screen}]').press('Enter')
            control(pg,button,attrs).press('Enter')
            control(pg,'tab','[data-v=course]').press('Enter')
            pg.evaluate('window.resume()')
            until(pg,'!!window.received')
            pg.wait_for_timeout(140)
            assert pg.evaluate('window.requests')==1
            assert pg.locator('#v-course').is_visible()
            assert pg.locator('#sheet:visible,#lab:visible,#trs:visible,#ses:visible').count()==0
            assert inspect(pg,"return !lab.labBusy() && !(await import('./js/translate.js')).trBusy() && !ses")
            view(pg,screen)
            control(pg,button,attrs).press('Enter')
            pg.locator({'examPrep':'#prepLesson','labGo':'#lab','trGo':'#trs'}[button]).wait_for()
            assert pg.evaluate('window.requests')==1
    return 'Slow Exam prep, Texts and Translation requests, rapid tab changes, shared downloads and reopening'


def section_retry(browser,url):
    with profile(browser,url) as pg:
        pg.add_init_script("""(()=>{
            const read=window.fetch;
            window.broken={lab:true,tr:true};
            window.indexReads={lab:0,tr:0};
            window.fetch=async(u,o)=>{
              const k=['lab','tr'].find(k=>String(u).endsWith('data/'+k+'/index.json'));
              if(k) {
                window.indexReads[k]++;
                if (window.broken[k]) return new Response('Unavailable',{status:503});
              }
              return read(u,o);
            };
        })()""")
        pg.reload(wait_until='domcontentloaded')
        control(pg,'todayGo').wait_for()
        view(pg,'lab')
        control(pg,'labRetry').wait_for()
        assert not control(pg,'labGo').count()
        pg.evaluate('broken.lab=false')
        tap(pg,'labRetry')
        control(pg,'labGo','[data-m=fill]').wait_for()
        control(pg,'trRetry').wait_for()
        pg.evaluate('broken.tr=false')
        tap(pg,'trRetry')
        control(pg,'trGo').wait_for()
        assert not control(pg,'labRetry').count() and not control(pg,'trRetry').count()
        assert inspect(pg,'return S.cur===18 && !!lab.labTest.ix()?.ok')
        assert pg.evaluate('indexReads.tr')==2
        return 'Retry Texts and Translation after unavailable indexes, restoring the same lesson without a reload'


def leave_plan(browser,url):
    with profile(browser,url) as pg:
        inspect(pg,'S.newPerDay=1;S.autoSpeak=false')
        tap(pg,'todayLen')
        tap(pg,'todayScope','[data-k=lesson]')
        tap(pg,'todayMin','[data-v="10"]')
        tap(pg,'todayGo')
        wait_for_session(pg,"ses.mode==='review' && ses.q.length===1")
        control(pg,'flip').press('Enter')
        tap(pg,'grade','[data-g="3"]')
        wait_for_session(pg,'ses.fin')
        control(pg,'~nextStep').press('Enter')
        control(pg,'tab','[data-v=cards]').press('Enter')
        pg.wait_for_timeout(700)
        assert inspect(pg,'return META.td.steps[0].done && !ses && !lab.labBusy()')
        assert not pg.locator('#modal:visible,#trs:visible,#sheet:visible').count()
        view(pg,'home')
        control(pg,'todayGo').press('Enter')
        pg.locator('#lab:visible,#ses:visible,#trs:visible,#sheet:visible').first.wait_for()
        return 'Leave Today during the step transition and return with the same progress'


def edit_pending_text(browser,url):
    with profile(browser,url) as pg:
        pg.evaluate("""()=>{
          const gate=new Promise(res=>window.resume=res),read=window.fetch;
          window.fetch=async(u,o)=>{
            if(String(u).endsWith('data/dict.json')){
              window.loading=true;
              await gate;
            }
            return read(u,o);
          };
        }""")
        inspect(pg,"S.localVoiceOnly=false")
        view(pg,'lab')
        tap(pg,'labOwn')
        draft=pg.locator('#ownt')
        draft.fill('Вчера они были в магазине.')
        pg.locator('#ownRemote').check()
        pg.locator('#ownKeep').check()
        control(pg,'labOwnGo').press('Enter')
        until(pg,'!!window.loading')
        draft.fill('Сегодня мы идём в парк.')
        pg.locator('#ownRemote').uncheck()
        pg.locator('#ownKeep').uncheck()
        pg.evaluate('window.resume()')
        inspect(pg,'await d.loadDict()')
        pg.wait_for_timeout(90)
        assert not pg.evaluate("localStorage.getItem('rc3o')")
        assert draft.is_visible() and not pg.locator('#lab').is_visible()
        tap(pg,'labOwnGo')
        pg.locator('#lab').wait_for()
        assert 'парк' in pg.locator('#lab').inner_text()
        assert not pg.evaluate("localStorage.getItem('rc3o')")
        return 'Keep new text edits and revoked storage and voice permissions during a slow lookup'


def midnight_exam(browser,url):
    with profile(browser,url) as pg:
        pg.evaluate("""()=>{
            const now = new Date();
            now.setHours(0,15,0,0);
            Date.now=()=>now.getTime();
        }""")
        date=inspect(pg,"return util.calendarKey()")
        assert date!=inspect(pg,"return util.dkey()")
        view(pg,'course')
        tap(pg,'lessonHub','[data-n="18"]')
        assert pg.locator('#examdate').get_attribute('min')==date
        pg.locator('#examdate').fill(date)
        pg.locator('#examdate').dispatch_event('change')
        tap(pg,'examPrep')
        assert pg.locator('#prepDate').input_value()==date
        assert pg.locator('#prepDate').get_attribute('min')==date
        assert pg.locator('#prepWhen').inner_text()=='Test today'
        tap(pg,'closeSheet')
        view(pg,'home')
        assert 'Lesson 18 test today' in pg.locator('#v-home').inner_text()
        assert inspect(pg,'return coach.soonExam().days===0')
        return 'Class dates agree after midnight while study days and reviews continue until 4 a.m.'


def search_pages(browser,url):
    with profile(browser,url) as pg:
        pg.set_viewport_size({'width':320,'height':650})
        pg.evaluate("""()=>{
            const read=window.fetch;
            window.reconnect=false; window.loads={};
            window.fetch=async(path,opts)=>{
              if (path==='data/grammar.json' || path.startsWith('data/lab/')){
                loads[path]=(loads[path]||0)+1;
                if (!reconnect && ['data/grammar.json','data/lab/s18.json'].includes(path))
                  return new Response('offline',{status:503});
              }
              return read(path,opts);
            };
        }""")
        tap(pg,'globalSearch')
        field=pg.locator('#allSearch')
        field.fill('в')
        control(pg,'~sRetry').wait_for()
        assert 'Partial results' in pg.locator('#searchStatus').inner_text()
        assert not control(pg,'grammar').count()
        pg.evaluate('window.reconnect=true')
        control(pg,'~sRetry').press('Enter')
        control(pg,'grammar').wait_for()
        assert field.input_value()=='в'
        assert not control(pg,'~sRetry').count()
        assert pg.evaluate("""()=>{
          return loads['data/grammar.json']===2 && loads['data/lab/s18.json']===2 &&
            loads['data/lab/s17.json']===1;
        }""")
        group=pg.locator('[data-results=Examples]')
        rows=group.locator('.grp button')
        assert rows.count()==6
        total=int(group.locator('.mod').inner_text().split('·')[-1])
        assert total>1000
        control(pg,'~sgrp','[data-g=Examples]').press('Enter')
        assert rows.count()==36
        assert rows.nth(6).evaluate('e=>e===document.activeElement')
        assert pg.evaluate("document.querySelector('#sp').scrollWidth<=document.querySelector('#sp').clientWidth+1")
        first=rows.first.inner_text()
        tap(pg,'~sgrp','[data-g=Examples][data-page="2"]')
        assert rows.first.inner_text()!=first
        tap(pg,'~sgrp','[data-g=Examples][data-page="1"]')
        assert rows.first.inner_text()==first
        jump=group.locator('input')
        last=jump.get_attribute('max')
        jump.fill(str(int(last)+1))
        group.locator('[data-sact=sJump]').click()
        assert not jump.evaluate('e=>e.validity.valid')
        jump.fill(last)
        group.locator('[data-sact=sJump]').click()
        assert int(rows.last.get_attribute('data-i'))==total-1
        assert ' of '+str(total) in group.locator('.mod').text_content()
        rows.last.press('Enter')
        control(pg,'closeSheet').press('Enter')
        assert int(rows.last.get_attribute('data-i'))==total-1
        assert jump.input_value()==last
        jump.fill('2')
        jump.press('Enter')
        assert rows.first.get_attribute('data-i')=='36'
        tap(pg,'~sgrp','[data-g=Examples][data-page="0"]')
        assert rows.count()==6
        field.fill('врач')
        field.press('Enter')
        assert not group.locator('input').count()
        assert rows.count()==6 and field.input_value()=='врач'
        return 'Partial course search, retry only failed files, small batches, next, previous, last page, preview and new query'


def search_dictionary(browser,url):
    with profile(browser,url) as pg:
        tap(pg,'deck')
        tap(pg,'orSrc','[data-v=or]')
        control(pg,'orDeck').wait_for()
        tap(pg,'globalSearch')
        field=pg.locator('#allSearch')
        field.fill('а')
        group=pg.locator('[data-results=Dictionary]')
        group.wait_for()
        until(pg,"document.querySelector('#searchStatus').innerText && !document.querySelector('#searchStatus').innerText.includes('Checking')",30000)
        count=int(group.locator('.mod').inner_text().split('·')[-1])
        assert count>60 and count==inspect(pg,"return d.SRC.or.find('а').length")
        tap(pg,'~sgrp','[data-g=Dictionary]')
        tap(pg,'~sgrp','[data-g=Dictionary][data-page="2"]')
        card=group.locator('[data-act=card]').last
        assert card.get_attribute('data-id')==inspect(pg,"return d.SRC.or.find('а')[Math.min(71,"+str(count-1)+")].id")
        card.press('Enter')
        control(pg,'closeSheet').press('Enter')
        assert field.input_value()=='а' and group.locator('[data-act=card]').count()>0
        return 'All matching loaded Dictionary words can be opened from search, including results beyond 60'


def card_scroll(browser,url):
    """Read an overflowing answer without triggering a grade or a flip."""
    with profile(browser,url,1) as pg:
        view(pg,'set')
        pg.locator('[data-act=setSec]').filter(has_text='Studying').first.click()
        for mode in ['off','back','both']:
            b=control(pg,'set',f'[data-k=nounPictures][data-v={mode}]')
            b.tap()
            assert b.get_attribute('aria-pressed')=='true'
        pg.keyboard.press('Escape')
        pg.reload(wait_until='domcontentloaded')
        pg.locator('[data-act=todayGo]').first.wait_for()
        assert inspect(pg,"return S.nounPictures==='both'")
        pg.set_viewport_size({'width':667,'height':375})
        inspect(pg,"""Object.assign(S,{swipe:true,swipeVert:true,fourBtn:true,cardExtras:true,autoSpeak:false,
                    flipAnim:'flip',textSize:3,dir:'ru',showExample:true,celeb:false,sfx:false});
          (await import('./js/ui.js')).applySettings();
          const verb=d.CARDS['v:23:заниматься / заняться (+ Instr.)'];
          se.startSession('cards',[verb,d.CARDS['v:1:дом'],d.CARDS['v:1:стул']],{noSrs:true})""")
        card=pg.locator('#fc')
        back=card.locator('.back')
        card.press('Enter')
        wait_for_session(pg,'ses.flipped')
        # The profile requests reduced motion. Every descendant of the newly
        # visible face must be readable on the same turn, even in WebKit.
        assert card.evaluate("""e=>{
            const visible = side => getComputedStyle(e.querySelector('.'+side)).visibility==='visible';
            const answer = e.querySelector('.back .en');
            return visible('back') && !visible('front') && answer.innerText.trim().length>0 &&
                [e.querySelector('.inner'),answer,answer.closest('.back')].every(
                    node=>getComputedStyle(node).transitionProperty==='none');
        }""")
        assert back.evaluate("""b=>getComputedStyle(b).overflowY==='auto' && b.scrollHeight>b.clientHeight &&
            b.querySelector('.en').getBoundingClientRect().top>=b.getBoundingClientRect().top""")
        for k in ('ArrowDown','End','ArrowDown'):
            card.press(k)
        assert back.evaluate('b=>b.scrollTop>0 && Math.abs(b.scrollHeight-b.clientHeight-b.scrollTop)<2')
        assert inspect(pg,'return ses.flipped && !ses.right && !ses.wrong && !ses.busy')
        link=back.locator('.vlink').first
        link.wait_for()
        assert link.evaluate('''b=>{
            const rect=b.getBoundingClientRect(), face=b.closest('.back').getBoundingClientRect();
            return rect.top>=face.top && rect.bottom<=face.bottom;
        }''')
        card.press('Home')
        assert back.evaluate('b=>b.scrollTop===0')
        # A pointer gesture used for scrolling should also leave the answer alone.
        box=card.bounding_box()
        x,y=box['x']+box['width']/2,box['y']+box['height']-20
        pg.mouse.move(x,y)
        pg.mouse.down()
        pg.mouse.move(x,y-116,steps=7)
        pg.mouse.up()
        assert inspect(pg,'return ses.flipped && !ses.right && !ses.wrong && !ses.busy')
        tap(pg,'grade','[data-g="3"]')
        wait_for_session(pg,'ses.pos===1 && !ses.busy')
        assert pg.locator('#fc .front .noun-picture').count()==1
        card.press('Enter')
        wait_for_session(pg,'ses.flipped')
        assert back.locator('.noun-picture').count()==1
        assert back.evaluate('b=>b.scrollHeight>b.clientHeight')
        pg.set_viewport_size({'width':390,'height':844})
        until(pg,"document.querySelector('#fc .back.can-grade-vertically')!==null")
        # The same answer now fits. Vertical swipes can grade it again.
        box=card.bounding_box()
        x,y=box['x']+box['width']/2,box['y']+box['height']*.54
        pg.mouse.move(x,y)
        pg.mouse.down()
        pg.mouse.move(x,y-128,steps=7)
        pg.mouse.up()
        wait_for_session(pg,'ses.pos===2 && ses.right===2 && !ses.busy')
        # With system motion enabled, try the app override, then each turn
        # style in both directions. The visible side must also be interactive.
        pg.emulate_media(reduced_motion='no-preference')
        for turn in ('reduced','flip','fade','slide','none'):
            inspect(pg,"""Object.assign(S,{reduceMotion:%s,flipAnim:'%s'});
              (await import('./js/ui.js')).applySettings();se.showCur()""" % (
                  str(turn=='reduced').lower(),'flip' if turn=='reduced' else turn))
            expected='none' if turn=='reduced' else turn
            assert 'fx-'+expected in card.get_attribute('class')
            for side in ('back','front'):
                card.press('Enter')
                until(pg,"""(()=>{
                    const f=document.querySelector('#fc .%s');
                    return !f.inert && f.getAttribute('aria-hidden')==='false' &&
                        getComputedStyle(f).opacity==='1' && f.innerText.trim().length>0 &&
                        getComputedStyle(document.querySelector('#fc .face:not(.%s)')).visibility==='hidden';
                })()""" % (side,side))
        return 'Landscape scroll, keyboard, pictures, rotation, four-button swipes and all turn styles with reduced motion checks'
