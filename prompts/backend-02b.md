# backend-02b · Faster replies, approximate places, verdict fallback

Same ownership and rules as before. Stage only your paths. No attribution lines.

1. **Reply time: 1.38 s → under 1.0 s median.** Measure where the time goes first (end of speech → final transcript
   → first LLM token → first sentence → first audio) and write the breakdown in `docs/SARVAM.md`. Likely wins, each
   measured on its own: Saaras `silence_duration_ms` (default 1000; try 500–700, check it doesn't cut people off
   mid-number), start synthesising at the first sentence boundary instead of waiting, keep the Bulbul socket warm.
   Don't trade accuracy on numbers for speed.
2. **Approximate places.** Keep `lat`/`lng` required, and add optional `approx?: true` to `Place` for referral guesses
   (landmark or town centre). TS, Python, schema, fixtures, `docs/CONTRACT.md`. The frontend will draw approximate
   shops as uncertain.
3. **Verdict fallback.** If Prism fails twice, fall back to what `record_availability` recorded, with `p_yes: null` and
   a `note` saying Prism was unavailable. Only "never reached" may be `unknown` by default.
4. **API docs for the frontend:** confirm in `docs/API.md` what is stored from a `/try` call (transcript and events,
   no audio) and for how long, so the `/try` privacy line can say exactly that.
5. Leave `live-*` fixtures as they are, but add `"synthetic_shopkeeper": true` to their `run.started` events (optional
   field in the contract), so the UI can label them honestly.

Report in `notes/HANDOFF.md` with the latency breakdown before and after.

## Added after the frontend-02b review
6. **Retention must match the docs.** Old `/try` transcripts are deleted only when another call starts, so they can
   outlive the 24 hours `docs/API.md` promises. Delete on a timer (and at API start-up), or change the promise to what
   the code does. The `/try` privacy line will then state the real retention.
7. **Blank item on /try:** the agent then uses the Marathi default item even in an English or Hindi call. Use the
   default item in the call's language (en/hi/mr names in one place).
