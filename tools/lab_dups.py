"""Show each pair of repeated sentences that build_lab.py reports.    python tools/lab_dups.py <OpenRussian folder>"""
import subprocess, sys, re, io, os
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); sys.stdout.reconfigure(encoding='utf-8')
out = subprocess.run([sys.executable, '-I', 'tools/build_lab.py', sys.argv[1], 'report'], capture_output=True, text=True, encoding='utf-8').stdout
for m in re.finditer(r'PROBLEM (\S+?):(\d+): the same (?:sentence|text|passage) as (\S+?):(\d+)', out):
    for f, n in ((m.group(1), int(m.group(2))), (m.group(3), int(m.group(4)))):
        print(f'{f}:{n}\t' + io.open('tools/content/lab/' + f, encoding='utf-8').read().split('\n')[n - 1])
    print()
