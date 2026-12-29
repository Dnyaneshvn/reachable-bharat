# Backend API (v1)

What the web app calls. **Everything below is built.** Recorded runs aren't here: the web app bundles them.
Owner: backend. Run events are defined in [CONTRACT.md](CONTRACT.md); this file
covers how to start a run, receive its events and answer it.

## Basics
- **Deployed, the API is on the same address as the web app**, under `/api`, so no base URL and no CORS are needed. Locally it is
  `http://localhost:8000` (`NEXT_PUBLIC_API_URL`), and CORS allows `http://localhost:3000`, or the list in `REACHABLE_WEB_ORIGINS`.
- Requests and responses are JSON in UTF-8. An upload is the file itself as the body, with its `Content-Type`, not a form. Times are ISO 8601, UTC.
- There are no accounts. Live run and proposal IDs are long, random and unique across runs, and **whoever
  holds one can read or answer it**. Don't log them or put them in analytics. (Fixtures use short IDs.)
- No response ever contains a Sarvam key, a LiveKit secret or an unmasked shop number.

| Endpoint | Does |
|---|---|
| `POST /api/dictate` | Turns a spoken request into text |
| `POST /api/photo` | Finds the item on a photo of a label or list |
| `POST /api/search` | Plans a search among the simulated shops of the demo town |
| `GET /api/places` | Places in India for the search box |
| `GET /api/places/reverse` | The place at the buyer's location |
| `GET /api/area` | The map, the invented shops and the real shops around a place |
| `POST /api/search/:id/start` | Begins calling |
| `POST /api/search/:id/stop` | Calls nobody else |
| `POST /api/search/:id/answer` | The buyer accepts or declines a proposal |
| `POST /api/search/:id/take` | The visitor answers one of the calls themselves |
| `GET /api/runs/:id/events` | Every event so far, for late joiners and replays |
| `POST /api/try` | The agent calls the visitor in the browser |
| `GET /api/health` | Whether the store, LiveKit and the Sarvam key are there |

## The `live` object
Everything needed to join a run's LiveKit room. Returned wherever a run can be watched.

```json
{
  "room": "run_5tq9XvB2mLk8RwYc",
  "url": "wss://reachable.livekit.cloud",
  "token": "eyJhbGciOi…",
  "expires_at": "2026-12-25T06:34:12.000Z"
}
```

The token can only subscribe, except the ones from `POST /api/try` and `POST /api/search/:id/take`, which can also publish
a microphone.

## `GET /api/towns`
The demo towns, for the picker. `languages` are what the shops there speak, the town's own first.
```json
{ "towns": [ { "id": "pune", "name": "Pune", "name_local": "पुणे", "state": "Maharashtra",
               "languages": ["mr-IN", "hi-IN", "gu-IN"], "center": { "name": "Narhe", "lat": 18.4447, "lng": 73.8217 } } ] }
```
In this order, the first one being the default to show: `pune` (15 shops), `phaltan` (20) and `baramati` (3). `center` is where the buyer is, so for Pune
it is Narhe. There is no town per language: the Tamil, Telugu, Kannada, Bengali and
Gujarati shops are in Phaltan. Pune has one trader who speaks Gujarati.

## Anywhere
A search from any place in India, not only the three towns. **Being built (backend-12)**: the shapes below are fixed,
and every response has a fixture in [`fixtures/api/anywhere/`](../fixtures/api/anywhere/) to build against. The two
places in them are Gandhipuram in Coimbatore (Tamil Nadu) and Sarasvatipuram in Mysuru (Karnataka). Their roads,
localities and real shops are real, from OpenStreetMap on 2026-12-27; their invented shops are examples, and the real
response will have others.

One place, two modes:
- **Demo**: `demo.shops`, invented around the place and marked `simulated: true`, and the same live search as in the
  towns, with real calls to simulated shopkeepers in the place's language.
- **Real shops**: `real.shops`, the real shops near the place, from OpenStreetMap: name, kind, position and distance.
  **Nothing else, not even a phone number. Search simulations never call them.** A real request uses a separate lookup below.

Wherever real shops or a new place's roads are shown, credit **"© OpenStreetMap contributors"** (`attribution`).

**Coordinates of a place are rounded to 3 decimals** (about 100 m), by the server too: round the browser's location
before sending it. A shop's position isn't rounded, so it stays on its road.

### The `Place` of a place
```json
{ "id": "osm-n295998158", "name": "Gandhipuram", "area": "Coimbatore", "district": "Coimbatore North",
  "state": "Tamil Nadu", "lat": 11.018, "lng": 76.968,
  "language": { "lang": "ta-IN", "state": "Tamil Nadu", "fallback": false } }
```
- `area`: the city or town it is part of, `district`: the district or taluk, as OpenStreetMap has them. Either may be
  `null`. `state` is always there. Names are in English where OpenStreetMap has them.
- `language.lang` is the language of the calls there, from the state: Maharashtra Marathi, Tamil Nadu Tamil,
  Telangana and Andhra Pradesh Telugu, Karnataka Kannada, West Bengal Bengali, Gujarat Gujarati, Kerala and
  Lakshadweep Malayalam (`ml-IN`), Punjab Punjabi (`pa-IN`), Odisha Odia (`od-IN`), and Hindi in Uttar
  Pradesh, Bihar, Madhya Pradesh, Rajasthan, Haryana, Delhi, Chandigarh, Himachal Pradesh, Uttarakhand, Jharkhand
  and Chhattisgarh.
