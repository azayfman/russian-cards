"""Native-speaker recordings from Wikimedia Commons (Lingua Libre and the older Ru-*.ogg set).

  fetch_audio.py index    <work>            list every file of the two Commons categories  -> audio/index.json
  fetch_audio.py match    <work> <repo>     pick one recording per course word             -> audio/plan.json
  fetch_audio.py download <work>            fetch the originals + licence metadata         -> audio/orig/*
  fetch_audio.py encode   <work> <repo>     trim, level, encode to MP3; write the indexes  -> repo/audio/w/*.mp3, repo/data/audio.json
  fetch_audio.py encode   <work> <repo> --only-shipped    the same, but add no word that has no recording yet

Standard library only (and ffmpeg for encode). Requests are sequential and spaced out.
audio/SOURCES.txt in the repository is the record of what each shipped file was made from: encode keeps a file while its word's
chosen recording is the same, and makes a new file under a new name when it changes, so installed copies fetch it and the
credits always describe the audio that ships. A recording is never used for a word the course stresses or spells otherwise.
"""
import tempfile
from pathlib import Path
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

# Words whose recording is chosen by hand: key -> the Commons title to use instead of the matcher's pick, or None for none
# (the phone's voice then says the word). Checked by measuring the files; the next candidate needs a download.
OVERRIDE = {
    'вина': 'File:Ru-вина́.ogg',  # guilt, distinct from the plural of wine
    'болото': 'File:Ru-боло́то.ogg',
    'лагерь': 'File:Ru-лагерь.ogg',
    'аренда': None,             # Tatiana Kerbush-аренда.wav holds 60 ms of sound, a fragment of the word; next: File:Ru-аренда.ogg
}
# These individual recordings had missing speech or muffled audio. A
# different recording of the same word is still eligible.
REJECTED = {
    'File:LL-Q7737 (rus)-1Apollinariya1-лагерь.wav',
    'File:LL-Q7737 (rus)-Tatiana Kerbush-болото.wav',
}
SHTOOKA = 'Shtooka Project'
ALIAS = {'The Shtooka Project': SHTOOKA, 'Audio sample provided by The Shtooka Project': SHTOOKA,
         'Shtooka Project (Base Audio Libre De Mots Russes)': SHTOOKA, 'Pogrebnoj-Alexandroff': 'Aleksey Pogrebnoj-Alexandroff'}
def speaker(m, title):
    """The credit for a file: the Commons Artist field without its Lingua Libre wording, a footnote marker or a 'User:' prefix,
    one name per person. An empty field on a CC BY 2.0 fr Ru-*.ogg file is the Shtooka Project's base audio of Russian words."""
    by = re.sub(r'^Speaker:\s*(.+?)\s+Recorder:.*$', r'\1', (m or {}).get('artist') or '').strip()
    by = re.sub(r'^User:', '', re.sub(r'\[\d+\]', '', by)).strip(' ,;')      # File:Ru-вернуться.ogg: Artist is only '[1]'
    by = ALIAS.get(by, by)
    if not by: by = SHTOOKA if 'fr' in ((m or {}).get('license') or '') and title.startswith('File:Ru-') else 'Wikimedia Commons contributor'
    return by[:80]

def stress_of(w):
    """(plain letters, index of the stressed letter or None) for one word: a stress mark, else ё, else a lone vowel."""
    p = w.replace(A, '').lower(); i = w.find(A)
    if i > 0: return p, len(w[:i].replace(A, '')) - 1
    if 'ё' in p: return p, p.index('ё')
    v = [j for j, ch in enumerate(p) if ch in 'аеиоуыэюя']
    return p, v[0] if len(v) == 1 else None
def says(title_word, spellings):
    """True unless a recording's own title stresses or spells the word otherwise than every spelling the course has for it.
    Ru-по́ра.ogg is 'pore', not пора́ 'it is time'; ви́на is 'wines', not вина́ 'guilt'. A title with no mark says nothing more."""
    T = [stress_of(t) for t in title_word.split()]
    if not any(A in t or 'ё' in t.lower() for t in title_word.split()) and all(s is None or len(T) > 1 for _, s in T): return True
    for sp in spellings:
        S = [stress_of(t) for t in sp.split()]
        if len(S) != len(T): continue
        ok = True
        for (tp, ts), (cp, cs) in zip(T, S):
            if ts is not None and cs is not None and ts != cs: ok = False
            if any((a == 'ё') != (b == 'ё') for a, b in zip(tp, cp)) and ts is not None and cs is not None: ok = False
        if ok: return True
    return False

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

