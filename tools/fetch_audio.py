"""Native-speaker recordings from Wikimedia Commons (Lingua Libre and the older Ru-*.ogg set).

  fetch_audio.py index    <work>            list every file of the two Commons categories  -> audio/index.json
  fetch_audio.py match    <work> <repo>     pick one recording per course word             -> audio/plan.json
  fetch_audio.py download <work>            fetch the originals + licence metadata         -> audio/orig/*
  fetch_audio.py encode   <work> <repo>     trim, level, encode to MP3; write the indexes  -> repo/audio/w/*.mp3, repo/data/audio.json

Standard library only. Requests are sequential and spaced out.
"""
import sys, os, json, io, re, time, urllib.request, urllib.parse, urllib.error, subprocess, hashlib, html
sys.stdout.reconfigure(encoding='utf-8')
UA = 'RussianCardsBuild/1.0 (static study app build script)'
API = 'https://commons.wikimedia.org/w/api.php'
A = '́'
def api(params, tries=8):
    params = dict(params, format='json', maxlag='5')
    url = API + '?' + urllib.parse.urlencode(params)
    for t in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=60) as r: j = json.loads(r.read().decode('utf-8'))
            if 'error' in j and j['error'].get('code') == 'maxlag': time.sleep(5); continue
            return j
        except urllib.error.HTTPError as e:
            ra = e.headers.get('Retry-After')
            time.sleep(min(120, int(ra)) if ra and ra.isdigit() else 10 + 15 * t)
        except Exception as e:
            time.sleep(5 + 8 * t)
    raise RuntimeError('API failed: ' + url[:200])
def key(s): return s.replace(A, '').lower().replace('ё', 'е').strip()

def cmd_index(work):
    out = {}
    for cat in ('Category:Lingua Libre pronunciation-rus', 'Category:Russian pronunciation'):
        cont = {}; n = 0
        while True:
            j = api(dict(action='query', list='categorymembers', cmtitle=cat, cmlimit='500', cmtype='file', **cont))
            for m in j['query']['categorymembers']: out[m['title']] = 1; n += 1
            if 'continue' not in j: break
            cont = {'cmcontinue': j['continue']['cmcontinue']}; time.sleep(1.0)
        print(cat, n, flush=True)
    os.makedirs(work + '/audio', exist_ok=True)
    json.dump(sorted(out), io.open(work + '/audio/index.json', 'w', encoding='utf-8'), ensure_ascii=False)
    print('files', len(out))

def parse_title(t):
    """-> (word, speaker, source) or None"""
    name = t[5:] if t.startswith('File:') else t
    m = re.match(r'LL-Q7737 \(rus\)-(.+?)-(.+)\.(wav|ogg|flac|mp3)$', name, re.I)
    if m:
        sp, w = m.group(1), m.group(2)
        return w, sp, 'll'
    m = re.match(r'Ru-(.+?)\.(ogg|oga|wav|flac|mp3)$', name, re.I)
    if m:
        w = m.group(1)
        if re.search('[а-яёА-ЯЁ]', w) and not re.search(r'[A-Za-z]{3,}', w): return w, '', 'ru'
    return None

def course_words(repo):
    """Every single word (and short fixed phrase) of the course we want audio for, keyed without stress."""
    c = json.load(io.open(repo + '/data/course.json', encoding='utf-8'))
    words = {}
    def add(w):
        w = w.strip(' .,!?…:;«»"()[]–-')
        if w and re.fullmatch(r"[а-яёА-ЯЁ́\- ]+", w) and len(w) < 40: words.setdefault(key(w), w)
    for sec in ('vocab', 'extra'):
        for n, rows in c[sec].items():
            for r in rows:
                ru = re.sub(r'\([^)]*\)|\[[^\]]*\]', ' ', r[0])
                ru = re.sub(r'\+\s*[A-Za-z.]+', ' ', ru)
                for part in re.split(r'\s*(?:/|,|;|–| - )\s*', ru):
                    part = re.sub(r'[A-Za-z.]+', ' ', part); part = re.sub(r'\s+', ' ', part).strip()
                    add(part)
                    for tok in part.split(' '): add(tok)
    for inf, v in c['verbs'].items():
        add(v['i'])
        for f in v['np'] + v['pa'] + v['im']:
            if f: add(f)
    return words

