"""Build the Texts section (data/lab/*.json) from tools/content/lab/*.txt.

    python tools/build_lab.py <folder with the OpenRussian CSV files> [report]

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
      ~ true, but weaker
      - tempting, not quite true
      x plainly wrong
      ! why

  lx<level>.txt   passages written to be heard (same layout as the reading passages; no brackets, the voice skips them)
  e<number>.txt   one form of the mock exam: passages held back from everything else, each @ line ending with its level (| 1, | 1+, | 2, | 2+, | 3)
  p<lesson>.txt, px<level>.txt   passages, each starting with an @ line
      @ Russian title | genre | English title
      Russian paragraph (one per line)
      = English paragraph (one for each Russian paragraph, in order)
      * word — gloss; word — gloss
      ? [type] Question
      + best // why
      ~ weaker // why
      - tempting // why
      x wrong // why
      ^ words quoted from the passage that hold the answer | a second quote

Question types: main detail infer cause purpose tone vocab seq ref num.
The English is American (apartment, elevator, schedule, color), like the course's own word lists.
After adding questions run tools/lab_lengths.py: the best answer should be the longest choice about one time in four, not most of the time.
An apostrophe after a vowel sets the stress by hand where the dictionary cannot decide.
Set LAB_HOMO=<file> to list every stress mark that was chosen between two readings (стои́т / сто́ит, воды́ / во́ды),
with its sentence, and <file>.pruned for the choices that were dropped.
"""
import sys, os, io, re, json, hashlib, base64, glob
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); os.chdir(ROOT); sys.path.insert(0, HERE)
import orlib
from orlib import acc, key, nvow, A, VOW
ORDIR = sys.argv[1] if len(sys.argv) > 1 else None; REPORT = len(sys.argv) > 2
if not ORDIR: sys.exit('usage: python tools/build_lab.py <OpenRussian folder> [report]')
SRC = 'tools/content/lab'; OUT = 'data/lab'; os.makedirs(OUT, exist_ok=True)
TYPES = ['main', 'detail', 'infer', 'cause', 'purpose', 'tone', 'vocab', 'seq', 'ref', 'num']
WORD = '[а-яёА-ЯЁ' + A + "']+"
bare = lambda s: s.replace(A, '').replace("'", '')

course = json.load(io.open('data/course.json', encoding='utf-8')); dic = json.load(io.open('data/dict.json', encoding='utf-8'))
OR = orlib.load(ORDIR); LEM = OR['lemma']
CASES = ['nom', 'gen', 'dat', 'acc', 'inst', 'prep']
NSLOT = [f'{n}_{c}' for n in ('sg', 'pl') for c in CASES]
ASLOT = [f'decl_{g}_{c}' for g in ('m', 'f', 'n', 'pl') for c in CASES] + ['short_m', 'short_f', 'short_n', 'short_pl', 'comparative']
VSLOT = ['presfut_sg1', 'presfut_sg2', 'presfut_sg3', 'presfut_pl1', 'presfut_pl2', 'presfut_pl3', 'past_m', 'past_f', 'past_n', 'past_pl', 'imperative_sg', 'imperative_pl']
variants = lambda v: [acc(x.strip(' ()[]-')).lower() for x in re.split(r'[,;/]', v or '') if re.search('[а-яё]', x, re.I)]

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
                   ("одиннадцать", "оди'ннадцати", "оди'ннадцатью"), ("двенадцать", "двена'дцати", "двена'дцатью"), ("тринадцать", "трина'дцати", "трина'дцатью"), ("четырнадцать", "четы'рнадцати", "четы'рнадцатью"), ("пятнадцать", "пятна'дцати", "пятна'дцатью"), ("двадцать", "двадцати'", "двадцатью'"), ("тридцать", "тридцати'", "тридцатью'"), ("сто", "ста", "ста"), ("сорок", "сорока'", "сорока'")]:
    MAN[key(acc(_n))] = prow(_n, _g, _g, _n, _i, _g)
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

