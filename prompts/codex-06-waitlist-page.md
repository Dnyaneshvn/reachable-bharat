# Codex 06: `/waitlist` — a launch page that makes people want in

Codex **frontend**, `apps/web` only (plus the tiny backend addition in §5, which Codex **backend** does). Do this
**instead of** codex-05 §2's inline form: the Real shops "Join the waitlist" button now links here. codex-05 §3
(/owner Waitlist) and the device backup still apply. Don't commit.

Read first: `docs/DESIGN.md` (the night town, the palette, Anek / Tiro / Plex Mono, "motion means something is
happening", the shop marks), `docs/TONE.md`, `apps/web/components/TownView.tsx` and `apps/web/scene/globe.ts`
(our globe), `views/home/*` (the landing's sections, `HearCall`, `Thread`), `views/JoinView.tsx`,
`lib/live/invites.ts`, `lib/live/access.ts`.

**The bar.** A YC-launch waitlist page: one idea, said in one line, proven on the page, one form. It must look like
our product, not a template: the night globe, sodium light, warm ink, our type. No stock gradients, no three feature
cards, no fake numbers, no testimonials we don't have.

## 1. Above the fold (phone first: everything here fits on a phone screen)

- **Background: the whole globe, exactly as the app's start screen shows it** (same scene code, same look, same
  distance). **Never zoom into a region or a town on this page.** It turns slowly with India facing the viewer. On it,
  at globe scale, small `sodium` lights glow at the towns we've really called (the demo towns and the Gandhipuram
  search), with a thin call thread now and then arcing between two of them. Reduced motion = a still frame. It must
  not cost the form its speed: the form is usable before the globe loads.
- **Headline** (Anek, wide): **"Reachable phones the shops Google can't find."**
  Line under it: "Tell it what you need. An AI calls local shops in their language, asks the price, and tells you who
  has it. Real calls are invite-only for now."
- **The form, right there:** email (required), name, "What would you like Reachable to find?" (placeholder: "a 750
  watt drill near Katraj"), optional place, the consent tick ("An AI assistant will call shops for me; calls are
  recorded"). One button: **"Join the waitlist"**.
- A quiet line: "Sarvam reviewers: use the link from the submission." (only text, no link).

## 2. Proof, just below (short; each block is real)

- **"Hear a real call"**: reuse `HearCall` with the Dongarmatha Hardware recording (Marathi, 29 s) and its English
  line. One play button.
- **"How it works"**, three steps in one row (not cards): *Say it* (Dictate / type / photo) → *It calls* (Voice
  Agents, in the shop's language, one shop after another) → *You decide* (price, distance, "how sure"; it asks before
  going farther).
- **"Built on Sarvam"**: the product names as plain text, the same list as the README (10).
- **"Try it now, no wait"**: a link to the demo search (simulated shops), so nobody leaves empty-handed.

## 3. After joining (the moment that gets shared)

- The page settles: the globe keeps its distance (no zoom); if they gave a place, one new `sodium` light appears there
  on the globe, softly. **"You're on the
  waitlist."** If the backend gives a position, **"You're #N"** (§5; real number only, never made up; hide it if
  missing).
- "We'll email your invite. Or come back to Reachable on this device: you'll be let in automatically." (the device
  backup from codex-05), plus the status link, Copy, shown once.
- **Share:** "Tell a friend who hunts for things in shops": WhatsApp and X share links with the text "Reachable phones
  local shops for you, in their language. Join the waitlist: https://reachable-bharat.vercel.app/waitlist". No
  referral tricks.

## 4. Craft

- en / hi / mr (Tiro for the Marathi headline). Phone width first; desktop puts the form left and the globe right.
- `metadata`: title "Reachable · Join the waitlist", description = the line under the headline, an **Open Graph
  image** for `/waitlist` (night globe + headline, our type) so the X/WhatsApp preview looks like a launch.
  Indexable (this page should be found).
- Accessibility: real labels, focus order form-first, contrast ≥ 4.5:1 on the night background, `prefers-reduced-
  motion`.
- Link it: Real shops "Join the waitlist" → `/waitlist`; the main menu gets "Waitlist"; `/join` with a bad link
  offers "Join the waitlist".
- Tests: the form blocks without email or tick; nothing fake is shown when the position is missing; share text holds
  the full link; reduced motion renders a still globe. `npx tsc --noEmit`, `npx vitest run`, `npx next build`.
  Screenshots (mocked API) in the repo's `design/review/waitlist-page/`: phone and desktop, before and after
  joining, en and mr. Report at the end of `notes/HANDOFF.md`.

## 5. Backend addition (Codex backend, with codex-05 §1)

- `POST /api/access` also returns `position`: how many waiting entries were created before this one, plus one.
- `POST /api/access` accepts an optional `place` (text, ≤ 80 chars) and keeps it with the note for the owner.
- Tests for both; `docs/API.md`.

## 6. `/join` becomes the "You're in" page (Codex frontend, after §1–4)

The invite page is the first thing a Sarvam reviewer or a swap partner sees. Same layout and craft as `/waitlist`
(the whole night globe as in the app, never zoomed; our type and palette), but its job is **"you've got access: try
it now"**. Keep all of today's `/join` logic (fragment read and cleared, `/api/invites/me`, kept in localStorage,
Forget, invalid/switched-off states).

- **Headline:** "You're in." Under it: "Reachable will phone real shops for you, in their language. You have N real
  calls a day." A small meter of today's calls left (the one `/join` has now), in `sodium`.
- **How to use it, three short steps in one row:** *Pick a place* → *Say what you need, with a budget* → *Tap "Find it
  for me"* (it rings real shops one after another until one has it; it asks before going farther). For a `person`
  invite with a small allowance, step 3 can read "Find it for me, or Ask one shop".
- **One big button: "Start a real search"** → the app with Real shops open (keep the invite), not the demo.
- A quiet line under it: "Every call says it's an AI assistant and that it's recorded. Shops can ask never to be
  called again."
- For `reviewers` invites, one extra line: "For Sarvam's reviewers: thank you for trying it."
- Invalid or switched-off link: the same page, calm: "This invite doesn't work any more." → **Join the waitlist**
  (`/waitlist`) and **Try the demo**.
- `noindex` stays on `/join`. en / hi / mr. Screenshots (mocked API) in `design/review/waitlist-page/`: join valid
  (person and reviewers), join invalid, phone and desktop.
