# codex-launch-film · Reachable's launch film (post 2), Apple / OpenAI product-film style

You are making Reachable's launch film: about 75 s, the second post on X and the demo video for the final
submission. Reachable is a voice agent that phones local shops in Indian languages, follows referrals, keeps to
the buyer's budget, and asks before searching farther. Read `README.md`, `docs/PRODUCT.md`, `docs/DESIGN.md`,
`docs/VIDEO.md` and `prompts/codex-teaser.md` (the first film; same design language) first.

Work only in `demo/launch/` (new, except `BUILT-WITH.md`, which you read and never edit). Reuse code from
`demo/teaser/` by copying it. Don't touch `apps/`, `packages/` or other folders. Don't commit; the owner reviews
and commits. No AI attribution anywhere.

## What this film is
A product film in the style of Apple and OpenAI demos: calm, precise motion, real sound design, one narrator.
Unlike the teaser, **this one shows the product working**, built around **one real run**:
`fixtures/runs/pune-budget.jsonl`, its voices in `design/review/film-budget/`, and the screen film
`design/review/film-budget-16x9.mp4` (the frontend is refilming it; use the newest file).

## The run (all true, from the run file)
From Narhe, Pune, in Marathi. The buyer asks for a drill machine; the agent asks two questions (750 W; up to ₹3,000).
1. Bhakkam Hardware: no, but names Ranvata Hardware.
2. Ranvata Hardware: has it, ₹4,200: over the limit.
3. The agent asks the buyer: over your limit nearby; Katraj is about 5.4 km; shall I call? Yes.
4. Dongarmatha Hardware, Katraj: has it, ₹2,650, 3 pieces. Found.
3 calls, 2 min 4 s, ₹5.56. The shops are simulated (demo town); the agent is real. Every number on screen must
come from the run file; read it, don't copy from this prompt.

## Honesty rules (non-negotiable)
- **Call audio is the run's real audio.** Never re-voice, re-time words, or join parts of different lines.
  You may speed a part up only with an on-screen label, as the screen film does.
- **Product UI comes only from the screen film** (crop, zoom, focus, blur the rest, reframe). Never redraw,
  fake or mock up a screen, state or result.
- The line "The shopkeepers are simulated. The agent is real." is on screen while calls play.
- Motion graphics are for ideas (threads of light, the town at night, the product list), never for fake UI.
- No generated people, shops or phones. Stock footage only from Pexels, Pixabay, Mixkit or Coverr, logged in
  `demo/launch/CREDITS.md`, kept in `demo/launch/footage/` (git-ignored), no brand logos, no identifiable faces.

## Structure, about 75–90 s (longer is fine if the calls need it)
| Time | Beat | Picture and sound |
|---|---|---|
| 0–14 s | How finding things evolved | Four eras, each one kinetic word over royalty-free footage, cut on the beat: **Visit** (walking a market, asking at counters) → **Call** (phoning shop after shop) → **Online** (search, cart, parcel) → **10 minutes** (quick delivery, for what's on the app's shelf). Then the footage freezes and dims, and one line: **"Who has it nearby?"** The local shop isn't on any app. |
| 14–22 s | The ask | Screen film: typing "drill machine", the two questions and answers. Zoom to the questions. |
| 22–62 s | The calls | Screen film plus the real call audio. Moments at 1×: the referral, ₹4,200 and "over your limit", the agent asking the buyer about Katraj, ₹2,650 found. The town map with threads of light between beats. English lines from the run. |
| 62–74 s | Built with | The flow (Ask → Questions → Plan → Call → Listen → Result) with each Sarvam product appearing at its step, exactly as grouped in `demo/launch/BUILT-WITH.md`: used, "built", or greyed "next". Text in our type, no logos. Close with "Built with Sarvam". |
| 74–85 s | Close | The wordmark **reachable** and "Ask once. We call around." No URL. |

## Narrator
- **Sarvam Bulbul, a male English voice** (en-IN): calm, warm and unhurried, like an Apple or OpenAI product
  film. It must be a different voice from the agent and from every shop in the run: read which Bulbul voices
  `scripts/voice_recording.py` and the run's recordings use, and pick another. Try 2 or 3 candidates on the
  first line, keep the samples in `demo/launch/narrator/`, and name your pick and why in `NOTES.md`.
- Keys from `.env` only, never in code or logs. Spend at most 10 credits.
- **The narrator follows the flow**, one short line per step, said only in the gaps: over footage, between
  calls, or on the cards. **Never over call speech.** Duck the music under it.
- Use these lines as written (the owner approves changes):

