# frontend-14 · Every shop on the map, and real search starts from a place you chose · Claude frontend

`apps/web` only. Mock the API. en / hi / mr, down to 320 px, reduced motion. `npx tsc --noEmit`, `npx vitest run`,
`npx next build`. Screenshots in `design/review/real-search-map/`. Report at the end of `notes/HANDOFF.md`.
**Don't commit.** Never run `git checkout`, `git stash` or `git reset`: the working tree holds other workers'
uncommitted changes.

## Where things are

Main is at `c63813f`. **Uncommitted in the working tree** is Codex's codex-08 part B: in Real shops the buyer previews
the shops (`POST /api/real-search/shops`), unticks any, then starts; the real search is drawn on the map (threads,
glows, verdicts) and `/real-search/[id]` opens that map view. Read `prompts/codex-08-real-search-map.md`, the "codex-08
B" section at the end of `notes/HANDOFF.md`, and look at `design/review/real-search-map/`. **Don't redo it; build on
it.** Claude backend is adding the status fields it mocked (`origin`, `shop_id`, `lat`, `lng`, `approx`, `unlocated`,
`referred_from`, `line_en`, transcript `text_en`, `connected`); see `prompts/backend-17-map-fields.md`.

## 1. While the shops are being looked up: a sweep over the region

`POST /api/real-search/shops` can take up to ~30 s when it searches the web. Meanwhile, a slow sweep of light
travels outward across the town and region on the night map, like a radar pass, with "Looking for shops near
{place}…". When the shops arrive the sweep settles and they light up one by one. Reduced motion: a still glow and the
line only.

## 2. Unlocated shops on an orbit ring around the town

Today `unlocated` web shops sit only in the panel. Put them on a faint orbit ring around the town, spaced evenly, as
small lights: clearly around the town, not on a street. Tap or hover: "Found on the web · {source_domain} · exact
location not known". They get a thread from the buyer and the same ringing / connected / yes / no states as any shop,
in the preview and during the search. Three looks, never mixed: OSM shops exact marks; `approx` shops the existing
soft approximate glow; unlocated shops on the ring.

## 3. The Demo / Real shops toggle and the place (small: keep today's one-screen flow)

The start screen stays exactly as it is: "What do you need, and where?", the big search bar (type, mic, photo), the
place chip under it, the Demo / Real shops toggle, Find it, the "For example" chips, Earlier and Examples. **Add no new
screen or step.** Only:

1. A place the user chose themselves (in either mode) is kept when the toggle is switched.
2. In Real shops, if the place is only a default the user never chose (also when arriving from `/join` via
   `/app?mode=real`), the **existing place picker opens by itself**, with **Use my location** at the top, and Find it
   for me waits until a place is picked. Same picker, same fly-to as today.
3. The picker's note follows the mode: Demo keeps "Shops in a demo search are simulated, wherever it is."; Real shops
   says "Reachable will call real shops near this place."

**Demo must work exactly as before.**

## 4. Works with the API as it is today

Until backend-17 is deployed, the status has no positions. The map must still draw what it can, the panel must work
fully, and nothing may throw when `origin`, positions, `referred_from` or `line_en` are missing.

## 5. Screenshots

Keep it to these: sweep while looking up; preview with OSM, approx and ring shops; calling a ring shop; the picker
opening by itself in Real shops (phone, mr); the real-mode picker note; status without the new fields. Speed matters:
this goes live tonight.
