"""Build data/course.json and data/dict.json for the app.

Inputs (not in the repo):  vocab_raw3.json (from extract3.py), cards_v1.json (the first hand-checked deck),
                           openrussian/*.csv (OpenRussian.org dictionary, CC BY-SA 4.0)
In the repo:               tools/content/news.txt (the optional news words, written for this app)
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
    for i,r in enumerate(rows):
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
        if ents and (ru or en):
            # Keep wrapped lines, including those crossing a PDF page.
            ents[-1].setdefault('sources',[]).append([r.get('b'),r.get('p'),r.get('y'),i+1])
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
# Glosses put right: alternatives written out in full (the answer checker reads ',' and ';' as «or»), the everyday word first,
# and a hint where two words of the course would otherwise have the same English («floor»: пол or эта́ж). Card ids do not depend on it.
EN_FIX.update({
 (2, key('ваш, ва́ша, ва́ше')): 'your, yours (formal or plural)', (2, key('твой, твоя́, твоё')): 'your, yours (informal)',
 (3, key('ва́ши (pl.)')): 'your, yours (formal or plural; with a plural noun)', (3, key('твои́ (pl.)')): 'your, yours (informal; with a plural noun)',
 (3, key('мои́ (pl.)')): 'my, mine (with a plural noun)', (3, key('на́ши (pl.)')): 'our, ours (with a plural noun)',
 (3, key('его́')): 'his, its (possessive)', (3, key('её')): 'her, hers (possessive)', (3, key('их (pl.)')): 'their, theirs (possessive)',
 (7, key('его́')): 'him, it (Acc. of он, оно)', (7, key('её')): 'her (Acc. of она)', (7, key('их')): 'them (Acc. of они)',
 (7, key('вас')): 'you (Acc. of вы)', (7, key('тебя́')): 'you (Acc. of ты)',
 (2, key('рядово́й')): 'private (military rank)', (105, key('ча́стный')): 'private (not state-owned)',
 (5, key('росси́йский, -ая, -ое, -ие')): 'Russian (of the state, of Russia)', (5, key('ру́сский, -ая, -ое, -ие')): 'Russian (language, people, culture)',
 (9, key('тру́дно')): '(it is) hard, difficult', (9, key('легко́')): '(it is) easy; easily', (4, key('письмо́ (pl. пи́сьма)')): 'letter (mail)',
 (3, key('Пожа́луйста.')): "Please; You're welcome", (3, key('по́чта')): 'post office; mail', (3, key('До свида́ния.')): 'Goodbye.',
 (3, key('преподава́тель (m.)')): 'teacher, instructor (college; male)', (3, key('преподава́тельница')): 'teacher, instructor (college; female)',
 (3, key('учи́тель (m, pl. учителя́)')): 'teacher (school; male)', (3, key('учи́тельница')): 'teacher (school; female)',
 (4, key('госпожа́')): 'Mrs., Ms.', (4, key('де́вушка')): 'young woman, girl; girlfriend; miss', (4, key('то́же')): 'too, also',
 (4, key('Познако́мьтесь, пожа́луйста.')): 'Let me introduce you.; Please meet…', (4, key('Прости́те!')): 'Excuse me!; Pardon me!; Sorry!; Forgive me!',
 (5, key('де́вочка')): 'girl (child)', (5, key('ма́льчик')): 'boy', (5, key('дива́н')): 'couch, sofa', (5, key('Норма́льно.')): 'OK; fine',
 (6, key('днём')): 'in the afternoon, during the day', (6, key('все')): 'everybody, everyone, all', (6, key('поликли́ника')): 'outpatient clinic, clinic',
 (6, key('дере́вня')): 'countryside, country; village; rural area', (6, key('(Э́то) пра́вда.')): "true; it's true; that's true",
 (6, key('(Э́то) пра́вильно.')): "correct; right; that's right; that's correct",
 (8, key('ра́зный (usually pl.)')): 'different, various', (8, key('пиджа́к')): 'suit jacket, sport coat, jacket', (8, key('футбо́лка')): 'T-shirt',
 (8, key('мла́дший брат / мла́дшая сестра́')): 'younger brother; younger sister', (8, key('ста́рший брат / ста́ршая сестра́')): 'older brother; older sister',
 (9, key('мно́го')): 'a lot, much, many', (9, key('ма́ло')): 'little, few, not enough', (9, key('нельзя́')): 'not allowed, not permitted; one may not, one cannot',
 (9, key('отвеча́ть на вопро́с')): 'to answer a question', (9, key('вое́нный')): 'military; serviceman',
 (9, key('англича́нин')): 'Englishman', (9, key('англича́нка')): 'Englishwoman', (9, key('англича́не')): 'the English, Englishmen',
 (9, key('испа́нец')): 'Spaniard (male)', (9, key('испа́нка')): 'Spaniard (female), Spanish woman', (9, key('испа́нцы')): 'Spaniards, the Spanish',
 (9, key('францу́з')): 'Frenchman', (9, key('францу́женка')): 'Frenchwoman', (9, key('францу́зы')): 'the French, Frenchmen',
 (9, key('не́мец')): 'German (male)', (9, key('не́мка')): 'German (female), German woman', (9, key('не́мцы')): 'Germans', (9, key('ру́сские')): 'Russians, Russian people',
 (9, key('россия́не')): 'citizens of the Russian Federation, Russians', (9, key('россия́нин')): 'citizen of the Russian Federation (male)', (9, key('россия́нка')): 'citizen of the Russian Federation (female)',
 (11, key('у вас есть')): 'you have (formal or plural)', (11, key('у тебя́ есть')): 'you have (informal)',
 (11, key('у него́ есть')): 'he has, it has', (11, key('у неё есть')): 'she has, it has', (11, key('есть')): 'there is, there are',
 (11, key('ни…, ни…')): 'neither… nor… (after a negative: either… or…)', (11, key('пло́щадь (f.)')): '(city) square; area',
 (12, key('кварта́л')): '(city) block', (12, key('пол')): 'floor (of a room)', (12, key('Неуже́ли… ?')): 'Really? (surprise)', (12, key('Ра́зве… ?')): 'Really? (doubt)',
 (13, key('бассе́йн')): 'swimming pool, pool', (13, key('жа́ркий')): 'hot (weather, day)', (13, key('ло́дка')): 'boat (rowboat, canoe, motorboat)',
 (13, key('пла́вать / плыть')): 'to swim; to float; to sail, to go (of a vessel)',
 (14, key('де́лать / сде́лать')): 'to do, to make; to complete', (14, key('эта́ж')): 'floor, story (of a building)',
 (16, key('грузови́к')): 'truck', (16, key('закрыва́ть / закры́ть + Acc.')): 'to close, to shut (down) (smth.)', (16, key('закрыва́ться / закры́ться')): 'to close, to be closed (intrans.)',
 (16, key('начина́ть / нача́ть + Acc.')): 'to begin, to start (smth.)', (16, key('начина́ться / нача́ться')): 'to begin, to start (intrans.)',
 (16, key('све́тлый')): 'light (bright, light-colored)', (16, key('слу́жба')): 'service (military, civil)', (16, key('из + Gen.')): 'from (inside), out of',
 (17, key('горя́чий')): 'hot (to the touch: food, water)',
 (18, key('когда́-нибудь')): 'ever; sometime, someday', (18, key('Ско́лько сто́ит… ? / Ско́лько сто́ят…?')): 'How much does it cost?; How much do they cost?',
 (19, key('о́коло + Gen.')): 'near, by; about, approximately', (19, key('от + Gen.')): 'from (a person; away from)', (19, key('с + Gen.')): 'from (a surface, an event); off; since',
 (21, key('высо́кого ро́ста')): 'tall', (21, key('ни́зкого ро́ста')): 'short (in height)', (21, key('ни́зкий')): 'low; short', (21, key('симпати́чный')): 'nice-looking, attractive; cute; likable',
 (21, key('вспомина́ть / вспо́мнить')): 'to recall, to remember', (21, key('изве́стный')): 'famous, well-known', (21, key('седо́й')): 'gray(-haired), gray',
 (21, key('ры́жий')): 'red(-haired), redhead, ginger', (21, key('те́ло')): 'body', (21, key('сму́глая ко́жа')): 'dark (olive) skin', (21, key('кашта́новые во́лосы')): 'chestnut-brown hair, auburn hair',
 (22, key('за́мужем (за + Instr.)')): 'married (of a woman) (to)', (22, key('жена́т (на + Prep.)')): 'married (of a man) (to)', (22, key('жена́ты')): 'married (of a couple)',
 (22, key('жени́х')): 'fiancé, fiance; groom', (22, key('неве́ста')): 'fiancée, fiancee; bride', (22, key('жени́ться / пожени́ться (pl. only)')): 'to get married (of a couple)',
 (23, key('но́вость (f.)')): 'news, piece of news', (23, key('трениро́вка')): 'practice, workout, training', (23, key('раз в (+ Acc.)')): 'once a (day, week), once per',
 (23, key('кача́ть мы́шцы / накача́ть мы́шцы')): 'to lift weights, to pump iron; to build muscles', (23, key('кача́ться')): 'to lift weights, to work out (with weights)',
 (24, key('Вам (тебе́) та́кже.')): 'Same to you!; You too! (answering a wish)', (24, key('Вас (тебя́) та́кже!')): 'Same to you!; You too! (answering congratulations)',
 (24, key('ве́шать / пове́сить (+ Acc.)')): 'to hang (smth.), to put (smth.) up (on a wall, etc.)', (24, key('класть / положи́ть (+ Acc.)')): 'to lay (smth.), to put (smth.)',
 (24, key('жела́ть / пожела́ть (+ Dat. + Gen.)')): 'to wish (smb. smth.)', (24, key('блин (pl. блины́)')): 'pancake, crepe, crêpe, blin',
 (24, key('пиро́жное (pl. пиро́жные)')): 'pastry, small cake, cream-filled pastry', (24, key('пирожо́к (pl. пирожки́)')): 'small pie, pirozhok (a bun with a sweet or savory filling)',
 (24, key('колбаса́')): 'sausage (smoked); bologna', (24, key('на заку́ску')): 'as an appetizer', (24, key('знако́миться с / познако́миться с (+ Instr.)')): 'to get acquainted (with), to meet (for the first time)',
 (24, key('что́бы')): 'in order to, so that',
 (26, key('похо́д')): 'hike, trek; camping trip; outing', (26, key('о́бщий')): 'common, shared; general', (26, key('зря')): 'in vain, for nothing; [you] shouldn’t (have)',
 (26, key('появля́ться / появи́ться')): 'to appear, to show up; (у + Gen.) to come to have',
 (27, key('дома́шнее живо́тное')): 'pet; domestic animal', (27, key('Dat. + хвата́ет + Gen.')): 'is enough, suffices', (27, key('посёлок')): 'settlement, village', (27, key('село́ (pl. сёла)')): 'village',
 (28, key('внедоро́жник')): 'SUV, off-road vehicle', (28, key('кроссо́вер')): 'crossover (SUV)', (28, key('свет')): 'light (noun)', (28, key('сади́ться / сесть')): 'to sit (down); to get in (a car)',
 (29, key('холоди́льник')): 'refrigerator, fridge', (29, key('кре́сло')): 'armchair, recliner', (29, key('пол')): 'floor (of a room)',
 (29, key('квадра́т')): 'square (shape)', (29, key('квадра́тный')): 'square (adj.)', (29, key('сдава́ть экза́мен / сдать экза́мен')): 'to take an exam / to pass an exam',
 (30, key('органи́зм')): 'organism, body (as a living system)', (30, key('отравля́ться / отрави́ться (+ Inst.)')): 'to get food poisoning; to be poisoned (by)',
 (30, key('вызыва́ть / вы́звать')): 'to call (for), to summon', (30, key('спра́вка')): 'certificate, official note', (30, key('больни́чный лист')): "sick-leave certificate, doctor's note",
 (30, key('Спаси́бо, ничего́.')): 'Thank you, I feel OK.',
 (32, key('вести́ / повести́ (unidirectional)')): 'to lead (on foot), in one direction', (32, key('води́ть / поводи́ть (multidirectional)')): 'to lead (on foot), around or there and back',
 (32, key('нести́ / понести́ (unidirectional)')): "to carry (on one's person), in one direction", (32, key('носи́ть / поноси́ть (multidirectional)')): "to carry (on one's person), around or there and back",
 (32, key('везти́ / повезти́ (unidirectional)')): 'to transport (by vehicle), in one direction', (32, key('вози́ть / повози́ть (multidirectional)')): 'to transport (by vehicle), around or there and back',
 (32, key('вести́ бой')): 'to fight a battle, to wage a battle', (32, key('вести́ ого́нь (по + Dat.)')): 'to fire (on), to lay down fire (on)',
 (33, key('брать / взять на себя́ отве́тственность')): 'to claim responsibility, to take responsibility', (33, key('пострада́ть perf. only')): 'to be affected, to be injured',
 (33, key('сотру́дники правоохрани́тельных о́рганов')): 'law enforcement officers, law enforcement personnel', (33, key('госуда́рственный')): 'state (adj.), government, national',
 (33, key('поги́бший')): 'killed, dead (in an accident, attack, war); fatality',
 (35, key('обслу́живание')): '(customer) service', (35, key('перелёт')): 'flight (the trip from A to B)', (35, key('полёт')): 'flight (flying, time in the air)', (35, key('рейс')): 'flight (scheduled service, flight number)',
 (37, key('сход лави́ны')): 'avalanche (coming down)', (37, key('населённый пункт')): 'populated place, locality (city, town, etc.)',
 (37, key('по предвари́тельным оце́нкам / да́нным')): 'according to preliminary estimates, according to preliminary data', (37, key('па́водок (Gen. па́водка)')): 'flood, high water (from snowmelt or heavy rain)',
 (37, key('МЧС (Министе́рство по чрезвыча́йным ситуа́циям)')): 'Ministry of Emergency Situations', (37, key('уще́рб')): 'damage, loss (to property, the economy)', (37, key('ЧП (чрезвыча́йное происше́ствие)')): 'emergency, incident (abbrev.)',
 (38, key('обвиня́емый (в + Prep.)')): 'the accused, defendant', (38, key('объяви́ть (+ Acc) в ро́зыск')): 'to launch a manhunt (for), to put on the wanted list',
 (38, key('операти́вно-розыскны́е мероприя́тия')): 'investigative operations, law enforcement operations', (38, key('статья́')): 'article; section (of a law)',
 (38, key('статья́ уголо́вного ко́декса (УК)')): 'section of the Criminal Code, article of the Criminal Code', (38, key('уголо́вный ро́зыск')): 'criminal investigation department',
 (38, key('соверша́ть / соверши́ть')): 'to commit (a crime); to accomplish', (38, key('свиде́тель (m.)')): 'witness (also in court); bystander', (38, key('срок')): 'term, period; prison term; deadline',
 (38, key('злоумы́шленник')): 'perpetrator, culprit (police and news word)', (38, key('сле́дствие')): 'investigation (pre-trial stage; the investigators)',
 (101, key('де́тский дом')): "orphanage (children's home)", (101, key('сиро́тское учрежде́ние')): 'institution for orphans (official term)', (101, key('прию́т')): 'shelter; orphanage',
 (101, key('интерна́т')): 'boarding school (for children with special needs or without parental care); residential care home', (101, key('мне́ние')): 'opinion, judgment, belief',
 (101, key('ни́щий')): 'destitute, poor; (noun) beggar', (101, key('прожи́точный ми́нимум')): 'subsistence minimum, poverty line', (101, key('с одно́й стороны́… / с друго́й стороны́')): 'on the one hand…, on the other hand…',
 (101, key('со стороны́ (+ Gen.)')): 'on the part of, from, by',
 (102, key('гражда́нский брак')): 'civil marriage, common-law marriage; domestic partnership, cohabitation', (102, key('декре́т')): 'maternity leave (colloq.); decree', (102, key('молодожёны')): 'newlyweds',
 (102, key('обма́нывать / обману́ть')): 'to deceive, to tell lies; to trick, to fool', (102, key('по́шлина')): '(state) fee; customs duty, tariff',
 (103, key('водоём')): 'body of water; reservoir, basin', (103, key('дно')): 'bottom (of the sea, a lake, a river); seabed, riverbed', (103, key('запа́с')): 'supply, stock, reserve; capacity',
 (103, key('не́дра (pl. only)')): "the earth's interior, subsoil; depths of the Earth", (103, key('положе́ние')): 'position, location; situation; geographic location',
 (103, key('протяжённость')): 'length, extent', (103, key('уме́ренный')): 'moderate, mild; temperate (climate)', (103, key('пре́сный')): 'fresh (of water: not salty); bland',
 (105, key('госуда́рственный переворо́т')): "coup d'état, coup", (105, key('иму́щество (singular only)')): 'property, assets, estate', (105, key('ла́герь')): 'camp; (political) bloc',
 (105, key('образова́ние (singular only)')): 'education; formation (of), entity',
 (106, key('о́пыт')): 'experiment; experience', (106, key('рентге́н (singular only)')): 'X-ray', (106, key('соверше́нствовать / усоверше́нствовать')): 'to improve, to perfect, to refine',
 (107, key('взла́мывать / взлома́ть')): 'to break into; to hack', (107, key('долг')): 'duty; debt', (107, key('пого́н(ы) (mostly plural)')): 'shoulder boards, epaulets',
 (107, key('сле́жка')): 'tailing, shadowing, surveillance', (107, key('по су́ти')): 'in essence, essentially; at bottom',
 (108, key('душе́вный')): 'emotional, mental; warm, heartfelt; inner', (108, key('пейза́ж')): 'landscape (view or painting)', (108, key('режиссёр')): 'director (film, stage)',
 (109, key('до́ля')): 'share, portion, fraction', (109, key('за счёт')): 'at the expense of; by means of, thanks to; funded by', (109, key('креди́т')): '(bank) loan, credit',
 (109, key('заём (Gen. за́йма)')): 'loan (formal), borrowing; borrowed money', (109, key('поставля́ть / поста́вить')): 'to supply, to deliver',
 (2, key('ВКС')): 'Aerospace Forces', (8, key('продаве́ц (pl. продавцы́)')): 'salesperson, shop assistant', (9, key('ка́ждый')): 'each, every', (12, key('удо́бно')): 'conveniently; (it is) convenient',
 (17, key('поле́зный')): 'healthy, good for you; useful',
 (21, key('во́лосы')): 'hair', (28, key('во вре́мя')): 'during', (26, key('заставля́ть / заста́вить')): 'to force, to make (smb.) do smth.',
 # lesson 26 lists each form of the «Dat. + ну́жен + Nom.» construction as a row: the gloss says which noun each form goes with, and the
 # two хо́чется (хоте́лось) rows have glosses that share no word, so their cards keep the label that tells them apart (session.js twins)
 (26, key('Dat. + необходи́м + Nom.')): 'necessary, essential (with a masculine noun)', (26, key('Dat. + необходи́ма + Nom.')): 'necessary, essential (with a feminine noun)',
 (26, key('Dat. + необходи́мо + Nom.')): 'necessary, essential (with a neuter noun; also + Inf.)', (26, key('Dat. + необходи́мы + Nom.')): 'necessary, essential (with a plural noun)',
 (26, key('Dat. + ну́жен + Nom.')): 'needed, necessary (with a masculine noun)', (26, key('Dat. + нужна́+ Nom.')): 'needed, necessary (with a feminine noun)',
 (26, key('Dat. + ну́жно + Nom.')): 'needed, necessary (with a neuter noun; also + Inf.)', (26, key('Dat. + нужны́ + Nom.')): 'needed, necessary (with a plural noun)',
 (26, key('Dat. + хо́чется + Inf.')): 'to feel like (doing smth.)', (26, key('Dat. + хо́чется + Gen.')): 'to want, to crave (smth.)',
 (26, key('Dat. + хоте́лось + Inf.')): 'felt like (doing smth.)', (26, key('Dat. + хоте́лось + Gen.')): 'wanted, craved (smth.)',
})
ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split()
def num_words(n):
    if n < 20: return ONES[n]
    if n < 100: return TENS[n // 10 - 2] + ('-' + ONES[n % 10] if n % 10 else '')
    if n < 1000: return ONES[n // 100] + ' hundred' + (' ' + num_words(n % 100) if n % 100 else '')
    return num_words(n // 1000) + ' thousand' + (' ' + num_words(n % 1000) if n % 1000 else '')
ORD = {'one': 'first', 'two': 'second', 'three': 'third', 'five': 'fifth', 'eight': 'eighth', 'nine': 'ninth', 'twelve': 'twelfth'}
def ord_words(n):
    w = num_words(n); m = re.search(r'[a-z]+$', w); last = m.group(0)
    return w[:m.start()] + (ORD.get(last) or (last[:-1] + 'ieth' if last.endswith('y') else last + 'th'))
def en_number(en):
    """A numeral glossed only in digits («80», «80th») is glossed in words too, so «eighty» is an answer."""
    m = re.fullmatch(r'(\d+)(st|nd|rd|th)?', en.strip())
    if not m or int(m.group(1)) > 9999: return en
    n = int(m.group(1)); return (ord_words(n) if m.group(2) else num_words(n)) + ', ' + en.strip()
EN_FIX.update({      # (lead, round two) c-vocab-d#6: the aspect pair reads «be sick / get sick»
 (30, key('боле́ть / заболе́ть (+ Inst.)')): 'to be sick (ill) / to get sick (ill)',
})
HEAD_FIX = {'погоны': 'пого́н'}      # (lead, round two) c-vocab-f#5
EN_USED = set()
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
    mine = {}
    for entry in entries(raw[str(n)]['vocab']):
        mine.setdefault(key(entry['ru']), []).append(entry)
    out = []
    for ru, en in old['v'][str(n)]:
        ru = ru.replace('ё' + A, 'ё').replace('Ё' + A, 'Ё'); en = en_clean(en)
        candidates = mine.get(key(ru), [])
        m = candidates[-1] if candidates else None
        # Similar spellings or a repeated headword cannot establish a page
        # on their own. Preserve the historical cleanup choice independently.
        matches = candidates if len(candidates)==1 else [
            e for e in candidates if e['ru']==ru and e['en']==en]
        source = matches[0] if len(matches)==1 else None
        if m:
            if ', -' in ru or key(ru) in (key('Не́ за что!'), key('Та́к себе.'), key('Извини́(те)!'), key('Посмотри́(те)!'), key('Я рад(а) вас ви́деть!')): ru = m['ru']
            if key(ru) in (key('сапоги́'), key('жени́х'), key('неве́ста')): en = m['en']
        out.append({'ru': ru, 'en': en, 'sub': m['sub'] if m else 0, 'sources': source.get('sources',[]) if source else []})
    return out
def apply_fix(n, kind, ents):
    out = []
    for e in ents:
        k = (int(n), kind, key(e['ru']))
        if k in FIX:
            for ru, en in FIX[k]: out.append({**e, 'ru':ru, 'en':en})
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
        if (int(n), key(e['ru'])) in EN_FIX: EN_USED.add((int(n), key(e['ru'])))
        e['en'] = en_number(EN_FIX.get((int(n), key(e['ru'])), re.sub(r'\s+…(?=[?,.!]|$)', '…', re.sub(r'…\s+\?', '…?', e['en']))))
    VOC[int(n)] = {'v': core, 'x': ex2}

# News words (tools/content/news.txt): the vocabulary of Russian news and DLPT passages that the course's lists lack, written for
# this app and grouped under the thematic unit each goes with. Not the textbook's: the app offers them as an optional set behind a
# switch of their own, off by default (course.json "news"; the rows are like the "come across" rows, kind 2).
KINDS = ('v', 'x', 'n')                  # official rows, "come across" rows, news rows: tagging and the noun and adjective tables take all
                                         # three; verb tables and their lessons come from the course's own lists only
NEWS_BAD, NEWS_STRESS = [], []
NEWS_P = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'content', 'news.txt')
for n in VOC: VOC[n]['n'] = []
if os.path.exists(NEWS_P):
    cur = None
    for ln, line in enumerate(io.open(NEWS_P, encoding='utf-8'), 1):
        line = line.strip()
        if not line or line.startswith('#'): continue
        m = re.match(r'@(\d+)\s', line)
        if m:
            cur = int(m.group(1)) if int(m.group(1)) in VOC else None
            if cur is None: NEWS_BAD.append((ln, line))
            continue
        ru, _, en = (x.strip() for x in line.partition('|'))
        if cur is None or not ru or not en: NEWS_BAD.append((ln, line)); continue
        ru = ru_clean(orlib.acc(ru))
        for tok in re.findall(r'[а-яёА-ЯЁ' + A + ']+', ru):      # every word stressed (or of one syllable, or an abbreviation), as OpenRussian has it
            if tok.isupper() and A not in tok: continue
            if orlib.nvow(tok) > 1 and A not in tok and 'ё' not in tok.lower(): NEWS_STRESS.append((ln, tok, 'no stress mark')); continue
            known = FORMS.get(orlib.key(tok))
            if known and A in tok and tok.lower() not in known: NEWS_STRESS.append((ln, tok, 'OpenRussian has ' + ', '.join(sorted(known))))
        VOC[cur]['n'].append({'ru': ru, 'en': en_clean(en), 'sub': 0})
for x in NEWS_BAD: print('news.txt: a line that is not «Russian | English» under an @unit:', x)
for x in NEWS_STRESS: print('news.txt line %d: «%s»: %s' % x)

# Entries rewritten so that the answer checker reads them («применя́ть / примени́ть для + Gen.» accepted «для» and refused «примени́ть»;
# government goes in brackets, as in the other rows), and slips in the book's notation. A card's id comes from its Russian, so each
# rewrite that changes letters records the old id as an alias (course.json "alias"): the learner's progress moves with the card.
RU_FIX = {
 (3, 'v', key('два (m. ,n.. pl.); две (f. pl.)')): 'два (m., n.); две (f.)', (3, 'v', key('учи́тель (m, pl. учителя́)')): 'учи́тель (m., pl. учителя́)',
 (4, 'v', key('слова́рь (masc., pl. словари́)')): 'слова́рь (m., pl. словари́)', (6, 'v', key('был , была́, бы́ло, бы́ли')): 'был, была́, бы́ло, бы́ли',
 (5, 'v', key('большо́й, -а́я, о́е, -и́е')): 'большо́й, -а́я, -о́е, -и́е', (5, 'v', key('тре́тий, -ья, -ье, ьи')): 'тре́тий, -ья, -ье, -ьи',
 (19, 'v', key('(я, ты, он) прав / (я, ты, она́) права́ / (мы, вы они́) пра́вы')): '(я, ты, он) прав / (я, ты, она́) права́ / (мы, вы, они́) пра́вы',
 (19, 'x', key('иска́ть - поиска́ть')): 'иска́ть / поиска́ть', (8, 'x', key('смс (эс-эм-эс)')): 'СМС (эс-эм-эс)', (22, 'x', key('родны́е (adj. n)')): 'родны́е (adj. noun)',
 (12, 'x', key('за́нят (m.) / занята́ (f.) / за́няты (pl)')): 'за́нят (m.) / занята́ (f.) / за́няты (pl.)', (13, 'x', key('за́нят (m.) / занята́ (f.) / за́няты (pl)')): 'за́нят (m.) / занята́ (f.) / за́няты (pl.)',
 (24, 'v', key('ходи́ть / идти́ в го́сти к (+ Dat.)')): 'ходи́ть – идти́ в го́сти (к + Dat.)', (24, 'v', key('поздравля́ть / поздра́вить с (+ Instr.)')): 'поздравля́ть / поздра́вить (+ Acc. с + Instr.)',
 (24, 'v', key('встреча́ться с / встре́титься с (+ Instr.)')): 'встреча́ться / встре́титься (с + Instr.)', (24, 'v', key('знако́миться с / познако́миться с (+ Instr.)')): 'знако́миться / познако́миться (с + Instr.)',
 (27, 'v', key('из-за (+ Gen.)')): 'и́з-за (+ Gen.)', (30, 'v', key('кро́вь (f.)')): 'кровь (f.)', (34, 'v', key('социа́льная сеть (со́цсе́ть)')): 'социа́льная сеть (соцсе́ть)',
 (106, 'v', key('предназнача́ться + Dat., для + Gen.')): 'предназнача́ться (+ Dat., для + Gen.)', (106, 'v', key('применя́ть / примени́ть для + Gen.')): 'применя́ть / примени́ть (для + Gen.)',
 (106, 'v', key('ска́зываться / сказа́ться на + Prep.')): 'ска́зываться / сказа́ться (на + Prep.)', (106, 'v', key('справля́ться / спра́виться с + Instr.')): 'справля́ться / спра́виться (с + Instr.)',
 (107, 'v', key('внедря́ться / внедри́ться в + Acc.; на + Acc.')): 'внедря́ться / внедри́ться (в + Acc., на + Acc.)', (107, 'v', key('наблюда́ть за + Instr.')): 'наблюда́ть (за + Instr.)',
 (107, 'v', key('проника́ть / прони́кнуть в + Acc.; на + Acc.')): 'проника́ть / прони́кнуть (в + Acc., на + Acc.)',
 (108, 'v', key('моли́ться / помоли́ться + Dat.; на / за + Acc.')): 'моли́ться / помоли́ться (+ Dat.; на / за + Acc.)',
 # the government that similar rows give, on the rows that lacked it («помога́ть (+ Dat.)», «забо́титься (о + Prep.)»)
 (22, 'v', key('помога́ть / помо́чь')): 'помога́ть / помо́чь (+ Dat.)', (22, 'v', key('звони́ть / позвони́ть')): 'звони́ть / позвони́ть (+ Dat.)',
 (22, 'v', key('дава́ть / дать')): 'дава́ть / дать (+ Dat. + Acc.)', (22, 'v', key('дари́ть / подари́ть')): 'дари́ть / подари́ть (+ Dat. + Acc.)',
 (26, 'v', key('коллекциони́ровать')): 'коллекциони́ровать (imperf. only)', (27, 'v', key('сто́лько (+ Gen. pl.)')): 'сто́лько (+ Gen.)',      # сто́лько воды́: Gen. sg. with a mass noun
 (27, 'v', key('по причи́не')): 'по причи́не (+ Gen.)', (27, 'v', key('перестава́ть / переста́ть')): 'перестава́ть / переста́ть (+ Inf.)',
 (28, 'v', key('во вре́мя')): 'во вре́мя (+ Gen.)', (29, 'v', key('запреща́ть / запрети́ть')): 'запреща́ть / запрети́ть (+ Dat.)', (30, 'v', key('дово́льный')): 'дово́льный (+ Instr.)',
 (37, 'v', key('приходи́ться / прийти́сь (+ infinitive)')): 'приходи́ться / прийти́сь (+ Dat.) [+ Inf.]',      # as «удава́ться / уда́ться (+ Dat.) [+ Inf.]»
 (101, 'v', key('на по́чве')): 'на по́чве (+ Gen.)', (101, 'v', key('среди́')): 'среди́ (+ Gen.)', (101, 'v', key('вы́ходец (pl. вы́ходцы)')): 'вы́ходец (из + Gen.; pl. вы́ходцы)',
 (101, 'v', key('удоста́ивать / удосто́ить')): 'удоста́ивать / удосто́ить (+ Acc. + Gen.)', (101, 'v', key('надзо́р (singular only)')): 'надзо́р (за + Instr.; singular only)',
 (102, 'v', key('забо́титься / позабо́титься')): 'забо́титься / позабо́титься (о + Prep.)', (102, 'v', key('вступа́ть / вступи́ть')): 'вступа́ть / вступи́ть (в + Acc.)',
 (102, 'v', key('влюбля́ться / влюби́ться')): 'влюбля́ться / влюби́ться (в + Acc.)', (102, 'v', key('посвяща́ть / посвяти́ть')): 'посвяща́ть / посвяти́ть (+ Acc. + Dat.)',
 (104, 'v', key('подверга́ть / подве́ргнуть')): 'подверга́ть / подве́ргнуть (+ Acc. + Dat.)', (104, 'v', key('дыша́ть')): 'дыша́ть (+ Instr.)',
 (107, 'v', key('го́дный (го́ден)')): 'го́дный (го́ден; к + Dat.)', (107, 'v', key('уклоне́ние')): 'уклоне́ние (от + Gen.)', (107, 'v', key('наблюде́ние')): 'наблюде́ние (за + Instr.)',
 (108, 'v', key('в ра́мках')): 'в ра́мках (+ Gen.)', (109, 'v', key('за счёт')): 'за счёт (+ Gen.)', (109, 'v', key('вкла́дывать / вложи́ть')): 'вкла́дывать / вложи́ть (в + Acc.)',
 # how the early traps are said, in the one style of «что (read [што])»: г read [в], the silent в, чн read [шн], гк read [хк]
 (2, 'v', key('Здра́вствуйте!')): 'Здра́вствуйте! (read [здра́ствуйте])', (3, 'v', key('его́')): 'его́ (read [ево́])', (3, 'v', key('Пожа́луйста.')): 'Пожа́луйста. (read [пожа́лста])',
 (5, 'v', key('сего́дня («г» is pronounced like «в»)')): 'сего́дня (read [сево́дня])', (6, 'v', key('коне́чно')): 'коне́чно (read [коне́шно])',
 (7, 'v', key('его́')): 'его́ (read [ево́])', (7, 'v', key('кого́')): 'кого́ (read [ково́])', (7, 'v', key('Всего́ хоро́шего!')): 'Всего́ хоро́шего! (read [всево́ хоро́шево])',
 (8, 'v', key('Како́го цве́та?')): 'Како́го цве́та? (read [како́во цве́та])', (9, 'v', key('лёгкий')): 'лёгкий (read [лёхкий])', (9, 'v', key('легко́')): 'легко́ (read [лехко́])',
 # plurals that change their stress, as lesson 3 onward gives them; slips of notation
 (3, 'v', key('но́мер')): 'но́мер (pl. номера́)', (7, 'v', key('язы́к')): 'язы́к (pl. языки́)', (24, 'v', key('нож (pl., ножи́)')): 'нож (pl. ножи́)', (21, 'v', key('во́лосы')): 'во́лосы (pl.)',
 # the locative that lessons 12-14 teach (в лесу́), written as the lesson 16 row «полк (Prep.: в полку́, о полке́)» has it
 (12, 'v', key('лес (pl. леса́)')): 'лес (pl. леса́; Prep.: в лесу́)', (12, 'v', key('мост')): 'мост (Prep.: на мосту́)', (12, 'v', key('сад')): 'сад (Prep.: в саду́)',
 (12, 'v', key('шкаф')): 'шкаф (Prep.: в шкафу́)', (12, 'v', key('пол')): 'пол (Prep.: на полу́)', (12, 'v', key('бе́рег (pl. берега́)')): 'бе́рег (pl. берега́; Prep.: на берегу́)',
 (12, 'v', key('порт')): 'порт (Prep.: в порту́)', (12, 'v', key('аэропо́рт')): 'аэропо́рт (Prep.: в аэропорту́)', (12, 'v', key('у́гол')): 'у́гол (Prep.: в углу́, на углу́)',
 (14, 'v', key('год')): 'год (Prep.: в году́)',
 (21, 'v', key('бе́гать / бежа́ть')): 'бе́гать – бежа́ть',      # a motion pair takes the dash, as «ходи́ть – идти́»; the slash is for aspect
 (32, 'v', key('воева́ть (impf.) с / про́тив')): 'воева́ть (imperf.; с + Instr., про́тив + Gen.)',      # the bare «воева́ть» is then an answer
 (102, 'v', key('отноше́ния (Gen: отноше́ний)')): 'отноше́ния (Gen. pl. отноше́ний)',
 (33, 'v', key('пострада́ть perf. only')): 'пострада́ть (perf. only)', (33, 'v', key('страда́ть (+ Instr.) imperf. only')): 'страда́ть (+ Instr.; imperf. only)',
}
# One notation for the labels the book writes several ways («Inst.», «sg. only», «… ?», «+Acc.», «(+ Prep)», «идти́/ пойти́»), applied to
# every row after RU_FIX. A row whose letters change keeps its learner's progress through an alias, as the RU_FIX rows do.
RU_NORM = [
 (r'\.\.\.', '…'), (r'\s*…\s*\?', '…?'), (r'\bInst\.', 'Instr.'), (r'\b(Gen|Dat|Prep|Acc|Instr|Nom)(?=[\s:)/;,]|$)', r'\1.'),
 (r'\+(?=[A-Za-z])', '+ '), (r'(?<=[а-яё' + A + r'])\+', ' +'), (r'\s*/\s*', ' / '), (r'\bsg\.? only\b|\bsing only\b', 'sing. only'),
 (r'\binf\.|\binfinitive\b', 'Inf.'), (r'\(coll\.\)', '(colloq.)'), (r'\bimpf\.', 'imperf.'),
]
def ru_norm(s):
    for p, r in RU_NORM: s = re.sub(p, r, s)
    return s
RU_FIX.update({      # (lead, round two) c-vocab-f#5: «пого́н(ы)» refused a typed «погоны»; the dash in «за́лежи – plural mostly» split into an answer
 (107, 'v', key('пого́н(ы) (mostly plural)')): 'пого́ны (sing. пого́н)', (103, 'v', key('за́лежь (залежи – plural mostly)')): 'за́лежь (pl. за́лежи)',
})
ALIAS = {}
plainr = lambda s: s.replace(A, '')
normr = lambda s: plainr(s).lower().replace('ё', 'е')
cid = lambda n, kind, ru: 'v:%d:%s' % (n, plainr(ru)) if kind == 'v' else 'x:' + normr(ru)      # as js/data.js makes card ids
RU_USED = set()
for n in VOC:
    for kind in ('v', 'x'):
        for e in VOC[n][kind]:
            new = RU_FIX.get((n, kind, key(e['ru'])))
            if new: RU_USED.add((n, kind, key(e['ru'])))
            new = ru_norm(new or e['ru'])
            if new == e['ru']: continue
            if cid(n, kind, e['ru']) != cid(n, kind, new): ALIAS[cid(n, kind, e['ru'])] = cid(n, kind, new)
            e['ru'] = new
# A row listed twice in one lesson («вид на жи́тельство», T1) stays: the Translation sentences point at words by their row number
# (W: in tools/content/tr), and the study deck already drops the exact repeat.
for k in RU_FIX:
    if k not in RU_USED: print('RU_FIX matches no entry:', k)
for k in EN_FIX:
    if k not in EN_USED: print('EN_FIX matches no entry:', k)

# ---------------------------------------------------------------- parts of speech + dictionary data
INF = re.compile(r'^[а-яё́]+(?:ть|ться|ти́?|ти́?сь|чь|чься)$')
def strip_notes(ru):
    s = re.sub(r'\([^)]*\)|\[[^\]]*\]', ' ', ru)
    s = re.sub(r'\+\s*(?:Acc|Gen|Dat|Prep|Instr?|Inst|Nom|Inf|inf|infinitive)\.?', ' ', s)
    s = re.sub(r'\b(?:Acc|Gen|Dat|Prep|Instr?|Nom)\.\s*\+', ' ', s)
    s = re.sub(r'\b(?:imperf|impf|perf)\.(?:\s*only)?', ' ', s)          # «страда́ть (+ Instr.) imperf. only»
    return re.sub(r'\s+', ' ', s).strip(' .!?…,;:-–')
PREP = r'(?:в|во|на|с|со|за|от|из|для|к|о|об|по|у|про|против|перед|между|над|под|через|без)'
PREPA = re.sub('([аеиоуыэюя])', '\\1' + A + '?', PREP)      # the same with optional stress marks («про́тив»)
_NUM = r'(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion)'
NUMW = r'(?:a |one )?' + _NUM + r'(?:[\s-]+(?:and )?' + _NUM + r')*(?:,\s*[\d\s]+)?'
def verb_split(ru, low=True):
    """The parts of a verb entry, with what follows a ';' or ',' (more government) and a trailing preposition cut off:
    'применять / применить для + Gen.' -> ['применять', 'применить']; 'внедряться / внедриться в + Acc.; на + Acc.' likewise."""
    s = re.split(r'\s*[;,]\s*', strip_notes(ru).lower() if low else strip_notes(ru))[0]
    parts = [re.sub(r'(?:\s+' + PREPA + r')+$', '', p.strip()) for p in re.split(r'\s*(?:/|–| - )\s*', s) if p.strip()]
    return [p for p in parts if p and not re.fullmatch(PREP, p.lower().replace(A, ''))]      # «воева́ть с / про́тив»: the second part is a preposition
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
def variants(s):
    """The forms of a dictionary cell, split on , ; // / and spaces. OpenRussian's markup is dropped: a backtick (secondary
    stress), brackets round a rarer form («(го́дною)»), and a form starred as hypothetical («*све́ты»), which counts as no form."""
    vs = [x.strip('()') for x in re.split(r'\s*(?://|[,;/])\s*|\s+', (s or '').replace('`', '').strip()) if x.strip('()')]
    return [mono(orlib.acc(x)) for x in vs if not x.startswith('*')] if vs and not vs[0].startswith('*') else []
def one(s):
    """The first form of a cell; a first form with no stress mark gives way to the next one that has it («годны, годны́»)."""
    vs = variants(s)
    return next((v for v in vs if A in v or 'ё' in v or orlib.nvow(v) < 2), vs[0]) if vs else ''
def prep_loc(s):
    """The prepositional cell lists the locative first («лесу́, ле́се»): the form in -у́ is the locative (в лесу́), the other one
    the prepositional (о ле́се). With the locative alone («году́») the prepositional is put right by hand (NOUN_FIX)."""
    vs = variants(s); loc = [v for v in vs if re.search('[ую]' + A + '$', v)]; reg = [v for v in vs if v not in loc]
    return (reg[0] if reg else vs[0] if vs else ''), (loc[0] if loc and reg else '')
def starred(s): return (s or '').strip().startswith('*')
def tag(e):
    ru, en = e['ru'], e['en']
    vp = verb_parts(ru)
    if vp and (re.search(r'(?:^|[:;(]\s*)to [a-z(]', en.lower()) or '(verb' in en): e['pos'] = 'v'; e['verbs'] = vp; return
    h = head(ru); h = HEAD_FIX.get(orlib.key(h), h)      # a plural-mostly row («пого́ны (sing. пого́н)») takes the table of its singular
    if re.fullmatch(r'[\d\s,.–-]+', en) or re.fullmatch(NUMW, en.lower()):      # a cardinal: no gender, and no noun table unless it declines like a noun
        e['pos'] = '#'
        if orlib.key(head(ru)) not in ('нуль', 'ноль', 'тысяча', 'миллион', 'миллиард'): return
    pv = phrase_verbs(ru)
    pre = ru.strip().endswith('-')                                # «пол-» (half) is a prefix, not the noun «пол»
    if ' ' in h or not re.fullmatch(r'[а-яёА-ЯЁ́-]+', h) or pre:
        e.setdefault('pos', 'o' if pre else 'p')
        if pv and ' ' in h and all(or_pick('verbs', v) for v in pv): e['verbs'] = pv; e['vph'] = 1      # «сдава́ть экза́мен / сдать экза́мен»: both verbs get a table; «вы́нести пригово́р»: its verb
        return
    # A word the dictionary lists both as an adjective and as a noun (зелёный, русский, больной) is the adjective,
    # unless the entry itself says it names a person or thing.
    adj_too = re.search(r'(ый|ий|ой)$', orlib.key(h)) and or_pick('adjectives', h)
    nounish = '(adj. noun)' in ru or re.search(r'^(a|an|the) |person|\((?:fe)?male\)|day off', en.lower())
    r = None if adj_too and not nounish else or_pick('nouns', h)
    if r and not en.lower().startswith('to '):
        k = orlib.key(h); e.setdefault('pos', 'n'); e['lem'] = k
        sg = [one(r['sg_' + c]) for c in CASES]; pl = [one(r['pl_' + c]) for c in CASES]; sg[5], loc = prep_loc(r['sg_prep'])
        if any(sg) or any(pl):
            DICT_N[k] = [r['gender'] or '', int(r['animate'] or 0), (1 if r['indeclinable'] == '1' else 0) + (2 if r['sg_only'] == '1' else 0) + (4 if r['pl_only'] == '1' else 0), sg, pl] + ([loc] if loc else [])
        if r['gender']: e['g'] = r['gender']
        return
    r = or_pick('adjectives', h)
    if r:
        k = orlib.key(h); e.setdefault('pos', 'a'); e['lem'] = k
        decl = [[one(r['decl_%s_%s' % (g, c)]) for c in CASES] for g in ('m', 'f', 'n', 'pl')]
        if any(any(x) for x in decl):
            DICT_A[k] = [one(r['comparative']), [one(r['short_' + g]) for g in ('m', 'f', 'n', 'pl')], decl]
        return
    if h.lower() not in ('пусть',) and or_pick('verbs', h) and re.search(r'(?:^|[\s;,(/:\]])to [a-z(\[]', en.lower()):      # «есть — there is / are» is not «to eat»
        e.setdefault('pos', 'v'); e['verbs'] = [h.lower()]
        if len(pv) > 1 and pv[0] == h.lower() and all(or_pick('verbs', v) for v in pv): e['verbs'] = pv; e['vph'] = 1      # «сажа́ть / посади́ть в тюрьму́»: the perfective too
        return
    e.setdefault('pos', 'o')
for n in VOC:
    for kind in KINDS:
        for e in VOC[n][kind]: tag(e)

# ---------------------------------------------------------------- hand corrections: parts of speech and the noun and adjective tables
# Each correction below was checked against OpenRussian and a second dictionary (Zaliznyak's paradigms as Wiktionary gives them).
# An entry the dictionary lookup tags wrongly: (lesson, key of the Russian) -> fields to set. 'lem': None drops the table link;
# 'adjn': (gender, animate) makes a noun declined like an adjective («рядово́й» the rank) from the adjective table.
TAG_FIX = {
 (1, key('тут')): {'pos': 'o', 'lem': None},                       # «(over) here», not тут «mulberry»
 (3, key('спра́ва')): {'pos': 'o', 'lem': None},                   # «on the right», not спра́ва «inquiry» (obsolete)
 (3, key('Приве́т!')): {'pos': 'p', 'lem': None},                  # a greeting
 (7, key('как')): {'pos': 'o', 'lem': None},
 (12, key('ничего́')): {'pos': 'o', 'lem': None},
 (12, key('тепло́')): {'pos': 'o', 'lem': None}, (13, key('тепло́')): {'pos': 'o', 'lem': None},      # «warm(ly)», not тепло́ «warmth»
 (14, key('пора́ + inf.')): {'pos': 'o', 'lem': None},
 (18, key('ме́ньше (чем + Nom.)')): {'pos': 'o', 'lem': None}, (18, key('ху́же (чем + Nom.)')): {'pos': 'o', 'lem': None},      # like бо́льше, лу́чше
 (22, key('за́мужем (за + Instr.)')): {'pos': 'o', 'lem': None},
 (24, key('пе́ред (+ Instr.)')): {'pos': 'o', 'lem': None},        # the preposition, not перёд
 (26, key('гора́здо + comparative adj. / adv.')): {'pos': 'o'}, (26, key('по + Dat. pl. (in time expressions)')): {'pos': 'o'},
 (2, key('ваш, ва́ша, ва́ше')): {'pos': 'a'}, (2, key('наш, на́ша, на́ше')): {'pos': 'a'},      # like мой, твой
 (3, key('ва́ши (pl.)')): {'pos': 'a'}, (3, key('на́ши (pl.)')): {'pos': 'a'}, (3, key('мои́ (pl.)')): {'pos': 'a'}, (3, key('твои́ (pl.)')): {'pos': 'a'},
 (21, key('ка́рие (глаза́)')): {'pos': 'a', 'lem': 'карий'}, (21, key('похо́ж (на + Acc.)')): {'pos': 'a'}, (22, key('жена́т (на + Prep.)')): {'pos': 'a'}, (22, key('жена́ты')): {'pos': 'a'},
 (2, key('рядово́й')): {'pos': 'n', 'adjn': ('m', 1)},             # the rank «private»
 (11, key('знако́мый (adj. noun)')): {'pos': 'n', 'adjn': ('m', 1)},
 (33, key('поги́бший')): {'pos': 'n', 'adjn': ('m', 1)}, (38, key('заде́ржанный')): {'pos': 'n', 'adjn': ('m', 1)}, (38, key('неизве́стный')): {'pos': 'n', 'adjn': ('m', 1)},
 (17, key('пе́рвое (n.)')): {'pos': 'n', 'adjn': ('n', 0)}, (17, key('горя́чее (n.)')): {'pos': 'n', 'adjn': ('n', 0)},
 (14, key('физподгото́вка')): {'pos': 'n', 'g': 'f'}, (19, key('ю́го-восто́к')): {'pos': 'n', 'g': 'm'},
 (16, key('войска́ (pl.)')): {'g': None}, (32, key('войска́ (pl.; Gen. pl. войск)')): {'g': None}, (32, key('медикаме́нты')): {'g': None},      # plural only: no gender
 (32, key('све́дения (pl.; Gen. све́дений)')): {'g': None}, (103, key('не́дра (pl. only)')): {'g': None},
 (28, key('вреза́ться / вре́заться (в + Acc.)')): {'verbs': ['врезаться', 'вре́заться']},      # two verbs that differ only in stress
 (30, key('(У + Gen.) боле́ть / заболе́ть')): {'verbs': ['болит', 'заболит'], 'ex': ('У меня́ боли́т голова́.', 'I have a headache.')},      # «to hurt»: боли́т, not боле́ет
 # news words (tools/content/news.txt) the dictionary lookup misses: nouns it lacks, abbreviations by the gender of their main word
 (107, key('беспило́тник')): {'pos': 'n', 'g': 'm'}, (107, key('спецопера́ция')): {'pos': 'n', 'g': 'f'}, (107, key('киберата́ка')): {'pos': 'n', 'g': 'f'},
 (107, key('кибербезопа́сность')): {'pos': 'n', 'g': 'f'}, (107, key('киберпресту́пность')): {'pos': 'n', 'g': 'f'}, (107, key('дезинформа́ция')): {'g': 'f'},
 (109, key('реце́ссия')): {'pos': 'n', 'g': 'f'}, (105, key('инаугура́ция')): {'pos': 'n', 'g': 'f'}, (106, key('нейросе́ть (f.)')): {'pos': 'n', 'g': 'f'},
 (105, key('Евросою́з (ЕС)')): {'pos': 'n', 'g': 'm'}, (105, key('НАТО')): {'pos': 'o', 'lem': None},      # НАТО: feminine or neuter in use, so no gender to learn
 (107, key('ПВО (противовозду́шная оборо́на)')): {'g': 'f'}, (104, key('АЭС (а́томная электроста́нция)')): {'g': 'f'}, (106, key('МКС (Междунаро́дная косми́ческая ста́нция)')): {'pos': 'n', 'g': 'f'},
 (109, key('ВВП (валово́й вну́тренний проду́кт)')): {'pos': 'n', 'g': 'm'},
}
def tag_fix(n, e):
    f = TAG_FIX.get((n, key(e['ru'])))
    if not f: return
    for k, v in f.items():
        if k == 'lem' and v is None: e.pop('lem', None); e.pop('g', None)
        elif k == 'adjn': e['adjn'] = v
        else: e[k] = v
for n in VOC:
    for kind in KINDS:
        for e in VOC[n][kind]: tag_fix(n, e)
TAG_USED = {(n, key(e['ru'])) for n in VOC for kind in KINDS for e in VOC[n][kind]}
# A greeting or a set phrase («Здра́вствуйте!», «Спаси́бо.», «Неуже́ли…?») is a phrase, so the wrong choices offered with it are phrases too
for n in VOC:
    for kind in KINDS:
        for e in VOC[n][kind]:
            if e.get('pos') == 'o' and '+' not in e['ru'] and re.search(r'[!.?]$', re.sub(r'\s*\(read \[[^\]]*\]\)$', '', e['ru'])): e['pos'] = 'p'
# A card's own example where every drill sentence of its lesson is one counting frame («В лесу́ мно́го ре́дких расте́ний»): lesson 27 teaches the
# genitive plural, so its drills count things. Written for this app; tools/build_site.py leaves a card with its own example alone.
EX_HAND = {
 (27, key('бе́дствие')): ('Урага́н — э́то стихи́йное бе́дствие.', 'A hurricane is a natural disaster.'), (27, key('де́рево (pl. дере́вья)')): ('Ма́льчик сиди́т под де́ревом.', 'The boy is sitting under a tree.'),
 (27, key('землетрясе́ние')): ('По́сле землетрясе́ния лю́ди жи́ли на у́лице.', 'After the earthquake people lived outdoors.'), (27, key('куст')): ('За до́мом растёт большо́й куст.', 'A big bush grows behind the house.'),
 (27, key('мо́лния')): ('Мо́лния уда́рила в де́рево.', 'Lightning struck a tree.'), (27, key('пожа́р')): ('В лесу́ начался́ пожа́р.', 'A fire started in the forest.'),
 (27, key('помо́щник, помо́щница')): ('Мой помо́щник прие́дет за́втра.', 'My assistant will come tomorrow.'), (27, key('причи́на')): ('Мы не зна́ем причи́ну пожа́ра.', "We don't know the cause of the fire."),
 (27, key('пти́ца')): ('Пти́цы улета́ют на юг.', 'The birds are flying south.'), (27, key('расте́ние')): ('Э́то расте́ние лю́бит со́лнце.', 'This plant likes the sun.'),
 (27, key('село́ (pl. сёла)')): ('Мой де́душка живёт в селе́.', 'My grandfather lives in a village.'), (27, key('трава́')): ('Де́ти игра́ют на траве́.', 'The children are playing on the grass.'),
 (27, key('урага́н')): ('Урага́н прошёл над го́родом но́чью.', 'The hurricane passed over the city at night.'),
}
EX_USED = set()
for n in VOC:
    for e in VOC[n]['v']:
        if (n, key(e['ru'])) in EX_HAND and not e.get('ex'): e['ex'] = EX_HAND[(n, key(e['ru']))]; EX_USED.add((n, key(e['ru'])))
for k in set(EX_HAND) - EX_USED: print('EX_HAND matches no entry:', k)
for k in TAG_FIX:
    if k not in TAG_USED: print('TAG_FIX matches no entry:', k)

def adj_row(nom):
    """The declension of a regular adjective with stem stress in -ый, or -ий after г к х ж ш ч щ, from its stressed nominative."""
    stem, end = nom[:-2], nom[-2:]
    if A not in stem or end not in ('ый', 'ий') or end == 'ий' and not re.search('[гкхжшчщ]$', stem): return None
    y = 'и' if re.search('[гкхжшчщ]$', stem) else 'ы'; o = 'е' if re.search('[жшчщ]$', stem) else 'о'
    f = lambda *es: [stem + e for e in es]
    return [f(end, o + 'го', o + 'му', end, y + 'м', o + 'м'), f('ая', o + 'й', o + 'й', 'ую', o + 'й', o + 'й'),
            f(o + 'е', o + 'го', o + 'му', o + 'е', y + 'м', o + 'м'), f(y + 'е', y + 'х', y + 'м', y + 'е', y + 'ми', y + 'х')]
ADJ_ROWS = {'беспризорный': 'беспризо́рный', 'задержанный': 'заде́ржанный', 'беспилотный': 'беспило́тный'}      # course adjectives OpenRussian lacks
def adj_decl(word):
    """An adjective's declension (m, f, n, pl rows), found by any of its nominatives («пе́рвое (n.)» is пе́рвый)."""
    b = orlib.bare(word)
    for cand in [word] + [b[:-2] + x for x in ('ый', 'ий', 'ой')]:
        k = orlib.key(cand)
        if k in ADJ_ROWS: return adj_row(ADJ_ROWS[k])
        r = or_pick('adjectives', cand)
        if r: return [[one(r['decl_%s_%s' % (g, c)]) for c in CASES] for g in ('m', 'f', 'n', 'pl')]
    return None
