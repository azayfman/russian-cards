"""Test settings and data flows without the host's clipboard or real device data."""
from pathlib import Path
from controls import control, settings_search, tap, view
from flows import inspect, profile, wait_for_session
from offline_browser import until


def mock_clipboard(pg):
    pg.evaluate("""()=>{
      window.copied=null;
      Object.defineProperty(navigator,'clipboard',{configurable:true,
        value:{writeText:async text=>{window.copied=text}}});
    }""")


def phone_icon(browser,url):
    with profile(browser,url) as pg:
        # Reach the iPhone-specific address and copy fallback without a
        # home-screen install or native share dialog.
        mock_clipboard(pg)
        pg.evaluate("""()=>{
          Object.defineProperty(navigator,'standalone',{value:true});
          Object.defineProperty(navigator,'userAgent',{value:'iPhone'});
          Object.defineProperty(navigator,'canShare',{value:()=>false});
        }""")
        view(pg,'set')
        settings_search(pg,'icon')
        tap(pg,'appIcon')
        tap(pg,'iconCopy')
        assert pg.evaluate("copied.includes(location.host)")
        pg.locator('#icfile').set_input_files(Path(__file__).resolve().parents[2]/'icon-512.png')
        tap(pg,'iconZoom','[data-d="1"]')
        tap(pg,'iconMove')
        tap(pg,'iconTurn')
        tap(pg,'iconSave')
        control(pg,'iconReset').wait_for()
        has_icon="return !!(await import('./js/appicon.js')).iconGet()"
        assert inspect(pg,has_icon)
        tap(pg,'iconReset')
        assert not inspect(pg,has_icon)
        tap(pg,'closeSheet')
        settings_search(pg,'deck as text')
        tap(pg,'exportDeck')
        tap(pg,'copyEx')
        assert pg.evaluate("copied.includes('\\t') && copied.includes('\\n')")
        return 'App icon input, zoom, position, turn, save, reset, address and standalone deck copy'


def settings_and_recovery(browser,url):
    with profile(browser,url) as pg:
        mock_clipboard(pg)
        pg.evaluate("localStorage.setItem('rc-errors',JSON.stringify([[Date.now(),'test error','local','test']]))")
        view(pg,'set')
        tap(pg,'errLog')
        tap(pg,'errCopy')
        assert pg.evaluate("copied.includes('test error')")
        tap(pg,'errClear')
        assert not pg.evaluate("localStorage.getItem('rc-errors')")
        inspect(pg,"S.sfx=true;S.musicMode=false")
        settings_search(pg,'play the sounds')
        tap(pg,'testSounds')
        assert 'Stop preview' in control(pg,'testSounds').inner_text()
        control(pg,'testSounds').press('Enter')
        assert 'Play the sounds' in control(pg,'testSounds').inner_text()
        settings_search(pg,'new cards')
        start=inspect(pg,'return S.newPerDay')
        tap(pg,'step','[data-k=newPerDay][data-d="1"]')
        assert inspect(pg,'return S.newPerDay')>start
        settings_search(pg,'daily reminder')
        tap(pg,'reminder')
        pg.locator('#remt').fill('16:35')
        with pg.expect_download() as event:
            tap(pg,'reminderGo')
        cal=event.value.path().read_text()
        assert 'T163500' in cal and 'RRULE:FREQ=DAILY' in cal
        settings_search(pg,'already know')
        tap(pg,'markBefore')
        settings_search(pg,'')
        tap(pg,'setSec','[data-i="7"]')
        tap(pg,'set','[data-k=labExPlays][data-v="1"]')
        assert inspect(pg,'return S.labExPlays===1')
        assert pg.locator('#secbody [data-k=labExPlays][data-v="1"]').get_attribute('aria-pressed')=='true'
        tap(pg,'closeSheet')
        pg.locator('[data-act=setSec]').filter(has_text='Offline and data').first.click()
        tap(pg,'resetDeck')
        tap(pg,'resetSet')
        tap(pg,'resetAll')
        tap(pg,'closeSheet')
        assert inspect(pg,'return S.newPerDay')>start
        pg.evaluate("window.dispatchEvent(new Event('rc-storage-full'))")
        with pg.expect_download() as exported:
            tap(pg,'exportNow')
        assert 'backup' in exported.value.suggested_filename
        return 'Settings search, error log, copy, calendar export, backup warning and canceled reset actions'


def prior_sample(browser,url):
    with profile(browser,url,20) as pg:
        before=inspect(pg,"""Object.assign(S,{practiceSrs:true,requeue:true,autoAdv:false,autoSpeak:false})
           ST.cards[d.byL[1][0].id]={su:1}
           return JSON.stringify(ST.cards)""")
        view(pg,'set')
        settings_search(pg,'earlier lessons')
        tap(pg,'priorCheck')
        wait_for_session(pg,"ses.opts.priorCheck && ses.cur")
        assert inspect(pg,"""return ses.q.length===5 && new Set(ses.q.map(c=>c.n)).size===5 &&
          ses.q.every(c=>c.n<Math.min(...d.REV(20)) && !ST.cards[c.id]?.su)""")
        for i in range(5):
            wait_for_session(pg,f'ses.pos==={i} && !ses.cur.done')
            target=inspect(pg,"return ses.cur.opts.indexOf(ses.cur.ans)")
            k=target if i else 1 if not target else 0
            control(pg,'pick',f'[data-i="{k}"]').press('Enter')
            control(pg,'cont').press('Enter')
        wait_for_session(pg,'ses.fin')
        assert '4 of 5 recognized' in pg.locator('#ses').inner_text()
        assert inspect(pg,"return JSON.stringify(ST.cards)")==before
        tap(pg,'again')
        wait_for_session(pg,'!!ses.cur && ses.opts.priorCheck && !ses.fin')
        inspect(pg,'se.closeSession(); S.cur=2')
        tap(pg,'priorCheck')
        wait_for_session(pg,'ses.opts.priorCheck && ses.cur')
        assert inspect(pg,"return ses.q.length===5 && ses.q.every(c=>c.n===1 && !ST.cards[c.id]?.su)")
        inspect(pg,'se.closeSession(); S.cur=1')
        tap(pg,'priorCheck')
        assert inspect(pg,"return !ses && Object.keys(ST.cards).length===1")
        return 'Short recognition sample across earlier lessons, L2 and L1, with no mass grades or rescheduling'
