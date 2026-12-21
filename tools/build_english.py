"""Build offline Russian speech spellings from the CMU Pronouncing Dictionary.

Run python -m pip download --no-deps cmudict==1.1.1 -d /tmp
then python tools/build_english.py /tmp/cmudict-1.1.1-py3-none-any.whl
"""
import gzip
from hashlib import sha256
from pathlib import Path
import re
import sys
from zipfile import ZipFile

# Approximate American English phones using the sounds of the Russian speakers.
# Primary stress belongs to the vowel, including the first vowel of a diphthong.
PHONES = dict(zip(
    'AA AE AH AO AW AY B CH D DH EH ER EY F G HH IH IY JH K L M N NG OW OY P R S SH T TH UH UW V W Y Z ZH'.split(),
    'а э а о ау ай б ч д з э эр эй ф г х и и дж к л м н нг оу ой п р с ш т с у у в у й з ж'.split(),
    strict=True))


def convert(phones):
    result = ''
    for i, phone in enumerate(phones):
        sound = PHONES[phone.rstrip('012')]
        if phone == 'AH0':
            if i and phones[i-1] in ('CH','JH','S','SH','Z','ZH') and i+1 < len(phones) and phones[i+1] in ('Z','S'):
                sound = 'и'
            elif i and phones[i:] == ['AH0','L'] and phones[i-1] not in ('T','D','L'):
                continue
            else:
                sound = 'э' if i == 0 else 'а'
        elif phone == 'W' and i and result[-1] not in 'аоэиу́':
            sound = 'в'
        elif phone == 'G' and result.endswith('нг'):
            continue
        if phone.endswith('1'):
            sound = sound[0] + '\u0301' + sound[1:]
        result += sound
    return result.replace('йу', 'ю').replace('йа', 'я').replace('йэ', 'е')


def build(wheel):
    with ZipFile(wheel) as z:
        source = z.read('cmudict/data/cmudict.dict')
        license_text = z.read('cmudict/data/LICENSE')
    assert sha256(source).hexdigest() == '81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22'
    entries = {}
    for line in source.decode().splitlines():
        word, *phones = line.partition('#')[0].split()
        # Keep the first pronunciation. Hyphenated words are read in parts.
        if re.fullmatch("[a-z]+(?:'[a-z]+)*", word):
            entries[word] = convert(phones)
    text = ''.join(f'{k} {entries[k]}\n' for k in sorted(entries))
    Path('data/english.bin').write_bytes(gzip.compress(text.encode(), compresslevel=9, mtime=0))
    Path('voice/CMUDICT-LICENSE').write_bytes(license_text)
    print(len(entries), 'English pronunciations')


if __name__ == '__main__':
    build(sys.argv[1])
