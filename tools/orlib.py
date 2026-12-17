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
def load(d):
    cache = os.path.join(d, 'or2.pickle')
    if os.path.exists(cache): return pickle.load(open(cache, 'rb'))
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
    data = {'forms': forms, 'lemma': lemma}
    pickle.dump(data, open(cache, 'wb'))
    return data
