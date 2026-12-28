# Codex 02: shops that agreed to be called, and a way to stop

You work in the repo `reachable-bharat`. Reachable is a voice agent that phones local shops in Indian languages for
a buyer. Backend: `apps/agent` (Python, FastAPI, `uv`, Supabase). Read first: the last sections of
`notes/HANDOFF.md`, `docs/API.md`, `apps/agent/reachable/phone/guard.py`, `apps/agent/reachable/requests/`.

**Why.** The whole real-call loop works (a buyer asks, the owner approves, Voice Agents calls, the result comes back).
But a shop can be called only if its number is in the env var `REACHABLE_PHONE_ALLOWLIST`. Adding a shop means
editing env and redeploying, and a shop that wants no more calls has no way to say so. This task makes consent a
real record, so Reachable can actually be used with real shops.

Other workers are busy. **Don't touch** `apps/web/`, `apps/agent/reachable/call/`, `tokenfactory.py`,
`langdetect.py`, `events.py`, `packages/run/`, `docs/CONTRACT.md`. **Don't commit or push.** Report when done.

## 1. A consent record (migration 7)

`apps/agent/supabase/migrations/20261228180000_shop_consent.sql`, same style as migration 6 (RLS on, no public
access, only the service key):
- `shop_consent`: id, shop name, place (text + lat/lon optional), the number (ten digits, unique), language,
  `how` (how consent was given: `owner_asked`, `shop_joined`), `noted` (free text, the owner's note),
  created_at, `stopped_at` (null while active).
- A number that stopped stays in the table with `stopped_at` set: **a stop always wins**, even over the env list.
- Also the file-store version for local runs, as `requests/book.py` has.

## 2. Who may be called

`guard.allowed_number` decides today from the env list only. Change it to: **(env list ∪ active consents) minus
anything stopped**. `requests/routes.py::_callable` must use the same answer. Keep `REACHABLE_REAL_CALLS` as the
kill switch above everything. Keep "refuses all others, and says nothing about the list".

## 3. The owner adds and removes shops (owner key)

- `POST /api/owner/shops` {name, place, number, language, how, noted}: adds an active consent. The owner adds a
  shop only after the shop agreed (in person or by phone); `how` records which.
- `GET /api/owner/shops`: the list, numbers **masked** (like the owner's request list).
- `POST /api/owner/shops/{id}/stop`: sets `stopped_at`.
- When a shop is added, any **waiting** request for that number becomes callable; the owner still approves it.

## 4. A shop stops the calls itself

- `POST /api/shops/stop` {number}, public, rate-limited per visitor like the other public endpoints: sets
  `stopped_at` (or adds a stopped row if the number was never in the table). It always answers the same way,
  whether the number was known or not ("We won't call this number again."), so it can't be used to check who's
  on the list.
- `POST /api/phone/stop` {run_id}, `X-Reachable-Secret`, for a Voice Agents tool: the shopkeeper says on a call
  "don't call me again". Stops the number that run called, and returns
  `{"say": "Sorry for the trouble. We won't call you again. Say goodbye and end the call."}`.
  An ended run: same safe answer as the other tools, nothing changed. (You may add this route to `phone/routes.py`;
  that's the only change in `phone/` besides `guard.py`.)

## 5. Numbers stay private

Never log or return a full number (use `mask_phone`). Never put a real number in tests, docs or fixtures: use the
fake `+919000000001` style already in `tests/test_requests.py`.

## Done means

- `cd apps/agent && uv run pytest -q` all pass, `uv run ruff check .` clean. Tests: env-only, consent-only, stopped
  beats env, stopped beats consent, kill switch off, public stop answers the same for known and unknown, the
  phone stop on an ended run changes nothing, the owner list masks numbers, adding a shop makes a waiting
  request callable.
- `docs/API.md` and `docs/DEPLOY.md` updated (the migration to run, and the Voice Agents `stop_calls` tool:
  URL, body `{"run_id": "{{run_id}}"}`, response template `@say`).
- A short report at the end of `notes/HANDOFF.md`.
