# Frontend 12: request a real call, see its status, owner approves

The backend (`prompts/backend-14-requests.md`) is being built at the same time. Build against its API as
written there; use a fake in tests until it lands.

## 1. Real shops → "Request a real call" (`views/app/`)
- In the Real shops list, each shop gets "Ask this shop". It opens a short form: your name, email, what you need
  (prefilled from the search box), budget, and one tick: "The shop will hear an AI assistant, and the call is
  recorded." Nothing sends without the tick.
- After sending: "Request sent. We call once the owner approves it." plus the status link, with a Copy button.
  Say plainly if this shop hasn't agreed to be called yet.
- Never show a shop's phone number.

## 2. Status page `/request/[id]` (token in the `#t=` fragment, read in the browser, sent in a header)
- Waiting · Approved · Calling · Done · Declined, in the app's plain voice.
- Done: the same result card and transcript view as a search (Original / English / Both), reused, not copied.

## 3. Owner page `/owner`
- A field for the owner key, kept in sessionStorage only, never in a URL. A list of waiting requests:
  item, place, shop, when. Approve / Decline. Approve shows the call going live (reuse the run view).
- No link to it anywhere on the site. `noindex`.

## Rules
- en, mr, hi strings. Phone layout too.
- Tests: no send without the tick; the token never in a URL query; the owner key never in a URL; no number shown.
- typecheck, tests, `next build`, screenshots desktop and phone. Don't commit. Report with the file list.
