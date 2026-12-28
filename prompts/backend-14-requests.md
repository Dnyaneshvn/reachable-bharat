# Backend 14: real calls on request, approved by the owner

## Why
Real calls through Sarvam Voice Agents work (phone code in `apps/agent/reachable/phone/`). Nobody anonymous may
make Reachable phone a real shop. A buyer asks; the owner approves; only then the call goes out.

## Build (in `apps/agent/reachable/requests/` and `api/`; don't touch `call/` or `search/`)

1. **Table `call_requests`** (new migration in `supabase/migrations/`, the owner runs it). Fields: id, created_at,
   status (`waiting` | `approved` | `declined` | `calling` | `done` | `failed`), name, email, item, budget_inr,
   place label + lat/lng, shop (OSM id, name, address; the number only server-side), language, run_id,
   a random status token (hashed), expires_at = created + 7 days. RLS: no public access, like `areas`.
2. **`POST /api/requests`** (public). Body: name, email, item, budget, place, shop OSM id, consent tick.
   - Refuse without consent. One request per email a day and 2 per address a day.
   - The shop's number comes from our own shop lookup, never from the browser.
   - No shop number, or the number is not on `REACHABLE_PHONE_ALLOWLIST` → still store it, status `waiting`,
     and say so honestly: "We'll call when this shop has agreed to be called."
   - Returns the request id and a status link `/request/{id}#t=<token>`. The token never goes in a query string.
3. **`GET /api/requests/{id}`** with the token in a header: status, and the result when done (the verdict line,
   price, transcript in the buyer's language). No email, no number.
4. **Owner:** `GET /api/owner/requests` and `POST /api/owner/requests/{id}/approve|decline`, Bearer
   `REACHABLE_PHONE_OWNER_KEY` only. Approve starts the phone call exactly as `/api/phone/call` does, with all its
   guards: allowlist, `REACHABLE_REAL_CALLS`, caps, masked numbers in logs.
5. **Recording disclosure for real shops:** the intro (`prompt.disclosure`) adds "This call is recorded." in every
   call language, only for calls to real shops. Sent as `initial_bot_message`, as you just built.
6. Delete expired requests (and their runs) daily, the same way runs expire.

## Rules
- Email is stored, never shown, never logged. Numbers masked in every log line.
- No email sending: the status link is shown once on submit.
- Tests for every refusal (no consent, limits, not allowlisted, wrong token, wrong owner key) and for approve.
- pytest, ruff. No real calls in tests. Don't commit. Report with the file list and the migration name.
