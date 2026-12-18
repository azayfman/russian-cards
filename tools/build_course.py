"""Build data/course.json and data/dict.json for the app.

Inputs (not in the repo):  vocab_raw3.json (from extract3.py), cards_v1.json (the first hand-checked deck),
                           openrussian/*.csv (OpenRussian.org dictionary, CC BY-SA 4.0)
Usage: build_course.py <work_dir> <repo_dir> [report]
"""
import json, re, sys, io, os, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import orlib
sys.stdout.reconfigure(encoding='utf-8')
W, REPO = sys.argv[1], sys.argv[2]
REPORT = sys.argv[3] if len(sys.argv) > 3 else ''
A = orlib.A
raw = json.load(io.open(W + '/vocab_raw3.json', encoding='utf-8'))
old = json.load(io.open(W + '/cards_v1.json', encoding='utf-8'))
OR = orlib.load(W + '/openrussian'); FORMS = OR['forms']; LEM = OR['lemma']

# ---------------------------------------------------------------- cleaning
LAT = {'á': 'а' + A, 'ó': 'о' + A, 'é': 'е' + A, 'ý': 'у' + A, 'Á': 'А' + A, 'Ó': 'О' + A, 'É': 'Е' + A}
HOMO = str.maketrans('aceopxyABCEHKMOPTX', 'асеорхуАВСЕНКМОРТХ')
def ru_clean(s):
    s = ''.join(LAT.get(ch, ch) for ch in (s or '')).replace(' ', ' ')
    s = re.sub(r'\s+', ' ', s).strip()
    s = re.sub(r'\s+' + A, A, s)
    s = re.sub('([^аеёиоуыэюяАЕЁИОУЫЭЮЯ])' + A + '([аеёиоуыэюяАЕЁИОУЫЭЮЯ])', r'\1\2' + A, s)   # accent typed before its vowel
    s = s.replace('ё' + A, 'ё').replace('Ё' + A, 'Ё')
    def fix(m):
        w = m.group(0)
        return w.translate(HOMO) if re.search('[Ѐ-ӿ]', w) and re.search('[A-Za-z]', w) else w
    s = re.sub(r'[A-Za-zЀ-ӿ́]+', fix, s)
    s = s.replace('...', '…').replace(' …', '…').replace('… ?', '…?')
    s = re.sub(r'\s*/\s*', ' / ', s)
    s = re.sub(r'\(\s+', '(', s); s = re.sub(r'\s+\)', ')', s)
    return s.strip()
def en_clean(s):
    s = (s or '').replace(' ', ' ').replace('...', '…').replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"')
    return re.sub(r'\s+', ' ', s).strip()
def key(s): return re.sub(r'[^a-zа-я0-9]+', '', s.replace(A, '').lower().replace('ё', 'е'))
def open_paren(s): return s.count('(') > s.count(')') or s.count('[') > s.count(']')
WRAP_END = re.compile(r'(?:[,/;:\-–]|\b(?:to|the|a|an|of|for|in|on|at|with|by|or|and|as|is|be|not|from|into|one|в|на|о|с|к|у|и|или|по|за|от|из|до)|\+ ?(?:Acc|Gen|Dat|Prep|Instr?|Nom)\.?)$', re.I)

