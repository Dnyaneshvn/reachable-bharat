# Backend API (v1)

What the web app calls. **Everything below is built.** Recorded runs aren't here: the web app bundles them.
Searching by voice or photo isn't built yet. Owner: backend. Run events are defined in [CONTRACT.md](CONTRACT.md); this file
covers how to start a run, receive its events and answer it.

## Basics
- **Deployed, the API is on the same address as the web app**, under `/api`, so no base URL and no CORS are needed. Locally it is
  `http://localhost:8000` (`NEXT_PUBLIC_API_URL`), and CORS allows `http://localhost:3000`, or the list in `REACHABLE_WEB_ORIGINS`.
- Requests and responses are JSON in UTF-8, except uploads (`multipart/form-data`). Times are ISO 8601, UTC.
- There are no accounts. Live run and proposal IDs are long, random and unique across runs, and **whoever
  holds one can read or answer it**. Don't log them or put them in analytics. (Fixtures use short IDs.)
- No response ever contains a Sarvam key, a LiveKit secret or an unmasked shop number.

| Endpoint | Does |
|---|---|
| `POST /api/search` | Plans a search among the simulated shops of the demo town |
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

## `POST /api/search`
Plans a real search: Saaras, 105B, Bulbul and Prism do everything they would with real shops. **Only who answers is
simulated**, so `run.started` carries `synthetic_shopkeeper: true` and the UI must say so. Nobody is called before `/start`.

```json
{
  "text": "डबल बेडची चेनवाली मच्छरदाणी",
  "buyer_lang": "mr-IN",
  "call_lang": "mr-IN",
  "origin": { "name": "Phaltan", "lat": 17.9908, "lng": 74.4299 },
  "radius_km": 5,
  "max_price_inr": 1500,
  "needed_by": "today"
}
```

| Field | Required | Notes |
|---|---|---|
| `text` | yes | Up to 300 characters, in any of the three languages. A price limit written in it ("under 1500") counts if `max_price_inr` is left out. |
| `buyer_lang` | no | `mr-IN` (default), `hi-IN` or `en-IN`: the language of proposals and the summary |
| `call_lang` | no | The same three: the language calls open in. After that the agent follows the shopkeeper. Two shops answer in Hindi in Phaltan and one in Baramati. |
| `origin` | no | Default and only choice for now: Phaltan. More than about 5 km from it is `invalid_request`, because road distances are from the centre of town. |
| `radius_km` | no | Default 5, up to 50, by road. Baramati is 25 km away. No shop beyond it is called without an accepted proposal. |
| `max_price_inr` | no | A shop that asks more is kept in the result, and the search goes on. So does one that never says its price. |
| `needed_by` | no | `today`, `tomorrow` or `week` |

**`201 Created`**, after about 1 to 2 s, because the item is worked out first:
```json
{
  "run_id": "run_5tq9XvB2mLk8RwYc",
  "live": { "room": "run_5tq9XvB2mLk8RwYc", "url": "wss://…", "token": "…", "expires_at": "…" },
  "max_calls": 8,
  "max_call_s": 90,
  "searches_left": 2
}
```
`422 needs_detail` with a `question` in `buyer_lang` when `text` isn't something a shop sells ("hello", "book me a cab").

1. Join the room with `live` and listen for run events, then fetch `/events` (see "Live events"). `brief.set` and a `lead.added` for
   each shop, in calling order, are the plan. To change it, plan again and leave this one.
2. `/start`. Shops are called one at a time. The buyer can hear the calls: the agent's voice and the shop's are both in the room, and
   a simulated shopkeeper's identity starts with `shop-`.
3. A shop another one names jumps the queue, as a `lead.added` with `source: "referral"`. A name that fits no shop in town is
   shown too, but there is nobody to call: that lead never gets a call.
4. **`proposal.raised`**: nothing happens until `/answer`. After 5 minutes without one the run ends as `stopped`.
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

## `POST /api/search/:id/start` and `/stop`
No body needed. `200 OK` with `run_id`. Pressing twice is harmless. After 5 minutes without a start the run ends as `stopped`, and
`/start` returns `409 ended`. `/stop` hangs up if there is a call.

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

## `POST /api/try`
The visitor plays the shopkeeper. **Joining the room makes it ring; publishing the microphone answers.** Ask for
microphone permission before calling this, so the prompt doesn't use up the ringing time.

```json
{ "lang": "mr-IN", "item": "डबल बेडची मच्छरदाणी" }
```
Both are optional. `lang` is only the agent's opening language; after that it follows the visitor. The opening line is
written for Marathi, Hindi and English, and any other `lang` opens in Hindi. `item` is up to 100 characters; left
out, the agent asks for the demo item.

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
- **No audio, no name, no network address.** For the limits there is a scrambled form of the address that changes every day. It is
  deleted within two days.

Not under our control: Sarvam and LiveKit process the audio during the call, under their own terms. Supabase's own backups, on a plan that has them,
can hold deleted rows for some days longer.

**For the page:** "Audio isn't saved. The text of the call is kept for 24 hours, then deleted."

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
| 404 | `not_found` | No such run, proposal or shop |
| 409 | `already_answered` | The proposal has a different answer, or its run has ended |
| 409 | `already_called`, `ended` | That shop's call, or the whole search, is over |
| 422 | `needs_detail` | `text` isn't something a shop sells; carries `question` |
| 429 | `rate_limited` | Too many searches or calls from this visitor; carries `retry_after_s` |
| 429 | `daily_cap` | Everybody's searches, or calls on `/try`, are used up for today; carries `retry_after_s` and `recorded_run` |
| 503 | `unavailable` | Sarvam, LiveKit or Supabase is down, or credits ran out. Offer a replay. |

Once a run has started, problems arrive as events, not HTTP errors: a failed call is `call.status: failed`, and
a run that can't go on ends with `run.ended`, reason `stopped`.
