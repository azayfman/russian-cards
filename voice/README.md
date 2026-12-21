# Optional Russian voice

Settings → Voice downloads 76.8 MB once per device. The model, WebAssembly runtime and dictionary have pinned sizes and SHA-256 digests in `js/voice-files.js`. Cache Storage holds the three files together. The app can also use the [prerendered course](../audio/reading/README.md) without installing this model. The voice download is separate from the lesson and gallery downloads.

The browser runs [Denis medium](https://huggingface.co/rhasspy/piper-voices/tree/c6f97394e50f7b497d4c739188a49a0f1b532767/ru/ru_RU/denis/medium) from the [Piper voices repository](https://huggingface.co/rhasspy/piper-voices/tree/c6f97394e50f7b497d4c739188a49a0f1b532767) (MIT, see [license](LICENSE) and [model card](MODEL_CARD.md)). Inference uses ONNX Runtime Web 1.22.0. The JavaScript modules and [license](../vendor/ort/LICENSE) and [third-party notices](../vendor/ort/ThirdPartyNotices.txt) are in `vendor/ort`. The model runs in a single worker. The worker reads model data from Cache Storage and sends floating-point PCM samples to the app's existing Web Audio graph. No voice service receives the text. The app releases the worker after 90 seconds without synthesis.

`ru.bin` is a compressed Russian pronunciation dictionary. It combines speech forms from the course, [OpenRussian contributors](https://en.openrussian.org/) (CC BY-SA 4.0) and inflections based on [OpenCorpora](https://opencorpora.org/) (CC BY-SA 3.0) via pymorphy3. The build extracts and expands word forms, generates phonemes using Piper’s eSpeak NG bridge and adds pronunciations for function words and ambiguous stresses. The adapted dictionary is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The runtime uses spelling rules for unseen words. Ambiguous forms and names can still be pronounced incorrectly.

To regenerate, set up the [external audio build environment](../audio/reading/README.md#regenerating-audio) and run the following from the repository root.

```sh
python -m pip install pymorphy3==2.0.6 pymorphy3-dicts-ru==2.4.417150.4580142
npm install --prefix "$work" --ignore-scripts onnxruntime-web@1.22.0
python tools/build_voice.py "$work"
python tools/build_site.py
node tools/test/reading.test.mjs
```

## Testing

The browser journeys exercise a truncated download, successful install, cancellation while starting, replacement, playback alongside a looping stream and removal. `tools/test/offline_browser.py` shuts the server down and launches a fresh browser process against the saved files. On a phone, download a lesson and the voice, play a saved News article in airplane mode and try a pasted sentence with music already playing.

On the Linux test machine a cold two-second phrase including model startup took about 4 seconds in Chromium and WebKit, and 15 seconds in Firefox. A second two-second phrase took about 0.7 seconds in Chromium and WebKit, and about 7.7 seconds in Firefox. Device speed and memory matter. The course clips skip synthesis.
