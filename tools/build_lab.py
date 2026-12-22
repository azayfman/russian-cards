"""Build the Texts section (data/lab/*.json) from tools/content/lab/*.txt.

    python tools/build_lab.py <folder with the OpenRussian CSV files> [report]
    python tools/build_lab.py <folder> stress < lines     each line stressed as the builder would ("rule: …" for a rule)

Source files are named by lesson (1-38, 101-109) or, for passages, by exam level (x1 x1p x2 x2p x3).
A letter after the number only splits a long file: s18.txt, s18b.txt.

  s<lesson>.txt   sentence drills, one gap per sentence
      # tag | Title | Rule shown after an answer | optional closed set of choices: в, на, из
      Russian with {answer|hint|wrong, wrong, wrong} = English
    The hint is the dictionary form shown under the gap; leave it out or write - for none. Where the choices differ
    only in meaning (над / под, пришёл / ушёл, налево / направо) the hint carries the meaning instead: an English
    word or an arrow. answer~other accepts a second form. Wrong choices may be left out: they then come from the
    word's own table, from the partner verb when the hint is "impf / pf", or from the section's closed set (only
    when the answer is one of the set). A generated choice that would also be correct Russian in the sentence is
    dropped: the plural spelt like the genitive singular (читаю книги), the genitive after a negated or partitive
    verb, the other number of a command when nobody is addressed.

  q<lesson>.txt   quick reads, blocks separated by a blank line
      [type] Russian text
      = English
      ? Question
      + best answer
      ~ near miss (one specific error in an otherwise plausible answer)
      - tempting, not quite true
      x plainly wrong
      ! why

  lx<level>.txt   passages written to be heard (same layout as the reading passages; no brackets, the voice skips them)
  e<number>.txt   one form of the mock exam: passages held back from everything else, each @ line ending with its level (| 1, | 1+, | 2, | 2+, | 3)
  p<lesson>.txt, px<level>.txt   passages, each starting with an @ line
      @ Russian title | genre | English title
      Russian paragraph (one per line)
      = English paragraph (one for each Russian paragraph, in order)
      * word — gloss; word — gloss      (a phrase glosses its words only where they stand together in a sentence)
      ? [type] Question
      + best // why
      ~ near miss // name the decisive detail and explain the error
      - tempting // why
      x wrong // why
      ^ words quoted from the passage that hold the answer | a second quote

Make the near miss as specific as the best answer. Change a time, person, condition or inference.
A true but vague summary makes the question too easy. Check that the prompt tests the difference
and that the passage supports exactly one choice. Keep all four choices similar in style.
Question types: main detail infer cause purpose tone vocab seq ref num.
The English is American (apartment, elevator, schedule, color), like the course's own word lists.
After adding questions run tools/lab_lengths.py: the best answer should be the longest choice about one time in four, not most of the time.
An apostrophe after a vowel sets the stress by hand where the dictionary cannot decide.
Item ids are hashes of the text; tools/lab_ids.json remembers the text of every id, so an edited item keeps its id
(and the learner's record). A trial build goes to LAB_OUT=<folder> and leaves data/lab and lab_ids.json alone.
Set LAB_HOMO=<file> to list every stress mark that was chosen between two readings (стои́т / сто́ит, воды́ / во́ды),
with its sentence, and <file>.pruned for the choices that were dropped.
"""
import sys, os, io, re, json, hashlib, base64, glob
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); os.chdir(ROOT); sys.path.insert(0, HERE)
import orlib
from orlib import acc, key, nvow, A, VOW
mono = lambda t: re.sub('[а-яёА-ЯЁ' + A + ']+', lambda m: m.group(0).replace(A, '') if nvow(m.group(0)) < 2 else m.group(0), t)      # a one-syllable word needs no stress mark      # defined here: tools/build_tr.py runs only the part above «wrong choices for a gap»
ORDIR = sys.argv[1] if len(sys.argv) > 1 else None; REPORT = len(sys.argv) > 2
if not ORDIR: sys.exit('usage: python tools/build_lab.py <OpenRussian folder> [report]')
SRC = 'tools/content/lab'; OUT = os.environ.get('LAB_OUT') or 'data/lab'; os.makedirs(OUT, exist_ok=True)      # LAB_OUT=<folder>: a trial build that leaves data/lab alone
TYPES = ['main', 'detail', 'infer', 'cause', 'purpose', 'tone', 'vocab', 'seq', 'ref', 'num']
WORD = '[а-яёА-ЯЁ' + A + "']+"
bare = lambda s: s.replace(A, '').replace("'", '')

course = json.load(io.open('data/course.json', encoding='utf-8')); dic = json.load(io.open('data/dict.json', encoding='utf-8'))
OR = orlib.load(ORDIR); LEM = OR['lemma']
CASES = ['nom', 'gen', 'dat', 'acc', 'inst', 'prep']
NSLOT = [f'{n}_{c}' for n in ('sg', 'pl') for c in CASES]
ASLOT = [f'decl_{g}_{c}' for g in ('m', 'f', 'n', 'pl') for c in CASES] + ['short_m', 'short_f', 'short_n', 'short_pl', 'comparative']
VSLOT = ['presfut_sg1', 'presfut_sg2', 'presfut_sg3', 'presfut_pl1', 'presfut_pl2', 'presfut_pl3', 'past_m', 'past_f', 'past_n', 'past_pl', 'imperative_sg', 'imperative_pl']
# readings the tables give wrongly for this course, put right in the tables, in the course's own marks and in free text:
# здоро́ва 'well' (здорова́ is 'hefty'), бо́льно 'it hurts', клу́бы 'clubs' (клубы́ are puffs of smoke), начался́ as in the verb table
CORR = {key(acc(v)): acc(v) for v in '''никому' здоро'ва здоро'вы бо'льно клу'бы клу'бов клу'бам клу'бами клу'бах начался' занялся' полчаса' контро'лем
    нобе'левский нобе'левская нобе'левское нобе'левские нобе'левского нобе'левской нобе'левскую нобе'левских нобе'левскому нобе'левским нобе'левскими нобе'левском'''.split()}
variants = lambda v: [CORR.get(key(y), y) for y in (acc(x.strip(' ()[]-')).lower() for x in re.split(r'[,;/]', v or '') if re.search('[а-яё]', x, re.I))]

# words the tables lack: personal pronouns (with the forms used after a preposition), наш and ваш, a few numerals
def prow(*f): return {c: [acc(x) for x in v.split('/')] for c, v in zip(CASES, f)}
MAN = {
    'я': prow('я', "меня'", 'мне', "меня'", "мной/мно'ю", 'мне'), 'ты': prow('ты', "тебя'", "тебе'", "тебя'", "тобо'й/тобо'ю", "тебе'"),
    'он': prow('он', "его'/него'", "ему'/нему'", "его'/него'", 'им/ним', 'нём'), 'оно': prow("оно'", "его'/него'", "ему'/нему'", "его'/него'", 'им/ним', 'нём'),
    'она': prow("она'", 'её/неё', 'ей/ней', 'её/неё', 'ей/ней/ею/нею', 'ней'), 'мы': prow('мы', 'нас', 'нам', 'нас', "на'ми", 'нас'), 'вы': prow('вы', 'вас', 'вам', 'вас', "ва'ми", 'вас'),
    'они': prow("они'", 'их/них', 'им/ним', 'их/них', "и'ми/ни'ми", 'них'), 'кто': prow('кто', "кого'", "кому'", "кого'", 'кем', 'ком'), 'что': prow('что', "чего'", "чему'", 'что', 'чем', 'чём'),
    'себя': prow('', "себя'", "себе'", "себя'", "собо'й", "себе'"),
    'два': prow('два/две', 'двух', 'двум', 'два/две/двух', "двумя'", 'двух'), 'три': prow('три', 'трёх', 'трём', 'три/трёх', "тремя'", 'трёх'), 'четыре': prow("четы'ре", 'четырёх', 'четырём', "четы'ре/четырёх", "четырьмя'", 'четырёх'),
    'оба': prow("о'ба/о'бе", "обо'их/обе'их", "обо'им/обе'им", "о'ба/о'бе/обо'их/обе'их", "обо'ими/обе'ими", "обо'их/обе'их"),
    'сколько': prow("ско'лько", "ско'льких", "ско'льким", "ско'лько/ско'льких", "ско'лькими", "ско'льких"), 'один': None,
}
for _n, _g, _i in [("пять", "пяти'", "пятью'"), ("шесть", "шести'", "шестью'"), ("семь", "семи'", "семью'"), ("восемь", "восьми'", "восемью'"), ("девять", "девяти'", "девятью'"), ("десять", "десяти'", "десятью'"),
                   ("одиннадцать", "оди'ннадцати", "оди'ннадцатью"), ("двенадцать", "двена'дцати", "двена'дцатью"), ("тринадцать", "трина'дцати", "трина'дцатью"), ("четырнадцать", "четы'рнадцати", "четы'рнадцатью"), ("пятнадцать", "пятна'дцати", "пятна'дцатью"),
                   ("шестнадцать", "шестна'дцати", "шестна'дцатью"), ("семнадцать", "семна'дцати", "семна'дцатью"), ("восемнадцать", "восемна'дцати", "восемна'дцатью"), ("девятнадцать", "девятна'дцати", "девятна'дцатью"),
                   ("двадцать", "двадцати'", "двадцатью'"), ("тридцать", "тридцати'", "тридцатью'"), ("сто", "ста", "ста"), ("сорок", "сорока'", "сорока'")]:
    MAN[key(acc(_n))] = prow(_n, _g, _g, _n, _i, _g)
for _n, _g, _i in [("пятьдеся'т", "пяти'десяти", "пятью'десятью"), ("шестьдеся'т", "шести'десяти", "шестью'десятью"), ("се'мьдесят", "семи'десяти", "семью'десятью"), ("во'семьдесят", "восьми'десяти", "восемью'десятью")]:
    MAN[key(acc(_n))] = prow(_n, _g, _g, _n, _i, _g)
MAN['девяносто'] = prow("девяно'сто", "девяно'ста", "девяно'ста", "девяно'сто", "девяно'ста", "девяно'ста")
MAN['несколько'] = prow("не'сколько", "не'скольких", "не'скольким", "не'сколько/не'скольких", "не'сколькими", "не'скольких")
for _n, _g, _d, _i, _p in [("две'сти", "двухсо'т", "двумста'м", "двумяста'ми", "двухста'х"), ("три'ста", "трёхсо'т", "трёмста'м", "тремяста'ми", "трёхста'х"), ("четы'реста", "четырёхсо'т", "четырёмста'м", "четырьмяста'ми", "четырёхста'х"),
                           ("пятьсо'т", "пятисо'т", "пятиста'м", "пятьюста'ми", "пятиста'х"), ("шестьсо'т", "шестисо'т", "шестиста'м", "шестьюста'ми", "шестиста'х"), ("семьсо'т", "семисо'т", "семиста'м", "семьюста'ми", "семиста'х"),
                           ("восемьсо'т", "восьмисо'т", "восьмиста'м", "восьмьюста'ми", "восьмиста'х"), ("девятьсо'т", "девятисо'т", "девятиста'м", "девятьюста'ми", "девятиста'х")]:
    MAN[key(acc(_n))] = prow(_n, _g, _d, _n, _i, _p)      # the tens and hundreds in every case (о́коло семи́десяти, двухсо́т)
def poss(st, stress_end):      # наш, ваш
    e = {'m': ['', 'его', 'ему', '/его', 'им', 'ем'], 'f': ['а', 'ей', 'ей', 'у', 'ей', 'ей'], 'n': ['е', 'его', 'ему', 'е', 'им', 'ем'], 'pl': ['и', 'их', 'им', 'и/их', 'ими', 'их']}
    r = {'accented': acc(st), 'bare': bare(st)}
    for g in e:
        for c, x in zip(CASES, e[g]): r[f'decl_{g}_{c}'] = ', '.join(acc(st) + y for y in x.split('/'))
    return r
for w in ("на'ш", "ва'ш"): LEM['adjectives'].setdefault(key(acc(w)), []).append(poss(w, False))
ODIN = {'accented': "оди'н", 'bare': 'один'}
for g, fs in {'m': "оди'н одного' одному' оди'н/одного' одни'м одно'м", 'f': "одна' одно'й одно'й одну' одно'й одно'й", 'n': "одно' одного' одному' одно' одни'м одно'м", 'pl': "одни' одни'х одни'м одни'/одни'х одни'ми одни'х"}.items():
    for c, x in zip(CASES, fs.split()): ODIN[f'decl_{g}_{c}'] = x.replace('/', ', ')
LEM['adjectives'].setdefault('один', []).append(ODIN)
for r in LEM['verbs'].get('быть', []):      # the table gives «есть» six times; the forms a learner needs are the future ones
    for s, x in zip(VSLOT[:6], "бу'ду бу'дешь бу'дет бу'дем бу'дете бу'дут".split()): r[s] = x

PASTOK = re.compile(r'(?:[аеёиоуыэюя]л[аои]?|[бгдзкпрсхшч](?:л[аои])?)(?:ся|сь)?$')      # a past form: -л, -ла, -ло, -ли after a vowel, or нёс, рос, мог, лёг, умер, шла, обры́дла (not «отража́тла»)
RARE_LEMMAS = {'больший', 'меньший', 'полк'}      # «большая» is большой, «полки» are shelves unless the hint says полк
def entries(lemma, _deep=True):
    """Every table row for a dictionary form: [(kind, {slot: [forms]})]."""
    k = key(acc(lemma)); out = []
    if MAN.get(k): return [('p', MAN[k])]      # the hand-made table is the whole truth for these words
    for r in LEM['nouns'].get(k, []): out.append(('n', {s: variants(r[s]) for s in NSLOT if r.get(s)}))
    for r in LEM['adjectives'].get(k, []): out.append(('a', {s: variants(r[s]) for s in ASLOT if r.get(s)}))
    for r in LEM['verbs'].get(k, []):
        f = {s: [x for x in variants(r[s]) if not s.startswith('past') or PASTOK.search(bare(x))] for s in VSLOT if r.get(s)}      # a damaged past («отража́тла») never becomes a choice
        f['inf'] = [acc(r['accented'] or r['bare']).lower()]; f['_asp'] = r.get('aspect', ''); out.append(('v', f))
    out = [(t, f) for t, f in out if any(v for s, v in f.items() if s != '_asp')]
    if not out and _deep:      # the hint may be written as it reads in a phrase («моя сестра»): go back to the dictionary form
        for l in sorted(form2lem.get(k, ()), key=lambda l: (l in RARE_LEMMAS, l)):
            out += entries(l, False)
            if out and l not in RARE_LEMMAS and any(x in RARE_LEMMAS for x in form2lem.get(k, ())): break
    return out
def slots_of(f, word):
    k = key(word); w = bare(word).lower()
    exact = [s for s, v in f.items() if s != '_asp' and any(bare(x).lower() == w for x in v)]      # «все» is not «всё»
    return exact or [s for s, v in f.items() if s != '_asp' and any(key(x) == k for x in v)]
def form_at(f, s, like=None):
    v = f.get(s) or []
    if like: v = [x for x in v if key(x) == key(like)] or v
    return v[0] if v else None