for n in VOC:
    for kind in KINDS:
        for e in VOC[n][kind]:
            h = head(e['ru']); k = orlib.key(h)
            if k in ADJ_ROWS:
                DICT_A.setdefault(k, ['', ['', '', '', ''], adj_row(ADJ_ROWS[k])])
                if e.get('pos') in ('a', 'o'): e['pos'] = 'a'; e['lem'] = k
            if e.get('adjn'):                                        # a noun declined like an adjective
                g, an = e.pop('adjn'); d = adj_decl(h)
                if d and k not in DICT_N: DICT_N[k] = [g, an, 0, list(d[{'m': 0, 'f': 1, 'n': 2}[g]]), list(d[3])]
                e['lem'] = k; e['g'] = g

# A plural headword the dictionary knows only as a plural form («боти́нки», «но́вости», «вла́сти»): a noun taught in the plural.
PL_IDX = {}
for r in OR['lemma']['nouns'].values():
    for x in r:
        p = one(x.get('pl_nom'))
        if p and x.get('sg_only') != '1': PL_IDX.setdefault(orlib.key(p), x)
NOT_PL = {'все', 'их', 'мои', 'твои', 'наши', 'ваши', 'данные'}
for n in VOC:
    for kind in KINDS:
        for e in VOC[n][kind]:
            h = head(e['ru']); k = orlib.key(h)
            if e.get('pos') != 'o' or ' ' in h or k in NOT_PL or k not in PL_IDX or e['en'].lower().startswith('to ') or not re.fullmatch(r'[а-яёА-ЯЁ́-]+', h): continue
            r = PL_IDX[k]; pl = [one(r['pl_' + c]) for c in CASES]
            if orlib.key(pl[0]) != k or A in h and A in pl[0] and h.lower() != pl[0].lower(): continue      # «до́ма» (at home) is not дома́ (houses)
            e['pos'] = 'n'; e['lem'] = k; e.pop('g', None)
            if k not in DICT_N: DICT_N[k] = ['', int(r['animate'] or 0), 4, [''] * 6, pl]

