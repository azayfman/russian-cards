"""Which of a lesson's words do the translation sentences practise?

    python tools/tr_words.py LESSON [FILE ...]

Lists the numbered words of the lesson (the numbers of data/course.json, as in the lesson packets) that no W: line
names. With no FILE it reads every tools/content/tr/t<LESSON>*.txt. Also reports W: numbers that do not exist.
"""
import glob, io, json, os, re, sys

sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
n = sys.argv[1]
files = sys.argv[2:] or sorted(glob.glob(os.path.join(ROOT, 'tools/content/tr', 't%s[a-z].txt' % n)) + glob.glob(os.path.join(ROOT, 'tools/content/tr', 't%s.txt' % n)))
vocab = json.load(io.open(os.path.join(ROOT, 'data/course.json'), encoding='utf-8'))['vocab']
words = vocab.get(n)
if words is None:
    sys.exit('no lesson ' + n)
used, bad, items = {}, [], 0
for f in files:
    for ln, line in enumerate(io.open(f, encoding='utf-8-sig').read().splitlines(), 1):
        line = line.strip()
        if line.startswith('R:'):
            items += 1
        m = re.match(r'W:\s*(.*)$', line)
        if not m:
            continue
        for tok in re.split(r'[\s,]+', m.group(1).strip()):
            if not tok:
                continue
            les, _, num = tok.rpartition('.')
            les = les or n
            if not num.isdigit() or les not in vocab or int(num) >= len(vocab[les]):
                bad.append('%s:%d: W: %s is not a word number of lesson %s' % (os.path.basename(f), ln, tok, les))
            elif les == n:
                used[int(num)] = used.get(int(num), 0) + 1
for b in bad:
    print(b)
missing = [i for i in range(len(words)) if i not in used]
print('lesson %s: %d words, %d named on a W: line in %d item(s) of %s' % (n, len(words), len(used), items, ', '.join(os.path.basename(f) for f in files) or 'no files'))
if missing:
    print('NOT practised yet:')
    for i in missing:
        print('  %3d  %s = %s' % (i, words[i][0].replace('\u0301', ''), words[i][1]))
else:
    print('every word of the lesson is practised')
sys.exit(1 if bad else 0)