| Step | When | Line |
|---|---|---|
| Evolution | over the four eras | "We walked to shops. Then we phoned them. Then we ordered online, and now in ten minutes." |
| Gap | on the frozen frame | "But for one thing, from a shop nearby, nobody knows which shop has it." |
| Ask | over the typing | "Here, someone in Narhe, Pune, needs a drill machine." |
| Questions | over the answers | "Reachable asks two things: how powerful, and the most they'll pay. 750 watts, up to 3,000 rupees." |
| Call | just before call 1 | "Then it starts calling shops, in Marathi." |
| Referral | after call 1 ends | "The first shop doesn't have it, but names another." |
| Budget | after the 4,200 price | "That one has it, for 4,200. Over budget. So it asks before going farther." |
| Found | after 2,650 is confirmed | "In Katraj, Dongarmatha Hardware has it. 2,650 rupees, 5.3 kilometres away. Found in about two minutes." |
| Built with | on the card | "Every step runs on Sarvam." |
| Close | on the wordmark | "Ask once. We call around." |

- **Every fact in these lines must match the run file** (the area, the item, 750 W, ₹3,000, ₹4,200, the shop,
  ₹2,650, 5.3 km, the time). If one differs, use the run's value and tell me which.
- Say "Reachable" in full only once (the Questions line). The narrator tells the story of this one search,
  in the third person, like a guide walking you through a recording.
- Bulbul reads numbers wrongly from digits: write numbers in words in the text you send it.

- Banned: hype words ("revolutionary", "seamless", "game-changer"), "Introducing", anything the run didn't do.

## Sound
- Music: one royalty-free track (Pixabay, Mixkit or similar) in the product-film mood: soft piano or warm
  synth pads with a slow pulse, building gently to the Found moment. Logged in `CREDITS.md` with its licence.
  Cut on its beats. It ducks to near silence under call audio and under the narrator.
- Sound design: the sfx in `demo/edit/sfx/` (ringback, pickup, stamp, room tone), plus soft whooshes for
  transitions. Ring only before a call.
- Final mix −16 LUFS, true peak under −1 dB. Call speech must be clear over everything.

## Editing the recording
- **The run plays in its real order, nothing reordered, nothing cut out.** The recording is real time; keep it.
- The only change allowed: parts with nothing new (greetings, "thank you") may be **sped up**, with a small
  label on screen ("sped up 8×"), as the screen film already does. Every line that carries the story plays at 1×.
- Never join parts of different lines, never move a line, never shorten a pause inside a line.

## Update (27 Dec): the story is how finding things evolved
The references are other products' films: use their techniques only. **Our story** is the evolution of
finding something, as in the teaser (`prompts/codex-teaser.md`): visit → call → online → 10 minutes, and the
gap none of them covers, the local shop that isn't on any app. Then Reachable closes it, shown with the real run.
The film is the teaser's story told again, but now with proof: the product doing it for real.
- The eras use the same kinetic type and wave wipes as the rest of the film, so it feels like one piece.
- No brand names, logos or app screens in the era footage (no Amazon, Flipkart, Zepto, Blinkit).
- Keep it short: the eras are context, the real run is the film.
- **New footage only.** Don't reuse any clip from the teaser (`demo/teaser/footage/`, `demo/teaser/CREDITS*.md`);
  the owner found the teaser's street clip weak. Find new clips for all four eras.
- What a good clip is: 4K or at least 1080p, steady or a slow gimbal move, cinematic light (golden hour, evening
  shop lights, soft daylight), shallow depth of field, a clear subject, no shaky phone footage, no watermark.
  It must look Indian and current: a hardware or kirana shop counter, a busy market lane with shop boards, a
  shopkeeper on the phone, a hand on a phone searching, a parcel at a door, a two-wheeler delivery at night.
- Search Pexels, Pixabay, Mixkit and Coverr with terms like "india market street", "kirana store",
  "hardware shop india", "indian shopkeeper phone", "online shopping phone", "delivery rider night india".
  Pick 2–3 candidates per era, put a frame of each in `demo/launch/footage/picks.png`, and choose the best.
- Crowds and hands are fine; avoid close-up identifiable faces unless the licence covers it. Log every clip in
  `CREDITS.md` as before.

