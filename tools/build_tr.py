"""Build the Translation mode (data/tr/*.json) from tools/content/tr/*.txt.

    python tools/build_tr.py [--src <folder>] [--out <folder>] [--report] [<folder with the OpenRussian CSV files>]

Source files are named by lesson: t7.txt, or t7a.txt (grammar) + t7b.txt (vocabulary), which are merged in that order.
Their format is described at the top of tools/tr_check.mjs, and that script checks them; this one only builds, and it never
stops at a bad file: an item it cannot read is left out with a warning that names the file and the line.

  data/tr/index.json     {v, total, lessons: {lesson: {n, d: [difficulty 1, 2, 3], secs: [[key, title, description, items, [d1, d2, d3], [ids1, ids2, ids3]]]}}}
                         ids1..3 are the ids of a section's sentences of difficulty 1, 2 and 3, run together: the app chooses a round
                         from the index alone and then loads only the lessons it needs
  data/tr/t<lesson>.json {n, secs: [[key, title, description]], items: [[id, section, Russian, English, [r: patterns], [e: patterns], difficulty, note, [W: words]]]}

An id is four characters made from the words of the Russian sentence, so progress survives a rebuild (and a change of punctuation).
The Russian sentence gets its stress marks from the stress routine of build_lab.py (the same order of trust: the course's own word
lists, then OpenRussian, then the words around a form with two readings). Without the OpenRussian folder, or for a word the routine
cannot settle, the word stays unmarked. A word of the lesson named on a W: line is kept as its number in data/course.json;
a word of another lesson as "lesson.number". --report lists the words that stayed without a stress mark.
"""
import sys, os, io, re, json, glob, hashlib, base64, unicodedata, time
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)

args = sys.argv[1:]; SRC = os.path.join(ROOT, 'tools', 'content', 'tr'); OUT = os.path.join(ROOT, 'data', 'tr'); ORDIR = None; REPORT = False
while args:
    a = args.pop(0)
    if a in ('--src', '--out') and args: v = os.path.abspath(args.pop(0)); SRC, OUT = (v, OUT) if a == '--src' else (SRC, v)
    elif a == '--report': REPORT = True
    elif a.startswith('--'): sys.exit('usage: python tools/build_tr.py [--src <folder>] [--out <folder>] [--report] [<OpenRussian folder>]')
    else: ORDIR = a
if not os.path.isdir(SRC): print('no such folder: ' + SRC); sys.exit(2)

warnings = []
def warn(where, msg): warnings.append(f'{where}: {msg}')

# ---------------------------------------------------------------- stress marks: the routine of build_lab.py
def load_stress(ordir):
    """build_lab.py is a script, not a module: run the part of it that comes before the Texts section is built."""
    path = os.path.join(HERE, 'build_lab.py'); src = io.open(path, encoding='utf-8').read()
    cut = src.find('# ---------------------------------------------------------------- wrong choices for a gap')
    if cut < 0: raise RuntimeError('the stress section of build_lab.py was not found')
    ns = {'__name__': 'build_lab_stress', '__file__': path}; argv = sys.argv; cwd = os.getcwd(); sys.argv = [path, ordir]
    try: exec(compile(src[:cut], path, 'exec'), ns)
    finally: sys.argv = argv; os.chdir(cwd)
    return ns
LAB = None
if ORDIR:
    try: LAB = load_stress(ORDIR)
    except BaseException as e: print(f'no stress marks: the OpenRussian tables could not be used ({type(e).__name__}: {e})'); LAB = None
else: print('no OpenRussian folder given: the Russian sentences are built without stress marks')
A = '\u0301'
def stressed(text, where):
    if not LAB: return text
    try: return LAB['stress'](text, where)
    except Exception as e: warn(where, f'stress marks left out ({type(e).__name__}: {e})'); return text

# ---------------------------------------------------------------- the same words the matcher compares (norm('ru') in js/trmatch.js)
LAT = str.maketrans('aeopcxy', 'аеорсху')
def rwords(s):
    s = unicodedata.normalize('NFC', re.sub('[\u0300\u0301]', '', s or '')).lower().replace('ё', 'е')
    s = re.sub(r'(\d),(?=\d{3}(?!\d))', r'\1', s); s = re.sub(r'(\d)[.:](?=\d)', r'\1 ', s)
    return [t.translate(LAT) if re.search('[а-я]', t) and re.search('[aeopcxy]', t) else t for t in re.split('[^a-z0-9а-я]+', s) if t]