WRAPS = {('сотру́дники правоохрани́тельных', 'о́рганов')}
def entries(rows):
    ents = []
    base = min([r['x'][0] for r in rows if r['x'][0] is not None] or [0])
    for r in rows:
        ru, en = ru_clean(r['c'][0]), en_clean(r['c'][1])
        ind = (r['x'][0] - base) if r['x'][0] is not None else 0
        if ru and en and ents and (open_paren(ents[-1]['ru']) or re.search(r'[/+]$', ents[-1]['ru']) or re.search(r'\s(?:в|на)$', ents[-1]['ru']) and re.fullmatch(r'[а-яё\u0301]+', ru) and not re.match(r'to ', en) and len(en) < 40
                              or (ents[-1]['ru'], ru) in WRAPS):
            p = ents[-1]; p['ru'] += ' ' + ru; p['en'] += ' ' + en          # one cell that wrapped onto a second line on both sides
        elif ru and en:
            ents.append({'ru': ru, 'en': en, 'sub': 1 if ind > 8 else 0})
        elif en and ents:
            p = ents[-1]
            if p.get('pend'):
                p['en'] = (p['en'] + '; ' + en) if p['en'] else en; p['pend'] -= 1
            elif open_paren(p['en']) or WRAP_END.search(p['en']) or not re.match(r'(to |\d\)|[A-Z])', en): p['en'] += ' ' + en
            else: p['en'] += '; ' + en
        elif ru and ents:
            p = ents[-1]
            if open_paren(p['ru']) or WRAP_END.search(p['ru']) or re.match(r'[(+\[]', ru) or ('/' in p['ru'] and '/' not in ru and not p.get('j')):
                p['ru'] += ' ' + ru
            else:
                p['ru'] += ' / ' + ru; p['j'] = 1
        elif ru:
            ents.append({'ru': ru, 'en': '', 'sub': 0})
    for e in ents: e.pop('pend', None); e.pop('j', None)
    return ents

# ---------------------------------------------------------------- corrections
# (lesson, key of the Russian as extracted) -> replacement entries; [] drops the row
FIX = {
 (4, 'x', key('д́амы и господа́!')): [('Да́мы и господа́!', 'Ladies and gentlemen!')],
 (4, 'x', key('Ф.И.О.')): [('Ф.И.О. (фами́лия, и́мя, о́тчество)', 'full name (last name, first name, patronymic)')],
 (4, 'x', key('(фами́лия и́мя о́тчество)')): [],
 (9, 'x', key('Check if you remember them.')): [],
 (24, 'x', key('получа́ть / получи́ть')): [('получа́ть / получи́ть', 'to receive')],
 (23, 'x', key('так как')): [('так как', 'since, because')],
 (27, 'v', key('Dat. + хвата́ет + Gen.')): [],
 (27, 'v', key('Dat. + будет хвата́ть / хва́тит + Gen. Dat. + хвата́ло / хвати́ло + Gen.')):
    [('Dat. + хвата́ет + Gen.', 'to suffice, to be enough (present)'), ('Dat. + бу́дет хвата́ть / хва́тит + Gen.', 'will suffice, will be enough'), ('Dat. + хвата́ло / хвати́ло + Gen.', 'sufficed, was enough')],
 (38, 'v', key('суд (always end-stressed: суда́, суду́, судо́м…) / судья́ (m. or f.; pl. су́дьи, су́дей/суде́й, су́дьям…) judge')):
    [('суд (always end-stressed: суда́, суду́, судо́м…)', 'court (hearing); courthouse'), ('судья́ (m. or f.; pl. су́дьи, су́дей / суде́й, су́дьям…)', 'judge')],
}
# plain-string replacements applied to every Russian field (book misprints, verified against dictionaries)
RU_SUB = [
 ('четырна́дцат', 'четы́рнадцат'), ('не́льзя', 'нельзя́'), ('те́пло', 'тепло́'), ('запа́д', 'за́пад'), ('когда́-нибу́дь', 'когда́-нибудь'),
 ('сторо́на (pl.', 'сторона́ (pl.'), ('темпера́тура', 'температу́ра'), ('эле́ктропереда́чи', 'электропереда́чи'), ('вдру́г', 'вдруг'), ('ша́рф', 'шарф'),
 ('пло́д (-ы́)', 'плод (pl. плоды́)'), ('ходи́ть - идти', 'ходи́ть – идти́'), ('е́здить - ехать', 'е́здить – е́хать'), ('води́ть [машину] - вести [машину]', 'води́ть [маши́ну] – вести́ [маши́ну]'),
 ('пропа́вший бе́з вести', 'пропа́вший бе́з вести'), ('уста́л (m.) / устала (f.) / устали (pl.)', 'уста́л (m.) / уста́ла (f.) / уста́ли (pl.)'),
 ('Окна выхо́дят', 'О́кна выхо́дят'), ('мне (уже) лу́чше', 'мне (уже́) лу́чше'), ('с собой', 'с собо́й'), ('(авто́)', '(авто)'),
]
NOFILL = {'обо', 'вести', 'себе', 'авто', 'ее', 'ая', 'ое', 'ые', 'ие', 'яя', 'ой', 'ый', 'ий'}
fills = []
def stress_fill(ru):
    """Add a stress mark to unmarked words when the dictionary knows exactly one stress for that form."""
    def fix(m):
        tok = m.group(0); pre = ru[max(0, m.start() - 1):m.start()]
        if orlib.nvow(tok) < 2 or A in tok or 'ё' in tok.lower() or pre == '-' or tok.lower() in NOFILL or tok.isupper(): return tok
        var = {v for v in FORMS.get(orlib.key(tok), ()) if A in v or 'ё' in v}
        if len(var) != 1: return tok
        v = next(iter(var)); res = ''; j = 0
        for ch in v:
            if ch == A: res += A
            else:
                o = tok[j]; j += 1
                res += ('Ё' if o.isupper() else 'ё') if ch == 'ё' else o
        fills.append((tok, res)); return res
    return re.sub(r'[а-яёА-ЯЁ́]+', fix, ru)

