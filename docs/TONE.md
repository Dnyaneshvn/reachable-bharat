# Tone: sounding human, turn by turn

Most turns sound normal. A few moments in a shop call sound wrong if the voice stays the same, and those
are the ones we change. The style is decided **before** the reply is generated, so it applies from the
first word.

## Styles

| Style | When (shopkeeper says…) | Voice | Wording hint (one turn only, never stored) |
|---|---|---|---|
| `neutral` | anything else | the agent's normal pace | none |
| `repair` | asks to repeat, twice: "kya?", "kay?", "parat sanga", "phir se bolo", "samjha nahi", "what?" | slower, a little louder | Say it again in plain, shorter words in their language. Don't repeat the same sentence. One idea. |
| `brisk` | is busy: "jaldi bolo", "lavkar bola", "customer hai", "busy hoon", "vel nahi" | a little faster | One short sentence. No pleasantries. |
| `calm_exit` | is annoyed: "nahi hai, phone rakho", "kitni baar call karoge", "don't call" | slower, softer, short pause | Apologise once, thank them, end the call. Don't ask anything else. |
| `grateful` | gives a referral or a number | normal pace, short pause before the thanks | Read the number back digit by digit, then thank them warmly. |

**Priority when several fire:** `calm_exit` > `repair` > `brisk` > `grateful` > `neutral`. A style lasts
one turn.

## How it is decided
1. Keyword and pattern rules in Marathi, Hindi, English and romanised forms (Devanagari and Latin).
   Takes well under a millisecond, deterministic, testable offline.
2. If no rule fires, neutral. (Stretch: let the LLM add a style tag at the start of its reply.)

## How it is applied on Bulbul
- **Pace:** Bulbul's `pace` setting is much stronger than its number suggests. On `bulbul:v4-flash`,
  0.8 makes speech about 35% longer (measured 2026-12-25, `scripts/measure_tts.py`). Changes smaller than
  0.1 aren't worth sending.
- **First audio:** v4 Flash starts in ~103 ms (median of 10) vs ~200 ms on v3. Slowing down from the first
  sentence costs only ~20 ms on v4 Flash, so the style can apply from the first word.
- **Pause:** Bulbul has no SSML. A blank line before the sentence added ~310 ms on `bulbul:v3`; "..."
  added only ~60 ms.
- **Pitch and loudness:** the docs now say they work on v3 and v4 Flash. To verify by measurement.
- **Persona:** `*_customer` and `*_conversation` personas may carry the right base tone. Compare.
- **Emotion:** Bulbul v4 Pro may have emotion tags. To verify (see `SARVAM.md`, open question 4).

## How we check it
- Before/after recordings of the same words for each style, measured with Praat (rate, pitch, loudness,
  pause length). Write the expected direction down before recording.
- Tests: every rule fires on its examples and stays quiet on near-misses; a single "kya?" is not repair;
  the style never appears in the transcript or history.
