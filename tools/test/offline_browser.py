"""Exercise a real offline restart with the local origin shut down."""
from argparse import ArgumentParser
from contextlib import contextmanager
from functools import partial
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import time
import json
from flows import Handler, Server, act, browser_args, engine_for, inspect, phone, sync_playwright, watch_actions


def until(pg, predicate, timeout=18000):
    # page.wait_for_function compiles its string inside the app, where CSP
    # forbids eval. Poll with browser protocol evaluations instead.
    end=time.monotonic()+timeout/1000
    while not pg.evaluate(predicate):
        if time.monotonic()>=end:
            raise RuntimeError('Condition timed out: '+predicate)
        pg.wait_for_timeout(120)


def verify_media(pg, manifest):
    # Check exactly what fetch returns offline, including cache hits with
    # a query string. An inventory alone cannot detect corrupt media.
    expected = manifest['hashes']
    started = time.monotonic()
    result = pg.evaluate("""async hashes=>{
        const files=Object.keys(hashes), bad=[];
        let i=0,total=0;
        async function worker(){
            while(i<files.length){
                const file=files[i++];
                try {
                    const res=await fetch(file+(i%2?'?offline=1':''));
                    const bytes=await res.arrayBuffer();
                    const hash=await crypto.subtle.digest('SHA-256',bytes);
                    const hex=Array.from(new Uint8Array(hash,0,8),b=>b.toString(16).padStart(2,'0')).join('');
                    if(!res.ok || !bytes.byteLength || hex!==hashes[file]) bad.push(file);
                    total+=bytes.byteLength;
                } catch { bad.push(file); }
            }
        }
        await Promise.all(Array.from({length:4},worker));
        return [files.length,total,bad.length,bad.slice(0,4)];
    }""", expected)
    print('Offline media verification',result,round(time.monotonic()-started,2),'s',flush=True)
    assert result == [len(expected),sum(manifest['sizes'][f] for f in expected),0,[]],result


class Interrupted(Handler):
    def do_GET(self):
        # Only the worker's versioned download fails. The study page, its
        # modules and this origin's connection stay up throughout.
        if '?build=' in self.path:
            path = self.path.split('?', 1)[0]
            counts = self.server.downloads
            counts[path] = counts.get(path, 0) + 1
            if (path == '/js/session.js' and counts[path] == 1) or (
                path == '/data/tr/t9.json' and self.server.blocked
            ):
                return self.send_error(503)
        super().do_GET()


