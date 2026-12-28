# Codex 04: real calls are invite-only; visitors request access, the owner approves them with a category

Repo `reachable-bharat`. Builds on invites (backend-16, frontend-13, pushed up to `e51c954`). Read first: the end of
`notes/HANDOFF.md`, `docs/API.md` (invites, requests), `phone/`, `requests/`, `views/OwnerView.tsx`,
`views/OwnerInvites.tsx`, `views/JoinView.tsx`, `views/app/ShopRequest.tsx`.

**The decision (owner, 28 Dec).** The owner approves **people**, not calls. A visitor without an invite no longer asks
for a call to one shop; they **request access**. The owner approves them as a category, and their own status page
then becomes their invite. The demo search stays open to everyone.

**Split:** Codex **backend** does §1–2 (`apps/agent` only). Codex **frontend** does §3–4 (`apps/web` only), against
the API below (mock it until the backend lands). Neither commits. **Codex 03 (real search) is being built at the same
time:** backend shares migration 8 with it, so put access requests in their own migration
`20261228220000_access_requests.sql`. Don't touch files under `call/`, `demo_town/`, `packages/run/`.

## 1. Backend: access requests (Codex backend)

- Migration `20261228220000_access_requests.sql` (RLS on, service key only): `access_requests` with id, created_at,
  name, email (lower-cased; never shown in lists), note (what they'd like to find, optional, ≤ 300 chars),
  status (`waiting` | `approved` | `declined`), token_hash (sha256), invite_id (set on approval), decided_at.
  File-store version too.
- `POST /api/access` {name, email, note?, consent: true}: consent must be exactly true; one per email per day,
  two per visitor address per day (reuse the request limits). Returns `{id, status_url: "/access/<id>#t=<token>",
  token}` once.
- `GET /api/access/{id}` with `X-Request-Token`: `{status, message}`; when approved, also `{invite_token, kind,
  per_day}` **once per approval is fine to repeat for this token holder** (the token proves it's theirs). Declined:
  a kind line, no reason needed.
- Owner (owner key): `GET /api/owner/access` (waiting first; name, note, created_at, **no email**),
  `POST /api/owner/access/{id}/approve` {category}, `POST /api/owner/access/{id}/decline`.
- **Categories** (settings, so they can change without code): `tester` = invite kind `person`, per_day 5;
  `real_search` = kind `reviewers`, per_day 21 (needs the per_day max raised to 30: if Codex 03's migration 8 isn't
  in yet, raise it here and say so). Approving creates the invite exactly as `POST /api/owner/invites` does, with
  label = the person's name.

## 2. Backend: real calls are invite-only

- `POST /api/requests` without a valid invite: refuse with `invite_required` and the message "Real calls are by
  invite. Ask for access and we'll let you know on your status page." (403). Referral answers from requests made
  before this change keep working.
- The owner's request list and approve keep working for older waiting requests.
- Tests: access flow end to end (ask → owner approves as each category → status shows the invite → `/api/invites/me`
  with it works), decline, consent missing, daily limits, email never in the owner list, uninvited `POST
  /api/requests` refused, invited still works. `uv run pytest -q`, `uv run ruff check .`. Update `docs/API.md`,
  `docs/DEPLOY.md` (the migration to run). Report at the end of `notes/HANDOFF.md`.

## 3. Web: request access (Codex frontend)

- In Real shops, a visitor **without** a kept invite sees, instead of "Ask this shop": a short line "Real calls are
  by invite" and **"Request real calls"** → a form: name, email ("only to stop repeats; we send no email"),
  "What would you like to find?" (optional), the consent tick (AI assistant, recorded calls). Send stays off until
  ticked. After sending: the status link, shown once, with Copy, and "We'll show your invite here once it's
  approved."
- `/access/[id]` (token from `#t=`, then cleared from the address bar, sent as `X-Request-Token`; noindex):
  Waiting (refresh every 30 s) · Declined (kind line) · Approved → "You're in: real calls, N a day" and the invite is
  **kept exactly as `/join` keeps it** (reuse `lib/live/invites.ts`), then "Find something".
- Invited visitors see Real shops as today (Ask this shop; Codex 03 adds "Find it for me").

## 4. Web: /owner → Access requests (Codex frontend)

- A section above Invites: each waiting request with name, note, when; **Approve as Tester (5 a day)** · **Approve as
  Real search (21 a day)** · **Decline**. No email shown. After approving, it moves to the Invites list.
- en / hi / mr. Tests: form blocked without the tick; token only in the fragment and header; approved status keeps
  the invite; owner list has no email. `npx tsc --noEmit`, `npx vitest run`, `npx next build`. Screenshots (mocked
  API, phone width first) in the repo's `design/review/access/` (not under `apps/web`). Report at the end of
  `notes/HANDOFF.md`.
