# backend-01 · Contract, fixtures, API spec, first Sarvam calls

You are the **backend builder** for Reachable (repo: this folder). A supervisor session reviews your work
against the checks at the bottom. A separate frontend builder (another Claude session) is building the web app at the same time and
**is waiting on your contract and fixtures**, so do tasks 1–2 first and push them as soon as they pass.

## Read first
`AGENTS.md`, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/CONTRACT.md`, `docs/SARVAM.md`,
`notes/LESSONS.md`.

## You own
`packages/run/`, `apps/agent/`, `scripts/`, `fixtures/`, `docs/API.md`, `docs/SARVAM.md`. Do not edit
`apps/web/` or `design/`.

## Rules
- All code is new. Don't open or copy from `~/Desktop/aurorax`, `~/Desktop/reachable` or
  `~/Desktop/bolna`.
- Never print, log or commit the API key. Read it from `.env` (`SARVAM_API_KEY`). `.env` is ignored.
- Small commits. The other builder works in this same folder: stage only your own paths
  (`packages/run apps/agent scripts fixtures docs/API.md docs/SARVAM.md package.json package-lock.json notes/HANDOFF.md`), never `git add -A`, and never stash, reset, clean or pull. See `AGENTS.md`.

## Tasks

### 1. `packages/run`: the contract in TypeScript (push as soon as it passes)
- npm workspace package `@reachable/run`, TypeScript strict, `vitest`. Add a root `package.json` with
  workspaces `apps/*` and `packages/*` (leave `apps/web` for the frontend builder; don't create it).
- `src/types.ts`: every event in `docs/CONTRACT.md`, as a discriminated union on `type`.
- `src/reduce.ts`: pure `reduce(state, event)`; idempotent by `seq`; `initialState()`.
- `src/selectors.ts`: `stage`, `activeCall`, `leads`, `coverage`, `ranked`, `shopState`, exactly as the
  contract describes. `paused` wins while a proposal is open.
- `src/replay.ts`: parse `.jsonl` and a small player (`play(events, { speed, onEvent })`) that re-times
  by `at`.
- `schema/run-event.schema.json`: JSON Schema generated from or kept in sync with the types.
- Tests: reducer is idempotent; replaying a fixture twice gives the same state; `paused` shows no active
  call; `unknown` is never ranked above `yes`.

### 2. `fixtures/runs`: three realistic recorded runs (push with task 1)
Invented shops and masked numbers only; the real streets and places of Phaltan, Baramati, Satara are fine.
1. `phaltan-net-found.jsonl`: the demo story in `docs/PRODUCT.md`. ~6 shops: one no-answer (stays
   `unknown`), one "no" with a referral, one repair moment ("kay? parat sanga") with a `tone.applied`,
   one busy shopkeeper with `brisk`, and the referred shop has it for ₹1,350. Mostly Marathi with some
   Hindi and English, `gloss_en` on every shop turn. Summary in Marathi.
2. `phaltan-widen.jsonl`: nobody local has it → `proposal.raised` (widen to Baramati, 25 km by road) →
   accepted → two calls there → found.
3. `phaltan-declined.jsonl`: the buyer declines the widening → `run.ended` with `exhausted`.

Each run 2–4 minutes of `at` time, believable turn timing. Validate every line against the schema in a
test.

### 3. Python mirror
`apps/agent` as a `uv` project (Python 3.12): `reachable/events.py` with pydantic models for every
event, and a test that loads all three fixtures and round-trips them byte-for-byte equivalent JSON.

### 4. `docs/API.md`: the backend API the web app will call
Write the spec (implementation comes later): `POST /api/searches` (text, audio or image → `run_id`,
`room`), `GET /api/runs/:id/events`, `POST /api/proposals/:id` (`accepted`), `POST /api/try` (returns a
LiveKit URL + token; the agent then calls the visitor in the browser), `GET /api/runs` (list of replays).
Request and response JSON examples, error shapes, and the LiveKit data topic `run-events`.

### 5. `scripts/check_sarvam.py`: one real call per product
Run with `uv run scripts/check_sarvam.py`. For each, print OK / FAIL, latency, and a one-line result.
Never print the key.
- Chat v2: `sarvam-105b-conversations`, one short Marathi reply, plus **one tool call** (open question 1
  in `docs/SARVAM.md`).
- Prism: one `noul` question on a short Marathi transcript ("नाही, आमच्याकडे नाही").
- Bulbul v4 Flash: synthesise one Marathi and one English sentence with a `*_customer` persona, save to
  `demo/raw/` (git-ignored), report time to first byte.
- Saaras v4: transcribe the Bulbul Marathi file back (REST is fine here), report what came back.
- Mayura: translate one Marathi sentence to English.
Then update `docs/SARVAM.md`: mark what you ran as `verified (2026-12-25)`, and write the answers to open
questions 1, 3 and 5 that you can now answer (credits used: check the Indus dashboard before and after).

## When done
Append a report to `notes/HANDOFF.md` (template inside): what's done, the check output (key redacted),
what changed from the spec and why, and anything the frontend builder needs to know. Then stop and wait for review.

## Acceptance checks (the supervisor runs these)
- [ ] `npm test -w @reachable/run` passes; `uv run pytest` in `apps/agent` passes; both offline.
- [ ] Every event type in `docs/CONTRACT.md` exists in TS, Python and the schema; all fixtures validate.
- [ ] Fixtures read as real calls: natural Marathi, believable timings, masked numbers only.
- [ ] `check_sarvam.py` makes real calls to 5 products and prints no secrets; `docs/SARVAM.md` updated.
- [ ] No code copied from the older folders; no `.env`, keys or audio committed.
- [ ] Commits pushed to `main`.
