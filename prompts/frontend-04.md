# frontend-04 · English by default, and a full landing page

Do this **before** frontend-03 (the film): the film will end on this page, and judges open the live link first.
Same ownership and rules. Stage only `apps/web` and `design`. No attribution lines. Read `docs/DESIGN.md` again:
same night town, marks and type; the banned list still applies.

**Write it from our own brief.** Don't model it on any other company's landing page, layout or copy.

## 1. Language
- Default UI language is **English**.
- If the browser's language is `mr` or `hi`, start in that language. A choice the visitor makes is remembered.
- `<html lang>` follows the current language. The landing hero keeps the line in all three languages under the
  input, as now.
- Shop names, transcripts and stamps stay in the language of the call, with the English gloss where we have one.

## 2. The landing page (`/`): keep the hero, add a page below it
The current hero (night town, live replay, input) stays as the first screen. Below it, in this order:

1. **The problem, as a story.** Three call cards appear one after another, small and quiet:
   "Not here, try the one near the bus stand." / *no answer* / "We have it, but not in that size."
   Line under them: "Maps show where a shop is. They don't show what's on its shelf."
2. **How a search runs.** Four steps, each shown with the real map scene (scroll-driven, from
   `phaltan-net-found` and `phaltan-widen`):
   it calls the nearest shops → a "no" comes with a referral, and it calls that shop next → before going farther,
   it stops and asks you → you get a ledger: who has it, the price, how sure, and who never answered.
3. **What's hard on a call.** Three short items, each with a real line from `fixtures/runs/live-*.jsonl`
   (labelled as a test call with a synthetic shopkeeper):
   mixed languages in one sentence; numbers read aloud and read back; a real "no" vs "I didn't hear you".
4. **Built on Sarvam.** One row per model, with its job, not logos alone:
   Saaras v4 hears the shopkeeper (22 Indian languages) · Bulbul v4 speaks · Sarvam 105B holds the conversation ·
   Sarvam Prism decides what the shop actually said, with a probability · Mayura for the English gloss.
   Write only what our code really uses; check `apps/agent` before listing anything.
5. **Watch or try.** The recordings list (demo runs, then the test-call group) and the `/try` call to action.
6. **Footer.** Honesty line (recorded runs, invented shops, synthetic voices), map credits, the GitHub link,
   "Made by Dnyanesh Nimbalkar".

Copy rules: plain sentences, no hype words, no feature grid with icons, no testimonials, no pricing, no stats
we didn't measure. All copy in `lib/i18n` in en, mr and hi. The owner checks the Marathi and Hindi copy.

## 3. Quality
- Scroll animation that rests when the visitor stops; `prefers-reduced-motion` shows still frames.
- Phone layout designed, not squeezed: check 390 px wide. Lighthouse performance 90+ on desktop.
- Screenshots to `design/review/landing-*.png`: each section at 1440 and 390 wide, in English and Marathi.

Report in `notes/HANDOFF.md` and stop for review.
