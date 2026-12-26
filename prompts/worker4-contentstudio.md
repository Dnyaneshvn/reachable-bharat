# Worker 4: Content Studio (dubbing and the shop's own voice)

You're a fourth worker on Reachable (`~/Desktop/reachable-bharat`): a voice agent that phones local shops in Indian languages. In the demo town the shops are invented and simulated; the agent is real. Backend and frontend workers are working in this same folder right now.

Read first: `notes/HANDOFF.md`, `docs/CONTRACT.md`, `apps/agent/reachable/voices.py`, `apps/agent/reachable/bulbul.py`.

## Rules for working beside the others
- Most work is uncommitted, so don't use a git worktree. Work in this folder.
- New files only: `apps/agent/reachable/studio.py`, `apps/agent/tests/test_studio.py`, `scripts/dub-film.*`, output under `design/review/dub/`.
- Don't edit existing files. For wiring, write the exact change in your report; backend applies it. Don't touch `apps/web`.
- Read Content Studio's docs first: dubbing, voice cloning, what consent it asks for, how long it keeps the audio, how to delete a cloned voice, the cost. If it can't do a job, say so.
- Spend at most 40 credits. Keys from `.env` only. Don't commit.

## 1. Dub the film
The source is `design/review/film-budget-16x9.mp4` and `film-budget-1x1.mp4` (Marathi calls; the frontend is rebuilding it now, so wait until the file is newer than the pune-budget run, or ask). Make English and Hindi versions:
- Each speaker keeps a different voice (agent vs. each shopkeeper).
- Prices and shop names stay exactly right. Check every price in the dubbed audio against the run (₹4,200 and ₹2,650).
- Keep timing in sync with the picture; −16 LUFS.
- Mark on screen or in the post text that the audio is dubbed.
Output: `design/review/dub/film-budget-en-16x9.mp4`, `-hi-16x9.mp4`, and the 1:1 versions.

## 2. "Reachable for shops": the shop's own voice
A shop owner records a short sample once, with consent. When they're busy, their AI answers stock calls in their voice, and it still says it's an AI.
- For the demo, the only real voice is the project owner's, recorded by them with consent. They will give you the file; don't record anyone.
- Build: make the cloned voice from the sample, and let one demo-town shop speak with it instead of Bulbul.
- The voice sample and the cloned audio stay out of git (add them to `.gitignore`). Write down how to delete the cloned voice at Sarvam.
- Never use a cloned voice for our agent's side of a call.

## Report
What you built, what Content Studio really offers, the cost, the files, the wiring changes, and which file you need from the owner.
