# frontend-03 · The launch film (`/film/launch`)

Make the 35-second film in `docs/VIDEO.md`. Read it first, plus `docs/DESIGN.md`. Same ownership and rules;
stage only `apps/web` and `design`. No attribution lines.

## 1. A deterministic film route
- `/film/launch` renders the film on a timeline driven by a frame number (`?frame=n&fps=60`), not by the wall
  clock, so every frame is reproducible. `?t=12.5` jumps to a time for review.
- Reuse the real scene: night town, threads, marks, call card, consent card, ledger, all from `phaltan-net-found`
  (and `phaltan-widen` for the gate) through `@reachable/run`. Choreograph the camera per shot.

## 2. Scope (changed, see the new `docs/VIDEO.md`)
- `/film/search` renders only the recorded whole search (demo 1:50–2:15): the descent from frontend-05, then
  `phaltan-net-found` with the consent pause from `phaltan-widen`, and the label "Recorded run. Invented shops,
  real roads." No 3D type, no title animations: the rest of the video is real screen and camera footage.
- Also record 60 fps screen captures of the live landing: section 01 scrolled slowly, section 03, section 04.

## 3. Capture to MP4
- `apps/web/scripts/capture-film.ts`: headless Chrome steps through frames, saves PNGs, then ffmpeg encodes
  1920×1080 at 60 fps (H.264, yuv420p, high quality) and the 1080×1080 cut. Muxes the backend's audio track if
  `demo/film/launch-audio.wav` exists; otherwise silent.
- Output to `demo/film/launch-1920.mp4` and `launch-1080sq.mp4` (git-ignored if over ~20 MB).

## 4. Review set
Before the full render, save a still every 3 s to `design/review/film-*.png`, and a
quick 30 fps draft video. Stop and report for review. Do the 60 fps final only after the review passes.

## Checks
- [ ] Every shot matches `docs/VIDEO.md`, text exactly as written there (owner may still edit it).
- [ ] End card shows the honesty line and the credits.
- [ ] Deterministic: rendering the same frame twice gives the same image.

## Deliver these exact files (the supervisor's `demo/edit/edit.py` assembles the video from them)
- `demo/film/search.mp4`: the whole recorded search with the descent, 25 s, 1920×1080, 60 fps, no text burned in.
- `demo/film/landing-01.mp4` (14 s, section 01 scrolled slowly), `landing-03.mp4` (20 s, section 03, holding on the
  price read-back), `landing-04.mp4` (10 s, the Sarvam ledger). Live site in English, no cursor unless it acts.