# Course nouns OpenRussian has no table for: indeclinables (one form in every cell), regular nouns, nouns declined like adjectives,
# and plural-only nouns.
def ending_row(nom, sg_end, pl_end):
    stem = nom[:len(nom) - len(sg_end[0])]; return [stem + e for e in sg_end], [stem + e for e in pl_end]
NIE = (['е', 'я', 'ю', 'е', 'ем', 'и'], ['я', 'й', 'ям', 'я', 'ями', 'ях'])                     # столкнове́ние
HARD_AN = (['', 'а', 'у', 'а', 'ом', 'е'], ['и', 'ов', 'ам', 'ов', 'ами', 'ах'])                # соуча́стник
KA = (['а', 'и', 'е', 'у', 'ой', 'е'], ['', '', '', '', '', ''])                                 # физподгото́вка (singular only)
KA2 = (['а', 'и', 'е', 'у', 'ой', 'е'], ['и', '', 'ам', 'и', 'ами', 'ах'])                       # киберата́ка
TSIA = (['я', 'и', 'и', 'ю', 'ей', 'и'], ['и', 'й', 'ям', 'и', 'ями', 'ях'])                     # спецопера́ция
OST = (['ь', 'и', 'и', 'ь', 'ью', 'и'], [''] * 6)                                                # кибербезопа́сность (singular only)
HARD = (['', 'а', 'у', '', 'ом', 'е'], ['и', 'ов', 'ам', 'и', 'ами', 'ах'])                       # беспило́тник
NOUN_ROWS = {
 'кино': ('n', 0, 1, 'кино́'), 'пальто': ('n', 0, 1, 'пальто́'), 'метро': ('n', 0, 1, 'метро́'), 'такси': ('n', 0, 1, 'такси́'), 'шоссе': ('n', 0, 1, 'шоссе́'), 'меню': ('n', 0, 1, 'меню́'),
 'столкновение': ('n', 0, 0, 'столкнове́ние', NIE), 'обновление': ('n', 0, 0, 'обновле́ние', NIE), 'оплодотворение': ('n', 0, 0, 'оплодотворе́ние', NIE),
 'соучастник': ('m', 1, 0, 'соуча́стник', (['', 'а', 'у', 'а', 'ом', 'е'], ['и', 'ов', 'ам', 'ов', 'ами', 'ах'])),
 'шофер': ('m', 1, 0, 'шофёр', (['', 'а', 'у', 'а', 'ом', 'е'], ['ы', 'ов', 'ам', 'ов', 'ами', 'ах'])),
 'физподготовка': ('f', 0, 2, 'физподгото́вка', KA), 'вселенная': ('f', 0, 2, 'Вселе́нная', (['ая', 'ой', 'ой', 'ую', 'ой', 'ой'], [''] * 6)), 'юго-восток': ('m', 0, 2, 'юго-восто́к', (['', 'а', 'у', '', 'ом', 'е'], [''] * 6)),
 'войска': ('', 0, 4, ['войска́', 'войск', 'войска́м', 'войска́', 'войска́ми', 'войска́х']), 'сведения': ('', 0, 4, ['све́дения', 'све́дений', 'све́дениям', 'све́дения', 'све́дениями', 'све́дениях']),
 'маневры': ('', 0, 4, ['манёвры', 'манёвров', 'манёврам', 'манёвры', 'манёврами', 'манёврах']), 'переговоры': ('', 0, 4, ['перегово́ры', 'перегово́ров', 'перегово́рам', 'перегово́ры', 'перегово́рами', 'перегово́рах']),
 'недра': ('', 0, 4, ['не́дра', 'недр', 'не́драм', 'не́дра', 'не́драми', 'не́драх']), 'гастроли': ('', 0, 4, ['гастро́ли', 'гастро́лей', 'гастро́лям', 'гастро́ли', 'гастро́лями', 'гастро́лях']),
 'медикаменты': ('', 0, 4, ['медикаме́нты', 'медикаме́нтов', 'медикаме́нтам', 'медикаме́нты', 'медикаме́нтами', 'медикаме́нтах']),
 # news words (tools/content/news.txt)
 'беспилотник': ('m', 0, 0, 'беспило́тник', HARD), 'спецоперация': ('f', 0, 0, 'спецопера́ция', TSIA), 'инаугурация': ('f', 0, 0, 'инаугура́ция', TSIA),
 'рецессия': ('f', 0, 0, 'реце́ссия', TSIA), 'дезинформация': ('f', 0, 2, 'дезинформа́ция', (TSIA[0], [''] * 6)), 'кибератака': ('f', 0, 0, 'киберата́ка', KA2),
 'кибербезопасность': ('f', 0, 2, 'кибербезопа́сность', OST), 'киберпреступность': ('f', 0, 2, 'киберпресту́пность', OST),
 'евросоюз': ('m', 0, 2, 'Евросою́з', (['', 'а', 'у', '', 'ом', 'е'], [''] * 6)), 'перемирие': ('n', 0, 0, 'переми́рие', NIE),
 'военнопленный': ('m', 1, 0, 'военнопле́нный', (['ый', 'ого', 'ому', 'ого', 'ым', 'ом'], ['ые', 'ых', 'ым', 'ых', 'ыми', 'ых'])),
 'интервью': ('n', 0, 1, 'интервью́'), 'вето': ('n', 0, 1, 'ве́то'),
}
ADJ_NOUNS = {'русская': ('f', 1), 'сборная': ('f', 0), 'второе': ('n', 0), 'обвиняемый': ('m', 1), 'подозреваемый': ('m', 1)}
for n in VOC:
    for kind in KINDS:
        for e in VOC[n][kind]:
            if e.get('pos') != 'n': continue
            k = e.get('lem') or orlib.key(head(e['ru']))
            if k in DICT_N or (k not in NOUN_ROWS and k not in ADJ_NOUNS): continue
            if k in ADJ_NOUNS:
                g, an = ADJ_NOUNS[k]; d = adj_decl(head(e['ru']))
                if not d: continue
                DICT_N[k] = [g, an, 0, list(d[{'m': 0, 'f': 1, 'n': 2}[g]]), list(d[3])]
            else:
                g, an, fl, w = NOUN_ROWS[k][:4]
                if fl & 4: DICT_N[k] = [g, an, fl, [''] * 6, list(w)]
                elif fl & 1: DICT_N[k] = [g, an, fl, [w] * 6, [w] * 6]
                else: sg, pl = ending_row(w, *NOUN_ROWS[k][4]); DICT_N[k] = [g, an, fl, sg, pl if any(NOUN_ROWS[k][4][1]) else [''] * 6]
            e['lem'] = k
