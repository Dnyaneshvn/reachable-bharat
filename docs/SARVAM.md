# Sarvam API notes

Read from docs.sarvam.ai on 25 Dec 2026. **Status column:** `docs` = read in the docs, not yet run;
`verified` = run against the API by us (add the date). Change `docs` to `verified` only after a real call.

## Common
- Base URL `https://api.sarvam.ai`. Header `api-subscription-key: <key>`. Chat, speech and translate
  also accept `Authorization: Bearer <key>`; Document AI does not.
- Errors: 403 bad key (401 on Document AI; the 403 is verified 2026-12-25 on chat v2, Prism, Bulbul and
  Mayura), 402 out of credits, 429 rate limit (`rate_limit_exceeded_error`),
  503 retry with backoff.
- **Always set `model`.** Defaults change. `GET /v2/models` lists the chat and Prism models and needs no key.
- **Odia is `od-IN` on most APIs but `or-IN` on realtime STT, Dictate, Dubbing and Document Translation.** Our
  contract uses `od-IN`, so the agent has to map it for Saaras realtime and Dictate.
- Docs: add `.md` to any docs.sarvam.ai page for Markdown; `/llms.txt` is the index.
- SDKs: `pip install sarvamai` (≥ 0.1.53 for the newer v4 voices), `npm install sarvamai` (≥ 1.1.26).

## Products we use

| Product | Model / endpoint | Notes | Status |
|---|---|---|---|
| Chat | `POST /v2/chat/completions`, `sarvam-105b` (128K, reasoning on, `low` by default) and `sarvam-105b-conversations` (32K, no reasoning, tuned for voice) | OpenAI-compatible with base URL `https://api.sarvam.ai/v2`. Streams SSE. Set `max_tokens` (v2 otherwise runs to the context limit). `tools` + `tool_choice` documented, and the v2 feature table covers both models; streamed tool calls worked 10 times out of 10 (question 1). 60 req/min on pay-as-you-go. | verified: `sarvam-105b-conversations` 2026-12-25; `sarvam-105b` 2026-12-26, with one forced tool and `reasoning_effort: "none"` |
| Prism | `POST /v2/systemone`, `sarvam-prism` | Question types: `noul` (yes/no, returns P(yes)), `choice`, `score`. ₹4 per 1M input tokens, 120 req/min. | verified (2026-12-25) for `noul`; `choice`, `score` docs |
| Saaras v4 realtime | `wss://api.sarvam.ai/speech-to-text-realtime/ws` | `language_code=auto`, `mode=codemix`, `stream_type=balanced`, 8 or 16 kHz linear16, ~100 ms chunks (500 ms max). Events: `vad.speech_start/end`, `transcript.partial/final`. Up to 50 `keyterms`, but **don't pass the item name** (see "In a live call"). `silence_duration_ms` sets the end-of-speech wait. | verified (2026-12-25) for `auto`, `codemix`, `balanced`, 16 kHz, through the LiveKit plugin |
| Bulbul v4 Flash | `wss://api.sarvam.ai/text-to-speech/ws?model=bulbul:v4-flash` for calls; `POST /text-to-speech/stream` (3,500 chars) when the full text is known | Config: `language_code`, `speaker` (persona ID), `pace` 0.5–2.0, `pitch` −0.5–0.5, `loudness` 0.1–2.5, `temperature` ≤ 1.0. **No SSML. No server-side cancel**: on barge-in, close and reconnect. Up to 2,500 characters per message; we keep them under ~500. | verified (2026-12-25) for WebSocket, HTTP stream and `pace`; `pitch`, `loudness` docs |
| Bulbul personas | e.g. `ritu_hi_customer`, `simran_en_customer`, `simran_hi_conversation`, `aditya_hi_conversational`, `shubh_enhi_ads` | Style is part of the persona ID. `enhi` = English–Hindi code-mixed. v3 names like `priya` are rejected with a 400 that lists the valid ones. Marathi personas named in the docs: `ishita_mr_conversational`, `nilesh_mr_conversation`, `ritu_mr_insurance`, `ritu_mr_narration`. No `*_mr_customer` found; compare `ritu_hi_customer` speaking `mr-IN` with `ishita_mr_conversational` by ear. | verified (2026-12-25) for `ritu_hi_customer` speaking `mr-IN` and `simran_en_customer`; rest docs |
| Mayura | `POST /translate`, `mayura:v1` | `source_language_code=auto`, `mode` formal / modern-colloquial / code-mixed, 1,000 chars max. | verified (2026-12-25) for mr→en, modern-colloquial; rest docs |
| Document AI | `/doc-ai/v1`, `sarvam-vision-v1` | Python: `client.doc_ai.parse(...)`, then poll and download. 23 languages. | docs |
| Dictate | `POST /v2/dictate`, `dictate-v1-2026-11-05` | Multipart. `file` (up to 30 s, 10 MB); optional `language_code`, `mode`, `style`, `vocabulary`, `context`, `output_rules`, `model`. Returns `transcript` (as heard) and `text` (cleaned up). No trailing slash: it redirects to plain `http`. Longer audio: `/v2/dictate/jobs`; live: `/v2/dictate/ws`. ₹0.50/min. | docs |
| Saaras v4 REST | `POST /speech-to-text` | Up to 30 s. `language_code=unknown` to detect (realtime calls it `auto`). `mode=codemix`. For scripts and tests; calls use realtime. | verified (2026-12-25) |
| LiveKit plugin | `livekit-agents[sarvam]>=1.9,<2` | `sarvam.STTRealtime`, `sarvam.LLM`, `sarvam.TTS`; `vad=None`, STT turn detection. Pass every `model`: the defaults are v3 models. **Pass `base_url="https://api.sarvam.ai/v2"` to `sarvam.LLM`**: it picks the legacy `/v1` for `sarvam-105b-conversations`. | verified (2026-12-25), 1.9.7 |

