"""Build data/sentences.json and data/grammar.json from tools/content/*.txt, adding stress marks.

    python tools/build_content.py <folder with the OpenRussian CSV files> [report]

Stress comes from, in order: an apostrophe typed after the vowel in the source, the course's own word lists and
tables, then the OpenRussian dictionary when it knows exactly one stress for that spelling.
"""
import sys, os, io, re, json, csv
sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
ORDIR = sys.argv[1] if len(sys.argv) > 1 else None; REPORT = len(sys.argv) > 2
if not ORDIR or not os.path.isdir(ORDIR): sys.exit('usage: python tools/build_content.py <OpenRussian folder> [report]   (without the folder most stress marks would be lost)')
A = '́'; VOW = 'аеёиоуыэюяАЕЁИОУЫЭЮЯ'
csv.field_size_limit(10 ** 8)
acc = lambda s: re.sub('([' + VOW + "])'", r'\1' + A, s or '').replace("'", '')
key = lambda s: s.replace(A, '').replace("'", '').lower().replace('ё', 'е')
nvow = lambda s: sum(1 for ch in s if ch in VOW)

course = json.load(io.open('data/course.json', encoding='utf-8')); dic = json.load(io.open('data/dict.json', encoding='utf-8'))
own = {}                                   # forms the course itself marks
def learn(text):
    for tok in re.findall('[а-яёА-ЯЁ' + A + ']+', text or ''):
        if (A in tok or 'ё' in tok.lower()) and nvow(tok) >= 2: own.setdefault(key(tok), set()).add(tok.lower())
for sec in ('vocab', 'extra'):
    for rows in course[sec].values():
        for r in rows: learn(r[0])
for v in course['verbs'].values():
    for f in [v['i']] + v['np'] + v['pa'] + v['im']: learn(f)
for d in dic['n'].values():
    for f in d[3] + d[4]: learn(f)
for d in dic['a'].values():
    learn(d[0]); [learn(f) for f in d[1]]; [learn(f) for g in d[2] for f in g]
forms = {}
if ORDIR:
    for name in ('nouns', 'verbs', 'adjectives', 'others'):
        with io.open(os.path.join(ORDIR, name + '.csv'), encoding='utf-8', newline='') as f:
            for r in csv.DictReader(f, delimiter='\t', quoting=csv.QUOTE_NONE):
                for k, v in r.items():
                    if k is None or not isinstance(v, str) or k in ('bare', 'translations_en', 'translations_de', 'gender', 'partner', 'animate', 'indeclinable', 'sg_only', 'pl_only', 'aspect'): continue
                    for part in re.split(r'[,;/\s]+', v):
                        part = part.strip('()[]-')
                        if part and re.search('[а-яё]', part, re.I):
                            a = acc(part).lower()
                            if A in a or 'ё' in a: forms.setdefault(key(a), set()).add(a)
# little words that carry no stress of their own in running speech
CLITIC = set('и а но да не ни в во на с со к ко у о об из за по от до для без под над при про через между или что как же бы ли то это эта этот эти мой моя моё мои твой твоя твоё твои его её их он она оно они мы вы ты я все всё был так там тут где кто чем уже ещё'.split())
PROCLITIC = set('не ни на за по под из от до без про'.split())
unknown, ambiguous = [], []
def stress(text, where=''):
    text = acc(text)
    def fix(m):
        tok = m.group(0)
        if nvow(tok) < 2 or A in tok or 'ё' in tok.lower(): return tok
        if len(tok) <= 4 and (text[max(0, m.start() - 1):m.start()] == '-' or text[m.end():m.end() + 1] == '-'): return tok      # an ending or a prefix, not a word
        pw = re.search('([а-яёА-ЯЁ' + A + ']+)\\s+$', text[:m.start()])
        if pw and A in pw.group(1) and key(pw.group(1)) in PROCLITIC: return tok      # не́ было, на́ пол: a little word that carries the stress takes it from the next
        k = key(tok); cand = own.get(k) or forms.get(k)
        if tok.lower() in ('или', 'если', 'очень', 'уже', 'это', 'эта', 'эти', 'его', 'она', 'они', 'оно', 'меня', 'тебя', 'мои', 'твои', 'моя', 'твоя', 'наша', 'ваша', 'ваше', 'наше', 'наши', 'ваши', 'себя', 'него', 'неё', 'тоже', 'ему', 'мне', 'нас', 'вас', 'этот', 'этом', 'этой', 'эту', 'этого', 'этому', 'чего', 'кого', 'когда', 'куда', 'пока', 'около', 'после', 'через', 'перед', 'между', 'чтобы', 'какой', 'какая', 'какое', 'какие', 'моей', 'моего', 'нашем', 'нашей', 'своей', 'свою', 'своих', 'всех', 'одного', 'одной'):
            fixed = {'или': 'и́ли', 'если': 'е́сли', 'очень': 'о́чень', 'уже': 'уже́', 'это': 'э́то', 'эта': 'э́та', 'эти': 'э́ти', 'его': 'его́', 'она': 'она́', 'они': 'они́', 'оно': 'оно́', 'меня': 'меня́', 'тебя': 'тебя́', 'мои': 'мои́', 'твои': 'твои́', 'моя': 'моя́', 'твоя': 'твоя́',
                     'наша': 'на́ша', 'ваша': 'ва́ша', 'ваше': 'ва́ше', 'наше': 'на́ше', 'наши': 'на́ши', 'ваши': 'ва́ши', 'себя': 'себя́', 'него': 'него́', 'тоже': 'то́же', 'ему': 'ему́', 'этот': 'э́тот', 'этом': 'э́том', 'этой': 'э́той', 'эту': 'э́ту', 'этого': 'э́того', 'этому': 'э́тому',
                     'чего': 'чего́', 'кого': 'кого́', 'когда': 'когда́', 'куда': 'куда́', 'пока': 'пока́', 'около': 'о́коло', 'после': 'по́сле', 'через': 'че́рез', 'перед': 'пе́ред', 'между': 'ме́жду', 'чтобы': 'что́бы', 'какой': 'како́й', 'какая': 'кака́я', 'какое': 'како́е', 'какие': 'каки́е',
                     'моей': 'мое́й', 'моего': 'моего́', 'нашем': 'на́шем', 'нашей': 'на́шей', 'своей': 'свое́й', 'свою': 'свою́', 'своих': 'свои́х', 'всех': 'всех', 'одного': 'одного́', 'одной': 'одно́й'}.get(tok.lower())
            if fixed: return fixed[0].upper() + fixed[1:] if tok[0].isupper() else fixed
        if not cand: unknown.append((tok, where)); return tok
        if len(cand) > 1: ambiguous.append((tok, sorted(cand), where)); return tok
        v = next(iter(cand)); res = ''; j = 0
        for ch in v:
            if ch == A: res += A
            else:
                o = tok[j]; j += 1; res += ('Ё' if o.isupper() else 'ё') if ch == 'ё' else o
        return res
    return re.sub('[а-яёА-ЯЁ' + A + ']+', fix, text)