RARE_LEMMAS = {'больший', 'меньший', 'полк'}      # «большая» is большой, «полки» are shelves unless the hint says полк
def entries(lemma, _deep=True):
    """Every table row for a dictionary form: [(kind, {slot: [forms]})]."""
    k = key(acc(lemma)); out = []
    if MAN.get(k): return [('p', MAN[k])]      # the hand-made table is the whole truth for these words
    for r in LEM['nouns'].get(k, []): out.append(('n', {s: variants(r[s]) for s in NSLOT if r.get(s)}))
    for r in LEM['adjectives'].get(k, []): out.append(('a', {s: variants(r[s]) for s in ASLOT if r.get(s)}))
    for r in LEM['verbs'].get(k, []):
        f = {s: variants(r[s]) for s in VSLOT if r.get(s)}; f['inf'] = [acc(r['accented'] or r['bare']).lower()]; f['_asp'] = r.get('aspect', ''); out.append(('v', f))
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
         'нему': 'нему́', 'ними': 'ни́ми', 'кому': 'кому́', 'чему': 'чему́', 'этих': 'э́тих', 'этим': 'э́тим', 'этими': 'э́тими', 'тоже': 'то́же', 'также': 'та́кже', 'потому': 'потому́', 'поэтому': 'поэ́тому', 'сколько': 'ско́лько', 'несколько': 'не́сколько', 'много': 'мно́го', 'мало': 'ма́ло',
         'только': 'то́лько', 'даже': 'да́же', 'ещё': 'ещё', 'опять': 'опя́ть', 'всегда': 'всегда́', 'иногда': 'иногда́', 'никогда': 'никогда́', 'сегодня': 'сего́дня', 'завтра': 'за́втра', 'вчера': 'вчера́', 'сейчас': 'сейча́с', 'здесь': 'здесь', 'потом': 'пото́м', 'тогда': 'тогда́', 'почему': 'почему́', 'зачем': 'заче́м', 'откуда': 'отку́да',
         'туда': 'туда́', 'сюда': 'сюда́', 'оттуда': 'отту́да', 'тому': 'тому́', 'того': 'того́', 'чтоб': 'чтоб', 'хотя': 'хотя́', 'однако': 'одна́ко', 'который': 'кото́рый', 'мною': 'мно́ю', 'свои': 'свои́', 'своя': 'своя́', 'своё': 'своё', 'моё': 'моё', 'твоё': 'твоё', 'моим': 'мои́м', 'моих': 'мои́х', 'моими': 'мои́ми', 'мою': 'мою́', 'твою': 'твою́',
         'твоей': 'твое́й', 'твоего': 'твоего́', 'твоему': 'твоему́', 'моему': 'моему́', 'своего': 'своего́', 'своему': 'своему́', 'своим': 'свои́м', 'своими': 'свои́ми', 'нашего': 'на́шего', 'вашего': 'ва́шего', 'нашему': 'на́шему', 'вашему': 'ва́шему', 'нашу': 'на́шу', 'вашу': 'ва́шу', 'вашей': 'ва́шей', 'вашем': 'ва́шем',
         'наших': 'на́ших', 'ваших': 'ва́ших', 'нашим': 'на́шим', 'вашим': 'ва́шим', 'нашими': 'на́шими', 'вашими': 'ва́шими', 'кроме': 'кро́ме', 'вместо': 'вме́сто', 'среди': 'среди́', 'против': 'про́тив', 'вокруг': 'вокру́г', 'мимо': 'ми́мо', 'вдоль': 'вдоль', 'ради': 'ра́ди', 'кого-то': 'кого́-то', 'было': 'бы́ло', 'были': 'бы́ли', 'была': 'была́',
         'будет': 'бу́дет', 'будут': 'бу́дут', 'буду': 'бу́ду', 'будем': 'бу́дем', 'будешь': 'бу́дешь', 'будете': 'бу́дете', 'нужно': 'ну́жно', 'надо': 'на́до', 'можно': 'мо́жно', 'нельзя': 'нельзя́', 'больше': 'бо́льше', 'меньше': 'ме́ньше', 'лучше': 'лу́чше', 'хуже': 'ху́же', 'дома': None, 'стоит': None}
