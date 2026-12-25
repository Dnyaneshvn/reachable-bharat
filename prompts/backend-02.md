# backend-02 · One real call, end to end, in the browser

Goal for today: a visitor opens a browser room, **plays the shopkeeper**, and the agent calls them in
Marathi, asks for the item, handles a "no" with a referral or a "yes" with a price, ends the call, and a
Prism verdict lands. Every step goes out as `RunEvent`s. This is what moves us to "Building".

## Read first
`AGENTS.md`, the review at the bottom of `notes/HANDOFF.md`, `docs/CONTRACT.md`, `docs/ARCHITECTURE.md`,
`docs/TONE.md`, `docs/SARVAM.md`, `notes/LESSONS.md` (the voice-call section matters most).

## You own
As before: `packages/run/`, `apps/agent/`, `scripts/`, `fixtures/`, `docs/API.md`, `docs/SARVAM.md`.
Stage only those. No attribution lines in commits.

## Needs from the owner
LiveKit Cloud keys in `.env` (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`). If they are missing,
build and unit-test everything, and say so in the handoff.

## Tasks

### 1. Contract: local shop names (small, do first)
Add optional `name_local?: string` to `Shop` (the name in the shop's own script, e.g. `शिंदे ट्रेडर्स`).
TS, Python, schema, fixtures (fill it for every fixture shop), tests. Additive, `v` stays 1.
Update `docs/CONTRACT.md` accordingly (the supervisor approved this).

### 2. The voice agent (`apps/agent/reachable/call/`)
- LiveKit Agents with the Sarvam plugin: `saaras:v4` realtime (`mode=codemix`, `language=auto`),
  `sarvam-105b-conversations`, `bulbul:v4-flash`. Pin versions; verify the plugin classes in its source.
- **Persona:** compare `ritu_hi_customer` speaking `mr-IN` with `ishita_mr_conversational` on one
  sentence each; pick one, note why in `notes/LOG.md`'s pending notes in your handoff.
- **Language router:** choose the Bulbul `language_code` per sentence from its script, breaking the
  Devanagari tie (Hindi vs Marathi) with what Saaras detected for the shopkeeper. Whole sentences only.
- **Call prompt:** first sentence says it is an AI calling for a customer, then asks for the item. Short
  turns. Never invents prices. Reads phone numbers back digit by digit and waits for "yes".
- **Tools:** `record_availability(has_item, note)`, `record_price(price_inr)`,
  `record_referral(name, place_hint?, phone?)`, `end_call(reason)`. Item names need loose matching
  ("double bed-ची" = "डबल बेडची"). Prices come only from `record_price`.
- **Events:** emit `call.started`, `call.status`, `call.turn` (partials and finals), `call.ended`,
  `referral.captured`, `lead.added` on the LiveKit data topic `run-events`, and append them to
  `apps/agent/runs/<run_id>.jsonl` (git-ignored). Mask phone numbers before emitting.
- Barge-in: when the shopkeeper talks over the agent, stop the audio (close and reopen the Bulbul socket,
  see `SARVAM.md`), and keep in history only what was actually heard.

### 3. Verdict after the call
On `call.ended`, send the transcript to **Prism**: `has_item` (`noul`), `reached` (`noul`). Not reached
→ `has_item: "unknown"`, `p_yes: null`. Emit `verdict.set` with the price from the tool, if any.

### 4. A minimal API (`apps/agent/reachable/api/`, FastAPI)
Only what `/try` needs today, as specified in `docs/API.md`: `POST /api/try` creates a room, starts a run
with a fixed demo brief (the Phaltan mosquito net), dispatches the agent and returns the LiveKit URL and
a visitor token; `GET /api/runs/:id/events` returns the events so far. CORS for `localhost:3000`.
`uv run reachable-api` and `uv run reachable-agent dev` start them.

### 5. Prove it
- Offline tests: language router (Marathi, Hindi, English, mixed), number masking, tool → event mapping,
  verdict mapping (not reached → unknown), event schema validity of a recorded run.
- One real browser call per path (has it / no + referral / doesn't pick up for 20 s), using the LiveKit
  Agents playground or a 20-line test page under `scripts/`. Save each run's `.jsonl` (with any real
  numbers masked) to `fixtures/runs/live-*.jsonl` and validate them.
- Record time from the shopkeeper's last word to the agent's first audio (median of the calls).

## When done
Report in `notes/HANDOFF.md`: what works, the three live runs, latency, credits used, problems, and
anything the frontend needs for `/try`. Then stop for review.

## Acceptance checks
- [ ] All tests pass offline; ruff clean.
- [ ] Three real calls recorded as valid `live-*.jsonl` runs: yes with price, no with referral, not reached.
- [ ] First sentence is the AI disclosure; numbers read back; no invented prices.
- [ ] Language follows the speaker: a Hindi reply to a Hindi shopkeeper, Marathi to Marathi.
- [ ] No real numbers, keys or audio committed.