# Rows put right by hand: field -> value; 'sg' / 'pl' replace a whole number, 'sg5' etc. one cell.
NOUN_FIX = {
 'год': {'sg5': 'го́де', 'loc': 'году́', 'pl': ['го́ды', 'лет', 'года́м', 'го́ды', 'года́ми', 'года́х']},       # OpenRussian gives лета́ (of ле́то) as the plural
 'пол': {'sg5': 'по́ле', 'loc': 'полу́'}, 'полк': {'sg5': 'полке́', 'loc': 'полку́'}, 'ряд': {'sg5': 'ря́де', 'loc': 'ряду́'},
 'плен': {'loc': 'плену́'}, 'порт': {'sg5': 'по́рте', 'loc': 'порту́'}, 'аэропорт': {'sg5': 'аэропо́рте', 'loc': 'аэропорту́'},
 'дядя': {'pl': ['дя́ди', 'дя́дей', 'дя́дям', 'дя́дей', 'дя́дями', 'дя́дях']},
 'каникулы': {'pl4': 'кани́кулами'}, 'ничья': {'pl4': 'ничьи́ми', 'pl5': 'ничьи́х'}, 'таможня': {'pl1': 'тамо́жен'},
 'мороженое': {'sg': ['моро́женое', 'моро́женого', 'моро́женому', 'моро́женое', 'моро́женым', 'моро́женом']},
 'ветер': {'pl': ['ве́тры', 'ветро́в', 'ветра́м', 'ве́тры', 'ветра́ми', 'ветра́х']},
 'клуб': {'pl': ['клу́бы', 'клу́бов', 'клу́бам', 'клу́бы', 'клу́бами', 'клу́бах']},      # клубы́ only of smoke
 'старшина': {'pl': ['старши́ны', 'старши́н', 'старши́нам', 'старши́н', 'старши́нами', 'старши́нах']},
 'скорость': {'pl': ['ско́рости', 'скоросте́й', 'скоростя́м', 'ско́рости', 'скоростя́ми', 'скоростя́х']},
 'среда': {'sg3': 'сре́ду'},                                         # the course's среда́ is Wednesday: в сре́ду
 'пора': {'sg3': 'по́ру'},
 'фронт': {'sg': ['фронт', 'фро́нта', 'фро́нту', 'фронт', 'фро́нтом', 'фро́нте'], 'pl': ['фронты́', 'фронто́в', 'фронта́м', 'фронты́', 'фронта́ми', 'фронта́х']},
 'выходной': {'sg': ['выходно́й', 'выходно́го', 'выходно́му', 'выходно́й', 'выходны́м', 'выходно́м'], 'pl': ['выходны́е', 'выходны́х', 'выходны́м', 'выходны́е', 'выходны́ми', 'выходны́х']},
 'выходные': {'pl': ['выходны́е', 'выходны́х', 'выходны́м', 'выходны́е', 'выходны́ми', 'выходны́х']},
 'осадки': {'pl': ['оса́дки', 'оса́дков', 'оса́дкам', 'оса́дки', 'оса́дками', 'оса́дках']},
 'маневр': {'sg': ['манёвр', 'манёвра', 'манёвру', 'манёвр', 'манёвром', 'манёвре'], 'pl': ['манёвры', 'манёвров', 'манёврам', 'манёвры', 'манёврами', 'манёврах']},      # the card writes манёвр
 'ограбление': {'flags': 0, 'pl': ['ограбле́ния', 'ограбле́ний', 'ограбле́ниям', 'ограбле́ния', 'ограбле́ниями', 'ограбле́ниях']},
 'гостиная': {'flags': 0, 'pl': ['гости́ные', 'гости́ных', 'гости́ным', 'гости́ные', 'гости́ными', 'гости́ных']},
 'запуск': {'pl': ['за́пуски', 'за́пусков', 'за́пускам', 'за́пуски', 'за́пусками', 'за́пусках']},      # OpenRussian has запуска́
 # the locative in -у́ / -и́ (на берегу́, во рту, в крови́) where OpenRussian gives the prepositional only; the prepositional cell stays
 'берег': {'loc': 'берегу́'}, 'нос': {'loc': 'носу́'}, 'рот': {'loc': 'рту'}, 'лед': {'loc': 'льду'}, 'край': {'loc': 'краю́'}, 'тыл': {'loc': 'тылу́'},
 'глаз': {'loc': 'глазу́'}, 'дым': {'loc': 'дыму́'}, 'круг': {'loc': 'кругу́'}, 'долг': {'loc': 'долгу́'}, 'счет': {'loc': 'счету́'}, 'цвет': {'loc': 'цвету́'},
 'ветер': {'loc': 'ветру́'}, 'кровь': {'loc': 'крови́'}, 'грязь': {'loc': 'грязи́'}, 'дверь': {'loc': 'двери́'}, 'сеть': {'loc': 'сети́'},
 'премьер-министр': {'sg': ['премье́р-мини́стр', 'премье́р-мини́стра', 'премье́р-мини́стру', 'премье́р-мини́стра', 'премье́р-мини́стром', 'премье́р-мини́стре'],
                     'pl': ['премье́р-мини́стры', 'премье́р-мини́стров', 'премье́р-мини́страм', 'премье́р-мини́стров', 'премье́р-мини́страми', 'премье́р-мини́страх']},
}
# Animacy by the meaning the course teaches; the accusative cells are then derived from it (below).
ANIM = {'рак': 0, 'истребитель': 0, 'поисковик': 0, 'член': 1, 'генерал': 1, 'медбрат': 1, 'режиссер': 1, 'следователь': 1, 'старшина': 1,
        'ребята': 1, 'личность': 0, 'участок': 0, 'держава': 0, 'животное': 1, 'рабочий': 1}
