# backend-04 · Audio for the launch film

Do this after backend-03 (the keyterm experiment). Read `docs/VIDEO.md`. Same ownership; stage only your paths.

1. `scripts/render_run_audio.py <run.jsonl>`: render every final turn of a recorded run with Bulbul v4 Flash: the
   agent in our chosen persona, each shop in a different persona (male and female, Marathi or Hindi as written),
   placed at the turn's `at` time. Add ringing before each call, a pickup click, and a light phone-line band-pass
   on the shopkeeper side only. Output `demo/film/<run>-audio.wav` (48 kHz) and `<run>-levels.json` (RMS per
   20 ms per speaker, for the frontend's waveforms).
2. For the film: render `phaltan-net-found`, then cut a `demo/film/launch-audio.wav` that follows the timings in
   `docs/VIDEO.md` (the frontend will tell you the exact shot times in `notes/HANDOFF.md`; until then use the
   table's times).
3. Check Sarvam's terms for using Bulbul output in a personal social post and note what they say in
   `docs/SARVAM.md`.
4. Cost: note credits used (should be a few rupees).

Report in `notes/HANDOFF.md`.

## Deliver this exact file
`demo/film/search-audio.wav`: 25 s, 48 kHz, timed to `demo/film/search.mp4` (get its shot times from the frontend's
report). Ringback, pickup and stamp sounds already exist in `demo/edit/sfx/` (run `python3 demo/edit/sounds.py`);
use them rather than making new ones.
