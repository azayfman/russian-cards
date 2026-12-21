# Course sentence audio

The app indexes 17,895 distinct Russian lines in 708 MP3 packs. Lessons include gap answers, translation prompts, dialogues, passages, card examples, sentence drills and scenario prompts. The listening exams and thematic passages without a numbered lesson are in the full library. Each slice is a complete 22,050 Hz mono MP3. The index stores the pack number and the start and exclusive end byte offsets. A pack belongs to every lesson that uses any of its lines.

The builder renders each sentence as a single utterance with [Piper](https://github.com/OHF-Voice/piper1-gpl). [Denis](https://huggingface.co/rhasspy/piper-voices/blob/c6f97394e50f7b497d4c739188a49a0f1b532767/ru/ru_RU/denis/medium/MODEL_CARD) narrates and [Dmitri](https://huggingface.co/rhasspy/piper-voices/blob/c6f97394e50f7b497d4c739188a49a0f1b532767/ru/ru_RU/dmitri/medium/MODEL_CARD) takes alternate dialogue turns. Both Russian datasets are CC0 according to their model cards. Identical lines reuse the first rendering. These are synthetic voices. They never qualify as volunteer recordings for a recordings-only test.

The [course sources](../../README.md#licenses-and-sources) include the DLI Russian Basic Course and [OpenRussian.org](https://en.openrussian.org/). Stress marks, inflections and examples have been selected and adapted for study. The adaptations and original contributions to this collection are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The source materials retain their own terms.

## Regenerating audio

Run from the repository root with Node 24, Python 3.12 and an external work directory. Normal builds use the checked-in index and audio. Preserve the working clips between runs because fresh neural rendering can vary. Use a new work directory after changing the model or rendering parameters.

```sh
work=/path/to/external/work
python3.12 -m venv "$work/venv"
. "$work/venv/bin/activate"
python -m pip install piper-tts==1.9.2 lameenc==1.9.0 onnxruntime==1.32.0
base=https://huggingface.co/rhasspy/piper-voices/resolve/c6f97394e50f7b497d4c739188a49a0f1b532767
for speaker in denis dmitri; do
  for ext in onnx onnx.json; do
    file="ru_RU-$speaker-medium.$ext"
    curl -fL "$base/ru/ru_RU/$speaker/medium/$file" -o "$work/$file"
  done
done
python tools/build_readings.py "$work" --render
python tools/build_site.py
node tools/test/reading.test.mjs
```

The renderer verifies the model and config digests. Omit `--render` to repack an existing cache. `tools/reading_lines.mjs` reconstructs the course text. `js/pronunciation.js` supplies the speech spelling and dialogue splitting. Review new homographs, dates and proper names by ear. The test checks coverage, offsets, MP3 headers, stress distinctions and file integrity.