# Gender where OpenRussian has none or a wrong one; the rest of the missing genders follow from the ending (gender_of).
GEN = {'декрет': 'm', 'ограбление': 'n', 'дядя': 'm', 'зверь': 'm', 'истребитель': 'm', 'спасатель': 'm', 'свет': 'm', 'член': 'm', 'плюс': 'm',
       'шофер': 'm', 'диктант': 'm', 'маневр': 'm', 'щека': 'f', 'протяженность': 'f', 'судья': 'm', 'убийца': 'm'}
# Nouns with no plural in use, beyond what OpenRussian flags; an entry that says «sing. only» is added to these.
SG_ONLY = set('молодежь любовь здоровье счастье помощь суть верность нефть кислород углерод пшеница топливо спорт грипп насморк плен шпионаж пехота '
              'гололед рождаемость смертность преступность недвижимость ответственность оборудование отопление электроснабжение имущество '
              'продовольствие оружие хирургия телосложение физика капуста одежда свет пыль север юг запад восток северо-восток северо-запад '
              'юго-восток юго-запад отдых ущерб пламя лук рак '
              'космос энергия энергетика торговля пропаганда инфляция радиация мобилизация оппозиция суверенитет миграция вакцинация госдума экспорт импорт'.split())
def gender_of(nom):
    """The gender a noun's ending gives; None for a word in -ь, which has to be learned."""
    w = orlib.bare(nom).lower()
    if re.search('(ий|ый|ой)$', w): return 'm'
    if re.search('(ая|яя)$', w): return 'f'
    if re.search('(ое|ее)$', w) or w.endswith('мя'): return 'n'
    if re.search('[ая]$', w): return 'f'
    if re.search('[оеё]$', w): return 'n'
    return None if w.endswith('ь') else 'm'
