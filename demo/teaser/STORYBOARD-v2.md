# Reachable · Ask once. We call around.

[Watch draft two](out/teaser-v2-draft.mp4) · [30-frame contact sheet](out/contact-sheet-v2.png) · [Sources and music](CREDITS-v2.md) · [First cut](STORYBOARD-v1.md)

Shopping got faster. The black high-tops are still sold out online in size nine. One local shop knows who might have them. Reachable follows the lead so the buyer only makes one trip.

## Picture and sound

Seconds run from the beginning of the 30-second landscape draft. Source names refer to the [footage ledger](CREDITS-v2.md). The contact sheet samples the finished MP4 halfway through each second.

| Seconds | Picture and English copy | Source and sound |
|---|---|---|
| 0–2 | **Shopping got faster.** A black high-top lands on textured paper, tips up and races off. | Original vector artwork in `src/print.tsx`. Two plucks and a winding reel. |
| 2–4 | **We walked.** Move into a market lane in Goa. | `visit`. Footsteps enter on the downbeat. |
| 4–6 | **We called.** Pull out from a rotary dial into four moving shots. | Add `receiver`, `order`, `dial`. One cycle of Indian ringback and the click of a pickup. |
| 6–8 | **We clicked.** A close view of hands on keys opens to nine clips from search through unboxing. | Add `keys`, `pack`, `open`, `search`, `sort`. Mechanical typing and tape. |
| 8–10 | **10-minute delivery.** A spinning wheel leads into the full 16-shot grid. | Add `wheel`, `street`, `rider`, `bag`, `walk`, `scooter`, `door`. A scooter passes and the beat stops. |
| 10–12 | **Sold out online. Who has my size?** The same shoe returns. A size-nine mark lands on its toe. The picture closes around the mark to reveal the town. | Original illustration. Dry stamp, pause, then a low swell. |
| 12–14.55 | **reachable** · “It calls local shops for you.” A thread travels across the roofs as the camera descends. | Original animated town in `src/streets.tsx`. The score opens into chords and the signal travels across the stereo field. |
| 14.37–15.73 | The seller picks up beside a stack of cartons. A small line identifies the upcoming calls as illustrative and the shops as fictional. | `pickup`, reframed around the lifting handset. The mechanical click leads into line noise. |
| 15.48–18 | **Reachable · English** · “Hi, I’m Reachable’s AI. Black high-tops in size 9?” | The amber line reaches the first shop. Its eight-fold mark draws in. |
| 18–20 | **First shop · English** · “We’re sold out. Try Shinde Traders.” | The shop dims. The camera turns to follow its lead. |
| 20–21.94 | **Speech recognition in 20+ Indian languages.** | The light carries the referral across the town. [Saaras v4 coverage](https://docs.sarvam.ai/api/speech-to-text/faq) supports the recognition claim. |
| 21.94–23.47 | **Reachable · Hindi** · “नौ नंबर है?” / “Do you have size 9?” | A short excerpt from the next call. The second shop pulses over the street. |
| 23.47–25.32 | **Shinde Traders · Hindi** · “हाँ, तेरह सौ पचास में।” / “Yes, for ₹1,350.” | A green ring expands as the shop confirms. A bell and stamp land on the price. |
| 25.32–27.64 | **Shinde Traders / Size 9 / ₹1,350** · “One trip. 900 m away.” | `handoff`, a tight shot of a bag passing between hands. Paper rustles as the music resolves. |
| 27.64–30 | **reachable** · “Ask once. We call around.” | Return to the opening paper texture and a short pitched chime. |

The seller footage comes from a packing desk. The bag conceals its contents. The market and traffic clips are Indian, with international stock details elsewhere. Both call excerpts are fictional and appear as kinetic text. The Hindi section starts partway through the call. The lines and translations remain legible when playback is muted.

## Editing

Checked 26 December 2026. The 1920 × 1080 review file runs exactly 30 seconds at 30 fps, with 900 frames, 28,386,132 bytes and −16.1 LUFS integrated loudness. The fast-start MP4 carries H.264 video in yuv420p and stereo AAC audio. The three 60 fps Remotion compositions remain editable. Only the wide review file is encoded.

- Run `npm ci`, then `npm run draft` in this directory with Node 24, ffmpeg and ffprobe. The draft expects the local original clips in `footage/`, audio in `sound/`, the project fonts and WAVs in `../edit/sfx/`. Set `CHROME` to a Chromium headless shell executable if needed.
- `src/shots.json` gives the file stem, source in-point, excerpt length and working width for each clip. `prepare.mjs` supplies the edit frames. `src/first.tsx` contains the original cut and shared footage helpers.
- `npm run proof` makes sample stills in all three formats. `render.mjs` writes review frames, `mix-english.mjs` builds the soundtrack, and `finish.mjs` encodes the video and extracts the contact sheet. The original review video and sheet keep their first filenames.
