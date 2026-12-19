"""Line-based extraction of every vocabulary list in the DLI Russian Basic Course PDFs.
Output: {lessonId: {'vocab': [row...], 'extra': [row...]}} where row = {c:[ru,en], x:[xru,xen], y, p, b}
Lesson ids: 1..38, thematic units 101..109.   Usage: extract3.py <textbook_dir> <out.json>"""
import sys, re, glob, json, os, pymupdf
sys.stdout.reconfigure(encoding='utf-8')
src, out = sys.argv[1], sys.argv[2]
HEAD_X = re.compile(r'In Lesson (\d+) you (?:have come across|learned) the following words')
HEAD_V = re.compile(r'(?:Vocabulary \(Lesson (\d+)\)|Словарь \(Урок (\d+)\))')
BODY_SKIP = re.compile(r'^(Enter a checkmark|Suggestion:|Cover each English|Русско-английский словарь$)')
res = {}
for bi, pdf in enumerate(sorted(glob.glob(src + '/*.pdf')), 1):
    doc = pymupdf.open(pdf); cur = None; kind = None
    name = os.path.basename(pdf)
    for pi, page in enumerate(doc):
        W, H = page.rect.width, page.rect.height
        lines = []
        for b in page.get_text('dict')['blocks']:
            for l in b.get('lines', []):
                t = ''.join(s['text'] for s in l['spans']).strip()
                if not t: continue
                x0, y0, x1, y1 = l['bbox']
                lines.append({'x': x0, 'y': (y0 + y1) / 2, 't': t})
        hf = [l['t'] for l in lines if l['y'] < H * 0.075 or l['y'] > H * 0.92]
        body = [l for l in lines if not (l['y'] < H * 0.075 or l['y'] > H * 0.92)]
        lesson = None; auto = False
        for t in hf:
            m = re.fullmatch(r'Lesson (\d+)\. Vocabulary', t) or re.fullmatch(r'Урок (\d+)\. Словарь', t)
            if m: lesson = int(m.group(1))
        if lesson is None and 'Словарь' in hf:
            for t in hf:
                m = re.fullmatch(r'Урок (\d+)', t)
                if m: lesson = int(m.group(1))
        if lesson is None and 'Русско-английский словарь' in hf:
            for t in hf:
                m = re.fullmatch(r'Тематический [Уу]рок (\d+)', t)
                if m: lesson = 100 + int(m.group(1)); auto = True
        if lesson is None: cur = None; kind = None; continue
        if lesson != cur: cur = lesson; kind = 'vocab' if auto else None
        body.sort(key=lambda l: (round(l['y']), l['x']))
        rows = []
        for l in body:
            if HEAD_X.search(l['t']): kind = 'extra'; continue
            if HEAD_V.search(l['t']): kind = 'vocab'; continue
            if kind is None or BODY_SKIP.match(l['t']): continue
            col = 1 if l['x'] > W * 0.47 else 0
            if rows and abs(rows[-1]['y'] - l['y']) < 4 and rows[-1]['k'] == kind:
                r = rows[-1]
                if r['c'][col] is None: r['c'][col] = l['t']; r['x'][col] = round(l['x'], 1)
                else: r['c'][col] += ' ' + l['t']
            else:
                r = {'y': round(l['y'], 1), 'k': kind, 'c': [None, None], 'x': [None, None], 'p': pi + 1, 'b': bi, 'file': name}
                r['c'][col] = l['t']; r['x'][col] = round(l['x'], 1); rows.append(r)
        L = res.setdefault(cur, {'vocab': [], 'extra': [], 'src': name})
        for r in rows: L[r.pop('k')].append(r)
json.dump(res, open(out, 'w', encoding='utf-8'), ensure_ascii=False)
for n in sorted(res): print(n, 'vocab', len(res[n]['vocab']), 'extra', len(res[n]['extra']), '|', res[n]['src'][:28], '| pages', sorted({r['p'] for r in res[n]['vocab'] + res[n]['extra']}))
