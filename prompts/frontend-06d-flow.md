# frontend-06d · From the globe to your town: place at the top, a few questions, then the search

Rework the start of `/app`. Same rules: our own components from scratch, our system (`docs/DESIGN.md`), no chat
bubbles, no UI kit, don't commit. Reuse the landing's globe and descent (`scene/globe.ts`, `scene/fall.ts`).

## 1. Place, at the top
- A place line at the top of the column (and the top of the phone screen): **"Phaltan, Maharashtra ▾"** in
  small mono, like an address. Chosen once, remembered (localStorage). The globe turns to it when it changes.
- The picker lists the **demo towns** the backend has (Phaltan, Baramati, and the language towns from backend-08),
  each with its language. A line at the bottom: *"Live search runs in demo towns for now."* No free-text address,
  no "use my location" yet.
- The ask line no longer asks where: **"What do you need?"**

## 2. Empty state
- Full-screen India at night on the globe, slowly turning, the chosen town as one warm point. The ask line over it.

## 3. A few questions before calling
- After **Find it**, the backend may ask up to 3 short questions (`prompts/backend-06d-clarify.md`): budget, size
  or model, by when. Each appears as a line in the notebook column with tappable choices ("Under ₹1,000 ·
  ₹1,000–2,000 · Any") and a small free-text option. A quiet **Search anyway** skips the rest.
- Answers settle into the limits sentence ("Under ₹1,000 · today · within 5 km") as they're given.
- Then the plan as today (understood item, shops in order, **Start**).

## 4. Start → descent
- On **Start**, the camera descends from the globe to the town (as on the landing), the town's lights come up,
  and the first thread goes out as the first call starts. About 3 s; never blocks the call starting.
- Reduced motion, no WebGL, slow phones: a crossfade.

Build against fixtures first (add a fixture with 2 questions), then the live API. Screens of each state at 1440
and 390, en and mr, and a 30 fps capture of empty → questions → plan → descent → first call. Report and stop.
