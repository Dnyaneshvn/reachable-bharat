# frontend-01 · Web foundation and the design gate (`/lab`)

You are the **frontend builder** for Reachable (repo: this folder). A supervisor reviews your work against
the checks at the bottom, and the owner decides whether the design passes. **Build only what this prompt
asks.** The real pages come after the design gate passes.

## Read first
`AGENTS.md`, `docs/PRODUCT.md`, **`docs/DESIGN.md` (the brief; follow it closely)**, `docs/CONTRACT.md`.

## You own
`apps/web/` and `design/`. Do not edit `packages/run/`, `apps/agent/`, `fixtures/` or `scripts/`. If you
need something from them, write it under "Requests" in `notes/HANDOFF.md`.

## Rules
- All code is new and written by you. Don't open or copy from `~/Desktop/reachable`, `~/Desktop/aurorax`
  or any other folder. The ideas in `docs/DESIGN.md` are yours to implement from scratch.
- **No component kits as-is**: no shadcn/ui, MUI, Chakra, DaisyUI or template themes. Write our own small
  set of components. Headless primitives (e.g. Radix) only for accessibility behaviour, fully restyled.
- Everything in `DESIGN.md` → "Banned" stays out. No lorem ipsum, fake metrics or emoji in the UI.
- Never call Sarvam or hold any key in the browser. The web app reads events only.
- Small commits. The other builder works in this same folder: stage only your own paths
  (`apps/web design notes/HANDOFF.md`), never `git add -A`, and never stash, reset, clean or pull. See `AGENTS.md`.

## Tasks

### 1. App foundation
- `apps/web`: Next.js (App Router, TypeScript strict), part of the root npm workspace. It depends on
  `@reachable/run` (the backend builder is writing it in `packages/run`, in this same folder; it appears there once committed).
- Design tokens from `DESIGN.md` as CSS variables + a typed TS export: palette, type scale, spacing,
  radii, motion durations and springs.
- Fonts, self-hosted: **Anek** (Latin + Devanagari at least, others as each language lands),
  **Tiro Devanagari Marathi**, **IBM Plex Mono**. Variable axes where available.
- i18n from day one: `mr`, `hi`, `en` message files; no hard-coded UI strings.

### 2. The map data (baked, no tile keys)
`apps/web/scripts/bake-map.ts`: fetch OpenStreetMap roads, building footprints and place names for a box
around Phaltan (and a thinner layer out to Baramati) once from Overpass, simplify, and write compact
GeoJSON (or a binary format) under `apps/web/public/map/`. Commit the output. Show "© OpenStreetMap
contributors" wherever the map appears (ODbL).

### 3. The shop mark
`apps/web/lib/mark/`: a seeded generator for the shop mandala in `DESIGN.md` → "Shop marks". Eight-fold,
line-only, open strokes, same seed → same SVG path, 3–6 rings from a small library of curve profiles. A
draw-on animation (stroke by stroke) and the three state looks: `yes` (solid, leaf), `no` (thin, ink-400),
`unknown` (dashed, half-drawn). Unit-test that the same seed always gives the same path.

### 4. `/lab`: three frames for the design gate
One page, three full-viewport frames, real fonts, palette and data:
1. **Landing:** the night town (WebGL: three.js / React Three Fiber or deck.gl), with a recorded run
   playing: threads of light going to shops, marks drawing themselves on answer, a small transcript
   ticker in Marathi with English under it, and the single input "What do you need, and where?" (in
   Marathi, Hindi and English).
2. **Live call card:** two waveforms, the transcript in the original script with `gloss_en`, the tone
   chip appearing on a repair turn, and the verdict ring filling from `p_yes` and settling into the
   shop's stamp.
3. **Consent gate:** all motion stops, the town desaturates, one card asks to widen to Baramati with
   Accept / Decline.

Data: play `fixtures/runs/phaltan-net-found.jsonl` and `phaltan-widen.jsonl` through `@reachable/run`'s
reducer and replay player. If they aren't in the folder yet, start with tasks 1–3 and check back. Only if you are
blocked for more than an hour, use a temporary sample in `apps/web/lab/sample.ts` that follows
`docs/CONTRACT.md` exactly, and say so in the handoff.

Add a frame switcher, a replay speed control and a `?still=1` mode that pauses each frame at its best
moment (for screenshots).

### 5. Screenshots for review
Save `design/review/01-landing.png`, `02-call.png`, `03-gate.png` at 1440×900, and the same three at
390×844 (phone), plus a 10–15 s screen recording of frame 1 if you can.

## Performance and access (part of the gate, not later)
- Mid-range Android: the frames stay smooth; the WebGL scene loads after first paint, with a poster frame
  first. Landing JS before the 3D: about 250 KB or less.
- `prefers-reduced-motion` honoured (static threads, no camera moves).
- Contrast on dark meets WCAG AA for text; keyboard focus is visible.

## When done
Append a report to `notes/HANDOFF.md`: what's done, screenshot paths, the bundle size, any departures from
`DESIGN.md` and why, and requests for the backend. Then stop and wait for the design review.

## Acceptance checks (the supervisor and owner run these)
- [ ] `npm run build -w apps/web` passes; `/lab` runs locally with `npm run dev`.
- [ ] Nothing in `DESIGN.md` → "Banned" appears; no UI kit is visible.
- [ ] The three frames match the brief: night town + threads, mark draws itself, transcript with gloss,
      tone chip, verdict ring → stamp, full stop at the consent gate.
- [ ] Data comes from the fixtures through `@reachable/run`, not hard-coded.
- [ ] Works on a 390 px wide phone; reduced motion works; OSM attribution shown.
- [ ] Screenshots saved under `design/review/`; commits pushed.
- [ ] Owner's verdict: "this looks like a real product."