# ---------------------------------------------------------------- sentences
sent = {}; n_s = 0
for ln, line in enumerate(io.open('tools/content/sentences.txt', encoding='utf-8'), 1):
    line = line.strip()
    if not line or line.startswith('#'): continue
    p = [x.strip() for x in line.split('|')]
    if len(p) < 3: print('bad line', ln, line); continue
    ru = stress(p[1], f'sentences:{ln}'); row = [ru, p[2]]
    if len(p) > 3 and p[3]: row.append(key(p[3]))
    if len(p) > 4: row += [''] * (3 - len(row)) + [[acc(x) for x in p[4:] if x]]      # other natural word orders: the Word order trainer accepts them
    sent.setdefault(p[0], []).append(row); n_s += 1
json.dump(sent, io.open('data/sentences.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

# ---------------------------------------------------------------- grammar
gram = {'lessons': {}, 'ref': []}; cur = None
def ru_in(text, where):                    # stress the Russian inside {braces} and after "> "
    text = re.sub(r'\{([^}]+)\}', lambda m: '{' + stress(m.group(1), where) + '}', text)
    if text.startswith('> '):
        parts = text[2:].split(' | '); parts[0] = stress(parts[0], where); text = '> ' + ' | '.join(parts)
    return text
gp = 'tools/content/grammar.txt'
if os.path.exists(gp):
    for ln, line in enumerate(io.open(gp, encoding='utf-8'), 1):
        line = line.rstrip('\n')
        m = re.match(r'@lesson (\d+) (.+)', line)
        if m: cur = {'title': m.group(2).strip(), 'body': []}; gram['lessons'][m.group(1)] = cur; continue
        m = re.match(r'@ref (\S+) (\S+) (.+?)(?: \| (.+))?$', line)
        if m: cur = {'id': m.group(1), 'icon': m.group(2), 'title': m.group(3).strip(), 'sub': (m.group(4) or '').strip(), 'body': []}; gram['ref'].append(cur); continue
        if line.startswith('#!') or cur is None: continue
        cur['body'].append(ru_in(line, f'grammar:{ln}'))
    for g in list(gram['lessons'].values()) + gram['ref']: g['body'] = '\n'.join(g['body']).strip()
json.dump(gram, io.open('data/grammar.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
for g in list(gram['lessons'].values()) + gram['ref']:      # Russian left outside {braces} keeps a typed apostrophe and the UI font
    for x in re.findall(r"[а-яёА-ЯЁ]+'[а-яё]*", re.sub(r'\{[^}]*\}', '', '\n'.join(l for l in g['body'].split('\n') if not l.startswith('> ')))): print('  apostrophe outside braces:', g.get('title', ''), x)
print('sentences', n_s, 'in', len(sent), 'lessons | grammar notes', len(gram['lessons']), 'reference pages', len(gram['ref']), '| unknown words', len(unknown), 'ambiguous', len(ambiguous))
if REPORT:
    for t, w in unknown: print('  unknown  ', t, w)
    for t, c, w in ambiguous: print('  ambiguous', t, c, w)
