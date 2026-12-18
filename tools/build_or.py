"""Build the Dictionary mode's data from OpenRussian's ranked word list.

    python tools/build_or.py <api folder> [<folder with OpenRussian's verbs.csv>]

<api folder> holds the pages saved by fetch_or_api.py (kept outside the repository): pages/ (the whole list in
frequency order), pages-nouns/ (for gender) and pages-expressions/ (which entries are set phrases).
Writes data/or/index.json and data/or/w00.json ... (words in frequency order, split by rank).

A word row is [id, rank, ru, en, cat, level, x, partner]:
  ru      the word with a combining acute after the stressed vowel, as everywhere in the app
  en      every translation OpenRussian gives, "; " between senses (the first part of each sense is the short gloss)
  cat     index into index.cats            level   0 = none, 1..6 = A1..C2
  x       nouns: m, f, n or c (common gender); verbs: i, p or b (both aspects); otherwise ""
  partner verbs: the aspect partner(s), if known; left out when empty
Words without an English translation are left out (they cannot be studied).  Data: OpenRussian.org, CC BY-SA 4.0.
"""
import csv, glob, io, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = sys.argv[1]
CSV = sys.argv[2] if len(sys.argv) > 2 else None
OUT = os.path.join(ROOT, 'data', 'or')
os.makedirs(OUT, exist_ok=True)


def pages(d):
    out = []
    for f in sorted(glob.glob(os.path.join(API, d, '*.json'))):
        out += json.load(io.open(f, encoding='utf-8'))['result']['entries']
    return out


ALL = pages('pages')
if len(ALL) < 80000:
    sys.exit('the word list looks incomplete: %d entries' % len(ALL))
gender = {w['wordId']: (w.get('props') or {}).get('gender') for w in pages('pages-nouns')}
phrases = {w['wordId'] for w in pages('pages-expressions')}
aspect = {}
if CSV:
    for r in csv.DictReader(io.open(os.path.join(CSV, 'verbs.csv'), encoding='utf-8'), delimiter='\t'):
        aspect.setdefault(r['bare'], (r['aspect'], r['partner']))

CATS = [['noun', 'Nouns'], ['verb', 'Verbs'], ['adj', 'Adjectives'], ['part', 'Participles'], ['adv', 'Adverbs'], ['pron', 'Pronouns'],
        ['prep', 'Prepositions'], ['num', 'Numerals'], ['phrase', 'Phrases'], ['other', 'Conjunctions, particles and other words']]
CI = {c[0]: i for i, c in enumerate(CATS)}
POS = {'noun': 'noun', 'verb': 'verb', 'adjective': 'adj', 'adverb': 'adv', 'pronoun': 'pron', 'preposition': 'prep', 'numeral': 'num', 'other': 'other'}
LEVELS = ['', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']
BANDS = [['f1', 'Top 500', 1, 500], ['f2', '501 to 1,000', 501, 1000], ['f3', '1,001 to 2,000', 1001, 2000], ['f4', '2,001 to 5,000', 2001, 5000],
         ['f5', '5,001 to 10,000', 5001, 10000], ['f6', '10,001 to 20,000', 10001, 20000], ['f7', '20,001 to 50,000', 20001, 50000], ['f8', 'Rarer than 50,000', 50001, 10 ** 9]]
CUTS = [0, 1000, 2000, 5000, 10000, 20000, 30000, 40000, 50000, 60000, 70000, 80000, 10 ** 9]
PARTICIPLE = re.compile(r'(ющий|ущий|ащий|ящий|вший|ший|ющийся|ущийся|ащийся|ящийся|вшийся|шийся|емый|имый|омый)$')
VOWELS = 'аеёиоуыэюяАЕЁИОУЫЭЮЯ'


def stress(s):
    """OpenRussian writes an apostrophe after the stressed vowel; the app uses a combining acute."""
    out = []
    for i, ch in enumerate(s):
        if ch == "'":
            if out and out[-1] in VOWELS and out[-1] not in 'ёЁ':
                out.append('\u0301')
        else:
            out.append(ch)
    return ''.join(out)


def cat_of(w):
    if w['wordId'] in phrases or ' ' in w['bare']:
        return 'phrase'
    c = POS.get(w['pos'], 'other')
    # A long tail of the list is participles filed as adjectives. Common ones (следующий, бывший, любимый) are adjectives in
    # their own right, so only the rare ones are set apart.
    if c == 'adj' and w['rank'] > 10000 and not w['level'] and PARTICIPLE.search(w['bare']):
        return 'part'
    return c


rows, skipped = [], 0
for w in ALL:
    tr = [' '.join(t.split()) for t in (w.get('translations') or []) if t and t.strip()]
    if not tr:
        skipped += 1
        continue
    cat = cat_of(w)
    x, partner = '', ''
    if w['pos'] == 'noun':
        x = {'m': 'm', 'f': 'f', 'n': 'n', 'both': 'c'}.get(gender.get(w['wordId']), '')
    elif w['pos'] == 'verb' and w['bare'] in aspect:
        a, p = aspect[w['bare']]
        x = {'imperfective': 'i', 'perfective': 'p', 'both': 'b'}.get(a, '')
        partner = ', '.join(q.strip() for q in re.split(r'[;,]', p) if q.strip(' -'))
    row = [w['wordId'], w['rank'], stress(w['accented'] or w['bare']), '; '.join(tr), CI[cat], LEVELS.index(w['level']) if w['level'] in LEVELS else 0, x]
    if partner:
        row.append(partner)
    rows.append(row)

band_of = lambda rank: next(i for i, b in enumerate(BANDS) if b[2] <= rank <= b[3])
grid = [[[0] * len(LEVELS) for _ in BANDS] for _ in CATS]
for r in rows:
    grid[r[4]][band_of(r[1])][r[5]] += 1

for f in glob.glob(os.path.join(OUT, 'w*.json')):
    os.remove(f)
chunks, total_bytes = [], 0
for i in range(len(CUTS) - 1):
    part = [r for r in rows if CUTS[i] < r[1] <= CUTS[i + 1]]
    if not part:
        continue
    name = 'w%02d.json' % i
    data = json.dumps({'lo': part[0][1], 'hi': part[-1][1], 'w': part}, ensure_ascii=False, separators=(',', ':'))
    io.open(os.path.join(OUT, name), 'w', encoding='utf-8', newline='\n').write(data)
    total_bytes += len(data.encode('utf-8'))
    chunks.append([name, part[0][1], part[-1][1], len(part)])

index = {
    'v': 1, 'source': 'OpenRussian.org', 'licence': 'CC BY-SA 4.0', 'total': len(rows), 'listed': len(ALL), 'skipped': skipped,
    'cats': [[c[0], c[1], sum(sum(l) for l in grid[i])] for i, c in enumerate(CATS)],
    'levels': [[l or 'none', sum(grid[c][b][i] for c in range(len(CATS)) for b in range(len(BANDS)))] for i, l in enumerate(LEVELS)],
    'bands': [[b[0], b[1], b[2], min(b[3], len(ALL)), sum(sum(grid[c][i]) for c in range(len(CATS)))] for i, b in enumerate(BANDS)],
    'chunks': chunks, 'grid': grid,
}
json.dump(index, io.open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
print('%d words in %d files, %.1f MB; %d listed words have no translation and were left out' % (len(rows), len(chunks), total_bytes / 1048576, skipped))
for c in index['cats']:
    print('  %-8s %6d  %s' % (c[0], c[2], c[1]))
print('  levels', index['levels'])
print('  bands', [(b[1], b[4]) for b in index['bands']])
