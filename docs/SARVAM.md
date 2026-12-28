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
| Token Factory | `POST /v2/chat/completions` with an open model; the backup is `gemma4` (`REACHABLE_BACKUP_LLM`) | Open models served by Sarvam on the same key: `GET /v2/models` (no key) lists them with prices, and every one costs more per token than 105B (gemma4 ₹35/₹90 per 1M in/out, 105B ₹10/₹25, introductory, 26 Dec). The OpenAI-style `Authorization: Bearer <key>` works. In a call it answers when 105B fails or hasn't started a reply in 2 s (`tokenfactory.Backup`, `REACHABLE_LLM_BACKUP`, on by default), and the turn's event says so (`call.turn.backup`). | verified 2026-12-26 (streams); in a LiveKit call 2026-12-28 |
| Language identification | `POST /text-lid` | At most 1,000 characters, ₹0.35 per 1,000. Says `or-IN` for Odia. 31/32 shop replies right, median 0.6 s (26 Dec), so a call asks it only when the words don't decide (`langdetect.ShopLanguage`), and waits at most 0.3 s for it before a reply. | verified 2026-12-26; in a LiveKit call 2026-12-28 |
| Mayura | `POST /translate`, `mayura:v1` | `source_language_code=auto`, `mode` formal / modern-colloquial / code-mixed, 1,000 chars max, 60 req/min, ₹20 per 10,000 chars. For the English line under each turn, and the summary in ta, te, kn, bn, gu. | verified (2026-12-26), modern-colloquial |
| Document AI | `POST /doc-ai/v1/job/parse`, then `/status` and `/results`; `sarvam-vision-v1` | 23 languages. PDF, PNG, JPEG, TIFF, DOCX, ZIP; **no WebP**, so we turn that into JPEG. ₹0.50 a page. **Sarvam keeps the file for 8 days, and the docs give no way to delete it sooner.** | verified (2026-12-26) for Parse |
| Dictate | `POST /v2/dictate`, `dictate-v1-2026-11-05` | Multipart. `file` (up to 30 s, 10 MB); optional `language_code`, `mode`, `style`, `vocabulary`, `context`, `output_rules`, `model`. Returns `transcript` (as heard) and `text` (cleaned up). No trailing slash: it redirects to plain `http`. Longer audio: `/v2/dictate/jobs`; live: `/v2/dictate/ws`. ₹0.50/min. | verified (2026-12-26) |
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
5. **(Answered below.)** Credits: how many credits does a 2-minute call cost (STT + LLM + TTS + Prism)? Budget is 1,000.
6. ~~Dictate request parameters.~~ Found in the docs on 2026-12-25; see the table.

## Answers, measured 2026-12-25
From `scripts/check_sarvam.py --tool-calls 10` (16 of 16 OK) and `scripts/measure_tts.py` (10 rounds), run from
the owner's Mac. Document AI and Dictate came a day later, see the end.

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

**5. A 2-minute call costs about ₹2.7 at list price. One credit is ₹1** (dashboard, 2026-12-26: ₹308.51 spent, 691.51 of 1,000 left). The two scripts used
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
  With a pause they were: see "A shopkeeper who stops to think" below.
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

## Voices for the recorded runs, 2026-12-26
Bulbul v4 flash read all 6 recorded runs aloud, once (`scripts/voice_recording.py`). 13 voices: the agent's and 12 shopkeepers'.

| One-off | Amount | ₹ at list price |
|---|---|---|
| Bulbul, 4,833 characters | 105 turns, 18 calls, 8 min 46 s with pauses (and one trial on `live-found`, not kept) | 9.67 |
| Saaras, to check it | 412 s, every turn on its own | 3.36 |
| Two demo searches, to check that calls are recorded | 1 call each | about 2.40, **estimated** from the table above |
| Saaras, to check one of those recordings | 20 s | 0.16 |
| **Together** | | **about 15.60** |

- That is about 16 of the 1,000 credits, at ₹1 a credit.
- **Saaras read back every price and every shop's yes or no as written**, through the phone filter too. It spells some shop and place names differently.
- A masked number is read as its visible digits with a tone between them. Saaras heard "98364" and ignored the tone.
- Saaras writes "5 L-चा" for "पाच लिटरचा" and "Bigwan Chowk" for "भिगवण चौक". Read aloud as written they sound wrong, so those two are respelled first.
- Nobody has listened to the voices yet. Saaras understanding them says nothing about how natural they are.

## Eight languages, 2026-12-26
Results per language are in [LANGUAGES.md](LANGUAGES.md). About the APIs:
- **Bulbul v4 Flash drops the tens of a number in digits in Kannada**: "₹1350" is heard as 1300, "₹620" as 600. 4 of 5 wrong over the realtime API, and "₹1350" wrong with 3 voices
  over REST. The same numbers in words were right. In the other seven languages 34 of 35 were right.
- **Saaras labels digits at random.** "₹1350." came back as `ml-IN`, `gu-IN` and `hi-IN` in Tamil, Marathi and English calls. Don't switch language on a turn without letters.
- **It hears "వెయ్యిన్నర" (1,500) as 1,050 or 1,000.5**, 3 of 3. Half-hundreds in the other languages ("সাড়ে তেরোশো", "સાડા તેરસો", "साडेतेराशे") came back as digits, right.
- **LiveKit's plugin 1.9.7 keeps its own list of voices** and raises `ValueError` for `thenmozhi_ta_customer`, `bindu_te_customer` and `spoorthi_kn_customer`. The API accepts them.
- **105B copies what it has just written.** After the Marathi name of an item it put "वॉट" into the Telugu, Kannada, Bengali and Gujarati ones. Ask for the hardest language first.

