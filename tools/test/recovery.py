"""Storage regressions against clean profiles, including simulated browser refusal."""
from controls import tap, view
from flows import inspect, profile


def refuse(pg, keys):
    pg.evaluate("""keys=>{
      const write=Storage.prototype.setItem;window.normalWrites=()=>{Storage.prototype.setItem=write};
      Storage.prototype.setItem=function(k,v) {
        if(this===localStorage && keys.includes(k))throw new DOMException('No space','QuotaExceededError');
        return write.call(this,k,v);
      };
    }""",keys)


def reopen(pg):
    pg.reload()
    pg.locator('[data-act=todayGo]').first.wait_for()


def quota_recovery(browser,url):
    with profile(browser,url) as pg:
        inspect(pg,"""store.save('both');store.flush();await store.mirrorNow();
          const tr=await import('./js/translate.js');
          tr.trImport({v:1,seen:{'18r':'AAAA'}},true);
          lab.labImport({v:1,seen:{s18:'BBBB'}},true);
          if(!backup.checkRestore()) throw Error('baseline restore');""")
        refuse(pg, ['rc3t','rc3l'])
        assert inspect(pg,"""const tr=await import('./js/translate.js');
          tr.trImport({v:1,seen:{'18r':'AAAACCCC'}},true);
          lab.labImport({v:1,seen:{s18:'BBBBDDDD'}},true);
          if(backup.checkRestore())throw Error('a refused write was verified');
          await store.idbSet('barrier',1);
          return (await store.idbKeys('pending:')).sort()""")==['pending:rc3l','pending:rc3t']
        pg.locator('#modal [data-act=exportNow]').wait_for()
        reopen(pg)
        assert inspect(pg,"""const tr=await import('./js/translate.js');
          return [lab.labExport().seen.s18,tr.trExport().seen['18r'],backup.checkRestore(),
          (await store.idbKeys('pending:')).length]""")==['BBBBDDDD','AAAACCCC',True,0]
        # A stale repair may not resurrect work after a newer save.
        assert inspect(pg,"""return await store.idbSet('pending:rc3t',{
          before:'old',value:JSON.stringify({v:1,seen:{'18r':'ZZZZ'}})})""")
        refuse(pg, ['rc3'])
        assert inspect(pg,"""ST.custom.push({id:'u:house',ru:'дом',en:'house',deck:1000});
          store.save('both');store.flush();
          if(backup.checkRestore())throw Error('partial restore');
          return store.mirrorNow()""")
        reopen(pg)
        assert inspect(pg,"""const tr=await import('./js/translate.js');
          return [ST.custom[0]?.ru,Object.keys(ST.cards).length,tr.trExport().seen['18r'],
            backup.checkRestore(),(await store.idbKeys('pending:')).length]""")==['дом',0,'AAAACCCC',True,0]
        refuse(pg, ['rc3'])
        reset=inspect(pg,"await backup.resetAllProgress(); await store.mirrorNow();return META.resetAt")
        assert reset
        reopen(pg)
        assert inspect(pg,"return [META.resetAt,lab.labExport().seen,backup.checkRestore()]")==[reset,{},True]
        return 'Texts, Translation, own cards and reset recovered after browser refusal. Newer work wins.'


def practice_recovery(browser,url):
    with profile(browser,url) as pg:
        view(pg,'lab')
        tap(pg,'labExam')
        tap(pg,'labExGo')
        pg.locator('#lsub').wait_for()
        refuse(pg, ['rc3x'])
        pg.locator('[data-act=labPick][data-q="0"][data-i="0"]').first.press('Enter')
        pg.locator('#modal [data-act=exportNow]').wait_for()
        row=inspect(pg,"return (await store.idbGet('pending:rc3x'))?.value")
        assert row and inspect(pg,"return lab.labTest.exSaved(false).parts[0][3][0]")==0
        reopen(pg)
        assert inspect(pg,"return [lab.labTest.exSaved(false).parts[0][3][0],await store.idbKeys('pending:')]")==[0,[]]
        return 'Resumed the most recent practice answer over an older valid checkpoint'