- **`fallback: true`**: the state's language isn't one we call in, so `lang` is `hi-IN`. Say so in one line ("Calls
  in Hindi: Assamese isn't supported yet"). `state_lang` is the state's own language when the contract has a code
  for it; since Malayalam, Punjabi and Odia were added (backend-13), none is left, so today it is always left out.
  The buyer can still choose another `call_lang`.

### `GET /api/places?q=gandhipu`
For the search box, as the buyer types. `q` is 2 to 80 characters. Send it once the buyer stops typing for about 250 ms,
and drop answers to older requests.
```json
{ "places": [ Place, … ], "attribution": "© OpenStreetMap contributors" }
```
Up to 8, best match first, only in India and only places (cities, towns, villages, localities), not streets or
buildings. `[]` when nothing matches. From Photon (photon.komoot.io) through our API; the browser never calls it.
Fixtures: `places-gandhipu.json`, `places-sarasvatipuram.json`, `places-none.json`.

### `GET /api/places/reverse?lat=11.018&lng=76.968`
For "Use my location": the named place nearest to that point. `{ "place": Place }`, whose `lat` and `lng` are that
place's, so the search starts there. `422 outside_india` for a point outside India, `404 not_found` if there is no
named place within about 5 km. Fixtures: `reverse-coimbatore.json`, `reverse-outside.json`.

### `GET /api/area?lat=11.018&lng=76.968`
Everything the map and both modes need. Send the `lat` and `lng` of a `Place`. The first time anybody asks for a point
it takes **up to about 30 s**, because the shops are written for it then; after that about 50 ms, for 24 hours. Show the
map's loading state till then. Fixtures: `area-gandhipuram.json`, `area-sarasvatipuram.json`, and
`area-real-unavailable.json` (OpenStreetMap's shops couldn't be fetched).
```json
{
  "id": "11.018,76.968",
  "place": Place,
  "center": { "name": "Gandhipuram", "lat": 11.018, "lng": 76.968 },
  "radius_km": 5,
  "map": { "status": "ok", "origin": { "lat": 11.018, "lng": 76.968 }, "unit": 1,
           "roads": [[2, 12, -40, 3, 18, …]], "water": [[…]], "buildings": [] },
  "demo": {
    "shops": [
      { "id": "sim-selvam-hardware", "name": "Selvam Hardware", "name_local": "செல்வம் ஹார்ட்வேர்", "kind": "hardware",
        "place": { "name": "Cross Cut Road, Gandhipuram", "lat": 11.01934, "lng": 76.96585 },
        "phone_masked": "+91 94••• ••318", "road_km": 0.6, "road_estimate": true,
        "zone": "Gandhipuram", "language": "ta-IN", "simulated": true }
    ],
    "farther": [ { "name": "Kuniamuthur", "name_local": "குனியமுத்தூர்", "lat": 10.962, "lng": 76.952, "radius_km": 1.5, "road_km": 8.2 } ]
  },
  "real": {
    "status": "ok",
    "shops": [ { "id": "osm-n4567", "name": "…", "name_local": "…", "kind": "hardware", "lat": 11.0172, "lng": 76.9661, "road_km": 0.4, "road_estimate": true } ]
  },
  "attribution": "© OpenStreetMap contributors",
  "expires_at": "2026-12-28T09:30:00.000Z"
}
```
- **`map`** is a town map like `public/map/<town>.json` (`lib/map/load.ts`, `TownData`), so the same code draws it,
  with one difference: **x and y are metres east and north of `map.origin`**, not of Phaltan.
  `x = (lng − origin.lng) × 111,320 × cos(origin.lat)`, `y = (lat − origin.lat) × 110,665`, in whole `unit` metres,
  delta-encoded, road rows starting with the road class (0 widest to 4). Main roads reach about 9 km out, small streets
  about 1.6 km round the centre. **`buildings` is always `[]`**, and `water` may be. `status: "unavailable"` when
  OpenStreetMap couldn't be reached: `roads` and `water` are then `[]`, `real.status` is `unavailable` too, and the
  demo still works.
- **`demo.shops`**: the invented shops a buyer could find in a list, usually 6, and 4 when the map couldn't load
  (then only near ones). Names, people and stock are made
  up, in the place's language (`name_local`) with English beside them (`name`), and no name is a real shop's there.
  Each stands on a real road, never on a real shop's spot. Never their stock. `zone` is `center.name` for those near
  the buyer, within `radius_km`, else the `name` of one of `farther`. A shop that is on no list doesn't appear here,
  only in a search's `lead.added`, when another shop names it, like Ranvata in Pune.
- **`demo.farther`**: real localities further away, where a search can ask to go on (`proposal.raised`, `to_area`).
- **`real.shops`**: up to 40 real shops within 5 km, nearest first. `kind` is one of `hardware`, `electrical`,
  `electronics`, `mobile`, `chemist`, `appliances`, `kitchenware`, `building`, `paint`, `auto`, `furniture`, `bags`,
  `fabric`, `surgical`, `general`. `name_local` only where OpenStreetMap has the name in the place's script.
  `status: "unavailable"` with `shops: []`: show "Real shops couldn't load right now", and keep Demo working.
- **Every `road_km` here is an estimate**, the straight line × 1.3, with `road_estimate: true`: show "about 3.2 km".
- `expires_at`: when this area's shops and map are forgotten. Asking again after that may give other invented shops.

### `POST /api/search` with a `place`
Send `place` instead of `town`:
```json
{ "text": "750 வாட் டிரில் மெஷின்", "buyer_lang": "ta-IN", "place": { "lat": 11.018, "lng": 76.968 }, "radius_km": 5 }
```
- `place` is the `lat` and `lng` of a `Place`, rounded. `town` and `place` together are `400 invalid_request`.
- The shops are the area's, as `GET /api/area` gave them for that point (it is built here if nobody asked yet).
- `call_lang` defaults to the area's `language.lang`. Questions come as with `town`.
- `radius_km` (default 5): shops further than that are only called after the buyer accepts a `proposal.raised` for one
  of `demo.farther`.
- The events are the same as in a town: `run.started` has `synthetic_shopkeeper: true` and `origin` is `center`.
  `lead.added` has the shop as in `demo.shops` (`id`, `name`, `name_local`, `kind`, `place`, `phone_masked`) and
  `road_estimate: true` with its `road_km`. To draw the map of a run, `GET /api/area` with `origin`'s `lat` and `lng`.
- `422 outside_india` for a point outside India, `503 unavailable` if the area can't be built (Sarvam down).

### Limits
Counted per visitor a day, like the others, and set with these:
- `REACHABLE_VISITOR_PLACE_LOOKUPS` (default 300): `/api/places` and `/api/places/reverse` together.
  `REACHABLE_DAILY_PLACE_LOOKUPS` (default 5,000) for everybody.
- `REACHABLE_VISITOR_AREAS` (default 20): `/api/area`. `REACHABLE_DAILY_NEW_AREAS` (default 100) for everybody: how
  many new areas get their shops written a day, because that spends credits.

At a limit, `429 rate_limited` or `daily_cap` with `retry_after_s`, as elsewhere. Photon, Nominatim or Overpass
being down is `503 unavailable` for `/api/places` and `/reverse`, and only a `status: "unavailable"` in `/api/area`.

### What is kept
Nothing about who looked where. A place's map, real shops and invented shops are kept for 24 hours under its rounded
point, for everybody, then deleted: in Supabase's `areas` table, so every API instance gives the same shops (10 minutes
when OpenStreetMap was down). Typed searches are kept for an hour in memory. A run keeps its `origin`, and
expires after 24 hours like every run.

## `POST /api/dictate`
Speak the request instead of typing it. The body is the recording: `audio/webm`, `audio/ogg`, `audio/mp4`, `audio/mpeg` or `audio/wav`, at most 15 seconds and 1 MB.
```js
await fetch("/api/dictate", { method: "POST", headers: { "Content-Type": blob.type }, body: blob })
```
```json
{ "text": "मला 5 लिटरचा प्रेशर कुकर हवा आहे", "lang": "mr-IN" }
```
**Put `text` in the ask box and let the buyer correct it**, then send it to `/api/search` with `source: "voice"`. It takes about 1 to 2 seconds. `lang` is what was spoken, or
`null`; it can be a language we have no calls in. Stop the microphone at 15 seconds yourself: a longer clip is refused, but it counts.
10 a visitor a day, 60 for everybody.

Its errors: `wrong_type`, `too_big`, `too_long`, and `not_heard` (nobody could be heard).

