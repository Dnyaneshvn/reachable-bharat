# backend-03 · Experiment: do Saaras keyterms make the agent hear "yes"?

**Do this before backend-02b.** It feeds the owner's first public post, so it has to hold up to engineers
checking the numbers. Research rules: write the hypothesis and method in the results file **before** running,
report every run, and say plainly if the effect doesn't reproduce. A null result is a fine result.

## Question
In backend-02, giving Saaras v4 the item name as a keyterm turned "no, we have bedsheets" into "we have the net".
How often does a keyterm insert the item into a "no" answer, and how often does that flip the agent's verdict?

## Method
- **Utterances (write them first, in `experiments/keyterms/utterances.csv`):**
  - 20 "no" answers that mention another item ("नाही, मच्छरदाणी नाही, चादरी आहेत", "नहीं, वो नहीं रखते, पर्दे हैं").
  - 10 "no" answers that don't mention the item ("नाही हो, गाद्या फक्त").
  - 10 "yes" answers as controls.
  - Mix of Marathi, Hindi and code-mixed, as shopkeepers actually talk.
- **Audio:** render each with 3 Bulbul v4 voices (different personas, male and female), at 16 kHz and as an 8 kHz
  phone-line version. Synthetic voices only; label them as such everywhere. Leave a folder
  `experiments/keyterms/owner/` where the owner can drop recordings of their own voice later (same CSV ids).
- **Conditions:** Saaras v4, `mode=codemix`, language detection on:
  (a) no keyterms, (b) keyterms = the item name in Marathi, Hindi and English
  (`मच्छरदाणी`, `मच्छरदानी`, `mosquito net`, `double bed`). Same audio for both.
- **Measures, per utterance and condition:**
  1. Item inserted: the item word appears in the transcript but wasn't said.
  2. Negation lost: "नाही"/"नहीं"/"no" missing from the transcript.
  3. Verdict flip: run the transcript through our Prism `has_item` question (as in the agent). Count no → yes
     (`p_yes > 0.5`) and yes → no.
  4. Word error rate against the reference text.
- Run each (utterance, voice, rate, condition) once; repeat a 20% random subset to check determinism.

## Output (`experiments/keyterms/`, committed; audio git-ignored)
- `PROTOCOL.md` (written before running), `results.csv` (every row), `SUMMARY.md` (counts with 95% intervals,
  split by language and 16 vs 8 kHz, examples of the worst cases, limits).
- `make_figure.py` → `keyterms.png`: paired dots or bars, no keyterm vs keyterm, for "item inserted" and
  "verdict flipped". Black and grey with one accent.
- `make_clip.py` → `keyterms.mp4` (about 12 s, 1080×1080): one "no" utterance plays with a waveform; under it,
  the two transcripts appear side by side (without / with keyterm), then the two verdicts. Captions large and
  plain. Use the clearest real example from the results, not a picked fake.

## Cost
Keep it under ₹40. Note credits used.

## Ownership
`experiments/` belongs to the backend for this task. Stage only your paths. No attribution lines.

## Report
Append to `notes/HANDOFF.md`: the headline numbers, whether it reproduced, and the limits. Then stop.