NOTE_G = {'m': 'm', 'masc': 'm', 'f': 'f', 'fem': 'f', 'n': 'n', 'neut': 'n'}
for n in VOC:
    for kind in KINDS:
        for e in VOC[n][kind]:
            k = e.get('lem')
            if not k or k not in DICT_N: continue
            if re.search(r'\b(?:sing|sg|singular)\.?\s+only|always sing', e['ru']): SG_ONLY.add(k)
            m = re.search(r'\((m|masc|f|fem|n|neut)\.?[,;)]', e['ru'])
            if m and not DICT_N[k][0]: GEN.setdefault(k, NOTE_G[m.group(1)])
for k, row in DICT_N.items():
    for f, v in NOUN_FIX.get(k, {}).items():
        if f in ('sg', 'pl'): row[3 if f == 'sg' else 4] = list(v)
        elif f == 'flags': row[2] = v
        elif f == 'loc': row[5:] = [v]
        else: row[3 if f[:2] == 'sg' else 4][int(f[2])] = v
    if k in ANIM: row[1] = ANIM[k]
    if k in GEN: row[0] = GEN[k]
    g, an, fl, sg, pl = row[:5]
    if k in SG_ONLY: row[2] = fl = fl | 2
    if fl & 2: row[4] = pl = [''] * 6
    if fl & 4: row[3] = sg = [''] * 6; row[0] = g = ''              # plural only: no gender to learn
    if not fl & 1:                                                   # the accusative follows animacy: the genitive for people and animals
        if pl[0] and pl[1]: pl[3] = pl[1] if an else pl[0]
        if (g or gender_of(sg[0] or '')) == 'm' and sg[0] and sg[1] and not re.search('[ая]$', orlib.bare(sg[0])): sg[3] = sg[1] if an else sg[0]
    if not g and sg[0] and not fl & 4: row[0] = gender_of(sg[0]) or ''
# The card's gender is the table's; a card taught in the plural («кани́кулы», «су́тки», «коньки́») has none.
for n in VOC:
    for kind in KINDS:
        for e in VOC[n][kind]:
            k = e.get('lem')
            if e.get('pos') != 'n' or not k: continue
            if k in DICT_N:
                row = DICT_N[k]; h = orlib.key(head(e['ru']))
                if row[4][0] and orlib.key(row[4][0]) == h and orlib.key(row[3][0] or '') != h:      # the card names the plural of a noun
                    row[2] |= 4; row[3] = [''] * 6; row[0] = ''
                if row[0] and not row[2] & 4: e['g'] = row[0]
                else: e.pop('g', None)
            elif not e.get('g') and k in GEN: e['g'] = GEN[k]

# Adjectives: short forms and comparatives put right by hand; relative adjectives and participles have no short forms in use.
ADJ_FIX = {
 'здоровый': {'sh': ['здоро́в', 'здоро́ва', 'здоро́во', 'здоро́вы']},     # OpenRussian's здорова́, здоровы́ is not the norm («Бу́дьте здоро́вы!»)
 'независимый': {'sh': ['незави́сим', 'незави́сима', 'незави́симо', 'незави́симы']},
 'голодный': {'sh': ['го́лоден', 'голодна́', 'го́лодно', 'го́лодны']}, 'стройный': {'sh': ['стро́ен', 'стройна́', 'стро́йно', 'стро́йны']},
 'преданный': {'sh': ['пре́дан', 'пре́данна', 'пре́данно', 'пре́данны']}, 'годный': {'sh': ['го́ден', 'годна́', 'го́дно', 'го́дны']},
 'крупный': {'sh3': 'кру́пны'}, 'соленый': {'sh3': 'со́лоны'}, 'узкий': {'sh3': 'у́зки'},
 'больной': {'cmp': 'больне́е'}, 'глухой': {'cmp': 'глу́ше'}, 'мелкий': {'cmp': 'ме́льче'},
 'чистый': {'cmp': 'чи́ще'}, 'острый': {'cmp': 'остре́е'}, 'свежий': {'cmp': 'свеже́е'}, 'светлый': {'cmp': 'светле́е'}, 'страшный': {'cmp': 'страшне́е'},
 'опасный': {'cmp': 'опа́снее'}, 'полезный': {'cmp': 'поле́знее'}, 'известный': {'cmp': 'изве́стнее'}, 'шумный': {'cmp': 'шумне́е'}, 'ясный': {'cmp': 'ясне́е'},
 'уютный': {'cmp': 'ую́тнее'},
}
NO_SHORT = set('вечерний зимний летний крайний военный железный заграничный иностранный местный двухкомнатный однокомнатный трехкомнатный '
               'треугольный тысячный критический погибший верующий малоимущий серебряный общественный художественный'.split())