# English that the table layout mangled: one "don't (doesn't) have" cell served six pronouns
EN_FIX = {
 (18, key('У меня́ нет (+ Gen.)')): "I don't have", (18, key('У нас нет (+ Gen.)')): "we don't have",
 (18, key('У него́ нет (+ Gen.)')): "he doesn't have", (18, key('У неё нет (+ Gen.)')): "she doesn't have",
 (18, key('У них нет (+ Gen.)')): "they don't have", (18, key('У тебя́ (вас) нет (+ Gen.)')): "you don't have",
}
def finish(ru):
    ru = re.sub(r'^[-–]\s+', '', ru)                 # dialogue dashes
    for a, b in RU_SUB: ru = ru.replace(a, b)
    ru = ru.replace('Асс', 'Acc')                                        # the label typed with Cyrillic letters
    ru = re.sub(r'(?<![A-Za-z])c(?![A-Za-z.])', 'с', ru)                 # the preposition «с» typed as a Latin c
    ru = re.sub(r'\b(Acc|Dat|Gen|Instr|Prep|Nom)(?=[;,])', r'\1.', ru)   # 'Acc;' -> 'Acc.;'
    return stress_fill(ru)

# ---------------------------------------------------------------- assemble vocabulary
def from_old(n):
    """Lessons 1-24: the first deck's rows are hand-merged; take them and repair the known slips."""
    mine = {key(e['ru']): e for e in entries(raw[str(n)]['vocab'])}
    out = []
    for ru, en in old['v'][str(n)]:
        ru = ru.replace('ё' + A, 'ё').replace('Ё' + A, 'Ё'); en = en_clean(en)
        m = mine.get(key(ru))
        if m:
            if ', -' in ru or key(ru) in (key('Не́ за что!'), key('Та́к себе.'), key('Извини́(те)!'), key('Посмотри́(те)!'), key('Я рад(а) вас ви́деть!')): ru = m['ru']
            if key(ru) in (key('сапоги́'), key('жени́х'), key('неве́ста')): en = m['en']
        out.append({'ru': ru, 'en': en, 'sub': m['sub'] if m else 0})
    return out
def apply_fix(n, kind, ents):
    out = []
    for e in ents:
        k = (int(n), kind, key(e['ru']))
        if k in FIX:
            for ru, en in FIX[k]: out.append({'ru': ru, 'en': en, 'sub': e['sub']})
        else: out.append(e)
    return out
VOC = {}
for n in sorted(raw, key=int):
    core = from_old(n) if n in old['v'] else entries(raw[n]['vocab'])
    extra = entries(raw[n]['extra'])
    core = apply_fix(n, 'v', core); extra = apply_fix(n, 'x', extra)
    seen = set(); ex2 = []
    for e in extra:                      # a word listed twice in the same 'come across' table
        if key(e['ru']) in seen: continue
        seen.add(key(e['ru'])); ex2.append(e)
    for e in core + ex2:
        e['ru'] = finish(e['ru'])
        e['en'] = EN_FIX.get((int(n), key(e['ru'])), re.sub(r'\s+…(?=[?,.!]|$)', '…', re.sub(r'…\s+\?', '…?', e['en'])))
    VOC[int(n)] = {'v': core, 'x': ex2}

