# backend-06c · Let visitors hear the recorded searches (Bulbul, a voice per side)

Recorded searches are text only today. A visitor should be able to **hear** how a call sounds, without a live
call and without spending credits per visit. Same rules: don't commit until the owner says, no attribution.

## 1. Voice the recordings once, ship them as files
- `scripts/voice_recording.py <run.jsonl>`: for every `turn` in a recorded run, synthesise the line with
  **Bulbul v4** in the call's language: the agent in its voice (`REACHABLE_TTS_SPEAKER`), each shopkeeper in **its
  own voice from `demo_town/*.yaml`** (different gender/age where Bulbul has it), the same phone-line filter the
  live calls use. One Opus/WebM file per call, plus a cue list (turn id → start ms, end ms).
- Output to `apps/web/public/voices/<run-id>/<call-id>.webm` and `.../cues.json`. Keep each search under ~1 MB.
- Do the three `demo-*` runs and the three older invented recordings. Log the credits used (one-off) in
  `docs/SARVAM.md`.
- **Never** voice a turn spoken by a real person (a visitor who took a call): skip it and mark it in the cues as
  `"voiced": false`; the page shows it as text only.

## 2. Keep real audio of demo-town runs from now on
- For live demo-town searches where **both sides are synthetic**, record each call's mixed audio (LiveKit egress or
  the agent's own audio frames) to the run's storage, deleted with the run after 24 h. If a visitor takes a call,
  don't record that call.
- `scripts/save_run.py` gains `--with-audio` to save a run as a fixture with its real audio (for the film).

## 3. Contract
If the page needs it, one optional field on `run.started`: `voices: "<base url>"`. Update TS, Python, schema and
`docs/CONTRACT.md` together.

Tests offline (cue timings monotonic, visitor turns skipped, file sizes). Report in `notes/HANDOFF.md` and stop.