for k, row in DICT_A.items():
    for f, v in ADJ_FIX.get(k, {}).items():
        if f == 'cmp': row[0] = v
        elif f == 'sh': row[1] = list(v)
        else: row[1][int(f[2])] = v
    if k in NO_SHORT or not row[1][0] or re.search('(ский|ской|цкий|вший|щий)$', k): row[1] = ['', '', '', '']
# Compass compounds keep the secondary stress the word list gives them (се́веро-восто́к), in every cell.
for k, row in DICT_N.items():
    m = re.match('(северо|юго)-', k)
    if m: row[3] = [f.replace(m.group(0), {'северо': 'се́веро-', 'юго': 'ю́го-'}[m.group(1)], 1) if f else f for f in row[3]]
# A cell with no stress mark takes it from the same form elsewhere in its table (некоторый: «некотором» beside «не́котором»).
def restress(cells):
    known = {orlib.bare(f): f for f in cells if f and (A in f or 'ё' in f)}
    return [known.get(f, f) if f and A not in f and orlib.nvow(f) > 1 else f for f in cells]
for row in DICT_N.values(): row[3] = restress(row[3] + row[4])[:6]; row[4] = restress(row[3] + row[4])[6:]
for row in DICT_A.values():
    flat = restress(sum(row[2], [])); row[2] = [flat[i:i + 6] for i in range(0, 24, 6)]

# Lessons 37, 38 and the thematic units mark no sub-entries (their tables have no indent): a phrase within the next few rows of a
# one-word entry and built on it («лави́на», then «сход лави́ны») is that word's sub-entry, as the indented rows of other lessons are.
SUB_FOUND = []
for n in VOC:
    rows = VOC[n]['v']
    if n not in (37, 38) and n < 101 or any(e['sub'] for e in rows): continue
    for i, e in enumerate(rows):
        words = re.findall(r'[а-яё]+', plainr(strip_notes(e['ru'])).lower())
        if len(words) < 2 or verb_parts(e['ru']): continue           # a verb pair («забо́титься / позабо́титься») is a word of its own
        for h in rows[max(0, i - 4):i]:
            hw = re.findall(r'[а-яё]+', plainr(strip_notes(h['ru'])).lower())
            if len(hw) != 1 or h['sub'] or h.get('pos') not in ('n', 'a', 'v'): continue
            stem = hw[0] if len(hw[0]) <= 4 else hw[0][:-2]
            if any(w.startswith(stem) for w in words): e['sub'] = 1; SUB_FOUND.append((n, h['ru'], e['ru'])); break
# Phrases built on a word of the same lesson that the alphabetical lists put far from it (лави́на is row 15, сход лави́ны row 70), and the
# other forms of lesson 26's «Dat. + ну́жен + Nom.» rows: sub-entries too, so «Sub-entries» off keeps their headword alone.
SUB_HAND = {(107, key('по су́ти')), (37, key('сход лави́ны')), (37, key('накану́не (+ Gen.)')), (38, key('находи́ться в ро́зыске')), (38, key('объяви́ть (+ Acc.) в ро́зыск')),
            (38, key('уголо́вный ро́зыск')), (38, key('усло́вный срок')), (38, key('признава́ть / призна́ть (свою́) вину́')), (38, key('признава́ть / призна́ть вину́ (+ Gen.)')),
            (26, key('Dat. + необходи́ма + Nom.')), (26, key('Dat. + необходи́мо + Nom.')), (26, key('Dat. + необходи́мы + Nom.')),
            (26, key('Dat. + нужна́ + Nom.')), (26, key('Dat. + ну́жно + Nom.')), (26, key('Dat. + нужны́ + Nom.'))}
SUB_USED = set()
for n in VOC:
    for e in VOC[n]['v']:
        if (n, key(e['ru'])) in SUB_HAND: e['sub'] = 1; SUB_USED.add((n, key(e['ru'])))
for k in SUB_HAND - SUB_USED: print('SUB_HAND matches no entry:', k)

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
 # «(У + Gen.) боле́ть / заболе́ть» is «to hurt» (у меня́ боли́т голова́), a verb of its own beside боле́ть «to be ill»; keyed by its form
 'болит': {'i': 'боле́ть (боли́т)', 'a': 'impf', 'np': ['', '', 'боли́т', '', '', 'боля́т'], 'pa': ['боле́л', 'боле́ла', 'боле́ло', 'боле́ли'], 'im': ['', ''], 'p': 'заболит',
           'en': 'to hurt, to ache', 'n': 'Third person only: у меня́ боли́т голова́, боля́т но́ги'},
 'заболит': {'i': 'заболе́ть (заболи́т)', 'a': 'pf', 'np': ['', '', 'заболи́т', '', '', 'заболя́т'], 'pa': ['заболе́л', 'заболе́ла', 'заболе́ло', 'заболе́ли'], 'im': ['', ''], 'p': 'болит',
             'en': 'to start hurting', 'n': 'Third person only: у меня́ заболе́л зуб'},
 # вре́заться (pf) differs from вреза́ться (impf) only in stress: keyed by its stressed infinitive
 'вре́заться': {'i': 'вре́заться', 'a': 'pf', 'np': ['вре́жусь', 'вре́жешься', 'вре́жется', 'вре́жемся', 'вре́жетесь', 'вре́жутся'], 'pa': ['вре́зался', 'вре́залась', 'вре́залось', 'вре́зались'],
                'im': ['вре́жься', 'вре́жьтесь'], 'p': 'врезаться', 'en': 'to crash (into), to run (into)'},
 'предназначаться': {'i': 'предназнача́ться', 'a': 'impf', 'np': ['предназнача́юсь', 'предназнача́ешься', 'предназнача́ется', 'предназнача́емся', 'предназнача́етесь', 'предназнача́ются'], 'pa': ['предназнача́лся', 'предназнача́лась', 'предназнача́лось', 'предназнача́лись'], 'im': ['', '']},
}
def or_verb(inf_acc):
    r = or_pick('verbs', inf_acc)
    if not r: return None
    np = [one(r[k]) for k in ('presfut_sg1', 'presfut_sg2', 'presfut_sg3', 'presfut_pl1', 'presfut_pl2', 'presfut_pl3')]
    pa = [one(r[k]) for k in ('past_m', 'past_f', 'past_n', 'past_pl')]
    im = [one(r['imperative_sg']), one(r['imperative_pl'])]
    if not any(np) and not any(pa): return None
    # a verb the dictionary calls biaspectual is 'both' (испо́льзовать: I use or I will use), unless it names an aspect partner,
    # which the course then teaches as the pair (брони́ровать / заброни́ровать)
    asp = r['aspect'] or ''
    a = {'imperfective': 'impf', 'perfective': 'pf'}.get(asp) or ('' if 'both' not in asp else 'impf' if (r['partner'] or '').strip() else 'both')
    v = {'i': orlib.acc(r['accented']), 'a': a or 'impf', 'np': np, 'pa': pa, 'im': im}
    p = (r['partner'] or '').split(';')[0].split(',')[0].strip()
    if p: v['p'] = orlib.bare(p)
    return v
def vk(inf): return inf if inf in MANUAL else orlib.bare(inf)      # the key of a verb: its infinitive without stress, or a MANUAL key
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
                    k = vk(inf)
                    if k in VB or any(m[1] == inf for m in missing): continue
                    o = old['vb'].get(k) if k not in MANUAL else None      # a hand-written table wins over the first deck's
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
                k = vk(inf)
                if k in VB and not any(k in ks for ks in list(VL.values()) + list(VX.values())): L.setdefault(n, []).append(k)
# partners that exist as verbs in the course
for k, v in VB.items():
    if v.get('p') and v['p'] not in VB: v.pop('p')
# aspect pairs written as 'impf / pf' in the book but unknown to the dictionary
BOOKP = set()
for kind, n in [(kd, m) for kd in ('v', 'x') for m in sorted(VOC)]:      # the official lists first, then the come-across lists
    for e in VOC[n][kind]:
        vs = e.get('verbs') or []
        if len(vs) in (2, 3) and all(vk(x) in VB for x in vs):      # 'ходить – идти / пойти': the last two are the pair
            a, b = (VB[vk(x)] for x in vs[-2:])
            if a['a'] == 'impf' and b['a'] == 'pf':                           # the pair the course teaches wins over the dictionary's
                ka, kb = vk(vs[-2]), vk(vs[-1])
                if ka == kb: continue                                         # врезаться: the two differ only in stress
                if ka not in BOOKP and (len(vs) == 2 or 'p' not in a): a['p'] = kb; BOOKP.add(ka)
                if kb not in BOOKP: b['p'] = ka; BOOKP.add(kb)                # the first pair taught keeps the verb (ставить / поставить)
for k, v in VB.items():
    if v.get('p') == k: v.pop('p')

