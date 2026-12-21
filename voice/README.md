# Optional Russian voices

Open Settings → Voice to download a speaker on this device. The first speaker takes 76.8 MB, each additional speaker 63.2 MB and all five together 329.7 MB. The WebAssembly runtime and dictionary are shared. Removing the last speaker clears those files. Downloads are independent of the [prerendered course](../audio/reading/README.md) and gallery. The index in `js/voice-files.js` pins each file’s size and SHA-256 digest. Models are installed only on request.

The unmodified medium Russian models come from the [Piper voices repository](https://huggingface.co/rhasspy/piper-voices/tree/c6f97394e50f7b497d4c739188a49a0f1b532767/ru/ru_RU) ([MIT](LICENSE)). The authors list these separate **training dataset** licenses on the model cards. Check the terms before reuse, particularly for commercial distribution.

| Model card | Training recordings | Dataset terms |
| --- | --- | --- |
| [Denis](MODEL_CARD.md) | [OHF Voice](https://github.com/OHF-Voice/voice-datasets) | CC0 |
| [Dmitri](dmitri.md) | [OHF Voice](https://github.com/OHF-Voice/voice-datasets) | CC0 |
| [Irina](irina.md) | [RHVoice](https://github.com/RHVoice/RHVoice) | Unknown |
| [Natasha](natasha.md) | [SOVA TTS](http://dataset.sova.ai/SOVA-TTS/natasha) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Ruslan](ruslan.md) | [Ruslan corpus](https://ruslan-corpus.github.io/) | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |

Inference uses ONNX Runtime Web 1.22.0. The JavaScript modules and [license](../vendor/ort/LICENSE) and [third-party notices](../vendor/ort/ThirdPartyNotices.txt) are in `vendor/ort`. A single worker holds one active speaker at a time and releases its model before switching. The worker reads model data from Cache Storage and sends floating-point PCM samples to the app's existing Web Audio graph. No voice service receives the text. The app releases the worker after 90 seconds without synthesis.

`ru.bin` is a compressed Russian pronunciation dictionary. It combines speech forms from the course, [OpenRussian contributors](https://en.openrussian.org/) (CC BY-SA 4.0) and inflections based on [OpenCorpora](https://opencorpora.org/) (CC BY-SA 3.0) via pymorphy3. The build extracts and expands word forms, generates phonemes using Piper’s eSpeak NG bridge and adds pronunciations for function words and ambiguous stresses. The adapted dictionary is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The runtime uses spelling rules for unseen words. Ambiguous forms and names can still be pronounced incorrectly.

To regenerate, set up the [external audio build environment](../audio/reading/README.md#regenerating-audio) and run the following from the repository root.

```sh
python -m pip install pymorphy3==2.0.6 pymorphy3-dicts-ru==2.4.417150.4580142
npm install --prefix "$work" --ignore-scripts onnxruntime-web@1.22.0
base=https://huggingface.co/rhasspy/piper-voices/resolve/c6f97394e50f7b497d4c739188a49a0f1b532767
for speaker in irina natasha ruslan; do
  for ext in onnx onnx.json; do
    file="ru_RU-$speaker-medium.$ext"
    curl -fL "$base/ru/ru_RU/$speaker/medium/$file" -o "$work/$file"
  done
done
python tools/build_voice.py "$work"
python tools/build_site.py
node tools/test/reading.test.mjs
```

## English in Russian speech

`data/english.bin` contains 124,101 English speech spellings adapted from the [CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict) ([Carnegie Mellon University license](CMUDICT-LICENSE)). The build converts phonemes and primary stress to approximate Russian spellings. Known names and initials have specific readings in `js/english.js`. Unknown words use spelling rules. The dictionary is part of the offline app and loads into memory only for mixed-language speech. No voice packs need to be downloaded again.

To regenerate, use the commands below with the same external work directory.

```sh
python -m pip download --no-deps cmudict==1.1.1 -d "$work"
python tools/build_english.py "$work"/cmudict-1.1.1-py3-none-any.whl
python tools/build_site.py
node tools/test/reading.test.mjs
```

## Testing

The browser journeys exercise a truncated download, successful install, cancellation while starting, replacement, playback alongside a looping stream and removal. `tools/test/offline_browser.py` shuts the server down and launches a fresh browser process against the saved files. On a phone, download a lesson and the voice, play a saved News article in airplane mode and try a pasted sentence with music already playing.

On the Linux test machine a cold two-second phrase including model startup took about 4 seconds in Chromium and WebKit, and 15 seconds in Firefox. A second two-second phrase took about 0.7 seconds in Chromium and WebKit, and about 7.7 seconds in Firefox. Device speed and memory matter. The app skips synthesis when a prepared clip matches the selected speaker.