# ---------------------------------------------------------------- parts of speech + dictionary data
INF = re.compile(r'^[а-яё́]+(?:ть|ться|ти́?|ти́?сь|чь|чься)$')
def strip_notes(ru):
    s = re.sub(r'\([^)]*\)|\[[^\]]*\]', ' ', ru)
    s = re.sub(r'\+\s*(?:Acc|Gen|Dat|Prep|Instr?|Inst|Nom|Inf|inf|infinitive)\.?', ' ', s)
    s = re.sub(r'\b(?:Acc|Gen|Dat|Prep|Instr?|Nom)\.\s*\+', ' ', s)
    return re.sub(r'\s+', ' ', s).strip(' .!?…,;:-–')
PREP = r'(?:в|во|на|с|со|за|от|из|для|к|о|об|по|у|про|против|перед|между|над|под|через|без)'
_NUM = r'(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion)'
NUMW = r'(?:a |one )?' + _NUM + r'(?:[\s-]+(?:and )?' + _NUM + r')*(?:,\s*[\d\s]+)?'
def verb_split(ru, low=True):
    """The parts of a verb entry, with what follows a ';' or ',' (more government) and a trailing preposition cut off:
    'применять / применить для + Gen.' -> ['применять', 'применить']; 'внедряться / внедриться в + Acc.; на + Acc.' likewise."""
    s = re.split(r'\s*[;,]\s*', strip_notes(ru).lower() if low else strip_notes(ru))[0]
    parts = [re.sub(r'(?:\s+' + PREP + r')+$', '', p.strip()) for p in re.split(r'\s*(?:/|–| - )\s*', s) if p.strip()]
    return [p for p in parts if p]
def verb_parts(ru):
    """Infinitives of a pure verb entry ('делать / сделать', 'ходить – идти / пойти', 'встречаться с / встретиться с'), else []."""
    parts = verb_split(ru)
    if parts and all(INF.match(p) for p in parts): return parts
    return []
def phrase_verbs(ru):
    """Infinitives that open each part of a phrase entry ('сажать / посадить в тюрьму', 'предъявлять / предъявить обвинение'), else []."""
    firsts = [p.split()[0] for p in verb_split(ru)]
    return firsts if firsts and all(INF.match(f) for f in firsts) and len(set(firsts)) == len(firsts) else []
def or_pick(table, word):
    """Dictionary row for a headword; prefer the row whose stress matches the book."""
    rows = LEM[table].get(orlib.key(word))
    if not rows: return None
    w = word.lower()
    for r in rows:
        if orlib.acc(r['accented']).lower() == w: return r
    return rows[0]
def head(ru):
    s = strip_notes(ru)
    s = re.split(r'\s*(?:,|/|;)\s*', s)[0].strip()
    return s
DICT_N, DICT_A = {}, {}
CASES = ['nom', 'gen', 'dat', 'acc', 'inst', 'prep']
def mono(f): return f.replace(A, '') if f and orlib.nvow(f) == 1 else f      # a word of one syllable carries no stress mark
def one(s):
    """The first form of a dictionary cell. Variants are split on , ; // / and spaces; OpenRussian's markup is dropped:
    a backtick (secondary stress) and a form starred as hypothetical («*све́ты»), which counts as no form."""
    s = re.split(r'\s*(?://|[,;/])\s*|\s+', (s or '').replace('`', '').strip())[0]
    return '' if s.startswith('*') else mono(orlib.acc(s))