## Do not use
`sarvam-m`, `sarvam-30b` (removed); `saarika:v2.5`, `saaras:v2.5` (deprecated); `saaras:v3` (legacy);
`/v1/chat/completions` (legacy); `functions` param; `with_timestamps` (use `timestamp_granularity`).

## Open questions (resolve with a real call, then log in notes/LOG.md)
1. **(Answered below.)** Does `/v2/chat/completions` with `sarvam-105b-conversations` support `tools` reliably while streaming?
2. Do `pitch` and `loudness` change the audio audibly on `bulbul:v4-flash`? An earlier measurement on
   `bulbul:v3` found loudness had no effect (it was documented as v2-only at the time). Re-measure.
3. **(Answered below.)** First-audio latency of `bulbul:v4-flash` vs `bulbul:v3`, and the cost of changing `pace` mid-reply.
4. **Bulbul v4 Pro** (emotion and sound tags) appears in a preview docs link shared on Discord but not on
   the public models page. Is it available on our key, and is it fast enough for live calls?
5. **(Answered below, except the credit count.)** Credits: how many credits does a 2-minute call cost (STT + LLM + TTS + Prism)? Budget is 1,000.
6. ~~Dictate request parameters.~~ Found in the docs on 2026-12-25; see the table.

## Answers, measured 2026-12-25
From `scripts/check_sarvam.py --tool-calls 10` (16 of 16 OK) and `scripts/measure_tts.py` (10 rounds), run from
the owner's Mac. **Not run yet:** Document AI, Dictate.

**1. Streamed tool calls: yes, for the simple case.** 10 of 10 returned `record_price({"price_inr": 1350})` from
"तेराशे पन्नास", with the first token in 72–102 ms. In real calls with
four tools it also chose and filled them correctly, except free-text notes (see below). A plain Marathi reply took 67 ms to its first token.

**3. v4 Flash starts about twice as fast as v3, and changing pace mid-reply costs nothing you can hear.**
Marathi, WebSocket kept open, `linear16` at 16 kHz, median (min–max):

| | First audio, ms | Speech, s |
|---|---|---|
| `bulbul:v4-flash`, `ritu_hi_customer` | 103 (88–140) | 3.44 |
| `bulbul:v3`, `ritu` | 200 (168–209) | 3.54 |
| v4 Flash at `pace` 0.8 from the start | 122 (109–143) | 4.64 |
| v4 Flash, two sentences at one pace | 98 (83–109) | 6.88 |
| v4 Flash, two sentences, the second at 0.8 | 104 (82–121) | 8.09 |

- To change pace between sentences, send `flush`, then a new `config`, on the same socket. Audio arrived faster than
  it plays, so there was no gap in any of the 10 runs. (One single-sentence run did have a 160 ms gap.)
- **`pace` 0.8 makes speech about 35% longer** on v4 Flash (28% on v3, from `TONE.md`).
- Slowing down from the first sentence delays the first audio by about 20 ms (70–90 ms on v3).
- HTTP streaming, one call each: first byte 181 ms (Marathi) and 120 ms (English).

**5. A 2-minute call costs about ₹2.7 at list price. Credits: waiting for the dashboard number.** The two scripts used
₹9.62 at list price in total (0.35 + 1.43 for a trial round + 7.84). If the dashboard drops by about 9.6, one credit is
₹1 and 1,000 credits is roughly 350 calls.

| Part | Basis | ₹ |
|---|---|---|
| Saaras realtime | 2 min at ₹0.49/min | 0.98 |
| Bulbul v4 Flash | 784 characters, the agent's share in our fixtures, at ₹2 per 1,000 | 1.57 |
| 105B conversations | assumed: 8 turns, 1,500 tokens in and 60 out each, nothing cached | 0.13 |
| Prism | assumed: 1,000 tokens at ₹4 per 1M | 0.004 |

**Also seen:** Saaras `codemix` wrote "डबल बेडची" as "double bed-ची", so match item names loosely. Mayura wrote the price
in words ("thirteen hundred and fifty rupees"), so take prices from `record_price`, never from a translation.

## In a live call, measured 2026-12-25
From about 20 real calls through `/api/try`. The shopkeeper was a Bulbul voice (`nilesh_mr_conversation`), not a person,
so there was no accent, noise or phone line.

