"""Print a lesson's word list in one block, for writing Texts content.    python tools/lab_vocab.py 19 [21 ...]"""
import json, sys, io, os
sys.stdout.reconfigure(encoding='utf-8'); os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
c = json.load(io.open('data/course.json', encoding='utf-8')); A = '́'
for n in sys.argv[1:]:
    v = c['vocab'].get(n, []); x = c['extra'].get(n, [])
    print(f'--- {n} {c["lessons"][n]["en"]}: ' + '; '.join(r[0].replace(A, '') + ' =' + r[1][:26] for r in v))
    if x: print('   came across: ' + ', '.join(r[0].replace(A, '') for r in x))
    print('   verbs: ' + ', '.join(c['vl'].get(n, [])))