def starred(s): return (s or '').strip().startswith('*')
def tag(e):
    ru, en = e['ru'], e['en']
    vp = verb_parts(ru)
    if vp and (re.search(r'(?:^|[:;(]\s*)to [a-z(]', en.lower()) or '(verb' in en): e['pos'] = 'v'; e['verbs'] = vp; return
    h = head(ru)
    if re.fullmatch(r'[\d\s,.–-]+', en) or re.fullmatch(NUMW, en.lower()):      # a cardinal: no gender, and no noun table unless it declines like a noun
        e['pos'] = '#'
        if orlib.key(head(ru)) not in ('нуль', 'ноль', 'тысяча', 'миллион', 'миллиард'): return
    pv = phrase_verbs(ru)
    if ' ' in h or not re.fullmatch(r'[а-яёА-ЯЁ́-]+', h) or h.endswith('-'):
        e.setdefault('pos', 'o' if h.endswith('-') else 'p')      # «пол-» (half) is a prefix, not the noun «пол»
        if len(pv) > 1 and ' ' in h and all(or_pick('verbs', v) for v in pv): e['verbs'] = pv; e['vph'] = 1      # «сдава́ть экза́мен / сдать экза́мен»: both verbs get a table
        return
    # A word the dictionary lists both as an adjective and as a noun (зелёный, русский, больной) is the adjective,
    # unless the entry itself says it names a person or thing.
    adj_too = re.search(r'(ый|ий|ой)$', orlib.key(h)) and or_pick('adjectives', h)
    nounish = '(adj. noun)' in ru or re.search(r'^(a|an|the) |person|\((?:fe)?male\)|day off', en.lower())
    r = None if adj_too and not nounish else or_pick('nouns', h)
    if r and not en.lower().startswith('to '):
        k = orlib.key(h); e.setdefault('pos', 'n'); e['lem'] = k
        sg = [one(r['sg_' + c]) for c in CASES]; pl = [one(r['pl_' + c]) for c in CASES]
        if any(sg) or any(pl):
            DICT_N[k] = [r['gender'] or '', int(r['animate'] or 0), (1 if r['indeclinable'] == '1' else 0) + (2 if r['sg_only'] == '1' else 0) + (4 if r['pl_only'] == '1' else 0), sg, pl]
        if r['gender']: e['g'] = r['gender']
        return
    r = or_pick('adjectives', h)
    if r:
        k = orlib.key(h); e.setdefault('pos', 'a'); e['lem'] = k
        decl = [[one(r['decl_%s_%s' % (g, c)]) for c in CASES] for g in ('m', 'f', 'n', 'pl')]
        if any(any(x) for x in decl):
            DICT_A[k] = [one(r['comparative']), [one(r['short_' + g]) for g in ('m', 'f', 'n', 'pl')], decl]
        return
    if h.lower() not in ('пусть',) and or_pick('verbs', h):
        e.setdefault('pos', 'v'); e['verbs'] = [h.lower()]
        if len(pv) > 1 and pv[0] == h.lower() and all(or_pick('verbs', v) for v in pv): e['verbs'] = pv; e['vph'] = 1      # «сажа́ть / посади́ть в тюрьму́»: the perfective too
        return
    e.setdefault('pos', 'o')
for n in VOC:
    for kind in ('v', 'x'):
        for e in VOC[n][kind]: tag(e)