- **A `keyterm` can turn a no into a yes.** With "डबल बेडची मच्छरदाणी" as a keyterm, "नाही, आमच्याकडे बेडशीट आहेत" (no, we have
  bedsheets) came back as "…डबल बेडची मच्छरदाणी आहे" (we have the net), 2 out of 2. Without it, correct. We send none.
- **`auto` often labels short Marathi `en-IN` and writes it in Latin letters:** "नाही" → "Nahi.", "फक्त सिंगल बेडची आहे" →
  "Phakta single bedchi aahe." The same sentence can go either way. Don't switch language on `en-IN` unless the words are
  English (`is_english` in `call/language.py`). Partials are Latin more often than finals.
- **105B conversations returns words or a tool call, never both** (0 of 24, even when told to). A turn that saves something
  takes two trips, about 0.4 s each.
- **105B invents notes.** Asked for "what the shopkeeper said", it added the buyer's own wishes and "it's a good one".
  Prism catches it: asked if the shopkeeper really said the note, true ones scored 0.75–0.97 and invented ones 0.03–0.14.
- **Prism verdicts were never close:** yes 0.97–0.98, no 0.02–0.04. "Wrong number" and "hello? hello?" scored 0.25 and 0.06
  for "did they answer", so they stay `unknown`.
- **Reply time, last word to first sound: median 1.38 s** (1.18–1.78, 30 replies), with a LiveKit server on the same Mac. The
  default end-of-speech wait is about 1.5 s; at `vad_min_silence_ms=400` nobody was cut off, but nobody paused to think.
- **Barge-in: quiet about 1.2 s after they start talking.** Most of that is Saaras noticing speech.
- **Personas speaking Marathi:** Saaras transcribed both without a mistake. First audio, 8 alternating rounds:
  `ritu_hi_customer` 90 ms, `ishita_mr_conversational` 116 ms. Nobody has compared them by ear.
- **Phone numbers:** 14 of 14 random ten-digit numbers, read out in Marathi, were right (realtime, straight to the API). A test
  number with five zeros in a row was right 6 of 6 there, but came back with a sixth zero in 3 of 6 readings during calls. The
  agent never saves a number that isn't ten digits, and reads the rest back.

## In a search of the demo town, measured 2026-12-26
The simulated shopkeepers use the same models as the agent: Saaras hears it, `sarvam-105b` answers, Bulbul speaks.

- **`sarvam-105b` with `response_format: json_schema` can write blank lines until `max_tokens`:** 0 of 10 answers were valid. One tool with
  `tool_choice` forcing it and `reasoning_effort: "none"` gave 10 of 10, in about 0.5 s. All our structured answers work that way (`ask_json`).
- **Prism orders the shops, not 105B: 12 of 12 against 10 of 12, on a small sample.** Counted: how often the right kind of shop came first.
  Prism answered "would this shop sell it?" for every shop; 105B gave every shop a score. Asked for a sorted list instead, 105B was
  right 4 times of 12 (a mattress shop first, for a walker). Twelve items in one invented town are too few to call the 2 a real
  difference. We use Prism because it is no worse, and one request for all shops costs ₹0.002.
- **A Prism question needs its criteria spelled out.** "Does it claim to be human?" also fired on ordinary replies. With what counts
  as yes and as no written out, it was right 8 times out of 8.
- **105B playing a shopkeeper drifts from its list:** it read out all its stock and invented a piece count. Now Prism checks each
  reply against the list, and a second failure falls back to a sentence built from the list.
- **It writes notes in the shopkeeper's language** even when told English, so they are translated afterwards.
- **16 Bulbul voices, in Marathi or Hindi,** were read back correctly by Saaras. Nobody has compared them by ear.
- **The 60 requests a minute on chat are the ceiling.** Both sides of a call use it, so we expect about 4 searches at once. That is
  estimated from the number of turns, not measured.
- **Whether a note is worth telling took three tries to ask.** "Is it useful?" was right 7 times out of 11. "Would a buyer who already knows whether
  the shop has it learn anything new?" together with "does it name another kind they have in its place?" was right 19 times out of 20.

**What a demo search costs,** at list price, from the usage the models reported (7 searches, 17 calls, 9 minutes of calls):

| | Our agent | The simulated shops | Together |
|---|---|---|---|
| Per minute of call | ₹1.26 | ₹1.14 | ₹2.40 |
| Per call (32 s on average) | ₹0.68 | ₹0.61 | ₹1.29 |
| Found at the first shop: 1 call | ₹0.64 | ₹0.52 | ₹1.16 |
| Found through a referral: 2 calls | ₹1.24 | ₹1.16 | ₹2.40 |
| Three shops, then another town: 4 calls | ₹2.78 | ₹2.62 | ₹5.40 |
| The most one search can use: 8 calls of 90 s, **calculated** | ₹15 | ₹14 | ₹29 |

- About half of the agent's side is Bulbul and 40% is Saaras. 105B is 7%, Prism under 1%.
- Verdicts, notes and the summary are included. Planning isn't: about ₹0.02, estimated.
- The agent's ₹1.26 a minute agrees with the ₹2.7 for two minutes worked out above.
- These calls are short because simulated shopkeepers answer at once and to the point. Don't use 32 s for real shops.