def course_words(repo, spell=None):
    """Every single word (and short fixed phrase) of the course we want audio for, keyed without stress.
    spell, when given, collects every spelling the course has for a key (до́ма and дома́, все and всё)."""
    c = json.load(io.open(repo + '/data/course.json', encoding='utf-8'))
    words = {}
    def add(w):
        w = w.strip(' .,!?…:;«»"()[]–-')
        if w and re.fullmatch(r"[а-яёА-ЯЁ́\- ]+", w) and len(w) < 40:
            words.setdefault(key(w), w)
            if spell is not None: spell.setdefault(key(w), set()).add(w.lower())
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
        if not p or t in REJECTED: continue
        w, sp, src = p
        by.setdefault(key(w), []).append((t, sp, src, w))
        if sp: spk[sp] = spk.get(sp, 0) + 1
    spell = {}; words = course_words(repo, spell)
    plan = {}; miss = []; wrong = []
    for k, w in words.items():
        c = [x for x in by.get(k, []) if says(x[3], spell[k])]       # never a title stressed or spelled as another word
        if len(c) < len(by.get(k, [])): wrong.append(k)
        if k in OVERRIDE: c = [x for x in by.get(k, []) if x[0] == OVERRIDE[k]]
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
    print('titles left out for another stress or ё:', ' '.join(sorted(wrong)))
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

ENC = 2                             # encoder version: 1 was a plain -45 dB silenceremove and loudnorm for every clip
TARGET = -17.7                      # mean level (dB) of the shipped files; loudnorm gives this for clips of 0.6 s and more
def ff(args): return subprocess.run(['ffmpeg', '-hide_banner', '-nostats'] + args, capture_output=True, text=True, encoding='utf-8', errors='replace')
def measure(path):
    """Duration, speech stretches (between silences under -40 dB of 0.15 s or more), mean and peak level of a sound file."""
    e = ff(['-i', path, '-af', 'silencedetect=n=-40dB:d=0.15,volumedetect', '-f', 'null', '-']).stderr
    d = re.search(r'Duration: (\d+):(\d+):([\d.]+)', e); dur = int(d.group(1)) * 3600 + int(d.group(2)) * 60 + float(d.group(3)) if d else 0.0
    starts = [float(x) for x in re.findall(r'silence_start: (-?[\d.]+)', e)]; ends = [float(x) for x in re.findall(r'silence_end: (-?[\d.]+)', e)]
    ends += [dur] * (len(starts) - len(ends)); segs, t = [], 0.0
    for a, b in zip(starts, ends):
        if a - t > 0.005: segs.append([max(0.0, t), a])
        t = b
    if dur - t > 0.005: segs.append([t, dur])
    mv = re.search(r'mean_volume: (-?[\d.]+)', e); mx = re.search(r'max_volume: (-?[\d.]+)', e)
    return {'dur': dur, 'segs': segs, 'mean': float(mv.group(1)) if mv else -91.0, 'max': float(mx.group(1)) if mx else -91.0}
def syllables(k): return max(1, len(re.findall('[аеиоуыэюя]', k)))
def qa(m, k):
    """Why a file must not ship, or ''. The shipped files run about 0.3 s per syllable."""
    per = m['dur'] / syllables(k)
    if per < 0.1: return 'a fragment (%.2f s for %d syllables)' % (m['dur'], syllables(k))
    if m['dur'] > 1.5 and per > 1.2: return 'too long (%.1f s): noise or more than one take' % m['dur']
    return ''