def writer_lease(browser,url):
    with profile(browser,url) as pg:
        pg.context.add_init_script("Object.defineProperty(navigator,'locks',{value:undefined})")
        # A crashed fallback writer leaves a lease with no one to release it.
        pg.evaluate("localStorage.setItem('rc-writer',JSON.stringify({token:'closed',until:Date.now()-1}))")
        reopen(pg)
        assert pg.evaluate("JSON.parse(localStorage.getItem('rc-writer')).token")!='closed'
        refuse(pg,['rc-writer'])
        pg.locator('#modal [data-act=exportNow]').wait_for(timeout=8500)
        pg.locator('#modal [data-act=closeModal]').click()
        # Simulate this tab waking after replacement, before any storage event.
        inspect(pg,"""window.normalWrites();S.newPerDay=16;store.save();store.flush();
           localStorage.setItem('rc-writer',JSON.stringify({token:'another',until:Date.now()+15000}));
           S.newPerDay=96;store.save();setTimeout(store.flush,10)""")
        pg.locator('.writer-wait button').wait_for()
        assert pg.evaluate("JSON.parse(localStorage.rc3).set.newPerDay")==16
        pg.evaluate("localStorage.removeItem('rc-writer')")
        pg.locator('.writer-wait button').click()
        pg.locator('[data-act=todayGo]').first.wait_for()
        assert inspect(pg,"return S.newPerDay")==16
        return 'Expired lease, stale save blocked before storage events and explicit takeover'


def history_recovery(browser,url):
    with profile(browser,url) as pg:
        result=inspect(pg,"""const id=d.byL[18][0].id, now=Date.now(), day=util.dkey(now);
          const answer=[now,id,3,0,1,1200,'review'];
          const put=IDBObjectStore.prototype.put;
          let undo=true;
          IDBObjectStore.prototype.put=function(value,key) {
            const q=put.call(this,value,key);
            if (undo && String(key).startsWith('log:')) {
              undo=false;
              store.popLog(id,day,now);
            }
            return q;
          };
          store.logReview(answer);store.flush();
          await store.readLog();
          const rows=await store.readLog();
          if(undo || rows.length)throw Error('history kept an undone answer');
          IDBObjectStore.prototype.put=function(value,key) {
            if(String(key).startsWith('log:'))throw new DOMException('No space','QuotaExceededError');
            return put.call(this,value,key);
          };
          store.logReview(answer);store.flush();
          const raw=await backup.fullState();
          if(JSON.stringify(raw.revlog)!==JSON.stringify([answer]))throw Error('backup missed a pending row');
          IDBObjectStore.prototype.put=put;
          await store.readLog();
          const second=[...answer];second[0]++;
          const dup={v:3,cards:{},revlog:[answer,second,second]};
          const all=await backup.mergeInto(backup.parseBackup(dup).j);
          if(!backup.checkRestore(false,all))throw Error('could not confirm history');
          const accepted=(await store.readLog()).length;
          IDBObjectStore.prototype.put=function(value,key) {
            if(String(key).startsWith('log:'))throw Error('interrupted');
            return put.call(this,value,key);
          };
          const failed=await backup.mergeInto(backup.parseBackup({v:3,cards:{},revlog:[[now+2,id,3]]}).j);
          IDBObjectStore.prototype.put=put;
          const verified=backup.checkRestore(false,failed);
          const list=IDBObjectStore.prototype.getAllKeys;
          IDBObjectStore.prototype.getAllKeys=()=>{throw Error('unavailable')};
          const unavailable=(await backup.fullState()).revlog;
          IDBObjectStore.prototype.getAllKeys=list;
          return [accepted,failed.history,verified,unavailable]""")
        assert result==[2,False,False,None],result
        reopen(pg)
        assert inspect(pg,"return (await store.readLog()).length")==2
        return 'Undo during a write, pending rows in export, duplicate imports and refused history reads and writes'
