# backend-07 · Mayura for translations, Dictate for speaking the request

After backend-06c. Same rules: no commits until the owner says, no attribution, keys only from `.env`.
**Read the current Sarvam docs first (docs.sarvam.ai)** for Mayura and Dictate: model names, endpoints, languages,
limits, price. Write what you find in `docs/SARVAM.md`. If Dictate turns out not to be a separate product from
Saaras, say so and stop that part: we only tick products the code really uses.

## 1. Mayura: English under every live turn, and the summary in the buyer's language
- Each finished shopkeeper and agent turn in mr/hi/other gets an English gloss via Mayura, emitted as a new
  optional field on `turn` (`gloss_en`) or a `turn.glossed` event. Decide which and update TS, Python, schema and
  `docs/CONTRACT.md` together.
- **Never on the call's critical path.** Translate after the turn is final, in the background, and don't slow the
  reply. Measure: added latency to the agent's next reply must be 0.
- Summary: `summary.ready` in the buyer's chosen language and English. If the buyer's language equals the call's,
  skip it.
- Item names in the plan (`brief.set`): if 105B gives them today, compare Mayura on 15 items; keep whichever is
  better and write the numbers in `docs/SARVAM.md` (like the Prism result).
- Glosses for the 6 recordings, saved into the fixtures (one-off, cost logged).
- Code-mixed turns ("₹1900? सही है ना?"): use Mayura's code-mixed mode if it has one; test 10 real turns.

## 2. Dictate: say what you need
- `POST /api/dictate`: short audio from the ask box (≤15 s, webm/opus) → text in the speaker's language, plus the
  language detected. Uses Sarvam Dictate (or the product the docs name for this).
- Limits: 15 s, 10 a visitor a day, part of the daily caps. Audio is not stored; delete it after transcription.
- Test with 10 recorded phrases you make with Bulbul in mr, hi, en (synthetic; no real voices in git).

## 3. Tests and report
Offline tests for both (mocked APIs), one live check each. Cost per search with glosses. Report in
`notes/HANDOFF.md`, including exactly which Sarvam products the code now calls, and stop.
