# Backend 16: invited people make real calls without waiting; limits do the guarding

Repo `reachable-bharat`, backend `apps/agent` (Python, FastAPI, `uv`, Supabase). Read first: the last sections of
`notes/HANDOFF.md`, `docs/API.md`, `phone/guard.py`, `phone/routes.py`, `requests/` (all of it).

**The decision (owner, 28 Dec).** The owner approves **people**, not calls. A person with an invite link can make
real calls to shops straight away, with no one approving each call. Two kinds of invite:
- `person`: one per person the owner knows.
- `reviewers`: one link for Sarvam's reviewers, put in the hackathon submission.

A request from someone without an invite still waits for the owner, as today.

Other workers are busy. **Don't touch** `apps/web/`, `call/`, `tokenfactory.py`, `langdetect.py`, `events.py`,
`packages/run/`, `docs/CONTRACT.md`, `demo_town/`, `scripts/smoke.py`. **Don't commit or push.** Start from the latest `main`. CORS already allows `X-Reachable-Invite`
(`api/app.py`): don't touch that file.

## 1. Migration 7: `20261228180000_invites_and_stops.sql`

Same style as migration 6 (RLS on, service key only). Also the file-store versions, as `requests/book.py` has.
- `invites`: id, label (who it's for, owner's words), kind (`person` | `reviewers`), token_hash (sha256, as
  requests do), per_day (default 5), created_at, switched_off_at (null while on), last_used_at.
- `call_stops`: number_hash (sha256 of the normalised ten digits, **never the number**), created_at, how
  (`on_call` | `owner`). A stop is for ever.
- `call_requests`: add `invite_id` (nullable).

## 2. Who may be called (replaces the allowlist rule for shops)

One function, used by both the invited path and the owner's approve. A shop's number may be rung only if **all**:
1. `REACHABLE_REAL_CALLS` is on (stays the kill switch above everything);
2. the number came from OpenStreetMap for that shop (as now), or is on `REACHABLE_PHONE_ALLOWLIST` (keep the env
   list for the owner's own test phone);
3. its hash isn't in `call_stops`;
4. no request rang that number in the last 7 days (`calling`, `done` or `failed` with that `shop_phone`);
5. today's calls for everyone together are under `REACHABLE_PHONE_CALLS_PER_DAY` (owner will set 25).

Each refusal gets an honest message, as `_waiting` does now ("This shop was called this week", "No more real calls
today", "This shop asked not to be called"). Never reveal a full number.

## 3. Invites (owner key)

- `POST /api/owner/invites` {label, kind, per_day?}: returns the link **once**: `/join#i=<token>`, never stored
  in clear. `per_day` 1 to 10, default 5.
- `GET /api/owner/invites`: list with label, kind, per_day, calls today, last used, on/off. No tokens.
- `POST /api/owner/invites/{id}/off`: switches it off at once.
- `GET /api/invites/me`, header `X-Reachable-Invite`: `{label, kind, per_day, left_today, on}` or 404. The join
  page uses it. Rate-limited like the other public endpoints.

## 4. Invited requests ring at once

- `POST /api/requests` with a valid, switched-on `X-Reachable-Invite`: email becomes optional. If the invite has
  calls left today and §2 allows the shop: the request goes straight to `calling` (same `start_call` the owner's
  approve uses), `invite_id` set. If not: it waits for the owner as today, with the honest reason.
- The referral "yes" (`/api/requests/{id}/answer`) from an invited request does the same, counting against the
  same invite.
- `per_day` counts calls actually placed, not requests.
- The owner's list shows invited calls too (label of the invite, masked number, result), after the fact.

## 5. "Don't call again"

- `POST /api/phone/stop` {run_id}, `X-Reachable-Secret`: for a new Voice Agents tool `stop_calls`. Adds the run's
  number to `call_stops` (`on_call`) and returns `{"say": "Sorry for the trouble. We won't call you again. Say
  goodbye and end the call."}`. An ended run: the same safe "time is up" answer as the other tools, nothing changed.
- `POST /api/owner/stops` {request_id}: the owner stops the number of that request's shop (`owner`).

## 6. The referral line

For a request with `source: referral`, the call's opening (`requests/recorded.py`, and what `voice_agents.py`
sends as the first line) adds who sent us, **truthfully**: "<shop> said you might have it." Never "we got your
number from <shop>": the number is from OpenStreetMap. Marathi, Hindi and English written carefully; other
languages keep today's line without the clause. Feminine first person, as the rest.

## Done means

- `cd apps/agent && uv run pytest -q` all pass, `uv run ruff check .` clean. Tests at least: invited request rings
  at once; invite switched off waits; invite over its per_day waits; global cap waits; same number within 7 days
  waits; stopped number never rings (invited or owner-approved); kill switch off rings nothing; `/invites/me`
  shows left_today; tokens never returned by the list; phone stop on an ended run changes nothing; referral yes
  from an invite rings at once; the referral opening line says "said you might have it".
- `docs/API.md`, `docs/DEPLOY.md` (migration 7 to run; `REACHABLE_PHONE_CALLS_PER_DAY=25`; the `stop_calls`
  Voice Agents tool: URL, body `{"run_id": "{{run_id}}"}`, response template `@say`).
- Fake numbers only in tests (`+919000000001` style). A short report at the end of `notes/HANDOFF.md`.
