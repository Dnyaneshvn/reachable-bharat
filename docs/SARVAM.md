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
| Chat | `POST /v2/chat/completions`, `sarvam-105b` (128K, reasoning on, `low` by default) and `sarvam-105b-conversations` (32K, no reasoning, tuned for voice) | OpenAI-compatible with base URL `https://api.sarvam.ai/v2`. Streams SSE. Set `max_tokens` (v2 otherwise runs to the context limit). `tools` + `tool_choice` documented, and the v2 feature table covers both models; reliability **to verify**. 60 req/min on pay-as-you-go. | docs |
| Prism | `POST /v2/systemone`, `sarvam-prism` | Question types: `noul` (yes/no, returns P(yes)), `choice`, `score`. ₹4 per 1M input tokens, 120 req/min. | docs |
| Saaras v4 realtime | `wss://api.sarvam.ai/speech-to-text-realtime/ws` | `language_code=auto`, `mode=codemix`, `stream_type=balanced`, 8 or 16 kHz linear16, ~100 ms chunks (500 ms max). Events: `vad.speech_start/end`, `transcript.partial/final`. Up to 50 `keyterms` (use for item names). | docs |
| Bulbul v4 Flash | `wss://api.sarvam.ai/text-to-speech/ws?model=bulbul:v4-flash` for calls; `POST /text-to-speech/stream` (3,500 chars) when the full text is known | Config: `language_code`, `speaker` (persona ID), `pace` 0.5–2.0, `pitch` −0.5–0.5, `loudness` 0.1–2.5, `temperature` ≤ 1.0. **No SSML. No server-side cancel**: on barge-in, close and reconnect. Up to 2,500 characters per message; we keep them under ~500. | docs |
| Bulbul personas | e.g. `ritu_hi_customer`, `simran_en_customer`, `simran_hi_conversation`, `aditya_hi_conversational`, `shubh_enhi_ads` | Style is part of the persona ID. `enhi` = English–Hindi code-mixed. v3 names like `priya` are rejected with a 400 that lists the valid ones. Marathi personas named in the docs: `ishita_mr_conversational`, `nilesh_mr_conversation`, `ritu_mr_insurance`, `ritu_mr_narration`. No `*_mr_customer` found; compare `ritu_hi_customer` speaking `mr-IN` with `ishita_mr_conversational` by ear. | docs |
| Mayura | `POST /translate`, `mayura:v1` | `source_language_code=auto`, `mode` formal / modern-colloquial / code-mixed, 1,000 chars max. | docs |
| Document AI | `/doc-ai/v1`, `sarvam-vision-v1` | Python: `client.doc_ai.parse(...)`, then poll and download. 23 languages. | docs |
| Dictate | `POST /v2/dictate`, `dictate-v1-2026-11-05` | Multipart. `file` (up to 30 s, 10 MB); optional `language_code`, `mode`, `style`, `vocabulary`, `context`, `output_rules`, `model`. Returns `transcript` (as heard) and `text` (cleaned up). No trailing slash: it redirects to plain `http`. Longer audio: `/v2/dictate/jobs`; live: `/v2/dictate/ws`. ₹0.50/min. | docs |
| Saaras v4 REST | `POST /speech-to-text` | Up to 30 s. `language_code=unknown` to detect (realtime calls it `auto`). `mode=codemix`. For scripts and tests; calls use realtime. | docs |
| LiveKit plugin | `livekit-agents[sarvam]>=1.9,<2` | `sarvam.STTRealtime`, `sarvam.LLM`, `sarvam.TTS`. Guide recommends `vad=None`, STT turn detection. | docs |

## Do not use
`sarvam-m`, `sarvam-30b` (removed); `saarika:v2.5`, `saaras:v2.5` (deprecated); `saaras:v3` (legacy);
`/v1/chat/completions` (legacy); `functions` param; `with_timestamps` (use `timestamp_granularity`).

## Open questions (resolve with a real call, then log in notes/LOG.md)
1. Does `/v2/chat/completions` with `sarvam-105b-conversations` support `tools` reliably while streaming?
2. Do `pitch` and `loudness` change the audio audibly on `bulbul:v4-flash`? An earlier measurement on
   `bulbul:v3` found loudness had no effect (it was documented as v2-only at the time). Re-measure.
3. First-audio latency of `bulbul:v4-flash` vs `bulbul:v3`, and the cost of changing `pace` mid-reply.
4. **Bulbul v4 Pro** (emotion and sound tags) appears in a preview docs link shared on Discord but not on
   the public models page. Is it available on our key, and is it fast enough for live calls?
5. Credits: how many credits does a 2-minute call cost (STT + LLM + TTS + Prism)? Budget is 1,000.
6. ~~Dictate request parameters.~~ Found in the docs on 2026-12-25; see the table.

### Status, 2026-12-25
`scripts/check_sarvam.py` answers 1, 3 (`bulbul:v4-flash` only) and 5, but **has not run with a real key yet**:
there was no `.env`. Nothing above is `verified` except the 403.

**5, estimated from list prices, not measured:** a 2-minute call costs about **₹2**.

| Part | Assumption | ₹ |
|---|---|---|
| Saaras realtime | 2 min at ₹0.49/min | 0.98 |
| Bulbul v4 Flash | 400 characters spoken at ₹2 per 1,000 | 0.80 |
| 105B conversations | 8 turns, 1,500 tokens in and 60 out each, at ₹10 / ₹25 per 1M, nothing cached | 0.13 |
| Prism | 1,000 tokens at ₹4 per 1M | 0.004 |

If one credit is ₹1 (to confirm on the dashboard), 1,000 credits is roughly 500 such calls. Tool calls and
long prompts raise the chat part; speech is most of the cost either way.
