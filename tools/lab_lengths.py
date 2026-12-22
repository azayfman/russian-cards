"""How often does the length of a choice give the answer away?

A reader who notices that the best answer is usually the longest choice, or the second longest, can score well
without reading. This lists, for the passage and quick-read sources in tools/content/lab, where the best answer (+)
falls when the four choices are ranked by length (1 the longest, 4 the shortest), how often + and the tempting - are
the two longest, and how often the near miss ~ is the shortest. By chance each rank would be 25%, the two longest
being + and - about 17%; "always pick the second longest" scores the share of + at rank 2.

  python tools/lab_lengths.py                 the shares for every file
  python tools/lab_lengths.py px2.txt e1.txt  the questions of those files where + is the longest or second longest, with line numbers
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

def rank(q, r):      # 1 for the longest choice; a tie counts against the role
    L = {x: len(q['c'][x][1]) for x in ROLES}
    return 1 + sum(1 for x in ROLES if x != r and L[x] > L[r])
def share(qs):
    n = len(qs) or 1
    best = sum(1 for q in qs if rank(q, '+') == 1)
    weak = sum(1 for q in qs if len(q['c']['~'][1]) <= min(len(c[1]) for c in q['c'].values()))
    return best, weak, n
def ranks(qs):
    """[+ at rank 1, 2, 3, 4], + and - the two longest, ~ the shortest, number of questions"""
    r = [0, 0, 0, 0]
    for q in qs: r[min(rank(q, '+'), 4) - 1] += 1
    top2 = sum(1 for q in qs if {x for x in ROLES if rank(q, x) <= 2} == {'+', '-'})
    return r, top2, share(qs)[1], len(qs) or 1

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
                if rank(q, '+') > 2: continue
                print(f"{name} {q['q']}   (+ is the {'longest' if rank(q, '+') == 1 else 'second longest'})")
                for r in ROLES: print(f"  {q['c'][r][0]} {r} ({L[r]}) {q['c'][r][1]}" + (f"  // {q['c'][r][2]}" if r != '+' else ''))
            r, t2, w, n = ranks(qs); print(f'-- {name}: + by length rank {r[0]}/{r[1]}/{r[2]}/{r[3]} of {n}, + and - the two longest in {t2}, ~ the shortest in {w}\n')
        return
    tot = [0, 0, 0, 0, 0, 0, 0]
    line = lambda name, r, t2, w, n: print(f"{name:12} {n:4} questions   + at rank 1 {r[0] / n:4.0%}  2 {r[1] / n:4.0%}  3 {r[2] / n:4.0%}  4 {r[3] / n:4.0%}   +- the two longest {t2 / n:4.0%}   ~ shortest {w / n:4.0%}")
    for p in sorted(glob.glob(os.path.join(SRC, '*.txt'))):
        name = os.path.basename(p)
        if name[0] not in 'pleq': continue
        r, t2, w, n = ranks(questions(p)); tot = [a + b for a, b in zip(tot, r + [t2, w, n])]
        line(name, r, t2, w, n)
    line('all', tot[:4], tot[4], tot[5], tot[6] or 1)

main()
