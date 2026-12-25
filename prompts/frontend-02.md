# frontend-02 · Design fixes, the real landing, replay and `/try`

The design gate passed. Make the three fixes, then turn `/lab` into the real pages.

## Read first
`AGENTS.md`, the supervisor review in `notes/HANDOFF.md`, `docs/DESIGN.md`, `docs/CONTRACT.md`,
`docs/API.md`.

## You own
`apps/web/`, `design/`. You may add a root `dev` script to the root `package.json` (stage it with the
lockfile if you touch dependencies). No attribution lines in commits.

## 1. Fixes from the design review
1. **"Never reached" must read as unfinished, not broken.** Replace the scattered dot cloud (Varad Bedding
   House, Madhura Medical) with the brief's look: the shop's own mark, **dashed and half-drawn**, same
   shape as when it is reached, clearly the same shop.
2. **Name the referral.** When a referral thread draws (one shop to another), show a small label on it:
   **"सुचवलं"** (hi: "सुझाया", en: "recommended") and, on hover or tap, *"Suyog Mattress → Shinde Traders"*.
   Discovery through referrals is what makes Reachable different: make it unmistakable on the landing.
3. **"No" marks are quieter.** On the gate card and the map, `no` is a thin `ink-400` (or a muted kumkum on
   paper) single stroke, not a bright red ornament.
4. Use `shop.name_local` (backend is adding it to the contract) wherever the UI language is not English;
   fall back to `name`.

## 2. Real pages
- **`/`: the landing** (from lab frame 1). A recorded run plays behind the question; the input stays.
  Submitting today goes to `/try` with the text kept (new searches connect later). Language switcher
  (मराठी · हिंदी · English), remembered.
- **`/replay/[id]`** for each run in `fixtures/runs` (including `live-*` runs as the backend records
  them): the full experience: map, the active call card, verdicts, the consent gate, and the **ledger
  result** at the end (`summary.ready`: paper, stamps with each shop's mark, prices, road km, "how sure",
  a read-aloud button that is disabled until there is `audio_url`). Speed control and a scrubber.
- **`/try`: you play the shopkeeper.** Explain it in one line ("Reachable will call you. Pretend you run
  a shop in Phaltan."), ask for the microphone, call `POST /api/try`, join the LiveKit room with
  `livekit-client` / `@livekit/components-react` (fully restyled), and render live events through the same
  reducer and the same call card. Show real waveforms from the LiveKit tracks. Hang-up button. If the API
  isn't reachable, say so plainly, and offer a replay.
- `/lab` stays for design work, out of the navigation.

## 3. Ready to deploy
- Configure for Vercel with `apps/web` as the root; `NEXT_PUBLIC_API_URL` for the backend. Add a
  `apps/web/DEPLOY.md` with the exact steps for the owner. Don't deploy yourself.
- Open Graph image and title (a still of the night town) so the link looks good when shared.

## Quality bar (same as the gate)
Phone first at 390 px, reduced motion, AA contrast, keyboard path, JS budget before 3D ~250 KB, every
string in mr/hi/en. Nothing from DESIGN.md → "Banned".

## When done
Report in `notes/HANDOFF.md` with new screenshots in `design/review/` (`04-replay-ledger`, `05-try`,
phone versions), bundle size, and requests. Then stop for review.

## Acceptance checks
- [ ] Three fixes visible in new screenshots.
- [ ] `/`, `/replay/[id]` for all fixture runs, and `/try` build and run; `/try` joins a room when the backend
      API is up, and fails gracefully when it isn't.
- [ ] The ledger result renders from `summary.ready`.
- [ ] Budgets and accessibility as in the gate; new strings in all three languages.
