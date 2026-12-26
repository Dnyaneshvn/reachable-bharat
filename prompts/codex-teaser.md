# codex-teaser · A 30–40 s launch teaser for X, in the style of a16z / YC launch films

You are making the launch teaser for **Reachable**: a voice agent that phones local shops for you in Indian
languages, follows their referrals ("try the shop near the bus stand"), and comes back with who has the item and
for how much. Read `README.md`, `docs/PRODUCT.md`, `docs/DESIGN.md` and `docs/VIDEO.md` first.

Work only in `demo/teaser/` (new). Don't touch `apps/`, `packages/` or other folders. Don't commit; the owner
reviews and commits. No AI attribution anywhere.

## The story: how shopping evolved, and the gap that's left
1. **Walking to the market.** Asking at counters, shop to shop.
2. **Phoning shops.** "Nahi hai." "Try the one near the bus stand."
3. **Ordering online.** Search, cart, a parcel days later.
4. **10-minute delivery.** In big cities, for what's on the app's shelf.
5. **What none of them cover:** the spare part, the specific medicine, the size, the fitter, the small town. **Reachable:
   an agent that makes the calls for you, in the shopkeeper's language.**

## What this film is
It **sells the solution, not the web app.** No screen recordings, no screenshots, no UI. The idea is shown with
real-world footage, motion graphics and type: what changes for the person who needs something.

## Structure (the 30-second launch formula)
| Time | Beat | Picture |
|---|---|---|
| 0–3 s | The outcome | Real footage: a hand receiving the exact item at a shop counter. One line: *"Found it. ₹1,350, 900 m away."* |
| 3–12 s | The evolution | A **grid montage** that builds: 1 clip → 2×2 → 3×3 → 4×4 of real footage, one era per group, each labelled with one word (*Visit · Call · Online · 10 minutes*). Fast, rhythmic, cut on the beat. |
| 12–15 s | The gap | The grid freezes and dims; one line: *"Most shops still aren't on any app."* |
| 15–26 s | The solution | Motion graphics drawn from scratch: a town at night as fine lines; threads of light run from "you" to shop after shop as **calls**; a phone rings in a real shop (stock footage of a shopkeeper picking up); the conversation appears as kinetic type, Marathi with English under it: *"नमस्कार, मी रीचेबलची AI असिस्टंट…"* → *"नाही, पण शिंदे ट्रेडर्सला विचारा"* → a new thread to the next shop → *"हो, आहे."* → one shop lights up green. |
| 26–30 s | Reason to try | The wordmark **reachable** and one line: *"It makes the calls for you, in the shopkeeper's language."* No URL, no UI. |

## Footage
- **Real-world eras:** royalty-free stock only, from **Pexels, Pixabay, Mixkit or Coverr** (licences allow free
  commercial use without attribution, but record it anyway). Prefer Indian streets, markets, kirana shops, phones,
  parcels, two-wheeler deliveries. Short clips, 3–6 s each, at least 1080p.
  - Log every clip in `demo/teaser/CREDITS.md`: URL, site, creator, licence, date downloaded.
  - **No brand names, logos or app screens** of real companies (no Amazon, Flipkart, Zepto, Blinkit etc.). Avoid
    clips where a logo is readable; blur or crop it if it's incidental.
  - Avoid close-ups of identifiable faces unless the stock licence covers it; crowds and hands are fine.
  - Download clips into `demo/teaser/footage/` (git-ignored). Never re-host them anywhere.
- **No product UI.** The solution section is original motion graphics in our design language (`docs/DESIGN.md`:
  night town, threads of light, the eight-fold line mandala marks for shops). Draw them in code (SVG or canvas in
  Remotion). You may read `apps/web` for the look, but don't screen-record or screenshot it.
- **Generated images or video:** allowed only for abstract textures or transitions. **Never** generated people,
  shops, phones or a fake product UI.

## Motion and type
- Build it in **Remotion** (React video) in `demo/teaser/`, so every frame is deterministic and editable; render
  with ffmpeg. One composition per format.
- Grid: thin gaps (8–12 px) on `#14110E`, tiles playing, the grid **expanding** (1 → 4 → 9 → 16), then a
  **zoom into one tile** that becomes full screen for the solution section.
- Type: Newsreader (serif) for lines, IBM Plex Mono for small labels, from `apps/web/public/fonts/`. Inks
  `#ECE4D6` / `#B9AE9C` / `#8F8576`; sodium amber `#F2A33A` for calls, green `#7FC48A` only for "found".
- Motion: speed ramps on footage, match cuts (a phone on screen → our ringing thread), kinetic type that settles
  quickly. Cuts land on beats or on sounds (ring, pickup, stamp).
- **Banned:** glitch, light leaks, lens flares, particle bursts, typewriter text, emoji, "Introducing…",
  countdowns, hype words, a synthetic narrator.

## Sound
- Sound effects already made from scratch: `demo/edit/sfx/` (Indian ringback tone, pickup, stamp, room tone; run
  `python3 demo/edit/sounds.py` if missing). Ring only under the "Call" era.
- Music: optional, one royalty-free track from **Pixabay Music** or **Mixkit**, logged in `CREDITS.md`. Rhythmic,
  restrained, no drop. The cut must also work muted: X autoplays without sound.

## Deliverables (`demo/teaser/out/`, git-ignored)
- `teaser-16x9.mp4` (1920×1080, 60 fps), `teaser-1x1.mp4` (1080×1080), `teaser-9x16.mp4` (1080×1920).
- H.264, `yuv420p`, AAC, `+faststart`, loudness about −16 LUFS, under 50 MB each.
- `demo/teaser/STORYBOARD.md`: shot list with timings and the source of every shot. A contact sheet PNG with one
  frame per second.

## Honesty
- The conversation and shop names are illustrative (invented shops). Don't suggest real shops or customers.
- No statistics on screen unless they're in `docs/` with a source.

## Stop for review
Before the final render: the storyboard, the credits list, the contact sheet, and a quick 30 fps draft. Then wait.