## `POST /api/photo`
A photo of a label, a part or a shopping list. The body is the picture: `image/jpeg`, `image/png` or `image/webp`, **at most 4 MB**, because Vercel refuses more than 4.5. Shrink a phone's
photo to about 2,000 pixels first. `?buyer_lang=mr-IN` is the language for the question.
```json
{ "text": "Bearing 6203-2RS", "read": "DEEP GROOVE BALL BEARING\n6203-2RS\n17 x 40 x 12 mm C3", "question": null }
```
With several things on it, `text` is `null` and the buyer picks one:
```json
{ "text": null, "read": "…", "question": { "text": "यातली कोणती वस्तू शोधू?", "text_en": "Which one should I look for?",
  "options": [{ "id": "item-1", "label": "छत्री" }, { "id": "item-2", "label": "बादली" }] } }
```
Put `text`, or the `label` they picked, in the ask box and send it to `/api/search` with `source: "photo"`. The questions before a search come as usual. `read` is all the text that was found.
5 a visitor a day, 30 for everybody. About 2 seconds.

Its errors: `wrong_type`, `too_big`, and `no_label`: nothing on it is something a shop sells. Say "Only the label, please."

## `POST /api/search`
Plans a real search: Saaras, 105B, Bulbul and Prism do everything they would with real shops. **Only who answers is
simulated**, so `run.started` carries `synthetic_shopkeeper: true` and the UI must say so. Nobody is called before `/start`.

```json
{
  "text": "डबल बेडची चेनवाली मच्छरदाणी",
  "buyer_lang": "mr-IN",
  "call_lang": "mr-IN",
  "town": "pune",
  "radius_km": 5,
  "max_price_inr": 1500,
  "needed_by": "today"
}
```

| Field | Required | Notes |
|---|---|---|
| `text` | yes | Up to 300 characters, in any of the eleven languages. A price limit written in it ("under 1500") counts if `max_price_inr` is left out. |
| `buyer_lang` | no | `mr-IN` (default), `hi-IN`, `en-IN`, `ta-IN`, `te-IN`, `kn-IN`, `bn-IN`, `gu-IN`, `ml-IN`, `pa-IN` or `od-IN` (Odia: `or` in a browser): the language of proposals and the summary. What was tested is in `docs/LANGUAGES.md`. |
| `call_lang` | no | The same eleven: the language calls open in. After that the agent follows the shopkeeper. Three shops answer in Hindi in Pune, two in Phaltan and one in Baramati. Tamil, Telugu, Kannada, Bengali and Gujarati each have two shops in Phaltan, which are only called when `call_lang` is theirs. Malayalam, Punjabi and Odia have no shops in the demo towns: use them with a `place` in Kerala, Punjab or Odisha. |
| `place` | no | `{ "lat", "lng" }` of a place from `/api/places`, instead of `town`: see "Anywhere". |
| `town` | no | An `id` from `/api/towns`. Distances are from its centre. Any other is `400 invalid_request`: "no demo town 'satara', only pune, phaltan, baramati". **Send it to get questions**: a request without it searches from Phaltan and asks nothing. |
| `origin` | no | Old, use `town`. Only a point in Phaltan is accepted. |
| `radius_km` | no | Default 5, up to 50, by road. Phaltan and Baramati are 25 km apart. A search in Pune stays in Pune. No shop beyond it is called without an accepted proposal. |
| `source` | no | `text` (default), `voice` or `photo`: how the buyer made the request. It goes into `brief.set`. |
| `max_price_inr` | no | A shop that asks more is kept in the result, and the search goes on. So does one that never says its price. |
| `needed_by` | no | `today`, `tomorrow` or `week`. Also understood in `text`. |

**`201 Created`**, after about 1 to 2 s, because the item is worked out first:
```json
{
  "run_id": "run_5tq9XvB2mLk8RwYc",
  "live": { "room": "run_5tq9XvB2mLk8RwYc", "url": "wss://…", "token": "…", "expires_at": "…" },
  "max_calls": 8,
  "max_call_s": 90,
  "searches_left": 2,
  "questions": 2
}
```
`questions` is how many the buyer will be asked at most, 0 to 3. With 0 the plan comes at once.

`422 needs_detail` with a `question` in `buyer_lang` when `text` isn't something a shop sells ("hello", "book me a cab").

1. Join the room with `live` and listen for run events, then fetch `/events` (see "Live events"). With questions, first answer them (below). `brief.set` and a `lead.added` for
   each shop, in calling order, are the plan. To change it, plan again and leave this one.
2. `/start`. Shops are called one at a time. The buyer can hear the calls: the agent's voice and the shop's are both in the room, and
   a simulated shopkeeper's identity starts with `shop-`.
3. A shop another one names jumps the queue, as a `lead.added` with `source: "referral"`. A name that fits no shop in town is
   shown too, but there is nobody to call: that lead never gets a call.
4. **`proposal.raised`**: nothing happens until `/answer`. `to_area` is a town, or in Pune one part of the city (`Katraj`, `Bibwewadi`, `Market Yard`), so a search there can ask more than once. After 5 minutes without one the run ends as `stopped`.
5. `summary.ready`, then `run.ended`: `found`, `exhausted`, `declined`, or `stopped` (no summary).

The search stops 45 s after the last person watching has left. A page reload is quicker than that: join again with the `live`
from `GET /api/runs/:id/events`.

**If no event arrives within 20 s, no worker was free.** `/start` returns `404` until `run.started` has arrived. Offer a recorded run.

**Limits:** 2 searches per visitor a day, counted by network address, and 15 a day for everybody together, until judging ends. People behind the
same connection share their 2. Only `/start` counts; planning is limited to 20 a day. Both begin again at midnight IST. At the limit
`/api/search` and `/start` return `429`, with what to offer instead:
```json
{ "error": { "code": "daily_cap", "message": "…", "retry_after_s": 30211, "recorded_run": "demo-found" } }
```
`rate_limited` is this visitor's own limit, `daily_cap` everybody's.

### The service key: scheduled repeat searches
Our scheduled agent on Sarvam Managed Agents (`docs/COWORK.md`) sends `Authorization: Bearer <REACHABLE_SERVICE_KEY>`.
It never comes from a browser: CORS doesn't allow the header, and the key is only on the server and in Sarvam's Custom API.
- **Its own limit.** With the key, every endpoint counts the caller as one visitor of its own, `service:cowork`, not by
  address, with `REACHABLE_SERVICE_SEARCHES` searches a day (default 5). They still count towards the 15 for everybody.
- **No questions.** `/api/search` asks none (`"questions": 0`): the request it sends already has the answers in it.
- **Nobody watches the run.** `run.started` has `started_by: "cowork"`. The search doesn't stop when nobody is in the room,
  and it **declines every proposal itself**, at once: `proposal.answered` with `accepted: false, automatic: true`.
- A wrong key, a key of another scheme, or any bearer token when the server has no key: `401 wrong_key`. Without the
  header nothing changes.

