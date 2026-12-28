# Codex 03: Real search — Reachable phones real shops one after another until it finds the deal

Repo `reachable-bharat`. Backend `apps/agent` (FastAPI, Supabase), web `apps/web` (Next.js). You built invites
(backend-16, frontend-13); this builds on them. Read first: the end of `notes/HANDOFF.md`, `docs/API.md`,
`requests/`, `phone/`, `search/` (how the demo search plans, orders shops, follows referrals, keeps to the budget
and asks before going farther), and the web status page `views/RequestView.tsx`.

**The decision (owner, 28 Dec).** An invited person (Sarvam's reviewers above all) should feel the real product:
one search, and Reachable phones **real** shops one after another, in their language, until one has the item
within budget, then stops and shows the deal. Today an invite only gives one call per tap.

**Don't commit or push.** Don't touch `call/` (the LiveKit demo agent), `demo_town/`, `packages/run/`, `events.py`.
Real calls only through the existing Voice Agents path (`phone/voice_agents.py` `start_call`) and its guards.

## 1. What a real search does

- Input (invited only, header `X-Reachable-Invite`): item, budget (optional), place, language (as `POST /api/requests`
  takes), consent tick (must be exactly true).
- **Shops:** the real shops near the place from OpenStreetMap **with a phone number**, in the order the app's Real
  shops list shows them (nearest first, same category logic). Skip any the who-may-be-called rule refuses (stopped,
  called in 7 days, etc.) and say so in the record ("skipped: called this week").
- **One call at a time.** When a call ends (the `/api/phone/ended` webhook settles it), decide:
  - the shop has it **within budget** (or no budget given and it has it): **stop: that's the deal**;
  - it has it over budget: note it (keep the best over-budget price), go on;
  - no / unknown / not reached: go on;
  - it named another shop: if the referred place was matched surely (not `approx`/`unlocated`) and lies within the
    search's first area, call it next (OSM lookup as today); otherwise keep it as a question for the buyer and go on.
- **Stops at:** the deal, **7 calls placed in this search**, no more callable shops in the first area, the invite's
  day used up, or the global day cap. Going **farther than the first area is never automatic**: it ends with a
  question ("No shop nearby had it within ₹3,000. Look farther, around X?"), answered by the buyer.
- Serverless: no process waits. The webhook for call N places call N+1. Make it idempotent (the webhook can come
  twice; a late webhook for an ended search changes nothing). If a call never ends (no webhook in 4 minutes), the
  next status poll moves on.

## 2. Limits (owner's numbers)

- `REAL_SEARCH_CALLS = 7` per search (settings, env `REACHABLE_REAL_SEARCH_CALLS`, 1..10).
- Invite `per_day` may go up to **30** (migration 8 changes the check from 10 to 30). The reviewers' invite will be
  made with 21 (three full searches).
- Global day cap: the owner will set `REACHABLE_PHONE_CALLS_PER_DAY=50`; check the guard's upper bound allows 50.
- All existing rules stay: kill switch, stop list, 7-day rule, AI + recording disclosure, masked numbers,
  2-minute calls.

## 3. API

- `POST /api/real-search` → `{id, status_url, token}` (token in the `#t=` fragment, like requests).
- `GET /api/real-search/{id}` with `X-Request-Token`: status (`calling` / `done` / `asking` / `stopped`), the calls
  in order (shop name, distance, status, result line, price, `has_item`, words said), skipped shops with reasons,
  the deal (if any), the best over-budget price, open questions (referral, look farther).
- `POST /api/real-search/{id}/answer`: the buyer's answer to a question (referral yes/no/other place, look farther
  yes/no). A yes continues the same search within the same 7.
- The owner's list shows real searches with their calls.
- Migration 8: `real_searches` (or reuse `call_requests` with a `search_id`; your choice, explain it), RLS on,
  service key only.

## 4. Web

- For an invited person, the Real shops panel gets **"Find it for me"** (with the item, budget and consent tick as
  in Ask this shop): it starts a real search. Keep "Ask this shop" for one shop.
- `/real-search/[id]` (or extend the status page): live, refreshing every 5 s: each call as it happens (calling →
  answer), skipped shops, then the deal card (green only within budget, as everywhere) or the over-budget best or
  "none had it". Questions as cards (reuse the referral card). Line: "Real calls · 4 of 7 in this search".
- en / hi / mr, phone width first. `noindex`.

## Done means

- Backend: `uv run pytest -q` all pass, `uv run ruff check .` clean. Tests at least: stops at the first within-budget
  yes; goes on after no / over budget / not reached; never more than 7; skips refused shops with a reason; referral
  in area called next, out of area asked; never widens by itself; webhook twice = once; late webhook changes
  nothing; invite day and global cap stop it; kill switch off places nothing.
- Web: `npx tsc --noEmit`, `npx vitest run`, `npx next build` pass. Screenshots in `design/review/real-search/`
  (mocked API only: **no real calls**).
- `docs/API.md`, `docs/DEPLOY.md` (migration 8, the env values). Report at the end of `notes/HANDOFF.md`.