# ---------------------------------------------------------------- stress marks (the same order of trust as build_content.py)
own = {}; HOMO = []
# names, participles and other forms the tables do not hold, with the stress set by hand
EXTRA_STRESS = {key(acc(w)): acc(w) for w in '''а'нна а'нны а'нне а'нну а'нной анто'н анто'на анто'ну анто'ном оле'г оле'га оле'гу оле'гом ива'н ива'на ива'ну ива'ном ни'на ни'ны ни'не ни'ну са'ша са'ши са'ше са'шу серге'й серге'я серге'ю
мари'я мари'и мари'ю о'ля о'ли о'ле о'лю и'горь и'горя и'горю о'льга о'льги о'льге о'льгу петро'вна петро'вны петро'вне петро'вну ива'новна ива'новны ива'новне ива'новну серге'евна
петро'вич петро'вича ива'нович ива'новича ильи'ч ми'ша ми'ши ми'ше ми'шу пе'тя пе'ти пе'те пе'тю па'вел ивано'в ивано'ва ивано'ву ивано'вой ивано'вых ири'на ири'ны ка'тя ка'ти ка'те ка'тю ди'ма ди'мы ди'ме
ма'ша ма'ши ма'ше ма'шу да'ша да'ши ко'ля ко'лю тиму'р ва'ся а'ня а'ни и'ра и'ры андре'й андре'я ви'ктор ви'ктора ви'ктору илья' мэ'ри лу'нин пу'шкин пу'шкина пу'шкину че'хов че'хова соколо'в соколо'ва
бело'в бело'ва моро'зова кузнецо'ва петро'в петро'ва петро'ву петро'вой смирно'в смирно'ва смирно'вой сиби'рь сиби'ри кита'й кита'я кита'ем кита'е
нибу'дь ли'бо та'ки посреди' мла'дше ста'рше не'скольких неслуча'йно
восемна'дцати шестна'дцати семна'дцати пятна'дцати пяти'десяти шести'десяти
внима'тельнее споко'йнее точне'е
подозрева'емого подозрева'емых подозрева'емый подозрева'емому заде'ржан заде'ржана заде'ржаны заде'ржанного постро'ен постро'ена постро'ено постро'ены постро'енном напи'сан напи'сана напи'сано напи'саны
поста'влен поста'влена поста'влены сде'лан сде'лана сде'лано сде'ланы сде'ланные про'дан про'даны заброни'рован заброни'рована поте'рян поте'ряна поте'ряны пропа'вших сда'ны назна'чен назна'чена назна'чено
на'йден на'йдена на'йдены ку'плен ку'плена ку'плены включено' включены' полу'чен полу'чена полу'чены полу'ченные зака'зан зака'зана зака'заны прове'рен прове'рены объя'влен объя'влена объя'влено
вы'несен предъя'влено вы'ключен скопи'рованы вы'брано вы'бран определены' укра'шен укра'шена укра'шены разру'шен разру'шена разру'шены закры'т откры'та откры'ты
получи'в верну'вшись уви'дев чита'я соверша'я возвраща'ясь отвеча'я укра'в вы'йдя соверши'в прочита'в отве'тив призна'в узна'в задержа'в покупа'я верну'в жела'я дозвони'вшись
звони'вший вы'бравший оста'вивший прорабо'тавшая поддержа'вший разделя'ющий
физподгото'вки физподгото'вка физподгото'вку коля'сочников часовы'х вселе'нной соуча'стника перегово'рах опла'чивается записа'лся
ска'чивать ска'чиваю ска'чиваешь ска'чивает ска'чиваем ска'чиваете ска'чивают ска'чивал ска'чивала ска'чивали ска'чивай ска'чивайте ска'чивающий ска'чивающие ска'чивающих ска'чивающая'''.split()}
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
FORMS = OR['forms']
FIXED = {'или': 'и́ли', 'если': 'е́сли', 'очень': 'о́чень', 'уже': 'уже́', 'это': 'э́то', 'эта': 'э́та', 'эти': 'э́ти', 'его': 'его́', 'она': 'она́', 'они': 'они́', 'оно': 'оно́', 'меня': 'меня́', 'тебя': 'тебя́', 'мои': 'мои́', 'твои': 'твои́', 'моя': 'моя́', 'твоя': 'твоя́',
         'наша': 'на́ша', 'ваша': 'ва́ша', 'ваше': 'ва́ше', 'наше': 'на́ше', 'наши': 'на́ши', 'ваши': 'ва́ши', 'себя': 'себя́', 'него': 'него́', 'тоже': 'то́же', 'ему': 'ему́', 'этот': 'э́тот', 'этом': 'э́том', 'этой': 'э́той', 'эту': 'э́ту', 'этого': 'э́того', 'этому': 'э́тому',
         'чего': 'чего́', 'кого': 'кого́', 'когда': 'когда́', 'куда': 'куда́', 'пока': 'пока́', 'около': 'о́коло', 'после': 'по́сле', 'через': 'че́рез', 'перед': 'пе́ред', 'между': 'ме́жду', 'чтобы': 'что́бы', 'какой': 'како́й', 'какая': 'кака́я', 'какое': 'како́е', 'какие': 'каки́е',
         'моей': 'мое́й', 'моего': 'моего́', 'нашем': 'на́шем', 'нашей': 'на́шей', 'своей': 'свое́й', 'свою': 'свою́', 'своих': 'свои́х', 'одного': 'одного́', 'одной': 'одно́й', 'тебе': 'тебе́', 'себе': 'себе́', 'мною': 'мно́ю', 'тобой': 'тобо́й', 'собой': 'собо́й', 'нами': 'на́ми', 'вами': 'ва́ми', 'ими': 'и́ми',
         'нему': 'нему́', 'ними': 'ни́ми', 'кому': 'кому́', 'чему': 'чему́', 'этих': 'э́тих', 'этим': 'э́тим', 'этими': 'э́тими', 'также': 'та́кже', 'потому': 'потому́', 'поэтому': 'поэ́тому', 'сколько': 'ско́лько', 'несколько': 'не́сколько', 'много': 'мно́го', 'мало': 'ма́ло',
         'только': 'то́лько', 'даже': 'да́же', 'ещё': 'ещё', 'опять': 'опя́ть', 'всегда': 'всегда́', 'иногда': 'иногда́', 'никогда': 'никогда́', 'сегодня': 'сего́дня', 'завтра': 'за́втра', 'вчера': 'вчера́', 'сейчас': 'сейча́с', 'здесь': 'здесь', 'потом': 'пото́м', 'тогда': 'тогда́', 'почему': 'почему́', 'зачем': 'заче́м', 'откуда': 'отку́да',
         'туда': 'туда́', 'сюда': 'сюда́', 'оттуда': 'отту́да', 'тому': 'тому́', 'того': 'того́', 'чтоб': 'чтоб', 'хотя': 'хотя́', 'однако': 'одна́ко', 'который': 'кото́рый', 'свои': 'свои́', 'своя': 'своя́', 'своё': 'своё', 'моё': 'моё', 'твоё': 'твоё', 'моим': 'мои́м', 'моих': 'мои́х', 'моими': 'мои́ми', 'мою': 'мою́', 'твою': 'твою́',
         'твоей': 'твое́й', 'твоего': 'твоего́', 'твоему': 'твоему́', 'моему': 'моему́', 'своего': 'своего́', 'своему': 'своему́', 'своим': 'свои́м', 'своими': 'свои́ми', 'нашего': 'на́шего', 'вашего': 'ва́шего', 'нашему': 'на́шему', 'вашему': 'ва́шему', 'нашу': 'на́шу', 'вашу': 'ва́шу', 'вашей': 'ва́шей', 'вашем': 'ва́шем',
         'наших': 'на́ших', 'ваших': 'ва́ших', 'нашим': 'на́шим', 'вашим': 'ва́шим', 'нашими': 'на́шими', 'вашими': 'ва́шими', 'кроме': 'кро́ме', 'вместо': 'вме́сто', 'среди': 'среди́', 'против': 'про́тив', 'вокруг': 'вокру́г', 'мимо': 'ми́мо', 'вдоль': 'вдоль', 'ради': 'ра́ди', 'кого-то': 'кого́-то', 'было': 'бы́ло', 'были': 'бы́ли', 'была': 'была́',
         'будет': 'бу́дет', 'будут': 'бу́дут', 'буду': 'бу́ду', 'будем': 'бу́дем', 'будешь': 'бу́дешь', 'будете': 'бу́дете', 'нужно': 'ну́жно', 'надо': 'на́до', 'можно': 'мо́жно', 'нельзя': 'нельзя́', 'больше': 'бо́льше', 'меньше': 'ме́ньше', 'лучше': 'лу́чше', 'хуже': 'ху́же', 'дома': None, 'стоит': None}
FIXED.update(CORR)
for _k, _v in CORR.items(): own[_k] = {_v}
# a capitalized word that is a name or a place: Со́чи is no command of сочи́ть, Толсто́й no form of то́лстый, Ма́ши no command of маха́ть
NAME_ST = {key(acc(w)): acc(w) for w in '''со'чи толсто'й толсто'го толсто'му толсты'м толсто'м толста'я ма'ши ма'шей ма'шу ка'тей са'шей ми'шей о'лей ни'ной а'нной
та'ня та'ни та'не та'ню та'ней ната'ша ната'ши ната'ше ната'шу ната'шей да'рья да'рьи да'рье да'рью да'рьей еле'на еле'ны еле'не еле'ну еле'ной
и'горевна и'горевны и'горевне и'горевну и'горевной па'вловна па'вловны па'вловне па'вловну па'вловной па'влович па'вловича орло'в орло'ва орло'ву орло'вым орло'ве орло'вой
дени'с дени'са дени'су дени'сом дени'се хосе' ко'стя ко'сти ко'сте ко'стю ко'стей све'та све'ты све'те све'ту све'той ле'на ле'ны ле'не ле'ну ле'ной
достое'вский достое'вского достое'вскому достое'вским достое'вском'''.split()}
# по-мо́ему is one word: the dative моему́ must not be read into it
POHY = {key(acc(w)): acc(w) for w in "мо'ему тво'ему сво'ему ва'шему на'шему пре'жнему друго'му но'вому ра'зному настоя'щему ста'рому хоро'шему".split()}
ALSO = {'среду': {acc("сре'ду"), acc("среду'")}}
AFTER = {('к', 'утру'): acc("утру'"), ('без', 'вести'): acc("ве'сти")}      # set phrases: к утру́      # the tables hold only среду́ (the environment), so the weekday rule in by_context never ran
def recase(v, tok): return ''.join((c.upper() if tok[i - v[:i].count(A)].isupper() else c) if c != A else A for i, c in enumerate(v))
def kinds_of(form):      # which tables hold this stressed form: n, a, v
    return {t for l in FSL1.get(form.lower(), ()) for t, tb in (('n', 'nouns'), ('a', 'adjectives'), ('v', 'verbs')) if form.lower() in FSLT.get((l, tb), ())}
def verb_forms(inf):
    return {x for r in LEM['verbs'].get(key(inf), []) for s in VSLOT for x in variants(r.get(s))}
unknown, ambiguous = [], []
# Where one spelling has two stresses, the word before it usually tells which form it is.
GEN_BEFORE = set('''из-за из-под впереди вдоль возле посреди ради внутри позади нет два две три четыре оба обе полтора полторы у из до после около без для от с со много мало сколько немного несколько больше меньше стакан стакана бутылка бутылку бутылки чашка чашку чашки пачка пачку пачки кусок куска
    ложка ложки ложку стакана килограмм килограмма литр литра половина половину половины пол цвет цвета центр центра было будет кроме вместо напротив мимо вокруг против среди ни'''.split())
PL_BEFORE = set('эти те все мои твои наши ваши свои такие какие многие некоторые другие разные'.split())
PREFER = {'килограммов': 'килогра́ммов', 'пустите': 'пусти́те', 'посмотрите': 'посмотри́те', 'подать': 'пода́ть', 'планирует': 'плани́рует', 'крупы': 'кру́пы', 'выносили': 'выноси́ли', 'спора': 'спо́ра', 'спешит': 'спеши́т', 'мазок': 'мазо́к', 'подняли': 'по́дняли', 'пары': 'па́ры', 'парах': 'па́рах', 'планируют': 'плани́руют', 'чеки': 'че́ки', 'временного': 'вре́менного', 'раздался': 'разда́лся', 'пугал': 'пуга́л', 'ворот': 'воро́т', 'вычитаем': 'вычита́ем', 'селе': 'селе́', 'литров': 'ли́тров', 'свойство': 'сво́йство', 'комплекс': 'ко́мплекс', 'работодатель': 'работода́тель', 'транспорт': 'тра́нспорт', 'хлопок': 'хлопо́к', 'главы': 'главы́', 'мука': 'мука́', 'заводской': 'заводско́й', 'тени': 'те́ни', 'купе': 'купе́', 'душа': 'душа́', 'добро': 'добро́', 'снятая': 'сня́тая', 'снятого': 'сня́того', 'снятом': 'сня́том', 'снято': 'сня́то', 'сняты': 'сня́ты', 'восхитить': 'восхити́ть', 'метод': 'ме́тод', 'принята': 'принята́', 'тигров': 'ти́гров', 'сторож': 'сто́рож', 'транспорта': 'тра́нспорта', 'змея': 'змея́', 'округ': 'о́круг', 'меньшая': 'ме́ньшая', 'назван': 'на́зван', 'названа': 'названа́', 'названо': 'на́звано', 'названы': 'на́званы', 'транспорте': 'тра́нспорте', 'задал': 'за́дал', 'задали': 'за́дали', 'судей': 'суде́й', 'пропали': 'пропа́ли', 'удалось': 'удало́сь', 'взорвалось': 'взорвало́сь', 'вывозить': 'вывози́ть', 'любим': 'лю́бим', 'сорока': 'сорока́', 'начал': 'на́чал', 'продуктов': 'проду́ктов', 'добры': 'добры́', 'парке': 'па́рке', 'утра': 'утра́', 'вечера': 'ве́чера', 'минут': 'мину́т', 'потом': 'пото́м', 'домой': 'домо́й', 'пока': 'пока́', 'мою': 'мою́', 'моей': 'мое́й', 'большой': 'большо́й', 'большая': 'больша́я', 'большие': 'больши́е', 'большое': 'большо́е', 'большую': 'большу́ю', 'большим': 'больши́м', 'больших': 'больши́х',
          'большого': 'большо́го', 'большом': 'большо́м', 'дорогой': 'дорого́й', 'дорогая': 'дорога́я', 'дорогие': 'дороги́е', 'дорогое': 'дорого́е', 'дорогую': 'дорогу́ю', 'дорого': 'до́рого', 'мало': 'ма́ло', 'часов': 'часо́в', 'часы': 'часы́', 'пошли': 'пошли́', 'нашли': 'нашли́', 'пили': 'пи́ли',
          'знаком': 'знако́м', 'вести': 'вести́', 'жил': 'жил', 'города': None, 'видите': 'ви́дите', 'ходите': 'хо́дите', 'любите': 'лю́бите', 'пишите': 'пиши́те', 'смотрите': 'смо́трите', 'купите': 'ку́пите', 'скажите': 'скажи́те', 'покажите': 'покажи́те', 'уже': 'уже́', 'тоже': 'то́же', 'плачу': 'плачу́', 'муку': 'муку́', 'полки': 'по́лки', 'полками': 'по́лками', 'полках': 'по́лках', 'полкам': 'по́лкам', 'стоите': 'стои́те', 'врезался': 'вре́зался', 'врезалась': 'вре́залась', 'врезались': 'вре́зались', 'свежее': 'све́жее'}
SOFT = {'полотна': 'полотна́', 'луга': 'лу́га', 'глубины': 'глубины́', 'права': 'права́', 'мастера': 'ма́стера', 'признаются': 'признаю́тся', 'среды': 'среды́', 'долей': 'доле́й', 'века': 'ве́ка', 'руды': 'руды́', 'директора': 'дире́ктора', 'вина': 'вина́', 'борта': 'бо́рта', 'узнают': 'узнаю́т', 'высоты': 'высоты́', 'самой': 'са́мой', 'самого': 'са́мого', 'сведениям': 'све́дениям', 'сведениях': 'све́дениях', 'сердца': 'се́рдца', 'планировать': 'плани́ровать', 'плиты': 'плиты́', 'парка': 'па́рка', 'дороги': 'доро́ги', 'врезаться': 'вре́заться', 'села': 'се́ла', 'село': 'село́', 'полке': 'по́лке', 'угле': 'угле́', 'кольца': 'ко́льца', 'самом': 'са́мом', 'звонок': 'звоно́к', 'парком': 'па́рком', 'другом': 'дру́гом', 'снега': 'сне́га', 'судьи': 'судьи́', 'бороды': 'бороды́', 'лица': 'ли́ца', 'волос': 'во́лос', 'синее': 'си́нее', 'роста': 'ро́ста', 'начало': 'на́чало', 'метров': 'ме́тров', 'лесе': 'ле́се', 'начала': 'начала́', 'масла': 'ма́сла', 'сахара': 'са́хара', 'яйца': 'я́йца', 'полка': 'по́лка', 'дорога': 'доро́га', 'видно': 'ви́дно', 'километров': 'киломе́тров', 'лета': 'ле́та', 'города': 'го́рода', 'моря': 'мо́ря', 'поля': 'по́ля',
        'цены': 'це́ны', 'реки': 'реки́', 'горы': 'го́ры', 'руки': 'ру́ки', 'ноги': 'но́ги', 'семьи': 'семьи́', 'сестры': 'сестры́', 'жены': 'жены́', 'войны': 'войны́', 'зимы': 'зимы́', 'весны': 'весны́', 'стены': 'сте́ны', 'земли': 'земли́', 'игры': 'игры́', 'травы': 'тра́вы', 'головы': 'головы́',
        'учителя': 'учи́теля', 'доктора': 'до́ктора', 'поезда': 'по́езда', 'вечера': 'ве́чера', 'берега': 'бе́рега', 'леса': 'ле́са', 'острова': 'о́строва', 'номера': 'но́мера', 'адреса': 'а́дреса', 'дома': 'до́ма', 'цвета': 'цве́та', 'года': 'го́да', 'мира': 'ми́ра', 'письма': 'пи́сьма', 'дела': 'дела́', 'глаза': 'глаза́', 'места': 'места́', 'слова': 'слова́', 'окна': 'о́кна', 'страны': 'стра́ны', 'воды': 'воды́'}
LOC2 = set('''порту аэропорту берегу саду лесу мосту шкафу полу углу снегу льду носу рту лбу бою краю раю плену тылу строю ряду кругу пруду балу крыму дону быту долгу дыму поту
    соку ходу цвету шагу боку борту свету посту роду тазу пиру плоту стогу часу глазу лугу мху детсаду аду бреду виду меду мёду сети'''.split())      # в сети́ too
def loc2(tok, prev):      # в порту́, на берегу́, в большом саду́: the second prepositional of these nouns is stressed on the ending
    p = key(prev or '')
    if key(tok) in LOC2 and (p in ('в', 'во', 'на') or (len(p) > 3 and p.endswith(('ом', 'ем')))): return bare(tok) + A
    return None
INFS = None
BOLSH = {'большая': 'больша́я', 'большое': 'большо́е', 'большие': 'больши́е', 'большую': 'большу́ю', 'большой': 'большо́й', 'большим': 'больши́м', 'большими': 'больши́ми', 'больших': 'больши́х', 'большому': 'большо́му'}
MONEY = re.compile(r'(?<![а-яё])(сколько|столько|рубл[а-яё]*|копе[а-яё]*|доллар[а-яё]*|евро|тысяч[а-яё]*|миллион[а-яё]*|дорого|дороже|дёшево|дешево|дешевле|недорого|денег|деньги|бесплатно|процент[а-яё]*|цен[аеуыой][а-яё]*)(?![а-яё])')
TIMEW = set("""понедельник вторник среду четверг пятницу субботу воскресенье января февраля марта апреля мая июня июля августа сентября октября ноября декабря год года году годы неделю неделе недели
    месяц месяца месяце утром вечером днём ночью зимой весной летом осенью утра вечера дня ночи час часа часов минут минуты времени раз раза сутки суток""".split())
LEAD = set("""но а и да же ведь вот ну зато однако причём потом тогда теперь сейчас здесь там тут где когда если бы что пока хотя как уже ещё даже только слева справа рядом сегодня завтра вчера обычно
    иногда всегда это поэтому тоже также или либо""".split())
IMPLEAD = set('не ну а и но да лучше обязательно только никогда всегда сначала теперь просто пожалуйста тогда потом ещё больше'.split())
SUBORD = set('когда если что пока где куда как почему чтобы хотя потому который которые которую'.split())
MASS = set('воды вина муки зерна масла сахара снега ветчины руды нефти'.split())
SAM = {'самого': ("са'мого", "самого'"), 'самой': ("са'мой", "само'й"), 'самому': ("са'мому", "самому'"), 'самом': ("са'мом", "само'м")}
EDGE = set('с со до у от из возле около к ко в во на по под над перед после за'.split())
def _lems(w): return set(form2lem.get(key(w), ())) | {key(w)}
def is_adj(w): return bool(w) and any(LEM['adjectives'].get(l) for l in _lems(w))
def is_verb(w): return bool(w) and any(LEM['verbs'].get(l) for l in _lems(w))
def is_noun(w): return bool(w) and any(LEM['nouns'].get(l) for l in _lems(w))
def head_noun(w):      # false for a form that is only dative: «дал брату книги» has two objects, «чемпионом страны» has one
    ok = False
    for l in _lems(w):
        for r in LEM['nouns'].get(l, []):
            for sl in NSLOT:
                if any(key(x) == key(w) for x in variants(r.get(sl))) and sl.split('_')[1] != 'dat': ok = True
    return ok