def cmd_match(work, repo):
    idx = json.load(io.open(work + '/audio/index.json', encoding='utf-8'))
    by = {}
    spk = {}
    for t in idx:
        p = parse_title(t)
        if not p: continue
        w, sp, src = p
        by.setdefault(key(w), []).append((t, sp, src, w))
        if sp: spk[sp] = spk.get(sp, 0) + 1
    words = course_words(repo)
    plan = {}; miss = []
    for k, w in words.items():
        c = by.get(k)
        if not c:
            miss.append(w); continue
        # a recording whose title carries the same ё; Lingua Libre first; the most prolific speaker first
        def score(x):
            t, sp, src, tw = x
            yo = 0 if ('ё' in tw.lower()) == ('ё' in w.lower()) else 1
            return (yo, 0 if src == 'll' else 1, -spk.get(sp, 0), t)
        c.sort(key=score)
        plan[k] = {'word': w, 'title': c[0][0], 'alts': [x[0] for x in c[1:4]]}
    json.dump(plan, io.open(work + '/audio/plan.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    top = sorted(spk.items(), key=lambda x: -x[1])[:12]
    print('course words', len(words), 'matched', len(plan), 'missing', len(miss))
    print('top speakers', top)
    print('sample missing:', miss[:60])

def cmd_download(work):
    plan = json.load(io.open(work + '/audio/plan.json', encoding='utf-8'))
    os.makedirs(work + '/audio/orig', exist_ok=True)
    metaf = work + '/audio/meta.json'
    meta = json.load(io.open(metaf, encoding='utf-8')) if os.path.exists(metaf) else {}
    titles = sorted({p['title'] for p in plan.values()} - set(meta))
    for i in range(0, len(titles), 40):
        batch = titles[i:i + 40]
        j = api(dict(action='query', prop='imageinfo', iiprop='url|size|mime|extmetadata', iiextmetadatafilter='Artist|LicenseShortName|LicenseUrl|Credit|AttributionRequired', titles='|'.join(batch)))
        norm = {n['to']: n['from'] for n in j['query'].get('normalized', [])}
        for pg in j['query']['pages'].values():
            ii = (pg.get('imageinfo') or [None])[0]
            if not ii: continue
            em = ii.get('extmetadata', {})
            strip = lambda s: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', s or ''))).strip()
            meta[norm.get(pg['title'], pg['title'])] = {'url': ii['url'], 'size': ii.get('size'), 'mime': ii.get('mime'),
                'artist': strip(em.get('Artist', {}).get('value')), 'license': strip(em.get('LicenseShortName', {}).get('value')), 'licenseUrl': em.get('LicenseUrl', {}).get('value', '')}
        json.dump(meta, io.open(metaf, 'w', encoding='utf-8'), ensure_ascii=False)
        print('meta', min(i + 40, len(titles)), '/', len(titles), flush=True); time.sleep(1.0)
    n = 0; fail = 0
    for k, p in sorted(plan.items()):
        m = meta.get(p['title'])
        if not m: continue
        ext = os.path.splitext(urllib.parse.urlparse(m['url']).path)[1].lower() or '.wav'
        dst = work + '/audio/orig/' + hashlib.sha1(p['title'].encode('utf-8')).hexdigest()[:16] + ext
        p['file'] = dst
        if os.path.exists(dst) and os.path.getsize(dst) > 0: continue
        ok = False
        for t in range(4):
            try:
                req = urllib.request.Request(m['url'], headers={'User-Agent': UA})
                with urllib.request.urlopen(req, timeout=90) as r: data = r.read()
                open(dst, 'wb').write(data); ok = True; break
            except Exception as e:
                time.sleep(4 + 6 * t)
        n += 1; fail += 0 if ok else 1
        if n % 50 == 0: print('downloaded', n, 'failed', fail, flush=True)
        time.sleep(0.25)
    json.dump(plan, io.open(work + '/audio/plan.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print('done; new', n, 'failed', fail)

def cmd_encode(work, repo):
    plan = json.load(io.open(work + '/audio/plan.json', encoding='utf-8'))
    meta = json.load(io.open(work + '/audio/meta.json', encoding='utf-8'))
    outdir = repo + '/audio/w'; os.makedirs(outdir, exist_ok=True)
    index = {}; credits = {}; cred_ids = {}; bad = []
    items = sorted((k, p) for k, p in plan.items() if p.get('file') and os.path.exists(p['file']))
    for n, (k, p) in enumerate(items):
        fid = hashlib.sha1(k.encode('utf-8')).hexdigest()[:7]; dst = outdir + '/' + fid + '.mp3'      # stable name per word
        if not os.path.exists(dst):
            # trim leading/trailing silence, even out the level, mono 44.1 kHz, small MP3
            af = ('silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse,'
                  'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse,'
                  'loudnorm=I=-17:TP=-1.5:LRA=11,afade=t=in:d=0.008')
            r = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', p['file'], '-af', af, '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-q:a', '6', dst], capture_output=True, text=True)
            if r.returncode != 0 or not os.path.exists(dst) or os.path.getsize(dst) < 700:
                bad.append((k, p['title'], r.stderr[:120]));
                if os.path.exists(dst): os.remove(dst)
                continue
        m = meta[p['title']]
        by = re.sub(r'^Speaker:\s*(.+?)\s+Recorder:.*$', r'\1', m['artist'] or '').strip()
        if not by: by = 'Shtooka Project (Base Audio Libre De Mots Russes)' if 'fr' in (m['license'] or '') or p['title'].startswith('File:Ru-') else 'Wikimedia Commons contributor'
        m = dict(m, artist=by[:80])
        ck = (m['artist'], m['license'])
        if ck not in cred_ids: cred_ids[ck] = len(cred_ids); credits[cred_ids[ck]] = {'by': m['artist'], 'lic': m['license'], 'url': m['licenseUrl'], 'n': 0}
        credits[cred_ids[ck]]['n'] += 1
        index[k] = [fid, cred_ids[ck]]
    json.dump({'w': index, 'credits': [credits[i] for i in sorted(credits)]}, io.open(repo + '/data/audio.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump({k: {'file': index[k][0], 'title': plan[k]['title']} for k in index}, io.open(work + '/audio/sources.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    with io.open(repo + '/audio/SOURCES.txt', 'w', encoding='utf-8', newline='\n') as f:
        f.write('Recordings of Russian words from Wikimedia Commons (https://commons.wikimedia.org), used under the licence of each file.\n')
        f.write('Each was trimmed, levelled and converted to MP3. Columns: file, word, Commons page, speaker, licence.\n\n')
        for k in sorted(index):
            mm = meta[plan[k]['title']]; by = re.sub(r'^Speaker:\s*(.+?)\s+Recorder:.*$', r'\1', mm['artist'] or '').strip() or 'Shtooka Project'
            f.write('\t'.join([index[k][0] + '.mp3', plan[k]['word'].replace(A, ''), plan[k]['title'], by[:80], mm['license'] or '']) + '\n')
    tot = sum(os.path.getsize(outdir + '/' + f) for f in os.listdir(outdir))
    print('encoded', len(index), 'bad', len(bad), 'bytes', tot)
    for b in bad[:20]: print('  bad', b)

if __name__ == '__main__':
    c = sys.argv[1]
    if c == 'index': cmd_index(sys.argv[2])
    elif c == 'match': cmd_match(sys.argv[2], sys.argv[3])
    elif c == 'download': cmd_download(sys.argv[2])
    elif c == 'encode': cmd_encode(sys.argv[2], sys.argv[3])
