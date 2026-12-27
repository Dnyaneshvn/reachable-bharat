# Anywhere: API responses to build against

The responses of `docs/API.md`, section "Anywhere", written by `scripts/anywhere_fixtures.py` from what Photon,
Nominatim and Overpass really returned on 2026-12-27 (`fixtures/osm/`). Places, roads, localities and real shops are
real: © OpenStreetMap contributors, ODbL. **The invented shops are examples** written by hand; the API has
`sarvam-105b` write them, so a real response has other names in the same shape.

| File | Request |
|---|---|
| `places-gandhipu.json` | `GET /api/places?q=gandhipu` (Gandhipuram in Coimbatore first) |
| `places-sarasvatipuram.json` | `GET /api/places?q=sarasvatipuram` |
| `places-none.json` | `GET /api/places?q=qxzvbn`: nothing found |
| `reverse-coimbatore.json`, `reverse-mysuru.json` | `GET /api/places/reverse?lat=11.018&lng=76.968`, `?lat=12.301&lng=76.630` |
| `reverse-outside.json` | the same for a point outside India: `422` |
| `area-gandhipuram.json` | `GET /api/area?lat=11.018&lng=76.968`: Tamil |
| `area-sarasvatipuram.json` | `GET /api/area?lat=12.301&lng=76.630`: Kannada |
| `area-real-unavailable.json` | the Gandhipuram area when OpenStreetMap couldn't be reached: no roads, no real shops, the demo still there |
| `search-place.json` | `POST /api/search` with a `place`: the request and the `201` |
| `search-place-events.json` | `GET /api/runs/:id/events` at the start of that search: `lead.added` with `road_estimate` |
| `error-outside-india.json`, `error-unavailable.json` | `422 outside_india`, `503 unavailable` |