def plural_next(w): return bool(w) and ((is_verb(w) and re.search(r'(ут|ют|ат|ят|ли|лись|ются|утся|атся|ятся)$', w)) or re.search(r'(ены|аны|яты|иты|ыты)$', w) or (w.endswith(('ые', 'ие')) and is_adj(w)))
def by_context(tok, cand, prev, nxt, ctx=''):
    """Choose between two readings of one spelling from the words around it. None: nothing here decides."""
    global INFS
    k = key(tok); p = key(prev or ''); comma = ctx.endswith(' ,'); ctx = ctx[:-2] if comma else ctx
    words = ctx.split(); nw = [w for w in (nxt or '').split() if w != '!']; n1 = nw[0] if nw else ''
    if INFS is None: INFS = set(LEM['verbs'])
    if k in ('стоит', 'стоят'):      # сто́ит: it costs, it is worth doing; стои́т: it stands
        n2 = nw[1:] if n1 in ('ли', 'не') else nw      # стоит ли идти, стоит не отменять
        worth = (bool(n2) and n2[0] in INFS and n2[0] not in ('пять', 'шесть', 'девять', 'десять')) or (p == 'не' and n1 not in PREPS)      # «Не сто́ит», «не сто́ит благодарности»; «не стои́т на месте»
        money = MONEY.search(ctx + ' ' + ' '.join(nw)) or re.match(r'\d', n1) or n1 in ('меньше', 'больше', 'намного', 'столько', 'гораздо', 'вдвое', 'почти')
        return acc({'стоит': "сто'ит" if money or worth else "стои'т", 'стоят': "сто'ят" if money or worth else "стоя'т"}[k])
    if k in BOLSH: return bare(tok).lower()[:1] + 'о' + A + bare(tok).lower()[2:] if re.match(r'(часть|части|частью|половин)', nxt or '') else BOLSH[k]
    if k == 'среду': return acc("среду'" if re.search('окружающ|природн|городск|языков', ctx) else "сре'ду")
    if k == 'волос': return acc("воло'с" if p in GEN_BEFORE or re.search(r'(ых|их)$', p) else "во'лос")      # седы́х воло́с: the genitive plural
    v = loc2(tok, prev)
    if v: return v
    if p in ('я', 'ты', 'он', 'она', 'мы', 'вы', 'они') and not comma:      # after a subject pronoun the verb: «я зову́ её», not the dative of зов
        vb = [x for x in cand if 'v' in kinds_of(x)]
        if len(vb) == 1 and len(cand) > 1: return vb[0]
    real_imp = {x for l in form2lem.get(k, ()) for r in LEM['verbs'].get(l, []) for x in variants(r.get('imperative_pl'))}      # стои́те is no command: it only looks like one
    imp = [x for x in cand if x.endswith((acc("и'те"), acc("и'тесь"))) and x in real_imp]      # ку́пите (you will buy) or купи́те (buy!)
    others = [x for x in cand if x not in imp]
    if imp and others and k.endswith(('ите', 'итесь')):
        ind = next((x for x in others if not x.startswith('вы' + A)), others[0])
        if p in SUBORD or re.search(r'(^|\s)вы(\s|$)', ctx) or re.match(r'(ли\s+)?вы(\s|$)', nxt or ''): return ind
        if '!' in (nxt or '') or all(w in IMPLEAD for w in words) or comma or p == 'пожалуйста' or 'пожалуйста' in nw[:3] or re.search('будьте|давайте', ctx): return imp[0]
    if k == 'году': return acc("году'" if p in ('в', 'на') or (prev or '').endswith(('ом', 'ем')) or any(w in ('в', 'во', 'на') for w in words[-3:]) else "го'ду")
    if k == 'часа': return acc("часа'" if p in ('два', 'три', 'четыре', 'полтора', 'половиной') or re.search(r'[234]$', prev or '') or re.match(r'(в\s+)?(два|три|четыре|полтора)(\s|$)', ' '.join(nw)) else "ча'са")
    if k == 'дома': return acc("дома'" if p in PL_BEFORE or ((prev or '').endswith(('ые', 'ие')) and is_adj(p)) else "до'ма")
    if k == 'полку': return acc("по'лку" if p in ('на', 'эту', 'ту') or re.search('книг|верхн|нижн|шкаф|стен', ctx) else "полку'")      # the shelf or the regiment
    if k == 'полке': return acc("по'лке" if p == 'на' or re.search('книг|шкаф', ctx) else "полке'")
    if k == 'полка': return acc("полка'" if (p and not comma and is_noun(p) and not is_verb(p)) or re.search(r'(ого|его)$', p) else "по'лка")
    if k == 'дорогой': return acc("доро'гой" if p in ('за', 'перед', 'над', 'под', 'с', 'между', 'этой', 'той', 'одной', 'какой', 'всей', 'длинной', 'короткой') else "дорого'й")
    if k == 'другом': return acc("друго'м" if p in ('в', 'во', 'о', 'об', 'на', 'при') else "дру'гом")
    if k == 'еду':
        going = p == 'ехать' or n1 in ('едешь', 'едет') or re.search(r'(^|\s)я(\s|$)', ctx) or n1 in ('в', 'во', 'на', 'к', 'ко', 'из', 'домой', 'туда', 'сюда', 'с', 'со', 'по', 'через')
        return acc("еду'" if p in ('за', 'на', 'про', 'эту', 'всю', 'свою', 'нашу', 'вашу', 'его', 'её', 'их') or not going else "е'ду")
    if k == 'начала': return acc("нача'ла" if p in ('с', 'самого', 'до', 'от', 'после', 'без', 'для', 'этого', 'того') else "начала'")
    if k == 'начало': return acc("на'чало" if n1 in INFS else "нача'ло")
    if k in SAM: return acc(SAM[k][0] if p in EDGE or is_adj(n1) else SAM[k][1])
    if PREFER.get(k): return PREFER[k]
    loc = [x for x in cand if x.endswith(('у' + A, 'ю' + A))]      # в саду́, на берегу́
    if loc and len(cand) == 2: return loc[0] if p in ('в', 'во', 'на') else next(x for x in cand if x not in loc)
    sg, pl = set(), set(); anim = True
    for lk in form2lem.get(k, ()):
        for r in LEM['nouns'].get(lk, []):
            sg |= {x for x in variants(r.get('sg_gen')) if key(x) == k}; pl |= {x for s in ('pl_nom', 'pl_acc') for x in variants(r.get(s)) if key(x) == k}
            if any(key(x) == k for x in variants(r.get('pl_acc'))): anim = False
    same = lambda x: bare(x) == bare(tok).lower()      # сестры is not сёстры
    S1 = next(iter(sg - pl)) if len(sg - pl) == 1 and same(next(iter(sg - pl))) else None
    P1 = next(iter(pl - sg)) if len(pl - sg) == 1 and same(next(iter(pl - sg))) else None
    genlike = p in GEN_BEFORE or (re.search(r'(ого|его|ой|ей)$', p or '') and len(p) > 3)
    if S1 and genlike: return S1
    if P1 and (p in PL_BEFORE or (p.endswith(('ые', 'ие')) and is_adj(p))): return P1
    if S1 and P1 and not is_adj(k):      # the genitive singular or the plural: воды́ / во́ды, руки́ / ру́ки, окна́ / о́кна
        if not words and not nw and not comma: return SOFT.get(k) or S1      # a form on its own, in a list of forms
        if p and not comma and is_noun(p) and head_noun(p) and not is_verb(p) and p not in TIMEW and p not in LEAD and 'у' not in words[-3:-1]: return S1      # уровень воды́, центр го́рода
        if plural_next(n1): return P1      # цены выросли, дома разрушены
        if p and is_verb(p) and not is_noun(p): return S1 if k in MASS or anim else P1      # мыть ру́ки, выпить воды́, видеть учи́теля
        if p in ('на', 'в', 'во', 'за', 'про', 'через'): return P1
        if comma or all(w in LEAD for w in words):      # the word opens its clause
            if k in MASS: return S1
            return S1 if re.search(r'(^|\s)(нет|мало|много|хватает|хватит|надо|нужно)(\s|$)|не было|не будет', ' '.join(nw)) else P1
        return SOFT.get(k) or (S1 if k in MASS else P1)
    elif P1 and not S1 and (p in ('на', 'в', 'за', 'про', 'через') or plural_next(n1)): return P1
    exact = {x for x in cand if same(x)}
    if len(exact) == 1: return next(iter(exact))
    return SOFT.get(k)      # the commoner reading, when nothing around the word decides
def stress(text, where='', before='', quiet=False, after='', rule=None):
    """Stress marks for Russian text; before and after are the words around it. For a form a rule lists, rule is the rule's text before it."""
    text = acc(text)
    def fix(m):
        tok = m.group(0)
        if nvow(tok) < 2 or A in tok or 'ё' in tok.lower(): return tok
        if text[max(0, m.start() - 1):m.start()] == '-' and (m.start() < 2 or not text[m.start() - 2].isalpha()): return tok      # an ending quoted on its own: -ывать, -ую
        if text[max(0, m.start() - 3):m.start()].lower() == 'по-' and key(tok) in POHY: return recase(POHY[key(tok)], tok)
        if key(tok) in ('было', 'были') and re.search(r'(^|[^а-яё])не\s+$', text[:m.start()].lower()): return tok      # не́ было: the stress moves onto не (marked below)
        if len(tok) <= 6 and (text[max(0, m.start() - 1):m.start()] == '-' or text[m.end():m.end() + 1] == '-') and key(tok) in ('то', 'нибудь', 'либо', 'кое', 'таки', 'по'): return tok
        k = key(tok); fx = FIXED.get(tok.lower())
        raw = (before + ' ' + text[:m.start()]); sent = re.split(r'[.!?…]\s', raw)[-1]
        if rule is not None:      # a rule lists the forms of one verb: «Мыть: мою, моешь» is мо́ю, not the possessive мою́
            rs = re.split(r'[.!?…]\s', rule + text[:m.start()])[-1]
            mi = re.search(r'([а-яё]+(?:ть|ти|чь)(?:ся|сь)?)\s*:\s*(?:[а-яё]+\s*,\s*)*$', bare(rs).lower())
            vf = [x for x in verb_forms(mi.group(1)) if key(x) == k and x.count(A) == 1 and len(bare(x)) == len(tok)] if mi else []
            if len(set(vf)) == 1: HOMO.append((k, vf[0], where + ' RULE', bare(rs[-40:] + tok))); return recase(vf[0], tok)
        if fx: return fx[0].upper() + fx[1:] if tok[0].isupper() else fx
        if tok[0].isupper() and k in NAME_ST: return recase(NAME_ST[k], tok)
        pw0 = re.findall('[а-яёА-ЯЁ' + A + ']+', sent)
        if pw0 and (key(pw0[-1]), k) in AFTER: return recase(AFTER[(key(pw0[-1]), k)], tok)
        pw = re.findall('[а-яёА-ЯЁ' + A + r'\d]+', sent); nw = re.findall('[а-яёА-ЯЁ' + A + r'\d]+', re.split(r'[.!?…]', text[m.end():] + ' ' + after)[0])
        v = loc2(tok, bare(pw[-1]).lower() if pw else '')
        if v: HOMO.append((k, v, where, bare(sent[-40:] + tok + text[m.end():m.end() + 30]))); return tok[0] + v[1:]
        cand = own.get(k) or {x for x in FORMS.get(k, ()) if A in x or 'ё' in x}
        if k.endswith(('ите', 'итесь')) or k in ('полка', 'полки', 'полку', 'полке', 'полками', 'полках'): cand = set(cand) | {x for x in FORMS.get(k, ()) if A in x or 'ё' in x}
        if k in ALSO: cand = set(cand) | ALSO[k]
        cand = {x for x in cand if len(bare(x)) == len(tok)}
        if not cand and k in EXTRA_STRESS and len(EXTRA_STRESS[k].replace(A, '')) == len(tok):
            return recase(EXTRA_STRESS[k], tok)
        if not cand and nvow(tok) >= 2:      # a participle or verbal adverb: the stress of the verb it comes from (ку́пленный, чита́я)
            dv = derived_stress(k)
            if dv and len(bare(dv)) == len(tok): cand = {dv}; HOMO.append((k, dv, where + ' DERIVED', bare(text[max(0, m.start() - 30):m.end() + 20])))
        if not cand:
            pre = text[:m.start()].rstrip(' «"(—–-\u00a0')
            proper = tok[0].isupper() and pre != '' and pre[-1] not in '.!?:\n'      # a capital in mid-sentence: somebody's name or a place
            if k not in FORMS and not is_name(tok) and not proper and not comparative_like(k) and not course_like(k) and not participle_like(k) and not (k.startswith('не') and k[2:] in FORMS) and not quiet: unknown.append((tok, where))
            return tok
        one = {x for x in cand if x.count(A) <= 1}
        if not one:      # the table gives the word two stresses (фро́нте́): leave it to a hand mark rather than print both
            if not quiet: ambiguous.append((tok, sorted(cand), where))
            return tok
        cand = one
        if len(cand) > 1 and is_name(tok) and (pw or not is_verb(tok)): return tok      # a name in mid-sentence stays unmarked; «Заходите» opening a sentence is a verb
        if len(cand) > 1 and rule is not None:      # a list of verb forms: «Perfective futures: выполню, …, займу» is займу́, not за́йму
            rw = re.findall('[а-яёА-ЯЁ' + A + ']+', rs); pv = bare(rw[-1]).lower() if rw else ''
            c2 = {x for x in cand if 'v' in kinds_of(x)} if pv and is_verb(pv) and not is_noun(pv) and rs.rstrip().endswith(',') else set()
            if len(c2) == 1: cand = c2; HOMO.append((k, next(iter(c2)), where + ' RULE', bare(sent[-40:] + tok)))
        if len(cand) > 1:
            tail = re.split(r'[.?…]', text[m.end():] + ' ' + after)[0]
            pv = bare(pw[-1]).lower() if pw else ''; hy = re.search(r'(из-за|из-под)\s*$', bare(sent).lower()); pv = hy.group(1) if hy else pv
            v = by_context(tok, cand, pv, bare(' '.join(nw[:3])).lower() + (' !' if '!' in tail else ''), bare(' '.join(pw[-6:])).lower() + (' ,' if raw.rstrip().endswith((',', '—', '–', ':')) else ''))
            if not v or key(v) != k:
                if not quiet: ambiguous.append((tok, sorted(cand), where))
                return tok
            HOMO.append((k, v, where, bare(sent[-40:] + tok + text[m.end():m.end() + 30])))
            cand = {v}
        v = next(iter(cand)); res = ''; j = 0
        for ch in v:
            if ch == A: res += A
            else:
                o = tok[j]; j += 1; res += ('Ё' if o.isupper() else 'ё') if ch == 'ё' and o.lower() in 'её' else o
        return res
    out = re.sub('[а-яёА-ЯЁ' + A + ']+', fix, text)
    return re.sub(r'(?<![а-яёА-ЯЁ' + A + r'])([Нн])е(?=\s+(?:было|были|был)(?![а-яёА-ЯЁ' + A + ']))', r'\1е' + A, out)      # не́ было, не́ был: the norm the grammar note teaches
NAMES = set('''анна иван мария сергей ольга виктор нина павел антон лена саша маша катя наташа дима игорь олег андрей таня борис вера юра миша света алексей елена николай ирина татьяна владимир михаил пётр петр максим денис марина лариса галина
    аня ваня коля оля юля костя лёша леша наталья екатерина дмитрий юрий александр александра евгений евгения светлана людмила надежда любовь роман кирилл артём артем егор илья никита даша дарья полина софья соня зоя лиза вика виктория ксения алина тимур руслан марат
    белов белова орлов орлова иванов иванова петров петрова смирнов смирнова соколов соколова кузнецов кузнецова попов попова волков волкова морозов морозова новиков новикова орлов орлова павлов павлова фёдоров федоров фёдорова федорова лебедев лебедева козлов козлова
    джон мэри том анна-мария майкл джеймс сара эмма роберт дэвид линда билл смит джонсон браун миллер
    москва петербург санкт-петербург россия америка киев минск казань сочи новосибирск владивосток екатеринбург иркутск байкал волга нева сибирь урал кавказ крым арбат кремль эрмитаж калифорния монтерей вашингтон нью-йорк техас флорида лондон париж берлин рим токио пекин китай
    германия франция англия италия испания япония канада мексика украина беларусь казахстан грузия армения турция египет индия европа азия африка аляска мурманск омск томск самара воронеж ростов волгоград красноярск хабаровск якутск калининград севастополь ялта одесса рига таллин вильнюс
    грета ганс хосе кармен пьер мари ира петя вася гриша лёва толя валя люба рита алла инна жанна диана эля тамара зина клава фёдор степан семён захар глеб лев марк ян
    пушкин толстой чехов достоевский гоголь чайковский гагарин ленин сталин путин горбачёв ельцин менделеев ломоносов'''.split())
def comparative_like(k):      # сложнее, точнее: the tables hold no comparatives
    return k.endswith(('ее', 'ей')) and any(k[:-2] + e in FORMS for e in ('ый', 'ий', 'ой'))
def is_name(tok):
    if not tok[:1].isupper(): return False
    k = key(tok)
    return any(k == n or (len(n) >= 4 and k[:max(3, len(n) - 2)] == n[:max(3, len(n) - 2)] and abs(len(k) - len(n)) <= 3) or (len(n) == 3 and k[:2] == n[:2] and len(k) <= 4) for n in NAMES)

# ---------------------------------------------------------------- what each lesson has taught (for the vocabulary check)
form2lem = {}; FSL0 = {}; FSL1 = {}; FSLT = {}      # spelling -> dictionary forms; FSL0 spelling -> {lemma: slots}; FSL1 stressed form -> lemmas; FSLT (lemma, table) -> its stressed forms
for t in ('nouns', 'adjectives', 'verbs'):
    for lk, rows in LEM[t].items():
        for r in rows:
            for s in (NSLOT if t == 'nouns' else ASLOT if t == 'adjectives' else VSLOT):
                for x in variants(r.get(s)):
                    kx = key(x); form2lem.setdefault(kx, set()).add(lk); FSL0.setdefault(kx, {}).setdefault(lk, set()).add(s); FSL1.setdefault(x, set()).add(lk); FSLT.setdefault((lk, t), set()).add(x)
            form2lem.setdefault(lk, set()).add(lk)
            if r.get('accented'): x = acc(r['accented']).lower(); FSL1.setdefault(x, set()).add(lk); FSLT.setdefault((lk, t), set()).add(x)
for lk, rows in LEM['others'].items():
    for r in rows:
        if r.get('accented'): FSL1.setdefault(acc(r['accented']).lower(), set()).add(lk)
for lk, f in MAN.items():
    if f:
        for c, v in f.items():
            for x in v: form2lem.setdefault(key(x), set()).add(lk); FSL0.setdefault(key(x), {}).setdefault(lk, set()).add(c); FSL1.setdefault(x.lower(), set()).add(lk)
LES = sorted(int(n) for n in course['vocab'])
taught = {}; acc_set = set()
BASIC = set('''и а но да нет не ни в во на с со к ко у о об обо из за по от до для без под над при про через между или что как же бы ли то это вот там тут здесь где кто чем уже ещё так тоже также очень если когда потому поэтому чтобы хотя
    я ты он она оно мы вы они себя мой твой его её наш ваш их свой этот тот весь все всё сам такой какой который чей кто-то что-то кто-нибудь что-нибудь никто ничто ничего некоторый каждый любой другой
    один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать двадцать тридцать сорок пятьдесят сто тысяча миллион первый второй третий оба полтора много мало несколько сколько столько
    быть есть нет был мочь хотеть надо нужно можно нельзя должен нужный рад готов сегодня завтра вчера сейчас теперь потом тогда всегда иногда никогда часто редко обычно опять снова только даже почти совсем вместе'''.split())
