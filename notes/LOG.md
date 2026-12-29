# Decision log

Newest first. One dated entry per decision or dead end.

## 2026-12-29

- **Own-phone recording playback.** Find the Sarvam recording by the exact Reachable run ID when the buyer asks
  to listen. The result token authorizes the stream. This can find earlier tests whose audio Sarvam still holds.
  Tested with a mock recording in Chrome and the API suite.

## 2026-12-25 (evening)
- **Saaras keyterms can flip a verdict.** With the item name as a keyterm, "no, we have bedsheets" came back as "we
  have the net". Keyterms removed from calls.
- **Short Marathi is often labelled English** by Saaras and written in Latin letters. The router checks that English
  words really are English before switching voice language.
- **105B adds notes nobody said.** Prism checks each note against the transcript; unsupported ones are dropped.
- **105B doesn't speak and call a tool in the same reply**, so the closing line is a fixed "बरं, धन्यवाद!".
- **Persona:** `ritu_hi_customer` speaking `mr-IN` kept for now; a Marathi speaker still has to compare it with
  `ishita_mr_conversational` by ear.
- **Reply time 1.38 s median** on a local LiveKit server (30 replies). Target under 1.0 s.
- **Saaras heard "शिंदे" as "शिंदी"**: a referral's shop name should be confirmed back, like the number.

## 2026-12-25
- **New repo, all code fresh.** Whether earlier work may be reused isn't answered officially; one
  participant said "brand new". We write everything from today and keep only lessons
  (`LESSONS.md`).
- **Name: Reachable Bharat** (`reachable-bharat`). `reachable` is already taken by a private repo.
- **Track: Stop Procrastinating.** Backup: Save More Money. Decide at submission.
- **Stack:** LiveKit Agents + Sarvam plugin (Python 3.12) for the voice agent; Next.js on Vercel for the
  web; a shared run-event contract. LiveKit over Sarvam Voice Agents, for per-turn tone control and our
  own tools.
- **Models:** `saaras:v4` (codemix, auto), `sarvam-105b-conversations` for calls, `sarvam-105b` for
  brief and summary, `bulbul:v4-flash`, `sarvam-prism` for verdicts, `mayura:v1`, `sarvam-vision-v1`,
  Dictate.
- **Live link = the buyer plays the shopkeeper in the browser**, plus replays. Real calls only with
  consent, in the demo video.
