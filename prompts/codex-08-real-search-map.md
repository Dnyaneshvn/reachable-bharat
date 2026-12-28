# codex-08 · Real search on the map, with the shops you choose · A: Codex backend (small) · B: Codex frontend

Don't commit. Reports at the end of `notes/HANDOFF.md`. Main has codex-07 (web shops, `POST /api/real-search/shops`,
`shop_ids`); read `docs/API.md` → "Real search" first.

## Why

Today a real search opens `/real-search/[id]`, a plain list. The demo search has the town, the threads and the glows;
the real one, the one judges and invited users watch, has none. And the buyer never sees which shops will be called
before calling. This task fixes both.

## A · Backend (Codex backend, `apps/agent` only, small)

The status rows of `GET /api/real-search/{id}` (`calls` and `skipped`) have no position, so the map can't draw them.
Add to each row: `shop_id` (the preview id: `osm-…` or `web_…`, or null for a referral found during the search),
`lat`, `lng`, `approx`, `unlocated` (the same rules as the preview: an unlocated shop has no `lat`/`lng`). Also add the
search's own `origin: {lat, lng}`. Referral shops get the position the referral path already gives them (`approx` when
only the area is known). Never a phone number or page URL. Tests: the fields are present, an unlocated row has no
position, and the whole JSON never contains a number from the store. Update `docs/API.md`.

## B · Frontend (Codex frontend, `apps/web` only; mock the API, including A's fields)

### B1. Choose the shops before calling (Real shops, invited users)

- After the buyer types the item (and budget) in **Real shops** and the place is chosen, a **"See shops"** step calls
  `POST /api/real-search/shops` (same item, place, lang as the start). While it runs: "Looking for shops near
  {place}…" (a web lookup can take up to ~30 s; keep it calm, never a spinner alone).
- **The list in the panel:** each shop with its name, distance when known, and for web shops a quiet line
  **"Found on the web · instagram.com"** (`source_domain`). All ticked; the buyer can untick any. Keep the server's
  order. Up to 7 can be called; say "Reachable calls up to 7, one at a time, and stops when one has it."
- **The same shops on the map at once,** before any call: OSM shops as normal marks; `approx` web shops with the
  existing soft, larger approximate glow; `unlocated` shops only in the list (a small "location not known" note),
  never drawn.
- `web` is `cap` or `failed`: show the OSM shops and one quiet line ("Showing shops from the map only right now.").
  No shops at all: the honest message (`no_numbers`), and Look farther as today. Never show credits to the buyer.
- **"Find it for me"** sends `shop_ids` = the ticked ids in order. Nothing ticked → the button stays off.

### B2. Watch the calls on the map

- After the start, **stay in the app's map view**, with the real search's progress in the side panel (the calls,
  what each shop said with the English under it, the deal, the questions, Look farther), instead of jumping to the
  bare list page. Keep the private link: `/real-search/[id]#t=…` must still work when opened on another device, and
  should now open this same map view.
- Fold the polled status (every 5 s while `calling`) into the scene's `ShopView`/`ThreadView`, the way a demo run is
  folded in `scene/model.ts`: a thread from the buyer (`origin`) to each called shop; `calling` → `dialing`, connected
  → `connected`, then the verdict: `yes` (within budget) green, over the limit drawn apart (`over`), `no`, or
  `unknown`. `approx` shops get the approximate thread. A referral found during the search appears as a new shop
  with a referral thread from the shop that named it. Unlocated rows stay in the panel only.
- Reduced motion, the 320 px phone width, and en / hi / mr as everywhere. No phone numbers anywhere, ever.

### B3. Every shop animates, and looks as certain as it is

- **While the shop lookup runs** (up to ~30 s): a slow sweep of light travelling outward across the town and region on
  the night map, like a radar pass, with "Looking for shops near {place}…". When results arrive the sweep settles and
  the shops light up one by one. Reduced motion: a still glow and the line only.
- **Unlocated shops sit on a faint orbit ring around the town,** spaced evenly, as small lights: clearly around the
  town, not on a street. Tap or hover: "Found on the web · instagram.com · exact location not known". They get a
  thread from the buyer and the same calling / yes / no states as any shop. This replaces "list only" for them in
  B1 and B2.
- So three looks, never mixed up: OSM shops exact marks; `approx` shops the soft glow at the landmark; unlocated
  shops on the ring.

### Screenshots (mocked) in `design/review/real-search-map/`

Choosing: OSM + web shops, one unticked, one unlocated (phone and desktop). Calling: second shop ringing, first a
"no". Done: a yes within budget. A web `cap` line. Marathi phone. Before/after of `/real-search/[id]`.

### Checks

`npx tsc --noEmit`, `npx vitest run`, `npx next build`, mocked browser checks.