def ident(words, used):      # as in build_lab.py: four characters of a hash, the next hash if they are taken
    h = hashlib.sha1(' '.join(words).encode()).digest(); i = 0
    while True:
        s = base64.urlsafe_b64encode(hashlib.sha1(h + bytes([i])).digest() if i else h).decode()[:4]
        if s not in used: used.add(s); return s
        i += 1

# ---------------------------------------------------------------- pattern syntax: the rules of parse() in js/trmatch.js
CLOSE = {'[': ']', '(': ')', '{': '}'}
def pattern_error(s):
    """What is wrong with a pattern, or None. Only the brackets are checked here; the app compiles every pattern itself."""
    n = len(s); pos = [0]
    words = lambda t: bool(re.search('[0-9a-zа-яё\u00e0-\u024f]', t, re.I))
    def seq(stop):
        buf = ''; nodes = 0
        while pos[0] < n:
            ch = s[pos[0]]
            if ch in stop: break
            if ch in CLOSE:
                if buf and not buf[-1].isspace(): raise ValueError(f'put a space before "{ch}"')
                nodes += words(buf); buf = ''; pos[0] += 1
                stops = '|]' if ch == '[' else '|)' if ch == '(' else ';}'; parts = [seq(stops)]
                while pos[0] < n and s[pos[0]] != CLOSE[ch]: pos[0] += 1; parts.append(seq(stops))
                if pos[0] >= n: raise ValueError(f'"{ch}" is never closed')
                pos[0] += 1
                if pos[0] < n and not re.match(r'[\s\]\)\}\|;.,!?:…"»]', s[pos[0]]): raise ValueError(f'put a space after "{CLOSE[ch]}"')
                if ch == '[' and len(parts) < 2: raise ValueError('[ ] needs at least two alternatives separated by |')
                if ch == '{' and len(parts) < 2: raise ValueError('{ } needs at least two parts separated by ;')
                if ch == '{' and len(parts) > 5: raise ValueError('{ } takes five parts at most')
                if ch == '{' and not all(parts): raise ValueError('{ } has an empty part')
                nodes += 1; continue
            if ch in ')]}': raise ValueError(f'"{ch}" without an opening bracket')
            if ch == '|': raise ValueError('"|" outside [ ]')
            buf += ch; pos[0] += 1
        return nodes + words(buf)
    try:
        seq('')
        if pos[0] < n: raise ValueError(f'unexpected "{s[pos[0]]}"')
    except ValueError as e: return str(e)
    except RecursionError: return 'too many brackets inside one another'
    return None

# ---------------------------------------------------------------- the course's words, for the W: lines
try: VOCAB = json.load(io.open(os.path.join(ROOT, 'data', 'course.json'), encoding='utf-8'))['vocab']
except Exception as e: VOCAB = None; print(f'data/course.json could not be read ({e}): the W: numbers are kept unchecked')
def words_of(tokens, lesson, where):
    out = []
    for tok in tokens:
        if not re.match(r'^(\d+\.)?\d+$', tok): warn(where, f'W: {tok} is not a word number'); continue
        les, _, num = tok.rpartition('.'); les = str(int(les)) if les else str(lesson); num = int(num)
        if VOCAB is not None and (les not in VOCAB or num >= len(VOCAB[les])): warn(where, f'W: {tok} is not a word of lesson {les}'); continue
        w = num if les == str(lesson) else f'{les}.{num}'
        if w not in out: out.append(w)
    return out
# A word named on a W: line appears in its sentence in some form (the start of one of its words). When most of a lesson's do not,
# its numbers point at the wrong entries: the word list in data/course.json changed under them, and the W: lines need renumbering.
def _stems(ru):
    t = re.sub(r'\([^)]*\)|\[[^\]]*\]|\+\s*\w+\.?', ' ', ru.replace(A, '').lower().replace('ё', 'е'))
    return [w[:4 if len(w) >= 5 else 3] for w in re.findall('[а-я]+', t) if len(w) >= 3]
def named_in(sentence, ru):
    st = _stems(ru); sw = re.findall('[а-я]+', sentence.replace(A, '').lower().replace('ё', 'е'))
    return not st or any(w.startswith(s) for s in st for w in sw)