unknown, ambiguous = [], []
# Where one spelling has two stresses, the word before it usually tells which form it is.
GEN_BEFORE = set('''из-за из-под впереди вдоль возле посреди ради внутри позади нет два две три четыре оба обе полтора полторы у из до после около без для от с со много мало сколько немного несколько больше меньше стакан стакана бутылка бутылку бутылки чашка чашку чашки пачка пачку пачки кусок куска
    ложка ложки ложку стакана килограмм килограмма литр литра половина половину половины пол цвет цвета центр центра было будет кроме вместо напротив мимо вокруг против среди ни'''.split())
PL_BEFORE = set('эти все мои твои наши ваши свои такие какие многие некоторые другие разные'.split())
PREFER = {'килограммов': 'килогра́ммов', 'пустите': 'пусти́те', 'посмотрите': 'посмотри́те', 'подать': 'пода́ть', 'планирует': 'плани́рует', 'крупы': 'кру́пы', 'выносили': 'выноси́ли', 'спора': 'спо́ра', 'спешит': 'спеши́т', 'мазок': 'мазо́к', 'подняли': 'по́дняли', 'пары': 'па́ры', 'парах': 'па́рах', 'планируют': 'плани́руют', 'чеки': 'че́ки', 'временного': 'вре́менного', 'раздался': 'разда́лся', 'пугал': 'пуга́л', 'ворот': 'воро́т', 'вычитаем': 'вычита́ем', 'селе': 'селе́', 'литров': 'ли́тров', 'свойство': 'сво́йство', 'комплекс': 'ко́мплекс', 'работодатель': 'работода́тель', 'транспорт': 'тра́нспорт', 'хлопок': 'хлопо́к', 'главы': 'главы́', 'мука': 'мука́', 'заводской': 'заводско́й', 'тени': 'те́ни', 'купе': 'купе́', 'душа': 'душа́', 'добро': 'добро́', 'снятая': 'сня́тая', 'снятого': 'сня́того', 'снятом': 'сня́том', 'снято': 'сня́то', 'сняты': 'сня́ты', 'восхитить': 'восхити́ть', 'метод': 'ме́тод', 'принята': 'принята́', 'тигров': 'ти́гров', 'сторож': 'сто́рож', 'транспорта': 'тра́нспорта', 'змея': 'змея́', 'округ': 'о́круг', 'меньшая': 'ме́ньшая', 'назван': 'на́зван', 'названа': 'названа́', 'названо': 'на́звано', 'названы': 'на́званы', 'транспорте': 'тра́нспорте', 'задал': 'за́дал', 'задали': 'за́дали', 'судей': 'суде́й', 'пропали': 'пропа́ли', 'удалось': 'удало́сь', 'взорвалось': 'взорвало́сь', 'вывозить': 'вывози́ть', 'любим': 'лю́бим', 'сорока': 'сорока́', 'начал': 'на́чал', 'продуктов': 'проду́ктов', 'добры': 'добры́', 'парке': 'па́рке', 'утра': 'утра́', 'вечера': 'ве́чера', 'минут': 'мину́т', 'потом': 'пото́м', 'домой': 'домо́й', 'пока': 'пока́', 'мою': 'мою́', 'моей': 'мое́й', 'большой': 'большо́й', 'большая': 'больша́я', 'большие': 'больши́е', 'большое': 'большо́е', 'большую': 'большу́ю', 'большим': 'больши́м', 'больших': 'больши́х',
          'большого': 'большо́го', 'большом': 'большо́м', 'дорогой': 'дорого́й', 'дорогая': 'дорога́я', 'дорогие': 'дороги́е', 'дорогое': 'дорого́е', 'дорогую': 'дорогу́ю', 'дорого': 'до́рого', 'мало': 'ма́ло', 'часов': 'часо́в', 'часы': 'часы́', 'пошли': 'пошли́', 'нашли': 'нашли́', 'пили': 'пи́ли',
          'знаком': 'знако́м', 'вести': 'вести́', 'жил': 'жил', 'города': None, 'видите': 'ви́дите', 'ходите': 'хо́дите', 'любите': 'лю́бите', 'пишите': 'пиши́те', 'смотрите': 'смо́трите', 'купите': 'ку́пите', 'скажите': 'скажи́те', 'покажите': 'покажи́те', 'уже': 'уже́', 'тоже': 'то́же', 'плачу': 'плачу́', 'муку': 'муку́', 'полки': 'по́лки', 'полками': 'по́лками', 'полках': 'по́лках', 'полкам': 'по́лкам', 'стоите': 'стои́те'}