def run(engine, options, all_media=False):
    base = Path(__file__).resolve().parents[2]
    server = Server(('127.0.0.1', 0), partial(Interrupted, directory=str(base)))
    server.blocked = True
    server.downloads = {}
    url = 'http://127.0.0.1:%d/?sw=1' % server.server_port
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    errors = []
    with TemporaryDirectory() as folder:
        @contextmanager
        def reopen():
            ctx = engine.launch_persistent_context(user_data_dir=folder,
                **phone(engine,375,667), reduced_motion='reduce', **options)
            try:
                watch_actions(ctx)
                if not thread.is_alive():
                    ctx.add_init_script("Object.defineProperty(navigator,'onLine',{configurable:true,value:false})")
                pg = ctx.pages[0] if ctx.pages else ctx.new_page()
                pg.on('pageerror', lambda err: errors.append(str(err)))
                pg.set_default_timeout(18000)
                pg.goto(url, wait_until='domcontentloaded')
                yield pg
            finally:
                ctx.close()

        try:
            with reopen() as pg:
                pg.locator('#wcur').select_option('18')
                act(pg,'wgo')
                pg.locator('[data-act=tab][data-v=set]').click()
                pg.locator('[data-act=setSec]').filter(has_text='Offline and data').click()
                until(pg, "document.querySelector('#offl').textContent.includes('Course download paused')",timeout=90000)
                assert not pg.evaluate('!!navigator.serviceWorker.controller')
                assert server.downloads['/js/session.js'] == 2, server.downloads.get('/js/session.js')
                assert server.downloads['/data/tr/t9.json'] == 4, server.downloads.get('/data/tr/t9.json')
                server.blocked = False
                act(pg,'offline')
                until(pg, '!!navigator.serviceWorker.controller', timeout=120000)
                until(pg, "!document.querySelector('[data-act=offline]').disabled",timeout=120000)
                assert server.downloads['/data/tr/t9.json'] == 5
                assert server.downloads['/index.html'] == 1
                print('Retried a 503 and resumed an interrupted course with Save or resume',flush=True)
                status = "async()=>await (await import('./js/offline.js')).offlineStatus()"
                before = pg.evaluate(status)
                assert before['coreReady'] and not before['coursePaused'], before
                assert before['part']['lesson']['total']>1, before
                assert pg.evaluate("async()=> (await import('./js/offline.js')).mediaChoice()") == 'none:none'
                pg.locator('#offAudio').select_option('lesson')
                inspect(pg,"S.themeFavorites=['abbey',S.theme,'abbey'];store.save()")
                pg.locator('#offArt').select_option('favorites')
                until(pg, "document.querySelector('#offSize').textContent.includes('bytes')")
                act(pg,'offline')
                until(pg, "!document.querySelector('[data-act=offline]').disabled",timeout=120000)
                status_data=pg.evaluate(status)
                parts=status_data['part']
                assert status_data['coreReady'] and status_data['choiceReady'], status_data
                assert parts['lesson']['left']==0 and parts['painting']['left']==0, parts
                assert parts['audio']['left'] and parts['gallery']['left'], parts
                assert parts['favorites']['left']==0 and parts['favorites']['total']==6, parts
                assert parts['favorites']['bytes']>parts['painting']['bytes']>0
                print('Saved course, lesson recordings',parts['lesson'],'and favorites',parts['favorites'],flush=True)
                # A new favorite must join the saved subset without reloading or
                # saving the rest of the gallery. Duplicates never inflate counts.
                inspect(pg,"""S.themeFavorites.push('acrobats');store.save();
                     (await import('./js/offline.js')).mediaChanged('favorites')""")
                until(pg,"""async()=> {
                  const p=(await (await import('./js/offline.js')).offlineStatus()).part;
                  return p.favorites.total===9 && !p.favorites.left && p.gallery.left>0;
                }""",timeout=60000)
                until(pg, "document.querySelector('#offSize').textContent.startsWith('0 bytes')")
                if all_media:
                    pg.locator('#offAudio').select_option('audio')
                    pg.locator('#offArt').select_option('gallery')
                    until(pg,"!document.querySelector('[data-act=offline]').disabled")
                    act(pg,'offline')
                    until(pg,"!document.querySelector('[data-act=offline]').disabled",timeout=360000)
                    final=pg.evaluate(status)
                    assert final['ready'] and final['done']==final['total'],final
                    print('Saved entire library',final['part']['audio'],final['part']['gallery'],flush=True)
                assert pg.evaluate("""async()=>{
                  const v=await import('./js/neural.js');
                  await v.installVoice('irina');
                  await v.installVoice('dmitri');
                  return v.enabledVoices().join()==='dmitri,irina';
                }""")
                # Exercise the mixed-language News path after a cold restart,
                # with two installed speakers and conflicting pronoun cues.
                pg.evaluate(r"""async()=>{
                  const {readNews,writeNews}=await import('./js/news-store.js');
                  const {edition}=await readNews();
                  Object.assign(edition.stories[0],{
                    title:'Новый телескоп',body:'Она читает Science.\nОн читает Science Advances.'
                  });
                  await writeNews('latest',edition);
                }""")
                # A real non-network launch cannot accidentally use a live local server.
        finally:
            server.shutdown()
            server.server_close()
            thread.join()
        with reopen() as pg:
            pg.locator('[data-act=todayGo]').first.wait_for()
            latest=pg.evaluate(status)
            assert latest['choiceReady'] and latest['part']['favorites']['total']==9,latest
            if all_media:
                assert latest['ready'],latest
                verify_media(pg,json.loads((base/'data/assets.json').read_text(encoding='utf-8')))
            assert pg.evaluate("""async()=>{
              const v=await import('./js/neural.js'),a=await import('./js/audio.js');
              await v.voiceReady;
              const opts={force:true,passage:true,localOnly:true};
              const post=Worker.prototype.postMessage, used=[];
              Worker.prototype.postMessage=function(msg,...rest) {
                if (msg.voice) used.push(msg.voice);
                return post.call(this,msg,...rest);
              };
              try {
                return v.enabledVoices().join()==='dmitri,irina' &&
                  await a.speak('Она́ до́ма.',opts) &&
                  await a.speak('Он идёт.',{...opts,dynamic:true}) && used.join()==='irina,dmitri';
              } finally { Worker.prototype.postMessage=post; }
            }""")
            print('Synthesized offline after a cold restart',flush=True)
            assert pg.evaluate("async()=> (await fetch('themes/acrobats/bg.webp')).ok")
            # The server is off. Emulate the OS offline signal, too, so a
            # queued favorite missing its full image is deferred on launch.
            pg.add_init_script("""(()=>{
                Object.defineProperty(navigator,'onLine',{configurable:true,value:false});
                window.artChecks=[];
                // A slow worker must not trigger an extra page-side scan.
                // Delay only this test's first status response past 4 s.
                if (location.protocol==='http:' && !sessionStorage.delayedInventory) {
                    const send=ServiceWorker.prototype.postMessage;
                    ServiceWorker.prototype.postMessage=function(message, ...args) {
                        if (message!=='rc-inventory') return send.call(this,message,...args);
                        sessionStorage.delayedInventory='1';
                        ServiceWorker.prototype.postMessage=send;
                        setTimeout(()=>send.call(this,message,...args),4200);
                    };
                }
                const keys=Cache.prototype.keys;
                Cache.prototype.keys=function(...args) {
                    artChecks.push(args[0] || '*');
                    return keys.apply(this,args);
                };
            })()""")
            inspect(pg,"""Object.assign(S,{themeRotate:'open',themePickDay:util.dkey(),
                 themeFavorites:['great-wave','abbey','acrobats'],
                 themeCycle:['great-wave','abbey','acrobats']});store.save();store.flush()""")
            for theme in (['great-wave','abbey'] if all_media else ['abbey','acrobats']):
                pg.reload(wait_until='domcontentloaded')
                until(pg,f"""window.__rcBoot===2 && document.documentElement.dataset.theme==='{theme}' &&
                  document.querySelector('#bgimg').style.backgroundImage.includes('{theme}/bg.webp')""")
                # Only full backgrounds from this rotation pool belong on
                # the startup path, even with the complete media library.
                expected = 'Ready offline' if all_media else 'Download paused'
                until(pg,f"document.querySelector('#home-offline [role=status]')?.textContent==='{expected}'",timeout=35000)
                assert pg.evaluate("sessionStorage.delayedInventory==='1'")
                checked = pg.evaluate('artChecks')
                assert sorted(checked) == sorted('themes/'+name+'/bg.webp' for name in (
                    'great-wave','abbey','acrobats')), checked
            if not all_media:
                assert inspect(pg,"return S.themeCycle.includes('great-wave')")
            print('Rotated offline through downloaded favorites',flush=True)
            pg.locator('[data-act=tab][data-v=cards]').click()
            pg.locator('[data-sact=cardSection][data-v=vault]').click()
            until(pg,"document.querySelector('#vaultCount')?.textContent.startsWith('89,863 words')",timeout=30000)
            pg.locator('#vaultQuery').fill('kickback scheme')
            pg.locator('#vaultList .crow[data-id="o:95328"]').click()
            assert 'siphoning off the budget' in pg.locator('#spc .orsenses').inner_text()
            act(pg,'closeSheet')
            pg.locator('#vaultQuery').fill('пластическая хирургия')
            pg.locator('#vaultList .crow[data-id="o:95483"]').wait_for()
            print('Offline OpenRussian search in both languages through the final file',flush=True)
            pg.locator('[data-act=tab][data-v=news]').click()
            pg.locator('[data-do=open]').first.click()
            article=pg.locator('.ns-text').inner_text()
            assert 'телескоп' in article and 'Science' in article and 'Advances' in article
            pg.evaluate("""()=>{
              window.narration=[];
              const post=Worker.prototype.postMessage;
              Worker.prototype.postMessage=function(msg,...rest){
                if (msg.voice) narration.push([msg.voice,msg.text]);
                return post.call(this,msg,...rest);
              };
            }""")
            pg.locator('#ns-audio [data-do=play]').click()
            until(pg,"document.querySelector('#ns-audio [data-do=play]') && narration.length>=3",timeout=145000)
            spoken=pg.evaluate('narration')
            assert len(set(voice for voice,_ in spoken))==1 and len(spoken)==3,spoken
            assert 'са́йенс' in spoken[1][1] and 'эдвэ́нсиз' in spoken[2][1],spoken
            assert pg.locator('.ns-text').inner_text()==article
            assert pg.evaluate('newsChecks.length===0')
            pg.locator('[data-do=back]').click()
            pg.locator('[data-act=tab][data-v=home]').click()
            print('Opened a full Russian article after an offline restart',flush=True)
            # Decode a real picture from the offline course after shutting down the server.
            inspect(pg,"se.startSession('cards',[d.CARDS['v:1:дом']])")
            assert not pg.locator('#fc .front .noun-picture').count()
            pg.locator('#fc').click()
            tile = pg.locator('#fc .back[aria-hidden=false] .noun-picture')
            tile.wait_for()
            assert tile.evaluate("""async el => {
              const sheet = new Image();
              sheet.src = getComputedStyle(el).backgroundImage.split('"')[1];
              await sheet.decode();
              return sheet.naturalWidth === sheet.naturalHeight && el.offsetWidth > 0;
            }""")
            inspect(pg,'se.closeSession()')
            act(pg,'todayGo')
            pg.locator('#fc').wait_for()
            first=inspect(pg,"return ses.q[ses.pos].id")
            pg.locator('#fc').click()
            pg.locator('#sfoot [data-act=grade][data-g="3"]').click()
            until(pg, "async()=> !!(await import('./js/store.js')).META.td?.steps[0]?.count")
            pg.reload(wait_until='domcontentloaded')
            pg.locator('[data-act=todayGo]').first.wait_for()
            assert pg.evaluate("async id=>!!(await import('./js/store.js')).ST.cards[id]?.s", first)
            act(pg,'todayGo')
            pg.locator('#fc').wait_for()
            assert first != inspect(pg,"return ses.q[ses.pos].id")
            # The browser must decode and play the actual offline files.
            sound=inspect(pg,"""const a=await import('./js/audio.js');
              const card=d.byL[18].find(c=>a.hasNative(d.sayOf(c)));
              const word=await a.speak(d.sayOf(card),{force:true,recordingsOnly:true});
              const extra=d.byL[18].find(c=>!a.hasNative(d.sayOf(c)));
              const synthetic=await a.speak(d.sayOf(extra),{force:true});
              const meaning=await a.speak(extra.en,{lang:'en-US',force:true});
              const reply=await a.replyAudio(18);
              const index=await d.getJSON('data/readings.json');
              const line=Object.keys(index.lines).find(x=>index.lessons[18].includes(index.lines[x][0]) && x.length>18 && x.length<28);
              const clip=d.readingClip(line);
              const saved=!!await caches.match(clip.url,{cacheName:'rc-assets-v1'});
              const reading=saved && await a.speak(line,{passage:true,force:true});
              const res=await fetch('audio/replies/18.mp3?v=1',{headers:{Range:'bytes=0-63'}});
              return [word,synthetic,meaning,reply,reading,res.status,(await res.arrayBuffer()).byteLength]""")
            print('Offline grade, reload, native word, synthetic word, English, reply, sentence and byte range',sound,flush=True)
            assert sound==[True,True,True,True,True,206,64],sound
        assert not errors, errors


if __name__ == '__main__':
    parser=ArgumentParser()
    browser_args(parser,required=True)
    parser.add_argument('--all-media',action='store_true',
                        help='Also save and check every recording and painting on a cold offline launch')
    args=parser.parse_args()
    with sync_playwright() as playwright:
        run(*engine_for(playwright,args), all_media=args.all_media)
