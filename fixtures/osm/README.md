# Recorded OpenStreetMap responses

What Photon (photon.komoot.io), Nominatim and Overpass (overpass-api.de) answered on 2026-12-27, for the tests and for
`scripts/anywhere_fixtures.py`. Data © OpenStreetMap contributors, under the ODbL.

The Overpass responses (`overpass-*.json.gz`, the query in `apps/agent/reachable/anywhere/osm.py`) keep only the tags
the app uses: names, and the road, river, place and shop tags. **Phone numbers, addresses, websites and opening hours
were dropped before saving.** Nominatim's licence line is left out, and stated here instead.

`photon-landmarks.json` is what Photon answered on 2026-12-28 for landmarks from shop pages, near Phaltan, Baramati and
Satara (`places.nearby_landmark`), keyed `"<query> @ <lat>,<lng>"`, or `"<query> @ India"` for the place search. Only
names, OSM kinds and coordinates were kept.
