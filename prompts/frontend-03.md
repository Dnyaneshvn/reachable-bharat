# frontend-03 · The launch film (`/film/launch`)

Make the 35-second film in `docs/VIDEO.md`. Read it first, plus `docs/DESIGN.md`. Same ownership and rules;
stage only `apps/web` and `design`. No attribution lines.

## 1. A deterministic film route
- `/film/launch` renders the film on a timeline driven by a frame number (`?frame=n&fps=60`), not by the wall
  clock, so every frame is reproducible. `?t=12.5` jumps to a time for review.
- Reuse the real scene: night town, threads, marks, call card, consent card, ledger, all from `phaltan-net-found`
  (and `phaltan-widen` for the gate) through `@reachable/run`. Choreograph the camera per shot.

## 2. Type in 3D depth
- Large words extruded with real depth and lit by the scene's sodium light, rising from the map and settling into it.
- **Devanagari must be shaped correctly** (conjuncts, matras, reph). Three.js text geometry does not shape Indic
  scripts. Shape with HarfBuzz (e.g. `harfbuzzjs`) from the Anek font file, take the glyph outlines as paths, then
  extrude (`ExtrudeGeometry`). Test: render "तुम्हाला", "दुकानं", "मिळाले", "सुचवलं", "फलटण" in 3D and compare against
  the browser's own text rendering in a screenshot. They must match.
- Restraint: one 3D word or number per shot, the rest flat.

## 3. Capture to MP4
- `apps/web/scripts/capture-film.ts`: headless Chrome steps through frames, saves PNGs, then ffmpeg encodes
  1920×1080 at 60 fps (H.264, yuv420p, high quality) and the 1080×1080 cut. Muxes the backend's audio track if
  `demo/film/launch-audio.wav` exists; otherwise silent.
- Output to `demo/film/launch-1920.mp4` and `launch-1080sq.mp4` (git-ignored if over ~20 MB).

## 4. Review set
Before the full render, save stills at 2, 7, 11, 16, 22, 27, 31 and 34 s to `design/review/film-*.png`, and a
quick 30 fps draft video. Stop and report for review. Do the 60 fps final only after the review passes.

## Checks
- [ ] Every shot matches `docs/VIDEO.md`, text exactly as written there (owner may still edit it).
- [ ] Devanagari in 3D matches the browser's rendering.
- [ ] End card shows the honesty line and the credits.
- [ ] Deterministic: rendering the same frame twice gives the same image.
