"""Check the exact build served by GitHub Pages. Standard library only.

The service worker pins a content-addressed manifest. Check both byte for
byte, then request representative resources from each part of the app.
Use --core for every precached resource, or --all for every media file too.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import sys
import time
from urllib.parse import urljoin, quote
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from http.client import IncompleteRead

ROOT = Path(__file__).resolve().parents[1]
DEFAULT = 'https://azayfman.github.io/russian-cards/'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read_url(request):
    # Retry transient transport errors on this file alone. Changed bytes
    # and missing paths are still reported to the release comparison.
    for attempt in range(3):
        try:
            with urlopen(request, timeout=30) as response:
                return response.read()
        except (OSError, IncompleteRead) as exc:
            delay = 1 << attempt
            if isinstance(exc, HTTPError):
                exc.close()
                if exc.code not in (408, 429, 500, 502, 503, 504):
                    raise
                value = exc.headers.get('Retry-After', '')
                if value.isdecimal():
                    delay = max(delay, int(value))
            if attempt == 2 or delay > 30:
                raise
            time.sleep(delay)


def verify(base, scope):
    base = base.rstrip('/') + '/'
    manifest = (ROOT / 'data/assets.json').read_bytes()
    index = json.loads(manifest)
    worker = (ROOT / 'sw.js').read_bytes()
    if sha(manifest)[:16].encode() not in worker or index['ver'].encode() not in worker:
        raise ValueError('Service worker and manifest differ locally. Run python tools/build_site.py.')
    print(f"Checking {base} against {index['ver']}", flush=True)
    print('assets.json SHA-256', sha(manifest))
    print('sw.js SHA-256', sha(worker))
    hashes = {**index['coreHashes'], **index['hashes']}

    def check(path):
        try:
            url = urljoin(base, quote(path))
            request = Request(url, headers={'User-Agent':'Russian-Cards-build-check/1',
                                            'Cache-Control':'no-cache'})
            data = read_url(request)
            local = (ROOT / path).read_bytes()
            if local != data:
                return f'{path} differs on server (received {sha(data)})'
            if path in hashes and sha(data)[:16] != hashes[path]:
                return f'{path} disagrees with the manifest'
        except (OSError, IncompleteRead) as exc:
            return f'{path} {exc}'
        return ''

    for path in ['sw.js', 'data/assets.json']:
        if problem := check(path):
            print(problem, file=sys.stderr)
            return False
    paths = ['index.html','js/launch.js','js/main.js','js/audio.js','js/grading.js','js/today.js',
             'css/app.css','data/card-examples.json','data/prompts.json','data/speech.json',
             'audio/replies/18.mp3','data/lab/p18.json','themes/abbey/thumb.webp','data/readings.json',
             next(p for p in index['lazy'] if p.startswith('audio/reading/'))]
    for lang in ('ru', 'en'):
        paths.append(next(p for p in index['lazy'] if p.startswith('audio/speech/' + lang)))
    if scope == 'core':
        paths = list(index['coreHashes'])
    elif scope == 'all':
        paths = list(hashes) + [str(p.relative_to(ROOT)) for p in sorted((ROOT/'voice').iterdir()) if p.suffix in {'.onnx','.bin','.wasm'}]
    with ThreadPoolExecutor(max_workers=4) as pool:
        errors = [e for e in pool.map(check, paths) if e]
    if errors:
        print('\n'.join(errors[:12]), file=sys.stderr)
        print(f'{len(errors)} of {len(paths)} files failed', file=sys.stderr)
        return False
    print(f'Verified {len(paths)} resources plus service worker and asset manifest.')
    return True


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default=DEFAULT)
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--core', dest='scope', action='store_const', const='core')
    group.add_argument('--all', dest='scope', action='store_const', const='all')
    parser.add_argument('--wait', type=int, default=0, help='Seconds to allow a deployment to propagate')
    args = parser.parse_args()
    end = time.monotonic() + args.wait
    while not verify(args.url, args.scope):
        remaining = end - time.monotonic()
        if remaining <= 0:
            sys.exit(1)
        time.sleep(min(20, remaining))
