# Codex 05: access requests become a waitlist; the owner sends invites personally

Repo `reachable-bharat`, main at `e5d14d0` or later. Builds on codex-04 (access requests). Read `docs/API.md`
(access, invites), `requests/access.py`, `views/app/AccessForm.tsx`, `views/AccessView.tsx`, the /owner Access
section, `lib/live/invites.ts`, `lib/live/access.ts`. Don't commit. Don't touch `call/`, `demo_town/`,
`packages/run/`, the real-search code.

**The decision (owner, 28 Dec).** Real calls are invite-only. Visitors **join the waitlist**. The owner picks people
and sends each one their invite **personally, by email from his own inbox** ("do things that don't scale"). We send
no automated email. As a backup, a person who comes back on the same device is let in automatically.

**Split:** Codex **backend** does §1 (`apps/agent`). Codex **frontend** does §2–3 (`apps/web`). Same API names as
codex-04; only the wording and the small additions below change.

## 1. Backend (Codex backend)

- `POST /api/owner/access/{id}/approve` now returns, to the owner only, `{invite_link: "/join#i=<token>", email,
  name, kind, per_day}` **once** (the token in clear is never stored; the link is built from the invite token made
  at approval). The owner list (`GET /api/owner/access`) still never includes email.
- An approved row in the owner list shows `approved_at` and the invite's label, so the owner can see who's in.
- Tests: email and link only in the approve answer, never in the list; approving twice doesn't make a second invite
  (second answer: already approved, no link); `uv run pytest -q`, `uv run ruff check .`. Update `docs/API.md`.
  Report at the end of `notes/HANDOFF.md`.

## 2. Web: the waitlist (Codex frontend)

- Wording everywhere: **"Join the waitlist"** (button), "Real calls are invite-only for now. Join the waitlist and
  we'll email you your invite." Fields: name, email ("we'll use it only to send your invite"), "What would you like
  Reachable to find?" (optional), the consent tick as today.
- After joining: "You're on the waitlist. We'll email your invite, or come back to Reachable on this device." The
  status link stays (shown once, Copy) for other devices.
- **Device backup:** keep the status link (id + token) in localStorage when joining. On load, if one is kept and no
  invite is: check `GET /api/access/{id}`; approved → keep the invite exactly as `/join` does, show "You're in: real
  calls, N a day" in Real shops, forget the waitlist entry; declined → say it once kindly, then forget it.
- `/access/[id]` reads as the waitlist status ("You're on the waitlist" / "You're in" / declined).

## 3. Web: /owner → Waitlist (Codex frontend)

- Rename the section "Waitlist". Approve as Tester (5 a day) / Real search (21 a day) / Decline, as today.
- After approving: a card with the person's name and email and the invite link, a **"Copy email"** button, a **"Copy
  invite message"** button (text: "Hi <name>, you're in! Here's your Reachable invite: <full https link>. It gives
  you N real calls a day. — Dnyanesh"), and "Shown once". A `mailto:` link with that subject and body is fine too.
- en / hi / mr. Tests: the email never in the list view; the invite message holds the full link; the device backup
  joins on approval and forgets on decline. `npx tsc --noEmit`, `npx vitest run`, `npx next build`. Screenshots
  (mocked API) in the repo's `design/review/waitlist/`. Report at the end of `notes/HANDOFF.md`.