SOFT = {'полотна': 'полотна́', 'луга': 'лу́га', 'глубины': 'глубины́', 'права': 'права́', 'мастера': 'ма́стера', 'признаются': 'признаю́тся', 'среды': 'среды́', 'долей': 'доле́й', 'века': 'ве́ка', 'руды': 'руды́', 'директора': 'дире́ктора', 'вина': 'вина́', 'борта': 'бо́рта', 'узнают': 'узнаю́т', 'высоты': 'высоты́', 'самой': 'са́мой', 'самого': 'са́мого', 'сведениям': 'све́дениям', 'сведениях': 'све́дениях', 'сердца': 'се́рдца', 'планировать': 'плани́ровать', 'плиты': 'плиты́', 'парка': 'па́рка', 'дороги': 'доро́ги', 'врезаться': 'вре́заться', 'села': 'се́ла', 'село': 'село́', 'полке': 'по́лке', 'угле': 'угле́', 'кольца': 'ко́льца', 'самом': 'са́мом', 'звонок': 'звоно́к', 'парком': 'па́рком', 'другом': 'дру́гом', 'снега': 'сне́га', 'судьи': 'судьи́', 'бороды': 'бороды́', 'глаза': 'глаза́', 'лица': 'ли́ца', 'волос': 'во́лос', 'синее': 'си́нее', 'роста': 'ро́ста', 'начало': 'на́чало', 'метров': 'ме́тров', 'лесе': 'ле́се', 'начала': 'начала́', 'масла': 'ма́сла', 'сахара': 'са́хара', 'яйца': 'я́йца', 'полка': 'по́лка', 'дорога': 'доро́га', 'видно': 'ви́дно', 'километров': 'киломе́тров', 'страны': 'страны́', 'лета': 'ле́та', 'воды': 'воды́', 'города': 'го́рода', 'письма': 'письма́', 'окна': 'окна́', 'слова': 'сло́ва', 'места': 'ме́ста', 'дела': 'де́ла', 'моря': 'мо́ря', 'поля': 'по́ля',
        'цены': 'це́ны', 'реки': 'реки́', 'горы': 'го́ры', 'руки': 'ру́ки', 'ноги': 'но́ги', 'семьи': 'семьи́', 'сестры': 'сестры́', 'жены': 'жены́', 'войны': 'войны́', 'зимы': 'зимы́', 'весны': 'весны́', 'стены': 'сте́ны', 'земли': 'земли́', 'игры': 'игры́', 'травы': 'тра́вы', 'головы': 'головы́',
        'учителя': 'учи́теля', 'доктора': 'до́ктора', 'поезда': 'по́езда', 'вечера': 'ве́чера', 'берега': 'бе́рега', 'леса': 'ле́са', 'острова': 'о́строва', 'номера': 'но́мера', 'адреса': 'а́дреса', 'дома': 'до́ма', 'цвета': 'цве́та', 'года': 'го́да', 'мира': 'ми́ра', 'письма': 'пи́сьма', 'дела': 'дела́', 'глаза': 'глаза́', 'места': 'места́', 'слова': 'слова́', 'окна': 'о́кна', 'страны': 'стра́ны', 'воды': 'воды́'}
