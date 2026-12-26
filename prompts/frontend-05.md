# frontend-05 · The descent: India at night to one shop (landing hero)

**No commits or pushes until 26 Dec 2026.** Do this after frontend-04b passes review.

The landing hero becomes a single continuous WebGL scene. It must be the most striking thing on the page, and
it must be ours: not a spinning globe with a search box. The idea is **from all of India down to the one shop
that has it**: the opposite of a global, hundreds-of-calls product.

## The shot (about 6 s, then live)
1. **India from orbit at night.** A curved Earth limb at the top of frame, the subcontinent lit by its real night
   lights. Use NASA Black Marble (VIIRS, public domain; credit "NASA Earth Observatory") as an emissive texture,
   with a thin atmosphere scattering shader at the limb. Slow drift, no spin.
2. **The descent.** The camera dives toward Maharashtra, then Satara district, then Phaltan, along one smooth
   spline with eased altitude (log scale, so it never feels like a zoom). Between altitudes, cross-fade:
   night-lights texture → our baked roads as glowing lines → Microsoft building footprints **extruded in 3D**
   (real heights where known, else 1–3 storeys), lit only by street lights.
3. **Arrival.** The camera settles to the current hero framing. The buyer's point pulses. The first call leaves as
   a thread of light, rendered as a moving particle stream along the road graph (not a straight arc), with a soft
   bloom. Rings expand at the shop when it rings. The shop's mandala mark draws itself in a shader (SDF stroke
   reveal), on the ground plane, in perspective.
4. **Live.** The recorded run continues: referral threads run shop to shop, the consent pause greys the town and
   stills all particles, the found shop turns green and the stamp lands. The input is ready the whole time.

## Interaction
- **The input drives the camera.** Typing an item and a place flies the camera to that town (any baked town;
  others fall back to Phaltan with a note) and starts the matching recorded run or the `/try` flow.
- The mouse tilts the camera a few degrees (parallax), with heavy damping. Scroll hands off to the sections below
  by lifting the camera back up and fading to the page.
- Any click, key or scroll during the descent skips straight to the arrival.

## Craft
- One render loop, R3F, with postprocessing: bloom only on lights and threads, a slight film grain, a vignette.
  No chromatic aberration, no lens flares.
- Deterministic from a time value, so the film (frontend-03) can reuse the exact scene for its opening shot.
- Colour stays in `DESIGN.md`: sodium amber for lights and calls, green only for "found", warm off-white ink.

## Budget and fallbacks
- First paint under 1.5 s with a still frame of India at night; the scene streams in after. Textures as KTX2 or
  WebP, total under 6 MB; building tiles loaded per zoom level.
- 60 fps on a 2020 MacBook Air; 30+ fps on a mid-range Android, where buildings are not extruded and bloom is off.
- `prefers-reduced-motion`: the arrival still frame and the static run. No WebGL: the current 2D hero.

## Review
Stills at 0, 1.5, 3, 4.5, 6 s and the live state to `design/review/descent-*.png`, a 30 fps screen capture, and
frame times on desktop and the emulated phone. Report in `notes/HANDOFF.md` and stop.
