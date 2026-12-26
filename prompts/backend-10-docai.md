# backend-10 · Search from a photo (Sarvam Document AI)

After backend-07. Some things are easier to show than to say: the label on an old part ("6203-2RS"), a strip of
tablets, a handwritten list in Marathi. Same rules: no commits until the owner says, keys only from `.env`.

**Read docs.sarvam.ai first** for the document / vision product (its current name, endpoint, languages, image
limits, price) and write it in `docs/SARVAM.md`. If it can't read a photo of a label or a handwritten Indian-
language list, say so and stop: we only tick what the code really uses.

- `POST /api/photo`: one image (≤5 MB, jpeg/png/webp) → the text Sarvam reads from it → `sarvam-105b` turns that
  into an item (name in mr/hi/en, size, model number) and a question if something's unclear ("6203 or 6203-2RS?").
  Returns the same shape the ask line uses, so it goes straight into the plan.
- **Images are never stored.** Delete after reading. No faces needed: if the image has a person in it, say "Only
  the label, please" and do nothing else with it.
- Limits: 5 photos a visitor a day, part of the daily caps.
- Test set: 10 photos the owner takes or that you render (part labels, a printed medicine strip with brand names
  blurred is fine, a handwritten Marathi list). Measure how many come out right. Write the numbers.

Offline tests with a mocked API, one live check. Report in `notes/HANDOFF.md` and stop.