# ---------------------------------------------------------------- verbs
VB = {}; VL = {}; missing = []
A_ = A
MANUAL = {   # verbs the dictionary lacks (impersonal and rarer reflexive forms)
 'зазнобить': {'i': 'зазноби́ть', 'a': 'pf', 'np': ['', '', 'зазноби́т', '', '', ''], 'pa': ['', '', 'зазноби́ло', ''], 'im': ['', ''], 'n': 'Impersonal: only «(меня́) зазноби́т / зазноби́ло»'},
 'знобить': {'i': 'зноби́ть', 'a': 'impf', 'np': ['', '', 'зноби́т', '', '', ''], 'pa': ['', '', 'зноби́ло', ''], 'im': ['', ''], 'n': 'Impersonal: only «(меня́) зноби́т / зноби́ло»'},
 'затошнить': {'i': 'затошни́ть', 'a': 'pf', 'np': ['', '', 'затошни́т', '', '', ''], 'pa': ['', '', 'затошни́ло', ''], 'im': ['', ''], 'n': 'Impersonal: only «(меня́) затошни́т / затошни́ло»'},
 'тошнить': {'i': 'тошни́ть', 'a': 'impf', 'np': ['', '', 'тошни́т', '', '', ''], 'pa': ['', '', 'тошни́ло', ''], 'im': ['', ''], 'n': 'Impersonal: only «(меня́) тошни́т / тошни́ло»'},
 'повозить': {'i': 'повози́ть', 'a': 'pf', 'np': ['повожу́', 'пово́зишь', 'пово́зит', 'пово́зим', 'пово́зите', 'пово́зят'], 'pa': ['повози́л', 'повози́ла', 'повози́ло', 'повози́ли'], 'im': ['повози́', 'повози́те']},
 'привлекаться': {'i': 'привлека́ться', 'a': 'impf', 'np': ['привлека́юсь', 'привлека́ешься', 'привлека́ется', 'привлека́емся', 'привлека́етесь', 'привлека́ются'], 'pa': ['привлека́лся', 'привлека́лась', 'привлека́лось', 'привлека́лись'], 'im': ['привлека́йся', 'привлека́йтесь'], 'p': 'привлечься'},
 'привлечься': {'i': 'привле́чься', 'a': 'pf', 'np': ['привлеку́сь', 'привлечёшься', 'привлечётся', 'привлечёмся', 'привлечётесь', 'привлеку́тся'], 'pa': ['привлёкся', 'привлекла́сь', 'привлекло́сь', 'привлекли́сь'], 'im': ['привлеки́сь', 'привлеки́тесь'], 'p': 'привлекаться'},
 'предназначаться': {'i': 'предназнача́ться', 'a': 'impf', 'np': ['предназнача́юсь', 'предназнача́ешься', 'предназнача́ется', 'предназнача́емся', 'предназнача́етесь', 'предназнача́ются'], 'pa': ['предназнача́лся', 'предназнача́лась', 'предназнача́лось', 'предназнача́лись'], 'im': ['', '']},
}
def or_verb(inf_acc):
    r = or_pick('verbs', inf_acc)
    if not r: return None
    np = [one(r[k]) for k in ('presfut_sg1', 'presfut_sg2', 'presfut_sg3', 'presfut_pl1', 'presfut_pl2', 'presfut_pl3')]
    pa = [one(r[k]) for k in ('past_m', 'past_f', 'past_n', 'past_pl')]
    im = [one(r['imperative_sg']), one(r['imperative_pl'])]
    if not any(np) and not any(pa): return None
    a = {'imperfective': 'impf', 'perfective': 'pf'}.get(r['aspect'], 'impf' if 'both' in (r['aspect'] or '') else '')
    v = {'i': orlib.acc(r['accented']), 'a': a or 'impf', 'np': np, 'pa': pa, 'im': im}
    p = (r['partner'] or '').split(';')[0].split(',')[0].strip()
    if p: v['p'] = orlib.bare(p)
    return v
def split_en(en, n):
    parts = [p.strip() for p in en.split(' / ')]
    return parts if len(parts) == n else [en] * n
VPH = set()                          # verbs met only in a phrase («сажа́ть / посади́ть в тюрьму́»): the phrase's gloss is not the verb's
for phrase in (False, True):          # plain verb entries first, so a verb they name keeps their gloss
    for n in sorted(VOC):
        for kind in ('v', 'x'):
            for e in VOC[n][kind]:
                vs = e.get('verbs')
                if not vs or bool(e.get('vph')) != phrase: continue
                accs = [p.split()[0] for p in verb_split(e['ru'], False)]
                ens = split_en(e['en'], len(vs))
                for i, inf in enumerate(vs):
                    k = orlib.bare(inf)
                    if k in VB or any(m[1] == inf for m in missing): continue
                    o = old['vb'].get(k)
                    v = dict(MANUAL[k]) if k in MANUAL else or_verb(accs[i] if i < len(accs) else inf)
                    if o:
                        o = dict(o)
                        for kk in ('np', 'pa', 'im'):
                            o[kk] = [x.replace('ё' + A, 'ё') if x else x for x in o.get(kk, [])]
                        o['i'] = o['i'].replace('ё' + A, 'ё'); VB[k] = o
                    elif v:
                        v.setdefault('en', ens[i]); VB[k] = v
                        if phrase: VPH.add(k)
                    else:
                        missing.append((n, inf, e['ru']))