LOC2 = set('''порту аэропорту берегу саду лесу мосту шкафу полу углу снегу льду носу рту лбу бою краю раю плену тылу строю ряду кругу пруду балу крыму дону быту долгу дыму поту
    соку ходу цвету шагу боку борту свету посту роду тазу пиру плоту стогу часу глазу лугу мху детсаду аду бреду виду меду мёду'''.split())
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
        worth = bool(n2) and n2[0] in INFS and n2[0] not in ('пять', 'шесть', 'девять', 'десять')
        money = MONEY.search(ctx + ' ' + ' '.join(nw)) or re.match(r'\d', n1) or n1 in ('меньше', 'больше', 'намного', 'столько', 'гораздо', 'вдвое', 'почти')
        return acc({'стоит': "сто'ит" if money or worth else "стои'т", 'стоят': "сто'ят" if money or worth else "стоя'т"}[k])
    if k in BOLSH: return bare(tok).lower()[:1] + 'о' + A + bare(tok).lower()[2:] if re.match(r'(часть|части|частью|половин)', nxt or '') else BOLSH[k]
    if k == 'среду': return acc("среду'" if re.search('окружающ|природн|городск|языков', ctx) else "сре'ду")
    v = loc2(tok, prev)
    if v: return v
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
def stress(text, where='', before='', quiet=False, after=''):
    text = acc(text)
    def fix(m):
        tok = m.group(0)
        if nvow(tok) < 2 or A in tok or 'ё' in tok.lower(): return tok
        if text[max(0, m.start() - 1):m.start()] == '-' and (m.start() < 2 or not text[m.start() - 2].isalpha()): return tok      # an ending quoted on its own: -ывать, -ую
        if len(tok) <= 4 and (text[max(0, m.start() - 1):m.start()] == '-' or text[m.end():m.end() + 1] == '-') and key(tok) in ('то', 'нибудь', 'либо', 'кое', 'таки', 'по'): return tok
        k = key(tok); fx = FIXED.get(tok.lower())
        if fx: return fx[0].upper() + fx[1:] if tok[0].isupper() else fx
        raw = (before + ' ' + text[:m.start()]); sent = re.split(r'[.!?…]\s', raw)[-1]
        pw = re.findall('[а-яёА-ЯЁ' + A + r'\d]+', sent); nw = re.findall('[а-яёА-ЯЁ' + A + r'\d]+', re.split(r'[.!?…]', text[m.end():] + ' ' + after)[0])
        v = loc2(tok, bare(pw[-1]).lower() if pw else '')
        if v: HOMO.append((k, v, where, bare(sent[-40:] + tok + text[m.end():m.end() + 30]))); return tok[0] + v[1:]
        cand = own.get(k) or {x for x in FORMS.get(k, ()) if A in x or 'ё' in x}
        if k.endswith(('ите', 'итесь')) or k in ('полка', 'полки', 'полку', 'полке', 'полками', 'полках'): cand = set(cand) | {x for x in FORMS.get(k, ()) if A in x or 'ё' in x}
        cand = {x for x in cand if len(bare(x)) == len(tok)}
        if not cand and k in EXTRA_STRESS and len(EXTRA_STRESS[k].replace(A, '')) == len(tok):
            v = EXTRA_STRESS[k]; return ''.join((c.upper() if tok[i - v[:i].count(A)].isupper() else c) if c != A else A for i, c in enumerate(v))
        if not cand:
            pre = text[:m.start()].rstrip(' «"(—–-\u00a0')
            proper = tok[0].isupper() and pre != '' and pre[-1] not in '.!?:\n'      # a capital in mid-sentence: somebody's name or a place
            if k not in FORMS and not is_name(tok) and not proper and not comparative_like(k) and not course_like(k) and not participle_like(k) and not (k.startswith('не') and k[2:] in FORMS) and not quiet: unknown.append((tok, where))
            return tok
        one = {x for x in cand if x.count(A) <= 1}; cand = one or cand
        if len(cand) > 1 and is_name(tok) and (pw or not is_verb(tok)): return tok      # a name in mid-sentence stays unmarked; «Заходите» opening a sentence is a verb
        if len(cand) > 1:
            tail = re.split(r'[.?…]', text[m.end():] + ' ' + after)[0]
            pv = bare(pw[-1]).lower() if pw else ''; hy = re.search(r'(из-за|из-под)\s*$', bare(sent).lower()); pv = hy.group(1) if hy else pv
            v = by_context(tok, cand, pv, bare(' '.join(nw[:3])).lower() + (' !' if '!' in tail else ''), bare(' '.join(pw[-6:])).lower() + (' ,' if raw.rstrip().endswith((',', '—', '–', ':')) else ''))
            if not v or key(v) != k: ambiguous.append((tok, sorted(cand), where)); return tok
            HOMO.append((k, v, where, bare(sent[-40:] + tok + text[m.end():m.end() + 30])))
            cand = {v}
        v = next(iter(cand)); res = ''; j = 0
        for ch in v:
            if ch == A: res += A
            else:
                o = tok[j]; j += 1; res += ('Ё' if o.isupper() else 'ё') if ch == 'ё' and o.lower() in 'её' else o
        return res
    return re.sub('[а-яёА-ЯЁ' + A + ']+', fix, text)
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
form2lem = {}
for t in ('nouns', 'adjectives', 'verbs'):
    for lk, rows in LEM[t].items():
        for r in rows:
            for s in (NSLOT if t == 'nouns' else ASLOT if t == 'adjectives' else VSLOT):
                for x in variants(r.get(s)): form2lem.setdefault(key(x), set()).add(lk)
            form2lem.setdefault(lk, set()).add(lk)