for n in LES:
    for sec in ('vocab', 'extra'):
        for r in course[sec].get(str(n), []):
            for tok in re.findall(WORD, re.sub(r'\([^)]*\)', ' ', r[0])): acc_set.add(key(tok))
            if len(r) > 4 and r[4].get('l'): acc_set.add(key(r[4]['l']))
    for inf in course['vl'].get(str(n), []): acc_set.add(key(inf))
    taught[n] = set(acc_set)
for lk in list(MAN) + ['наш', 'ваш', 'один', 'быть']:      # the forms added by hand are real words too
    for t, f in entries(lk, False):
        for s, v in f.items():
            if s != '_asp':
                for x in v: FORMS.setdefault(key(x), set()).add(x); form2lem.setdefault(key(x), set()).add(lk)
for x in "чехле' чехо'л рие'лторы рие'лтор райо'нном плаце'бо пейзажи'сту пейзажи'ст электромоби'ль удво'ились удво'иться мери'йскому мери'йский не'драми штормовы'м штормово'й валенти'не валенти'на спецопера'ции соцсе'ти соцсе'ть видеосвя'зью ви'тя ви'ти ви'тю ре'зче видеорегистра'тор ручно'го ручно'й су'дя заапру'вить обесце'нил обесце'нить обесце'нился видеосвя'зи видеосвя'зь кофе'йного томо'граф электросамока'ты электросамока'т очистны'е очистны'х пре'жнему смартфо'на смартфо'н онла'йн ме'льникова райо'нной райо'нный райо'нная райо'нного электропрово'дка пре'жнего пре'жний пре'жняя му'ся му'се му'сю ла'нча ланч ре'пиным тарко'вским тарко'вский левита'ну проко'фьева ахма'товой ахма'това расшифрова'ли расшифрова'ть уше'дший уше'дшая уше'дшего уше'дшему та'ющие та'ющих та'ющим та'ющими балти'йского ла'дожского ла'дожское оне'жского не'драх чи'ще го'ды годо'в года'х года'ми двои'х трои'х четверы'х пятеры'х шестеры'х семеры'х ту'ле ту'лу ту'лы каза'ни каза'нь года'м зна'я живя' крича' но'жниц жду'щий жду'щая жду'щие жду'щих жду'щим иду'щий иду'щая иду'щие веду'щий несу'щий по'рте ле'се двои'х трои'х двои'м двои'ми".split(): FORMS.setdefault(key(acc(x)), set()).add(acc(x))
for x in "напи'сано сде'лано ска'зано закры'то откры'то за'нято гото'во ну'жно".split(): FORMS.setdefault(key(acc(x)), set()).add(acc(x))
for x in "пяти' шести' семи' восьми' девяти' десяти' двадцати' тридцати' сорока' ста пятью' шестью' семью' восемью' девятью' десятью' двух трёх четырёх двум трём четырём двумя' тремя' четырьмя' обо'их обе'их полу'тора полу'торы".split(): FORMS.setdefault(key(acc(x)), set()).add(acc(x))
COURSE_KEYS = sorted(k for k in acc_set if len(k) >= 6)
VERB_STEMS = {lk[:n] for lk in LEM['verbs'] for n in (3, 4, 5) if len(lk) > n}
PART = re.compile(r'(?:(?:анн|янн|енн|ённ|ан|ян|ен|ён|т)(?:ый|ая|ое|ые|ого|ому|ой|ую|ым|ом|ых|ыми|а|о|ы)?|(?:ущ|ющ|ащ|ящ|вш|ш|ем|им|ом)(?:ий|ая|ее|ие|его|ему|ей|ую|им|ем|их|ими|ийся|аяся|ееся|иеся|егося|ейся|ихся|имся|ый|ое|ые|ого|ой|ых)|я|в|вши|ясь|вшись)$')
def participle_like(k):      # participles and verbal adverbs are not in the tables; accept one that is built on a known verb
    return len(k) >= 5 and bool(PART.search(k)) and (k[:3] in VERB_STEMS or k[:4] in VERB_STEMS)
def course_like(k):      # a course word the dictionary lacks (физподготовка), in any of its endings
    return any(k[:len(c) - 2] == c[:len(c) - 2] and abs(len(k) - len(c)) <= 3 for c in COURSE_KEYS if c[:4] == k[:4])
def scope(n):      # the words a learner at lesson n has met; thematic units come after the whole course
    if n >= 100: return taught[max(k for k in taught if k <= n)]
    ks = [k for k in LES if k <= n]; return taught[ks[-1]] if ks else set()
def outside(text, n):
    sc = scope(n); out = []
    for tok in re.findall(WORD, bare(text)):
        k = key(tok)
        if len(k) < 2 or k in BASIC or k in sc or is_name(tok): continue
        ls = form2lem.get(k, set())
        if ls & sc or ls & BASIC: continue
        out.append(sorted(ls)[0] if ls else k)
    return out
# ---------------------------------------------------------------- tap-to-translate glossary
# A word is glossed by the dictionary word it belongs to. Where a spelling belongs to two (мой: 'my', or a command of мыть),
# the stress the builder chose decides first (сто́ит is стоить, стои́т стоять), then the word before it, then OpenRussian's
# frequency rank. The English is the course's own where the course has the word, then OpenRussian's shortest senses. A
# passage's * glosses come first; a * phrase glosses the words of the passage only where the phrase stands.
RANK = orlib.ranked(ORDIR)      # key -> [(rank, part of speech, stressed form, [senses])]; empty without the saved OpenRussian pages
def rank_of(l): return min([r for r, p, a, t in RANK.get(l, ()) if not a[:1].isupper()] or [10 ** 6])
course_en, course_int, HEAD = {}, {}, {}      # course_int: greetings and replies («Пока́!» 'Bye!'), for the word that stands on its own
for n in LES:
    for sec in ('vocab', 'extra'):
        for r in course[sec].get(str(n), []):
            ws = re.findall(WORD, re.sub(r'\([^)]*\)', ' ', r[0]))
            if len(ws) != 1 or re.search(r'\d', r[0]): continue      # «2 (два) часа́» is a phrasebook line, not the gloss of часа
            k = key(r[4]['l']) if len(r) > 4 and r[4].get('l') else key(ws[0])
            (course_int if re.match(r'\(?[А-ЯЁ]', r[0]) and re.search(r'[!.?…]\s*$', r[0]) else course_en).setdefault(k, r[1])
            if key(ws[0]) == k and (A in ws[0] or 'ё' in ws[0].lower()): HEAD.setdefault(k, ws[0].lower())
for inf, v in course['verbs'].items():
    course_en.setdefault(key(inf), v['en'])
    if A in v['i'] or 'ё' in v['i']: HEAD.setdefault(key(inf), v['i'].lower())
# the course's English where it is narrower than a text needs, and the little words a text uses in many senses
EN_FIX = {'теперь': 'now', 'около': 'about; near', 'за': 'for; behind; in (a time)', 'по': 'along; by; on; according to', 'дело': 'matter, business; case',
          'кухня': 'kitchen; cuisine', 'номер': 'number; hotel room', 'полезный': 'useful; healthy', 'сам': 'oneself (myself, himself…)', 'себя': 'oneself',
          'оставлять': 'to leave', 'следить': 'to watch, keep track of', 'весь': 'all; the whole', 'пока': 'while; for now', 'пожалуйста': 'please; you are welcome',
          'тот': 'that', 'один': 'one; alone', 'два': 'two', 'оба': 'both', 'ванная': 'bathroom', 'да': 'yes', 'уже': 'already', 'ещё': 'still; more; yet',
          'остальной': 'the rest, the others', 'лесной': 'forest (adj.)', 'восьмой': 'eighth', 'метр': 'meter', 'кошка': 'cat', 'полный': 'full; complete',
          'кормить': 'to feed', 'транспорт': 'transportation', 'спутник': 'companion; satellite', 'красный': 'red', 'директор': 'director, manager',
          'книжка': 'little book; booklet', 'вдвоём': 'the two of them (of us), together', 'парк': 'park', 'подъезд': 'entrance (of a building)', 'открытый': 'open', 'здравствуй': 'hello',
          # first senses that mislead in a text (через четыре дня, как попасть в порт, прямо сейчас, цифры карты, стиральная машина, идёт автобус)
          'через': 'across, through; in, after (a time)', 'попасть': 'to get (to), end up; to hit (a target)', 'попадать': 'to get (to), end up; to hit (a target)',
          'прямо': 'straight (ahead); right (now, there)', 'карта': 'map; card', 'машина': 'car; machine', 'идти': 'to go, walk; (of rain, a film, classes) to be on',
          'третий': 'third', 'черный': 'black', 'русский': 'Russian', 'адрес': 'address', 'футбол': 'soccer', 'часть': 'part; (military) unit', 'вещь': 'thing; (pl.) belongings',
          'примерно': 'approximately', 'проблема': 'problem', 'кнопка': 'button', 'печь': 'to bake; stove', 'класс': 'class; grade (at school); classroom',
          'принимать': 'to accept, receive; to take (medicine)', 'принять': 'to accept, receive; to take (medicine)', 'решать': 'to decide; to solve', 'решить': 'to decide; to solve',
          'собираться': 'to get together; to plan to, be about to', 'собраться': 'to get together; to plan to, be about to', 'поужинать': 'to have dinner', 'данные': 'data, figures',
          'перевод': 'transfer (of money); translation', 'рабочий': 'worker; working (adj.)', 'совет': 'advice; council', 'высоко': 'high (up); highly', 'законно': 'legally, lawfully', 'задать': 'to set, to give (a task); to ask (a question)', 'задавать': 'to set, to give (a task); to ask (a question)'}
EN_FIX = {key(k): v for k, v in EN_FIX.items()}
AMER = dict(x.split('=') for x in '''metre=meter metres=meters kilometre=kilometer kilometres=kilometers centimetre=centimeter centimetres=centimeters millimetre=millimeter
    litre=liter litres=liters kilogramme=kilogram kilogrammes=kilograms gramme=gram grammes=grams programme=program programmes=programs centre=center centres=centers
    theatre=theater theatres=theaters colour=color colours=colors coloured=colored favour=favor favourite=favorite behaviour=behavior neighbour=neighbor neighbours=neighbors
    neighbouring=neighboring honour=honor labour=labor harbour=harbor humour=humor flavour=flavor rumour=rumor travelling=traveling traveller=traveler cancelled=canceled
    jewellery=jewelry defence=defense offence=offense licence=license practise=practice analyse=analyze organise=organize organised=organized organisation=organization
    realise=realize recognise=recognize apologise=apologize grey=gray tyre=tire tyres=tires cheque=check pyjamas=pajamas aluminium=aluminum storey=story plough=plow
    moustache=mustache catalogue=catalog mum=mom pensioner=retiree pensioners=retirees'''.split())
NOGL = re.compile(r"(?i)\b(prepositional|genitive|genetive|dative|accusative|instrumental|nominative|adjective of|diminutive|plural of|form of|comparative of|past tense|imperative of|short form|abbreviation)\b|\(name\)")
def senses(xs, n=2, cap=44):
    """The first few short senses, in American spelling, without grammar labels or text in another script (متقاعد)."""
    out = []
    for x in xs:
        x = ' '.join((x or '').replace('’', "'").split()).strip(' ,;.')
        if not x or NOGL.search(x) or re.search('[^\x00-\x7f\u00c0-\u00ff—–…]', x): continue
        x = re.sub('[A-Za-z]+', lambda m: AMER.get(m.group(0), m.group(0)), x)
        if not any(x.lower() == o.lower() or x.lower().startswith(o.lower() + ' (') or o.lower().startswith(x.lower() + ' (') for o in out): out.append(x)      # not «sixth; sixth (fraction)»
    res = []
    for x in out:
        if len(res) >= n or (res and len('; '.join(res + [x])) > cap): break
        res.append(x)
    return '; '.join(res)
or_en = {}      # OpenRussian's own table English, cut at a sense, never inside a word
for t in ('others', 'nouns', 'verbs', 'adjectives'):
    for lk, rows in LEM[t].items():
        for r in rows:
            e = senses(re.split('[;,]', r.get('translations_en') or ''), 3)
            if e and lk not in or_en: or_en[lk] = e
def course_short(e, cap=60):      # a long course entry: the senses that fit, never a Russian example (вы́йти за́муж — …); not just the first (че́рез is 'across' and 'in (a time)')
    if '; ' not in e or (len(e) <= cap and not re.search('[а-яё]', e, re.I)): return e
    out = []
    for x in e.split('; '):
        if re.search('[а-яё]', x, re.I): continue
        if out and len('; '.join(out + [x])) > cap: break
        out.append(x)
    return '; '.join(out) or e.split('; ')[0]
def en_for(l, alone=False):
    if l in EN_FIX: return EN_FIX[l]
    if alone and l in course_int: return course_int[l].rstrip('.')
    if l in course_en: return course_short(course_en[l])
    for r, p, a, t in sorted(RANK.get(l, ())):
        if not a[:1].isupper():
            e = senses(t)
            if e: return e
    return or_en.get(l) or course_int.get(l, '').rstrip('.') or None
def head(l):
    """The dictionary form to show and to save as a card: stressed, with ё."""
    if l in HEAD: return mono(HEAD[l])
    for r, p, a, t in sorted(RANK.get(l, ())):
        if not a[:1].isupper(): return mono(a)
    for t in ('nouns', 'adjectives', 'verbs', 'others'):
        for r in LEM[t].get(l, []):
            if r.get('accented'): return mono(acc(r['accented']).lower())
    return l
def form_slots(k): return FSL0.get(k, {})      # {lemma: the slots of its table this spelling fills}
def lemmas_of_stressed(s): return FSL1.get(s.lower(), set())
def lemma_cands(k):
    ls = set(form2lem.get(k, ()))
    if k in course_en or k in course_int or k in EN_FIX or k in LEM['others'] or any(not a[:1].isupper() for r, p, a, t in RANK.get(k, ())): ls.add(k)
    return ls
VERBONLY = lambda l: l in LEM['verbs'] and not (LEM['nouns'].get(l) or LEM['adjectives'].get(l) or LEM['others'].get(l) or MAN.get(l))
def pick_lemma(k, s, prev, sep, bang):
    """Which dictionary word this spelling is here. s: the word as the passage shows it, with its stress mark or ё."""
    ls = lemma_cands(k)
    if len(ls) < 2: return next(iter(ls), None)
    if A in s or 'ё' in s.lower():      # the stress the builder chose: сто́ит is a form of стоить only, моём of мой only
        m = {l for l in ls if l in lemmas_of_stressed(s) or (l == k and HEAD.get(k, s.lower()) == s.lower() and (k in course_en or k in EN_FIX))}
        if m: ls = m
    if prev in PREPS and not sep.strip():      # after a preposition: a noun, a pronoun or an adjective, not a verb
        m = {l for l in ls if not VERBONLY(l)}
        if m: ls = m
    if prev in ('я', 'ты', 'мы', 'вы', 'он', 'она', 'они') and not sep.strip():      # after a subject pronoun: the verb («я зову́ её», not the noun зов)
        m = {l for l in ls if l in LEM['verbs'] and any(x.startswith(('presfut', 'past')) for x in form_slots(k).get(l, ()))}
        if m: ls = m
    if k in ls and (k in course_en or k in EN_FIX): return k      # the course teaches this very form: лу́чше 'better', у́тром 'in the morning', нас 'us'
    if k in ls and (LEM['others'].get(k) or any(p in ('adverb', 'other', 'pronoun', 'numeral', 'preposition') and not a[:1].isupper() for r, p, a, t in RANK.get(k, ()))): return k      # краси́во 'beautifully', not the short form of краси́вый
    sl = form_slots(k)
    def cost(l):
        only_imp = VERBONLY(l) and sl.get(l) and all(x.startswith('imperative') for x in sl[l])      # мой, стой: a command only at the head of a «!» sentence
        return (rank_of(l) + (10 ** 5 if only_imp and not bang else 0), l not in course_en, l != k, l)
    return min(ls, key=cost)
# the little words whose sense the words around them decide; each gives (headword, English)
POSS = {'его': ('его́', 'his, its', 'him, it'), 'её': ('её', 'her, hers; its', 'her; it'), 'их': ('их', 'their', 'them')}
FORMGL = {'всё': ('всё', 'everything; all'), 'все': ('все', 'all; everyone'), 'всех': ('все', 'all; everyone'), 'всем': ('все', 'all; everyone'), 'всеми': ('все', 'all; everyone'),
          'всего': ('всего́', 'only; in all'), 'чём': ('что', 'what (о чём: about what)'), 'им': ('им', 'to them; by him, it'), 'ими': ('и́ми', 'by them'),
          'ванной': ('ва́нная', 'bathroom'), 'одни': ('оди́н', 'only; alone; some'), 'то': ('то', 'that'), 'тем': ('тот', 'that (тем: by that; the … the)'), 'того': ('того́', 'of that'), 'тому': ('тому́', 'to that'),
          'том': ('тот', 'that (о том: about that)'), 'той': ('тот', 'that'), 'ту': ('тот', 'that'), 'те': ('тот', 'those'), 'тех': ('тот', 'those'), 'теми': ('тот', 'those'),
          'двух': ('два', 'two'), 'двум': ('два', 'two'), 'двумя': ('два', 'two'), 'трёх': ('три', 'three'), 'трём': ('три', 'three'), 'тремя': ('три', 'three'),
          'четырёх': ('четы́ре', 'four'), 'часа': ('час', "hour; o'clock"), 'часов': ('час', "hour; o'clock"), 'часу': ('час', "hour; o'clock")}
