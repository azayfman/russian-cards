"""Real button and storage regression tests with isolated browser profiles.
Run python tools/test/flows.py --chrome /path/to/chromium, --webkit or --firefox.
Requires Python Playwright. Does not connect to anyone's account.
"""
from argparse import ArgumentParser
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os
import sys
import time
from playwright.sync_api import sync_playwright


def browser_args(parser,required=False):
    group=parser.add_mutually_exclusive_group(required=required)
    group.add_argument('--chrome',help='System Chrome or Chromium executable')
    group.add_argument('--webkit',action='store_true')
    group.add_argument('--firefox',action='store_true')


def engine_for(pw,args):
    if args.webkit:
        return pw.webkit,{}
    if args.firefox:
        return pw.firefox,{}
    return pw.chromium,{'executable_path':args.chrome or os.getenv('CHROME'),'args':['--mute-audio']}


def phone(engine,w,h):
    # Firefox supports touch and narrow viewports, but Playwright does
    # not provide its mobile viewport emulation flag for this engine.
    return {'viewport':{'width':w,'height':h},'has_touch':True,'is_mobile':engine.name!='firefox'}


def watch_actions(context):
    """Use a local feed and collect trusted activations for an optional full-run check.
    The trace contains action names, never fields, answers, or page content.
    """
    from news_fixture import local_news
    local_news(context)
    path = os.getenv('RC_ACTION_LOG')
    if not path:
        return
    prefix = 'rc-activation '
    def record(msg):
        if msg.type == 'debug' and msg.text.startswith(prefix):
            with open(path,'a',encoding='utf-8') as log:
                print(msg.text[len(prefix):],file=log)
    context.on('console',record)
    context.add_init_script("""(() => {
      const seen=new Set();
      // Listen just inside the document so the anti-double-tap guard
      // runs first, including when a translation handles its own events.
      window.addEventListener('DOMContentLoaded',()=>{
        document.body.addEventListener('click',e=>{
          if (!e.isTrusted) return;
          const b=e.target.closest('[data-act],[data-sact]');
          if (!b || b.matches(':disabled') || b.closest('[inert]')) return;
          const name=b.dataset.act?'ACT:'+b.dataset.act:'SACT:'+b.dataset.sact;
          if (!seen.has(name)) {
            seen.add(name);
            console.debug('rc-activation '+name);
          }
        },true);
      });
    })()""")


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send_head(self):
        p = Path(self.translate_path(self.path)).resolve()
        base = Path(self.directory).resolve()
        if not p.is_relative_to(base) or any(q.startswith('.') for q in p.relative_to(base).parts):
            return self.send_error(404)
        if p.is_dir() and p != base:
            return self.send_error(404)
        if p != base and p.suffix.lower() not in ('.html','.js','.json','.webmanifest','.css','.woff2','.mp3','.webp','.png','.svg','.jpg','.ico','.ttf','.wasm','.mjs','.onnx','.bin'):
            return self.send_error(404)
        return super().send_head()


class Server(ThreadingHTTPServer):
    request_queue_size = 128