## `POST /api/search/:id/start` and `/stop`
No body needed. `200 OK` with `run_id`. Pressing twice is harmless. After 5 minutes without a start the run ends as `stopped`, and
`/start` returns `409 ended`. `/stop` hangs up if there is a call. While there are questions `/start` returns `409 no_plan_yet`, and
doesn't count.

## `POST /api/search/:id/reply` and `/skip`
Before the plan, a vague request gets up to 3 questions: size or model, price, by when. Each is a `brief.question`, and the next one
comes after the `brief.answer` to the last. **The run waits**: 5 minutes without an answer end it as `stopped`.

```json
{ "question_id": "q-price", "option_id": "up-to-1500" }
{ "question_id": "q-size", "text": "for six people" }
```
One or the other; `text` is up to 100 characters. `200 OK` with the same and `run_id`. Sending it twice is harmless, a different second
answer is `409 already_answered`, and an unknown question or option `404`.

`/skip` is "Search anyway": no body, no more questions, and a plan with what is known. The open question gets a `brief.answer` with `answer: null`.

After the last answer `brief.set` has everything in it. If they gave a size or typed something, that takes 1 to 2 s, because the search is
planned again: the item may be called something else, and other shops may come first.

## `POST /api/search/:id/answer`
```json
{ "proposal_id": "prop_Zk3nW8dQ", "accepted": true }
```
`200 OK` with the same and `run_id`. The run moves on when `proposal.answered` arrives as an event; keep showing the pause until
then. Sending the same answer again returns `200`. A different answer, or a run that has ended, returns `409 already_answered`.

## `POST /api/search/:id/take`
The visitor plays a shop in place of the simulated shopkeeper.

```json
{ "lead_id": "lead-3" }
```
Leave `lead_id` out for the call that is ringing or going on, or else the next one.

**`200 OK`**
```json
{ "run_id": "run_5tq9XvB2mLk8RwYc", "lead_id": "lead-3", "live": { "room": "…", "url": "…", "token": "…", "expires_at": "…" } }
```

- **Move over to this `live`** and leave the first connection, or everything is heard twice. It receives everything the first one did,
  and may publish a microphone.
- Publish the microphone to answer, once `call.status` is `ringing` for that lead. It rings for 20 s. Not answering is `no_answer`, so
  ask for microphone permission before calling this. Whoever hasn't joined within 6 s of the call starting is replaced by the
  simulated shopkeeper.
- Unpublishing the microphone hangs up. After the call it can't be published any more; stay to watch the rest. Another `/take`
  gives another connection.
- During a call that is already going on, the simulated shopkeeper goes on until the microphone is published, then puts the phone down.
- `409 already_called` if that shop's call is over, `409 ended` if the search is.
- Nothing in the events says who answered. If the UI wants to show it, it has to remember.

## `GET /api/runs/:id/events`
Works for live runs, and finished ones until they expire. `404` after that. A recorded run is a file the web app serves, at `/recordings/<id>`.

`?after=41` returns only events with `seq` above 41, for reconnects.

**`200 OK`**
```json
{
  "run_id": "run_5tq9XvB2mLk8RwYc",
  "live": null,
  "events": [
    { "v": 1, "run": "run_5tq9XvB2mLk8RwYc", "seq": 1, "at": "2026-12-25T05:34:12.000Z", "type": "run.started",
      "buyer_lang": "mr-IN", "origin": { "name": "Phaltan", "lat": 17.9908, "lng": 74.4299 } }
  ]
}
```
`events` is in `seq` order. `live` is a `live` object while the run is going, and `null` once it has ended.

## `POST /api/phone/call`: ring a real phone (Voice Agents)
Rings a phone through Sarvam Voice Agents, with our agent asking for the item. The person who answers is the
shopkeeper. The call is a normal run: watch `/api/runs/:id/events`.

```json
{ "phone": "+91 90000 00001", "item": "750 வாட் டிரில் மெஷின்", "lang": "ta-IN", "max_price_inr": 5000 }
```
Only the owner, until there is sign-in: `Authorization: Bearer <REACHABLE_PHONE_OWNER_KEY>`, checked before
anything else, so a stranger learns nothing about the other settings.
`201`: `{ "run_id", "attempt_id", "phone_masked": "+91 90••• ••001", "max_duration_s": 120 }`.

Possible refusals
| Status | `code` | When |
|---|---|---|
| 401 | `unauthorized` | no owner key, a wrong one, or none set on our side |
| 503 | `real_calls_off` | `REACHABLE_REAL_CALLS` isn't `on` |
| 400 | `invalid_number` | not a whole Indian number |
| 403 | `number_not_allowed` | not in `REACHABLE_PHONE_ALLOWLIST`. The answer never repeats the number. |
| 503 | `not_configured` | a Voice Agents setting is missing; the message names the variables, never a value |
| 409 | `stopped`, `recent` | permanent stop or a shop request rang this number within seven days |
| 429 | `daily_cap` | shared daily limit, default 3 (`REACHABLE_PHONE_CALLS_PER_DAY`) |
| 502 | `call_failed` | Voice Agents didn't take it; the run ends `failed`, and it doesn't count |

**The run:** `run.started`, `brief.set`, `lead.added` (shop `phone`, "Your phone", with `phone_masked`),
`call.started`, `call.status: dialing`. During the call Voice Agents' tools may add `verdict.hint` (what the
agent says it heard: **not a verdict**) and `referral.captured` + `lead.added`. **The turns and the verdict come
only at the end**, when its webhook brings the transcript: `call.status: connected`, the `call.turn`s (turn IDs
`call-1-v1`…), `call.ended`, `verdict.set` judged from that transcript, `run.ended`. With no transcript the
verdict is `unknown`, whatever the hint said. Voice Agents has no live feed of turns. Unanswered, busy or failed: `call.status` says which,
`reached: false`, and the verdict is `unknown` with `p_yes: null`.

**Called by Voice Agents only** (`X-Reachable-Secret: <REACHABLE_PHONE_SECRET>` or `Authorization: Bearer …`,
else `401`). Each takes `run_id` and answers `{"say": …}` for the agent to follow:
- `POST /api/phone/brief` `{run_id}`: the item, budget, language and intro line.
- `POST /api/phone/verdict` `{run_id, has_item?, price_inr?}`: kept as a `verdict.hint`. Always answers "Saved.
  Thank them, say goodbye and end the call." At the end the verdict is Prism's on the real transcript, and a
  price counts only if it is a number in the shopkeeper's own turns (the hinted one if they said it).
- `POST /api/phone/referral` `{run_id, name, place_hint?}`. Only our own landmarks during the call (the tool
  waits). With a place it tells the agent to say it back once, as a question, if it hasn't. The same shop again
  with another place corrects it. Then: thank them, say goodbye, end the call.

**After the call, a referral is a proposal** (`kind: "call_referral"`, `proposal_id: "prop-lead-1-r1"`), and the
run stays open until it is answered. `place` is where we think the shop is, `heard` the words as heard, and
`candidates` the nearby places to correct it to. The place is found in this order:
1. Our landmarks, matched across scripts and mishearings ("कॅटरज" is कात्रज, Katraj).
2. Photon within 100 km of the run's town.
3. If neither is sure, Sarvam 105B picks one of the nearby candidates or none. It can't name a place outside
   the list; none means `unlocated: true`.

