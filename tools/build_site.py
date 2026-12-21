"""Stamp a version and write the offline file lists.

    python tools/build_site.py            (run from the repository root after any change)

Writes data/assets.json (what the app can save for offline use) and sw.js (the service worker with the app-shell list).
"""
import os, json, hashlib, io, datetime, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

def files(d, exts):
    out = []
    for base, _, names in os.walk(d):
        for n in sorted(names):
            if n.lower().endswith(exts): out.append(os.path.join(base, n).replace('\\', '/'))
    return sorted(out)
def sha(path):
    return hashlib.sha256(open(path, 'rb').read()).hexdigest()[:16]

# ----- examples: one attested sentence for each vocabulary card (data/examples.json) ---------------------------
# js/drills.js hooks.exampleFor looks a card up as "<card lesson>:<headword>" (headAcc; the whole entry for a phrase),
# and only when data/sentences.json has nothing under that headword. So each key here is a card's own lookup key.
# A card takes a sentence that holds a form of its own word: from its lesson's drills (data/lab/s*.json) or Phrases
# (data/sentences.json) first, else from the nearest earlier lesson, never from a later one. A form counts when the
# tables give it (dict.json, the verb tables) or when a drill answer is filed under that word; matching is by lemma,
# not by the drill's hint, so pair entries ("убива́ть / уби́ть"), phrases and either member of a pair all find theirs.
ACU = '\u0301'
RUW = '[а-яёА-ЯЁ' + ACU + '-]+'
def normal(word): return word.replace(ACU, '').lower().replace('ё', 'е')
def low(word): return word.replace(ACU, '').lower()
def vowels(word): return len(re.findall('[аеёиоуыэюя]', word.lower()))
def sk(word):                       # lower case with its stress; a word of one vowel carries none
    w = word.lower().strip('-'); return w.replace(ACU, '') if vowels(w) < 2 else w
def head_acc(ru):                   # js/drills.js headAcc
    s = re.sub(r'\([^)]*\)|\[[^\]]*\]', ' ', ru); s = re.sub(r'\+\s*[A-Za-z.]+', ' ', s)
    s = re.split(r'\s*(?:/|,|;|–| - )\s*', s)[0]; s = re.sub(r'[A-Za-z.!?…:«»"]+', ' ', s); s = re.sub(r'\s+', ' ', s).strip()
    return s if re.fullmatch(RUW, s) else ''
def headword(ru):                   # js/util.js headword
    s = re.sub(r'\+\s*[A-Za-z.]+', ' ', re.sub(r'\([^)]*\)|\[[^\]]*\]', ' ', ru.replace(ACU, '')))
    s = re.sub(r'\s+', ' ', re.sub(r'[A-Za-z.]+', ' ', re.split(r'\s*(?:/|,|;|–| - )\s*', s)[0]))
    return re.sub(r'^[\s.,!?…:;«»"+-]+|[\s.,!?…:;«»"+-]+$', '', s)
STOPW = set('the and for with from one its his her not also very smb smth someone something about into out off etc'.split())
def gloss_words(en):                # js/data.js glossWords: the words of an English gloss that say what it means
    return {w for w in re.findall('[a-z]{3,}', re.sub(r'\([^)]*\)|\[[^\]]*\]', ' ', str(en).lower())) if w not in STOPW}
def card_parts(ru):
    """The alternatives of an entry ("де́лать / сде́лать", "мой, моя́, моё"), each a list of [word, gap]: how many other
    words a sentence may put after it. A note, a number or "…" holds a place (у (+ Gen.) температу́ра, в 5 часо́в);
    otherwise one word may come between (сдава́л э́тот экза́мен), none after a preposition. "-ая" ending lists are dropped;
    a one-word alternative to a phrase replaces its last word ("ей нра́вится / нра́вятся", "по предвари́тельным оце́нкам / да́нным");
    ", что" goes on the phrase ("несмотря́ на то, что…")."""
    s = re.sub(r'\([^)]*\)|\[[^\]]*\]|\+\s*[A-Za-z.]+|[A-Za-z]+\.?\s*\+|\d+|…|\.\.\.', ' § ', ru)
    s = re.sub(r',\s*(?=(?:что|чтобы|как|когда|если|где|куда)\b)', ' ', s, flags=re.I)
    parts = []
    for p in re.split(r'\s*(?:/|,|;|–| - )\s*', s):
        words = []
        for t in re.findall(RUW + '|§', p):
            if t == '§':
                if words: words[-1][1] = 2
            elif t.strip('-') and not t.startswith('-'): words.append([t, 0 if low(t) in PREPS else 1])
        if len(words) == 1 and parts and len(parts[-1]) > 1: words = [list(w) for w in parts[-1][:-1]] + words
        if words: parts.append(words)
    return parts
