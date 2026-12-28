# frontend-15: look farther shows a loader and a shop list to tick; "Be the shopkeeper"; a live map during calls; Search again keeps the search

You work in `apps/web` of `~/Desktop/reachable-bharat` (Next.js 16.5, TypeScript, vitest). The owner tested real search
on 28 Dec and found these problems. The backend for part 2 is **already done and uncommitted** in the tree
(`apps/agent/reachable/requests/real.py`, `phone/routes.py`, `tests/test_real_search.py`, `docs/API.md`). Read
`docs/API.md` → the real-search section (the `choose` question) before you start.

**Rules**
- Don't touch `apps/agent/`. Don't commit. Never run `git checkout`, `git stash` or `git reset`: others' uncommitted work
  shares this tree.
- **Never place a real call.** Don't press "Find it for me" or "Call these" against production. Test with vitest and a
  local dev server with mocked API answers (as in frontend-14).
- Keep today's one-screen flow. Add no new screen or route (part 3 links to the existing `/try`).
- Never show or log a phone number. No personal data in URLs (an item name in `/try?item=` is fine, as today).
- Every new string goes in `lib/i18n/en.json`, `mr.json` and `hi.json` (wording below). Add any word you're unsure of
  to `design/words-to-check-mr-hi.md`.
- Respect `prefers-reduced-motion` for any new motion.

## 1. A loader after "Yes, look farther"

Today, after the buyer taps yes on the `farther` question, only the buttons grey out. The answer takes **20–40 s**
(the web lookup for the next town), so it looks broken.

- While that answer is pending, replace the question with a status line: **"Looking for shops around {place}…"**,
  where `{place}` is `question.place.name`. Use `role="status"`.
- Run the same radar sweep on the map as the first lookup (frontend-14), centred on `question.place`.
- If the answer fails, show the error as today and give the question back.

## 2. Look farther returns a list to tick, and calls nothing until then

Backend (done): a yes to `farther` **no longer calls anyone**. It either ends with reason `none_farther`
(already handled: "No other shops with a public number within 10 km."), or comes back `asking` with one question:

```
{ proposal_id: "choose", kind: "choose", message, message_en, place: {name, lat, lng},
  shops: [ { id, name, source: "osm"|"web", source_domain?, lat?, lng?, approx?, unlocated?, road_km? } ] }
```

Answer: `POST /api/real-search/{id}/answer` with `{ proposal_id: "choose", accepted: true, shop_ids: [...] }` (at least
one, else 400) to call those in that order, or `{ proposal_id: "choose", accepted: false }` to call nobody (the search
ends, status `done`).

- In `lib/live/real-search.ts`: add `kind: "choose"` and `shops?` to the question type, and `shop_ids?` to the answer.
  Pass shop names through `publicText` as the first list does.
- In `views/RealSearchView.tsx`: render a `choose` question as **the same tick list as the first step** in
  `views/app/SearchForm.tsx`: same rows, same labels ("Found on the web · {domain}", "Location not known", distance),
  **all ticked by default**. Reuse that row markup. Extract a small shared component if that's cleaner, but keep
  SearchForm's behaviour unchanged.
  - Heading: **"Shops around {place}"**.
  - Buttons: **"Call these"** (disabled when nothing is ticked) and **"Stop here"**.
- Draw these shops on the map like the first preview (exact mark, soft glow for `approx`, the orbit ring for
  `unlocated`), around `question.place`.
- Never render a `choose` question with `ReferralCard`.

## 3. "Be the shopkeeper yourself" (links the existing `/try`)

`/try` (`views/TryView.tsx`) already lets a visitor play the shopkeeper in the browser, and it reads `?item=`.

- On `RealSearchView`, when the search is over with no confirmed match, show a quiet line with a link:
  **"No shop picked up? Be the shopkeeper yourself."** → `/try?item={encodeURIComponent(item)}`.
  "Over with no confirmed match" means status `done` or `stopped` with no `deal`, including `none_farther`,
  `invite_cap`, `no_numbers` and all calls "Didn't pick up".
- On the app's Real shops preview, when the lookup finds **no shops** (`search.empty`), show the same link.
- Don't show it while calls are still going, or when a shop has confirmed the item.

## 4. The map stays alive during calls

On `/real-search/[id]` the map uses a fixed still frame (`browseShot(Infinity)`), so during a call it looks paused.

- While a call is `calling`/`connected`: ease the camera towards the shop being called (for a ring shop, towards its
  spot on the ring) and pulse the ringing thread, as the demo does. Between calls, ease back to show the whole area.
- When the search is over, settle on the whole area.
- With reduced motion: no camera moves; a static highlight on the current shop only.

## 5. "Search again" keeps the search

Today "Search again" goes to `/app?mode=real` and the form comes back empty.

- Before leaving for the result page, save the last real search's draft (item, budget, place with lat/lng/state) in
  `localStorage` under one key. Use the existing draft helpers in `lib/live/real-search.ts` if they fit.
- "Search again" opens Real shops with that item, budget and place filled in, and the picker closed.
- Don't put the item or place in the URL.

## Wording

| key (suggested) | en | mr | hi |
|---|---|---|---|
| looking farther | Looking for shops around {place}… | {place} जवळ दुकानं शोधतोय… | {place} के आस-पास दुकानें ढूँढ रहे हैं… |
| choose heading | Shops around {place} | {place} जवळची दुकानं | {place} के आस-पास की दुकानें |
| choose note | Choose which to call. | कोणाला फोन करायचा ते निवडा. | चुनें किसे फ़ोन करना है। |
| call these | Call these | यांना फोन करा | इन्हें फ़ोन करें |
| stop here | Stop here | इथेच थांबा | यहीं रुकें |
| be the shopkeeper | No shop picked up? Be the shopkeeper yourself. | कोणी फोन उचलला नाही? तुम्हीच दुकानदार बना. | किसी ने फ़ोन नहीं उठाया? खुद दुकानदार बनिए। |

## Checks and report

- `npx tsc --noEmit`, `npx vitest run` and `npx next build` all pass.
- Add vitest cases:
  - a `choose` question renders ticks, all checked;
  - "Call these" sends the ticked `shop_ids` in order, and is disabled with none ticked;
  - "Stop here" sends `accepted: false`;
  - the loader shows the place name while a farther answer is pending;
  - the shopkeeper link appears for `none_farther` and for all-missed calls, and not while calling or after a deal;
  - Search again restores the draft.
- Screenshots in `design/review/real-search-map/f15-*.png`, from mocked answers:
  1. the farther loader with the sweep;
  2. the choose list (OSM, approx and ring shops) on the map;
  3. a missed call with the shopkeeper link, in Marathi;
  4. the camera on a ringing shop;
  5. Search again with the form filled in.
- Report: what you changed (file list), the check results, the screenshots, and anything you couldn't do or chose
  differently. Update `notes/HANDOFF.md` briefly.