GENP = GEN_BEFORE | {'от', 'у', 'из', 'до', 'около', 'возле', 'напротив', 'после', 'для', 'без', 'нет', 'кроме', 'вместо', 'мимо', 'вокруг', 'против'}
# the case forms of the personal pronouns: мне is 'me, to me', not я 'I'
PRONGL = {'мне': ('я', 'me, to me'), 'мной': ('я', 'me (with me, by me)'), 'мною': ('я', 'me (with me, by me)'), 'тебе': ('ты', 'you, to you'), 'тобой': ('ты', 'you (with you)'),
          'ему': ('он', 'him, to him; it'), 'нему': ('он', 'him, it'), 'него': ('он', 'him, it'), 'нём': ('он', 'him, it'), 'ним': ('он', 'him, it'),
          'ей': ('она́', 'her, to her'), 'ней': ('она́', 'her'), 'неё': ('она́', 'her'), 'нею': ('она́', 'her'), 'ею': ('она́', 'her'),
          'нам': ('мы', 'us, to us'), 'нами': ('мы', 'us (with us)'), 'вам': ('вы', 'you, to you'), 'вами': ('вы', 'you (with you)'), 'них': ('они́', 'them'), 'ними': ('они́', 'them (with them)'),
          'люди': ('лю́ди', 'people'), 'людей': ('лю́ди', 'people'), 'людям': ('лю́ди', 'people'), 'людьми': ('лю́ди', 'people'), 'людях': ('лю́ди', 'people'),
          'должен': ('до́лжен', 'must, have to; to owe'), 'должна': ('до́лжен', 'must, have to; to owe'), 'должно': ('до́лжен', 'must, have to; to owe'), 'должны': ('до́лжен', 'must, have to; to owe'),
          'данные': ('да́нные', 'data, figures'), 'данных': ('да́нные', 'data, figures'), 'данным': ('да́нные', 'data, figures'), 'данными': ('да́нные', 'data, figures'),
          'ем': ('есть', 'to eat'), 'ешь': ('есть', 'to eat'), 'ест': ('есть', 'to eat'), 'едим': ('есть', 'to eat'), 'едите': ('есть', 'to eat'), 'едят': ('есть', 'to eat'), 'ешьте': ('есть', 'to eat'),
          'ел': ('есть', 'to eat'), 'ела': ('есть', 'to eat'), 'ело': ('есть', 'to eat'),
          'болит': ('боле́ть', 'to hurt, ache'), 'болят': ('боле́ть', 'to hurt, ache'), 'годы': ('год', 'year'), 'годов': ('год', 'year')}      # ноги болят: the other боле́ть (боле́ю, 'to be ill') has боле́ет
EAT_BEFORE = set('''не ни нельзя можно надо нужно хочу хочет хочешь хотим хотите хотят хотел хотела хотели хочется хотелось буду будешь будет будем будете будут
    люблю любит любят любим перестал перестала перестали начал начала начали стал стала стали пора можешь может могу могут можем можете мог могла могли чтобы давай давайте садитесь'''.split())
CMPW = set('''больше меньше лучше хуже чаще реже раньше позже дороже дешевле легче проще сложнее труднее быстрее медленнее выше ниже дальше ближе интереснее важнее удобнее
    сильнее громче тише чище старше младше моложе позднее ранее более менее'''.split())
ORDGEN = {k: (acc(v), i) for i, (k, v) in enumerate(zip('второго третьего четвёртого пятого шестого седьмого восьмого девятого десятого одиннадцатого двенадцатого первого'.split(),
          "второ'го тре'тьего четвёртого пя'того шесто'го седьмо'го восьмо'го девя'того деся'того оди'ннадцатого двена'дцатого пе'рвого".split()), 1)}
ORDGEN = {key(k): v for k, v in ORDGEN.items()}      # в половине N-го is (N-1):30; в половине первого is 12:30
HOURS = {i: w for i, w in enumerate('one two three four five six seven eight nine ten eleven twelve'.split(), 1)}
DEAR = set('друзья друг подруга коллеги родители мама папа бабушка дедушка сын дочка дочь гости читатели покупатели жители сосед соседи товарищи'.split())
def is_cmp(p): return bool(p) and (p in CMPW or comparative_like(p) or any('comparative' in ss for ss in form_slots(p).values()))
def hand_gloss(w, s, prev, nxt, sep, nsep, first, before, sent):
    """w: the word in lower case with ё; s: as the passage shows it; prev/nxt: the plain words around it; sep/nsep: what stands
    between; before: the sentence up to the word."""
    if w in ('чем', 'тем') and not nsep.strip() and is_cmp(nxt) and nxt not in ('более', 'менее') and (w == 'тем' or first or not prev or sep.strip()):      # чем удобнее система, тем труднее
        return (w, 'the … (чем больше, тем лучше: the more, the better)')
    if w == 'чем': return ('что', 'what (with what)') if prev in PREPS or (first and sent.rstrip().endswith('?')) else ('чем', 'than')
    if w == 'принято' and nxt not in LEM['verbs']: return ('приня́ть', 'to accept, adopt (here: adopted, made)')      # «Решение принято», not «принято считать» 'it is customary'
    if w == 'ним' and prev in ('к', 'ко', 'по', 'навстречу', 'благодаря', 'согласно', 'вопреки'): return ('они́', 'them')      # к ним: to them; с ним: with him
    if w == 'половине' and prev == 'в' and nxt in ORDGEN: return ('в полови́не', f'at half past (в полови́не {ORDGEN[nxt][0]}: at {ORDGEN[nxt][1]}:30)')      # в половине восьмого: half past seven, not 'half' and 'eighth'
    if w in ORDGEN and prev == 'половине': return (ORDGEN[w][0], f'(в полови́не {ORDGEN[w][0]}: at half past {HOURS[ORDGEN[w][1]]})')
    if w == 'словом': return ('сло́вом', 'in a word, in short') if first and nsep.strip().startswith(',') else ('сло́во', 'word')      # «Сло́вом, …», but «начинать письма словом "Коллеги"»
    if w == 'ели' and prev in ('мы', 'вы', 'они', 'все', 'не', 'дети', 'гости'): return ('есть', 'to eat')      # ели: they ate, or fir trees
    if w in PRONGL: return PRONGL[w]
    if w == 'есть' and (prev in EAT_BEFORE or nxt in ('нужно', 'надо', 'можно', 'нельзя')) and not sep.strip(' '): return ('есть', 'to eat')      # нельзя ни есть, ни пить; есть её нужно в столовой
    if w in ('всего', 'всех') and not sep.strip() and is_cmp(prev): return ('всего́', 'of all (труднее всего: hardest of all)') if w == 'всего' else ('все', 'of all, than anyone (лучше всех: best of all)')
    if w == 'всё' and not nsep.strip() and is_cmp(nxt) and nxt not in ('более', 'менее'): return ('всё', 'ever, more and more (всё больше: more and more)')
    if w in POSS:
        h, p, o = POSS[w]
        nounish = nxt not in TIMEW and not ({'сам', 'весь', 'тот', 'этот'} & set(form2lem.get(nxt, ()))) and any(x[:3] in ('sg_', 'pl_', 'dec') for ss in form_slots(nxt).values() for x in ss)      # «его брат», «их новый дом»; not «его действительно привезли», «сделать его сами»
        return (h, p) if nxt and not nsep.strip() and nxt not in PREPS and nounish else (h, o)
    if w == 'пока': return ('пока́ не', 'until') if nxt == 'не' else ('пока́', 'Bye!') if first and not nxt else ('пока́', 'while; for now')
    if w == 'то' and ',' in sep and re.search(r'(^|[^а-яё])(если|когда|раз|хотя)[^а-яё]', bare(before).lower()): return ('то', 'then')      # Если…, то…
    if w == 'дома' and s.lower() == acc("до'ма"):      # до́ма: at home, or the house's (от до́ма, жильцы́ до́ма, два одина́ковых до́ма)
        return ('дом', 'house, home') if not sep.strip() and (prev in GENP or (is_noun(prev) and head_noun(prev) and prev not in TIMEW) or (re.search(r'(ых|их|ого|его)$', prev) and is_adj(prev))) else ('до́ма', 'at home')
    if w == 'по' and re.search(r'(^|[^а-яё])(с|со)\s+([а-яё]+|[\d:.]+)\s+$', bare(before).lower()): return ('по', 'through, until (с … по …: from … through …)')      # с понедельника по пятницу
    if w in ('дорогой', 'дорогая', 'дорогие') and first and not nsep.strip() and (nxt in PERSON or nxt in DEAR or any(len(n) >= 4 and nxt[:len(n) - 1] == n[:-1] and len(nxt) - len(n) <= 2 for n in PERSON)):
        return ('дорого́й', 'dear (in a letter)')      # Дорого́й Са́ша!
    if w in FORMGL: return FORMGL[w]
    return None
# set phrases a passage need not gloss itself: they gloss their words only where the words stand together
SETPHR = [(p.split('|')[0].split(), p.split('|')[1]) for p in '''в том числе|including # дело в том|the thing is # тем не менее|nevertheless # к тому же|besides, moreover # кроме того|besides, moreover
    # до сих пор|still, until now # с тех пор|since then # потому что|because # так как|since, because # то есть|that is # всё равно|anyway; it makes no difference # может быть|maybe
    # должно быть|must be # так что|so (that) # для того чтобы|in order to # несмотря на|despite # в течение|during, within # во время|during # по крайней мере|at least
    # на самом деле|actually, in fact # в общем|in general, all in all # добро пожаловать|welcome # как дела|how are things? # с собой|with you, along # друг друга|each other
    # друг другу|each other # друг с другом|with each other # друг о друге|about each other # и так далее|and so on # так называемый|so-called # вместе с|together with # рядом с|next to
    # в связи с|in connection with # по сравнению с|compared with # в конце концов|in the end, after all # прежде всего|above all, first of all # больше всего|most of all
    # лучше всего|best of all # одно и то же|the same thing # один и тот же|the same # одна и та же|the same # одни и те же|the same # то же самое|the same thing
    # ни разу|not once # не только|not only # чем больше|the more # в виде|in the form of # в основном|mainly # по очереди|in turn # по-прежнему|as before # из-за|because of # из-под|from under
    # всё-таки|still, after all # во-первых|first # во-вторых|second # в-третьих|third # чуть-чуть|a little # вот-вот|any moment now # давным-давно|long ago # еле-еле|barely
    # тем более|all the more # то, что|what; the fact that # не сто'ит|it is not worth it; don't mention it
    # ~добрый день|good afternoon # ~добрый вечер|good evening # ~доброе утро|good morning # спокойной ночи|good night # в порядке|in order; all right # при этом|at the same time; and yet
    # по данным|according to (the figures of) # за город|out of town # за городом|out of town # ~электронная почта|email # к сожалению|unfortunately # с удовольствием|with pleasure
    # с уважением|Sincerely (lit. with respect) # всё ещё|still # всё время|all the time # всё же|still, all the same # как раз|just, exactly # как будто|as if # как только|as soon as
    # после того, как|after # до того, как|before # перед тем, как|before # прежде чем|before # с тех пор, как|since # для того, чтобы|in order to # в первую очередь|first of all
    # в результате|as a result # в среднем|on average # на всякий случай|just in case # на первый взгляд|at first sight # как правило|as a rule # ещё раз|once more, again
    # в последнее время|lately # по вечерам|in the evenings # по утрам|in the mornings # по выходным|on weekends # по субботам|on Saturdays # по воскресеньям|on Sundays
    # по будням|on weekdays # не за что|don't mention it # ничего страшного|it's all right, no harm done # до свидания|goodbye # тем временем|meanwhile # то и дело|every now and then
    # в любом случае|in any case # во всяком случае|in any case # таким образом|thus, in this way # сам по себе|in itself # сама по себе|in itself # само по себе|in itself
    # всё больше|more and more # всё меньше|less and less # всё чаще|more and more often # в том, что|in (the fact) that # потому, что|because # часы работы|opening hours
    # так и не|never (did), still not # по её данным|according to her (its) figures # по его данным|according to his (its) figures # по их данным|according to their figures'''.replace('\n', ' ').split('#')]
SETPHR = sorted([([x.strip(',').lstrip('~') for x in ws], ' '.join(ws), m.strip()) for ws, m in SETPHR], key=lambda p: -len(p[0]))      # (words, headword, English); the longest first: «с тех пор, как» before «с тех пор»
INDEF = {'то': {'кто': 'someone', 'что': 'something', 'где': 'somewhere', 'когда': 'once, at some time', 'как': 'somehow', 'какой': 'some (kind of)', 'чей': "someone's",
                'куда': '(to) somewhere', 'откуда': 'from somewhere', 'почему': 'for some reason', 'зачем': 'for some reason', 'сколько': 'some, several'},
         'нибудь': {'кто': 'anyone, someone', 'что': 'anything, something', 'где': 'anywhere', 'когда': 'ever, some day', 'как': 'somehow', 'какой': 'any, some',
                    'куда': '(to) anywhere', 'чей': "anyone's"},
         'либо': {'кто': 'anyone', 'что': 'anything', 'где': 'anywhere', 'когда': 'ever', 'какой': 'any', 'куда': '(to) anywhere'}}
KOE = {'кто': 'some people', 'что': 'a thing or two', 'где': 'here and there', 'как': 'somehow, anyhow', 'какой': 'some'}
PO_ = {'русски': 'in Russian', 'английски': 'in English', 'испански': 'in Spanish', 'французски': 'in French', 'немецки': 'in German', 'китайски': 'in Chinese',
       'арабски': 'in Arabic', 'японски': 'in Japanese', 'итальянски': 'in Italian', 'украински': 'in Ukrainian', 'польски': 'in Polish', 'корейски': 'in Korean',
       'моему': 'in my opinion', 'твоему': 'in your opinion', 'вашему': 'in your opinion', 'нашему': 'in our opinion', 'своему': "in one's own way", 'прежнему': 'as before',
       'другому': 'differently', 'новому': 'in a new way', 'разному': 'in different ways', 'настоящему': 'really, truly', 'старому': 'as before, the old way',
       'хорошему': 'nicely, the nice way', 'дружески': 'in a friendly way', 'летнему': 'for summer', 'зимнему': 'for winter', 'домашнему': 'homestyle', 'детски': 'childishly'}
def hyph_gloss(w):
    """A hyphenated word: кто-то, какую-нибудь, по-русски, из-за."""
    parts = w.split('-'); k = key(w)
    for ws, hw, m in SETPHR:
        if len(ws) == 1 and key(ws[0]) == k: return (stress(hw, quiet=True), m)
    if len(parts) == 2 and parts[1] in INDEF:
        for l in sorted(lemma_cands(key(parts[0])) | {key(parts[0])}):
            if l in INDEF[parts[1]]: return (head(l) + '-' + parts[1], INDEF[parts[1]][l])
    if len(parts) == 2 and parts[0] == 'кое':
        for l in sorted(lemma_cands(key(parts[1])) | {key(parts[1])}):
            if l in KOE: return ('кое-' + head(l), KOE[l])
    if len(parts) == 2 and parts[0] == 'по' and key(parts[1]) in PO_: return (stress(w, quiet=True), PO_[key(parts[1])])
    l = pick_lemma(k, w, '', '', False)
    e = en_for(l) if l else None
    return (head(l), e) if e else None

# participles and verbal adverbs are not in the tables: they are traced back to their verb, for the gloss and the stress
ADJE = set('ий ая ее ие его ему им ем ей ую их ими ый ое ые ого ому ым ом ой ых ыми юю'.split())
VBY3 = {}
for _l in LEM['verbs']: VBY3.setdefault(_l[:3], []).append(_l)
def _vow_idx(x): return [i for i, c in enumerate(x) if c.lower() in 'аеёиоуыэюя']
def _stress_at(x, i):      # x with the stress mark after its letter i
    return x[:i + 1] + A + x[i + 1:] if 0 <= i < len(x) and x[i] not in 'ёЁ' else x
def _plain_idx(s):      # the index, in the unmarked word, of the letter that carries the stress, or of ё
    if 'ё' in s: return s.index('ё') - s[:s.index('ё')].count(A)
    if A in s: return s.index(A) - 1 - s[:s.index(A)].count(A)
    vi = _vow_idx(s); return vi[0] if len(vi) == 1 else None      # сдать: сда́н
DER = {}
SHORT = {'', 'а', 'о', 'ы'}
def derive(k):
    """[(verb, 'participle' or 'verbal adverb', the stressed form or None)] for a spelling the tables lack."""
    if k in DER: return DER[k]
    refl = k[-2:] if k.endswith(('ся', 'сь')) else ''; base = k[:-2] if refl else k; out = []
    def add(v, label, stem, ends, end_st=False):      # stem: stressed where the stress is known; the spelling must be stem + one of ends
        pk = key(stem)
        if base.startswith(pk) and base[len(pk):] in ends: out.append((v, label, stem + base[len(pk):] + (A if end_st else '') + refl))
    for v in VBY3.get(k[:3], []):
        for r in LEM['verbs'][v]:
            unr = lambda x: x[:-2] if x.endswith(('ся', 'сь')) else x
            p3, p1, s1, s2, pm = (unr(next(iter(variants(r.get(sl))), '')) for sl in ('presfut_pl3', 'presfut_pl1', 'presfut_sg1', 'presfut_sg2', 'past_m'))
            inf = unr(acc(r.get('accented') or r.get('bare') or '').lower())
            if bare(p3)[-1:] == 'т':
                st = p3[:-1]; add(v, 'participle', st + 'щ', ADJE)      # чита́ющий, иду́щий
                g = re.sub('(у|ю|а|я)' + A + '?$', '', st)
                if g != st: add(v, 'verbal adverb', g + ('а' if bare(g)[-1:] in 'жшчщ' else 'я') + (A if st.endswith(A) else ''), {''})      # чита́я, говоря́
            if p1: add(v, 'participle', p1, ADJE)      # чита́емый, люби́мый
            if pm:
                st = pm[:-1] if bare(pm).endswith('л') else pm
                if bare(st)[-1:] in 'аеёиоуыэюя': add(v, 'participle', st + 'вш', ADJE); add(v, 'verbal adverb', st, {'в', 'вши'})      # прочита́вший, прочита́в, верну́вшись
                else: add(v, 'participle', st + 'ш', ADJE)      # принёсший
            if inf.endswith('ть'):
                s0 = inf[:-2]; b0 = bare(s0); vi = _vow_idx(b0); si = _plain_idx(s0)
                if key(inf).endswith('дать') and not key(inf).endswith('ждать') and vi:      # про́данный, пе́реданный; сда́н, сдана́, сда́ны
                    stem = _stress_at(b0, vi[0]); add(v, 'participle', stem + 'нн', ADJE); add(v, 'participle', stem + 'н', SHORT - {'а'}); add(v, 'participle', b0 + 'н', {'а'}, True)
                elif b0[-1:] in 'аяе' and vi:      # написа́ть: напи́санный, сде́лать: сде́ланный
                    stem = _stress_at(b0, vi[-2] if si == vi[-1] and len(vi) > 1 else si) if si is not None else b0
                    add(v, 'participle', stem + 'нн', ADJE); add(v, 'participle', stem + 'н', SHORT)
                if (b0[-1:] in 'ыиуоя' or b0.endswith('ча')) and vi:      # закры́тый; при́нятый, на́чатый
                    pref = b0.endswith(('ня', 'ча')) and len(vi) > 1
                    stem = _stress_at(b0, vi[0]) if pref else _stress_at(b0, si) if si is not None else b0
                    add(v, 'participle', stem + 'т', ADJE | {'', 'о', 'ы'})
                    add(v, 'participle', (b0 + 'та' + A) if pref else stem + 'та', {''})      # принята́
            if s1 and s2 and bare(s1)[-1:] in 'юу':      # ку́пишь: ку́пленный; реши́шь: решённый
                st = bare(s1)[:-1]; b2 = bare(s2); i2 = _plain_idx(s2); end = (i2 is not None and i2 >= len(b2) - 3) or key(inf).endswith('менить')      # отменённый, изменённый
                cp = 0
                while cp < min(len(st), len(b2)) and st[cp] == b2[cp]: cp += 1
                if end: add(v, 'participle', st + 'ённ', ADJE); add(v, 'participle', st + 'ён', {''}); add(v, 'participle', st + 'ен', {'а', 'о', 'ы'}, True)
                else:
                    lst = _stress_at(st, i2) if i2 is not None and i2 < cp else st
                    add(v, 'participle', lst + 'енн', ADJE); add(v, 'participle', lst + 'ен', SHORT)
    seen = set(); res = []
    for x in out:
        if x not in seen: seen.add(x); res.append(x)
    DER[k] = res
    return res
