# Backend 13: Malayalam, Punjabi and Odia, so calls cover all 11 of Sarvam's voice languages

**Start only after backend-12's live Tamil test is reported.** Calls today work in 8 languages (`reachable/spoken.py`:
mr, hi, en, ta, te, kn, bn, gu). Saaras and Bulbul also hear and speak **Malayalam, Punjabi and Odia**. Add those three
so that Kerala, Punjab and Odisha get their own language instead of Hindi.

## Rules
- Local LiveKit only (`.env` → `ws://127.0.0.1:7890`). Never a LiveKit Cloud project.
- Sarvam spend: at most **₹20**. Log every live try and its cost in `docs/SARVAM.md`.
- Don't commit or push. Keep every recorded run and every existing language's behaviour unchanged.
- Check Sarvam's docs for the exact language codes. Odia may be `od-IN` at Sarvam while browsers use `or`: keep one
  code inside our code, and convert at the edges. The frontend already converts `od` to `or`.

## What to add, for each of the three
Go through every place a language is listed: `spoken.py`, then wherever the 8 are spelled out. Use `grep` for
`"gu-IN"` to find them all. At least:
- **Prices in words** (`call/rupees.py`): `in_words`, the rupee word and the "₹{n}, is that right?" line. 105B writes
  digits and our code says the number. Check against Bulbul and Saaras the way the 24/24 test did: 3 prices
  (₹1,350, ₹2,650, ₹4,200), Bulbul reads them, Saaras hears them back.
- **The agent's lines** in the place's language: the AI introduction, "what item should I look for" (`_WHAT_ITEM` in
  `api/app.py`) and every other fixed line.
- **Language detection** (`langdetect.py`, `call/language.py`): each language recognised from a reply, with Sarvam's
  language ID when unsure.
- **Voices:** a Bulbul voice per simulated shop in each language; the agent keeps its voice.
- **Place → language** (backend-12): Kerala → Malayalam, Punjab → Punjabi, Odisha → Odia, instead of the Hindi fallback.
- **Invented shops** for a place in each state, as backend-12 builds them.

## Check it
- Unit tests for every new part, offline.
- The price test for each of the 3 languages (9 prices).
- One short live search in each, from a real place in that state (local LiveKit): the agent introduces itself, the
  shop answers, a verdict is recorded. Save each run in `fixtures/runs/candidates/`.
- All existing tests still pass.

## Report
- the codes used and where each language was added;
- the price test results: what Bulbul said and what Saaras heard;
- each live search: place, language, outcome, time and cost;
- anything a native speaker should check (list the lines in `design/words-to-check-ml-pa-or.md`).
