"""Build lesson-level, independently decodable sentence clips. See audio/reading/README.md."""
import argparse
from concurrent.futures import ProcessPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import time

from build_speech import MODELS, RATE

DMITRI = ('ru_RU-dmitri-medium', '9ed9941bac7373f2ec1be36627e0e71a349a59ca5522d4363fd50701db05193a',
          'c3741c9c1558fc38e902fd80d39155c32a7d019d7d17e3a43eac66b7bd3fbe09')


def setup(work):
    import onnxruntime as ort
    from piper_tts import PiperVoice
    from piper_tts.config import PiperConfig
    global voices
    voices = []
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = opts.inter_op_num_threads = 1
    ort.set_seed(71)
    for name, model, config in (MODELS['ru'], DMITRI):
        path = work / (name+'.onnx')
        cfg = work / (name+'.onnx.json')
        if sha256(path.read_bytes()).hexdigest() != model or sha256(cfg.read_bytes()).hexdigest() != config:
            raise ValueError('Check model '+name)
        session = ort.InferenceSession(str(path), sess_options=opts, providers=['CPUExecutionProvider'])
        voices.append(PiperVoice(session, PiperConfig.from_dict(json.loads(cfg.read_text()))))


def render(task):
    from piper_tts import SynthesisConfig
    import numpy as np
    import lameenc
    line, alt, path = task
    chunks = []
    config = SynthesisConfig(noise_scale=.46, noise_w_scale=.29, length_scale=1.01)
    for speech in voices[alt].synthesize(line, config):
        x = speech.audio_float_array
        active = np.flatnonzero(np.abs(x) > .005)
        if speech.sample_rate != RATE or len(active) < 100 or not np.all(np.isfinite(x)):
            raise ValueError('Bad audio for '+line)
        if chunks:
            chunks.append(np.zeros(int(RATE*.26)))
        chunks.append(x[max(0, active[0]-1050):active[-1]+2100])
    x = np.concatenate(chunks)
    x *= min(.84 / np.max(np.abs(x)), .125 / np.sqrt(np.mean(x*x)))
    x[:110] *= np.linspace(0, 1, 110)
    x[-110:] *= np.linspace(1, 0, 110)
    enc = lameenc.Encoder()
    enc.set_in_sample_rate(RATE)
    enc.set_channels(1)
    enc.set_bit_rate(40)
    enc.set_quality(3)
    data = enc.encode(np.rint(x*32767).astype('<i2').tobytes()) + enc.flush()
    tmp = path.with_suffix('.tmp')
    tmp.write_bytes(data)
    tmp.replace(path)


def path_for(work, row):
    key = str(row['alt']) + row['line']
    return work / (sha256(key.encode()).hexdigest()[:32]+'.mp3')


def pack(work, rows):
    folder = Path('audio/reading')
    folder.mkdir(exist_ok=True)
    index = {'packs': [], 'lines': {}, 'lessons': {}}
    files = set()
    def flush(n, buf):
        name = str(n)+'-'+sha256(buf).hexdigest()[:16]
        path = folder / (name+'.mp3')
        path.write_bytes(buf)
        files.add(path)
        index['packs'].append(name)
        buf.clear()
    data = bytearray()
    prev = None
    for row in sorted(rows, key=lambda r: str(r['lessons'][0])):
        lesson = row['lessons'][0]
        b = path_for(work,row).read_bytes()
        if len(b) < 800 or b[0] != 255 or len(b) > 360000:
            raise ValueError(row['text'])
        if data and (len(data)+len(b) > 350000 or lesson != prev):
            flush(prev,data)
        prev = lesson
        start = len(data)
        data.extend(b)
        i = len(index['packs'])
        index['lines'][row['text']] = [i, start, len(data)] + (['dmitri'] if row['alt'] else [])
        for n in row['lessons']:
            index['lessons'].setdefault(n,set()).add(i)
    if data:
        flush(prev,data)
    for path in folder.glob('*.mp3'):
        if path not in files:
            path.unlink()
    index['lessons'] = {n: sorted(ids) for n,ids in index['lessons'].items()}
    Path('data/readings.json').write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':')))
    print(len(rows), 'lines in', len(files), 'packs')


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('work', type=Path)
    ap.add_argument('--jobs',type=int,default=3)
    ap.add_argument('--render',action='store_true')
    ap.add_argument('--skip-numbers',action='store_true')
    args = ap.parse_args()
    rows = json.loads(subprocess.check_output(['node','tools/reading_lines.mjs']))
    clips = args.work / 'sentences'
    clips.mkdir(exist_ok=True,parents=True)
    if args.render:
        todo = {}
        for row in rows:
            path = path_for(clips,row)
            if not path.exists() and not (args.skip_numbers and re.search(r'\d',row['text'])):
                todo[path] = (row['line'],row['alt'],path)
        print(len(todo),'to render',flush=True)
        start = time.time()
        with ProcessPoolExecutor(args.jobs,initializer=setup,initargs=(args.work,)) as pool:
            for i, _ in enumerate(pool.map(render,todo.values(),chunksize=4),1):
                if i % 200 == 0:
                    print(i, round(time.time()-start,1),'s',flush=True)
    if not args.skip_numbers:
        pack(clips,rows)
