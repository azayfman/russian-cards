"""Render public flashcard prompts offline, or pack existing clips for the site.

Run from the repository root. Normal site builds use the checked-in files.
See audio/speech/README.md for models, dependencies and review instructions.
"""
import argparse
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess

MODELS = {
    'ru': ('ru_RU-denis-medium', '879bc365cb14d1380e3f5ed6044162ccf54c99f6161871569b7f830aec3ce841',
           '5891b94580ae739a8cdc5d17591db6800333f85164d13599aca893883d99b9eb'),
    'en': ('en_US-joe-medium', 'abf4b998e34045cbd00eaf050de2de620f81ded6eb8b85a24b022a1c2b3f08d2',
           '9b91a652090ffa8a49e36569afa9acc8ead2b3a22a950e8e6ca11914f3e85d56')
}
RATE = 22050
# These spellings are only for the speech engine. Keep the course's stress
# marks, including in words where the standard dictionary stress differs.
RU = {
    'ПВО': 'пэ-вэ-о́', 'ООН': 'о́-о́-э́н', 'США': 'сэ-шэ-а́',
    'МЧС': 'э́м-чэ-э́с', 'ЧС': 'чэ-э́с', 'ЧП': 'чэ-пэ́', 'Ф.И.О.': 'э́ф-и́-о́',
}
# English glosses sometimes include a Russian collocation between senses.
# Switch voices for the collocation, preserving all of the gloss.
EN = {'smbd.': 'somebody', 'smb.': 'somebody', 'smth.': 'something',
      'Mr.': 'Mister', 'Mrs.': 'Missus', 'Ms.': 'Miz', '5 - 20': 'five to twenty',
      'POW': 'P O W', 'TDY': 'T D Y', 'UAV': 'U A V', 'PT': 'P T'}


def parts(lang, line):
    if lang == 'ru':
        for k, v in RU.items():
            line = line.replace(k, v)
        # With explicit stress eSpeak can pronounce г literally in -ого/-его.
        line = re.sub(r'(?<!мн)([ое]́?)го(́?)(?=[ ,.!?]|$)', r'\1во\2', line)
        yield 'ru', line
    else:
        for k, v in EN.items():
            line = line.replace(k, v)
        for part in re.split(r'([А-Яа-яЁё]+(?: [А-Яа-яЁё]+)*)', line):
            part = part.strip(' ;—')
            if part:
                yield 'ru' if re.match('[А-Яа-яЁё]', part) else 'en', part


def clip_path(work, lang, line):
    key = json.dumps(list(parts(lang, line)), ensure_ascii=False)
    return work / (lang + '-' + sha256(key.encode()).hexdigest()[:20] + '.mp3')


def setup(work):
    import onnxruntime as ort
    from piper_tts import PiperVoice
    from piper_tts.config import PiperConfig
    global voices
    voices = {}
    options = ort.SessionOptions()
    options.intra_op_num_threads = options.inter_op_num_threads = 1
    ort.set_seed(37)
    for lang, (name, model, config) in MODELS.items():
        path = work / (name + '.onnx')
        conf = work / (name + '.onnx.json')
        if sha256(path.read_bytes()).hexdigest() != model or sha256(conf.read_bytes()).hexdigest() != config:
            raise ValueError('Unexpected model or configuration for ' + name)
        session = ort.InferenceSession(str(path), sess_options=options, providers=['CPUExecutionProvider'])
        voices[lang] = PiperVoice(session, PiperConfig.from_dict(json.loads(conf.read_bytes())))


