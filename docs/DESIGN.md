# Design direction

The bar: it should look like a funded product, not a hackathon template. Someone who opens the link
should understand what Reachable does within five seconds, without reading, because they can **watch it
work**.

## The idea: "the town at night, and the calls lighting it up"
Small-town India after dark: shop shutters half down, a tube light in every shop, sodium streetlights.
Most of those shops are invisible online. Reachable is what makes them light up.

- The **main canvas** is the town from above at dusk: real roads (OpenStreetMap), building footprints
  slightly extruded, very dark and warm. Every shop is a small unlit window.
- **A call is a thread of light** from the buyer to a shop. While it rings, the thread pulses. When the
  shop answers, the window lights up. A "has it" turns it warm green; "doesn't have it" dims it; "never
  reached" leaves it hollow and dashed, visibly not the same as "no".
- **A referral is a new thread from one shop to another**, so the network grows across the map as the
  search goes on. That is the product's core idea, made visible.
- **The result is a khata (shop ledger) page**: warm paper, ruled lines, a rubber-stamp verdict
  ("मिळाले · ₹1,350"), in the buyer's language, with a play button that reads it aloud.

Night town for the live search, paper ledger for the answer. Two materials, both from Indian shop life,
neither from a UI kit.

## Shop marks: a seeded mandala for every shop
Each shop gets its own mark, generated from its id: eight-fold, line-only, open strokes, drawn as if with
a compass. Same shop, same mark, forever. Ten thousand shops, ten thousand marks. (The idea comes from my
earlier design work; the code is written fresh here.)

- **The mark is how a shop becomes visible.** On the map an unreached shop is a faint dot. When the agent
  reaches it, its mandala **draws itself** stroke by stroke in the window light. The animation means
  something: "this shop exists now."
- **The state is in the strokes:** solid strokes in `leaf` = has it; thin `ink-400` strokes = doesn't;
  **dashed, half-drawn** = never reached (the open-stroke style makes "unknown" look unfinished).
- **The mark carries through:** call card header, referral threads (one mark to another), and the ledger,
  where it is pressed in as the rubber stamp next to the price.
- **Rules (to stay clear of Sarvam's own brand):** never a mark for Reachable itself, never a filled
  lotus, no blue-to-orange gradients, no words "gateway" or "threshold". Reachable's own logo is a simple
  wordmark.

## Palette
| Token | Hex | Use |
|---|---|---|
| `ink-900` | `#14110F` | the night background (warm, never pure black) |
| `ink-700` | `#2A2420` | roads, inactive buildings |
| `ink-400` | `#6B5F55` | secondary text on dark |
| `sodium` | `#FFB547` | the call thread, live state, primary accent |
| `marigold` | `#F28C28` | hover, the buyer's own position |
| `leaf` | `#7CC47F` | has it |
| `kumkum` | `#D9483B` | doesn't have it, errors (sparingly) |
| `paper` | `#F3ECDF` | the ledger, light surfaces |
| `carbon` | `#1F3A5F` | ledger ink, links on paper |

Two accents at most on any screen. Colour carries meaning (state), never decoration.

## Type
- **Anek** (Ek Type, an Indian type foundry, on Google Fonts): variable width and weight, with a design
  for every script we support: Devanagari (Hindi and Marathi), Bengali, Gujarati, Gurmukhi, Kannada,
  Malayalam, Odia, Tamil, Telugu and Latin. One family, every language, all matched. Use the width axis:
  condensed for dense data, wide for display.
- **Tiro Devanagari Marathi** for the few big Marathi display moments (it has Marathi-specific forms).
- **IBM Plex Mono** for timestamps, prices, phone numbers and probabilities.
- Never Inter, never system-ui as the visible face.

## Signature moments (build these to a high polish; everything else stays quiet)
1. **The landing page is the product.** No hero with two buttons and three feature cards. The page opens
   on the night town with a recorded run playing: threads going out, windows lighting, a transcript
   ticker in Marathi and English. One input: "What do you need, and where?"
2. **The live call card.** Two waveforms from real audio levels (agent and shopkeeper). The transcript
   in the original script with a small English line under it. When the tone layer fires, a quiet chip
   shows it: *"they didn't hear: slowing down"*. That makes the Sarvam depth visible.
3. **The verdict.** Prism's probability fills a ring around the shop's window, then settles into a stamp.
   `unknown` is a dashed hollow ring.
4. **The consent gate.** When the search wants to widen, **all motion stops**, the town desaturates, and
   one card asks: *"Nobody in Phaltan has it. Baramati is 25 km by road; 3 shops were recommended. Call them?"*
   Stillness is the design: nothing happens without the buyer.
5. **The ledger result.** Paper, stamps, shop names, prices, distance by road, "how sure" per line, a
   read-aloud button, and "share on WhatsApp" as an image.

## Motion
- **Motion means something is happening.** Only live things move: a ringing call, an incoming word, a
  filling probability. No ambient floating blobs, parallax for its own sake, or scroll-jacking.
- Springs, not easing curves. Short (150–400 ms), no bounce on data.
- **The camera follows the story:** a gentle drift towards the shop being called, and a pull out when the
  search widens.
- `prefers-reduced-motion`: threads become static lines, the camera cuts instead of moving.

## Technical guardrails
- **Must run on a mid-range Android phone.** Judges may open the link on a phone.
  - LCP under 2.5 s on throttled 4G; landing JS under ~250 KB before the 3D loads.
  - The 3D map loads after first paint; a static poster frame shows first.
- Map: baked OSM vectors (roads, buildings, places) for the demo area, rendered with WebGL (three.js /
  React Three Fiber, or deck.gl). No tile provider keys.
- Every string in Marathi, Hindi and English from day one (i18n files, no hard-coded text).
- Accessible: real contrast on dark, focus states, keyboard path through the whole flow, captions on
  audio.

## Search workspace and judges’ guide

- `/app` keeps the same search box for the demo and real searches. Invite access determines the primary action. A real search opens a shop checklist and asks for call consent before dialing.
- A web shop with unknown coordinates keeps its mandala in the **Found online** list. Markers and distance labels require a mapped position.
- `/judges` walks through the real Bengaluru search with current screenshots. It links to the recorded Pune search and offers the own-phone test. The [flow artwork](readme/flow-light.svg) and [architecture diagram](readme/architecture-light.svg) place all 11 Sarvam products at their point of use.

## Banned (it's what makes things look generated)
- shadcn/ui or any component kit visible as-is. Build our own small set of components.
- Purple and blue gradients, glassmorphism, glowing blobs, "Sparkles" icons, emoji in the UI.
- Centered hero, two buttons, three feature cards, logo wall, testimonial carousel.
- Copy like "revolutionize", "seamless", "unlock", "AI-powered", "supercharge".
- Stock illustrations, 3D blob characters, generic globe animations.
- Lorem ipsum, fake metrics, fake logos.

## Quality bar (references for the craft level, not the look)
Linear (precision), Stripe Sessions pages (motion with meaning), Teenage Engineering (character),
CRED (craft in India), Zerodha Kite (clarity of data), Arc browser (warmth).

## How we get there
1. **Design gate first.** The frontend builder builds a `/lab` page with three still frames: the landing town, a live
   call card and the consent gate, using the real fonts, palette and a recorded run. Supervisor and owner
   review. Nothing else is built until it passes.
2. Then the real pages, in the order the demo needs them: replay, `/try`, live run, ledger.
3. Polish pass on Day 4: motion, mobile, languages, sound.
