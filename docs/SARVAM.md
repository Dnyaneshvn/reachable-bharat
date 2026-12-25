# Sarvam API notes

Read from docs.sarvam.ai on 25 Dec 2026. **Status column:** `docs` = read in the docs, not yet run;
`verified` = run against the API by us (add the date). Change `docs` to `verified` only after a real call.

## Common
- Base URL `https://api.sarvam.ai`. Header `api-subscription-key: <key>`. Chat, speech and translate
  also accept `Authorization: Bearer <key>`; Document AI does not.
- Errors: 403 bad key (401 on Document AI), 402 out of credits, 429 rate limit (`rate_limit_exceeded_error`),
  503 retry with backoff.
- **Always set `model`.** Defaults change.
- SDKs: `pip install sarvamai` (≥ 0.1.53 for the newer v4 voices), `npm install sarvamai` (≥ 1.1.26).

## Products we use

| Product | Model / endpoint | Notes | Status |
|---|---|---|---|
| Chat | `POST /v2/chat/completions`, `sarvam-105b` (128K, reasoning on, `low` by default) and `sarvam-105b-conversations` (32K, no reasoning, tuned for voice) | OpenAI-compatible with base URL `https://api.sarvam.ai/v2`. Streams SSE. Set `max_tokens` (v2 otherwise runs to the context limit). `tools` + `tool_choice` documented; v2 tool support **to verify**. 60 req/min on pay-as-you-go. | docs |
| Prism | `POST /v2/systemone`, `sarvam-prism` | Question types: `noul` (yes/no, returns P(yes)), `choice`, `score`. ₹4 per 1M input tokens, 120 req/min. | docs |
| Saaras v4 realtime | `wss://api.sarvam.ai/speech-to-text-realtime/ws` | `language_code=auto`, `mode=codemix`, `stream_type=balanced`, 8 or 16 kHz linear16, ~100 ms chunks (500 ms max). Events: `vad.speech_start/end`, `transcript.partial/final`. Up to 50 `keyterms` (use for item names). | docs |
| Bulbul v4 Flash | `wss://api.sarvam.ai/text-to-speech/ws?model=bulbul:v4-flash` | Config: `language_code`, `speaker` (persona ID), `pace` 0.5–2.0, `pitch` −0.5–0.5, `loudness` 0.1–2.5, `temperature` ≤ 1.0. **No SSML. No server-side cancel**: on barge-in, close and reconnect. Keep each text message under ~500 chars. | docs |
| Bulbul personas | e.g. `ritu_hi_customer`, `simran_en_customer`, `simran_hi_conversation`, `aditya_hi_conversational`, `shubh_enhi_ads` | Style is part of the persona ID. `enhi` = English–Hindi code-mixed. v3 names like `priya` are rejected. Full list to fetch. | docs |
| Mayura | `POST /translate`, `mayura:v1` | `source_language_code=auto`, `mode` formal / modern-colloquial / code-mixed, 1,000 chars max. | docs |
| Document AI | `/doc-ai/v1`, `sarvam-vision-v1` | Python: `client.doc_ai.parse(...)`, then poll and download. 23 languages. | docs |
| Dictate | `POST /v2/dictate`, `dictate-v1-2026-11-05` | Docs page 404s; parameters **unknown**. | to find |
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
6. Dictate request parameters.
