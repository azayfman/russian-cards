"""One-connection, slow, resumable downloader that obeys HTTP 429 Retry-After.

  polite_get.py <jobs.json> <interval_seconds> [start_delay_seconds]

jobs.json: [{"url": ..., "dst": ...}, ...]   Existing non-empty files are skipped.
Progress goes to <jobs.json>.log
"""
import sys, os, json, io, time, urllib.request, urllib.error
UA = 'RussianCardsBuild/1.0 (static study app build script)'
jobs = json.load(io.open(sys.argv[1], encoding='utf-8'))
interval = float(sys.argv[2]); delay = float(sys.argv[3]) if len(sys.argv) > 3 else 0
log = io.open(sys.argv[1] + '.log', 'a', encoding='utf-8')
def say(*a):
    log.write(time.strftime('%H:%M:%S ') + ' '.join(str(x) for x in a) + '\n'); log.flush()
todo = [j for j in jobs if not (os.path.exists(j['dst']) and os.path.getsize(j['dst']) > 0)]
say('start', len(todo), 'of', len(jobs), 'interval', interval, 'delay', delay)
time.sleep(delay)
done = fail = 0; cur = interval
for j in todo:
    ok = False
    for attempt in range(6):
        try:
            req = urllib.request.Request(j['url'], headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=120) as r: data = r.read()
            os.makedirs(os.path.dirname(j['dst']), exist_ok=True)
            tmp = j['dst'] + '.part'; open(tmp, 'wb').write(data); os.replace(tmp, j['dst']); ok = True; break
        except urllib.error.HTTPError as e:
            if e.code == 429:
                ra = e.headers.get('Retry-After'); w = int(ra) if ra and ra.isdigit() else 600
                cur = min(60, cur * 1.6 + 1); say('429: waiting', w + 30, 's; interval now', round(cur, 1)); time.sleep(w + 30)
            elif e.code in (404, 410): say('gone', j['url'][-60:]); break
            else: say('http', e.code); time.sleep(30)
        except Exception as e:
            say('err', repr(e)[:80]); time.sleep(30)
    done += ok; fail += (not ok)
    if (done + fail) % 25 == 0: say('progress', done, 'ok', fail, 'failed of', len(todo))
    time.sleep(cur)
    if ok and cur > interval: cur = max(interval, cur * 0.98)
say('finished', done, 'ok', fail, 'failed')