**`POST /api/phone/runs/{run_id}/answer`** (owner key, while phone runs are the owner's alone):
`{proposal_id, accepted, choice?: index into candidates, place?: typed}`. It emits `proposal.answered` (with
`place` if corrected), moves the lead there, and ends the run (`found`, `declined` or `exhausted`). It rings
nobody. `409 already_answered`; `409 needs_place` for a yes to a place we couldn't find (choose a candidate or
type it); `400` for a choice not offered, or for both a choice and a typed place.

**A yes is a request for the owner.** The shop is looked for in OpenStreetMap by its name, within 3 km of the
confirmed place, and matched by sound across scripts ("शिंदे हार्डवेअर" is "Shinde Hardware", and "Shinde
Hardware & Paints"). The nearest match becomes a request: `status: "waiting"`, `source: "referral"`,
`referred_from` (the buyer's request, or the owner's run), and the buyer's name and place. It has no email.
The answer carries `request: {id, status, message, shop, status_url, token}`. If no shop matches it carries
`request: {id: null, status: null, message}`. If Overpass is down the answer is `503 shops_unavailable` and
nothing is kept, so it can be sent again. Only a yes looks anything up.

A referral from an owner's test call waits for approval. A referral from a buyer inherits their invite.
In English, Hindi and Marathi the opening names the referring shop when known, for example
“Shinde Hardware said you might have it.” The number always comes from OpenStreetMap.

- `POST /api/phone/stop` with `X-Reachable-Secret` and `{run_id}` permanently stops the number of an active
  call. The reply is `{"say":"Sorry for the trouble. We won't call you again. Say goodbye and end the call."}`.
  After the call ends the tool returns the usual time-up instruction and changes nothing.
- `POST /api/phone/ended`: the webhook. Checked by `metadata.token`, a keyed hash of the run that went out with
  the call. Sent twice, kept once.

After the 2 minutes (plus 30 s of ringing), or once `REACHABLE_REAL_CALLS` is off, every tool answers "end the
call now". Numbers are masked in every event and log line.

## Real calls on request (`/api/requests`, `/api/owner/requests`)
New requests require an active invite. The owner can still approve older waiting requests. Every shop call needs
`REACHABLE_REAL_CALLS=on`, a number looked up by the server for that shop, no permanent stop, no shop call
to the same number in the last seven days, and room under the shared phone cap. The allowlist still
controls direct owner test calls. Daily limits reset at midnight IST.

### Invites

Use the owner bearer key for all `/api/owner` endpoints.

- `POST /api/owner/invites` takes `{label, kind, per_day?}`. Label is 1–120 characters, kind is `person`
  or `reviewers`, and per_day is an integer from 1 to 30, default 5. The 201 response
  `{"id":"inv_…","link":"/join#i=<token>"}` is the only copy of the link. Only its token hash is stored.
- `GET /api/owner/invites` returns `{invites: [{id, label, kind, per_day, calls_today, last_used_at, on}]}`.
  Everyone using a reviewers link shares its allowance.
- `POST /api/owner/invites/{id}/off` returns `{id, on: false}`. Future submissions with this invite are refused.
- `GET /api/invites/me` takes `X-Reachable-Invite: <token>` and returns
  `{label, kind, per_day, left_today, on}`. A missing or unknown token gives 404. After 100 checks per
  address in a day it returns 429.
- `POST /api/owner/stops` takes `{request_id}` and returns `{ok: true}`. This permanently blocks the shop's
  number across all invites and owner calls. Both stop endpoints store only the SHA-256 hash of ten digits.

### Buyer requests

**`POST /api/requests`** requires `X-Reachable-Invite`.
```json
{ "name": "Asha", "email": "asha@example.com", "item": "750 watt drill machine", "budget_inr": 3000,
  "place": { "label": "Katraj, Pune", "lat": 18.448, "lng": 73.858, "state": "Maharashtra" },
  "shop_osm_id": "osm-n101", "consent": true, "lang": "mr-IN" }
```
`lang` is optional: without it, it comes from `place.state`, else Hindi. `shop_osm_id` is a Real-shops `id`
from `/api/area`. The number is looked up here, from OpenStreetMap, and a field like `phone` is refused (400).
`201`: `{ "id", "status": "waiting", "message", "status_url": "/request/{id}#t=<token>", "token" }`. The token is
shown once: there is no email. Keep it in the fragment, never in a query string.

Email is optional. Consent is still required. An active invite allows
up to 50 submissions per address per day. Eligible requests return `status: "calling"` immediately.
An exhausted invite, a missing number, a stop, a recent call, the kill switch or the global
cap leaves the request `waiting` with the reason in `message`. Only calls placed using the invite consume
its allowance, including unanswered calls. A provider refusal returns `failed` and frees the slot.

| Status | `code` | When |
|---|---|---|
| 400 | `no_consent` | `consent` isn't `true` (exactly: "yes" is `invalid_request`) |
| 400 | `invalid_email`, `invalid_shop` | |
| 403 | `invite_required` | missing, invalid or switched-off invite |
| 429 | `daily_cap` | 50 submissions per address per IST day, shared with real searches |
| 404 | `unknown_shop` | OpenStreetMap has no such named shop (doesn't count towards the limits) |
| 503 | `shops_unavailable` | Overpass didn't answer (doesn't count) |

**`GET /api/requests/{id}`**, header `X-Request-Token: <token>`: `{ id, status, message, created_at, expires_at,
item, budget_inr, place, shop: {name, address}, language, result? }`. Statuses: `waiting`, `approved`,
`calling`, `declined`, `done` (reached), `failed` (not reached, or Voice Agents refused the call). `result`, once
the call is over: `{ line, lang, has_item, price_inr, reached, transcript: [{speaker, text}] }`. `line` is the
search's own summary sentence in the buyer's language, and numbers in the transcript are masked. A wrong token
and no such request are the same `404`. Never an email or a number.

`referrals?: [{proposal_id, message, message_en, place, heard?, candidates?}]`, while the shopkeeper's call
sent us to another shop and the buyer hasn't answered. The run keeps it for a day. A shop with no number
waits with "OpenStreetMap has no phone number for this shop, so we can't call it.".

**`POST /api/requests/{id}/answer`**, the same header: the buyer's answer to such a referral. Same body and
replies as `/api/phone/runs/{run_id}/answer`; a yes makes a new request with its own `status_url`. The original invite is checked again automatically, even if the buyer sends only the request token.

**The owner** (`Authorization: Bearer <REACHABLE_PHONE_OWNER_KEY>`, else `401`):
- `GET /api/owner/requests`: newest first, `{requests: [{id, created_at, status, name, item, budget_inr, place,
  language, run_id, source: "buyer" | "referral", referred_from, message, shop: {osm_id, name, address,
  phone_masked}, callable, invite_label, result}]}`. No email.
- `POST /api/owner/requests/{id}/approve`: rings it, `{id, status: "calling", run_id, attempt_id, phone_masked,
  max_duration_s}`. The opening line adds that the call is recorded. Refusals as `/api/phone/call`
  (`stopped`, `recent`, `real_calls_off`, `not_configured`, `daily_cap`), and the request goes back to
  `waiting`. `409 no_number`, or `409 not_waiting` once it has been answered.
- `POST /api/owner/requests/{id}/decline`: `{id, status: "declined"}`.

Requests are deleted 7 days after they were made, with their calls' runs.

## `POST /api/try`
The visitor plays the shopkeeper. **Joining the room makes it ring; publishing the microphone answers.** Ask for
microphone permission before calling this, so the prompt doesn't use up the ringing time.

```json
{ "lang": "mr-IN", "item": "डबल बेडची मच्छरदाणी" }
```
Both are optional. `lang` is only the agent's opening language, one of the same eleven as `call_lang` (anything else is
`invalid_request`); after that it follows the visitor. `item` is up to 100 characters; left out, the agent asks for the demo
item in `lang`. An item in another script is translated first, which takes about a second: "पाच लिटरचा प्रेशर कुकर" with
`kn-IN` is asked for as "ಐದು ಲೀಟರ್ ಪ್ರೆಶರ್ ಕುಕರ್", and `brief.set` says so.

