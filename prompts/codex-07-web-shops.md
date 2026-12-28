# codex-07 · Shops found on the web (Tavily + Sarvam 105B), for invited users · Codex backend

`apps/agent` only. Don't commit. Write your report at the end of `notes/HANDOFF.md`.

## Why

Real search can only call shops that list a phone number on OpenStreetMap. In small towns almost none do: a real
search in Phaltan on 28 Dec found **no one to call**. The shops are online, but on their own Instagram and Facebook
pages, written in Marathi. A test search for "फलटण मोबाईल शॉप संपर्क" returned 10 Phaltan pages, 5 of them with the
shop's own number in the page text. The same search in English found almost no numbers (Justdial pages come back
empty). So: **search the web in the place's language, let Sarvam 105B read the pages, check every number against the
page, and only then offer the shop to the buyer.**

## 0. First, if it isn't done yet: the item-aware shop list

`requests/shops.py::nearby` returns every shop kind with a phone, so an iPhone search would ring a pharmacy. Before
anything below: choose the OSM shop kinds for the item (reuse the demo's category step if there is one, else 105B
picks from `osm.KIND` only, with a keyword fallback: phone/iPhone/mobile → `mobile_phone`, `electronics`; drill →
`hardware`, `doityourself`). Only those kinds are queued. If none are in range, end with reason `no_numbers` and an
honest message; never "no shop confirmed a match" when no call was made. Plus the calling-hours rule
(`REACHABLE_CALL_HOURS=09:00-20:30` IST, else 409 `shops_closed`; the owner's allowlisted test phone is exempt), if
it isn't in yet. Tests for both.

## 1. Settings

- `TAVILY_API_KEY` (the owner adds it to Vercel). `REACHABLE_WEB_LOOKUP=tavily|off`, default `off`; with `off` or no
  key, nothing below runs and no request goes out.
- `REACHABLE_WEB_CREDITS_PER_DAY`, default 60. An advanced Tavily search costs 2 credits. When today's credits are
  used up, real search uses OSM only and says nothing alarming.
- The free plan has 1,000 credits a month. Never log the key; mask phone numbers in logs as today.

## 2. `requests/webshops.py`

`async def find(item, place, lang, client, meter) -> list[WebShop]`:

1. **Queries.** Ask Sarvam 105B (`sarvam.ask_json`) for up to 3 short search queries for this item and town: first in
   the place's language and script (e.g. `फलटण मोबाईल शॉप संपर्क`), then English (`mobile phone shop Phaltan contact
   number`), then brands or kind words (`Oppo Vivo Samsung dealer फलटण`). It only writes the queries.
2. **Search, one query at a time,** stopping as soon as enough shops pass the checks (the search needs 7 callable
   shops including OSM ones). `POST https://api.tavily.com/search`, header `Authorization: Bearer <key>`, body
   `{"query": …, "search_depth": "advanced", "max_results": 20, "include_raw_content": "text", "country": "india",
   "include_usage": true}`. Count `usage.credits` against the daily cap. Timeout 25 s; a failure means no web shops,
   never a failed search.
3. **Read.** For each result, cut the page text (`content` + `raw_content`) into windows of about 300 characters
   around each phone-like number (at most 6 windows a page) and ask 105B for JSON per shop: `name`, `phone` (exactly
   as written), `landmark_or_area`, `is_shop_contact` (the number is shown as this shop's contact, not a person's, a
   head office's or another business's), `sells` (does it sell this kind of item). One 105B call per few pages, not
   per number.
4. **Check, in our code, never the model's word:**
   - the number, normalised with `call.numbers.normalise_phone`, appears in that same page's text;
   - `is_shop_contact` and `sells` are true;
   - the page mentions the town (in any script), or the landmark resolves near it (below);
   - not a duplicate of another web shop or an OSM shop (same ten digits, or `same_shop` names nearby);
   - the stop list, the 7-day rule and calling hours apply exactly as for OSM shops.
   A page with many numbers for many towns (a finance company's branch list had 50) gives nothing unless one window
   clearly names this town and a shop.
5. **Place on the map,** like referrals: `places.resolve(landmark_or_area, area, client, lang, meter)` near the town.
   Found → `approx=True` with that position. Not found → `unlocated=True` (listed, never drawn as if it were there).
   Resolved farther than 10 km from the place → drop it.
6. **Cache** per (rounded place, shop kinds, language) for 7 days in a new table `web_shops` (migration 11, service
   role only, like the other tables), so a second phone search in Phaltan spends no credits. Store what a search
   needs to call the shop; nothing about the buyer.

`WebShop`: like `RealShop` plus `source="web"`, `source_url`, `source_domain`, `approx`, `unlocated`. Its id is
opaque (`web_<hash>`), never the number.

## 3. The API, invited users only (`require_invite`, as `/api/real-search`)

- **New `POST /api/real-search/shops`** `{place: {label, lat, lng, state?}, item, lang?}` → the shops a real search
  would call, before any call: the item-aware OSM shops first, then, if fewer than 7, the web shops. Each:
  `{id, name, source: "osm"|"web", source_domain?, lat?, lng?, approx?, unlocated?, road_km?}`. **No phone numbers,
  ever, in any response.** Also `{web: "used"|"cached"|"off"|"cap"|"failed", credits_left_today}`. 403
  `invite_required` without an invite; 409 `shops_closed` outside calling hours.
- **`POST /api/real-search`** accepts an optional `shop_ids` (the ones the buyer kept ticked, in order). With it, the
  queue is exactly those shops, rebuilt on the server from the OSM lookup and the `web_shops` cache; an unknown id is
  ignored. Without it, today's behaviour plus web shops when OSM gives fewer than 7.
- The real-search status rows gain `source` and `source_domain`, so the page can say "found on the web · instagram.com".
- `request_for` records `source="web"` for these shops; referrals and the "ask before going farther" question work
  the same for them.

## 4. Cost in the meter

Log each lookup in `usage.py`: Tavily credits and the 105B calls, so the owner sees what web shops cost.

## 5. Tests (fixtures only, never the live API; numbers like `+919000000001`)

- `off` or no key: no request leaves, the result is OSM only.
- A number not in its page text is dropped; an invalid number is dropped; a head-office / many-towns page gives
  nothing; `sells: false` is dropped; duplicates merge with OSM.
- A stop-listed or recently called number is never queued.
- The cap: at 60 credits, no more Tavily requests that day.
- The cache: a second identical lookup within 7 days makes no Tavily request.
- `/api/real-search/shops` never contains a phone number (assert over the whole JSON); 403 without an invite.
- `shop_ids` makes the queue exactly those shops in that order.

## 6. Docs and report

`docs/API.md`: the new endpoint, `shop_ids`, `source`/`source_domain`, `TAVILY_API_KEY`, `REACHABLE_WEB_LOOKUP`,
`REACHABLE_WEB_CREDITS_PER_DAY`, migration 11. In the report: checks run (pytest, ruff), and **one dry run** of `find()`
for "iPhone 17 256GB" in Phaltan (17.9917, 74.4318, `mr-IN`), reading `TAVILY_API_KEY` from the root `.env` and never
printing it (at most 6 credits). Report the shops that passed and why the others were dropped, with numbers masked.
Never place a call in this task.
