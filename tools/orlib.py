"""OpenRussian helpers: accented-form lookup built from the CSV tables."""
import csv, io, re, os, sys, pickle
A = '́'
VOW = 'аеёиоуыэюяАЕЁИОУЫЭЮЯ'
csv.field_size_limit(10**8)
def acc(s):
    """OpenRussian apostrophe notation -> combining acute."""
    return re.sub(r"([" + VOW + r"])'", r'\1' + A, s or '').replace("'", '')
def bare(s): return (s or '').replace(A, '').replace("'", '')
def key(s): return bare(s).lower().replace('ё', 'е')
def nvow(s): return sum(1 for ch in s if ch in VOW)
LAT = {'á': 'а' + A, 'é': 'е' + A, 'ó': 'о' + A, 'ý': 'у' + A, 'Á': 'А' + A, 'É': 'Е' + A, 'Ó': 'О' + A}
def fixlat(v):
    """A few table rows spell a stressed vowel with a Latin letter (скачáть) or hold a damaged form: put them right."""
    if not isinstance(v, str) or not re.search('[а-яёА-ЯЁ]', v): return v
    v = re.sub(r'(?<=[а-яёА-ЯЁ])[áéóýÁÉÓ]|[áéóýÁÉÓ](?=[а-яёА-ЯЁ])', lambda m: LAT[m.group(0)], v)
    return v.replace('трū`х', 'трёх')
def fingerprint(d):
    """What the cache was made from: each CSV file's size and time, and this file's own code (a fix to fixlat must rebuild it)."""
    st = [(n, os.path.getsize(os.path.join(d, n + '.csv')), int(os.path.getmtime(os.path.join(d, n + '.csv')))) for n in ('nouns', 'verbs', 'adjectives', 'others')]
    import hashlib
    return [st, hashlib.sha256(open(__file__, 'rb').read()).hexdigest()[:16]]
def load(d):
    """The tables, from the cache or2.pickle beside them while it was made from the same CSV files by the same code, else rebuilt."""
    cache, fp = os.path.join(d, 'or2.pickle'), fingerprint(d)
    if os.path.exists(cache):
        try:
            data = pickle.load(open(cache, 'rb'))
            if data.get('fp') == fp: return data
        except Exception: pass
    T = {}
    for name in ('nouns', 'verbs', 'adjectives', 'others'):
        with io.open(os.path.join(d, name + '.csv'), encoding='utf-8', newline='') as f:
            T[name] = [{k: fixlat(v) for k, v in r.items()} for r in csv.DictReader(f, delimiter='\t', quoting=csv.QUOTE_NONE)]
    forms = {}   # key -> set(accented forms)
    def add(s):
        for part in re.split(r'[,;/\s]+', s or ''):
            part = part.strip('()[]-')
            if not part or not re.search('[а-яёА-ЯЁ]', part): continue
            a = acc(part)
            forms.setdefault(key(a), set()).add(a.lower())
    for name, rows in T.items():
        for r in rows:
            for k, v in r.items():
                if k is None or not isinstance(v, str): continue
                if k in ('bare', 'translations_en', 'translations_de', 'gender', 'partner', 'animate', 'indeclinable', 'sg_only', 'pl_only', 'aspect'): continue
                add(v)
    lemma = {n: {} for n in T}
    for name, rows in T.items():
        for r in rows: lemma[name].setdefault(key(r['accented'] or r['bare']), []).append(r)
    data = {'forms': forms, 'lemma': lemma, 'fp': fp}
    tmp = cache + '.%d.tmp' % os.getpid()               # several builders may run at once: the cache is replaced whole, never half written
    with open(tmp, 'wb') as f: pickle.dump(data, f)
    os.replace(tmp, cache)
    return data
def ranked(d):
    """OpenRussian's ranked word list, saved by fetch_or_api.py in <d>/api/pages: key -> [(rank, pos, accented, [short senses])].
    Empty when the folder has no such pages (the builders then fall back to the CSV tables)."""
    api = os.path.join(d, 'api', 'pages'); cache = os.path.join(d, 'api', 'ranked.pickle')
    if not os.path.isdir(api): return {}
    import glob, json
    files = sorted(glob.glob(os.path.join(api, '*.json')))
    if os.path.exists(cache) and os.path.getmtime(cache) >= max(os.path.getmtime(f) for f in files): return pickle.load(open(cache, 'rb'))
    out = {}
    for f in files:
        for e in json.load(io.open(f, encoding='utf-8'))['result']['entries']:
            tr = [' '.join(t.split()) for t in (e.get('majorTranslations') or e.get('translations') or []) if t and t.strip()]
            if e.get('bare') and tr: out.setdefault(key(e['bare']), []).append((e['rank'], e.get('pos') or 'other', acc(e.get('accented') or e['bare']), tr))
    pickle.dump(out, open(cache, 'wb'))
    return out