def derived_stress(k):      # the one stress all the verbs a form could come from agree on
    ss = {mono(x[2]) for x in derive(k) if x[2]}
    ss = {x for x in ss if key(x) == k}
    return next(iter(ss)) if len(ss) == 1 and (A in next(iter(ss)) or 'ё' in next(iter(ss))) else None
def auto_gloss(w, s, prev, nxt, sep, nsep, first, before, sent, bang):
    """(headword, English) for one word of a passage, or None."""
    k = key(w)
    hg = hand_gloss(w, s, prev, nxt, sep, nsep, first, before, sent)
    if hg: return hg
    if k in course_en and len(k) > 4 and k.endswith(('ое', 'ее', 'ые', 'ие', 'ая', 'яя', 'ой', 'ый', 'ий')) and nxt and not nsep.strip() and is_noun(nxt) and not is_adj(nxt):      # пе́рвое ме́сто, ру́сские журна́лы: the adjective, not the course's noun («first course», «Russians»)
        adj = sorted(l for l, ss in form_slots(k).items() if l != k and LEM['adjectives'].get(l) and any(x.startswith('decl_') for x in ss))
        if adj and en_for(adj[0]): return (head(adj[0]), en_for(adj[0]))
    l = pick_lemma(k, s, prev, sep, bang)
    if l == 'есть' and w != 'есть': return ('есть', 'to eat')      # е́шьте, съе́л: never 'there is'
    if l:
        e = en_for(l, alone=bang and not nxt)
        if e and l != k and LEM['adjectives'].get(l) and form_slots(k).get(l) == {'comparative'} and k not in course_en: e += ' (comparative: more so)'      # тру́днее, деше́вле
        if e: return (head(l), e)
        for l2 in sorted(lemma_cands(k) - {l}, key=lambda x: (rank_of(x), x)):
            e = en_for(l2)
            if e: return (head(l2), e)
    if comparative_like(k):
        for end in ('ый', 'ий', 'ой'):
            b = k[:-2] + end
            if (b in FORMS or b in LEM['adjectives']) and en_for(b): return (head(b), en_for(b) + ' (comparative: more so)')
    d = sorted(derive(k), key=lambda x: (rank_of(x[0]), x[0]))
    if d and en_for(d[0][0]): return (head(d[0][0]), en_for(d[0][0]) + f' ({d[0][1]})')
    if k.endswith(('ся', 'сь')) and len(k) > 4:
        l = pick_lemma(k[:-2], s[:-2], prev, sep, bang)
        if l and VERBONLY(l) and en_for(l): return (head(l), en_for(l))
    return None
TOKEN = re.compile('[а-яёА-ЯЁ' + A + ']+(?:-[а-яёА-ЯЁ' + A + ']+)*')
SMALLW = set('и а но да же ли бы не ни то так как что это или уже ещё вот там тут'.split())      # with PREPS: the little words of a phrase
smallw = lambda k: k in SMALLW or k in PREPS
PERSON = {key(n) for n in '''анна иван мария сергей ольга виктор нина павел антон лена саша маша катя наташа дима игорь олег андрей таня борис вера юра миша света алексей елена николай ирина
    татьяна владимир михаил пётр максим денис марина лариса галина аня ваня коля оля юля костя лёша наталья екатерина дмитрий юрий александр александра евгений евгения светлана людмила
    надежда кирилл артём егор илья никита даша дарья полина софья соня зоя лиза вика виктория ксения алина тимур руслан марат глеб лев марк семён степан фёдор захар гриша толя валя
    алла инна жанна тамара зина рита люба нина геннадий аркадий валентина вадим вячеслав григорий леонид олеся'''.split()}
PLACEW = set('деревня село посёлок поселок город городок станция остров хутор'.split())
def is_person(t): k = key(t); return t[:1].isupper() and any(k == n or (len(n) >= 4 and k[:len(n) - 1] == n[:-1] and len(k) - len(n) <= 2) or (len(n) <= 3 and k[:len(n)] == n and len(k) - len(n) <= 2) for n in PERSON)
def is_name_here(t, first, prevt=''):      # a capitalized word that names a person or a place: no gloss; after a first name it is a surname (Илья́ Со́мов, Ива́на Гро́мова)
    k = key(t)
    if not t[:1].isupper(): return False
    if not first and prevt and is_person(prevt): return True
    if k in NAMES or k in NAME_ST:      # at the head of a sentence a name too, unless the ordinary word is a common one (Роман: a novel)
        return not first or not lemma_cands(k) or min(rank_of(l) for l in lemma_cands(k)) > 1000 or any(a[:1].isupper() and r < rank_of(k) for r, p, a, _ in RANK.get(k, ()))
    if first: return False
    return not lemma_cands(k) and not derive(k) and not comparative_like(k)
def wmatch(p, t):      # a word of a phrase gloss against a word of the text, inflection allowed for the content words
    kp, kt = key(p), key(t)
    if kp == kt: return True
    if smallw(kp) or len(kp) <= 2: return {kp, kt} in ({'в', 'во'}, {'с', 'со'}, {'к', 'ко'}, {'о', 'об'}, {'о', 'обо'})
    return bool((form2lem.get(kp, set()) | {kp}) & (form2lem.get(kt, set()) | {kt}))
def keq(w, t): return key(w) == key(t) and ('ё' not in w.lower() or 'ё' in t.lower())      # «всё же» is not «все же»
def find_phrase(ws, toks, exact=False, row=False):
    """Where the words of a phrase stand together in a sentence: [[token indexes]]. Content words may come in any order
    and with up to two other words between; a phrase of little words only (и так) must stand exactly as written; row: in a
    row as written, the content words in any of their forms (до́брый ве́чер, до́брого ве́чера)."""
    hits = []; small = all(smallw(key(w)) for w in ws)
    for i in range(len(toks)):
        if exact or small or row:
            if i + len(ws) <= len(toks) and all((keq(w, toks[i + j][0]) if (exact or small or smallw(key(w))) else wmatch(w, toks[i + j][0])) for j, w in enumerate(ws)): hits.append(list(range(i, i + len(ws))))
            continue
        if not wmatch(ws[0], toks[i][0]): continue
        span = range(i, min(len(toks), i + len(ws) + 2)); got = [i]; ok = True
        for w in ws[1:]:
            j = next((j for j in span if j not in got and wmatch(w, toks[j][0])), None)
            if j is None: ok = False; break
            got.append(j)
        if ok: hits.append(sorted(got))
    for i in range(len(toks)):      # the content words may also come in another order: «тишину соблюдать»
        if exact or small or row or any(i in h for h in hits): continue
        span = range(max(0, i - len(ws) - 1), min(len(toks), i + len(ws) + 2)); got = []
        for w in ws:
            j = next((j for j in span if j not in got and wmatch(w, toks[j][0])), None)
            if j is None: got = None; break
            got.append(j)
        if got and i in got and max(got) - min(got) <= len(ws) + 1 and not any(set(got) & set(h) for h in hits): hits.append(sorted(got))
    return hits
def tight(h, toks, text, phrase):
    """A phrase found word by word in a row stands there only if nothing but spaces comes between its words, or a comma
    where the phrase has one: «так, как их учили» is not так как 'because'."""
    raw = phrase.split()
    if len(raw) != len(h) or h != list(range(h[0], h[0] + len(h))): return True      # content words with others between: find_phrase's own judgment
    for j in range(len(h) - 1):
        gap = text[toks[h[j]][2]:toks[h[j + 1]][1]].strip()
        if gap and not (gap == ',' and raw[j].endswith(',')): return False
    return True
gl_notes = []
def glossary(title, paras, own, where):
    """The tap-to-translate glossary of one passage. gl: the gloss of each spelling (lower case, no stress mark, ё read as е,
    the key the app looks up); gs: {"paragraph.sentence": {spelling: gloss}} where that sentence needs another gloss for it
    ('' for none). A hyphenated word is glossed whole and, for the app that taps its halves, under each half."""
    sents = [('t', title)] + [(f'{pi}.{si}', s) for pi, p in enumerate(paras) for si, s in enumerate(p)]
    alltoks = [m.group(0) for _, text in sents for m in TOKEN.finditer(text)]
    singles, phrases = [], []
    for a, b in own.items():
        ws = TOKEN.findall(acc(a))
        if not ws: continue
        hw = next((t for t in alltoks if len(ws) == 1 and key(t) == key(ws[0]) and A not in acc(a)), None)      # the headword as the passage stresses it
        val = re.sub('[^а-яё' + A + ' -]', '', mono((hw or stress(a, where, quiet=True)).lower())).strip() + ': ' + b      # the app reads a headword of letters, spaces and hyphens
        (phrases if len(ws) > 1 else singles).append((ws, val, a))
    def one(a, u):      # one word of the author's against one of the text: the same word, a form of it, or a participle of the verb (выявить: вы́явлено)
        ka, ku = key(a), key(u); ls = form2lem.get(ku, ())
        if ka in ls and len(ls) > 1 and ka not in lemmas_of_stressed(u) and ka != min(ls, key=lambda l: (rank_of(l), l)): return False      # «лето — summer» does not reach «двенадцать лет»
        return ka == ku or ka in ls or (len(ku) > 4 and not lemma_cands(ku) and ka in {v for v, _, _ in derive(ku)})      # not сле́дующий (next), мо́лча, опозда́вший: words of their own
    def by_word(x, t):      # the author's word, or its dictionary form, is this word of the text (or a half of it: пресс-релиз; each half of сим-карта in сим-карт)
        a = x[0][0]
        if '-' in a: return '-' in t and len(a.split('-')) == len(t.split('-')) and all(one(p, q) or by_stem(([p],), q) for p, q in zip(a.split('-'), t.split('-')))
        return any(one(a, u) for u in [t] + (t.split('-') if '-' in t else []))
    def by_stem(x, t):      # a word the tables do not know: the same stem will do
        if '-' in t and '-' not in x[0][0]: return any(by_stem(x, u) for u in t.split('-'))
        sa = key(x[0][0]); sa = sa[:-2] if sa.endswith(('ся', 'сь')) else sa; k = key(t); tt = k[:-2] if k.endswith(('ся', 'сь')) else k; cp = 0
        while cp < min(len(sa), len(tt)) and sa[cp] == tt[cp]: cp += 1
        return '-' not in sa and len(sa) >= 5 and cp >= max(4, len(sa) - 2) and abs(len(sa) - len(tt)) <= 3
    stem_only = [x for x in singles if not any(by_word(x, t) for t in alltoks)]
    for x in stem_only:
        if not any(by_stem(x, t) for t in alltoks): bad(where, 'gloss for a word that is not in the passage: ' + x[2])
    pn = set()      # the name of a place, after the word for it (деревня Ключи), in all its forms in the passage (из Ключей)
    for sid, text in sents:
        tk = [(m.group(0), m.start(), m.end()) for m in TOKEN.finditer(text)]
        for i in range(1, len(tk)):
            t = tk[i][0]
            if t[:1].isupper() and not text[tk[i - 1][2]:tk[i][1]].strip() and _lems(tk[i - 1][0]) & PLACEW: pn |= {key(t)} | set(form2lem.get(key(t), ()))
            elif t[:1].isupper() and not text[tk[i - 1][2]:tk[i][1]].strip() and is_person(tk[i - 1][0]) and not re.search(r'[.!?…:«"—–(]\s*$', text[:tk[i][1]]): pn.add(key(t))      # Илья́ Со́мов: «Сомов» is a name at the head of a sentence too
    occ = []      # (sentence id, lab key, gloss)
    used_phrase = set()
    for sid, text in sents:
        toks = [(m.group(0), m.start(), m.end()) for m in TOKEN.finditer(text)]
        val = [None] * len(toks)
        for ws, v, a in phrases:      # the author's phrases first, each only where its words stand together
            for h in find_phrase(ws, toks):
                if all(smallw(key(w)) for w in ws) and not tight(h, toks, text, acc(a)): continue      # «то же» glosses nothing in «то, же»
                used_phrase.add(a)
                for j in h:
                    if val[j] is None: val[j] = v
        for i, (t, st, en) in enumerate(toks):      # then the author's words, in whatever form the passage has them
            if val[i] is not None: continue
            ex = [x for x in singles if key(x[0][0]) == key(t)]; hit = ex + [x for x in singles if x not in ex and by_word(x, t)]
            hit = hit or [x for x in stem_only if by_stem(x, t)]
            if len(hit) > 1:      # носка 'wear' and носки 'socks' both reach но́ски: the stress tells them apart
                st_hit = [x for x in hit if (A in t or 'ё' in t.lower()) and (key(x[0][0]) in lemmas_of_stressed(t) or acc(x[2]).lower() == t.lower())]
                if len(st_hit) == 1: hit = st_hit
                elif len(ex) == 1: hit = ex      # the author's own spelling of this word (сданы́) before the verb it comes from (сдать)
                elif len({x[1] for x in hit}) > 1: gl_notes.append(f'{where}: «{t}» is glossed by more than one * line: ' + ', '.join(x[2] for x in hit))
            if hit: val[i] = hit[0][1]
        for ws, hw, m in SETPHR:      # then the set phrases the builder knows, where the author has not glossed their words
            if len(ws) < 2: continue
            infl = hw[:1] == '~'; hw = hw.lstrip('~')      # ~: the content words of the phrase may be inflected (добрым утром)
            for h in find_phrase(ws, toks, exact=not infl, row=infl):
                if all(val[j] is None for j in h) and tight(h, toks, text, hw):
                    v = re.sub('[^а-яё' + A + ' -]', '', mono(stress(hw, quiet=True).lower())) + ': ' + m
                    for j in h: val[j] = v
        for i, (t, st, en) in enumerate(toks):
            if val[i] is not None: continue
            w = bare(t).lower(); k = key(t)
            prev = key(toks[i - 1][0]) if i else ''; nxt = key(toks[i + 1][0]) if i + 1 < len(toks) else ''
            sep = text[toks[i - 1][2]:st] if i else text[:st]; nsep = text[en:toks[i + 1][1]] if i + 1 < len(toks) else text[en:]
            first = i == 0 or bool(re.search(r'[.!?…:«"—–(]\s*$', text[:st]))
            bang = '!' in text[en:en + 3] or (i == 0 and text.rstrip().endswith('!'))
            if is_name_here(t, first, toks[i - 1][0] if i and not sep.strip() else ''): val[i] = ''; continue
            if t[:1].isupper() and (k in pn or (not first and form2lem.get(k, set()) & pn)): val[i] = ''; continue
            if '-' in t:
                hg = hyph_gloss(bare(t).lower())
                val[i] = f'{hg[0]}: {hg[1]}' if hg else None
                if val[i] is None:      # each half on its own
                    val[i] = '|'.join((lambda g: f'{g[0]}: {g[1]}' if g else '')(auto_gloss(p, p, prev, nxt, sep, nsep, first, text[:st], text, bang)) for p in bare(t).lower().split('-'))
                continue
            if len(k) < 2: continue
            g = auto_gloss(w, t, prev, nxt, sep, nsep, first, text[:st], text, bang)
            val[i] = f'{g[0]}: {g[1]}' if g else None
        for i, (t, st, en) in enumerate(toks):
            v = val[i] or ''
            parts = bare(t).lower().split('-')
            if '-' in t and '|' in v:
                for p, pv in zip(parts, v.split('|')): occ.append((sid, key(p), pv))
                continue
            occ.append((sid, key(t), v))
            if '-' in t:
                for p in parts: occ.append((sid, key(p), v))
    for ws, v, a in phrases:
        if a in used_phrase: continue
        if any(wmatch(w, t) for w in ws if not smallw(key(w)) for t in alltoks): gl_notes.append(f'{where}: the * phrase «{a}» does not stand together anywhere in the passage, so it glosses nothing')
        else: bad(where, 'gloss for words that are not in the passage: ' + a)
    by = {}
    for sid, k, v in occ: by.setdefault(k, []).append((sid, v or ''))      # '' where the word has no gloss there (a name, «и» outside «одно и то же»)
    gl, gs = {}, {}
    for k, xs in by.items():
        body = [v for sid, v in xs if sid != 't'] or [v for sid, v in xs]
        if not any(body): continue
        cnt = {}
        for v in body: cnt[v] = cnt.get(v, 0) + 1
        top = max(cnt, key=lambda v: (cnt[v], bool(v), -body.index(v)))      # the commonest gloss is the passage's; the rest go to their sentences
        if top: gl[k] = top
        for sid, v in xs:
            if sid != 't' and v != top: gs.setdefault(sid, {})[k] = v
    return dict(sorted(gl.items())), {s: dict(sorted(d.items())) for s, d in sorted(gs.items(), key=lambda x: [int(n) for n in x[0].split('.')])}

# ---------------------------------------------------------------- wrong choices for a gap
KNOWN_SG = {'nom': 1, 'prep': 5, 'acc': 7, 'gen': 16, 'dat': 22, 'inst': 23}; KNOWN_PL = {'nom': 3, 'acc': 27, 'gen': 27, 'dat': 26, 'inst': 29, 'prep': 30}
def known(slot, n):
    m = re.search(r'(sg|pl|_m|_f|_n)_(\w+)$', slot)
    if not m: return True
    return n >= (KNOWN_PL if m.group(1) == 'pl' else KNOWN_SG).get(m.group(2), 99) or n >= 100
def hsort(seed, xs): return sorted(xs, key=lambda x: hashlib.sha1((seed + '|' + x).encode()).hexdigest())
def group(slot):      # forms that make sensible wrong answers for one another
    if slot.startswith('presfut'): return [s for s in VSLOT if s.startswith('presfut')]
    if slot.startswith('past'): return [s for s in VSLOT if s.startswith('past')]
    if slot.startswith('imperative'): return ['imperative_sg', 'imperative_pl', 'inf', 'presfut_sg2', 'presfut_pl2']
    if slot == 'inf': return ['presfut_sg1', 'presfut_sg3', 'presfut_pl3', 'past_m', 'past_pl']
    if slot.startswith('short') or slot == 'comparative': return ['short_m', 'short_f', 'short_n', 'short_pl', 'decl_m_nom', 'decl_f_nom', 'decl_n_nom', 'decl_pl_nom']
    if slot.startswith('decl') and slot.endswith('_nom'): return ['decl_m_nom', 'decl_f_nom', 'decl_n_nom', 'decl_pl_nom']      # naming something: the other genders are the natural mistakes
    if slot.startswith('decl'): g = slot.split('_')[1]; return [f'decl_{g}_{c}' for c in CASES]
    num = slot.split('_')[0]; return [f'{num}_{c}' for c in CASES] if num in ('sg', 'pl') else CASES
