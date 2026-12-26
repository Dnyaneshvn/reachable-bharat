# frontend-06 · The workspace (`/app`): where a buyer actually uses Reachable

After frontend-04c and frontend-05. Same rules: stage only `apps/web` and `design`, commit **only when the owner
says**, no attribution lines. The backend builds the search loop and demo town in `prompts/backend-06.md`; build
against its fixtures (`demo-*.jsonl`) first, then the live API.

**Write every component from scratch, in our own system** (`docs/DESIGN.md`, `lib/tokens.ts`, the existing
components). No UI kit, no shadcn, no Radix styling, no default Tailwind look, no dashboard template, no sidebar of
icons, no cards with drop shadows, no toasts in a corner, no emoji, no spinners: things wait the way the town does
(a thread pausing, a mark half-drawn). It should feel like the landing page became a tool.

## The screen
One page. Desktop: the night-town map takes the left two thirds; the right third is a **column like a notebook
page**, which changes as the search goes. Phone: the map on top (40%), the column below.

### 1 · Ask
- One line, large, in Newsreader: *"What do you need, and where?"* with the input underneath (same as the hero).
- Under it, quiet optional limits written as a sentence the buyer can edit: *"Under ₹1,500 · today · within 5 km"*.
  Each part is a tap target that opens a small inline editor, not a form.
- The language the shops will be called in (मराठी · हिंदी · English), defaulting to the town's.
- One button: **Find it**.

### 2 · The plan (before any call)
- The item as Reachable understood it, in the shop's language with English under it ("डबल बेडची मच्छरदाणी, चेनवाली").
- The shops in calling order as a numbered list in mono, each with its mark (not drawn yet), distance by road.
- *"It will call them one by one and stop when one has it."* **Start** / **Change**.

### 3 · Live
- The map draws each call as it happens (reuse `TownView`). The column shows the **current call**: shop name,
  status (ringing, talking, ended), the live transcript in the call's language with English under it, waveforms.
- Past calls fold into one line each with their mark and verdict (has it / doesn't / never reached).
- A referral appears as a new line *"सुचवलं · Shinde Traders, ST stand"* and its thread on the map.
- **Take this call:** on any upcoming shop, the visitor can answer it themselves with their mic.
- **Consent:** when the backend raises it, everything on the map stops and greys; the column shows the question
  as a plain sentence and two buttons. Nothing moves until the buyer answers.

### 4 · Result
- The ledger (reuse `Ledger`): who has it, price, distance, how sure, who never answered, with **Listen** per call
  (transcript replay, no audio stored). A line under it: *"Demo town: the shops were simulated, the agent was real."*
- **Search again** keeps the item and limits.

### 5 · Your searches
- A list of this browser's searches (localStorage only, no account): item, date, outcome in a word. Opening one
  replays it.

## States to design, not forget
API down or over the daily cap → offer a recorded search. Mic denied for "Take this call". No shop has it →
exhausted state that says what it tried. Slow network → the map holds, no spinners. Reduced motion.

## Quality
Keyboard: everything reachable by Tab, Enter starts, Esc cancels editors. Screen readers get the call status and
the consent question live. 390 px phone layout designed, not squeezed. All copy in en, mr and hi.

## Review
Screenshots of every state (ask, plan, live call, referral, consent, result, history, cap reached) at 1440 and 390,
en and mr, to `design/review/app-*.png`, and a 30 fps capture of one full fixture search. Report and stop.