@contextmanager
def locally(root):
    handler = partial(Handler, directory=str(root))
    with Server(('127.0.0.1', 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield 'http://127.0.0.1:' + str(server.server_port) + '/'
        finally:
            server.shutdown()
            thread.join()


def inspect(pg, script):
    """Run the reviewed app's own functions in the page."""
    return pg.evaluate("""async () => {
    const [d,store,lab,se,today,coach,srs,skills,backup,orr,util] =
      await Promise.all(['data','store','lab','session','today','coach','srs','learning',
                         'backup','orus','util'].map(x=>import('./js/'+x+'.js')));
    const {S,ST,META}=store;const ses=se.SES;
    """ + script + "}")


def act(pg, name):
    pg.locator(f'[data-act="{name}"]:visible').first.click()


def wait_for_session(pg, test):
    until = time.monotonic()+12
    while time.monotonic()<until:
        if inspect(pg, "return !!ses && !!("+test+");"):
            return
        pg.wait_for_timeout(90)
    raise RuntimeError("Session condition did not hold: "+test)


@contextmanager
def profile(browser, url, n=18, no_voice=False):
    context = browser.new_context(**phone(browser.browser_type,390,844),reduced_motion='reduce')
    context.set_default_timeout(15000)
    try:
        errors=[]
        watch_actions(context)
        context.on("weberror",lambda exc:errors.append(str(exc.error)))
        pg = context.new_page()
        if no_voice:
            pg.add_init_script("""Object.defineProperty(window,'speechSynthesis',{value:{}});Object.defineProperty(window.speechSynthesis,'getVoices',
             {value:()=>[{name:'English', lang:'en-US', localService:true}]});""")
        pg.goto(url,wait_until="domcontentloaded")
        pg.locator('#wcur').select_option(str(n))
        act(pg,'wgo')
        pg.locator('[data-act=todayGo]').first.wait_for()
        pg.wait_for_timeout(700)
        inspect(pg,"S.celeb=false; S.sfx=false")
        yield pg
        assert not errors, errors
    finally:
        context.close()


def lesson_one(browser, url):
    with profile(browser,url,1) as pg:
        picked=inspect(pg,'return (await lab.labToday()).pass')
        return not picked or picked['f']=='p1', 'Fresh L1 passage = '+str(picked)


def changed_number(browser, url):
    with profile(browser,url) as pg:
        inspect(pg,"""META.stages={'18:num24':[6,0,Date.now()]};
          return lab.LAB_ACT.labGo({dataset:{m:'fill',only:'yjYm',n:18,adaptive:1}})""")
        pg.locator('#ltin').fill('У Антона пять брата.')
        pg.wait_for_timeout(400)
        act(pg,'labCheck')
        pg.locator('#lres').wait_for()
        ok,tag=inspect(pg,"return [lab.labTest.ls().cur.ok,lab.labTest.lb().tag['18:num24']]")
        act(pg,'labOver')
        override=inspect(pg,"return lab.labTest.ls().right===1 && !lab.labTest.ls().wrong")
        return not ok and override, f'Changed number accepted = {ok}, tag totals = {tag}, manual correction = {override}'


def strict_meaning(browser,url):
    with profile(browser,url,6) as pg:
        inspect(pg,"""const c=d.byL[6].find(c=>c.ru.startsWith('всё'));
          Object.assign(S,{testN:1,testEnRu:false,testListen:false,testRuEn:true});
          se.startSession('test',[c],{lesson:6});""")
        pg.locator('#tin').fill('everybody')
        pg.wait_for_timeout(450)
        act(pg,'check')
        wait_for_session(pg,'ses.fin')
        ok=inspect(pg,'return ses.right')
        return ok==0, f'L6 всё translated as everybody received {ok}/1'


def silent_quiz(browser,url):
    with profile(browser,url,109,no_voice=True) as pg:
        pg.locator('#v-home button[data-act=start][data-m=test]').click()
        pg.locator('[data-mode=written]').wait_for()
        assert inspect(pg,'return ses.preflight && !ses.boxEnd')
        pg.locator('[data-mode=written]').click()
        for i in range(14):
            wait_for_session(pg, 'ses.pos === '+str(i)+' && ses.cur && !ses.cur.done')
            section,answer=inspect(pg,"return [ses.cur.sec,ses.cur.ans]")
            assert section!='listen'
            pg.locator('#tin').fill(answer)
            act(pg,'check')
        wait_for_session(pg,'ses.fin')
        pct,weak,total,written,skipped=inspect(pg,'return [META.lessonTests[109]?.last??null,coach.prepPlan(109).listen.length,ses.total,ses.right,ses.wrong]')
        assert 'listening unassessed' in pg.locator('#sbody').inner_text()
        return (pct,weak,total,written,skipped)==(100,0,14,14,0), f'Written only {written}/{total} · {pct}% · {weak} false listening weaknesses'


def interrupted_test(browser,url):
    with profile(browser,url) as pg:
        inspect(pg,"S.exams={18:util.calendarKey(Date.now(),1)};today.todayHooks.refresh()")
        pg.locator('[data-act=todayPick][aria-label*="class test" i]').click()
        pg.wait_for_timeout(400)
        act(pg,'todayGo')
        pg.locator('[data-mode=written]').click()
        pg.locator('#tin').wait_for()
        pg.wait_for_timeout(550)
        pg.locator('#tin').fill(inspect(pg,'return ses.cur.ans'))
        act(pg,'check')
        wait_for_session(pg,'ses.right + ses.wrong === 1')
        pg.wait_for_timeout(650)
        act(pg,'quit')
        pg.locator('[data-sact=quitNow]').click()
        wait_for_session(pg,'ses.fin')
        inspect(pg,'se.closeSession()')
        pg.wait_for_timeout(550)
        complete,result,test=inspect(pg,"const item=META.td.steps.find(x=>x.k==='test');return [!!item?.done,item?.res,META.lessonTests[18]?.last??null]")
        return not complete and test is None, f'Closed after one question, Today done = {complete}, result = {result}, lesson score = {test}'


def restore(browser,url):
    with profile(browser,url) as pg:
        raw=inspect(pg,"""S.src='or';await orr.orBoot();await orr.orSettled();
         const words=[d.deckCards()[0], d.byL[18][0]];
         for (const w of words) {
            skills.track(w,'listen',false,{test:true,expected:w.en,context:'Class test'});
            skills.track(w,'listen',true,{retry:true});
            skills.track(w,'listen',true,{aided:true});
            srs.applySrs(w.id,1);
         }
         store.flush();
         S.githubToken='secret-test-token'; S.syncPass='secret-test-password';
         localStorage.setItem('rc-sync-id','secret-test-gist');
         const payload=await backup.fullState();
         if(JSON.stringify(payload).includes('secret-test-'))throw Error('a credential reached a backup');
         if(Object.keys(payload.meta.evidence.cards).length!==2)throw Error("unexpected fixture");
         return JSON.stringify(payload)""")
    totals=[]
    for replace in [False,True]:
        with profile(browser,url) as pg:
            pg.evaluate('raw=>window.testBackup=raw',raw)
            inspect(pg,"const j=backup.parseBackup(window.testBackup).j;const result=await backup.mergeInto(j,{replace:"+str(replace).lower()+"});await orr.orSettled();store.flush();if(!backup.checkRestore("+str(replace).lower()+",result))throw Error('could not verify restore');")
            pg.reload()
            until=time.monotonic()+15
            # Replace can restore Dictionary mode. Either deck is valid on reboot.
            while not pg.evaluate('()=>window.__rcBoot===2'):
                if time.monotonic()>until:
                    raise RuntimeError('The app never finished loading after the import')
                pg.wait_for_timeout(80)
            assert inspect(pg,"await orr.orSettled();return backup.lastRestore()?.cards") == 2
            pg.evaluate('raw=>window.testBackup=raw',raw)
            assert inspect(pg,"""const saved=JSON.parse(window.testBackup);
              return Object.entries(saved.meta.evidence.attempts).every(([key,v])=>
                JSON.stringify(skills.evidence().attempts[key])===JSON.stringify(v) &&
                v.listen[4]===1 && v.listen[3]===1 && v.listen[1]===0 &&
                ST.cards[key].d===saved.cards[key].d &&
                JSON.stringify(saved.meta.evidence.cards[key])===JSON.stringify(skills.evidence().cards[key]))""")
            totals.append(inspect(pg,"return [Object.keys(ST.cards).length,Object.keys(skills.evidence().cards).length,skills.evidence().misses.length]"))
    return totals==[[2,2,2],[2,2,2]], 'After reload, [schedules, skills, misses] for Merge and Replace = '+str(totals)


def tabs(browser,url,legacy=False):
    with profile(browser,url) as a:
        if legacy:
            a.context.add_init_script("Object.defineProperty(navigator,'locks',{value:undefined})")
            a.reload()
            a.locator('[data-act=todayGo]').first.wait_for()
        b=a.context.new_page()
        b.goto(url)
        switch=b.locator('.writer-wait button')
        switch.wait_for()
        ids=[]
        for i,pg in enumerate([a,b]):
            if i:
                switch.click()
                pg.locator('[data-act=todayGo]').first.wait_for()
                a.locator('.writer-wait button').wait_for()
            pg.bring_to_front()
            c=inspect(pg,"S.celeb=false;const c=d.byL[18]["+str(i)+"];se.startSession('review',[c,d.byL[18][3]],{});return c.id;")
            ids.append(c)
            pg.locator('#fc').click()
            pg.wait_for_timeout(450)
            pg.locator('#sfoot [data-act=grade][data-g="3"]').click()
            wait_for_session(pg,'ses.right===1')
        b.reload()
        b.locator('[data-act=todayGo]').first.wait_for()
        state=inspect(b,'return Object.keys(ST.cards)')
        return set(ids)==set(state), 'Both tabs saved '+str(state)


def legacy_tabs(browser,url):
    return tabs(browser,url,True)


def main():
    ap=ArgumentParser(description=__doc__)
    ap.add_argument('root',nargs='?',default='.')
    browser_args(ap)
    ap.add_argument('--only',nargs='*')
    args=ap.parse_args()
    root=Path(args.root).resolve()
    if not (root/'js/today.js').is_file():
        ap.error('Specify the russian-cards repository directory.')
    failed=errors=0
    with locally(root) as url, sync_playwright() as pw:
        engine,options=engine_for(pw,args)
        browser=engine.launch(**options)
        print(browser.browser_type.name,browser.version,flush=True)
        try:
            for case in (lesson_one,changed_number,strict_meaning,silent_quiz,interrupted_test,restore,tabs,legacy_tabs):
                if args.only and case.__name__ not in args.only: continue
                try:
                    ok,result=case(browser,url)
                    print('PASS' if ok else 'REVIEW',case.__name__,result,flush=True)
                    failed+=not ok
                except Exception as exc:
                    errors+=1
                    print('CHECK HARNESS',case.__name__,repr(exc)[:750],flush=True)
        finally:
            browser.close()
    print(f'{failed} review flags, {errors} harness errors')
    return 2 if errors else 1 if failed else 0


if __name__=='__main__':
    sys.exit(main())
