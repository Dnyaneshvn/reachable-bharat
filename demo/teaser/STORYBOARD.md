# Reachable · Need this part today?

[Fourth draft](out/teaser-v4-draft.mp4) · [Contact sheet](out/contact-sheet-v4.png) · [Credits](CREDITS.md) · [Previous draft](STORYBOARD-v3.md)

A buyer needs a particular ball bearing today. Shopping keeps getting faster, yet a sold-out listing leaves a simple question unanswered. Who has it nearby? Reachable calls around, follows a referral and finds the part at Royal Traders.

## Shot list

The timestamps are seconds from the start of the landscape review file. Each source name links back to the [footage ledger](CREDITS.md). The contact sheet samples the encoded video halfway through each second.

| Seconds | Picture and copy | Source and sound |
|---|---|---|
| 0–2.03 | **Need this part today?** The camera moves around a 6203 bearing on white. A soft shadow forms beneath it. The steel rings slide together around the balls. Push through the centre into the market. | Original [3D model and renderer](art/bearing.cpp) and [composite](src/studio.tsx). Mechanical winding leads to a click as the rings seat. |
| 1.66–4 | **We walked.** A Goa market lane fills the opening in the part, then the frame. | `visit`. Footsteps enter on the beat. |
| 4–6 | **We called.** Pull back from a rotary dial into four moving shots. | Add `receiver`, `order`, `dial`. Indian ringback and pickup. |
| 6–8 | **We clicked.** Hands on keys give way to nine shots of search, packing and delivery. | Add `keys`, `pack`, `open`, `search`, `sort`. Typing and packing tape. |
| 8–10 | **10-minute delivery.** A moving motorcycle wheel opens out into sixteen clips. Dive back towards the wheel. | Add `wheel`, `street`, `rider`, `bag`, `walk`, `scooter`, `door`. A scooter passes and the beat stops. |
| 10–12.09 | **Sold out online. Who has it nearby?** The bearing returns in close-up on white. This time the camera flies through the centre into the town at night. | Second 3D camera move. Two dry impacts, a pause and a low swell. |
| 11.54–14.55 | **reachable** · “It calls local shops for you.” A waveform sweeps across the roofs as the camera descends. | Animated town in [night.tsx](src/night.tsx). The score opens into chords as the signal crosses the stereo field. |
| 14.37–15.73 | A seller lifts the phone. A caption identifies the calls as illustrative and the shops as fictional. | `pickup`, cropped to the handset and packing desk. A click leads into line noise. |
| 15.48–18 | **Reachable · English** · “Hi, I’m Reachable’s AI. Got a 6203 bearing?” | The first shop lights up and its eight-fold mark draws in. |
| 18–20 | **First shop · English** · “We’re sold out. Try Royal Traders.” | The first shop dims. The camera follows a second amber signal. |
| 20–21.94 | **Speech recognition in 20+ Indian languages.** | The referral travels across town. The number refers to [Saaras speech recognition](https://docs.sarvam.ai/api/speech-to-text/faq). |
| 21.94–23.47 | **Reachable · Hindi** · “6203 बेयरिंग है?” / “Do you have a 6203 bearing?” | A mid-call excerpt. The second shop pulses above the street. |
| 23.47–25.32 | **Royal Traders · Hindi** · “हाँ, तीन सौ पचास में।” / “Yes, for ₹350.” | The mark and surrounding windows turn green. A bell and a stamp land on the price. |
| 25.32–27.64 | **Royal Traders · 6203 bearing · ₹350** · “Found it. 900 m away.” | `handoff`. A bag changes hands as the music resolves. |
| 27.64–30 | **reachable** · “Ask once. We call around.” | A black wordmark settles on white. A short chime closes the film. |

The number 6203 identifies the part in this fictional search. The model is a visual illustration. The bag conceals its contents. Footage includes Indian market and traffic scenes alongside international stock details. Both calls appear in animated type with no spoken dialogue. The Hindi excerpt starts after the introduction.

## Editing

Verified on 26 December 2026. The 30-second review cut contains 900 frames at 1920 × 1080 and 30 fps. The fast-start MP4 uses H.264 yuv420p video and AAC audio, measures 29,992,344 bytes and plays at −16.1 LUFS integrated loudness. The three Remotion compositions have separate wide, square and vertical layouts. Only the wide draft is encoded for review.

- Run `npm ci`, then `npm run draft` in this directory. Use Node 24, clang++ with C++17, ffmpeg, ffprobe and a Chromium headless shell. Set `CHROME` to its executable if needed. The edit expects the original files in `footage/` and `sound/`, plus the repo fonts and project effects in `../edit/sfx/`.
- `prepare.mjs` reads `src/shots.json` for the file stem, start time, excerpt length and working width of each clip. `bearing.mjs` compiles the small studio renderer and prepares the transparent review frames. `src/index.tsx` controls the edit. `src/first.tsx` and `src/print.tsx` supply shared footage, typography and motion helpers.
- `npm run proof` prepares sample stills in all three layouts. `render.mjs` renders the review frames, `mix-english.mjs` builds the stereo mix, and `finish.mjs` encodes the MP4 and extracts the sheet. The three earlier review files retain their original names.
