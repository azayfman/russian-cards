# Русский

A personal study app for the DLI Russian Basic Course. It runs entirely in the browser, installs to the iPhone Home Screen, and works with no connection once it has been opened.

**To install on an iPhone:** open the site in Safari, tap Share, then *Add to Home Screen*.

## What is in it

- **The whole course.** The official vocabulary of lessons 1–38 and the nine thematic units (about 2,400 entries), plus the "words you have come across" lists as a separate set that is off by default. Conjugation tables for about 680 verbs and declension tables for about 1,300 nouns and adjectives.
- **Spaced repetition.** FSRS scheduling with a target recall rate (SM-2 is available too), learning steps, daily limits, undo, leech handling, a review log and custom study sessions.
- **Eight study modes.** Flashcards, multiple choice, typing, listening, matching, a timed true/false blitz, hands-free playback, and a class test that mimics a vocabulary quiz (Russian → English, English → Russian with exact spelling, listening) and grades the paper at the end.
- **Fifteen trainers.** Stress, spelling with letter tiles, noun gender, case forms, adjective agreement, conjugation, past tense, aspect pairs, numbers, prices and clock times, sentence gaps, word order, sentence dictation, speaking (record and compare), the alphabet, and reading handwriting.
- **A course map.** Every lesson has its word list, verbs, grammar notes and example phrases written for this app, its own study session and its own test with a countdown to test day.
- **Forty painting themes.** Each painting is drawn with depth parallax, slow drift, weather, light and particles, and has its own colours, synthesised sound pack and soundscape. Everything can be switched off piece by piece.
- **Progress.** Streak with freezes, daily quests, ranks from рядовой to маршал, achievements, activity heat map, forecast, recall statistics.

Progress is stored on the device only. Use *Settings → Offline and data → Export a backup* to keep a copy.

## Sources and licences

- Vocabulary follows the word lists of the DLI Russian Basic Course textbooks. Example sentences and grammar notes were written for this app.
- Verb, noun and adjective tables, and many stress marks: [OpenRussian.org](https://en.openrussian.org) (CC BY-SA 4.0).
- Recordings of words: volunteers of [Lingua Libre](https://lingualibre.org) and Wikimedia Commons, each under the licence its speaker chose (CC BY-SA, CC BY or CC0). `audio/SOURCES.txt` lists every file, its speaker and its licence.
- Paintings: public-domain works by John Martin, Jan Matejko, Ivan Aivazovsky, Ivan Shishkin, Arkhip Kuindzhi, Viktor Vasnetsov, Mikhail Vrubel, Isaac Levitan, Ilya Repin, Vasily Surikov, Vasily Vereshchagin, Karl Bryullov, Boris Kustodiev, Nicholas Roerich, Wassily Kandinsky, Vasily Polenov, Ivan Kramskoi and Andrei Rublev, from Wikimedia Commons and museum scans. Several themes are reworkings of *Stańczyk* and *Pandemonium*.
- Fonts: Alegreya, Alegreya Sans, Inter, Rubik and Caveat (SIL Open Font License).

## Building

There is no build step for the app itself: it is plain HTML, CSS and JavaScript modules.

After changing any file, run `python tools/build_site.py`. It stamps a version and rewrites `sw.js` and `data/assets.json`, which is what tells installed copies to update.

The other scripts in `tools/` rebuild the data from its sources and are only needed when the content changes:

| Script | Does |
| --- | --- |
| `extract3.py` | Reads the vocabulary tables out of the textbook PDFs |
| `build_course.py` | Cleans them, checks stress against the dictionary, adds verb and noun tables → `data/course.json`, `data/dict.json` |
| `build_content.py` | Adds stress marks to `tools/content/*.txt` → `data/sentences.json`, `data/grammar.json` |
| `fetch_audio.py`, `polite_get.py` | Finds, downloads and encodes the recordings → `audio/`, `data/audio.json` |
| `build_themes.py` | Turns a painting into a theme: image, depth map, thumbnail |
| `build_splash.py` | Draws the iPhone launch images in `splash/` |
| `tools/test/srs.test.mjs` | Checks the scheduler and the data (`node tools/test/srs.test.mjs`) |
| `tools/test/syntax.mjs` | Parses every script as a module, which `node --check` alone does not do (`node tools/test/syntax.mjs`) |
| `tools/test/live.mjs` | Opens the published site in a headless browser, waits for the offline copy, then reloads it with the network off (`node tools/test/live.mjs`) |
