# Decision log

Newest first. One dated entry per decision or dead end.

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