**`201 Created`**
```json
{
  "run_id": "run_c7HdP4sNfE1uJq6x",
  "live": { "room": "run_c7HdP4sNfE1uJq6x", "url": "wss://…", "token": "…", "expires_at": "…" },
  "max_duration_s": 180
}
```

1. Connect to `live.url` with `live.token`. `call.status` becomes `ringing`.
2. To answer, publish the microphone: `connected`, and the agent speaks within about a second. Nobody answering for
   20 s, or leaving while it rings, is `no_answer`: `reached: false`, verdict `unknown`.
3. Play the agent's audio track. The transcript and verdict arrive as run events, like any other run.
4. The agent hangs up when it is done, after 8 s of silence twice over, or at `max_duration_s`. To hang up yourself,
   leave the room. Either way come `call.ended`, about 2 s later the verdict and `run.ended`, and the room closes. If you
   left, read the last events from `GET /api/runs/:id/events`.

**If nothing arrives within 10 s of joining, no agent is running.** The request can't tell: LiveKit drops a call for
which no agent is registered, and for up to a minute after an agent restarts. Offer a replay.

What to expect in the events:
- **The English comes a second or so after a turn:** the same final turn again, same `turn_id`, now with `gloss_en`. `reduce` handles it. Some turns never get one, because the translation was doubtful.
- An agent turn first arrives as `final: false`, when its voice starts, and grows a sentence at a time. If the visitor
  talks over it, a second `final: true` with the same `turn_id` cuts it to what was heard.
- A visitor turn's partials may be Marathi in Latin letters ("So Ahena double bed") that the final then replaces with
  Devanagari. Some finals stay in Latin letters; `lang` still says `mr-IN`.
- Digits in a partial may show as `•` and come back in the final, because a price can look like the start of a number.
- `run.ended` is `found`, `stopped` if a referral was left to call, or `exhausted`.

Limited to 5 calls per address in 10 minutes (`rate_limited`) and 30 a day for everybody (`daily_cap`), because every call spends credits.

## What is kept
From a `/api/try` call or a search, in Supabase (Mumbai):
- **The events**: the item, the transcript with phone numbers masked, and the verdicts. And what the run cost.
- **For 24 hours from the moment the run was started.** From then on `/events` answers `404`, and the rows are deleted within 10 minutes.
- **Never a visitor's voice.** Nothing said on `/api/try` is recorded, nor any shop's call that a visitor takes. If they take over midway,
  what the simulated shop said before that is thrown away too.
- **The sound of a call between our agent and a simulated shop**, deleted with its run, and a note of which calls a visitor answered.
  No address serves it: only `scripts/save_run.py --with-audio` reads it.
- **Not what is spoken or photographed in the ask box.** We pass it to Sarvam and forget it, after taking the place and camera data out of a picture.
- **No name, no network address.** For the limits there is a scrambled form of the address that changes every day. It is
  deleted within two days.

**Sarvam keeps a photo for 8 days**, and we found no way to delete it sooner. Next to the photo button: "We don't keep the photo. Sarvam, which reads it, deletes it after 8 days. Only the label, please."

Not under our control: Sarvam and LiveKit process the audio during the call, under their own terms. Supabase's own backups, on a plan that has them,
can hold deleted rows for some days longer.

**For the page**, wherever a visitor is about to speak: "Audio isn't saved. The text of the call is kept for 24 hours, then deleted."

## The sound of recorded runs
Files the web app serves, not the API: `/voices/<recorded run>/cues.json` and the files it names. No event points to them.
```json
{ "run": "demo-referral", "source": "bulbul",
  "calls": { "call-1": { "file": "call-1.webm", "file_m4a": "call-1.m4a", "duration_ms": 27728,
    "turns": [{ "turn_id": "call-1-t1", "speaker": "agent", "start_ms": 214, "end_ms": 4923, "voiced": true }] } } }
```
- **`source`**: `bulbul`, a transcript read aloud afterwards by `scripts/voice_recording.py`, or `recorded`, what was really said, from
  `scripts/save_run.py --with-audio`.
- **Calls:** only those in which somebody spoke. `file` is Opus in WebM; `file_m4a` is the same as AAC, for Safaris without WebM. Mono, both sides.
  Both are `null` if nothing in the call may be heard.
- **Turns:** every final turn, in order. The file begins when the call is picked up (`call.status` `connected`), and times are from there, with
  the call's own pauses. Bulbul can take longer over a line than the call did, so a cue can be later than its event, and never earlier by more
  than the 0.3 s it takes a shop's last word to become a final. With `recorded` they are the real times, and two turns can overlap.
- **`voiced: false`**: there is nothing to hear, because a visitor said it (or, with `recorded`, because the call wasn't kept or nothing
  was heard for that line). `start_ms` = `end_ms`.
- A masked number is read with a tone in place of the hidden digits.
- **Who answered** is in `fixtures/runs/answered-by.json`. A shop's line gets a voice only if it says `simulated` or `invented` there.

## `GET /api/health`
`200` if all is well, otherwise `503`, with the same body. For monitoring and `scripts/smoke.py`. It doesn't say whether an agent is running.
```json
{ "ok": true, "checks": { "store": true, "livekit": true, "sarvam_key": true } }
```

## Live events: LiveKit topic `run-events`
- Reliable data messages, one contract event per message, as UTF-8 JSON. Ignore other topics.
- **Join without a gap:** connect and start listening, then fetch `/events`, and give everything to `reduce`. It
  drops duplicates and puts late events in order.
- After a reconnect, fetch `/events?after=<last seq>`.
- Messages stay under 15 KB, LiveKit's limit for a reliable data packet.
- Phone numbers are masked before anything is emitted, **including digits spoken in a transcript**.