## Update (27 Dec): new run, and the motion references
- **The run was redone.** Use the new `fixtures/runs/pune-budget.jsonl` (saved 27 Dec 07:47; the old one is
  `pune-budget-v1`, don't use it), its voices, and the new screen film `design/review/film-budget-16x9.mp4`
  (61.4 s). Re-check every number and narrator fact against the new run (time, cost, distances may differ).
- Spell shop and place names as in the town data (Ranvata Hardware, Narhe), even where a caption from the run
  says "Raanvata" or "Nare".
- The dubbed films in `design/review/dub/` are from the old run: don't use them.

### The look to aim for (references the owner chose)
Two launch-style films on X: a kinetic-type launch film (The Creative System) and a motion designer's reel
(32Bits). Take the techniques, not their content, colours or assets:
- **Kinetic type in 3D:** each narrator line set large, words arriving with a slight 3D tilt and a short
  motion blur, settling flat. Calm, not bouncy.
- **UI components on top of the real film**, drawn by you in our style and floating in depth above the screen
  recording, each restating only what the run shows:
  - a glass "ask" field where "drill machine" is typed, with a small status line ("Reachable is calling…");
  - a card per shop that lifts out of the screen as its call starts: the name, the area, then a status pill
    that changes with the call (No · referred → Ranvata; ₹4,200 · over your limit; ₹2,650 · found);
  - the buyer's question as a card with Yes highlighted.
- **Viewfinder focus:** thin corner brackets that snap around the line being spoken, with a soft focus pull.
- **Corner labels** in IBM Plex Mono, small: "LIVE RUN · NARHE, PUNE" top left, "SHOPS SIMULATED · AGENT REAL"
  top right, the time code bottom right.
- **Organic mask transitions:** a soft wave edge wiping one scene into the next, in our ink and amber.
- **Built with:** the Sarvam product names fly in as chips and land at their step in the flow.
- Every overlay is a restatement of the run (names, prices, statuses). None shows something the run didn't do.

## Update (27 Dec): bring the flat moments to life
The real recording has quiet stretches: waiting for a shop to pick up, the pause before a reply, the agent
thinking. Don't leave them flat. Fill them with picture, never by changing the audio or the order:
- **3D on top of the recording:** the screen film on a panel that drifts and turns slowly; during a wait, the
  camera pushes toward the shop being called on the 3D map, the thread of light from Narhe to that shop draws
  itself, and the shop's eight-fold mark pulses with each ring.
- **Sound made visible:** the live waveform rises out of the panel in 3D and glows amber for the agent and
  warm white for the shop, so a pause reads as listening, not as nothing.
- **Small state animations:** "calling…", "listening…", "thinking…" as a quiet mono label with a slow dot,
  matching what the run is doing at that moment (from its events).
- **Fine-tuning:** colour grade the screen film to match the rest, gentle sharpening, soft vignette, depth of
  field around the panel, eased speed ramps into and out of the labelled sped-up parts.
- **Limits:** the audio is untouched; no pause inside a line is shortened; a gap between turns may only be sped
  up with its label, as before. No flashy effects (see the banned list). Every animation shows something that is
  really happening in the run at that moment.

## Motion, 3D and type (product-film look)
- **Remotion**, **16:9 only for now (1920×1080)**, 60 fps if smooth. Don't build the 1:1 version; it comes later if asked.
- **3D with `@remotion/three`** (React Three Fiber, as `apps/web` already uses): the screen film placed on a
  floating panel in 3D space that tilts and turns slowly; a camera that pushes in and pulls focus to one line;
  the town map as a 3D plane with threads of light rising between shops. You may reuse the globe and map assets
  from `apps/web/public/` as textures. The screen itself stays the real film.
- Apple-style motion: slow push-ins, depth of field, masked reveals, smooth easing (spring or cubic), soft
  shadows. Nothing flashy.
- Type: Newsreader for lines, IBM Plex Mono for labels, from `apps/web/public/fonts/`. Large, centred,
  short lines that settle quickly. Inks `#ECE4D6` / `#B9AE9C` / `#8F8576`, sodium amber `#F2A33A` for calls,
  green `#7FC48A` only for "found".
- Packages you may add inside `demo/launch/` only: `remotion`, `@remotion/cli`, `@remotion/three`,
  `@react-three/fiber`, `@react-three/drei`, `three`, `@remotion/media-utils`, `@remotion/transitions`.
  Use our font files, not a font package. Nothing else without saying why.
- Banned: glitch, light leaks, lens flares, particle bursts, typewriter text, emoji, countdowns.

## Output and check
- `demo/launch/out/launch-16x9.mp4`, a contact sheet, and `STORYBOARD.md`.
- Before reporting, check: every price, distance, time and count on screen against the run file; every
  product on the card against `BUILT-WITH.md`; captions match what's said; loudness.
- Report: length, the narrator voice you picked, the music and its licence, cost, and anything you couldn't do.