# ---------------------------------------------------------------- hand corrections of the verb tables
# Checked against OpenRussian, Zaliznyak's paradigms and the orthoepic dictionary. A field given replaces the stored one.
P3 = lambda *f: ['', '', f[0], '', '', f[1]]                        # third person only
VERB_FIX = {
 'отражать': {'pa': ['отража́л', 'отража́ла', 'отража́ло', 'отража́ли'], 'im': ['отража́й', 'отража́йте']},      # the dictionary has «отража́тл»
 'врезаться': {'i': 'вреза́ться', 'a': 'impf', 'p': 'вре́заться', 'en': 'to crash (into), to run (into)', 'np': ['вреза́юсь', 'вреза́ешься', 'вреза́ется', 'вреза́емся', 'вреза́етесь', 'вреза́ются'],
               'pa': ['вреза́лся', 'вреза́лась', 'вреза́лось', 'вреза́лись'], 'im': ['вреза́йся', 'вреза́йтесь']},
 'похитить': {'np0': 'похи́щу'}, 'происходить': {'np2': 'происхо́дит', 'np4': 'происхо́дите'}, 'удочерить': {'im1': 'удочери́те'},
 'класть': {'pa': ['клал', 'кла́ла', 'кла́ло', 'кла́ли']},
 # the orthoepic dictionaries give the end-stressed neuter and plural first (подня́лось, сда́лось are admissible variants)
 'подняться': {'pa': ['подня́лся', 'подняла́сь', 'подняло́сь', 'подняли́сь']}, 'сдаться': {'pa': ['сда́лся', 'сдала́сь', 'сдало́сь', 'сдали́сь']},
 'собраться': {'pa': ['собра́лся', 'собрала́сь', 'собрало́сь', 'собрали́сь']}, 'добыть': {'pa1': 'добыла́'}, 'продать': {'pa': ['про́дал', 'продала́', 'про́дало', 'про́дали']},
 'очистить': {'im': ['очи́сти', 'очи́стите']}, 'выбросить': {'im': ['вы́брось', 'вы́бросьте']},
 'сфотографировать': {'np': ['сфотографи́рую', 'сфотографи́руешь', 'сфотографи́рует', 'сфотографи́руем', 'сфотографи́руете', 'сфотографи́руют'],
                      'pa': ['сфотографи́ровал', 'сфотографи́ровала', 'сфотографи́ровало', 'сфотографи́ровали']},
 'установить': {'i': 'установи́ть'},
 'оказать': {'np': ['окажу́', 'ока́жешь', 'ока́жет', 'ока́жем', 'ока́жете', 'ока́жут'], 'im': ['окажи́', 'окажи́те']},      # the dictionary has «оказа́ю»
 'записаться': {'np': ['запишу́сь', 'запи́шешься', 'запи́шется', 'запи́шемся', 'запи́шетесь', 'запи́шутся'], 'pa': ['записа́лся', 'записа́лась', 'записа́лось', 'записа́лись'], 'im': ['запиши́сь', 'запиши́тесь']},
 'записываться': {'np': ['запи́сываюсь', 'запи́сываешься', 'запи́сывается', 'запи́сываемся', 'запи́сываетесь', 'запи́сываются'], 'pa': ['запи́сывался', 'запи́сывалась', 'запи́сывалось', 'запи́сывались'], 'im': ['запи́сывайся', 'запи́сывайтесь']},
 'двигаться': {'im': ['дви́гайся', 'дви́гайтесь'], 'n': 'Also дви́гаюсь, дви́гаешься, дви́гается… in everyday speech'},
 'ожидаться': {'np': P3('ожида́ется', 'ожида́ются'), 'pa': ['ожида́лся', 'ожида́лась', 'ожида́лось', 'ожида́лись'], 'n': 'Third person only: ожида́ется / ожида́ются'},
 'ехать': {'im': ['поезжа́й', 'поезжа́йте'], 'n': 'Command: поезжа́й(те); езжа́й is colloquial'},
 'удаться': {'np': P3('уда́стся', 'удаду́тся'), 'pa': ['уда́лся', 'удала́сь', 'удало́сь', 'удали́сь'], 'im': ['', ''], 'n': 'Impersonal: мне удало́сь (+ inf.) — I managed to'},
 'удаваться': {'np': P3('удаётся', 'удаю́тся'), 'im': ['', ''], 'n': 'Impersonal: мне удаётся (+ inf.) — I manage to'},
 'случиться': {'np': P3('случи́тся', 'случа́тся'), 'im': ['', ''], 'n': 'Third person only: что случи́лось?'},
 'случаться': {'np': P3('случа́ется', 'случа́ются'), 'im': ['', ''], 'n': 'Third person only: так случа́ется'},
 'прийтись': {'np': P3('придётся', 'приду́тся'), 'im': ['', ''], 'n': 'Impersonal: мне придётся / пришло́сь (+ inf.) — I will have / had to'},
 'приходиться': {'np': P3('прихо́дится', 'прихо́дятся'), 'im': ['', ''], 'n': 'Impersonal: мне прихо́дится (+ inf.) — I have to'},
 'пожениться': {'np': ['', '', '', 'поже́нимся', 'поже́нитесь', 'поже́нятся'], 'pa': ['', '', '', 'пожени́лись'], 'im': ['', 'пожени́тесь'], 'n': 'Of a couple: plural forms only'},
 'жениться': {'a': 'both', 'n': 'Of a man (на + Prep.); both aspects. Of a couple: пожени́ться'},
 'использовать': {'a': 'both', 'n': 'Both aspects: испо́льзую = I use or I will use'},
 'ликвидировать': {'a': 'both', 'n': 'Both aspects: ликвиди́рую = I eliminate or I will eliminate'},
 'арендовать': {'a': 'both', 'n': 'Both aspects: аренду́ю = I rent or I will rent'},
 'поносить': {'a': 'pf', 'en': 'to carry (around) for a while', 'n': 'по- here means «for a while»'},
 'поводить': {'en': 'to lead (around) for a while', 'n': 'по- here means «for a while»'}, 'повозить': {'en': 'to drive (someone) around for a while', 'n': 'по- here means «for a while»'},
 'побегать': {'n': 'по- here means «for a while»'}, 'засмеяться': {'n': 'за- here means «to start»'},
 'посидеть': {'n': 'по- here means «for a while»'}, 'полежать': {'n': 'по- here means «for a while»'}, 'постоять': {'n': 'по- here means «for a while»'},
 'повисеть': {'n': 'по- here means «for a while»'},      # one policy for the по- verbs of a while: a note, no aspect partner (NO_PAIR)
}
# Glosses of the verb itself where the course entry it came from is a set phrase («оставля́ть чаевы́е») or a different sense.
VERB_EN = {
 'оставлять': 'to leave (behind)', 'оставить': 'to leave (behind)', 'заключать': 'to conclude (a contract, a treaty, a marriage)', 'заключить': 'to conclude (a contract, a treaty, a marriage)',
 'возбуждать': 'to initiate (a case); to arouse, to excite', 'возбудить': 'to initiate (a case); to arouse, to excite',
 'отличаться': 'to differ (from)', 'отличиться': 'to distinguish oneself, to excel', 'нравиться': 'to be pleasing (мне нра́вится — I like)', 'понравиться': 'to be pleasing (мне понра́вилось — I liked)',
 'заболеть': 'to fall ill, to get sick', 'болеть': 'to be sick (ill)',
 'предъявлять': 'to present, to show; предъявля́ть обвине́ние — to charge', 'предъявить': 'to present, to show; предъяви́ть обвине́ние — to charge',
 'признавать': 'to admit, to recognize', 'признать': 'to admit, to recognize', 'сажать': 'to seat; to plant; to jail', 'посадить': 'to seat; to plant; to jail',
 'совершать': 'to commit (a crime); to accomplish', 'совершить': 'to commit (a crime); to accomplish',
 'встречаться': 'to meet (with), to run into; to date (impf. only)', 'встретиться': 'to meet (with), to run into',
 'знакомиться': 'to get acquainted, to meet (for the first time)', 'познакомиться': 'to get acquainted, to meet (for the first time)',
 'выписывать': 'to write out (a prescription); to discharge (from the hospital)', 'выписать': 'to write out (a prescription); to discharge (from the hospital)',
 'задавать': 'to set, to give (a task); задава́ть вопро́с — to ask a question', 'задать': 'to set, to give (a task); зада́ть вопро́с — to ask a question',
 'записываться': 'to sign up, to make an appointment', 'записаться': 'to sign up, to make an appointment',
 'качать': 'to pump; to rock; кача́ть мы́шцы — to build muscles', 'накачать': 'to pump up; накача́ть мы́шцы — to build muscles',
 'накрывать': 'to cover; накрыва́ть на стол — to set the table', 'накрыть': 'to cover; накры́ть на стол — to set the table',
 'оказывать': 'to render, to provide (help)', 'оказать': 'to render, to provide (help)', 'подписывать': 'to sign', 'подписать': 'to sign',
 'применять': 'to apply, to use', 'применить': 'to apply, to use', 'проходить': 'to pass, to go through; to undergo', 'пройти': 'to pass, to go through; to undergo',
 'сказываться': 'to affect, to tell (on)', 'сказаться': 'to affect, to tell (on)', 'внедряться': 'to intrude (into); to permeate', 'внедриться': 'to intrude (into); to permeate',
 'наблюдать': 'to watch, to observe (за + Instr.)', 'вынести': 'to carry out; вы́нести пригово́р — to pass a sentence', 'находиться': 'to be (located)',
 'раскрыть': 'to uncover, to reveal; раскры́ть преступле́ние — to solve a crime', 'перейти': 'to cross, to go over (to)', 'воевать': 'to be at war (with), to fight (against)',
 'вести': 'to lead; to drive (a vehicle)', 'водить': 'to lead; to drive (a vehicle)',
 'повести': 'to set off leading, to lead (somewhere)', 'понести': 'to set off carrying, to carry (somewhere)', 'повезти': 'to set off driving (someone), to take (somewhere) by vehicle',
 'полететь': 'to set off flying, to fly (somewhere)', 'поплыть': 'to set off swimming or sailing',
 'выходить': 'to go out, to exit; выходи́ть за́муж — to marry (of a woman)', 'выйти': 'to go out, to exit; вы́йти за́муж — to marry (of a woman)',
}
# Not aspect partners: multidirectional motion verbs and their delimitative по- verbs, inchoative за- verbs, and жени́ться / пожени́ться.
NO_PAIR = {'водить', 'поводить', 'возить', 'повозить', 'носить', 'поносить', 'бегать', 'побегать', 'смеяться', 'засмеяться', 'жениться', 'пожениться',
           'отличаться', 'отличиться', 'знобить', 'зазнобить', 'тошнить', 'затошнить'}
for k, fx in VERB_FIX.items():
    v = VB.get(k)
    if not v: print('VERB_FIX: no verb', k); continue
    for f, x in fx.items():
        if f[:2] in ('np', 'pa', 'im') and len(f) == 3: v[f[:2]][int(f[2])] = x
        else: v[f] = list(x) if isinstance(x, list) else x
for k, en in VERB_EN.items():
    if k in VB: VB[k]['en'] = en
    else: print('VERB_EN: no verb', k)
for k in NO_PAIR:
    if k in VB: VB[k].pop('p', None)
VB['поставлять'].pop('p', None)                                      # поставля́ть «to supply» is not the partner of поста́вить «to put»
for k, v in VB.items():                                              # one-syllable forms carry no stress mark («брал», «ждут»)
    for f in ('np', 'pa', 'im'): v[f] = [mono(x) if x else x for x in v.get(f) or []]
    if v.get('p') and v['p'] not in VB: v.pop('p')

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
    if e.get('verbs'): extra['v'] = [vk(x) for x in e['verbs'] if vk(x) in VB]
    if extra.get('v') == []: extra.pop('v')
    if e.get('ex'): extra['ex'] = list(e['ex'])                        # the card's own example («(У + Gen.) боле́ть»: у меня́ боли́т голова́)
    if extra: r.append(extra)
    return r
course = {'v': 3, 'built': datetime.date.today().isoformat(), 'mods': MODS, 'lessons': LESS,
          'vocab': {n: [row(e, 0) for e in VOC[n]['v']] for n in sorted(VOC)},
          'extra': {n: [row(e, 2) for e in VOC[n]['x']] for n in sorted(VOC) if VOC[n]['x']},
          'news': {n: [row(e, 2) for e in VOC[n]['n']] for n in sorted(VOC) if VOC[n]['n']},
          'verbs': VB, 'vl': {n: VL[n] for n in sorted(VL) if VL[n]}, 'vx': {n: VX[n] for n in sorted(VX)}}
# Progress is kept by card id: a word card or verb card of the last build that is gone must have an alias, or the build stops.
def card_ids(c):
    out = set('c:' + k for k in c['verbs'])
    for n, rows in c['vocab'].items():
        ids = set()
        for i, r in enumerate(rows):
            x = 'v:%s:%s' % (n, plainr(r[0])); x = x + '#%d' % i if x in ids else x; ids.add(x)
        out |= ids
    return out
prev_p = REPO + '/data/course.json'
prev = json.load(io.open(prev_p, encoding='utf-8')) if os.path.exists(prev_p) else None
# A row that keeps its place but changes its letters (a rewrite above, a notation made the same) is the same card under a new id. Rows never
# move: the Translation sentences point at them by number (W: in tools/content/tr), so a lesson of the same length is compared row by row.
def row_ids(rows, n, kind):
    out, seen = [], set()
    for i, r in enumerate(rows):
        x = cid(int(n), kind, r[0]); x = x + '#%d' % i if kind == 'v' and x in seen else x; seen.add(x); out.append(x)
    return out
MOVED = {}
for sec, kind in (('vocab', 'v'), ('extra', 'x')):
    for n, rows in course[sec].items():
        was = ((prev or {}).get(sec) or {}).get(str(n)) or []
        if len(was) != len(rows): continue
        for o, t in zip(row_ids(was, n, kind), row_ids(rows, n, kind)):
            if o != t: MOVED[o] = t
course['alias'] = {o: t for o, t in {**((prev or {}).get('alias') or {}), **ALIAS, **MOVED}.items() if o not in card_ids(course)}      # an old id in use again is no alias
if prev:
    lost = sorted(i for i in card_ids(prev) - card_ids(course) if i not in course['alias'])
    if lost:
        print('ERROR: these cards of the last build are gone and have no alias (add one to RU_FIX / ALIAS, or the learner loses their progress):')
        for i in lost: print('  ', i)
        sys.exit(1)
os.makedirs(REPO + '/data', exist_ok=True)
# The build date changes only with the content: a rebuild that changes nothing writes the same file (and the app's version stays).
same = lambda c: json.loads(json.dumps({k: v for k, v in c.items() if k != 'built'}, ensure_ascii=False))
if prev and prev.get('built') and same(course) == same(prev): course['built'] = prev['built']
# Write the private ledger after validating the IDs and fixing the build date.
from source_refs import write_refs
write_refs(W, VOC, raw, course, row_ids)
json.dump(course, io.open(REPO + '/data/course.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
used_n = {e['lem'] for n in VOC for k in KINDS for e in VOC[n][k] if e.get('pos') in ('n', '#') and e.get('lem') in DICT_N}
used_a = {e['lem'] for n in VOC for k in KINDS for e in VOC[n][k] if e.get('lem') in DICT_A}
json.dump({'n': {k: DICT_N[k] for k in sorted(used_n)}, 'a': {k: DICT_A[k] for k in sorted(used_a)}},
          io.open(REPO + '/data/dict.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
nv = sum(len(VOC[n]['v']) for n in VOC); nx = sum(len(VOC[n]['x']) for n in VOC); nn = sum(len(VOC[n]['n']) for n in VOC)
print('core', nv, 'extra', nx, 'news', nn, 'verbs', len(VB), 'verb lessons', len(course['vl']), 'nouns', len(used_n), 'adjectives', len(used_a), 'stress fills', len(fills))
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
if 'sub' in REPORT:
    for x in SUB_FOUND: print('  sub L%s: %s -> %s' % x)
if 'vph' in REPORT: print(sorted((k, VB[k]['en']) for k in VPH))