MIN_SNR = 10                        # dB of speech above the noise below which a take is mostly hiss
def snr(path):
    """How far the word stands above the noise, in dB: the loudest 50 ms but one against the quietest fifth. Clean takes measure
    25 to 50 dB, the worst kept one 13; Ru-генерал.ogg (8.5) and Ru-участник.ogg (6.3) are hiss with a faint word in it."""
    e = ff(['-i', path, '-af', 'aresample=44100,asetnsamples=2205,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level', '-f', 'null', '-']).stderr
    v = sorted(float(x) for x in re.findall(r'RMS_level=(-?[\d.]+)', e))
    return 99.0 if len(v) < 6 else v[-2] - v[len(v) // 5]
def fixable(m):
    """What the current encoder does better for a shipped file: a click left after a long pause (танец, неужели), or a word
    too short for loudnorm's measurement that came out several dB too loud (он, мы, у)."""
    s = m['segs']
    if len(s) > 1 and s[-1][1] - s[-1][0] < 0.2 and s[-1][0] - s[-2][1] >= 0.3: return 'a click after the word'
    if m['dur'] < 0.5 and abs(m['mean'] - TARGET) > 3: return 'level %.1f dB' % m['mean']
    return ''
def speech_span(m):
    """Where the word is: its speech stretches without a click or breath after it (under 0.2 s, after 0.2 s or more of
    silence: сбить, захват) or a click before it."""
    s = m['segs'] or [[0.0, m['dur']]]
    while len(s) > 1 and s[-1][1] - s[-1][0] < 0.2 and s[-1][0] - s[-2][1] >= 0.2: s = s[:-1]
    while len(s) > 1 and s[0][1] - s[0][0] < 0.12 and s[1][0] - s[0][1] >= 0.2: s = s[1:]
    return max(0.0, s[0][0] - 0.03), min(m['dur'], s[-1][1] + 0.08)
# Bounds are in seconds in the original recording. Match the exact audio
# bytes so a new take at the same Commons URL cannot be cut by mistake.
TRIMS = json.loads((Path(__file__).parent/'content'/'word-trims.json').read_text(encoding='utf-8'))

def encode_word(src, dst, title):
    if title in REJECTED: return 'incomplete or distorted speech'
    spec = TRIMS.get(hashlib.sha256(Path(src).read_bytes()).hexdigest())
    if not spec or title != spec[0]: return encode_one(src,dst)
    _, left, right, wind = spec
    af = (f'atrim=start={left}:end={right},asetpts=PTS-STARTPTS,'
          'highpass=f=95:p=2,highpass=f=80:p=2,afftdn=nr=9:nf=-46:tn=1:gs=4')
    if wind: af += f',highpass=f=123:p=2,afade=t=out:st={max(0,right-left-.080)}:d=0.075'
    with tempfile.TemporaryDirectory() as tmp:
        part = os.path.join(tmp,'voice.wav')
        out = ff(['-v','error','-y','-i',src,'-ar','44100','-ac','1','-af',af,part])
        if out.returncode: return 'cleanup failed: ' + out.stderr[:120]
        return encode_one(part,dst)

def encode_one(src, dst):
    """Trim to the word, even out the level, mono 44.1 kHz MP3; '' or what went wrong. A clip under 0.6 s gets a plain gain to
    the usual mean level, because loudnorm cannot measure it."""
    m = measure(src); a, b = speech_span(m)
    if b - a >= 0.6: level = 'loudnorm=I=-17:TP=-1.5:LRA=11'
    else:
        e = ff(['-i', src, '-af', 'atrim=start=%.3f:end=%.3f,volumedetect' % (a, b), '-f', 'null', '-']).stderr
        mv, mx = (float(re.search(r'%s_volume: (-?[\d.]+)' % x, e).group(1)) for x in ('mean', 'max'))
        level = 'volume=%.1fdB' % min(TARGET - mv, -1.5 - mx)
    af = 'atrim=start=%.3f:end=%.3f,asetpts=PTS-STARTPTS,%s,afade=t=in:d=0.008' % (a, b, level)
    r = ff(['-v', 'error', '-y', '-i', src, '-af', af, '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-q:a', '6', dst])
    if r.returncode != 0 or not os.path.exists(dst) or os.path.getsize(dst) < 700:
        if os.path.exists(dst): os.remove(dst)
        return 'ffmpeg failed: ' + r.stderr[:120]
    return ''
def orig_of(work, title, meta):     # where cmd_download saved a title's original
    m = meta.get(title)
    if not m: return None
    ext = os.path.splitext(urllib.parse.urlparse(m['url']).path)[1].lower() or '.wav'
    return work + '/audio/orig/' + hashlib.sha1(title.encode('utf-8')).hexdigest()[:16] + ext
def shipped(repo):
    """audio/SOURCES.txt: key -> [file id, Commons title it was made from], for every file that ships."""
    out, p = {}, repo + '/audio/SOURCES.txt'
    if os.path.exists(p):
        for line in io.open(p, encoding='utf-8'):
            f = line.rstrip('\n').split('\t')
            if len(f) >= 3 and f[0].endswith('.mp3'): out[key(f[1])] = [f[0][:-4], f[2]]
    return out

def cmd_encode(work, repo, only_shipped=False):
    import concurrent.futures
    plan = json.load(io.open(work + '/audio/plan.json', encoding='utf-8'))
    meta = json.load(io.open(work + '/audio/meta.json', encoding='utf-8'))
    outdir = repo + '/audio/w'; os.makedirs(outdir, exist_ok=True)
    spell = {}; words = course_words(repo, spell); old = shipped(repo)
    mp3 = lambda fid: outdir + '/' + fid + '.mp3'
    with concurrent.futures.ThreadPoolExecutor(4) as ex:      # how every shipped file measures now
        got = {k: m for k, m in zip(old, ex.map(lambda k: measure(mp3(old[k][0])) if os.path.exists(mp3(old[k][0])) else None, old))}
    index, notes, made = {}, [], []
    def ok_title(k, t): return says(parse_title(t)[0], spell.get(k) or {key(parse_title(t)[0])}) if t and parse_title(t) else False
    def make(k, title, why, quiet=False):     # encode a title's original under a name no earlier file of this word had
        src = orig_of(work, title, meta)
        if not src or not os.path.exists(src): return None
        fid = hashlib.sha1(k.encode('utf-8')).hexdigest()[:7]
        if k in old or os.path.exists(mp3(fid)): fid = hashlib.sha1(('%s\t%s\t%d' % (k, title, ENC)).encode('utf-8')).hexdigest()[:7]
        err = encode_word(src, mp3(fid), title) or qa(measure(mp3(fid)), k) or (snr(src) < MIN_SNR and 'mostly noise (%.1f dB above it)' % snr(src))
        if err:
            if not quiet: notes.append((k, 'not shipped, ' + err + ': ' + title))
            if os.path.exists(mp3(fid)) and fid not in {o[0] for o in old.values()}: os.remove(mp3(fid))
            return None
        made.append((k, fid, why)); return fid
    for k in sorted(set(plan) | set(old)):
        title = OVERRIDE[k] if k in OVERRIDE else (plan.get(k) or {}).get('title')
        if k in OVERRIDE and title is None: notes.append((k, 'left out by hand (OVERRIDE)')); continue
        if title and not ok_title(k, title): notes.append((k, 'left out, stressed or spelled as another word: ' + title)); title = None
        o = old.get(k)
        if o and (not ok_title(k, o[1]) or not got.get(k)): o = None            # a wrong recording, or its file is gone
        if o and (o[1] == title or not title or not os.path.exists(orig_of(work, title, meta) or '')):
            bad = qa(got[k], k)
            if bad.startswith('a fragment'): notes.append((k, 'dropped, ' + bad + ': ' + o[1])); continue
            src = orig_of(work, o[1], meta)      # a take longer than usual may be a faint word in hiss: measure its original
            if src and os.path.exists(src) and got[k]['dur'] / syllables(k) > 0.6 and snr(src) < MIN_SNR:
                notes.append((k, 'dropped, mostly noise (%.1f dB above it): %s' % (snr(src), o[1]))); continue
            fid = o[0]; why = fixable(got[k]) or bad
            if why:                 # try the current encoder on the same original; keep the new file only if it is better
                new = make(k, o[1], why, quiet=True); n = new and measure(mp3(new))
                if new and not fixable(n) and not qa(n, k) and (n['dur'] < got[k]['dur'] - 0.1 or abs(n['mean'] - TARGET) < abs(got[k]['mean'] - TARGET) - 1): fid = new
                elif new: os.remove(mp3(new)); made.pop()
            if fid == o[0] and bad: notes.append((k, 'ships, but check by ear: ' + bad + ': ' + o[1]))
            index[k] = [fid, o[1]]
        elif title and (o or not only_shipped):
            fid = make(k, title, 'new recording' if not o else 'another recording chosen')
            if fid: index[k] = [fid, title]
            elif o: index[k] = [o[0], o[1]]
    # credits: one row per speaker and licence, a speaker's rows together (most recordings first)
    rows, tot = {}, {}
    for k in sorted(index):
        t = index[k][1]; m = meta.get(t) or {}; ck = (speaker(m, t), m.get('license') or '')
        r = rows.setdefault(ck, {'by': ck[0], 'lic': ck[1], 'url': m.get('licenseUrl') or '', 'n': 0}); r['n'] += 1; tot[ck[0]] = tot.get(ck[0], 0) + 1
    credits = sorted(rows.values(), key=lambda r: (-tot[r['by']], r['by'].lower(), -r['n'], r['lic']))
    cid = {(r['by'], r['lic']): i for i, r in enumerate(credits)}
    w = {k: [index[k][0], cid[(speaker(meta.get(index[k][1]) or {}, index[k][1]), (meta.get(index[k][1]) or {}).get('license') or '')]] for k in sorted(index)}
    json.dump({'w': w, 'credits': credits}, io.open(repo + '/data/audio.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump({k: {'file': index[k][0], 'title': index[k][1]} for k in sorted(index)}, io.open(work + '/audio/sources.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    with io.open(repo + '/audio/SOURCES.txt', 'w', encoding='utf-8', newline='\n') as f:
        f.write('Recordings of Russian words from Wikimedia Commons (https://commons.wikimedia.org), used under the licence of each file.\n')
        f.write('Recordings were trimmed, levelled and converted to MP3. Some also have noise reduction (tools/content/word-trims.json). Columns: file, word, Commons page, speaker, licence, licence text.\n\n')
        for k in sorted(index):
            t = index[k][1]; m = meta.get(t) or {}
            word = (plan.get(k) or {}).get('word') or (parse_title(t) or [k])[0]
            f.write('\t'.join([index[k][0] + '.mp3', word.replace(A, ''), t, speaker(m, t), m.get('license') or '', m.get('licenseUrl') or '']) + '\n')
    keep = {v[0] + '.mp3' for v in index.values()}
    gone = sorted(n for n in os.listdir(outdir) if n.endswith('.mp3') and n not in keep)
    for n in gone: os.remove(outdir + '/' + n)              # a file no word uses any more (git keeps the old ones)
    tot = sum(os.path.getsize(outdir + '/' + n) for n in os.listdir(outdir))
    print('recordings', len(index), 'new files', len(made), 'removed files', len(gone), 'bytes', tot)
    for k, fid, why in made: print('  made', fid, k, '-', why)
    for n in gone: print('  removed', n)
    for k, why in notes: print('  note', k, '-', why)
    # coverage of the official word lists, so gaps stay visible: an entry counts when the whole of it or every form has a recording
    c = json.load(io.open(repo + '/data/course.json', encoding='utf-8')); per = []
    for n in sorted(c['vocab'], key=int):
        hit = 0
        for r in c['vocab'][n]:
            s = re.sub(r'\([^)]*\)|\[[^\]]*\]|\+\s*[A-Za-z.]+|[A-Za-z.]+', ' ', r[0])
            s = re.sub(r',\s*-[а-яё' + A + r']+(?:\s*,\s*-?[а-яё' + A + r']{1,3})*', ' ', s)
            parts = [key(p.strip(' .,!?…:;«»"–-')) for p in re.split(r'\s*(?:/|,|;|–| - )\s*', s) if p.strip(' .,!?…:;«»"–-')]
            hit += bool(parts) and (key(' '.join(parts)) in w or all(p in w for p in parts))
        per.append('L%s %d/%d' % (n, hit, len(c['vocab'][n])))
    print('word lists with a recording:', ' '.join(per))

if __name__ == '__main__':
    c = sys.argv[1]
    if c == 'index': cmd_index(sys.argv[2])
    elif c == 'match': cmd_match(sys.argv[2], sys.argv[3])
    elif c == 'download': cmd_download(sys.argv[2])
    elif c == 'encode': cmd_encode(sys.argv[2], sys.argv[3], '--only-shipped' in sys.argv[4:])