# ---------------------------------------------------------------- reading one source file
def read_file(path, lesson, secs, items, used, seen, stats):
    name = os.path.basename(path)
    try: text = io.open(path, encoding='utf-8-sig').read()
    except Exception as e: warn(name, f'could not be read ({type(e).__name__}: {e})'); stats['unread'] += 1; return
    cur = None; sec = None
    def section(key, title, note, where):
        for i, s in enumerate(secs):
            if s[0] == key: return i      # the same key in the second file of a lesson (mix) continues the section
        secs.append([key, title, note]); return len(secs) - 1
    def close():
        nonlocal cur
        it, cur = cur, None
        if not it: return
        where = f'{name}:{it["line"]}'; stats['read'] += 1
        R, E = it.get('R', '').strip(), it.get('E', '').strip()
        why = ('no R: line' if not R else 'no E: line' if not E else 'R: has no Russian letters' if not re.search('[а-яё]', R, re.I) else 'E: has Russian letters' if re.search('[а-яё]', E, re.I)
               else 'R: or E: has brackets, which belong in r: and e: lines' if re.search(r'[\[\]{}|]', R + E) else 'E: has no words' if not re.search('[a-z0-9]', E, re.I) else '')
        if why: warn(where, 'item left out: ' + why); stats['skipped'] += 1; return
        w = rwords(R); k = ' '.join(w)
        if k in seen: warn(where, f'item left out: the same Russian sentence as {seen[k]}'); stats['dups'] += 1; return
        seen[k] = where
        si = sec if sec is not None else section('misc', 'Other sentences', '', where)
        if sec is None: warn(where, 'item before the first "# key | Title | description" header: filed under "Other sentences"')
        pats = {}
        for side in 're':
            pats[side] = []
            for ln, p in it[side]:
                err = pattern_error(p)
                if err: warn(f'{name}:{ln}', f'{side}: pattern left out: {err}'); stats['badpat'] += 1
                elif p not in pats[side]: pats[side].append(p)
        d = it.get('D')
        if d not in (1, 2, 3): d = 1 if len(w) <= 5 else 2 if len(w) <= 10 else 3; warn(where, f'{"no D: line" if it.get("D") is None else "D: is not 1, 2 or 3"}: taken as {d} from the length')
        if not re.search('[' + A + ']', R): R = stressed(R, where)
        ws = words_of(it.get('W', []), lesson, where)
        for x in ws if VOCAB is not None else []: les, _, num = str(x).rpartition('.'); stats['wn'] += 1; stats['wmiss'] += not named_in(R, VOCAB[les or str(lesson)][int(num)][0])
        items.append([ident(w, used), si, R, E, pats['r'], pats['e'], d, it.get('N', '').strip(), ws])
    for ln, raw in enumerate(text.split('\n'), 1):
        line = raw.strip()
        if not line: close(); continue
        if line.startswith('//'): continue
        if line.startswith('#'):
            close(); p = [x.strip() for x in line[1:].split('|')]
            if len(p) < 2 or not re.match(r'^[a-z0-9][a-z0-9.\-]*$', p[0]) or not p[1]: warn(f'{name}:{ln}', 'a header is "# key | Title | description"; the sentences under it stay in the section before'); continue
            sec = section(p[0], p[1], ' | '.join(p[2:]).strip(), f'{name}:{ln}'); continue
        m = re.match(r'^([RrEeNDW]):\s*(.*)$', line)
        if not m: warn(f'{name}:{ln}', f'line not understood: "{line[:50]}"'); continue
        k, v = m.group(1), m.group(2).strip()
        if k == 'R' and cur and 'R' in cur: warn(f'{name}:{ln}', 'a second R: line with no blank line before it: taken as the start of the next item'); close()
        if cur is None: cur = {'line': ln, 'r': [], 'e': []}
        if k in 're':
            if v: cur[k].append((ln, v))
        elif k == 'D': cur['D'] = int(v) if v in ('1', '2', '3') else 0
        elif k == 'W': cur['W'] = cur.get('W', []) + [x for x in re.split(r'[\s,]+', v) if x]
        else:
            if k in cur and k != 'N': warn(f'{name}:{ln}', f'two {k}: lines in one item: the last one is used')
            cur[k] = v
    close()