def one_word(word, lemma, n, seed):
    """Other forms of the same word, the ones a learner at lesson n has met first."""
    best = None
    for t, f in entries(lemma):
        ss = slots_of(f, word)
        if not ss: continue
        s0 = ss[0]; rank = {}; grp = group(s0)
        for s in grp + [s for s in f if s != '_asp']:
            for x in f.get(s, [])[:1]:
                if not x.strip() or key(x) == key(word) or (t == 'p' and s == 'prep' and s0 != 'prep'): continue      # нём, ней, них never stand without a preposition
                if t == 'v' and key(lemma) in PL_ONLY_V and (s in ('past_m', 'past_f', 'past_n', 'imperative_sg') or s.startswith('presfut_sg')): continue
                rank[x] = min(rank.get(x, 9), 0 if s in grp and known(s, n) else 1 if s in grp else 2)
        acc_form = [x for s in ss for x in f[s] if key(x) == key(word)]
        res = [x for g in (0, 1, 2) for x in hsort(seed, [x for x in rank if rank[x] == g])]
        uniq = []
        for x in res:
            if key(x) not in [key(u) for u in uniq]: uniq.append(x)
        if best is None or len(uniq) > len(best[0]): best = (uniq, acc_form, t, f, s0)
    return best
def phrase(words, lemmas, n, seed):
    """An adjective (or two) with its noun: the same phrase in the other cases."""
    info = [None] * len(words); head = None
    for i, (w, l) in enumerate(zip(words, lemmas)):
        for t, f in entries(l):
            ss = slots_of(f, w)
            if ss: info[i] = (t, f, ss); head = i if t in ('n', 'p') and head is None else head; break
    if head is None or any(x is None for x in info): return None
    hrow = next((r for l in [lemmas[head]] + sorted(form2lem.get(key(lemmas[head]), ())) for r in LEM['nouns'].get(key(acc(l)), [])), None) if info[head][0] == 'n' else None
    hg = (hrow or {}).get('gender') or None; anim = {'1': True, '0': False}.get((hrow or {}).get('animate'))      # the noun's gender and animacy: тёплое мо́ре, высо́кого мужчи́ну
    out = []; stressed = None; my_case = None; by_case = {}
    for hs in info[head][2]:
        num, case = (hs.split('_') + [''])[:2] if info[head][0] == 'n' else ('', hs)
        def build(c):
            ph = []
            for i, (t, f, ss) in enumerate(info):
                if t == 'n': x = form_at(f, f'{num}_{c}')
                elif t == 'p': x = form_at(f, c)
                else:
                    mine = [s for s in ss if s.startswith('decl') and s.endswith('_' + case)]
                    if not mine: return None
                    mine.sort(key=lambda s: ((s.split('_')[1] == 'pl') != (num == 'pl'), num != 'pl' and hg is not None and s.split('_')[1] != hg))
                    g = mine[0].split('_')[1]; v = f.get(f'decl_{g}_{c}') or []
                    if c == 'acc' and len(v) > 1:      # an animate object takes the genitive form, anything else the nominative
                        tgt = form_at(info[head][1], f'{num}_acc'); gen = form_at(info[head][1], f'{num}_gen'); gf = form_at(f, f'decl_{g}_gen')
                        live = anim if anim is not None and num != 'pl' else (tgt is not None and gen is not None and key(tgt) == key(gen))
                        v = [x for x in v if (key(x) == key(gf)) == live] or v
                    x = v[0] if v else None
                if not x: return None
                ph.append(x)
            return ' '.join(ph)
        me = build(case)
        if not me or key(me) != key(' '.join(words)): continue
        stressed = me; by_case = {c: build(c) for c in CASES}; my_case = case
        for c in sorted(CASES, key=lambda c: (not known(f'{num or "sg"}_{c}', n), hashlib.sha1((seed + c).encode()).hexdigest())):
            x = build(c)
            if x and key(x) != key(me) and key(x) not in [key(o) for o in out]: out.append(x)
        break
    return (out, stressed, my_case, by_case) if stressed else None
PL_ONLY_V = {'пожениться'}      # verbs said of a couple: no «пожени́лся»
def pair(word, lemmas, n, seed):
    """impf / pf (or идти / ходить): the partner's matching form first, then forms that break agreement."""
    es = [(l, [e for e in entries(l) if e[0] == 'v']) for l in lemmas]; mine = None
    for i, (l, ee) in enumerate(es):
        for t, f in ee:
            ss = slots_of(f, word)
            if ss: mine = (i, f, ss[0]); break
        if mine: break
    if not mine: return None
    i, f, s = mine; out = []; stressed = form_at(f, s, word)
    for j, (l, ee) in enumerate(es):
        if j != i and ee:
            x = form_at(ee[0][1], s)
            if x and key(x) != key(word): out.append(x)
    swap = {'presfut_sg1': 'presfut_pl1', 'presfut_sg2': 'presfut_pl2', 'presfut_sg3': 'presfut_pl3', 'presfut_pl1': 'presfut_sg1', 'presfut_pl2': 'presfut_sg2', 'presfut_pl3': 'presfut_sg3', 'past_m': 'past_pl', 'past_f': 'past_pl', 'past_n': 'past_pl', 'past_pl': 'past_m', 'inf': 'presfut_sg3'}.get(s)
    if s.startswith('imperative'):      # «Измерьте»: the partner's infinitive and its «you» form; the key's own infinitive is no mistake on a label (Не применять…)
        for j, (l, ee) in enumerate(es):
            if j != i and ee:
                for sl in ('inf', 'presfut_pl2' if s == 'imperative_pl' else 'presfut_sg2'):
                    x = form_at(ee[0][1], sl)
                    if x and key(x) != key(word) and key(x) not in [key(o) for o in out]: out.append(x)
    if swap:
        for j, (l, ee) in enumerate(es):
            if ee:
                x = form_at(ee[0][1], swap)
                if x and key(x) != key(word) and key(x) not in [key(o) for o in out] and not (key(l) in PL_ONLY_V and not swap.endswith('pl') and swap != 'inf'): out.append(x)
    return (out, stressed)
def like_stress(choices, refs, where=''):
    """ру́чкы like ру́чки, глу́бее like глу́бже: a choice no table knows gets the stress of the marked form it shares the most letters
    with, up to and including the stressed vowel. Otherwise the key would be the only marked choice and give itself away."""
    out = []
    for w in choices:
        toks = w.split(' '); res = []
        for j, t in enumerate(toks):
            if nvow(t) < 2 or A in t or 'ё' in t.lower(): res.append(t); continue
            best = None
            for r in refs:
                rt = r.split(' ')
                if len(rt) != len(toks) or not (A in rt[j] or 'ё' in rt[j].lower()): continue
                i = _plain_idx(rt[j].lower()); rb = key(rt[j]); tb = key(t)
                if i is None or i >= len(tb) or rb[:i + 1] != tb[:i + 1] or tb[i] not in 'аеиоуыэюя': continue
                cp = i + 1
                while cp < min(len(rb), len(tb)) and rb[cp] == tb[cp]: cp += 1
                if best is None or cp > best[0]: best = (cp, i)
            res.append(_stress_at(t, best[1]) if best else t)
        out.append(' '.join(res))
    if A in refs[0] and any(nvow(t) >= 2 and not (A in t or 'ё' in t.lower()) for x in out for t in re.split('[ -]', x)): stress_gaps.append((where, refs[0], out))
    return out
stress_gaps = []      # items where the key is marked and a choice still is not: lab-s can mark it by hand
def cap_like(x, like): return x[0].upper() + x[1:] if like[:1].isupper() and x else x

# ---------------------------------------------------------------- sources
def lesson_of(name):
    m = re.match(r'e(\d+)', name)
    if m: return 'e', int(m.group(1))
    m = re.match(r'([sqpl])(x?)(\d+p?)', name); kind, x, num = m.groups()
    return kind, ('x' + num if x else int(num))
EXLV = {'1': 'x1', '1+': 'x1p', '2': 'x2', '2+': 'x2p', '3': 'x3'}
def ident(text, used):
    h = hashlib.sha1(key(bare(text)).encode()).digest(); i = 0
    while True:
        s = base64.urlsafe_b64encode(hashlib.sha1(h + bytes([i])).digest() if i else h).decode()[:4]
        if s not in used: used.add(s); return s
        i += 1
problems = []; stats = {'s': 0, 'q': 0, 'p': 0, 'pq': 0, 'auto': 0, 'given': 0, 'typed_only': 0, 'unverified': 0}
def bad(where, msg): problems.append(f'{where}: {msg}')
seen_sent = {}; oov = {}
def note_oov(n, text, where):
    if isinstance(n, int):
        for l in outside(text, n): oov.setdefault(n, {}).setdefault(l, []).append(where)

DETS = {'этот', 'тот', 'мой', 'твой', 'свой', 'наш', 'ваш', 'весь', 'один', 'какой', 'такой', 'чей', 'каждый', 'любой', 'другой', 'самый'}
NUMW = set('''два две три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать двадцать тридцать сорок
    пятьдесят шестьдесят семьдесят восемьдесят девяносто сто двести триста четыреста пятьсот шестьсот семьсот восемьсот девятьсот тысяча тысячи тысяч миллион миллиона миллионов полтора полторы
    оба обе много мало немного несколько сколько столько пара двое трое четверо пятеро'''.split())
PREPS = set('в во на с со к ко у о об обо из за по от до для без под над при про через между перед около возле после вместо кроме среди против мимо вокруг вдоль напротив внутри благодаря согласно ради'.split())
GENV = re.compile(r'(?<![а-яё])(хват|бою|боя|бои|жду|ждё|жда|избега|достиг|жела|лиш|каса|треб)')
PARTV = re.compile(r'(?<![а-яё])(хоч|хот[ия]|куп[ия]|купл|выпь|выпи|съе|принес|принёс|дай|дал|нали|полож|попрос|прос[ия]|прош|добав|возьм|взя[лт]|закаж|заказа|нужн|надо)[а-яё]*')
PART2 = set('чай сахар сыр сок суп мёд мед рис лук чеснок перец снег шоколад виноград табак коньяк квас кефир творог песок кипяток народ шум бензин лимонад горох изюм жир мел воск клей дым лёд лед яд туман'.split())
ADDR = re.compile(r'(^|[^а-яё])(ты|тебя|тебе|тобой|тво[йяёию]|твоего|твоей|твоим|твоих|вы|вас|вам|вами|ваш[аеиу]?|вашего|вашей|вашим|ваших)([^а-яё]|$)')
PLVOC = re.compile(r'^(дети|ребята|друзья|девочки|мальчики|товарищи|студенты|господа|коллеги|девушки|солдаты|курсанты|гости)\s*[,!]')
pruned = []
def number_cue(pre):      # «эту {книгу}», «новые {слова}», «две {сестры}»: the word before the gap fixes the number
    ws = re.findall('[а-яё]+', bare(pre).lower())
    if not ws: return False
    p = key(ws[-1])
    return p in NUMW or any(l in DETS or LEM['adjectives'].get(l) for l in set(form2lem.get(p, ())) | {p})
def prune_twins(wrong, info, pre, post, where):
    """Drop a generated wrong choice that is also correct Russian in this sentence."""
    drop = set(); low = bare(pre).lower(); clause = re.split(r'[,.;:!?—–]', low)[-1]
    neg = re.search(r'(^|\s)не\s+(?!был|была|было|были|будет|будут|только|осталось|оказалось|бывает|существует|хватает|хватило|хватит|стало|нужно|надо)[а-яё]+', clause)
    ws = re.findall('[а-яё]+(?:-[а-яё]+)?', low); governed = bool(ws) and (ws[-1] in PREPS or ws[-1] in ('из-за', 'из-под') or (len(ws) > 1 and ws[-2] in PREPS))      # the case comes from a preposition
    if info[0] == 'w':
        _, t, f, s0, lemma, ans = info
        if t == 'n' and re.match(r'(sg|pl)_', s0):
            num, case = s0.split('_'); other = ('pl' if num == 'sg' else 'sg') + '_' + case
            if case == 'nom' and ws and any(key(x) == key(ans) for x in f.get(num + '_acc', [])): case = 'acc'      # not the first word of the sentence, so most likely an object
            if not number_cue(pre): drop |= {key(x) for x in f.get(other, [])}      # читаю книги: the genitive singular is spelt like the plural
            if case in ('acc', 'gen') and neg and not governed and (case == 'acc' or not GENV.search(clause)): drop |= {key(x) for x in f.get(num + '_' + ('gen' if case == 'acc' else 'acc'), [])}      # не читаю газету / газеты
            if case == 'acc' and not governed and PARTV.search(low): drop |= {key(x) for x in f.get(num + '_gen', [])} | ({key(x) for x in f.get('sg_dat', [])} if key(lemma) in PART2 else set())      # хочу мяса, выпей чаю
            if s0 == 'sg_gen' and key(lemma) in PART2: drop |= {key(x) for x in f.get('sg_dat', [])}      # чашка чаю
        if t == 'v' and s0.startswith('imperative'):
            whole = (low + ' ' + bare(post).lower())
            if not ADDR.search(whole) and not PLVOC.search(low.strip()): drop |= {key(x) for x in f.get('imperative_pl' if s0 == 'imperative_sg' else 'imperative_sg', [])}      # Читай or Читайте: nothing says who is addressed
    else:
        _, case, by_case = info
        if case == 'nom' and ws and by_case.get('acc') and key(by_case['acc']) == key(by_case.get('nom') or ''): case = 'acc'
        twin = 'gen' if case == 'acc' else 'acc' if case == 'gen' else None
        if twin and by_case.get(twin) and not governed and ((neg and (case == 'acc' or not GENV.search(clause))) or (case == 'acc' and PARTV.search(low))): drop.add(key(by_case[twin]))      # купили свежей рыбы, не ем солёной ветчины
    out = [w for w in wrong if key(w) not in drop]
    if len(out) != len(wrong): pruned.append((where, [w for w in wrong if key(w) in drop]))
    return out
RECHECK = {'среду', 'стоит', 'стоят', 'стоите', 'полка', 'полки', 'полку', 'полке', 'полками', 'полках', 'полкам'} | set(BOLSH)
def build_sentences(n, files):
    tags = []; items = []; used = set(); cur = None; closed = None
    for path in files:
        for ln, line in enumerate(io.open(path, encoding='utf-8'), 1):
            line = line.strip(); where = f'{os.path.basename(path)}:{ln}'
            if not line or line.startswith('//'): continue
            if line.startswith('#'):
                p = [x.strip() for x in line[1:].split('|')]
                if len(p) < 3: bad(where, 'a section needs: # tag | Title | Rule'); continue
                closed = [x.strip() for x in p[3].split(',')] if len(p) > 3 and p[3] else None
                ex = [i for i, t in enumerate(tags) if t[0] == p[0]]
                if ex: cur = ex[0]
                else: tags.append([p[0], p[1], re.sub(r'\{([^}]+)\}', lambda m: stress(m.group(1), where, rule=acc(re.sub('[{}]', '', p[2][:m.start()]))), p[2])]); cur = len(tags) - 1      # rule: what the rule says before the form («Мыть: мою»)
                continue
            if cur is None: bad(where, 'sentence before any # section'); continue
            m = re.search(r'\{([^{}]*)\}', line)
            if not m or len(re.findall(r'\{', line)) != 1: bad(where, 'needs exactly one {gap}'); continue
            eq = line.find(' = ', m.end())
            if eq < 0: bad(where, 'needs " = English"'); continue
            ru, en = line[:eq].strip(), line[eq + 3:].strip(); m = re.search(r'\{([^{}]*)\}', ru)
            g = [x.strip() for x in m.group(1).split('|')]; answers = [a.strip() for a in g[0].split('~')]; ans = answers[0]
            hint = g[1] if len(g) > 1 and g[1] != '-' else ''; given = [x.strip() for x in g[2].split(',') if x.strip()] if len(g) > 2 else None
            if not ans or not en: bad(where, 'empty answer or translation'); continue
            filled = ru[:m.start()] + ans + ru[m.end():]; fk = key(bare(filled))
            if fk in seen_sent: bad(where, 'the same sentence as ' + seen_sent[fk]); continue
            seen_sent[fk] = where; note_oov(n, filled, where)
            seed = fk; words = ans.split(); st_ans = None; wrong = None; verified = False; twin_info = None
            hl = [h.strip() for h in re.split(r'\s+/\s+', hint)] if hint else []
            if len(hl) >= 2 and len(words) == 1:
                r = pair(ans, hl, n, seed)
                if r: wrong, st_ans = r; verified = True
            elif hl and len(hl[0].split()) == len(words):
                lem = hl[0].split()
                if len(words) == 1:
                    r = one_word(ans, lem[0], n, seed)
                    if r:
                        wrong = r[0]; verified = True; sf = {x for x in r[1] if bare(x) == bare(ans).lower()} or {x for x in r[1]}; twin_info = ('w', r[2], r[3], r[4], lem[0], ans)
                        if len(sf) == 1 and bare(next(iter(sf))) == bare(ans).lower(): st_ans = next(iter(sf))      # углём stays углём when the table only has у́глем
                else:
                    r = phrase(words, lem, n, seed)
                    if r: wrong, st_ans = r[0], r[1]; verified = True; twin_info = ('p', r[2], r[3])
            if hint and not verified and re.search('[а-яё]', hint): stats['unverified'] += 1; REPORT and print('  unverified', where, ans, '<-', hint)
            if given is None and wrong and twin_info: wrong = prune_twins(wrong, twin_info, ru[:m.start()], ru[m.end():], where)
            if given is not None:
                wrong = given; stats['given'] += 1
                for w in given:
                    if key(bare(w)) in {key(bare(a)) for a in answers}: bad(where, f'a written choice is the answer itself once ё is read as е: {w}')
            elif closed and key(bare(ans)) in {key(bare(x)) for x in closed}:      # a long closed set gives each sentence its own three, the same three on every build
                wrong = [x for x in closed if key(x) != key(ans)]; wrong = hsort(seed, wrong) if len(wrong) > 3 else wrong; stats['given'] += 1
            elif closed and not wrong: bad(where, 'the answer is not in the closed set of its section and has no choices of its own')
            elif wrong: stats['auto'] += 1
            aks = {key(bare(a)) for a in answers}
            wrong = [w for i, w in enumerate(wrong or []) if key(bare(w)) not in aks and key(bare(w)) not in [key(bare(x)) for x in (wrong or [])[:i]]][:3]
            if not wrong: stats['typed_only'] += 1; REPORT and print('  no choices', where, ans, hint)
            if len(words) == 1 and key(ans).endswith(('ите', 'итесь')) and len({x for x in FORMS.get(key(ans), ()) if A in x}) > 1: st_ans = None      # купи́те or ку́пите: the sentence decides, not the table
            a_out = ans if A in acc(ans) or "'" in ans else (st_ans or ans)
            pre, post = ru[:m.start()], ru[m.end():]
            if len(words) == 1 and A not in acc(ans) and "'" not in ans:
                lw = re.findall('[а-яёА-ЯЁ' + A + ']+', re.split(r'[.!?…]\s', pre)[-1]); lv = loc2(ans, bare(lw[-1]).lower() if lw else '')
                if lv: a_out = cap_like(lv, ans)
            a_out = cap_like(a_out, ans) if st_ans and a_out == st_ans else a_out
            a_out = re.sub('[а-яёА-ЯЁ' + A + ']+', lambda mm: bare(mm.group(0)) if key(mm.group(0)) in RECHECK else mm.group(0), a_out)      # the table cannot choose these: the sentence does
            a_out = mono(stress(a_out, where, pre, False, post))
            if len(words) == 1 and len({x for x in (own.get(key(ans)) or FORMS.get(key(ans), ())) if A in x or 'ё' in x}) > 1: HOMO.append((key(ans), a_out.lower(), where + ' ANSWER', bare(filled)))
            if any(not w.strip() for w in wrong): bad(where, 'an empty answer choice')
            wrong = [mono(stress(cap_like(w, ans), where, quiet=True)) for w in wrong]      # a wrong choice may be a form that does not exist
            wrong = like_stress(wrong, [a_out] + wrong, where)      # an invented form takes the stress of the real one it imitates
            if re.search(r"(^|[\s,«(-])(я|ты)[\s,]", ' ' + bare(ru).lower()) and len(answers) == 1 and verified and len(words) == 1:
                ee = [f for l in hl for t, f in entries(l) if t == 'v']
                if any(s in ('past_m', 'past_f') for f in ee for s in slots_of(f, ans)): REPORT and print('  gender?', where, filled)
            row = [ident(filled, used), cur, stress(pre, where, '', False, ans + post) + '{}' + stress(post, where, pre + ' ' + ans), a_out, stress(hint, where) if hint else '', wrong, en]
            if len(answers) > 1: row.append([stress(a, where) for a in answers[1:]])
            items.append(row); stats['s'] += 1
    return {'n': n, 'tags': tags, 'items': items}

