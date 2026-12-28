# backend-17 · Real-search status for the map, and web shops placed near their landmark · Claude backend

`apps/agent` only. Tests, ruff, `docs/API.md`, report at the end of `notes/HANDOFF.md`. **Don't commit.** Never run
`git checkout`, `git stash` or `git reset`: the working tree holds other workers' uncommitted changes.

## Where things are

Main is at `c63813f`. **Uncommitted in the working tree** is Codex's codex-07: shops found on the web via Tavily and
Sarvam 105B (`reachable/requests/webshops.py`, `webcache.py`), the item-aware shop list, calling hours, migration 11,
and the invite-only `POST /api/real-search/shops`. Read `prompts/codex-07-web-shops.md`, the "Codex 07" section near
the end of `notes/HANDOFF.md`, and `docs/API.md` → Real search. **Don't redo any of it.**

Also uncommitted: Codex's frontend for codex-08 part B (choosing shops, then the real search drawn on the map). It
was built against mocked fields that the API doesn't return yet. Its notes are in the "codex-08 B" section at the end
of `notes/HANDOFF.md`. This task adds those fields.

## 1. Positions and links on `GET /api/real-search/{id}`

- The search's `origin: {lat, lng}`.
- On every `calls` and `skipped` row: `shop_id` (the preview id, `osm-…` or `web_…`; null for a shop found by
  referral during the search), `lat`, `lng`, `approx`, `unlocated`. An unlocated row has no `lat`/`lng`.
- On referral rows: `referred_from`, the request id of the call whose shopkeeper named this shop.
- `line_en`, and `text_en` on transcript lines: English under the original. Use the translation the phone runs
  already make for the record; if a line has none, leave the field out (the page falls back to the English verdict).
- While a call is live: `status: "connected"` once the shopkeeper has answered (or `reached: true`), so the map can
  show connected rather than ringing.
- Referral shops keep the position the referral path already gives them (`approx` when only the area is known).

## 2. Web shops placed near their landmark, for any town

In codex-07's Phaltan dry run all 5 web shops came out `unlocated`, though their pages name landmarks ("Shivaji
Maharaj Chowk", "near Namdoshi petrol pump, Ring Road", "Ded Chowk", "opposite Shriram Karkhana"). Make
`landmark_or_area` → `places.resolve` find such landmarks near the search's place, through Photon/OSM, so these
shops come out `approx` with a position.

**It must be general.** Don't add entries to the demo landmark lists in `places.py` (`_PHALTAN`, `_PUNE`); they
belong to the simulated demo towns. Test with fixtures for a town that is not in those lists (e.g. Baramati or
Satara) as well as Phaltan. A landmark resolved farther than 10 km from the place is still dropped, and a shop whose
landmark can't be found stays `unlocated` (never placed at the town centre as if known).

## 3. Rules that don't change

Never a phone number or page URL in any response (keep the whole-JSON assertion and extend it to the new fields).
Invite-only as today. No Tavily credits unless a live check is truly needed (at most 4; read `TAVILY_API_KEY` from the
root `.env`, never print it). No calls.

## 4. Report

Checks run (pytest, ruff), the new fields with one example status JSON (fake data), and the landmark results for the
5 Phaltan shops replayed offline: which became `approx`, which stayed `unlocated`, and why.
