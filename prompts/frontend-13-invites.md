# Frontend 13: invite links, real calls for invited people, Invites in /owner

Do this after frontend-12 (request pages and `/owner`), in `apps/web` only. Backend: `prompts/backend-16-invites.md`
and `docs/API.md` (read only). Don't touch `apps/agent` or `packages/run`. Don't commit.

**The decision.** The owner approves people, not calls. Someone with an invite link (people the owner knows, and
one link for Sarvam's reviewers) makes real calls to shops at once, up to 5 a day. Without an invite, a request
still waits for the owner.

## 1. `/join`

- Reads the invite from the **fragment** `#i=<token>` (never the query string), calls `GET /api/invites/me`
  with header `X-Reachable-Invite`, then clears the fragment from the address bar.
- Valid: "You're invited to real calls. Reachable will ring real shops for you: up to 5 a day, N left today."
  Keep the invite in `localStorage` (so it survives a closed tab), with a "Forget this invite" button.
  Then a clear way into a search ("Find something").
- Invalid or switched off: a calm line saying the link doesn't work any more, and the normal app still works.
- `noindex`. Mobile first. en / hi / mr.

## 2. Real calls for invited people

- Every `POST /api/requests` and referral answer sends `X-Reachable-Invite` when one is kept.
- "Ask this shop" for an invited person: no email field needed (optional), the consent tick stays, the button
  says it will call now. The status page goes straight to calling, then the result.
- When the backend says it waits (no calls left, shop called this week, shop asked not to be called, no more
  calls today), show its message as it is: don't make up reasons.
- A small line where real calls are offered: "Real calls · 3 of 5 left today".

## 3. `/owner` → Invites

- Make an invite: who it's for (label), kind (person / reviewers), calls a day (1 to 10, default 5). The link is
  shown **once** with a Copy button and "You won't see this link again".
- The list: label, kind, calls today / per day, last used, on/off, and "Switch off".
- In the calls list: which invite made each call, and a "Don't call this shop again" action
  (`POST /api/owner/stops`).
- The owner key stays in sessionStorage only, as in frontend-12.

## 4. Also, from the frontend-12 review

- **The referral question on the status page.** When `GET /api/requests/{id}` has `referrals`, show each as a
  question card: "<shop>, **<place>** (heard as '<heard>'), call them?" with **Yes**, **Not this place ✎**
  (the offered `candidates`, or a typed place) and **No**, sent to `POST /api/requests/{id}/answer` with the token
  header (and the invite header when kept). Use the backend's `message` as it is.
- The text "calls it once the owner approves" changes with invites: invited → "calls it now"; not invited →
  as today.
- On the owner page after a call, the button says "Back to the list", not "Search again".
- On the start screen, the Real shops text is hard to read over the map's labels: give it a readable backing.

## Done means

- `npx tsc --noEmit` clean, `npx vitest run` passes (add tests: fragment read and cleared, header sent when kept,
  forget clears it, the once-only link), `npx next build` OK.
- Screenshots in `design/review/invites/`: /join valid and invalid (phone width), an invited request calling,
  /owner Invites. Report at the end of `notes/HANDOFF.md`.