def blocks(path):
    cur = []; start = 1
    for ln, line in enumerate(io.open(path, encoding='utf-8'), 1):
        line = line.rstrip('\n').strip()
        if line.startswith('//'): continue
        if not line:
            if cur: yield start, cur
            cur = []; continue
        if not cur: start = ln
        cur.append(line)
    if cur: yield start, cur
ROLE = {'+': 0, '~': 1, '-': 2, 'x': 3}
def build_quick(n, files):
    items = []; used = set()
    for path in files:
        for ln, b in blocks(path):
            where = f'{os.path.basename(path)}:{ln}'; m = re.match(r'\[(\w+)\]\s*(.+)', b[0])
            if not m or m.group(1) not in TYPES: bad(where, 'first line must be [type] Russian text'); continue
            d = {'=': [], '?': [], '!': []}; ch = [None] * 4
            for l in b[1:]:
                c, rest = l[0], l[1:].strip()
                if c in ROLE and l[1:2] == ' ':
                    if ch[ROLE[c]] is not None: bad(where, f'a second {c} line: ' + rest[:40])
                    ch[ROLE[c]] = rest
                elif c in d: d[c].append(rest)
                else: bad(where, 'unexpected line: ' + l[:40])
            if not d['='] or len(d['?']) != 1 or None in ch or not d['!']: bad(where, 'needs =, one ?, the four answers + ~ - x, and !'); continue
            ru = m.group(2); fk = key(bare(ru))
            if fk in seen_sent: bad(where, 'the same text as ' + seen_sent[fk]); continue
            seen_sent[fk] = where; note_oov(n, ru, where)
            items.append([ident(ru, used), TYPES.index(m.group(1)), stress(ru, where), ' '.join(d['=']), d['?'][0], ch, ' '.join(d['!'])]); stats['q'] += 1
    return {'n': n, 'items': items}
SPLIT = re.compile(r'(?:(?<=[.!?…])|(?<=[.!?…]["»)])|(?<=[.!?…]["»)]["»)]))\s+(?=[«"(—–-]*\s*[А-ЯЁA-Z0-9])')      # a closing » stays with its sentence
FUNCW = PREPS | set('как что это так или ещё еще уже бы ли же не ни он она оно они'.split())
def build_passages(n, files, kind='p'):
    items = []; used = set()
    for path in files:
        cur = None; chunks = []
        for ln, line in enumerate(io.open(path, encoding='utf-8'), 1):
            line = line.strip()
            if not line or line.startswith('//'): continue
            if line.startswith('@'): cur = [ln, line]; chunks.append(cur)
            elif cur is None: bad(f'{os.path.basename(path)}:{ln}', 'text before the first @ line')
            else: cur.append(line)
        for c in chunks:
            where = f'{os.path.basename(path)}:{c[0]}'; h = [x.strip() for x in c[1][1:].split('|')]
            if len(h) < 3: bad(where, 'needs: @ Russian title | genre | English title'); continue
            if kind == 'e' and (len(h) < 4 or h[3] not in EXLV): bad(where, 'a passage of an exam form ends its @ line with its level: | 1, | 1+, | 2, | 2+ or | 3'); continue
            if kind == 'l' and re.search(r'[()\[\]]', ' '.join(l for l in c[2:] if l[0] not in '=*?+~-x^')): bad(where, 'a listening passage cannot have brackets: the voice skips what is inside them')
            ru, en, gl, qs = [], [], {}, []
            for l in c[2:]:
                k = l[0]
                if k == '=' and l[1:2] == ' ': en.append(l[2:].strip())
                elif k == '*' and l[1:2] == ' ':
                    for part in l[2:].split(';'):
                        if '—' in part: a, b = part.split('—', 1); gl[a.strip()] = b.strip()
                        elif part.strip(): bad(where, 'gloss needs "word — meaning": ' + part.strip()[:30])
                elif k == '?' and l[1:2] == ' ':
                    m = re.match(r'\?\s*\[(\w+)\]\s*(.+)', l)
                    if not m or m.group(1) not in TYPES: bad(where, 'question needs a [type]: ' + l[:40]); continue
                    qs.append({'t': TYPES.index(m.group(1)), 'q': m.group(2), 'c': [None] * 4, 'e': []})
                elif k in ROLE and l[1:2] == ' ' and qs and not (k == '-' and not qs[-1]['c'][0]):
                    a, _, w = l[2:].partition('//')
                    if qs[-1]['c'][ROLE[k]] is not None: bad(where, f'question {len(qs)}: a second {k} line: ' + a.strip()[:40])
                    qs[-1]['c'][ROLE[k]] = [a.strip(), w.strip()]
                elif k == '^' and qs: qs[-1]['e'] += [x.strip() for x in l[1:].split('|') if x.strip()]
                elif qs: bad(where, 'unexpected line after the questions began: ' + l[:40])
                else: ru.append(l)
            if not ru or len(ru) != len(en): bad(where, f'{len(ru)} Russian paragraphs but {len(en)} English ones'); continue
            if len(qs) < 2: bad(where, 'a passage needs at least two questions'); continue
            text = ' '.join(ru); fk = key(bare(h[0] + text))[:200]
            if fk in seen_sent: bad(where, 'the same passage as ' + seen_sent[fk]); continue
            seen_sent[fk] = where
            if kind == 'p': note_oov(n, text, where)
            paras = [[stress(s, where) for s in SPLIT.split(p)] for p in ru]; flat = [(pi, si, key(bare(s))) for pi, p in enumerate(paras) for si, s in enumerate(p)]
            qout = []
            for qi, q in enumerate(qs):
                if None in q['c'] or any(not x[0] for x in q['c']): bad(where, f'question {qi + 1} needs all four answers (+ ~ - x)'); continue
                if any(not x[1] for x in q['c']): bad(where, f'question {qi + 1}: every answer needs a reason after //')
                ev = []
                for e in q['e']:
                    hit = [[pi, si] for pi, si, s in flat if key(bare(e)) in s]
                    if not hit: bad(where, f'question {qi + 1}: the quote is not in the passage: {e[:40]}')
                    ev += [x for x in hit if x not in ev]
                if not ev: bad(where, f'question {qi + 1}: no sentence of the passage is quoted as evidence')
                qout.append([q['t'], q['q'], q['c'], ev]); stats['pq'] += 1
            g, gs = glossary(stress(h[0], where), paras, gl, where)
            items.append({'id': ident(h[0] + text, used), 't': stress(h[0], where), 'g': h[1], 'te': h[2], 'ru': paras, 'en': en, 'gl': g, 'q': qout}); stats['p'] += 1; stats[kind + 'n'] = stats.get(kind + 'n', 0) + 1
            if gs: items[-1]['gs'] = gs
            if kind == 'e': items[-1]['lv'] = EXLV[h[3]]
    if kind == 'e': items.sort(key=lambda it: list(EXLV.values()).index(it['lv']))      # an exam climbs
    return {'n': n, 'items': items}

if sys.argv[2:3] == ['stress']:      # python tools/build_lab.py <OR> stress < lines: each line stressed as the builder would; "rule: …" reads it as a section's rule
    for line in sys.stdin.read().splitlines():
        if line.startswith('rule: '): r = line[6:]; print(re.sub(r'\{([^}]+)\}', lambda m: stress(m.group(1), 'stdin', rule=acc(re.sub('[{}]', '', r[:m.start()]))), r))
        else: print(stress(line, 'stdin'))
    sys.exit(0)

# ---------------------------------------------------------------- ids that survive an edit
# An item's id is a hash of its text, and the app forgets a learner's record (seen, missed, due, a passage's score) for an id
# that is gone. tools/lab_ids.json remembers what text each id had, so an item whose text was edited keeps its id: the
# same title, or most of the same words, in the same file. It was started from the published data, so every id a learner
# has met stays. Only a build into data/lab writes it.
IDS = 'tools/lab_ids.json'
REG = json.load(io.open(IDS, encoding='utf-8')) if os.path.exists(IDS) else {}
def fingerprint(kind, it):
    if kind == 's': return key(bare(it[2].replace('{}', it[3])))
    if kind == 'q': return key(bare(it[2]))
    return key(bare(it['t'])) + '|' + key(bare(' '.join(x for p in it['ru'] for x in p)))[:400]
def _words(fp): return {w[:4] for w in re.findall('[а-яё0-9]+', fp.split('|')[-1])}      # stems: «в прошлом году» is still «за прошлый год»
def _sim(kind, a, b):
    if kind not in 'sq' and a.split('|')[0] == b.split('|')[0]: return 1.0      # a passage keeps its title
    x, y = _words(a), _words(b); both = len(x & y)
    return max(both / (len(x | y) or 1), 0.9 * both / min(len(x), len(y)) if min(len(x), len(y)) >= 3 else 0)      # or the old text grew by a clause
id_moves = []
def stable_ids(kind, fn, items):
    """Give the edited items of one file the ids they had; returns the file's registry entries."""
    old = {k.split(' ', 1)[1]: v for k, v in REG.items() if k.split(' ', 1)[0] == fn}
    get = (lambda it: it[0]) if kind in 'sq' else (lambda it: it['id'])
    def put(it, i):
        if kind in 'sq': it[0] = i
        else: it['id'] = i
    fps = [fingerprint(kind, it) for it in items]; taken = {}; byfp = {}
    for i, f in old.items(): byfp.setdefault(f, []).append(i)
    left = []
    for n, (it, f) in enumerate(zip(items, fps)):      # the same text: the same id
        i = next((i for i in byfp.get(f, []) if i not in taken), None)
        if i: taken[i] = n
        else: left.append(n)
    pairs = sorted(((_sim(kind, fps[n], old[i]), n, i) for n in left for i in old if i not in taken), reverse=True)
    got = {}
    for sc, n, i in pairs:      # an edited text: the most alike of the ids no other item kept
        if sc < 0.5: break
        if n in got or i in taken: continue
        got[n] = i; taken[i] = n
        if get(items[n]) != i: id_moves.append(f'{fn}: {i} kept for an edited text (was to become {get(items[n])})')
    ids_now = set(taken); mine = {n: i for i, n in taken.items()}
    for n, it in enumerate(items):
        if n in mine: put(it, mine[n]); continue
        i = get(it); j = 0
        while i in old or i in ids_now:      # a new item never takes an id that once meant something else
            j += 1; i = base64.urlsafe_b64encode(hashlib.sha1((fps[n] + str(j)).encode()).digest()).decode()[:4]
        put(it, i); ids_now.add(i)
    return {f'{fn} {get(it)}': f for it, f in zip(items, fps)}
new_reg = {}

groups = {}
for path in sorted(glob.glob(SRC + '/*.txt')):
    name = os.path.basename(path)
    if not re.match(r'(?:[sqp]x?\d+p?|lx\d+p?|e\d+)[a-z]*\.txt$', name): print('skipped', name); continue
    groups.setdefault(lesson_of(name), []).append(path)
index = {'v': 1, 's': {}, 'q': {}, 'p': {}, 'l': {}, 'e': {}}
keep = set()
for (kind, n), files in sorted(groups.items(), key=lambda x: (x[0][0], str(x[0][1]).zfill(4))):
    before = len(problems)
    data = build_sentences(n, files) if kind == 's' else build_quick(n, files) if kind == 'q' else build_passages(n, files, kind)
    fn = f'{kind}{n}.json'; stem = fn[:-5]
    if len(problems) > before and os.path.exists(f'{OUT}/{fn}'):      # a broken line drops its item: keep the file as it was, so no learner's record goes with it
        print(f'  kept the previous {fn}: its sources have problems'); keep.add(fn)
        data = json.load(io.open(f'{OUT}/{fn}', encoding='utf-8')); new_reg.update({k: v for k, v in REG.items() if k.split(' ', 1)[0] == stem})
        new_reg.update({f'{stem} {it[0] if kind in "sq" else it["id"]}': fingerprint(kind, it) for it in data['items']})
    elif data['items']:
        new_reg.update(stable_ids(kind, stem, data['items']))
        json.dump(data, io.open(f'{OUT}/{fn}', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
    if not data['items']: continue
    keep.add(fn)
    if kind == 's':
        cnt = [0] * len(data['tags'])
        for it in data['items']: cnt[it[1]] += 1
        index['s'][str(n)] = [[t[0], t[1], c] for t, c in zip(data['tags'], cnt)]
    elif kind == 'q': index['q'][str(n)] = len(data['items'])
    elif kind == 'e': index['e'][str(n)] = [[it['id'], it['lv'], len(it['q'])] for it in data['items']]
    else: index[kind][str(n)] = [[it['id'], bare(it['t']), it['te'], it['g'], len(it['q']), sum(len(re.findall(WORD, bare(s))) for p in it['ru'] for s in p)] for it in data['items']]
for f in os.listdir(OUT):
    if f.endswith('.json') and f not in keep and f != 'index.json': os.remove(f'{OUT}/{f}')
json.dump(index, io.open(f'{OUT}/index.json', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
if not os.environ.get('LAB_OUT'):      # the ids of items that are gone stay remembered, so a new item never takes one of them
    reg = dict(REG); reg.update(new_reg)
    with io.open(IDS + '.tmp', 'w', encoding='utf-8', newline='\n') as fh:
        fh.write('{\n' + ',\n'.join(json.dumps(k, ensure_ascii=False) + ': ' + json.dumps(v, ensure_ascii=False) for k, v in sorted(reg.items())) + '\n}\n')
    os.replace(IDS + '.tmp', IDS)

print(f"sentences {stats['s']} (choices: {stats['auto']} from tables, {stats['given']} written, {stats['typed_only']} typed only; {stats['unverified']} answers not checked against a table)"
      f" | quick reads {stats['q']} | passages {stats['p']} with {stats['pq']} questions (to read {stats.get('pn', 0)}, to hear {stats.get('ln', 0)}, in exam forms {stats.get('en', 0)}) | unknown words {len(unknown)}, ambiguous stress {len(ambiguous)} | problems {len(problems)}")
# a stress mark typed by hand must never reach the reader as an apostrophe
import glob as _glob
for _f in sorted(_glob.glob(os.path.join(OUT, '*.json'))):
    _n = len(re.findall(r"[а-яё]'[а-яё ,.!?»]", io.open(_f, encoding='utf-8').read(), re.I))
    if _n: problems.append(f'{os.path.basename(_f)}: {_n} stress apostrophe(s) left in the text, in a place the builder does not mark stress (an explanation or an answer choice)')
for p in problems: print('  PROBLEM', p)
for x in sorted(set(gl_notes)): print('  note', x)      # a * line that glosses nothing, or two that compete for one word
if os.environ.get('LAB_HOMO'):
    g = {}
    for k, v, w, c in HOMO: g.setdefault((k, v.lower()), []).append((w, c))
    with io.open(os.environ['LAB_HOMO'], 'w', encoding='utf-8', newline='\n') as fh:
        for (k, v), rows in sorted(g.items(), key=lambda x: (x[0][0], x[0][1])):
            fh.write(f'## {v}  x{len(rows)}\n')
            for w, c in rows: fh.write(f'   {w} | {" ".join(c.split())}\n')
    print('stress decisions between two readings:', len(HOMO), '| choices dropped because they were also correct:', len(pruned))
    with io.open(os.environ['LAB_HOMO'] + '.pruned', 'w', encoding='utf-8', newline='\n') as fh:
        for w, d in pruned: fh.write(f'{w} | {", ".join(d)}\n')
if REPORT:
    for w, a, c in stress_gaps: print('  only partly marked', w, a, '|', ', '.join(c))
    seen = set()
    for t, w in unknown:
        if (t, w) not in seen: seen.add((t, w)); print('  unknown  ', t, w)
    amb = {}
    for t, c, w in ambiguous: amb.setdefault(t.lower(), [c, 0, w])[1] += 1
    for t, (c, k, w) in sorted(amb.items(), key=lambda x: -x[1][1])[:60]: print('  ambiguous', t, c, k, 'e.g.', w)
    for n in sorted(oov):
        tot = sum(len(v) for v in oov[n].values()); print(f'  lesson {n}: {len(oov[n])} words outside the vocabulary so far ({tot} uses):', ', '.join(f'{l}×{len(v)}' for l, v in sorted(oov[n].items(), key=lambda x: -len(x[1]))[:80]))
sys.exit(1 if problems else 0)