# a verb's home is the first lesson whose official list names it; a verb named only in "come across" lists is homed there (vx)
VX = {}
for kind, L in (('v', VL), ('x', VX)):
    for n in sorted(VOC):
        for e in VOC[n][kind]:
            for inf in e.get('verbs') or []:
                k = orlib.bare(inf)
                if k in VB and not any(k in ks for ks in list(VL.values()) + list(VX.values())): L.setdefault(n, []).append(k)
# partners that exist as verbs in the course
for k, v in VB.items():
    if v.get('p') and v['p'] not in VB: v.pop('p')
# aspect pairs written as 'impf / pf' in the book but unknown to the dictionary
BOOKP = set()
for kind, n in [(kd, m) for kd in ('v', 'x') for m in sorted(VOC)]:      # the official lists first, then the come-across lists
    for e in VOC[n][kind]:
        vs = e.get('verbs') or []
        if len(vs) in (2, 3) and all(orlib.bare(x) in VB for x in vs):      # 'ходить – идти / пойти': the last two are the pair
            a, b = (VB[orlib.bare(x)] for x in vs[-2:])
            if a['a'] == 'impf' and b['a'] == 'pf':                           # the pair the course teaches wins over the dictionary's
                ka, kb = orlib.bare(vs[-2]), orlib.bare(vs[-1])
                if ka == kb: continue                                         # врезаться: the two differ only in stress
                if ka not in BOOKP and (len(vs) == 2 or 'p' not in a): a['p'] = kb; BOOKP.add(ka)
                if kb not in BOOKP: b['p'] = ka; BOOKP.add(kb)                # the first pair taught keeps the verb (ставить / поставить)
for k, v in VB.items():
    if v.get('p') == k: v.pop('p')

# ---------------------------------------------------------------- lessons
T = dict(old['t'])
T.update({
 '26': ['Free Time and Hobbies', 'Свобо́дное вре́мя и увлече́ния'], '27': ['Nature, Weather, Natural Disasters', 'Приро́да. Пого́да. Стихи́йные бе́дствия'],
 '28': ['Behind the Wheel. Traffic Accidents', 'За рулём. ДТП'], '29': ['Housing. Furniture', 'Жильё. Ме́бель'], '30': ["At the Doctor's", 'На приёме у врача́'],
 '31': ['Review of 29–30', ''], '32': ['Armed Forces and Military Operations', 'Вооружённые си́лы и вое́нные де́йствия'], '33': ['Military Exercises. Terrorism', 'Вое́нные уче́ния. Террори́зм'],
 '34': ['Mail, Internet, Social Media', 'По́чта, Интерне́т, социа́льные се́ти'], '35': ['Travel. Food', 'Путеше́ствия. Еда́'], '36': ['Review of 32–35', ''],
 '37': ['Natural Disasters and Their Aftermath', 'Стихи́йные бе́дствия и их после́дствия'], '38': ['Crimes and Punishments', 'Преступле́ния и наказа́ния'],
 '101': ['Modern Russian Society', 'Совреме́нное росси́йское о́бщество'], '102': ['Family and Marriage', 'Семья́ и брак'], '103': ['Geography of Russia. Territorial Disputes', 'Геогра́фия Росси́и. Территориа́льные спо́ры'],
 '104': ['Ecology', 'Эколо́гия'], '105': ['Politics. International Relations', 'Поли́тика. Междунаро́дные отноше́ния'], '106': ['Science and Technology', 'Нау́ка и техноло́гии'],
 '107': ['Armed Forces. Security Services. Cybercrime', 'Вооружённые си́лы. Слу́жбы безопа́сности. Киберпресту́пность'], '108': ['Culture', 'Культу́ра'], '109': ['Economy', 'Эконо́мика'],
})
RU_T = {'1': 'В кла́ссе', '2': 'Приве́тствия, профе́ссии, зва́ния', '3': 'В го́роде', '4': 'Моя́ семья́', '5': 'Моя́ кварти́ра, пого́да', '6': 'Чле́ны семьи́, вре́мя су́ток', '7': 'В институ́те', '8': 'В магази́не', '9': 'Мы изуча́ем языки́',
        '11': 'Мои́ друзья́', '12': 'Мой го́род', '13': 'Выходно́й день', '14': 'Рабо́чий день', '16': 'Слу́жба в а́рмии', '17': 'В продукто́вом магази́не. Еда́', '18': 'Поку́пки', '19': 'О́тпуск',
        '21': 'Вне́шность', '22': 'Семья́. Хара́ктер. Семе́йные пра́здники', '23': 'Спорт', '24': 'Пра́здники. В гостя́х'}
