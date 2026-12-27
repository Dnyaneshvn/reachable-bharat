# Backend 12: a search from anywhere in India

The site only searches from three fixed towns (Pune from Narhe, Phaltan, Baramati). Let the buyer pick any place in India.
The frontend worker builds the screen at the same time from `prompts/frontend-09-anywhere.md`, so **write the contract
first** (step 1) and keep to it.

Two modes on the same place:
- **Demo** (default): invented shops placed around the chosen point, labelled simulated, with the full live search and
  real calls to simulated shopkeepers, in the place's language. Same rule as now: shops invented, agent real.
- **Real shops**: the real shops near that point, from OpenStreetMap: name, kind, distance. **No calls and no made-up
  answers.** A real shop never appears in a run, in a call or in a shopkeeper's words.

## Rules
- **Local LiveKit only.** `.env` points at the local server (`ws://127.0.0.1:7890`, started from
  `~/.local/share/reachable-livekit/`). Never point it at a LiveKit Cloud project: the live site's agent is on one, and a
  local agent would take visitors' calls.
- Tests use recorded responses from fixtures. No network in tests.
- Sarvam spend: at most **15 credits**. Log each live try and its cost in `docs/SARVAM.md`.
- Don't commit or push. Don't touch `apps/web` (the frontend worker's) except the contract types in `packages/run` if
  they need a new field, and say so in the report.
- Keep Pune, Phaltan and Baramati exactly as they are: their shops, distances and recorded runs must not change.

## 1. Contract (do this first, then tell me)
Add a section "Anywhere" to `docs/API.md` and a fixture for every response in `fixtures/api/anywhere/`, so the frontend
can build against them before your code works:
- `GET /api/places?q=…`: places in India for a search box (name, area, district, state, lat, lng).
- `GET /api/places/reverse?lat=…&lng=…`: the place for "Use my location".
- `GET /api/area?lat=…&lng=…`: everything the map and both modes need. Its roads, in the format the baked town maps use
  (see `apps/web/scripts/bake-map.ts` and `apps/web/lib/map/load.ts`), so the same map can draw them; the language;
  the invented shops; and the real shops.
- `POST /api/search` takes a chosen place as well as a town.

## 2. Places
- Search through **Photon** (photon.komoot.io), which allows search-as-you-type. Limit it to India. Reverse lookup through
  Photon or Nominatim. Go through our API, not from the browser: send a generic User-Agent naming the app only, cache
  results, and keep to each service's usage policy (Nominatim: at most 1 request a second, no search-as-you-type).
- Round every coordinate to 3 decimals (about 100 m) before it's used or stored. Store nothing about a place outside the
  run, which already expires after 24 hours.
- Limit lookups per visitor, like the other limits (`REACHABLE_…`, with defaults).

## 3. The language of a place
From the state: Maharashtra → Marathi, Tamil Nadu → Tamil, Telangana and Andhra Pradesh → Telugu, Karnataka → Kannada,
West Bengal → Bengali, Gujarat → Gujarati, the Hindi-speaking states → Hindi. Only the 8 tested languages; any other
state → Hindi, and say that in the response so the screen can tell the buyer. The buyer can still change it.

## 4. Invented shops around any point
- 6–8 shops, some near (within the radius) and some farther, so a referral and an "ask before going farther" can happen,
  like Narhe. Put them on real roads from the area's map, never inside a real shop's spot.
- Names, people and stock are invented and in the place's language, with English beside them, like the YAML shops.
  Have `sarvam-105b` write them once per area, check them against the same schema as `demo_town/shops/*.yaml`, and
  cache them. If that fails, fall back to the existing shop templates translated with Mayura. No real business's name:
  check the invented names against the real shop names in the area and pick again on a match.
- Distances: straight-line × 1.3, marked as an estimate ("about 3.2 km"). No routing service.
- Voices: a Bulbul voice per shop, as now, for that language. The agent's own voice stays the same.
- Every invented shop carries the same "simulated" marking the current ones do, all the way to the run events.

## 5. Real shops
- One Overpass query per area: shops of the kinds we search (hardware, electrical, electronics, mobile, chemist,
  appliances, and so on). Name, kind, position and distance only. **Not the phone number**, even where OpenStreetMap has
  one. Cache per area for at least a day. Credit "© OpenStreetMap contributors".
- If Overpass is slow or down, the area still loads, with the real shops marked "not available right now".

## 6. Check it
- Unit tests for every new part, from fixtures.
- One full live search (local LiveKit) from each of two new places in different languages: one in Tamil Nadu, one in
  Karnataka. The search has to find the item. Save both runs in `fixtures/runs/candidates/`.
- All existing tests still pass.

## Report
- the contract, and anything you changed in it after telling me;
- for each new place: the invented shops, the language and the run's outcome, with the time and cost;
- what Photon, Nominatim and Overpass returned for each, and how you cache them;
- the test counts, the credits spent, and anything you couldn't do.
