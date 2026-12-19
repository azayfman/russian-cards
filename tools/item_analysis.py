"""Offline item analysis. The optional backup never leaves this computer.

python tools/item_analysis.py
python tools/item_analysis.py --backup /path/to/backup.json --minimum 10
python tools/item_analysis.py --packet /tmp/reader.md --sample 20
"""
from argparse import ArgumentParser
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
from random import Random
import re
from statistics import mean

LAB = Path(__file__).resolve().parents[1] / 'data/lab'
LABEL = {'p':'Passages', 'q':'Quick reads', 'l':'Listening', 'e':'Reading exams'}


def items():
    for path in sorted(LAB.glob('*.json')):
        if not re.fullmatch('[qple]x?[0-9]+p?', path.stem):
            continue
        family = path.stem[0]
        for row in json.loads(path.read_text(encoding='utf-8'))['items']:
            if family == 'q':
                questions = [(row[1],row[4],row[5])]
                ref, passage = row[0], row[2]
            else:
                questions = row['q']
                ref = row['id']
                passage = '\n\n'.join(' '.join(p) for p in row['ru'])
            prefix = path.stem + ':' + ref
            # Keep entire passages together in a reproducible editorial sample.
            group = 'sample' if sha256(prefix.encode()).digest()[0] < 51 else 'rest'
            for i, question in enumerate(questions):
                options = [o[0] if isinstance(o,list) else o for o in question[2]]
                yield family,group,f'{prefix}:{i}',passage,question[1],options


def score(values):
    # Expected result of breaking ties uniformly. Source role zero is best.
    high = max(values)
    return (1 / values.count(high)) if values[0] == high else 0


def signals(options):
    return [score([sum(c in ',;:—' for c in o) for o in options]),
            score([len(o.split()) for o in options]), 1/len(options)]


def summary(records):
    print('Expected accuracy from formatting alone, random ties')
    print(f'{"Family":<17} {"Subset":<7} {"N":>5} {"Punctuation":>11} {"Most words":>11} {"Chance":>8}')
    for family, name in LABEL.items():
        for sub in ['all','sample','rest']:
            scores=[signals(opts) for f,group,_,_,_,opts in records if family==f and (sub=='all' or sub==group)]
            if scores:
                punct,words,chance = map(mean, zip(*scores))
                print(f'{name:<17} {sub:<7} {len(scores):5} {punct:11.1%} {words:11.1%} {chance:8.1%}')


def choices(records, path, minimum):
    counts=json.loads(path.read_text(encoding='utf-8')).get('lab',{}).get('choices',{})
    stats = defaultdict(list)
    print('Unselected source roles for questions with at least',minimum,'submissions')
    print('These are attempts, which may include the same learner more than once.')
    for family,_,ref,*_ in records:
        for key in [ref] + (['h'+ref[1:]] if family=='q' else []):
            row=counts.get(key,[])
            if len(row)!=4 or not all(type(v) is int and 0<=v<=1000000 for v in row) or sum(row)<minimum:
                continue
            missing = [i for i in (1,2,3) if not row[i]]
            stats[key[0]].append(len(missing))
            if missing:
                print(key, sum(row),'submissions, unselected roles', ', '.join(map(str,missing)))
    if not stats:
        print('No questions with enough attempts yet.')
    for family, result in stats.items():
        print(LABEL.get(family,'Quick listening'),len(result),'questions,',sum(result),'unselected foils')


def packet(records, out, n):
    # No key, translations or role labels in the reviewer's copy. Never include
    # learner answers from a backup. Re-run with --key to reveal the answers.
    rng=Random(78791)
    candidates=[r for r in records if r[1]=='sample' and r[0]!='l']
    sample=rng.sample(candidates,min(n,len(candidates)))
    content=['# Russian reading review',
        'Choose the best answer. Quote the words that support it. Flag a second defensible choice or a formatting clue.']
    key=[]
    for i,(_,_,ref,passage,question,options) in enumerate(sample,1):
        order=list(range(len(options)))
        rng.shuffle(order)
        content.extend([f'## {i}. {question}',passage,
                        '\n'.join(f'{chr(65+j)}. {options[k]}  ' for j,k in enumerate(order))])
        key.append(f'{i}. {ref} {chr(65+order.index(0))}')
    if out:
        with out.open('x',encoding='utf-8') as stream:
            stream.write('\n\n'.join(content)+'\n')
    return key


if __name__ == '__main__':
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('--backup',type=Path)
    parser.add_argument('--minimum',type=int,default=10)
    parser.add_argument('--packet',type=Path)
    parser.add_argument('--sample',type=int,default=20)
    parser.add_argument('--key',action='store_true')
    args=parser.parse_args()
    records=list(items())
    summary(records)
    if args.backup:
        choices(records,args.backup,max(1,args.minimum))
    if args.packet or args.key:
        answers=packet(records,args.packet,max(1,args.sample))
        if args.key:
            print('\n'.join(answers))