**Spent on this, at list price: about ₹67**
| | ₹ |
|---|---|
| Probes: Bulbul to Saaras and back | 11.00 |
| 12 searches in the five languages (24 calls) and one in Marathi | 43.42 |
| 12 calls on `/try`, and the scripted shopkeeper's voice | about 12, **estimated** from 3 of them |
| Naming 12 items, 3 times | about 1, **estimated** |

A search with one referral cost ₹2.23 to ₹4.71 in these languages, both sides together. The dearer ones had calls that went back and forth.

## Questions before a search, 2026-12-26
105B reads the request and says what it already has and what is missing (`search/clarify.py`), while it is also being planned. The code then decides
what to ask. Measured with `scripts/measure_questions.py`: 10 vague and 10 complete requests in 7 languages, labelled before the first run and
different from the ones the prompt was written with.

| Three rounds of the same 20 | Round 1 | Round 2 | Round 3 |
|---|---|---|---|
| **Questions for the 10 complete requests** (target 0) | 0 | 0 | 0 |
| Questions for the 10 vague ones | 16 | 15 | 14 |
| of those, useful | 16 | 15 | 14 |
| of those, about something already said | 0 | 0 | 0 |

- Round 3 came after the change to the item's name described below. The questions' prompt was the same in all three.
- **"Useful" means the kind of question** (size, price or date) was on that request's list. One person, no buyer, drew up the lists. The wording wasn't scored, and some of it is clumsy:
  "What is your father's height and weight so I can suggest the right frame and seat size?" asks two things.
- **It asks too little rather than too much.** A pressure cooker was never asked its size and a phone cover never its phone, in 3 rounds. A ceiling fan got only the price.
- The same request can get different questions next time, at temperature 0 too.
- The buyer waits 0 to 0.2 s longer (median), because both requests go out together.
- **Ask 105B for facts, not judgements.** Asked whether price matters it said no for a fridge and a ceiling fan. Asked what small shops charge, it gave usable ranges, and the code
  asks when the dearer one is over ₹500 and 1.5 times the cheaper. The amounts are 105B's guesses; nobody has checked them against real shops.
- **105B dropped sizes from the item's name,** also when typed at once: "inverter battery, 150 Ah" became "inverter battery", and 5 of 8 answers got lost. Told to copy out every
  size and number first, it kept all of them (16 of 16, then 6 of 6 in six other languages). If an answer still changes nothing in the plan, the agent asks the shop for it separately.
- **Spent: about ₹10** at list price: 3 live searches 7.17, the rest about 3 (partly estimated). The two extra requests cost about ₹0.02 a search.

