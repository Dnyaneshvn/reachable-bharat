# Demo video and launch film

Two cuts from the same material:
- **Demo (for judges, the README and update 4):** about 2 min 30 s. Proves the product works end to end.
- **Launch film (for X and LinkedIn):** about 40 s, cut from the demo. Sound off still makes sense.

The rule for both: **everything on screen is real.** Real product, real calls, real sound, real people. Where
something is recorded or invented (the multi-shop search, the shop names), it says so on screen.

## What makes a video look generated, and what we do instead
| Looks generated | We do |
|---|---|
| A synthetic narrator explaining the product | No narrator. The calls are the sound. Text on screen is short and set in our type. |
| Stock music with a build and a drop | Room tone, a real ring, a real pickup. One quiet piano or tanpura bed at most, under the end only. |
| Typewriter text, glitch, swooshes, light leaks, particle bursts | Cuts on sound (ring, pickup, stamp). Motion only from the product itself: threads, marks, the descent. |
| "Introducing…", countdowns, big claims | First frame is the problem; last frame is the repo and the link. |
| Perfect, smooth fake UI | Screen recordings of the real app at real speed, cursor included. One uncut call with a running clock. |
| Faces or voices that don't exist | The owner on camera, and a real person playing the shopkeeper, with their consent. |
| Every shot centred, everything animated | Still shots held long enough to read. One moving element per shot. |

## The demo, shot by shot
| Time | Shot | Source |
|---|---|---|
| 0:00–0:08 | Black. A phone rings, a man answers "हॅलो?". Title in small type: "Finding one thing in a small town means calling shops." | Real recording: a friend on a real phone |
| 0:08–0:22 | The landing, section 01, scrolled slowly: the three calls, the pull quote "Maps show where a shop is. They don't show what's on its shelf." | Screen recording of the live site |
| 0:22–0:30 | The owner to camera, one take, plain: "I'm Dnyanesh. I'm building Reachable: an agent that makes those calls for you, in the shopkeeper's language." | Phone camera, daylight |
| 0:30–1:30 | **The real call, uncut.** Split frame: left, `/try` in Chrome; right, the person playing the shopkeeper, speaking Marathi. A clock runs in the corner to show there are no cuts. English subtitles. It includes: the AI disclosure, the item, a pause while "checking the shelf", the price read back, the verdict and stamp. | Screen capture + second camera, recorded together |
| 1:30–1:50 | What's hard on a call: section 03 of the landing, held on "साडे तेराशे → ₹1350 → read back" and the "Nahi." example | Screen recording |
| 1:50–2:15 | A whole search: the descent from India at night into Phaltan, calls as threads, a referral, the consent pause (everything stops), the green shop and the stamp. Label: "Recorded run. Invented shops, real roads." | The `/film` route rendering the replay |
| 2:15–2:25 | Built on Sarvam: the ledger section, one row at a time | Screen recording |
| 2:25–2:30 | The repo URL and live link, set small on the night town. No logo animation. | Still |

**Launch film (40 s):** 0:00–0:08, a 6 s piece of the uncut call (the price read back), 1:50–2:15, then the last
card. The post's text carries the story; the film shows it working.

## Who records what
- **Owner (26 Dec, about 1 hour):**
  - One real call on `/try` with a friend playing the shopkeeper in Marathi. Get their consent in writing, and use
    an invented shop name and number. Record 3–4 takes; keep the best one uncut.
  - The 8-second piece to camera.
  - The ring and "हॅलो?" on a real phone.
  - Optional: 20–30 s of a real market street at dusk. No faces or shop signs in close-up without permission.
- **Frontend (`prompts/frontend-03.md`, after frontend-05):** the `/film` route for the recorded search (with the
  descent), the capture script, and 60 fps screen recordings of the site.
- **Backend (`prompts/backend-04.md`):** sound for the recorded search (ringing, voices in different personas, a
  phone-line filter) and its levels.
- **Supervisor:** the assembly. `demo/edit/edit.py demo|film` builds both cuts with ffmpeg from the files above;
  missing footage shows as a grey slate, so the timing can be checked early. Sounds (Indian ringback, pickup,
  stamp, room tone) are synthesised by `demo/edit/sounds.py`, no samples or generated music. Subtitles for the
  real call go in `demo/edit/subs.tsv`, transcribed with Saaras and checked by the owner.

Owner files, in `demo/raw/`: `ring.wav` (a real ring and "हॅलो?"), `camera.mp4` (the 8 s to camera),
`call-screen.mp4` and `call-cam.mp4` (the uncut call, started together). For the screen recording, turn on
seconds in the macOS menu-bar clock and keep the menu bar in frame: that is the proof there are no cuts.

## Recording settings
- Screen: 1920×1080 or 2560×1440, 60 fps, browser at 100% zoom, cursor visible, no notifications, no bookmarks bar.
- Camera: phone at 1080p 30 fps, daylight from a window, a quiet room, the mic close to the speaker.
- Record system audio and the room mic on separate tracks, so the agent and the shopkeeper are both clear.

## Honesty and licences
- On screen whenever it applies: "Test call. The shopkeeper is played by a friend." / "Recorded run. Invented
  shops, real roads."
- No real shop names, numbers or voices of people who didn't agree.
- Last card credits: OpenStreetMap contributors (ODbL), Microsoft building footprints, NASA Black Marble.
- Bulbul audio in a public post: the backend checks Sarvam's terms (`backend-04` item 3).
