# Reachable · Size nine

[Watch the 30-second draft](out/teaser-draft.mp4) · [Contact sheet](out/contact-sheet.png) · [Footage and credits](CREDITS-v1.md)

A shopper has the bag in hand. How did they find the right size in a shop that sells offline? One shopkeeper points Reachable to another. The next call finds the shoes.

## Shot list

Times are seconds from the start. The source names match the [credit ledger](CREDITS-v1.md) and [edit list](src/shots.json). The sheet samples the encoded film halfway through each second, from 00:00.50 to 00:29.50.

| In–out | Picture and copy | Source and sound |
|---|---|---|
| 0–3 | Two hands meet at the handles of a shopping bag. “SIZE 9 SHOES / EXAMPLE” above “Found it. ₹1,350, 900 m away.” | `handoff`, tight crop on the exchange. Soft stamp as the price lands. |
| 3–5.25 | **Visit**. Walk into a market street in Goa under a striped awning. | `visit`. Stamp on the cut. |
| 5.25–7.50 | **Call**. The street pulls back into a four-way split. A hand reaches for a receiver and a seller takes an order. | Add `receiver`, `order`, `dial`. One Indian ringback pair followed by the pickup. |
| 7.50–9.75 | **Online**. A third row and column bring in search, packing, sorting and opening a parcel. | Add `keys`, `pack`, `open`, `search`, `sort`. Short clicks on the typing beat. |
| 9.75–12 | **10 minutes**. The fourth row and column connect a packed bag, wheels, traffic and a doorstep. | Add `rider`, `street`, `bag`, `wheel`, `walk`, `scooter`, `door`. The cuts pick up speed. |
| 12–14.19 | The 16 clips freeze and dim. “What if the shop isn’t on any app?” | Hold the full grid. A muted thud then room tone. The question avoids an unsourced market-share claim. |
| 14.19–15 | Push through the second row, second column. Two amber rings trace the dial. | `dial` from the frozen grid and original SVG. A mechanical click. |
| 15–16.53 | A seller lifts a phone beside stacked boxes. “Illustrative calls / fictional shops” stays through the example. | `pickup` dissolves into the original town from 16.08. Pickup sound, then line noise. |
| 16.24–18.58 | **Reachable** · “नमस्कार, मी रीचेबलची AI असिस्टंट…” / “Hello, I’m Reachable’s AI assistant…” The first amber thread reaches a shop. | Canvas town and SVG in `src/town.tsx`. The eight-fold mark draws in as the call connects. |
| 18.58–20.32 | **Reachable** · “नऊ नंबरचे बूट आहेत का?” / “Do you have these shoes in size 9?” | Hold on the first shop. Type in `src/index.tsx`. |
| 20.32–23.70 | **First shop** · “नाही, पण शिंदे ट्रेडर्सला विचारा.” / “No, but try Shinde Traders.” The first mark dims. A thread goes from shop to shop, then a new call leaves the buyer. | Original town. Referral starts at 20.85, second call at 22.15. Both clicks are visual cut cues. |
| 23.70–26 | **Shinde Traders** · “हो, आहेत.” / “Yes, we have them.” The second shop turns green. ₹1,350 returns. | Original town. Stamp at 23.96. Line noise fades. |
| 26–30 | **reachable** · “It makes the calls for you, in the shopkeeper’s language.” | Newsreader on warm dark ink. Pickup click, then room tone fades. |

## Grid at the freeze

| Row | Left | Centre left | Centre right | Right |
|---|---|---|---|---|
| 1 | visit | receiver | keys | rider |
| 2 | order | dial | pack | street |
| 3 | open | search | sort | bag |
| 4 | wheel | walk | scooter | door |

## Review notes

- The example uses size-nine shoes because the stock seller has a shoe on the counter. The opening shows the handoff of a bag. Its contents and the counter are outside the crop. The seller answering the phone is filmed at a packing desk. The stock photoshoot locations vary. The market and road inserts are from India.
- The fictional conversation is shown in Marathi with English underneath. It uses plural “आहेत” for shoes. No actual call, customer, location or availability is represented.
- The draft is 1280 × 720, 30 fps, H.264 yuv420p, AAC stereo at 48 kHz, fast start. The encoded file measured 30.000 s, 900 frames, 14,864,409 bytes and −16.2 LUFS on 26 December 2026.
- The editable Remotion compositions are `Wide`, `Square` and `Tall`. Only the landscape review cut has been encoded. The 60 fps masters await review.

## Rebuild the review cut

Run `npm ci` and `npm run draft` here with Node 24, ffmpeg, ffprobe, the local clips in `footage/`, the project fonts and the existing WAV files in `../edit/sfx/`. Set `CHROME` to a Chromium headless shell executable if the Playwright cache is elsewhere. `npm run proof` renders selected stills for all three layouts. No script publishes or commits files.

The entries in `src/shots.json` give the local filename stem, source start in seconds, available excerpt duration and working width. `prepare.mjs` checks source dimensions and extracts JPEG sequences. Remotion picks individual frames for the speed changes. `mix.mjs` places the sound cues and checks loudness. `finish.mjs` encodes the wide draft and decodes it for the sheet.
