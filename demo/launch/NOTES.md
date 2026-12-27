# Launch film review · 27 December

[Film](out/launch-16x9.mp4) · [Contact sheet](out/contact-sheet.jpg) · [English subtitles](out/launch-en.srt) · [Storyboard](STORYBOARD.md) · [Credits](CREDITS.md)

## Score and narration, third revision 27 December

- **The groove now runs through the film** in place of “Passage”. `score.py` plays it with the instruments from `song.py`. It is light under the ask and stops at Start. During a call only a held pad stays, more than 30 dB under the voices. The beat returns for the narrator where there is room between calls, comes back in full on the stamp, turns over on “Built with” and ends on the home chord at the mark.
- The two sweeps into “Built with” and the close are gone. The music lands there instead.
- **Five lines were recorded again** with `narrator/retake.py`, same voice, temperature 0.7 to 1.0:

| Launch | Old | New |
|---|---|---|
| 12.95 | How powerful? | Same words |
| 16.55 | The most they'll pay? | And the budget? |
| 68.14 | In Katraj, Dongarmatha Hardware has it. Two thousand six hundred and fifty rupees, five point three kilometres away. Found in about two minutes. | Found it! Dongarmatha Hardware, in Katraj. Two thousand six hundred and fifty rupees. In about two minutes. |
| 79.43 | Every step runs on Sarvam. | Same words |
| 82.89 | Ask once. We call around. | Same words |

- An offline Whisper model read all the chosen takes back correctly. The new takes, spares included, used 684 characters, about ₹1.37. All attempts to date: 3,286 characters, about ₹6.57.
- Sections below describe earlier revisions. Where they differ, this one is current.

## The opening, revised again 27 December

The first nine seconds have their own music, `song.py`. It is written for this film: a warm, steady groove at 106 BPM in C major, with a soft kick, a round bass that dips on each kick, mellow keys with an echo, a pad and very light ticks. Every sound is made in code. No samples, so nothing to license. It starts on the first frame and gains a part as the shots change. It thins out for the question, comes back in bar 4 and lands at 9.05 as the petals open onto the app. It fades by 12.2 into “Passage”, which is in the same key.

It replaced a brighter version with plucked strings, claps and hand drums, which the owner turned down. That one is in `out/prev/before-groove/`.

- The cuts moved onto the beat: 1.13, 2.26, 3.39 and 4.53 seconds. They were 1.10, 2.17, 3.43 and about 4.86. The app still appears at 9.4.
- The recorded hits, the whoosh and the sub are gone from the opening. The effects after 9.4 are unchanged.
- “Passage” stays 16 dB lower until the app appears. The song drops 10.5 dB under each word and comes back between phrases.
- The narrator is still Girish, at temperature 1.0 (default 0.6), pitch +0.08 and pace 1.15. Sarvam documents temperature as the expressiveness control. v4 Flash has no emotion tags or SSML, so the rest comes from short sentences and punctuation.
- Old: “We walked to shops. Then we phoned them. Then we ordered online, and now in ten minutes. / But for one thing, from a shop nearby, nobody knows which shop has it.”
- New: “We walked for it. We called for it. We clicked for it. Now? Ten minutes! / But who has it nearby? Nobody knows.”
- `narrator/opening.py` records the takes. Two other voices, `nachiket_en_ads` and `varun_en_ads`, were recorded and not used. This session used 432 characters, about ₹0.86. All attempts to date come to 2,602 characters, about ₹5.20.

## Two cuts

**[Launch cut · 01:26](out/launch-16x9.mp4)** uses the entire [61.43-second native recording](../../design/review/film-budget-16x9.mp4) at 60 fps. It starts 9.4 seconds into the film. A camera moves on the recorded picture for the first 12 seconds of the app, then the original 1920 × 1080 frame stays whole through every call. The recording’s own edit speeds past routine exchanges and includes eight audible turns. All its audio plays at the original rate. The narrator, music, ringbacks and transitions are mixed around it. The final result holds an extra 322 frames.

The only additions over the app are the required disclosure and a correction to a lower-left editorial caption. The text says Ranvata and Narhe. The transcript inside the recorded interface keeps the source spelling. The camera only crops and scales. There are no tilts, added product components or replacement animation.

**[Extended cut · 02:09.50](out/launch-all-turns-16x9.mp4)** uses the same full-screen recording with all 18 turns from the three WebMs. Repeating source frames restores the time needed for speech that the capture had accelerated. Some stretches therefore have fewer distinct frames. All words, pauses within turns, opening restarts and overlapping greetings remain intact. Only 12 silent intervals between turns run at 4×. The lower-left subtitles and speed notices follow that longer clock. [Extended contact sheet](out/contact-sheet-all.jpg) · [Captions](out/launch-all-turns-en.srt)

## Motion and voice

The four selected clips fill the first 4.94 seconds. A speed ramp leads into each cut. The rotating type follows the landing page's greeting wheel. Reachable’s real eight-petal outline draws in sequence, turns an eighth of a revolution and opens onto the first frame. A travelling thread connects the six Sarvam steps. The mark and wordmark reunite on white. All depth effects stay in the titles. The first street shot is illustrative footage from Sofia.

The two opening narration takes play at 1.24× and 1.26× with pitch preserved. The line before call 1 plays at 1.06× in the launch cut. The short version also tightens the result narration by 8% to fit the original gap. Both versions leave the call speech at 1× and keep the English narrator out of it. The ask and the questions were recorded again as six short lines, one per camera move.

