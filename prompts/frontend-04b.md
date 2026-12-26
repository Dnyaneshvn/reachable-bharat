# frontend-04b · Off-white ink and an editorial landing

**No commits or pushes until 26 Dec 2026 (owner's decision).** Work in the tree; leave changes uncommitted.

The structure of the landing is right. The finish isn't: every section is the same layout (heading left, rows
right), one typeface at three sizes, and text close to pure white. That reads as a template. Make it read like a
well-made long-form page: a designed article about one problem, not a feature list.

## 1. Ink, not white
Replace white text on the dark ground with warm off-white inks, as tokens in one place:
- `--ink-1` about `#ECE4D6` for headlines and quoted speech only.
- `--ink-2` about `#B9AE9C` for body text.
- `--ink-3` about `#7D7466` for labels, captions and credits.
- Hairlines around `#ECE4D6` at 10–14% opacity.
Nothing on the dark ground is `#fff`. Check contrast: body text must still pass WCAG AA. Keep the sodium amber for
calls and the green for "found" only. The paper ledger section keeps its own inks.

## 2. Editorial type
- **Display face for headlines:** a serif. Use Tiro Devanagari Marathi for Devanagari headlines, paired with a
  self-hosted Latin serif that matches its weight (e.g. Newsreader or Source Serif 4, OFL). Anek stays for UI and
  labels; IBM Plex Mono for numbers, times and captions.
- A real scale with contrast: one very large headline per section (clamp to ~88–112 px on desktop), body at
  19–20 px with line length 60–68 characters and generous leading (1.55). Fewer sizes, used with more contrast.
- Small caps or mono labels for section numbers: `01 · The problem`, `02 · How a search runs`.

## 3. Editorial layout: vary the sections
- **01 The problem:** a narrow reading column. The three calls set as quoted speech at large size, one per line,
  hanging quotation marks, with the waveform small beside each. The closing line ("Maps show where a shop is…")
  as a pull quote, serif, much larger.
- **02 How a search runs:** keep the scroll-driven map. Captions as figure captions in mono: `Fig. 2a — It calls
  the nearest shops.` Step text in the reading column, not a grid.
- **03 What's hard on a call:** an annotated transcript. The shopkeeper's line is the figure; the note is set in
  the margin beside it, linked by a hairline, like a marginal note in a printed book.
- **04 Built on Sarvam:** the paper ledger section is good, keep it. Align its columns to the same page grid.
- **05 Watch or try:** one strong call to action, not a list first.
- Use the full 12-column grid with wide margins and asymmetric placement. Leave real white space between sections
  (160–200 px desktop).

## 4. Still banned
Gradients on text, glow, glass, cards with shadows, icon grids, emoji, centred everything, hype copy.

## 5. Also
- `/try`: before the call, let the visitor choose the shopkeeper's language (मराठी · हिंदी · English), defaulting
  to the page's language. The agent opens in that language.
- Screenshots replace the `landing-*.png` set (English and Marathi, desktop and 390 px). Report in
  `notes/HANDOFF.md` and stop for review.