for lk, f in MAN.items():
    if f:
        for v in f.values():
            for x in v: form2lem.setdefault(key(x), set()).add(lk)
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
# glosses for tap-to-translate: the course's own English first, then OpenRussian's
course_en = {}
for n in LES:
    for sec in ('vocab', 'extra'):
        for r in course[sec].get(str(n), []):
            ws = re.findall(WORD, re.sub(r'\([^)]*\)', ' ', r[0]))
            if len(ws) == 1: course_en.setdefault(key(r[4]['l']) if len(r) > 4 and r[4].get('l') else key(ws[0]), r[1])
for inf, v in course['verbs'].items(): course_en.setdefault(key(inf), v['en'])
or_en = {}
for t in ('others', 'nouns', 'verbs', 'adjectives'):
    for lk, rows in LEM[t].items():
        for r in rows:
            e = (r.get('translations_en') or '').strip()
            if e and lk not in or_en: or_en[lk] = '; '.join(x.strip() for x in re.split(r'[;]', e)[:2])[:70]
def gloss(tok):
    k = key(tok); cands = [k] + sorted(form2lem.get(k, ()), key=lambda l: (l not in course_en, l != k, l))      # the last key keeps two builds alike
    for l in cands:
        if l in course_en: return (l if l != k else '', course_en[l])
    for l in cands:
        if l in or_en: return (l if l != k else '', or_en[l])
    return None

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
                    mine.sort(key=lambda s: (s.split('_')[1] == 'pl') != (num == 'pl'))
                    g = mine[0].split('_')[1]; v = f.get(f'decl_{g}_{c}') or []
                    if c == 'acc' and len(v) > 1:      # an animate object takes the genitive form, anything else the nominative
                        tgt = form_at(info[head][1], f'{num}_acc'); gen = form_at(info[head][1], f'{num}_gen'); gf = form_at(f, f'decl_{g}_gen')
                        v = [x for x in v if (key(x) == key(gf)) == (tgt is not None and gen is not None and key(tgt) == key(gen))] or v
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
    swap = {'presfut_sg1': 'presfut_pl1', 'presfut_sg2': 'presfut_pl2', 'presfut_sg3': 'presfut_pl3', 'presfut_pl1': 'presfut_sg1', 'presfut_pl2': 'presfut_sg2', 'presfut_pl3': 'presfut_sg3', 'past_m': 'past_pl', 'past_f': 'past_pl', 'past_n': 'past_pl', 'past_pl': 'past_m', 'imperative_sg': 'inf', 'imperative_pl': 'inf', 'inf': 'presfut_sg3'}.get(s)
    if swap:
        for j, (l, ee) in enumerate(es):
            if ee:
                x = form_at(ee[0][1], swap)
                if x and key(x) != key(word) and key(x) not in [key(o) for o in out]: out.append(x)
    return (out, stressed)