## Errors
Every error has the same shape. `message` is English, for logs; show your own text based on `code`.

```json
{ "error": { "code": "rate_limited", "message": "Too many calls from this address.", "retry_after_s": 600 } }
```

| Status | `code` | When |
|---|---|---|
| 400 | `invalid_request` | Malformed body, or a value we don't take |
| 401 | `wrong_key` | An `Authorization` header that isn't the service key |
| 404 | `not_found` | No such run, proposal or shop |
| 409 | `already_answered` | The proposal or question has a different answer, or its run has ended |
| 409 | `no_plan_yet` | `/start` while the buyer is still being asked |
| 409 | `already_called`, `ended` | That shop's call, or the whole search, is over |
| 413 | `too_big`, `too_long` | The file is over the limit (`too_big` carries `max_bytes`), or the recording over 15 s |
| 415 | `wrong_type` | Not one of the accepted file types |
| 422 | `not_heard`, `no_label` | Nothing usable in the recording or the photo |
| 422 | `needs_detail` | `text` isn't something a shop sells; carries `question` |
| 422 | `outside_india` | A place or point that isn't in India |
| 429 | `rate_limited` | Too many searches or calls from this visitor; carries `retry_after_s` |
| 429 | `daily_cap` | Everybody's searches, or calls on `/try`, are used up for today; carries `retry_after_s` and `recorded_run` |
| 503 | `unavailable` | Sarvam, LiveKit or Supabase is down, or credits ran out. Offer a replay. |

Once a run has started, problems arrive as events, not HTTP errors: a failed call is `call.status: failed`, and
a run that can't go on ends with `run.ended`, reason `stopped`.

## Real shop searches (migrations 8 and 11)

Both preview and start require an active `X-Reachable-Invite` (403 `invite_required`). Shop calls,
previews and starts outside `REACHABLE_CALL_HOURS` return 409 `shops_closed`. The default is
`09:00-20:30` IST, inclusive start and exclusive end. Each dial checks the window again.
The owner's allowlisted test phone is exempt.

### Preview shops without calling

`POST /api/real-search/shops` takes `{item, place: {label, lat, lng, state?}, lang?}`. Send the
same item, place and language when starting. The 200 response looks like this.

```json
{
  "shops": [
    {"id":"osm-n101","name":"Example Hardware","source":"osm","lat":18.45,"lng":73.86,"road_km":0.4},
    {"id":"web_0123456789abcdef0123456789abcdef","name":"Example Tools","source":"web",
     "source_domain":"example.com","approx":false,"unlocated":true}
  ],
  "web":"used","credits_left_today":58
}
```

Only shops with relevant categories and callable numbers are listed. Stopped numbers and numbers
called in the last seven days are excluded. OSM comes first. Below seven eligible OSM shops,
web lookup can supplement the list. No phone or page URL is returned. `approx: true` marks a
landmark. For `unlocated: true` omit the marker and distance. A web result beyond 5 km still
needs permission to widen, and a resolved location beyond 10 km is discarded.

`web` is `used`, `cached`, `off` (disabled or unnecessary), `cap` or `failed`. Show the available
OSM shops even if lookup failed or the credits ran out. Apply migration 11
(`20261228233000_web_shops.sql`) before deploying. Set server-only `TAVILY_API_KEY` and
`REACHABLE_WEB_LOOKUP=tavily` to enable it. Default `off` or a missing key disables lookup.
`REACHABLE_WEB_CREDITS_PER_DAY` defaults to 60 per IST day across all buyers. Each advanced
query reserves two credits, adjusted to reported usage. The private cache lasts seven days.

### Start and follow a search

`POST /api/real-search` takes `X-Reachable-Invite` and the following JSON. The fields `name`, `budget_inr`,
`lang` and `shop_ids` are optional. Consent must be the boolean true. An absent, unknown or switched-off invite gives 403
`invite_required`. A lookup outage gives 503 `shops_unavailable`.

```json
{"item":"750 watt drill","budget_inr":3000,"place":{"label":"Katraj, Pune","lat":18.448,"lng":73.858,"state":"Maharashtra"},"lang":"mr-IN","consent":true}
```

Pass `shop_ids` as an ordered array of preview IDs to call only those selections initially.
The server rechecks OSM and cached web results, ignoring unknown, repeated and unavailable IDs.
An empty array selects nothing. Omitting the field enables automatic discovery.

201 returns `{id, status_url: "/real-search/<id>#t=<token>", token}` once. Use `X-Request-Token` on both
routes below. Missing, wrong and expired credentials give the same 404. Keep the link for seven days.

`GET /api/real-search/{id}` returns the following shape. Poll every five seconds during `calling`.

```json
{
  "id":"rs_example","status":"calling","item":"750 watt drill","budget_inr":3000,
  "place":"Katraj, Pune","origin":{"lat":18.448,"lng":73.858},"language":"mr-IN","limit":7,"reason":null,
  "calls":[
    {"request_id":"req_first","shop":"Example Tools","shop_id":"osm-n101","source":"osm","source_domain":null,
     "lat":18.452,"lng":73.861,"approx":false,"unlocated":false,"referred_from":null,"road_km":0.6,
     "status":"done","reached":true,"has_item":"no","price_inr":null,
     "line":"Example Tools कडे नाही.","line_en":"Example Tools doesn't have it.",
     "transcript":[{"speaker":"shop","text":"नाही, ते नाही. पाटील टूल्सकडे बघा."}]},
    {"request_id":"req_second","shop":"Patil Tools","shop_id":null,"source":"osm","source_domain":null,
     "lat":18.447,"lng":73.866,"approx":false,"unlocated":false,"referred_from":"req_first","road_km":1.1,
     "status":"connected","reached":true,"has_item":"unknown","price_inr":null,"line":null,"transcript":[]}
  ],
  "skipped":[
    {"shop":"Example Mobile","shop_id":"web_0123456789abcdef0123456789abcdef","source":"web",
     "source_domain":"instagram.com","approx":false,"unlocated":true,"referred_from":null,"road_km":null,
     "reason":"This shop was called this week."}
  ],
  "deal":null,"best_over":null,"questions":[]
}
```

- Search status is `calling`, `asking`, `done` or `stopped`. Reason is null or a code such as `deal`,
  `exhausted`, `search_cap`, `invite_cap`, `daily_cap`, `invite_off`, `real_calls_off`, `not_configured`.
  `no_numbers` includes a `message` when no numbers were found. `shops_closed` can stop a search
  between calls. Count `calls.length` against `limit`. A skipped shop costs no call.
- Calls and skipped rows include `source` (`osm` or `web`) and `source_domain` (null for OSM).
  Unlocated shops have `road_km: null`. Owner request rows also support `source: "web"`.