## Pune, and a price that got lost, 2026-12-26
**A price the agent never recorded.** In one live call 105B said "मी किंमत नोंदवली आहे" (I've noted the price) without calling `record_price`. Now, when a shop has the item and there is no
price, Prism is asked about each number in the transcript: is this what the item costs?
- On 41 real calls where the shop had the item, it found the lost ₹5,200, and the recorded price in the other 40. All 41 cost ₹0.03. Most were with simulated shopkeepers, who speak clearly.
- It only sees numbers written in digits, which is how Saaras writes prices in these calls. If nobody's line has the price in digits, it stays unknown.

**14 more Bulbul voices** for the shops in Pune, 11 in Marathi and 3 in Hindi: Saaras heard the price and the meaning right from all of them. Nobody has listened to them yet.

**Three searches, saved with their sound:** `pune-near`, `pune-referral` and `pune-farther`. Saaras heard the same words in all 46 recorded turns as in the call, apart from spelling. The 3 prices and
the yes or no of all 7 calls match the shops' lists.
- **"नऱ्हे" is heard as "नरे"** ("Nare"), so the map looks for both.

| Spent, at list price | ₹ |
|---|---|
| 4 live searches, 8 calls, both sides (one was repeated) | 10.30 |
| Listening to the recordings | 1.30 |
| 14 voices, 12 plans, the lost price | about 1.5, partly **estimated** |

## English under every turn, and the summary: Mayura, 2026-12-26
**The English line never holds up a call.** It is asked for after the turn is out, and the same turn is sent again with `gloss_en`. In 24 turns it came
0.6 to 1.6 s later. The agent answered after 0.41 s (median) with it and 0.43 s in 44 earlier turns without.

**What we checked on 10 real code-mixed turns:** all three modes gave the same English, so `code-mixed` adds nothing when translating into English. 0.5 to 1.9 s each.
Two were wrong: "साडेतेराशे" (1,350) became 3,300, and "परवा" (the day after tomorrow) became "tomorrow".

**So Prism checks each line, and a doubtful one is left out.** On 23 lines, 7 of them wrong, it stopped all 7 and one good one. A second question, on 104 real turns, stopped 7 more, all wrong.
The limits were chosen on these same lines, so expect somewhat worse on new ones. In the recordings, 17 of 115 different turns have no English.

**Item names: 105B stays.** Of 15, Mayura got these wrong: tarpaulin → "Tarpon", hinge → "Dara's Beejagari", folding walker → "Walker for the Clock".

**The summary:** Mayura writes it in Tamil, Telugu, Kannada, Bengali and Gujarati. In Marathi and Hindi it left English words in, and `formal` renamed shops, so 105B keeps those.
Every number has to match and Prism has to agree, otherwise the plain sentences are used. In the last test 8 of 9 passed. It takes 3.4 to 4.7 s in those five languages; 105B alone took about 2.

| Search, our agent's side at list price | Total ₹ | Of it Mayura ₹ |
|---|---|---|
| 1 call, found | 1.07 | 0.55 |
| 4 calls, nobody had it | 6.12 | 3.27 |
| 7 calls, found over the limit | 9.08 | 4.45 |

Mayura is about half of what a search costs us. The last two ran before we began to translate a repeated line only once, which takes about a quarter off Mayura's part (counted, not run again).

**Not good yet:** it guesses "his" or "her" for people. It turned some shop names into words, which Prism mostly catches.

### An English line that leaves something out
"Yes, drill machines are available at Ranvata Hardware, …" came back as "Yes, Ranvata Hardware is at …", and Prism passed it: we had asked whether anything was wrong, not whether anything was missing.
Now it also asks about the item, yes or no, where to get it, the price and the place. On 179 lines, 32 with a missing fact (28 of them made by hand):

| | Missing fact, stopped | Good line, stopped |
|---|---|---|
| The two old questions | 17 of 32 | 6 of 147 |
| With the five new ones, limit 0.6 | **28 of 32** | 9 of 147 |

- The limits were chosen on these same lines. Still missed, for example: "We have a foldable one", without what it is.
- **A refused line is translated again by `sarvam-105b`,** and checked too, less strictly (0.75), because Prism wavers around 0.6 on its right ones. On 32 lines that Mayura had wrong or doubtful, 105B had 28 right.
- 105B costs about ₹0.0025 a line, Mayura ₹0.10 to 0.15. It could replace Mayura for these lines. Not done: it was only tried on Mayura's bad ones.
- Not caught, because nothing is missing: a question that became a statement, "3-piece set" for 3 in stock.
- Our own fixed sentences (greeting, who is calling, goodbye) have fixed English now, and are no longer translated.

**The summary** starts with the shops within the budget, nearest first, then the dearer ones. Code checks the order, the prices and the distances. In the last trial 10 of 11 passed, and the other fell back to plain sentences in the same order.
One earlier trial said "we could not reach any other shops", which was made up. Now the prompt only has the rules that apply.

**Prism allows 120 requests a minute.** Our tests hit that (429).

## Speaking the request: Dictate, 2026-12-26
10 phrases read by Bulbul, as WebM/Opus, in several languages. **No person has tried it yet.**
- Language right in 10 of 10. 0.3 to 1.9 s, and 0.9 to 1.4 s through `POST /api/dictate`.
- It resolves false starts: "3… नाही नाही, 5 लिटरचा" gave 5 litres.
- Slips: it kept a "वो क्या कहते हैं", and heard "a type C" as "R type C".
- Marathi and Gujarati come back ending in a danda, which we take off.

## A photo of a label or list: Document AI, 2026-12-26
10 pictures we drew: printed labels, lists, a handwriting font, a birthday card. **None was a real photo, and none real handwriting.**
- The text was right in 10 of 10, in 1.0 to 1.8 s. 105B then found the right item, or the right choices, in all 9 that had one. The card was refused.
- `POST /api/photo` takes 1.6 to 1.9 s (4 calls).
- It only returns text, so we can't tell that there is a person in the picture. A picture without an item gets "Only the label, please."
- **We store nothing, and strip place and camera data before sending. Sarvam keeps the picture 8 days** (its docs), so "delete after reading" is only true on our side.

## A real phone: Voice Agents, checked 2026-12-26 (nothing built, no call made)
**Not today: there is no phone number, and renting one needs KYC.** After that, yes. From the docs and the owner's account, which I only looked at.

| Question | Answer |
|---|---|
| Can the account call out now? | No. It has no agent, and Phone numbers shows the empty start page. The steps: Phone numbers → Rent from Sarvam → Individual or Corporate → email → **KYC** → buy a number. The docs don't say how long KYC takes; the page's "2 minutes" is about setup. The other way is an account with Exotel, Twilio, Plivo, Vobiz, Smartflo, InTalk or Pulse, or a SIP trunk. |
| Price | ₹3.50 a minute, rounded up to whole minutes, with all models included. Telephony ₹0.20 per 30 s. A number is ₹59 for 30 days in the price list, though it varies by number, and **renews by itself**. Without GST. A 2-minute call is ₹7.80. |
| Do the credits cover it? | The docs say calls and the number are paid from the same credits, no card needed. Whether hackathon credits are an exception isn't stated anywhere I looked. |
| Calling one number | `POST https://apps.sarvam.ai/api/scheduling/v1/orgs/{org}/workspaces/{workspace}/outbounds` with the agent and its version, the number to call from and the one to call, variables, and a webhook for the result. It has its own key, not the one in `.env`. |
| Can it call our backend during a call? | Yes, with API tools: our URL, up to 30 s. They can send the transcript so far and the call's ID. So `verdict` and `referral.captured` can become our events as they happen. |
| Can `/app` show the talk live? | **Only partly.** I found no feed of turns for phone calls. We would get the transcript whenever a tool is called, and the rest at the end through the on-end hook. |
| Languages and voices | 11 Indian languages, our eight among them. Saaras v4, Bulbul v4 and `sarvam-105b-conversations`, like ours. A voice for each starting language, but it doesn't change in the middle of a call; ours does. |

**What we would lose on their platform:** our own reading back of numbers, Prism's check, and masking before anything is stored. The number to call goes to Sarvam in full, and its platform has call recordings:
whether they can be turned off has to be settled before step 2.

## Spent on 2026-12-26 for Mayura, Dictate and Document AI
At list price: Mayura about ₹41 with the English in the recordings, live searches ₹24, Document AI ₹7, Dictate ₹2, the rest about ₹2. **About ₹76, partly estimated.** The dashboard has ₹51.95 for Mayura and ₹0.92 for Dictate
so far, and shows usage under Text to speech, Speech to text, Translate and Dictation only. **691.51 credits were left at 18:20.**

## A wrong "no", and a budget the shops were told, 2026-12-26
**Prism took "I'm a computer" for a no.** We asked whether the shopkeeper had *answered*, and "no, no time now", "wrong number" and "the owner is out" all counted (0.82 to 0.94). Now it is asked twice, separately:
do they say they have it, and do they say they don't? If neither, the verdict is `unknown`.
- 14 made-up non-answers: at most 0.41 on "they say they don't". Six real kinds of no: 0.96 or more.
- 64 real calls that ended in no and 25 in yes: no right verdict changed. Two changed, and both had been this mistake.
- **Still wrong:** "हो, बोला" (yes, go on) and "हो, सांगा काय पाहिजे?" pass for a yes (0.78, 0.93).

**The simulated shopkeeper said it was a computer without being asked.** Prism found "this is the shopkeeper speaking" human (0.62 to 0.67), and our answer to that was "I'm a computer". Now that is only said to a
caller who asks (0.97 and more against 0.04).

**The budget got into the item's name** in 1 of 12 requests: "3000 रुपयांपर्यंत ड्रिल मशीन". The agent asked shops for a drill up to 3,000 rupees, and one that had it for 4,200 came out as unclear. With the rule in the
prompt it was 0 of 12, and the plan is made again if it happens.

**105B gets a number wrong when it puts it into words itself.** The shop said ₹4200 and the agent asked "चौवीसशे वीस रुपये?" (2,420). Before that it made 14 mm of 13 mm. Fixed on 2026-12-26:
- 105B is told to write digits, and code says the price in words, in all 8 languages (`call/rupees.py`). Bulbul then said 4,200, 2,650 and 1,350, and Saaras heard all 24 right.
- A sentence with a price the shop never said, or a price in 105B's own words, isn't spoken. "₹4200, is that right?" is said instead. A price nobody said isn't saved either.
- Marathi, Hindi, Bengali and Gujarati have their own word for each number to 99. 105B read all 396 back right. No native speaker has checked them.

**105B says things again that it was told have been said.** When a shopkeeper asks who is calling, code answers with a fixed sentence. 105B, told so, repeated it, so a second one is dropped. Saaras wrote the question "कोण बोलतंय?" as
"Kon boltay?" (2 of 2), so Latin letters have to be recognised too.

Three live searches for the drill, 13 calls, both sides: ₹26.59 at list price. The first `pune-budget` was one of them: ₹4.89. The one that replaced it, with the two questions: ₹5.56 (our agent 3.56, the shops 2.00). The tests with Prism and 105B: about ₹0.70.

## A shopkeeper who stops to think, 2026-12-26
**Saaras can't tell a pause from the end.** After 0.4 s of silence it closes the line and puts a full stop on it, also on "Ho aahe pan." (yes we have it, but). So the agent answered half a sentence.

A scripted shopkeeper with real gaps of 0.7 to 2 s, in Marathi, 4 calls each:

| | Before | After |
|---|---|---|
| The agent spoke into the pause | 9 of 11 | **2 of 10** |
| Reply to a finished line, median of 8 | 1.56 s and 1.74 s (two rounds) | 1.52 s |

- **How:** the reply is written as before, but its first sound waits while they are talking, or up to 2 s more if the line breaks off. If they go on, the reply is dropped for one to the whole sentence. Tools wait too, so half a
  sentence saves nothing and doesn't end the call. In the last round no finished line was held back at all (0 ms).
- **Does it break off?** First a short list of last words per language (but, and, because…), then `sarvam-prism` (about 70 ms, 0.8 s at most, no answer counts as finished). On 23 lines cut in the middle, in 8 languages: list 10,
  Prism 15, together 17. Of 116 finished lines 2 were taken for cut, none of them among the 92 from saved runs. Limit and list were chosen on these same lines.
- **Prism needs our question next to their line, and its full stop taken off.** The same "yes, right, but" got 0.94 after one question and 0.15 after another. Next to other questions in one request a score went from 0.1 to 0.85.
- **Still wrong:** "तुम्ही शिंदे ट्रेडर्सला … विचारा" (you, to Shinde Traders … ask), both times. "One minute, let me look" gets a "yes, sure". A line that breaks off and stays that way is answered about 1.5 s later than before.
- Only a synthetic voice and only in Marathi. The words for the other languages were tested as text, and no native speaker has read them.
- The machine was rendering video during one more round, so its times aren't used. It also got busier during the round with 1.74 s.

105B wrote "null" as the place of a shop in 4 of 39 referrals. It is dropped now.

**Spent on the English, the summary and the pauses, list price:** 32 test calls ₹49, the trials of the English and the summary about ₹12, half sentences read aloud and heard about ₹4, Prism ₹2. The scripted shopkeeper's voice isn't
in the calls' cost and is estimated at ₹10. **About ₹77.** That should leave about 570 credits, which nobody has checked on the dashboard.

## A referral for the wrong thing, and Bulbul stopping mid-sentence, 2026-12-27
The demo-town shopkeeper (105B) now names which referral it uses and what the caller wants, and code rejects
a line that brings up goods another shop is listed for that nobody asked about, or names a shop twice.
`mind.off_item`, tested over all 18 pairs of referrals in the town.

Two live `pune-budget` searches from Narhe on LiveKit Cloud, 07:08 and 07:11: **₹11.12** at list price
(₹4.71 and ₹6.41). In the first, Bhakkam's first answer named Ranvata for the drill, as it should.
**Bulbul `bulbul:v4-flash` stopped after 0.7 s of the agent's intro in 3 of 7 calls** (LiveKit: "TTS failed
after partial audio was already sent", a 10 s WebSocket receive timeout), and the agent went on without
repeating it. No intro stopped like this in the 3 calls of 26 Dec's run, made on a local LiveKit server.
Not known which it is: Sarvam that morning, or the cloud room. Neither run was kept.

### Bulbul stalls: local LiveKit too, 2026-12-27
- The agent now watches each Bulbul stream (`call/agent.py`, `unstalled`): no audio for 1.5 s after a sentence
  has started cancels it, and the sentence is said again from the start, once. Each stall is logged as
  `bulbul stall: call=… at=… livekit=…`, a first sound later than 1.5 s as `bulbul slow start`.
- **Bulbul alone, no LiveKit, 07:23–07:25:** the Marathi intro 12 times, as the agent streams it. No stall;
  first audio 0.12–0.67 s, largest gap between two frames 0.61 s, so 1.5 s is not hit by a normal stream. ₹1.70.
- **Local LiveKit v1.14.1, 07:30, one pune-budget search:** call 1's intro stopped after 20 frames, and the
  sentence said again started 4.3 s late and stopped after 11. Our event loop was not blocked then (longest
  block 0.12 s, at 07:30:45). In the same seconds the simulated shop's Bulbul stream finished in 0.8 s.
  So it isn't LiveKit Cloud. Only the agent's voice (`ritu_hi_customer`) has stalled, and only at the
  start of a call. Whether that is Sarvam with several of our streams open at once is not known yet.
- That search cost ₹10.93 (call 1 ran 86 s; see notes/HANDOFF.md).
- **Try 2, local LiveKit, 07:47:** Bulbul stopped after 20 frames on the intros of calls 2 and 3 (07:48:02 and
  07:48:43). Both times the sentence said again came whole, and the run was kept as `pune-budget`. ₹4.95.
  All 6 stalls today: the agent's voice, the first sentence of a call, after 11–20 frames.

## Anywhere in India: shops written by 105B, and a Tamil search, 2026-12-27
backend-12. Cap 15 credits; **about ₹19 spent, over the cap**: the one search below cost ₹16.89, more than the
₹5–11 searches before it.
- **105B writes an area's 8 invented shops** (`anywhere/invent.py`), one forced tool call each, in parallel,
  `max_tokens` 900. Gandhipuram (Tamil): 5.3 s, ₹0.15; again 4.8 s, ₹0.17. Through the API with retries and
  Prism's check: Gandhipuram 18.8 s and 18.2 s, Sarasvatipuram (Kannada) 23.6 s and 12.3 s. Not metered there;
  estimated ₹0.3 each from the runs that were.
  105B kept picking names a real shop nearby starts with (Murugan, Vetri, Karpaga, Giri, Vishal): the retry
  is told the refused name, and a name may not start with a real shop's first word. "Shree", "Sri", "New"
  and the like don't count as that word.
- **Prism checks each local item name means its English one** (`noul`, one question per item). It caught
  "சீலிங் ஃபோன்" (ceiling *phone*) for "ceiling fan" and "நக அவுது" for "claw hammer".
- **Mayura is poor at a few words alone.** Tamil, `formal`: a 500 on "brass padlock", "steel tiffin box with
  3 tiers", "mixer grinders", "drill machines"; "claw hammer" came back as a wrong word. `modern-colloquial`
  gave them back in English. Kannada `formal`: "angle grinders" became ಅಟ್ಟಣಿಗೆ (wrong). So items go
  formal, then colloquial, then stay English. About ₹0.2.
- **Transliteration** (`POST /transliterate`, no model): "Ranvata Hardware" → "ರಣ್ವಾಟಾ ಹಾರ್ಡ್‌ವೇರ್",
  "Bhakkam Hardware" → "பாக்ம் ஹார்ட்வேர்" (close, not exact). Used for a fallback shop's name. Its price
  is not in the notes; we meter it as Mayura. Two calls, under ₹0.01.
- **One Tamil search from Gandhipuram, local LiveKit, 17:19–17:24**: "750 வாட் டிரில் மெஷின்", budget ₹3,000.
  6 calls (50, 38, 31, 30, 36, 85 s), 320 s, **₹16.89** (agent ₹11.51, simulated shops ₹5.38). **Not found.**
  Kept as `fixtures/runs/candidates/anywhere-coimbatore-v1`. What went wrong, each fixed since, offline:
  1. The first shop named Sakthi Tools; `sarvam-105b-conversations` put that in `record_availability`'s
     note and never called `record_referral`, so nobody rang it. Now a known shop named whole in the shop's
     words is a referral.
  2. Vadavalli's "13 mm drill machine" for ₹2,600 was judged not a 750 watt one. The drill's name must now
     say 750 watt.
  3. An appliance shop kept offering its 750 watt mixer. The check refused each reply, and the fallback said
     "say again" for 85 s. Now "say again" once, then "we don't keep it".
  Saaras wrote that Tamil "say again" as romanised Tamil ("Enna sonneenga? Thirumba sollunga.").
- **Then, with ₹15 more approved:** both areas' shops written three more times, 17:30–17:37. The
  first two (through the API, not metered, estimated ₹0.5 each round) showed that 105B puts "750 watt" in
  the item's size, never its name, so every drill shop fell back to a template, and that an example in the
  prompt ("13 mm, 750 watt") turned up as a torch's size. The third, metered: **Gandhipuram 13.7 s, ₹0.22;
  Sarasvatipuram 11.6 s, ₹0.32**. Mayura `formal` gave a 500 on "home tool kit".
- **The second Tamil search, 17:38, broke before its first call**: the API still held the Gandhipuram shops
  of an earlier build, planned with them, and the worker, sent only the new ones, stopped on a `KeyError`.
  Planning only, not metered, under ₹0.1. Fixed offline (`anywhere/town.register` replaces an earlier
  build). As agreed, no third try, and **the Kannada search was not run**.
- **Today's total for backend-12: about ₹20.6** (₹19 before the approval, about ₹1.6 after it).

## Malayalam, Punjabi and Odia, 2026-12-27
backend-13. Cap ₹20; **about ₹8.6 spent**. Local LiveKit only (`ws://127.0.0.1:7890`).
- **Codes, from Sarvam's docs read today:** Bulbul takes `ml-IN`, `pa-IN` and `od-IN` (not `or-IN`). Realtime
  Saaras and Dictate say `or-IN` for Odia; Mayura, `/transliterate` and text language ID say `od-IN`, and text
  language ID calls the script `Orya`. Ours is `od-IN` everywhere inside; `or` only for OpenStreetMap's
  `name:or` (`anywhere/osm.name_tag`) and the browser.
- **Bulbul v4-flash voices** used for the invented shops: Malayalam `anagha_ml_companion`, `midhun_ml_companion`,
  `nimisha_ml_companion`, `sreejith_ml_customer`; Punjabi `anand_pa_conversation`, `anand_pa_customer`,
  `harpreet_pa_narration`, `jaspal_pa_banking`; Odia `ashis_or_customer`, `ipsita_or_customer`,
  `manas_or_customer`, `snigdha_or_customer`, `subhashree_or_customer`. Odia voice IDs say `or`. LiveKit's
  plugin 1.9.7 lists only the Punjabi ones; `reachable/bulbul.py` adds the others and Bulbul took them.
  The agent kept `ritu_hi_customer`, which spoke all three languages.
- **Prices, just before 18:20 IST** (`scripts/price_round_trip.py ml-IN pa-IN od-IN`): the agent's "₹{n}, is that right?" with
  1,350, 2,650 and 4,200 in words, Bulbul then Saaras REST (`saaras:v4`, `codemix`, language `unknown`).
  **9 of 9 heard right**, about ₹0.85.

  | | Bulbul said | Saaras wrote |
  |---|---|---|
  | ml 1,350 | ആയിരത്തി മുന്നൂറ്റി അമ്പത് രൂപ, ശരിയല്ലേ? | `ml-IN` ₹1350 ശരിയല്ലേ? |
  | ml 2,650 | രണ്ടായിരത്തി അറുനൂറ്റി അമ്പത് രൂപ, ശരിയല്ലേ? | `ml-IN` ₹2650 ശരിയല്ലേ? |
  | ml 4,200 | നാലായിരത്തി ഇരുനൂറ് രൂപ, ശരിയല്ലേ? | `ml-IN` ₹4200 ശരിയല്ലേ? |
  | pa 1,350 | ਇੱਕ ਹਜ਼ਾਰ ਤਿੰਨ ਸੌ ਪੰਜਾਹ ਰੁਪਏ, ਠੀਕ ਹੈ ਨਾ? | `pa-IN` ₹1350, ਠੀਕ ਹੈ ਨਾ? |
  | pa 2,650 | ਦੋ ਹਜ਼ਾਰ ਛੇ ਸੌ ਪੰਜਾਹ ਰੁਪਏ, ਠੀਕ ਹੈ ਨਾ? | `hi-IN` ₹2650, ठीक है ना? |
  | pa 4,200 | ਚਾਰ ਹਜ਼ਾਰ ਦੋ ਸੌ ਰੁਪਏ, ਠੀਕ ਹੈ ਨਾ? | `hi-IN` ₹4200, ठीक है ना? |
  | od 1,350 | ଏକ ହଜାର ତିନି ଶହ ପଚାଶ ଟଙ୍କା, ଠିକ ତ? | `od-IN` ₹1350 ଠିକ୍ ତ? |
  | od 2,650 | ଦୁଇ ହଜାର ଛଅ ଶହ ପଚାଶ ଟଙ୍କା, ଠିକ ତ? | `od-IN` ₹2650, ଠିକ୍ ତ? |
  | od 4,200 | ଚାରି ହଜାର ଦୁଇ ଶହ ଟଙ୍କା, ଠିକ ତ? | `od-IN` ₹4200 ଠିକ୍ ତ? |

  Punjabi in the agent's Hindi voice was labelled Hindi 2 times of 3. The call code goes by letters, and digits
  alone never change the language, so it did not matter here.
- **Three areas written by 105B, 18:20 IST, metered:** Edappally, Kochi 11.8 s ₹0.39; Sarabha Nagar,
  Ludhiana 9.5 s ₹0.19; Satya Nagar, Bhubaneswar 7.4 s ₹0.15.
- **Three searches, one call each**, a 5 litre pressure cooker up to ₹3,000, typed in the language:

  | Place | Language | Shop, km | Outcome | Call | Search | Cost (agent + shops) |
  |---|---|---|---|---|---|---|
  | Edappally, Kochi, 18:20 | ml-IN | Meera Kitchenware, 1.7 | yes, ₹2,500 | 31 s | 45 s | ₹1.82 (1.35 + 0.47) |
  | Sarabha Nagar, Ludhiana, 18:24 | pa-IN | Gurmukh Kitchenware, 1.6 | yes, ₹1,450 | 45 s | 57 s | ₹2.92 (2.01 + 0.91) |
  | Satya Nagar, Bhubaneswar, 18:26 | od-IN | Bhagyalaxmi Kitchenware, 1.7 | yes, ₹1,200 | 32 s | 45 s | ₹2.20 (1.57 + 0.63) |

  Kept as `fixtures/runs/candidates/anywhere-kochi-ml`, `anywhere-ludhiana-pa` and `anywhere-bhubaneswar-od`.
  In Odia the item stayed English ("5 litre pressure cooker"). I first took it for a name refused as mixed
  script twice; it wasn't, as nothing was logged, and the planner's warnings do reach the API's log. 105B had
  written the Odia name in Latin letters, which counted as fitting. The same request alone gave
  "5 ଲିଟର ପ୍ରେସର କୁକର" 4 times of 4 (4 chat calls, ₹0.06). Fixed later the same day (below).
- The first Punjabi search was refused by our own per-visitor limit (2 a day) before anything was spent; the local
  API was restarted with `REACHABLE_VISITOR_SEARCHES=4`.
- **Total for backend-13: about ₹8.6** (prices ₹0.85, areas ₹0.73, searches ₹6.94, planner checks ₹0.06).

## Referrals in Tamil and Kannada, and Mayura for an item's name, 2026-12-27
After backend-13, asked in chat (no prompt file). The ₹13 left of backend-12's approval; **about ₹8.4 spent**. Local LiveKit only.
- **Areas are kept in the store** now (`areas` table, `apps/agent/supabase/migrations/20261227120000_areas.sql`,
  not run on the live project). The two areas built at 17:37 today were moved to the new file layout, so no
  credits went on rebuilding them and the shops were the same.
- **Tamil, Gandhipuram, 18:50 IST**: "750 வாட் டிரில் மெஷின்", budget ₹5,000 (Thirumalai's drill is ₹4,000).
  Muthu Hardware (0.7 km): no, "திருமலை Hardware-ல கிடைக்கும்" → referral → Thirumalai Hardware (2.7 km, on no
  map): yes, **₹4,000**. 2 calls (35, 41 s), 96 s, **₹4.08** (agent ₹2.72, shops ₹1.36).
  `fixtures/runs/candidates/anywhere-coimbatore`. The agent read the price back twice.
- **Kannada, Sarasvatipuram, 18:52 IST**: "750 ವ್ಯಾಟ್ ಡ್ರಿಲ್ ಮೆಷಿನ್", budget ₹5,000. Vinayaka Hardware (0.7 km):
  no, Veerabhadra Hardware → Veerabhadra (2.5 km): yes, **₹4,000**. 2 calls (30, 31 s), 79 s, **₹3.67** (agent
  ₹2.46, shops ₹1.21). `fixtures/runs/candidates/anywhere-mysuru`.
  In both, the agent asked the first shop for the other shop's phone number; it didn't know it.
- **Mayura for an item's name**, en → od/ml/pa, 5 names, 3 rounds, about ₹0.7 (₹20 per 10,000 characters):
  `modern-colloquial` gave all five back in English, unchanged. `formal` gave "ପାଞ୍ଚ ଲିଟର ପ୍ରେସର କୁକର",
  "750 ୱାଟ୍‌ ଡ୍ରିଲ୍‌ ମେସିନ୍‌", "ଡବଲ୍‌ ବେଡ୍‌ ମଶା ନେଟ୍‌" (mosquito *net*, where the Odia lines say ମଶାରି),
  "അഞ്ച് ലിറ്റർ പ്രഷർ കുക്കർ", "ਪੰਜ ਲੀਟਰ ਦਾ ਪ੍ਰੈਸ਼ਰ ਕੁੱਕਰ".
- **Total: about ₹8.4** (searches ₹7.75, Mayura ₹0.7). About ₹4.6 of the ₹13 left.

## Voice Agents, read again 2026-12-27 ("Call my phone" built, no call made)
From docs.sarvam.ai today, not yet tried against the API:
- `POST https://apps.sarvam.ai/api/outbounds/v1/orgs/{org}/workspaces/{workspace}/outbounds`, header `X-API-Key`
  ("your workspace API key", from Voice Agents → Settings → API Key). The docs don't say whether it is the same
  key as `api-subscription-key`. Body: `app_config` (`app_id`, `app_version`, `connection_config`
  {`connection_id`, `agent_phone_number`}, `agent_variables`, `app_overrides.initial_language_name`),
  `user_config.user_phone_number` (`+91…` in the examples), `webhook_config` {`url`, `metadata`}. Answer:
  `{"attempt_id"}`. Only a 422 is documented.
- Webhook: `status` `connected | no_answer | busy | failed`, `duration`, `interaction_transcript`
  [{`role`, `en_text`}], `webhook_config` echoed back with its `metadata`. A webhook given with the call is not
  signed and takes no headers; saved webhooks can be signed (`Sarvam-Signature`).
- HTTPS tools: custom headers and bearer auth, up to 30 s, call-context variables from an `@` picker. How the
  model fills a tool's body isn't documented. **The tool editor has no Call Transcript variable** (seen in the
  dashboard by the owner, 27 Dec 2026, though the docs list one), so tools get only what the agent fills in.
- No API to create an agent; it is made in the dashboard. Max call length is an agent setting (up to 60 min).
- Every connected call is recorded; no switch to turn that off is documented.
- Still needed before any call: a phone connection (a rented number needs KYC), and a public URL for our API.

## Voice Agents: first real call, 28 Dec 2026 01:17 IST (verified)
One call through production `POST /api/phone/call` to the owner's allowlisted phone, Marathi, "750 watt drill
machine", budget ₹3,000. The owner played a shopkeeper who doesn't have it.
- **Verified:** the outbound API with `X-API-Key` (200, `attempt_id`), and the `save_referral` HTTPS tool with
  the secret. The webhook arrived 4 s after the referral, with `metadata` echoed back and the transcript **in
  Marathi** (7 turns, so `indic_text` or the equivalent comes). Duration 35 s.
- **Not called:** `save_verdict`, because the shopkeeper said no. `/api/phone/brief` wasn't called either.
- **The agent's first line was Voice Agents' default greeting** ("…मी सर्वममधून शुभ बोलतोय, आज मी तुम्हाला कशी मदत
  करू शकतो?"). It is not our AI disclosure, which came only in its second turn. The welcome message in the
  dashboard, or `app_overrides.initial_bot_message`, has to be `{{intro}}` and the question.
- Cost: 35 s of Voice Agents at ₹3.50/min, so ₹2.04 if billed by the second and ₹3.50 if by the started minute (not
  yet seen in billing). Plus one Prism request (~₹0.004). No 105B call: the English item name "fits" Marathi.
- **Second call, 28 Dec 2026 06:54 IST** (run `run_gMsA-tha1OOyOh3E`, 31 s): the owner said yes, ₹2,800. `save_verdict`
  was called (verified) and gave `verdict.hint` yes/2800. The webhook verdict from Prism was yes, `p_yes` 0.972, ₹2,800,
  a price the shopkeeper said. The greeting was still the default one, although the dashboard's welcome message had
  been changed to `{{intro}}`: the call used agent version 1, so the edit hasn't reached the version calls use.
- **Third call, 28 Dec 2026 07:33 IST** (run `run_pD1_4TpsuTYEZOrl`, 23 s, agent v2): **it opened with our Marathi AI
  disclosure, said once** (`initial_bot_message`, verified), then asked for the item. The owner said no and
  referred "शिंदे हार्डवेअर" in Katraj (heard as "कॅटरज"). `save_referral` came with the name and the place in their
  own fields. No `save_verdict` (they said no). Prism: no, 0.022. Today's three calls lasted 89 s in all.

## Token Factory's backup and language detection in a LiveKit call, 28 Dec 2026 (verified)
Local LiveKit (`ws://127.0.0.1:7890`), the agent worker with the wiring in (`call/agent.py`), and
`scripts/play_shopkeeper.py` speaking the shop's lines with Bulbul. 11 calls.
- **The backup, 105B broken on purpose** (scratchpad launcher; 105B only, Saaras and Bulbul as they are):

  | Forced | Calls | Replies by gemma4 | From giving up on 105B to gemma4's first words | Verdict |
  |---|---|---|---|---|
  | error (105B given a key it refuses, 403) | 3 | **18 of 18** | 0.15 to 0.58 s, median 0.24 s | yes, ₹1350, every call |
  | slow (105B a socket that never answers) | 3 | **18 of 18** | 0.14 to 0.62 s after the 2 s wait, median 0.18 s | yes, ₹1350, every call |

  The 26 Dec measurement, on bare streams: 34 of 34, 0.18 to 0.95 s. Every spoken backup turn carries
  `call.turn.backup` (4 per call). A backup reply that only calls a tool has no turn to mark, and is counted in
  the run's saved cost under `"models"`, e.g. `{"gemma4": {"replies": 6, "backup": 6, "rupees": 0.32}}`.
  Last word to first sound went from about 2.1 s (error) to 4.6 s (slow), since every slow reply waits the 2 s.
- **A Hindi shop on a Marathi call** (the `hindi` scene, 105B as it is): **13 of 13** of 105B's replies were all in
  Hindi, read by me as well as counted (Hindi words, no Marathi ones). The fixed goodbye after `end_call`, also
  in Hindi now, isn't counted. 26 Dec, text only: 3 of 12 without the note, 12 of 12 with it. Every shop line
  had enough Hindi words for `guess` to be sure, so **`/text-lid` was never asked in these calls**: that path,
  with the turn's language corrected afterwards, is tested offline only.
- Cost: ₹14.6 metered for the 11 calls (Saaras, Bulbul, 105B, Prism, Mayura), gemma4 ₹1.9, plus the player's
  own Bulbul lines, about ₹2 to ₹3. `usage.py` doesn't price `open_llm_rupees` or `lid_chars` yet, so the meter
  leaves both out (the ledger has gemma4's).
