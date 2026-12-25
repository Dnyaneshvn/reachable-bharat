# Backend API (v1)

What the web app calls. **Built so far: `POST /api/try` and `GET /api/runs/:id/events`.** The rest is spec. Owner: backend. Run events are
defined in [CONTRACT.md](CONTRACT.md); this file covers how to start a run, receive its events and answer it.

## Basics
- Base URL comes from `NEXT_PUBLIC_API_URL` (local: `http://localhost:8000`). CORS allows the web origin only:
  `http://localhost:3000`, or the comma-separated list in `REACHABLE_WEB_ORIGINS`.
- Requests and responses are JSON in UTF-8, except uploads (`multipart/form-data`). Times are ISO 8601, UTC.
- There are no accounts. Live run and proposal IDs are long, random and unique across runs, and **whoever
  holds one can read or answer it**. Don't log them or put them in analytics. (Fixtures use short IDs.)
- No response ever contains a Sarvam key, a LiveKit secret or an unmasked shop number.

| Endpoint | Does |
|---|---|
| `POST /api/searches` | Starts a search from text, audio or an image |
| `GET /api/runs/:id/events` | Every event so far, for late joiners and replays |
| `POST /api/proposals/:id` | The buyer accepts or declines a proposal |
| `POST /api/try` | The agent calls the visitor in the browser |
| `GET /api/runs` | The recorded runs anyone can replay |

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

The token can only subscribe. Only the one from `POST /api/try` can also publish a microphone.

## `POST /api/searches`
Send exactly one of `text`, `audio` or `image`. An image may come with `text` ("the same one, but bigger").

**Text** (`application/json`)
```json
{
  "text": "डबल बेडची मच्छरदाणी हवी आहे, चेनवाली, पंधराशेच्या आत",
  "buyer_lang": "mr-IN",
  "origin": { "name": "Phaltan", "lat": 17.9908, "lng": 74.4299 },
  "radius_km": 5,
  "shops": [{ "name": "Varad Bedding House", "phone": "+91XXXXXXXXXX" }]
}
```

**Audio or image** (`multipart/form-data`): the file in `audio` or `image`, and the other fields as JSON in a
part named `request`.

| Field | Required | Notes |
|---|---|---|
| `text` / `audio` / `image` | one of them | Text up to 1,000 characters. Audio up to 30 s (Dictate's clip limit) and 10 MB. Image: JPEG, PNG or WebP, up to 10 MB. |
| `origin` | yes | A `Place` from the contract |
| `buyer_lang` | no | A contract `Lang`. Left out: detected from the text or audio, else `hi-IN`. |
| `radius_km` | no | Default 5. The agent never calls outside it without an accepted proposal. |
| `shops` | no | Up to 10 shops the buyer names, `phone` in E.164. Numbers go to the private store; events carry the masked form. |

**`201 Created`**: the run exists and its first events are on the way.
```json
{
  "run_id": "run_5tq9XvB2mLk8RwYc",
  "room": "run_5tq9XvB2mLk8RwYc",
  "live": { "room": "run_5tq9XvB2mLk8RwYc", "url": "wss://…", "token": "…", "expires_at": "…" }
}
```

**`422 needs_detail`**: something important is missing, and no run was started. Show `question`, then send the
request again with the answer added to `text`. For audio and images, `heard` is what we understood; send it
back as `text` so the buyer doesn't have to record again.
```json
{
  "error": {
    "code": "needs_detail",
    "message": "The bed size is missing.",
    "question": "सिंगल बेडसाठी हवी आहे की डबल?",
    "heard": "मच्छरदाणी हवी आहे, चेनवाली"
  }
}
```

## `GET /api/runs/:id/events`
Works for live, finished and recorded runs.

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
`events` is in `seq` order. `live` is a `live` object while the run is going, and `null` once it has ended or
for a recording.

## `POST /api/proposals/:id`
`:id` is the `proposal_id` from `proposal.raised`.

```json
{ "accepted": true }
```

**`200 OK`**
```json
{ "proposal_id": "prop_Zk3nW8dQ", "run_id": "run_5tq9XvB2mLk8RwYc", "accepted": true }
```

The run moves on when `proposal.answered` arrives as an event; keep showing the pause until then. Sending the
same answer again returns `200`. A different answer, or a run that has ended, returns `409 already_answered`.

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

Limited to 5 calls per address in 10 minutes (`429`), because every call spends credits.

Visitor audio is not recorded. The transcript is deleted after 24 hours and never listed in `GET /api/runs`.

## `GET /api/runs`
Recorded runs from `fixtures/runs`, newest first. Live and `/try` runs are never listed.

**`200 OK`**
```json
{
  "runs": [
    {
      "id": "phaltan-net-found",
      "item": "डबल बेडची मच्छरदाणी",
      "buyer_lang": "mr-IN",
      "origin": "Phaltan",
      "started_at": "2026-12-25T05:34:12.000Z",
      "duration_s": 223,
      "outcome": "found"
    }
  ]
}
```
`outcome` is the `reason` from `run.ended`. Load the events from `GET /api/runs/:id/events`. The web app can also
bundle the `.jsonl` files, so replays work with the backend down.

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
| 400 | `invalid_request` | Malformed body, or not exactly one of text, audio or image |
| 404 | `not_found` | No such run or proposal |
| 409 | `already_answered` | The proposal has a different answer, or its run has ended |
| 413 | `too_large` | Audio or image over the limit |
| 415 | `unsupported_media` | A file type we don't read |
| 422 | `needs_detail` | The brief needs one more answer; carries `question` and `heard` |
| 422 | `not_understood` | No speech in the audio, or no product in the image |
| 429 | `rate_limited` | Too many searches or calls; carries `retry_after_s` |
| 503 | `closed_hours` | Real calls run 9 AM to 9 PM IST only; carries `retry_after_s`. Never for `/api/try`. |
| 503 | `unavailable` | Sarvam or LiveKit is down, or credits ran out. Offer a replay. |

Once a run has started, problems arrive as events, not HTTP errors: a failed call is `call.status: failed`, and
a run that can't go on ends with `run.ended`, reason `stopped`.