ADJ = ('ый', 'ий', 'ой', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие')
def guess(word, pos):               # endings for a word the tables lack (государственный, страх, почтовое in a phrase); plain spellings
    w = low(word); b = w[:-2]
    if w.endswith(ADJ) and pos != 'n':
        return {b + e for e in ('ый', 'ий', 'ой', 'ого', 'его', 'ому', 'ему', 'ым', 'им', 'ом', 'ем', 'ая', 'яя', 'ую', 'юю', 'ое', 'ее', 'ые', 'ие', 'ых', 'их', 'ыми', 'ими')}
    if pos not in ('n', None) or len(w) < 4: return set()
    if w.endswith(('а', 'я')): return {w[:-1] + e for e in ('а', 'я', 'ы', 'и', 'е', 'у', 'ю', 'ой', 'ей', 'ам', 'ям', 'ами', 'ями', 'ах', 'ях', '')}
    if w.endswith(('о', 'е')): return {w[:-1] + e for e in ('о', 'е', 'а', 'я', 'у', 'ю', 'ом', 'ем', 'и', 'ам', 'ям', 'ами', 'ями', 'ах', 'ях', '', 'й')}
    if w.endswith(('ь', 'й')): return {w[:-1] + e for e in ('ь', 'й', 'я', 'и', 'ю', 'ем', 'ём', 'ью', 'е', 'ей', 'ев', 'ям', 'ями', 'ях')}
    if re.search('[бвгджзклмнпрстфхцчшщ]$', w): return {w + e for e in ('', 'а', 'у', 'ом', 'ем', 'е', 'ы', 'и', 'ов', 'ей', 'ам', 'ами', 'ах')}
    return set()
PREPS = {'в', 'во', 'на', 'с', 'со', 'к', 'ко', 'у', 'о', 'об', 'от', 'из', 'за', 'по', 'до', 'для', 'без', 'при', 'про', 'под', 'над', 'перед', 'через', 'между', 'после', 'возле', 'около', 'вокруг', 'среди', 'против'}

def sense_examples():
    """Link a sentence to the card ID, not to an accent-folded headword.
    Each source is either an authored pair or a lesson-local Translation ID.
    A broken reference or gap must fail the build rather than leave a blank."""
    course = json.load(io.open('data/course.json',encoding='utf-8'))
    ids, by_lesson, out = set(), {}, {}
    for lesson,rows in course['vocab'].items():
        for i,row in enumerate(rows):
            cid = 'v:' + lesson + ':' + row[0].replace(ACU,'')
            if cid in ids: cid += '#' + str(i)
            ids.add(cid)
    refs = json.load(io.open('tools/content/card-examples.json',encoding='utf-8'))
    for cid,ref,target,*authored in refs:
        if cid not in ids or cid in out: raise ValueError('Unknown or repeated example card: '+cid)
        lesson = cid.split(':')[1]
        if ref:
            if lesson not in by_lesson:
                with io.open('data/tr/t'+lesson+'.json',encoding='utf-8') as src:
                    by_lesson[lesson] = {r[0]:r[2:4] for r in json.load(src)['items']}
            ru,en = by_lesson[lesson][ref]
        else:
            ru,en = authored
        if not re.search(r'(?<![\ẃ-])'+re.escape(target)+r'(?![\ẃ-])',ru) or ru.strip('.?!')==target:
            raise ValueError('Invalid example gap: '+cid+' / '+target+' / '+ru)
        out[cid] = [ru,en,target,ref]
    return out

def build_examples(senses):
    course = json.load(io.open('data/course.json', encoding='utf-8')); dic = json.load(io.open('data/dict.json', encoding='utf-8'))
    # the cards, as js/data.js indexData makes them: official words, then "come across" words that are no official card (the same
    # Russian, or the same headword with an English that shares a word: officialFor). A card with its own example (x.ex) shows that.
    cards, official, by_head, xcards = [], {}, {}, {}
    for n in sorted(course['vocab'], key=int):
        for i,r in enumerate(course['vocab'][n]):
            cid = 'v:'+n+':'+r[0].replace(ACU,'')
            if normal(r[0]) in official and any(x.get('id')==cid for x in official[normal(r[0])]): cid += '#'+str(i)
            c = {'n': int(n), 'ru': r[0], 'en': r[1], 'x': (r[4] if len(r) > 4 else None) or {}, 'k': r[2] or 0, 'pos': r[3]}; cards.append(c); c['id'] = cid
            official.setdefault(normal(r[0]), []).append(c); by_head.setdefault(normal(headword(r[0])), []).append(c)
    def official_for(key, ru, en):
        same = official.get(key, []); near = same + [c for c in by_head.get(normal(headword(ru)), []) if c not in same]
        return next((c for c in near if gloss_words(c['en']) & gloss_words(en)), same[0] if same else None)
    for sec in ('extra', 'news'):   # the news words (course.json "news") are cards made the same way, after the "come across" words
        for n in sorted(course.get(sec) or {}, key=int):
            for r in course[sec][n]:
                if official_for(normal(r[0]), r[0], r[1]) or normal(r[0]) in xcards: continue
                xcards[normal(r[0])] = c = {'n': int(n), 'ru': r[0], 'en': r[1], 'x': (r[4] if len(r) > 4 else None) or {}, 'k': 2, 'pos': r[3]}; cards.append(c)
    for c in cards: c['key'] = normal(head_acc(c['ru']) or c['ru']); c['parts'] = card_parts(c['ru'])
    # every form of a word, by lemma: the noun and adjective tables (not the neuter short form or the comparative, which
    # are the adverbs тепло́, бы́стро), the verb tables, and each one-word headword as a form of itself
    table = {}
    def add(lem, cells, into=table):
        into.setdefault(lem, set()).update(sk(w) for cell in cells if cell for w in re.findall(RUW, cell) if w.strip('-'))
    for lem, r in dic['n'].items(): add(lem, (r[3] or []) + (r[4] or []))
    for lem, r in dic['a'].items(): add(lem, [r[1][0], r[1][1], r[1][3]] + [f for g in r[2] for f in g])
    also = {}                       # the left-out forms still tell a homograph: су́ше is also сухо́й
    for lem, r in dic['a'].items(): add(lem, [r[0], r[1][2]], also)
    for inf, v in course['verbs'].items(): add(normal(inf), [v['i']] + v['np'] + v['pa'] + v['im'])
    for c in cards:
        for p in c['parts']:
            if len(p) == 1: add(normal(p[0][0]), [p[0][0]])
    owner = {}                      # spelling -> the lemmas whose tables hold it
    for lem, fs in list(table.items()) + list(also.items()):
        for f in fs: owner.setdefault(f, set()).add(lem)
    variants = {}                   # spelling without stress -> its stressed spellings: more than one is a homograph (до́ма / дома́)
    for f in owner: variants.setdefault(low(f), set()).add(f)
    # the sentences: drill items with the gap filled in, and the Phrases
    sents = []
    for name in files('data/lab', ('.json',)):
        if not re.search(r'/s\d+\.json$', name): continue
        lesson = json.load(io.open(name, encoding='utf-8'))
        for it in lesson['items']:
            text, answer, hint, en = it[2], it[3], it[4], it[6]
            if not en or answer == '—' or '{}' not in text: continue
            at = text.index('{}')
            sents.append({'n': lesson['n'], 'ru': text.replace('{}', answer, 1), 'en': en, 'gap': (at, at + len(answer)), 'hint': hint, 'ans': answer,
                          'tag': lesson['tags'][it[1]][0], 'source': ['drill',lesson['n'],it[0]]})
    sidx = set()                    # headwords js/drills.js finds in data/sentences.json before it looks here
    for n, rows in json.load(io.open('data/sentences.json', encoding='utf-8')).items():
        for line, r in enumerate(rows,1):
            m = re.search(r'\{([^}]+)\}', r[0])
            if len(r) > 2 and r[2] or m: sidx.add(normal(r[2] if len(r) > 2 and r[2] else m.group(1)))
            at = m.start() if m else 0
            sents.append({'n': int(n), 'ru': r[0].replace('{', '').replace('}', ''), 'en': r[1], 'gap': (at, at + len(m.group(1))) if m else (0, 0), 'tag': '', 'source': ['phrase',int(n),line]})
    # a drill answer is a form of the word its hint names, unless it belongs to another word (по-испа́нски -> испа́нский язы́к,
    # англича́нин -> англича́нка, тёплый -> тепло́); for a pair hint, of the member it resembles most
    attested = {}
    for s in sents:
        hint = s.get('hint') or ''
        if not hint or re.search('[A-Za-z0-9←→]', hint) or not re.fullmatch(RUW, s['ans']): continue
        a = sk(s['ans']); lems = [normal(h) for h in re.split(r'\s*/\s*', hint) if re.fullmatch(RUW, h.strip())]
        if not lems or any(a in table.get(l, ()) for l in lems): continue
        if owner.get(a) or any(l in dic['n'] or l in dic['a'] for l in lems): continue
        share = lambda l, b=normal(a): next((i for i, (x, y) in enumerate(zip(l, b)) if x != y), min(len(l), len(b)))     # letters in common at the start
        best = max(share(l) for l in lems)
        if best >= min(3, len(normal(a))):
            for l in lems:
                if share(l) == best: attested.setdefault(l, set()).add(a)
    first = {}                      # spelling -> the first lesson that teaches it
    for c in cards:
        if c['k'] == 2: continue
        for p in c['parts']:
            for w in p:
                for f in table.get(normal(w[0]), {sk(w[0])}): first[low(f)] = min(first.get(low(f), 99999), c['n'])
    heads = {sk(p[0][0]) for c in cards for p in c['parts'] if len(p) == 1}
    # an index of the sentences by spelling, stressed and plain
    by_sk, by_low = {}, {}
    for i, s in enumerate(sents):
        s['tok'] = [(m.start(), m.end(), m.group()) for m in re.finditer(RUW, s['ru']) if m.group().strip('-')]
        for _, _, t in s['tok']: by_sk.setdefault(sk(t), set()).add(i); by_low.setdefault(low(t), set()).add(i)

    def forms_of(c, word, phrase):
        """The spellings that count as this word: its lemma's forms. In a phrase only a dictionary form inflects (сдава́ть
        экза́мен, почто́вое отделе́ние); a form such as мо́жет in «мо́жет быть» must stand as written."""
        lems = {normal(word)} | ({c['x']['l']} if not phrase and len(c['parts']) == 1 and c['x'].get('l') else set())
        adj = phrase and low(word).endswith(ADJ) and not any(l in table for l in lems)
        if adj: lems |= {l for l in owner.get(sk(word), ()) if l in dic['a']}
        strong = {sk(word)}.union(*(table.get(l, set()) for l in lems)); weak = set().union(*(attested.get(l, set()) for l in lems)) - strong
        if len(strong) == 1 and not weak and (adj or not phrase and c['pos'] in ('n', 'a')): weak = guess(word, 'a' if phrase else c['pos']) - {low(word)}
        return strong, weak
    def hit(tok, strong, weak):     # 3 table form with its stress, 2 the same without a mark (or with a wrong one), 1 a drill answer or a guess
        t = sk(tok); lt = low(tok)
        if t in strong: return 3
        if t in weak or lt in weak and not owner.get(t) and len(variants.get(lt, ())) < 2: return 1
        for f in strong:
            if low(f) == lt and len(variants.get(lt, ())) < 2: return 2
        return 0
    def candidates(forms):
        strong, weak = forms; out = set()
        for f in strong | weak:
            out |= by_sk.get(f, set())
            if len(variants.get(low(f), ())) < 2: out |= by_low.get(low(f), set())
        return out

    examples, used, report, tag_used = {}, {}, {}, {}
    for c in cards:
        n, k = c['n'], c['key']; ek = str(n) + ':' + k
        if ek in examples or k in sidx or not c['parts'] or c['x'].get('ex'): continue
        own = {sk(w) for p in c['parts'] for w, _ in p}
        lems_all = {normal(w) for p in c['parts'] for w, _ in p} | {normal(v) for v in c['x'].get('v') or []} | ({c['x']['l']} if c['x'].get('l') else set())
        preps = {w for w in re.findall(r'([а-яё]+)\s*\+', c['ru'].lower()) if w in PREPS} - own      # отлича́ться (от + Gen.)
        best = None
        for p in c['parts']:
            fs = [forms_of(c, w, len(p) > 1) for w, _ in p]
            pool = set.intersection(*(candidates(f) for f in fs))
            for i in pool:
                s = sents[i]
                if s['n'] > n or len(s['tok']) <= len(p): continue        # never a later lesson; «С Но́вым го́дом!» alone repeats the card
                toks = s['tok']; hits = [[hit(t, *f) for _, _, t in toks] for f in fs]
                def place(w, j0, picks):    # every in-order placement of the words, each within its gap of the one before
                    if w == len(fs): yield picks; return
                    for j in (range(len(toks)) if not w else range(j0 + 1, min(len(toks), j0 + 2 + p[w - 1][1]))):
                        if hits[w][j]: yield from place(w + 1, j, picks + [j])
                inside = lambda js: toks[js[0]][0] < s['gap'][1] and toks[js[-1]][1] > s['gap'][0]
                js = max(place(0, -1, []), key=lambda js: (min(hits[w][j] for w, j in enumerate(js)) + 4 * inside(js), -js[0]), default=None)
                if js:
                    target = s['ru'][toks[js[0]][0]:toks[js[-1]][1]] if js[-1] - js[0] == len(js) - 1 else ''
                    score = min(hits[w][j] for w, j in enumerate(js)) + 4 * inside(js)
                    score += 1 if all(sk(toks[j][2]) in own for j in js) else 0
                    score -= 2 if len(p) == 1 and sk(toks[js[0]][2]) in heads - own else 0      # о́сенью is a card of its own
                    score -= 1 if len(p) == 1 and owner.get(sk(toks[js[0]][2]), set()) - lems_all else 0   # су́ше: also сухо́й
                    size = len(toks); score -= 2 if size <= 3 else 1 if size == 4 else max(0, size - 12) / 2   # «Ты танцу́ешь?» says little
                    score -= 1 if s['tag'].startswith(('gp', 'amount', 'num')) else 0          # counting frames: «шесть военкома́тов»
                    score -= 0.75 * tag_used.get((n, s['tag']), 0) if s['tag'] else 0          # a lesson's cards show varied patterns, not one drill's frame («В X мно́го Y»)
                    score -= min(3, sum(0.5 for _, _, t in toks if ACU not in t and 'ё' not in t.lower() and vowels(t) > 1))
                    score -= min(3, sum(1 for _, _, t in toks if first.get(low(t), 0) > n and sk(t) not in own))
                    score += (5 if preps & {low(t) for _, _, t in toks[js[-1] + 1:js[-1] + 3]} else 1 if preps & {low(t) for _, _, t in toks} else 0) if preps else 0   # the government the card marks: «отлича́ется от»
                    score -= 1.5 * used.get((n, i), 0)
                    rank = (s['n'] != n, -score, n - s['n'], i)
                    if best is None or rank < best[0]: best = (rank, i, target)
        if best:
            _, i, target = best; s = sents[i]; used[(n, i)] = used.get((n, i), 0) + 1; tag_used[(n, s['tag'])] = tag_used.get((n, s['tag']), 0) + 1
            examples[ek] = [s['ru'], s['en'], target or None, s['source']]
    # Remove a fallback only if no other card still uses that key.
    used_keys = {str(c['n'])+':'+c['key'] for c in cards if c.get('id') not in senses}
    examples = {k:v for k,v in examples.items() if k in used_keys}
    for c in cards:                 # official cards per lesson: how many have an example here or in Phrases
        if c['k'] != 2: r = report.setdefault(c['n'], [0, 0]); r[0] += 1; r[1] += c.get('id') in senses or bool(c['x'].get('ex')) or c['key'] in sidx or str(c['n']) + ':' + c['key'] in examples
    return examples, report

import sys
CHECK, STALE = '--check' in sys.argv[1:], []    # --check: build everything in memory, write nothing, list the files that differ
def put(path, text):
    if CHECK:
        if not os.path.exists(path) or io.open(path, encoding='utf-8', newline='').read() != text: STALE.append(path)
    else:
        with io.open(path, 'w', encoding='utf-8', newline='\n') as out: out.write(text)
senses = sense_examples()
put('data/card-examples.json',json.dumps(senses, ensure_ascii=False, separators=(',', ':')))
examples, ex_report = build_examples(senses)
put('data/examples.json', json.dumps(examples, ensure_ascii=False, separators=(',', ':')))
print('examples: %d of %d official cards have one (%d from here); per lesson: %s' % (sum(r[1] for r in ex_report.values()),
      sum(r[0] for r in ex_report.values()), len(examples), ' '.join('L%d %d/%d' % (n, r[1], r[0]) for n, r in sorted(ex_report.items()))))
# ----- end of examples

# A typed word which exists elsewhere in the course is a possible change of
# meaning. Never silently turn it into a different English word by distance.
words = set('horse house skirt shirt desert dessert affect effect accept except whether weather lose loose quiet quite thought though through'.split())
with open('data/course.json',encoding='utf-8') as f:
    course = json.load(f)
russian = set()
def add_ru_words(text):
    russian.update(re.findall('[а-я]+', text.replace('\u0301','').lower().replace('ё','е')))
for verb in course['verbs'].values():
    for part in ('np','pa','im'):
        add_ru_words(' '.join(w for w in verb.get(part,[]) if w))
for group in ('vocab','extra','news'):
    for rows in course.get(group,{}).values():
        for row in rows:
            add_ru_words(row[0])
            words.update(re.findall('[a-z]+', row[1].lower()))
for path in files('data/tr',('.json',)):
    with open(path,encoding='utf-8') as f:
        for row in json.load(f).get('items',[]):
            add_ru_words(' '.join([row[2],*(row[4] or [])]))
            words.update(re.findall('[a-z]+', ' '.join([row[3],*(row[5] or [])]).lower()))
put('js/lexicon.js', "// Generated by tools/build_site.py from course vocabulary, verb forms and translations.\n"
    "let en, ru;\n"
    "export const knownEnglish = word => (en ??= new Set('" + ' '.join(sorted(words)) + "'.split(' '))).has(word.toLowerCase());\n"
    "export const knownRussian = word => (ru ??= new Set('" + ' '.join(sorted(russian)) + "'.split(' '))).has(word.toLowerCase().replace(/ё/g,'е'));\n")

# OpenRussian.org (CC BY-SA 4.0), membership only. The 90,000 Dictionary
# entries load in chunks and live on CARDS' prototype. A backup must be
# verifiable before any chunk has been opened.
or_ids = {row[0] for path in files('data/or',('.json',)) if '/w' in path
          for row in json.load(open(path, encoding='utf-8'))['w']}
bits = bytearray(max(or_ids,default=0)//8+1)
for n in or_ids:
    bits[n//8] |= 1 << (n%8)
put('js/dictionary-ids.js', "// Generated by tools/build_site.py. OpenRussian.org, CC BY-SA 4.0.\n"
    "const mask = '" + bits.hex() + "';\n"
    "export function dictionaryId(id) {\n"
    "  if (typeof id !== 'string' || !/^o:[1-9][0-9]{0,8}$/.test(id)) return false;\n"
    "  const n = Number(id.slice(2)), i = (n >> 3)*2;\n"
    "  return !!(parseInt(mask.slice(i,i+2),16) & (1 << (n & 7)));\n"
    "}\n")

# A broken prompt or a recording accidentally assigned to another lesson is
# caught before the build is stamped. Audio licenses are kept per file.
with open('data/prompts.json', encoding='utf-8') as src:
    prompts=json.load(src)
assert set(prompts)=={str(n) for n in (*range(1,39),*range(101,110))}
for lesson, row in prompts.items():
    title, prompt, change, rubric, scenario, clip, source = row
    for cue in [scenario,clip]:
        assert len(cue)==5 and all(cue) and len(set(cue[2:]))==3, lesson
    assert source['license'] in ('CC0 1.0','CC BY 4.0') and source['by'] and source['author']
    assert hashlib.sha256(open(f'audio/replies/{lesson}.mp3','rb').read()).hexdigest()==source['sha256'], lesson

core = ['index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png']
core += files('splash', ('.jpg',))
core += files('vendor/ort', ('.mjs',))
core += files('css', ('.css',)) + files('js', ('.js',)) + files('fonts', ('.woff2',)) + files('art', ('.webp',))
core += [f for f in files('data', ('.json','.bin')) if not f.endswith('assets.json')]
themes = sorted(d for d in os.listdir('themes') if os.path.exists(f'themes/{d}/bg.webp') and os.path.exists(f'themes/{d}/depth.webp'))
lazy = [f'themes/{t}/{n}.webp' for t in themes for n in ('thumb', 'bg', 'depth')] + files('audio', ('.mp3',))
# Fingerprint recordings too, including replacements at the same URL.
hashes = {f: sha(f) for f in lazy}
core_hashes = {f: sha(f) for f in core}
total = sum(os.path.getsize(f) for f in core + lazy)

SW = r'''// Offline support. The app shell lives in a cache named after the build; paintings and recordings live in a
// second cache that survives updates. Generated by tools/build_site.py - edit that file, not this one.
const VER = '__VER__', CORE = 'rc-core-' + VER, ASSETS = 'rc-assets-v1';
const MANIFEST = 'data/assets.json';
const isAsset = p => /\/(themes|audio)\//.test(p);
async function matches(res, hash) {
  if (!res || res.status !== 200) return false;
  const digest = await crypto.subtle.digest('SHA-256', await res.clone().arrayBuffer());
  return Array.from(new Uint8Array(digest, 0, 8), b => b.toString(16).padStart(2,'0')).join('') === hash;
}
async function fresh(path, hash) {
  // One interrupted transfer mustn't strand the whole offline copy.
  // Bound both the request and the body read. Only verified bytes are staged.
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const res = await fetch(new Request(path + '?build=' + VER, {cache:'reload', signal:controller.signal}));
      if (!await matches(res, hash)) throw Error('Incomplete release: ' + path);
      return res;
    } catch (error) {
      if (attempt || self.navigator?.onLine === false) throw error;
    } finally { clearTimeout(timer); }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
}
// Stage a complete course before switching versions. A failed install leaves
// the active worker and its course intact. Reuse verified files across builds.
async function install() {
  const manifest = await fresh(MANIFEST, '__MANIFEST_HASH__');
  const m = await manifest.clone().json();
  const target = await caches.open(CORE);
  const previous = (await caches.keys()).find(k => k.startsWith('rc-core-') && k !== CORE);
  const source = previous && await caches.open(previous);
  const files = Object.entries(m.coreHashes);
  let index = 0, done = 0;
  const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
  function progress() {
    for (const page of windows) {
      if (page.url.startsWith(self.registration.scope)) {
        page.postMessage({type:'rc-course', done, total:files.length});
      }
    }
  }
  progress();
  async function copy() {
    while (index < files.length) {
      const [path, hash] = files[index++];
      if (!await matches(await target.match(path), hash)) {
        const saved = source && await source.match(path);
        await target.put(path, await matches(saved, hash) ? saved : await fresh(path, hash));
      }
      if (++done % 5 === 0 || done === files.length) progress();
    }
  }
  await Promise.all(Array.from({length:6}, copy));
  await target.put('./', await target.match('index.html'));
  await target.put(MANIFEST, manifest);
  // The first install takes over at once. An update waits: a page still running the old build would otherwise load the new
  // build's files part-way through. The page asks for it (offline.js) at a moment it can reload.
  if (!previous) await self.skipWaiting();
}
self.addEventListener('install', e => e.waitUntil(install()));
// The app can close while WebKit is still enumerating thousands of files.
// Do this in the worker. A closed page can abandon the reply safely.
// Storage pressure can evict the manifest while leaving the controller
// installed. Restore only the bytes that belong to this exact release.
async function courseManifest(cache) {
  const hit = await cache.match(MANIFEST);
  if (hit) {
    const manifest = await hit.json().catch(() => null);
    if (manifest?.ver === VER) return manifest;
  }
  if (self.navigator?.onLine === false) return null;
  const response = await fresh(MANIFEST, '__MANIFEST_HASH__');
  await cache.put(MANIFEST, response.clone());
  return response.json();
}
async function snapshot() {
  const [course, assets] = await Promise.all([caches.open(CORE), caches.open(ASSETS)]);
  const paths = async cache => (await cache.keys()).filter(r => r.url.startsWith(self.registration.scope))
    .map(r => new URL(r.url).pathname);
  const [manifest, core, media, hashes] = await Promise.all([
    courseManifest(course), paths(course), paths(assets),
    assets.match('__hashes').then(r => r?.json()).catch(() => null)
  ]);
  if (manifest?.ver !== VER) return null;
  const saved = new URL(MANIFEST, self.registration.scope).pathname;
  if (!core.includes(saved)) core.push(saved);
  return {manifest, core, media, hashes:hashes || {}};
}
self.addEventListener('message', e => {
  if (e.data === 'rc-skip') self.skipWaiting();
  if (e.data === 'rc-inventory' && e.ports[0] && e.source?.url?.startsWith(self.registration.scope)) {
    e.waitUntil(snapshot().catch(() => null).then(data => e.ports[0].postMessage(data)));
  }
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('rc-core-') && k !== CORE)
    .map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Media elements ask for byte ranges; answer them from the cached whole file.
async function ranged(req, res) {
  const h = req.headers.get('range'); if (!h || !res || res.status !== 200) return res;
  const m = /bytes=(\d*)-(\d*)/.exec(h); if (!m) return res; const buf = await res.arrayBuffer(), size = buf.byteLength;
  let start = m[1] === '' ? size - Number(m[2]) : Number(m[1]), end = m[1] !== '' && m[2] !== '' ? Number(m[2]) : size - 1; start = Math.max(0, start); end = Math.min(size - 1, end);
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  return new Response(buf.slice(start, end + 1), { status: 206, headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/octet-stream', 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' } });
}
self.addEventListener('fetch', e => {
  const r = e.request, url = new URL(r.url); if (r.method !== 'GET' || url.origin !== location.origin) return;
  if (!url.href.startsWith(self.registration.scope)) return;
  if (url.pathname.endsWith('/__ver')) return e.respondWith(new Response(VER, { headers: { 'Content-Type': 'text/plain' } }));      // which build is running
  // The downloader validates the bytes and replaces a file only on success.
  // Never satisfy that request with a stale offline fallback.
  if (r.cache === 'no-store') return;
  e.respondWith((async () => {
    const asset = isAsset(url.pathname);
    const cache = await caches.open(asset ? ASSETS : CORE);
    // The manifest belongs to this worker. Reading a newer manifest before
    // its course has finished installing would mix two different releases.
    // Every write uses the canonical URL. Strip the query before lookup
    // so versioned URLs also use the cache index. Searching all cached
    // responses on every word or thumbnail stalls large offline libraries.
    const key = url.origin + url.pathname;
    const hit = await cache.match(key) ||
      (r.mode === 'navigate' ? await cache.match('./') || await cache.match('index.html') : undefined);
    if (hit) return ranged(r, hit);
    try {
      const res = await fetch(r.headers.has('range') ? new Request(r.url) : r);
      // A file list fetched here may be a newer build's: it is never stored as this build's own.
      if (res.status === 200 && !url.pathname.endsWith('/' + MANIFEST)) await cache.put(key, res.clone()).catch(() => {});
      return ranged(r, res);
    } catch { return new Response('Offline', {status:503, statusText:'Offline'}); }
  })());
});
'''
# Any changed file, including a media-only release, must trigger a worker update.
stamp = hashlib.sha256((SW + json.dumps([core_hashes, hashes, 'sizes-v1'])).encode()).hexdigest()[:10]
ver = datetime.datetime.now().strftime('%Y.%m.%d') + '-' + stamp
was = re.search(r"const VER = '([^']+)'", io.open('sw.js', encoding='utf-8').read()) if os.path.exists('sw.js') else None
if was and was.group(1).endswith('-' + stamp): ver = was.group(1)     # nothing changed: keep the version, or every phone downloads it all again
manifest = {'ver': ver, 'themes': themes, 'core': ['./'] + core, 'coreHashes': core_hashes,
            'lazy': lazy, 'hashes': hashes, 'bytes': total,
            'sizes': {f: os.path.getsize(f) for f in core+lazy}}
mtext = json.dumps(manifest, separators=(',', ':')); put('data/assets.json', mtext)
put('sw.js', SW.replace('__VER__', ver).replace('__MANIFEST_HASH__', hashlib.sha256(mtext.encode('utf-8')).hexdigest()[:16]))
print('version', ver, '| core', len(core) + 2, 'files', sum(os.path.getsize(f) for f in core) // 1024, 'KB | themes', len(themes), '| lazy', len(lazy), 'files | total', round(total / 1048576, 1), 'MB')
if CHECK: print('stale, run tools/build_site.py:' if STALE else 'generated files are up to date', *STALE); sys.exit(1 if STALE else 0)
