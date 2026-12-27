# Frontend 10: /app as a product, a centred start, a side panel and the whole record of a search

`/app` works, but it reads like a demo screen: the ask is a form squeezed into the right column. Make it feel like a
product someone uses every day, without losing what already works well: the town map with threads to each shop, and the
call timeline on the right during a search.

## Rules
- Work in `apps/web`, mostly `views/app/` and `views/AppView.tsx`. Keep everything from frontend-09 (the place picker,
  "Use my location", Demo · Real shops, the area loading and failure lines) working exactly as it does.
- The landing worker is in `scene/glow.ts`, `scene/ground.ts` and the landing files. Don't touch those.
- Our design, not a template: our fonts (Newsreader, IBM Plex Mono), our colours, amber for the agent, green only for
  "found". ChatGPT's *layout* is the reference, not its look. No component library.
- Replays (`/replay/…`) and the three towns stay unchanged.
- Every new string in `en.json`, `mr.json` and `hi.json`.
- No Sarvam credits; build against the recorded runs and the stand-in. Don't commit or push.

## 1. Start: centred, over the globe
- The night globe fills the screen, turning slowly (the asset we already have).
- In the centre: "What do you need, and where?", one field with the mic and photo buttons inside it, the place line
  under it (it opens the place picker), "Calls in Tamil" and the Demo · Real shops switch, then **Find it**.
  A few example asks under it, as quiet links.
- The left panel is open on this screen (section 3).

## 2. After Find it: the screen changes shape, not page
- The field moves up into the right column and becomes its title ("750 W drill · up to ₹3,000").
- The globe flies down to the chosen place: reuse the landing's descent.
- The left panel folds to a thin icon strip, so the map gets the room.
- The agent's questions appear as cards in the right column. Then the call timeline as today.
- **A decision** (the over-budget proposal) is a card pinned in the right column with Yes and No. The map pulls back to
  show the place it proposes.
- **The result** sits at the top of the right column: "Found · Dongarmatha Hardware, Katraj · ₹2,650 · 5.3 km ·
  1 min 53 s", in green, with **Hear the call** and **See everything**. "Not found" and "Stopped" have their own plain
  versions.

## 3. The left panel
- **New search** at the top.
- A search box over past searches: the item, the place and the shop names.
- The list, grouped Today and Earlier, each with its item, place and outcome (Found, Not found, Stopped, Open).
  This browser's searches come from `lib/app/searches.ts` (kept only in this browser). Raise the limit from 12 to 50.
- The recorded example searches in their own small group, "Examples".
- At the bottom: **Settings** (call language, English lines on or off, sound, Demo or Real shops, "Delete my history",
  which asks once before deleting) and an empty **Account** slot. Sign-in for real calls comes later, so leave the space
  and show nothing in it yet.
- It folds to an icon strip and remembers that choice.

## 4. See everything: the whole record of one search
Opened from the result, or from the list. Everything in order, **from the run's events only**: never an explanation the
agent didn't record.
- What was asked, and the answers to the agent's questions.
- Each call: the shop (with "Simulated" where it is), how long it rang, the transcript with English under each line, and
  its audio where we have it.
- Each decision as recorded: "Has it: yes, 98% sure, ₹4,200", "Over your limit, so it asked before going farther", and
  what the buyer answered.
- The end: the result, the time taken and the number of calls.
- A search older than its 24 hours on the server still opens, from what this browser kept.

## 5. Phone: small changes only
The phone layout already works well, and the globe behind it is a big part of the experience. Keep it as it is, and
change only what the new parts need:
- The globe stays the background, as now.
- The centred start fits the screen over the globe, without scrolling.
- The left panel is a drawer behind ≡, closed by default.
- See everything opens as its own full screen, with a back button.
- Don't redesign the call screen on phones.

## Check it
- Tests: the panel search, grouping, folding, Delete my history, See everything built from events only, and the
  frontend-09 tests still passing.
- Screenshots in `design/review/layout/`: start, questions, a call, the decision, found, See everything, the panel
  open and folded, desktop and phone, English and Marathi. Use the Pune drill search.
- Typecheck, all tests and `next build` pass.

## Report
- what you built, file by file;
- the screenshots;
- anything you changed from this brief, and why.