mono = lambda t: re.sub('[а-яёА-ЯЁ' + A + ']+', lambda m: m.group(0).replace(A, '') if nvow(m.group(0)) < 2 else m.group(0), t)      # a one-syllable word needs no stress mark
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
                else: tags.append([p[0], p[1], re.sub(r'\{([^}]+)\}', lambda m: stress(m.group(1), where), p[2])]); cur = len(tags) - 1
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
            if given is not None: wrong = given; stats['given'] += 1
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
            wrong = [mono(stress(cap_like(w, ans), where, quiet=True)) for w in wrong]      # a wrong choice may be a form that does not exist; a_out = mono(a_out)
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
                if c in ROLE and l[1:2] == ' ': ch[ROLE[c]] = rest
                elif c in d: d[c].append(rest)
                else: bad(where, 'unexpected line: ' + l[:40])
            if not d['='] or len(d['?']) != 1 or None in ch or not d['!']: bad(where, 'needs =, one ?, the four answers + ~ - x, and !'); continue
            ru = m.group(2); fk = key(bare(ru))
            if fk in seen_sent: bad(where, 'the same text as ' + seen_sent[fk]); continue
            seen_sent[fk] = where; note_oov(n, ru, where)
            items.append([ident(ru, used), TYPES.index(m.group(1)), stress(ru, where), ' '.join(d['=']), d['?'][0], ch, ' '.join(d['!'])]); stats['q'] += 1
    return {'n': n, 'items': items}
SPLIT = re.compile(r'(?<=[.!?…])["»)]*\s+(?=[«"(—–-]*\s*[А-ЯЁA-Z0-9])')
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
                    a, _, w = l[2:].partition('//'); qs[-1]['c'][ROLE[k]] = [a.strip(), w.strip()]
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
            g = {}; toks = re.findall(WORD, bare(h[0] + ' ' + text))
            for a, b in gl.items():      # the author's glosses reach every form of the word they name
                ak = key(bare(a)); label = lambda k: (bare(a) + ': ' if k != ak else '') + b
                if ' ' in a:
                    got = 0
                    ws = re.findall(WORD, bare(a)); ws = [w for w in ws if key(w) not in FUNCW and len(key(w)) > 2] or ws      # «выход на посадку» must not gloss every «на»
                    for w in ws:      # each word of a phrase, in whatever case the passage has it
                        wl = form2lem.get(key(w), set()) | {key(w)}
                        for t in toks:
                            if key(t) == key(w) or (len(key(w)) > 2 and form2lem.get(key(t), set()) & wl): g[key(t)] = bare(a) + ': ' + b; got += 1
                    if not got: bad(where, 'gloss for words that are not in the passage: ' + a)
                    continue
                if '-' in a and ' ' not in a:      # зачем-то, по-прежнему: the text is cut at the hyphen, so the longest part carries the gloss
                    part = key(max(bare(a).split('-'), key=len)); hit = {key(t) for t in toks if key(t) == part}
                    if not hit: bad(where, 'gloss for a word that is not in the passage: ' + a)
                    for k in hit: g[k] = bare(a) + ': ' + b
                    continue
                hit = {key(t) for t in toks if key(t) == ak or ak in form2lem.get(key(t), ())}
                if not hit:      # a word the tables do not know: the same stem will do
                    nosya = lambda x: x[:-2] if x.endswith(('ся', 'сь')) else x
                    sa = nosya(ak)
                    def same_stem(t):
                        st = nosya(key(t)); cp = 0
                        while cp < min(len(sa), len(st)) and sa[cp] == st[cp]: cp += 1
                        return len(sa) >= 5 and cp >= max(4, len(sa) - 2) and abs(len(sa) - len(st)) <= 3
                    hit = {key(t) for t in toks if same_stem(t)}
                if not hit: bad(where, 'gloss for a word that is not in the passage: ' + a)
                for k in hit: g[k] = label(k)
            for tok in toks:
                k = key(tok)
                if k in g or len(k) < 2 or (is_name(tok) and k not in course_en): continue
                r = gloss(tok)
                if r: g[k] = (r[0] + ': ' if r[0] else '') + r[1]
            items.append({'id': ident(h[0] + text, used), 't': stress(h[0], where), 'g': h[1], 'te': h[2], 'ru': paras, 'en': en, 'gl': dict(sorted(g.items())), 'q': qout}); stats['p'] += 1; stats[kind + 'n'] = stats.get(kind + 'n', 0) + 1
            if kind == 'e': items[-1]['lv'] = EXLV[h[3]]
    if kind == 'e': items.sort(key=lambda it: list(EXLV.values()).index(it['lv']))      # an exam climbs
    return {'n': n, 'items': items}