# ---------------------------------------------------------------- build
def save_json(path, obj):
    """Written whole or not at all. A file another program holds for a moment (Windows answers Errno 22 or 13) is tried again."""
    text = json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
    for i in range(6):
        try:
            with io.open(path + '.tmp', 'w', encoding='utf-8', newline='\n') as f: f.write(text)
            os.replace(path + '.tmp', path); return
        except OSError:
            if i == 5: raise
            time.sleep(.5)
groups = {}
for path in sorted(glob.glob(os.path.join(SRC, '*.txt'))):
    m = re.match(r'^t(\d+)([a-z]?)\.txt$', os.path.basename(path))
    if not m: print('skipped', os.path.basename(path), '(a source file is t<lesson>.txt or t<lesson>a.txt, t<lesson>b.txt)'); continue
    groups.setdefault(int(m.group(1)), []).append((m.group(2), path))
os.makedirs(OUT, exist_ok=True)
index = {'v': 1, 'total': 0, 'lessons': {}}; keep = {'index.json'}; seen = {}
stats = {'read': 0, 'skipped': 0, 'dups': 0, 'badpat': 0, 'unread': 0, 'wn': 0, 'wmiss': 0}; tot_d = [0, 0, 0]; tot_secs = 0; tot_pat = 0; files = 0; bare_words = []
for n in sorted(groups):
    secs, items, used = [], [], set(); w0 = (stats['wn'], stats['wmiss'])
    for _, path in sorted(groups[n]):
        files += 1
        try: read_file(path, n, secs, items, used, seen, stats)
        except Exception as e: warn(os.path.basename(path), f'the rest of the file was left out ({type(e).__name__}: {e})'); stats['unread'] += 1
    wn, wm = stats['wn'] - w0[0], stats['wmiss'] - w0[1]
    if wn >= 10 and wm > wn / 2: warn(f't{n}', f'{wm} of {wn} words named on W: lines are not in their sentences: the numbers look shifted (did the word list in data/course.json change?)')
    if not items: continue
    live = [i for i in range(len(secs)) if any(it[1] == i for it in items)]      # a section whose items were all left out is not listed
    for it in items: it[1] = live.index(it[1])
    secs = [secs[i] for i in live]
    cnt = [[0, 0, 0] for _ in secs]; sid = [['', '', ''] for _ in secs]
    for it in items: cnt[it[1]][it[6] - 1] += 1; sid[it[1]][it[6] - 1] += it[0]; tot_d[it[6] - 1] += 1; tot_pat += len(it[4]) + len(it[5])
    fn = f't{n}.json'; keep.add(fn); tot_secs += len(secs)
    save_json(os.path.join(OUT, fn), {'n': n, 'secs': secs, 'items': items})
    index['lessons'][str(n)] = {'n': len(items), 'd': [sum(c[i] for c in cnt) for i in range(3)], 'secs': [s + [sum(c), c, i] for s, c, i in zip(secs, cnt, sid)]}
    for it in items: bare_words += [t.lower() for t in re.findall('[а-яёА-ЯЁ' + A + ']+', it[2]) if sum(ch in 'аеёиоуыэюяАЕЁИОУЫЭЮЯ' for ch in t) >= 2 and A not in t and 'ё' not in t.lower()]
    index['total'] += len(items)
for f in os.listdir(OUT):
    if re.match(r'^t\d+\.json$', f) and f not in keep: os.remove(os.path.join(OUT, f))
save_json(os.path.join(OUT, 'index.json'), index)

bare_set = sorted(set(bare_words))
print(f"translation sentences {index['total']} in {len(index['lessons'])} lessons and {tot_secs} sections, from {files} files | difficulty 1/2/3 = {'/'.join(map(str, tot_d))} | {tot_pat} patterns"
      f" | left out: {stats['unread']} unreadable files, {stats['skipped']} unreadable items, {stats['dups']} repeated sentences, {stats['badpat']} patterns"
      + (f" | stress: {len(bare_words)} words left unmarked ({len(bare_set)} different)" if LAB else ' | no stress marks') + f" | warnings {len(warnings)}")
for w in warnings: print('  WARNING', w)
if REPORT and bare_set: print('  without a stress mark:', ', '.join(bare_set))
