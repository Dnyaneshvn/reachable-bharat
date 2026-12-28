<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/wordmark-dark.svg">
  <img alt="reachable" src="docs/readme/wordmark-light.svg" width="100%">
</picture>
</p>

**Reachable phones local shops for you, in their language.**

[![Live app](https://img.shields.io/badge/Live%20app-reachable--bharat.vercel.app-3d8f63?style=flat-square)](https://reachable-bharat.vercel.app)
[![Demo](https://img.shields.io/badge/Demo-a%20real%20search%2C%20with%20voices-2f6f6a?style=flat-square)](https://reachable-bharat.vercel.app/replay/pune-budget)
[![Teaser](https://img.shields.io/badge/Teaser-30%20s%20on%20X-2f6f6a?style=flat-square)](https://x.com/dnyaneshstwt/status/2136751683137065333)<br>
[![Sarvam](https://img.shields.io/badge/Sarvam-10%20products-111827?style=flat-square)](#built-on-sarvam)
[![License](https://img.shields.io/badge/License-PolyForm%20Noncommercial-2f74c0?style=flat-square)](LICENSE.md)

[![The Reachable app: what do you need, and where? A search box over the globe, the place and call language, Demo or Real shops, and past searches on the left.](docs/readme/app.jpg)](https://reachable-bharat.vercel.app/app)

**Reachable is live.** Open the [app](https://reachable-bharat.vercel.app/app), pick any place in India, say what you need and watch the agent phone shops in that place's language.

[![A buyer asks for a drill in Narhe. After a referral and an over-budget price, the buyer agrees to try Katraj. Dongarmatha Hardware confirms ₹2,650.](docs/readme/demo.gif)](https://reachable-bharat.vercel.app/replay/pune-budget)

[Live app](https://reachable-bharat.vercel.app) · [Hear the full search](https://reachable-bharat.vercel.app/replay/pune-budget) · [Watch the teaser](https://x.com/dnyaneshstwt/status/2136751683137065333)

## What it does

Tell Reachable what you need and where. It asks only for missing details.<br>
It calls one shop at a time. When a shop says no, it asks who else might have it.<br>
You hear the calls, see the prices and decide whether to look farther.

**Try it** in the [web app](https://reachable-bharat.vercel.app/app) or open [`/replay/pune-budget`](https://reachable-bharat.vercel.app/replay/pune-budget) for the Marathi calls with English captions.
On the live site you can also start a real search from any place in India. The agent phones simulated shops in that place's language, two searches per visitor and 15 a day in all. You can also [run the agent locally](#run-it-locally).

## A drill in Narhe, Pune

The buyer wants a **750 W drill for up to ₹3,000**. Bhakkam Hardware has none, but names a shop
that wasn’t on the list. The referral leads to a drill, but the price is too high.

> Ranvata Hardware has it, but for ₹4,200, which is over your limit. Katraj is about 5.4 km away by road, 2 more calls. Should I call them?

The buyer says yes. The next shop, **Dongarmatha Hardware**, confirms **₹2,650** and says it has 3 in stock.
[Follow the calls in the event log](fixtures/runs/pune-budget.jsonl).

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/flow-dark.svg">
  <img alt="Ask by text, Dictate or Document AI. 105B asks questions. Prism and 105B plan. Saaras, 105B and Bulbul run the call. Mayura translates and Prism checks. Prism and Mayura help report the result." src="docs/readme/flow-light.svg" width="100%">
</picture>
</p>

\* The recorded search used typed input and 105B. We tested the Token Factory backup separately.

## Built on Sarvam

| Product | Job | Status |
| --- | --- | --- |
| Saaras v4 | Streams what the shopkeeper says, even when languages mix. | In every search |
| Bulbul v4 Flash | Speaks for the agent and gives each demo shop a voice. | In every search |
| Sarvam 105B | Asks questions, plans the search, runs the conversation and writes the summary. | In every search |
| Sarvam Prism | Ranks shops, checks translations and weighs the evidence for each verdict. | In every search |
| Mayura | Detects the source language, translates turns into English and localises summaries. In a live call, its language ID corrects a shop turn's language when the words alone don't settle it. | In every search |
| Dictate | Turns a spoken request into text the buyer can edit. | In the app |
| Document AI | Upload a photo of the label and it reads what you need. | In the app |
| Token Factory | Takes over a call's reply when 105B fails or hasn't started in 2 s. | In every live call |
| [Voice Agents](docs/SARVAM.md) | Phones real shops from its own Indian number. It opens with the AI disclosure, asks for the item and price, says a referred place back to check it, and saves the answer through two tools. | Live · first real calls 28 Dec |
| Content Studio | Dubs the demo film. A shop owner’s voice needs a sample and consent. | Built, being wired in |

[See what’s next](#next).

## Voice and languages

> हो, आमच्याकडे 750W-ची 13mm drill machine आहे. किंमत ₹2650 आहे. 3 pieces आहेत.<br>
> Yes, we have a 750W 13mm drill machine. The price is ₹2650. There are 3 pieces.

[Hear the call with Dongarmatha Hardware](https://reachable-bharat.vercel.app/voices/pune-budget/call-3.m4a) (Marathi, 29 s). The shopkeeper switches between Marathi and English mid-sentence. Reachable chooses the voice language for each sentence. A price alone never
makes it switch.

Every shop has a different voice from [Sarvam’s Bulbul v4 Flash](docs/SARVAM.md) (`bulbul:v4-flash`). In Kannada, Bulbul sometimes
read ₹1,350 as ₹1,300. Reachable now writes prices out in words in every language and asks the shop
to confirm what it heard.

[Calls in 8 languages](docs/LANGUAGES.md) used LiveKit and real Sarvam models with scripted Bulbul voices.
They covered **Marathi, Hindi, English, Tamil, Telugu, Kannada, Bengali and Gujarati**.
We haven’t tested noisy shops or phone lines. Native speakers still need to check the wording.

## Architecture

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/architecture-dark.svg">
  <img alt="The browser loads Next.js and saved replays on Vercel. A live search goes to FastAPI on Vercel, which opens a LiveKit room. The LiveKit agent, on LiveKit Cloud in Mumbai, joins it and calls Sarvam APIs. Supabase stores runs and events." src="docs/readme/architecture-light.svg" width="100%">
</picture>
</p>

Vercel serves the site, the replays and the API. The agent runs on LiveKit Cloud in Mumbai and joins each search's LiveKit room. Supabase, also in Mumbai, keeps live runs for 24 hours. [The deployment guide](docs/DEPLOY.md) has the setup.

Each step produces a [run event](docs/CONTRACT.md). A referral adds a lead. A proposal pauses
the search until the buyer answers. The same code rebuilds the screen from a saved file or a live
LiveKit room. The browser never holds a Sarvam key.

## One call, step by step

1. **Hear.** Saaras streams the shopkeeper’s speech. If a sentence trails off at “but”, the agent holds its reply.
2. **Decide.** `sarvam-105b-conversations` asks a follow-up or records stock, a price or a referral.
3. **Speak.** Bulbul sends the reply back into the call. Mayura translates in the background.
4. **Check.** After hang-up, Prism checks the transcript separately for a yes and a no. If neither is clear, stock stays `unknown`.

In [backup tests](apps/agent/reachable/tokenfactory.py), Token Factory took over when 105B failed before
its first word or stayed silent for **2 s**. Once a reply starts, the agent sticks with it.
On 28 Dec it ran inside real LiveKit calls (on a local LiveKit server): with 105B forced to fail or stall, Token Factory answered **36 of 36** turns, 0.14 to 0.62 s later, and every call still ended with the right verdict. Each turn it writes is marked in the run's record.

**Reply time** was [1.52 s](docs/SARVAM.md#a-shopkeeper-who-stops-to-think-2026-12-26) from the last word
to the first sound, the median of 8 finished lines in the Marathi pause test.

**Cost per demo call** averaged [₹1.29](docs/SARVAM.md#in-a-search-of-the-demo-town-measured-2026-12-26)
across 17 calls. Mean duration was 32 s. That includes ₹0.68 for the agent and ₹0.61 for the shop at list prices,
before English captions. There was no phone charge.

## Measured

These tests ran on 26 Dec 2026. The samples are small. [See the test notes](docs/SARVAM.md).

| Check | Result | How we checked |
| --- | --- | --- |
| Interrupting a pause | 9/11 → **2/10** | A scripted Marathi shopkeeper paused mid-sentence. We counted early replies in 4 calls before and 4 after. |
| Price readback | **24/24** | Bulbul spoke 3 prices in 8 languages. Saaras transcribed them. |
| Language detection | **32/32** | Local rules identified 29 shop replies. Sarvam’s `/text-lid` handled the rest in a [separate test](notes/HANDOFF.md#2-language-detection). |
| Backup | **34/34** | We forced 17 errors and 17 stalls. The [backup](notes/HANDOFF.md#1-token-factory) made the right tool calls. |
| Missing facts caught in English | 17/32 → **28/32** | Prism checked 179 lines. We tuned it on the same set. It also rejected 9 of 147 good lines. |
| [Pune search](fixtures/runs/README.md#in-pune-from-narhe) | **₹5.56** | 3 calls in 124 s. [Sarvam usage at list prices](docs/SARVAM.md#a-wrong-no-and-a-budget-the-shops-were-told-2026-12-26) came to ₹3.56 for the agent and ₹2.00 for the shops. |

The [business model](docs/BUSINESS.md) is a draft. Nobody is billed. How often real shops have the
item within budget is still an open question.

## Honest by design

- **The shops are simulated.** Each has its own stock list. The [Pune recording](fixtures/runs/README.md) keeps the original calls and timing. The English and summary were regenerated from the same events.
- **The first sentence identifies the agent as AI** calling for a customer. Real shops require consent before any call.
- **No answer, busy or wrong number** leaves stock unknown. A quote over budget stays visible. Only the buyer can widen the search.
- **Reachable never saves visitor audio.** [Live runs](docs/API.md#what-is-kept) expire after 24 hours. That covers the request, transcript with phone numbers masked, verdicts, cost and simulated call audio. The [browser](apps/web/lib/app/searches.ts) keeps recent searches until cleared or replaced.
- **Send only the label.** Reachable strips location and camera data and discards the photo after reading it. Sarvam keeps it for 8 days.

## Next

| Product | Job | Status |
| --- | --- | --- |
| [Cowork](docs/COWORK.md) | Repeats a search on a schedule, for example every Monday at 9 AM. It has its own key and daily limit. Nobody watches a scheduled run, so it never widens the search itself: the buyer decides. [`scripts/cowork_setup.py`](scripts/cowork_setup.py) creates the agent and the schedule. | Built · first scheduled run next |

**Real shopkeepers.** In **Real shops**, the app lists real shops near any place you pick. **Ask this shop** sends a request with your consent. Once the owner approves it and the shop has agreed to be called, Sarvam Voice Agents rings it, and your status page shows the answer. If the shop names another shop, the agent says the place back to check it, and Reachable looks that shop up near it. **Next:** invite links, so invited testers' calls ring at once, within daily limits.

## Run it locally

**Replay without keys.** Use Node.js 24. Start the web app from the repo root.

```sh
npm ci
npm run dev
```

Open [the Pune replay](http://localhost:3000/replay/pune-budget).

**Run a live search in the demo town.** You’ll also need Python 3.12, `uv`, a Sarvam key and a LiveKit
Cloud project. Live calls use credits. Stop the web server above and prepare the backend.

```sh
cp -n .env.example .env
uv sync --project apps/agent
```

Set `SARVAM_API_KEY`, `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` in the root
`.env` file (see [the example](.env.example)). Leave Supabase blank for local files. Keep keys out of Git and the browser.

Run each line in a separate terminal from the repo root.

```sh
uv run --project apps/agent reachable-api
uv run --project apps/agent reachable-agent dev
NEXT_PUBLIC_API_URL=http://localhost:8000 npm run dev
```

Open [the workspace](http://localhost:3000/app) or [play the shopkeeper](http://localhost:3000/try).

## Layout

| Path | What’s there |
| --- | --- |
| [apps/web](apps/web) | Next.js app, live map and replays |
| [apps/agent](apps/agent) | FastAPI, LiveKit worker, search loop and demo shops |
| [packages/run](packages/run) | Shared events and the reducer that builds the screen |
| [fixtures/runs](fixtures/runs) | Recorded searches and test cases |
| [scripts](scripts) | Measurements, checks and recording tools |
| [docs](docs) · [notes](notes) | Product decisions, API notes and test results |
| [demo](demo) · [design](design) | Films, storyboards and design reviews |

## What was built when

This repo was started on 25 Dec 2026. All code here was written during the hackathon. The idea and the
lessons come from an earlier personal prototype of mine; that prototype's code is not in this repo.
[notes/LESSONS.md](notes/LESSONS.md) lists what was learned from it.

## Hackathon

Built for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon) (Dec 25–30, 2026),
track **Stop Procrastinating**.

## License

© 2026 Dnyanesh Nimbalkar. [PolyForm Noncommercial 1.0.0](LICENSE.md): free to read, run and change for non-commercial use.
For commercial use, contact the author: dnyaneshvn01@gmail.com
