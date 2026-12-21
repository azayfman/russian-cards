# Synthetic course speech

The app plays these short clips through Web Audio, alongside the recorded words and sound effects. That lets a browser mix them with a music player without starting a second media player for each word. The phone’s silent switch may mute Web Audio.

The Russian voice fills gaps in the volunteer recordings. It also reads stress drills, letter names and verb forms. The English voice reads the backs of cards in hands-free mode. These are machine pronunciations and can contain mistakes. Keep the written stress marks as your reference. The **Check recordings only** option in class tests uses just the [credited human recordings](../SOURCES.txt).

## Sources and rights

The clips were rendered locally using [Piper](https://github.com/OHF-Voice/piper1-gpl). The model cards for [Denis](https://huggingface.co/rhasspy/piper-voices/blob/c6f97394e50f7b497d4c739188a49a0f1b532767/ru/ru_RU/denis/medium/MODEL_CARD) and [Joe](https://huggingface.co/rhasspy/piper-voices/blob/c6f97394e50f7b497d4c739188a49a0f1b532767/en/en_US/joe/medium/MODEL_CARD) list CC0 training recordings. Both were fine-tuned from the Flemish rdh voice, also trained on CC0 data. See [Piper’s dataset inventory](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/COMMERCIAL_USE.md). The site contains the resulting MP3 clips. The rendering software and working files stay outside the site. The [optional offline voice](../../voice/README.md) separately distributes the Denis model.

Only public course data goes into the build. The [course credits](../../README.md#licenses-and-sources) describe the DLI vocabulary lists and English glosses. Stress marks, inflected forms and some glosses are adapted from [OpenRussian.org](https://en.openrussian.org/). These adaptations and the app’s original contributions to this collection are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The textbook lists and third-party recordings retain their own terms.

## Updating prompts

The normal site build uses the checked-in MP3 files and `data/speech.json`. Regenerate them when the word lists, grammar forms, alphabet, native recordings or speech cleanup rules change.

Use Python 3.12 and Node 24. From the repository root, choose a work directory **outside the repository**. Keep it between builds to reuse rendered prompts.

```sh
work="$HOME/russian-voice-work"
mkdir -p "$work"
python3.12 -m venv "$work/venv"
. "$work/venv/bin/activate"
python -m pip install piper-tts==1.9.2 lameenc==1.9.0 onnxruntime==1.32.0
base=https://huggingface.co/rhasspy/piper-voices/resolve/c6f97394e50f7b497d4c739188a49a0f1b532767
for voice in ru/ru_RU/denis/medium/ru_RU-denis-medium en/en_US/joe/medium/en_US-joe-medium
do
  for ext in onnx onnx.json
  do
    curl -fL "$base/$voice.$ext" -o "$work/${voice##*/}.$ext"
  done
done
python tools/build_speech.py "$work" --render
python tools/build_site.py
node tools/test/audio-mixing.test.mjs
node tools/check.mjs --ui
```

The builder checks the model and configuration hashes before rendering. Use `python tools/build_speech.py "$work"` to repack an existing cache. New renders can vary. Reuse the cache to avoid changing unaffected files. Review new pronunciations before release, particularly abbreviations, words with several possible stresses and mixed-language glosses.

## Packing and playback

Each file contains up to 32 independent mono MP3 streams at 22,050 Hz grouped by lesson and language. A file name includes the first 16 hex digits of its SHA-256 digest. The index maps a spoken prompt to a pack number, start byte and exclusive end byte. It also lists the files each lesson uses, including clips shared with other lessons. The app fetches a small pack, then passes just the requested slice to `decodeAudioData`. Dropping a whole pack into an ordinary music player may play several words.

To check a particular entry with Node, run this from the repository root, then play the resulting file.

```sh
node -e 'const fs=require("node:fs"), s=require("./data/speech.json"), [i,a,b]=s.ru["дублёнка"]; process.stdout.write(fs.readFileSync("audio/speech/"+s.packs[i]+".mp3").subarray(a,b))' > "$work/word.mp3"
```