def render(task):
    from piper_tts import SynthesisConfig
    import numpy as np
    import lameenc
    lang, text, path = task
    chunks = []
    for speaker, line in parts(lang, text):
        voice = voices[speaker]
        config = SynthesisConfig(noise_scale=.42, noise_w_scale=.25)
        for speech in voice.synthesize(line, config):
            if speech.sample_rate != RATE:
                raise ValueError('Unexpected rate')
            x = speech.audio_float_array
            active = np.flatnonzero(np.abs(x) > .006)
            if len(active) < 100 or not np.all(np.isfinite(x)):
                raise ValueError('Empty speech for ' + text)
            x = x[max(0, active[0]-1100):active[-1]+1900]
            if chunks:
                chunks.append(np.zeros(int(RATE * .23)))
            chunks.append(x)
    x = np.concatenate(chunks)
    # Match the average level of the volunteer recordings, with headroom.
    x *= min(.83 / np.max(np.abs(x)), .13 / np.sqrt(np.mean(x*x)))
    x[:110] *= np.linspace(0, 1, 110)
    x[-110:] *= np.linspace(1, 0, 110)
    enc = lameenc.Encoder()
    enc.set_in_sample_rate(RATE)
    enc.set_channels(1)
    enc.set_bit_rate(48 if lang == 'ru' else 40)
    enc.set_quality(2)
    encoded = enc.encode(np.rint(x*32767).astype('<i2').tobytes()) + enc.flush()
    tmp = path.with_suffix('.tmp')
    tmp.write_bytes(encoded)
    tmp.replace(path)


def pack(lines, lessons, work):
    # Each slice is independently decodable. Keep download requests small
    # without decoding minutes of audio into memory for a single word.
    folder = Path('audio/speech')
    folder.mkdir(exist_ok=True)
    index = {'packs': [], 'ru': {}, 'en': {}}
    for lang, rows in lines.items():
        by_lesson = defaultdict(list)
        for text, lesson in rows:
            by_lesson[lesson].append(text)
        for lesson, words in sorted(by_lesson.items()):
            data = bytearray()
            for i, text in enumerate(words):
                if i % 32 == 0:
                    data.clear()
                start = len(data)
                b = clip_path(work, lang, text).read_bytes()
                if len(b) < 700 or b[0] != 255:
                    raise ValueError('Invalid MP3 for ' + text)
                data.extend(b)
                index[lang][text] = [len(index['packs']), start, len(data)]
                if i % 32 == 31 or i == len(words)-1:
                    name = f'{lang}{lesson}-{sha256(data).hexdigest()[:16]}'
                    index['packs'].append(name)
                    (folder / (name+'.mp3')).write_bytes(data)
    # Include every use of a shared word, even if its clip belongs to a
    # different lesson. This also avoids loading dict.json at app launch.
    index['lessons'] = {}
    for lesson, prompts in lessons.items():
        packs = {index[lang][text][0] for lang in lines for text in prompts[lang]}
        index['lessons'][lesson] = {'native': prompts['native'], 'packs': sorted(packs)}
    Path('data/speech.json').write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    for path in folder.glob('*.mp3'):
        if re.fullmatch(r'(ru|en)\d+-[0-9a-f]{16}', path.stem) and path.stem not in index['packs']:
            path.unlink()
    print(len(index['packs']), 'packs,', len(index['ru']), 'Russian and', len(index['en']), 'English prompts')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('work', type=Path, help='Directory outside the site for the models and individual clips')
    parser.add_argument('--render', action='store_true', help='Render missing clips before packing')
    parser.add_argument('--jobs', type=int, default=2)
    args = parser.parse_args()
    lines = json.loads(subprocess.check_output(['node', 'tools/speech_lines.mjs']))
    lessons = lines.pop('lessons')
    if args.render:
        tasks = {}
        for lang, rows in lines.items():
            for text, _ in rows:
                path = clip_path(args.work, lang, text)
                if not path.exists():
                    tasks[path] = (lang, text, path)
        print(len(tasks), 'missing clips', flush=True)
        with ProcessPoolExecutor(max_workers=args.jobs, initializer=setup, initargs=(args.work,)) as pool:
            for i, _ in enumerate(pool.map(render, tasks.values(), chunksize=8), start=1):
                if i % 500 == 0:
                    print('Rendered', i, flush=True)
    pack(lines, lessons, args.work)


if __name__ == '__main__':
    main()