- For the map (backend-17): `origin` is the search's own point. Every calls and skipped row has `shop_id`
  (the preview id, `osm-…` or `web_…`; null for a shop a shopkeeper named during the search), `approx`,
  `unlocated`, and `lat`/`lng` unless unlocated: draw no mark for those. `approx` is a position from a
  landmark or an area, not the shop's own. A shop a shopkeeper named has `referred_from`, the `request_id`
  of that shopkeeper's call (null on every other row); a named shop with no number on OpenStreetMap is a
  skipped row at the place the shopkeeper gave, `approx`. Searches started before this have none of these
  fields on their rows.
- `line_en` is the call's line in English, when the search's language isn't English. A transcript turn has
  `text_en` only where the record has an English gloss: phone calls have none yet, so show the English
  `line_en` (or the verdict) under the original instead. No new translation is made for this.
- While a call is live, its status is `connected`, with `reached: true`, once the shopkeeper has answered.
  Voice Agents says so only through its tools, so it shows when the agent first saves what it heard
  (`/api/phone/verdict` or `/referral`); until then the call is `calling` (ringing).
- A web shop's landmark ("near Bhigwan Chowk") is looked up on OpenStreetMap (Photon) within 10 km of the
  place, in any town: any named feature, not only places, and only one whose name says what the page
  says, in any script. Found: `approx` with that position. Not found: `unlocated`, never the town centre.
  A place by that name farther than 10 km drops the shop as elsewhere. Rural OpenStreetMap is thin: of the
  4 landmarks named on Phaltan shop pages, only Ring Road is mapped within 10 km (28 Dec 2026).
- Call status is `calling`, `done` or `failed`. Transcript entries are `{speaker: "agent" | "shop", text}`.
  `has_item` is `yes`, `no` or `unknown`. A missed call stays unknown. Both `deal` and `best_over` are
  a call object or null. A budget requires a confirmed price for a deal.
- Present questions when `asking`. Each has `{proposal_id, kind: "referral" | "farther", message, message_en,
  place: {name, lat, lng, approx?, unlocated?}, heard?, candidates?}` like a request referral. A farther
  question asks permission for the named area. The initial radius is 5 km. If no farther locality is
  available, the question offers a 10 km radius around the original place. One yes can widen the search
  once. It does not reset the call count. A skipped referral with no matching number has `road_km: null`.
- A yes to `farther` calls nobody. It looks up OSM shops 5–10 km out plus the web lookup for that next town
  (2–6 Tavily credits, 20–40 s), then either ends with reason `none_farther` (status `stopped`) or returns
  `asking` with one question `{proposal_id: "choose", kind: "choose", message, message_en, place,
  shops: [<the /shops row shape: id, name, source, source_domain?, lat?, lng?, approx?, unlocated?,
  road_km?>]}`. Answer it with `{proposal_id: "choose", accepted: true, shop_ids: [...]}` (at least one,
  else 400) to call those in order, or `accepted: false` to call nobody (status `done`, reason `exhausted`).
- Automatic discovery checks up to 40 nearby OSM shops with numbers in item-specific categories. The
  webhook advances one call at a time. If a result never arrives, the first poll after four minutes
  closes the attempt as unknown and moves on. A repeat webhook cannot restart an ended search.
- `POST /api/real-search/{id}/answer` takes `{proposal_id, accepted: boolean, choice?, place?, shop_ids?}`. Only
  a referral may take a zero-based candidate index or typed place; only `choose` takes `shop_ids`. Returns the updated GET shape. A stale
  answer gives 409 `already_answered`, an unresolved place gives 409 `needs_place`.
- `POST /api/real-search/self` (invite header) rings **the buyer's own phone**, which plays the shop: the same
  agent, opening and status page, for testing with no shop involved. Body `{item, place, lang?, budget_inr?,
  phone, consent: true, own_number: true}` (either false: 400 `no_consent`; not a whole Indian mobile: 400
  `invalid_number`). One number per invite (another: 409 `other_number`), two a day (429 `self_cap`), counted in
  the invite's calls; the stop list holds; calling hours apply. It isn't a shop dial, so no 7-day block. Returns
  `{id, status_url, token}` like `POST /api/real-search`. The search has `limit: 1`, `own_phone: true`, one call
  row named "Your phone" at the place, never asks to look farther, never rings a shop the tester names, and ends
  `done` / `exhausted` (or `deal`). Every search's GET shape now has `own_phone: boolean`.
- `GET /api/real-search/{id}/recording` accepts the same `X-Request-Token`. For a completed own-phone test
  that connected, it streams the original `audio/wav` with `Cache-Control: private, no-store`. It looks up
  the exact Reachable run ID in Sarvam on demand, so earlier tests can play while Sarvam retains the recording.
  A missing recording or invalid link returns 404. The API key and Sarvam interaction ID stay server-side.
- `GET /api/owner/requests` adds `search_id` (nullable) to each request and a top-level `searches` array
  with the same search shape plus `invite_label`. Invite creation now accepts 1–30 calls per day.

## Real-call waitlist (migrations 9 and 10)

The demo remains public. Both new single-shop requests and real searches require a valid active
`X-Reachable-Invite`. Otherwise the response is 403 `invite_required` with “Real calls are by invite.
Ask for access and we'll let you know on your status page.” Existing request status and referral links
still use their original request token. Owners can still approve earlier waiting requests.

- `POST /api/access` takes `{name, email, note?, place?, consent: true}`. Name is 1–80 characters,
  optional place is trimmed to remove surrounding whitespace and limited to 80 characters, note at most
  300. Consent must be the boolean true. One request per lower-cased email, two per address and 50
  total per IST day. Errors include 400 `no_consent`, 400 `invalid_email` and 429 `daily_cap`.
  The 201 reply is `{id, status_url: "/access/<id>#t=<token>", token, position}` once. Keep the original link.
  Position is the number already waiting plus one at submission. It does not track subsequent decisions.
- `GET /api/access/{id}` with `X-Request-Token` returns `{status, message}`. Status is `waiting`,
  `approved` or `declined`. Approval also returns `{invite_token, kind, per_day}` on each authenticated
  read. Keep this status link private. Verify the invite through `GET /api/invites/me` before saving it. A wrong or missing token gives 404.
- `GET /api/owner/access` returns `{requests: [{id, name, note, place, created_at, status}]}`, waiting first,
  newest first within each group. Missing place is null. Approved rows also include `approved_at` and
  `invite_label`. No email, tokens or hashes appear.
- `POST /api/owner/access/{id}/approve` takes `{"category":"tester"}` (person, 5/day) or
  `{"category":"real_search"}` (reviewers, 21/day). The invite label is the supplied name.
  Only the successful approval returns `{id, status: "approved", invite_link: "/join#i=<token>", email,
  name, kind, per_day}`. The owner sends this link personally. No automated email is sent.
  `POST /api/owner/access/{id}/decline` needs no body and returns `{id, status: "declined"}`.
  Both require the owner bearer key. Repeat decisions give 409 `not_waiting` without contact or link.

Apply migration 10 before deploying. Set a stable `REACHABLE_WAITLIST_SECRET` (at least 24 characters)
before approving entries, or the owner key is used. Changing the effective key prevents device recovery
of invites issued under it. Issued links and older migration 9 approvals remain valid.