groups = {}
for path in sorted(glob.glob(SRC + '/*.txt')):
    name = os.path.basename(path)
    if not re.match(r'(?:[sqp]x?\d+p?|lx\d+p?|e\d+)[a-z]*\.txt$', name): print('skipped', name); continue
    groups.setdefault(lesson_of(name), []).append(path)
index = {'v': 1, 's': {}, 'q': {}, 'p': {}, 'l': {}, 'e': {}}
keep = set()
for (kind, n), files in sorted(groups.items(), key=lambda x: (x[0][0], str(x[0][1]).zfill(4))):
    data = build_sentences(n, files) if kind == 's' else build_quick(n, files) if kind == 'q' else build_passages(n, files, kind)
    if not data['items']: continue
    fn = f'{kind}{n}.json'; keep.add(fn)
    json.dump(data, io.open(f'{OUT}/{fn}', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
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

print(f"sentences {stats['s']} (choices: {stats['auto']} from tables, {stats['given']} written, {stats['typed_only']} typed only; {stats['unverified']} answers not checked against a table)"
      f" | quick reads {stats['q']} | passages {stats['p']} with {stats['pq']} questions (to read {stats.get('pn', 0)}, to hear {stats.get('ln', 0)}, in exam forms {stats.get('en', 0)}) | unknown words {len(unknown)}, ambiguous stress {len(ambiguous)} | problems {len(problems)}")
# a stress mark typed by hand must never reach the reader as an apostrophe
import glob as _glob
for _f in sorted(_glob.glob(os.path.join(OUT, '*.json'))):
    _n = len(re.findall(r"[а-яё]'[а-яё ,.!?»]", io.open(_f, encoding='utf-8').read(), re.I))
    if _n: problems.append(f'{os.path.basename(_f)}: {_n} stress apostrophe(s) left in the text, in a place the builder does not mark stress (an explanation or an answer choice)')
for p in problems: print('  PROBLEM', p)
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
    seen = set()
    for t, w in unknown:
        if (t, w) not in seen: seen.add((t, w)); print('  unknown  ', t, w)
    amb = {}
    for t, c, w in ambiguous: amb.setdefault(t.lower(), [c, 0, w])[1] += 1
    for t, (c, k, w) in sorted(amb.items(), key=lambda x: -x[1][1])[:60]: print('  ambiguous', t, c, k, 'e.g.', w)
    for n in sorted(oov):
        tot = sum(len(v) for v in oov[n].values()); print(f'  lesson {n}: {len(oov[n])} words outside the vocabulary so far ({tot} uses):', ', '.join(f'{l}×{len(v)}' for l, v in sorted(oov[n].items(), key=lambda x: -len(x[1]))[:80]))
sys.exit(1 if problems else 0)
