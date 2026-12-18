"""How often does the length of a choice give the answer away?

A reader who notices that the best answer is usually the longest choice can score well without reading.
This lists, for the passage and quick-read sources in tools/content/lab, how often the best answer (+) is
the longest of the four and how often the weaker one (~) is the shortest. By chance each would be 25%.

  python tools/lab_lengths.py                 the share for every file
  python tools/lab_lengths.py px2.txt e1.txt  the questions of those files where + is the longest, with line numbers
  python tools/lab_lengths.py --apply fixes.txt   rewrite choices: one per line, "file.txt:LINE | new choice text"
                                                  (the reason after // is kept unless the new text brings its own)
"""
import sys, os, io, re, glob
sys.stdout.reconfigure(encoding='utf-8')
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'content', 'lab')
ROLES = '+~-x'

def questions(path):
    out = []; cur = None
    for ln, line in enumerate(io.open(path, encoding='utf-8'), 1):
        t = line.rstrip('\n')
        if t.startswith('? '): cur = {'q': t, 'ln': ln, 'c': {}}; out.append(cur)
        elif cur is not None and t[:2] in ('+ ', '~ ', '- ', 'x ') and t[0] not in cur['c']:
            a, _, w = t[2:].partition('//'); cur['c'][t[0]] = (ln, a.strip(), w.strip())
        elif t.startswith('@') or not t.strip(): cur = None if t.startswith('@') else cur
    return [q for q in out if len(q['c']) == 4]

def share(qs):
    n = len(qs) or 1
    best = sum(1 for q in qs if len(q['c']['+'][1]) >= max(len(c[1]) for c in q['c'].values()))
    weak = sum(1 for q in qs if len(q['c']['~'][1]) <= min(len(c[1]) for c in q['c'].values()))
    return best, weak, n

def main():
    args = sys.argv[1:]
    if args[:1] == ['--apply']:
        edits = {}
        for raw in io.open(args[1], encoding='utf-8'):
            raw = raw.rstrip('\n')
            if not raw.strip() or raw.lstrip().startswith('#'): continue
            m = re.match(r'\s*([\w.]+):(\d+)\s*\|\s*(.+)$', raw)
            if not m: sys.exit('cannot read: ' + raw[:60])
            edits.setdefault(m.group(1), {})[int(m.group(2))] = m.group(3).strip()
        for name, lines in edits.items():
            p = os.path.join(SRC, name); src = io.open(p, encoding='utf-8').read().split('\n')
            for ln, new in lines.items():
                old = src[ln - 1]
                if old[:2] not in ('+ ', '~ ', '- ', 'x '): sys.exit(f'{name}:{ln} is not a choice: {old[:50]}')
                a, sep, w = old[2:].partition('//')
                if sep and '//' not in new: new = new + ' // ' + w.strip()
                src[ln - 1] = old[:2] + new
            io.open(p, 'w', encoding='utf-8', newline='\n').write('\n'.join(src))
            print(name, len(lines), 'choices rewritten')
        return
    if args:
        for name in args:
            qs = questions(os.path.join(SRC, name)); skip = 0
            for q in qs:
                L = {r: len(q['c'][r][1]) for r in ROLES}
                if L['+'] < max(L.values()): continue
                print(f"{name} {q['q']}")
                for r in ROLES: print(f"  {q['c'][r][0]} {r} ({L[r]}) {q['c'][r][1]}" + (f"  // {q['c'][r][2]}" if r != '+' else ''))
            b, w, n = share(qs); print(f'-- {name}: + is the longest in {b} of {n}, ~ is the shortest in {w} of {n}\n')
        return
    tot = [0, 0, 0]
    for p in sorted(glob.glob(os.path.join(SRC, '*.txt'))):
        name = os.path.basename(p)
        if name[0] not in 'pleq': continue
        b, w, n = share(questions(p)); tot = [tot[0] + b, tot[1] + w, tot[2] + n]
        print(f'{name:12} {n:4} questions   + longest {b / n:5.0%}   ~ shortest {w / n:5.0%}')
    print(f"{'all':12} {tot[2]:4} questions   + longest {tot[0] / tot[2]:5.0%}   ~ shortest {tot[1] / tot[2]:5.0%}")

main()