The [recorded search](../../fixtures/runs/pune-budget.jsonl) ran from 02:17:21.750 to 02:19:14.959 UTC, **1 minute 53.209 seconds**. “Found in about two minutes” fits the run. Its [logged cost](../../docs/SARVAM.md#L376) is ₹4.95. There is no cost in the event file or on screen.

## Camera and sound, revised 27 December

[zoom.py](zoom.py) holds every camera move. Times are in the app recording. Add 9.4 seconds for the launch cut. Each crop comes from the 1080p capture, at most 1.6×, on the capture's own clock. The disclosure and captions go on top, unzoomed. The extended cut now plays the ask at real speed too, with the same moves at the same times. Its extra time is spent on the ringing before call 1.

| Recording time | Zoom | Move |
|---|---|---|
| 0.05–0.60 | 1.60× | In on the ask box |
| 0.60–1.25 | 1.60× | Follows the caret |
| 1.72–2.30 | 1.12× | Out as the ask is sent |
| 3.00–3.55 | 1.30× | In on question 1 |
| 4.12–4.62 | 1.60× | In on the answer box |
| 4.62–5.12 | 1.60× | Follows the caret |
| 5.36–5.94 | 1.12× | Out as answer 1 is set |
| 6.60–7.15 | 1.30× | In on question 2 |
| 7.72–8.22 | 1.60× | In on the limit box |
| 8.22–8.95 | 1.60× | Follows the caret |
| 9.22–9.80 | 1.12× | Out to the plan |
| 10.85–11.35 | 1.60× | In on Start |
| 11.55–12.00 | 1.00× | Full frame before the first call |

There is no push during the calls. It would move the transcript out of frame.

The code-made sweeps and ticks are gone. The [mix](mix.py) places recorded effects from `sound/effects/`, one per moment, and starts them only between spoken words. All 33 keys, both answers and Start sound in both cuts. *Passage* is 3 dB fuller until the app appears and ducks by 8 dB under the narrator there, 13 dB later and 28 dB under the calls.

The exports before this revision are in `out/prev/`. [First 20 seconds](out/contact-sheet-first-20s.jpg)

## Facts checked against the run

| Event | Detail |
|---|---|
| Buyer brief | Narhe, Pune. A 750 W drill machine, up to ₹3,000. |
| Bhakkam Hardware | 4.7 km. No drill. Referral to Ranvata, number declined. |
| Ranvata Hardware | 1 km. ₹4,200 confirmed, 13 mm, two pieces. Over budget. |
| Proposal | About 5.4 km by road to Katraj. The buyer agrees to two possible calls. |
| Dongarmatha Hardware | 5.3 km to this shop. ₹2,650 confirmed, 13 mm, 750 W, three pieces. Search ends after three calls total. |

## Narration and score

**Girish** reads the English narration in Sarvam Bulbul v4 Flash. On the opening line he gave each era a clear beat and let “ten minutes” settle before the question. Dev sounded more abrupt and Sarang more breathy. Compare [Girish](narrator/girish_en_documentary-9.wav), [Dev](narrator/dev_en_conversational-9.wav) and [Sarang](narrator/sarang_en_narration-9.wav). The agent is Ritu. The shop voices are Ratan, Shubh and Vaibhav. The [script](narrator/record.py) spells out the numbers. The six guide takes use a synthesis pace of 1.12. The opening and closing use 0.96.

The second 27 December session re-recorded the ask and the questions with Girish at pace 1.12, to fit the zooms.

| Launch cut | Line | Over |
|---|---|---|
| 10.66 | Someone in Pune needs a drill machine. | The ask is sent |
| 12.95 | How powerful? | Question 1 |
| 14.88 | Seven-fifty watts. | Answer 1 is set |
| 16.55 | The most they'll pay? | Question 2 |
| 18.75 | Up to three thousand rupees. | Answer 2 is set, the plan |
| 21.58 | Reachable starts calling, in Marathi. | Start |

That session used 328 characters, about ₹0.66, spare takes included. All attempts to date come to 2,170 characters, about ₹4.34. The figures below are from before it.

The first 27 December takes used 840 characters, about **₹1.68**. Including the earlier cut, 1,580 successful characters at ₹2 per thousand come to **₹3.16**. Counting every [attempt](narrator/attempts.jsonl), even failed ones, gives 1,842 characters or **₹3.684**, under the ten-credit cap. These are estimates at the documented rate. The two closing takes and the original score *Passage* carry over. [Music terms and sources](CREDITS.md)

## Export checks

Both cuts are H.264, 1920 × 1080 at 60 fps with stereo AAC at 48 kHz. The launch cut has 5,160 frames, −16.0 LUFS integrated and −2.7 dBTP. The extended version has 7,770 frames, −16.0 LUFS and −2.4 dBTP. The verifier compares decoded audio with the master and with every applicable source turn. It checks the product list, proposal, names, prices, distances and run time. It also compares downsampled luma from the right-hand app pane with the corresponding capture frames. Zoomed frames are compared whole, against the same capture frame under the same crop. Review sheets use the encoded files.

## Local rebuild

Run `bash build.sh` from this directory with Node 24, FFmpeg, local npm dependencies, Chromium and the project Python environment with NumPy and Pillow. Keep the local footage, narrator takes and music in place. The build verifies the capture and fixture hashes, renders 1,152 title frames and 24 subtitle assets, then encodes and checks both versions. `bash build.sh --keep-titles` reuses the rendered title frames. The recording stays outside the animation renderer. The previous treatment remains in `out/panel/` for comparison.