REV = {10: [7, 8, 9], 15: [13, 14], 20: [18, 19], 25: [23, 24], 31: [29, 30], 36: [32, 33, 34, 35]}
MODS = [['Module I', list(range(1, 11))], ['Module II', list(range(11, 16))], ['Module III', list(range(16, 21))], ['Module IV', list(range(21, 26))],
        ['Module V', list(range(26, 32))], ['Module VI', list(range(32, 37))], ['Module VII', [37, 38]], ['Thematics', list(range(101, 110))]]
LESS = {}
for name, ls in MODS:
    for n in ls:
        t = T[str(n)]; L = {'en': t[0], 'ru': RU_T.get(str(n), t[1])}
        if n in REV: L['rev'] = REV[n]
        LESS[n] = L

# ---------------------------------------------------------------- write
def row(e, kind):
    r = [e['ru'], e['en'], kind if not (kind == 0 and e.get('sub')) else 1, e.get('pos', 'o')]
    extra = {}
    if e.get('lem'): extra['l'] = e['lem']
    if e.get('g'): extra['g'] = e['g']
    if e.get('verbs'): extra['v'] = [orlib.bare(x) for x in e['verbs'] if orlib.bare(x) in VB]
    if extra.get('v') == []: extra.pop('v')
    if extra: r.append(extra)
    return r
course = {'v': 3, 'built': datetime.date.today().isoformat(), 'mods': MODS, 'lessons': LESS,
          'vocab': {n: [row(e, 0) for e in VOC[n]['v']] for n in sorted(VOC)},
          'extra': {n: [row(e, 2) for e in VOC[n]['x']] for n in sorted(VOC) if VOC[n]['x']},
          'verbs': VB, 'vl': {n: VL[n] for n in sorted(VL) if VL[n]}, 'vx': {n: VX[n] for n in sorted(VX)}}
os.makedirs(REPO + '/data', exist_ok=True)
json.dump(course, io.open(REPO + '/data/course.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
used_n = {e['lem'] for n in VOC for k in ('v', 'x') for e in VOC[n][k] if e.get('pos') in ('n', '#') and e.get('lem') in DICT_N}
used_a = {e['lem'] for n in VOC for k in ('v', 'x') for e in VOC[n][k] if e.get('lem') in DICT_A}
json.dump({'n': {k: DICT_N[k] for k in sorted(used_n)}, 'a': {k: DICT_A[k] for k in sorted(used_a)}},
          io.open(REPO + '/data/dict.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
nv = sum(len(VOC[n]['v']) for n in VOC); nx = sum(len(VOC[n]['x']) for n in VOC)
print('core', nv, 'extra', nx, 'verbs', len(VB), 'verb lessons', len(course['vl']), 'nouns', len(used_n), 'adjectives', len(used_a), 'stress fills', len(fills))
print('course.json', os.path.getsize(REPO + '/data/course.json'), 'dict.json', os.path.getsize(REPO + '/data/dict.json'))
if 'missing' in REPORT:
    print('--- verbs with no conjugation data ---')
    for m in missing: print(m)
if 'pos' in REPORT:
    import collections
    c = collections.Counter(e.get('pos') for n in VOC for k in ('v', 'x') for e in VOC[n][k]); print(c)
    for n in VOC:
        for e in VOC[n]['v']:
            if e.get('pos') == 'o': print('  other L%s:' % n, e['ru'], '=', e['en'])
if 'fills' in REPORT: print(sorted(set(fills)))
if 'vph' in REPORT: print(sorted((k, VB[k]['en']) for k in VPH))
