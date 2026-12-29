<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/wordmark-dark.svg">
  <img alt="reachable" src="docs/readme/wordmark-light.svg" width="100%">
</picture>
</p>

**Reachable phones local shops for you, in their language.**

**[Start with the judges’ guide](https://reachable-bharat.vercel.app/judges)** to follow a real search, try a call, and see where all 11 Sarvam products fit.

Built for the **Stop Procrastinating** track of the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon) (Dec 25–30, 2026). Reachable takes over the chore of calling shops to check stock and prices.

[![Live app](https://img.shields.io/badge/Live%20app-reachable--bharat.vercel.app-3d8f63?style=flat-square)](https://reachable-bharat.vercel.app/app)
[![Pune replay](https://img.shields.io/badge/Pune%20replay-Marathi%20calls-2f6f6a?style=flat-square)](https://reachable-bharat.vercel.app/replay/pune-budget)
[![Teaser](https://img.shields.io/badge/Teaser-30%20s%20on%20X-2f6f6a?style=flat-square)](https://x.com/dnyaneshstwt/status/2136751683137065333)<br>
[![Sarvam](https://img.shields.io/badge/Sarvam-11%20products-111827?style=flat-square)](#built-on-sarvam)
[![License](https://img.shields.io/badge/License-PolyForm%20Noncommercial-2f74c0?style=flat-square)](LICENSE.md)

[![The Reachable search box with a 750 W drill and Bengaluru selected. The reviewer’s call allowance appears beside Find shops.](docs/readme/app.jpg)](https://reachable-bharat.vercel.app/app)

## What it does

1. **Ask.** Type or say what you need, or upload a photo of the product label. Choose a place and add a budget if you have one.
2. **Choose shops.** With an invite, review the shops Reachable found and approve the calls. Reachable calls them one at a time and can follow a referral.
3. **Read the outcome.** See what each shop said and the price it quoted. Reachable asks before widening the search. A missed call leaves stock unknown.

The [app](https://reachable-bharat.vercel.app/app) offers demo searches with simulated shops to visitors. Play the shopkeeper in a [browser call](https://reachable-bharat.vercel.app/try), or use a personal invite to [receive a test call on your own phone](https://reachable-bharat.vercel.app/judges#try). An answered phone test can show the transcript and play the available recording from its private result page.

## A real search in Bengaluru

<table width="100%" aria-label="Four steps of a real search in Bengaluru">
  <tr>
    <td width="50%" valign="top">
      <a href="apps/web/public/judges/bengaluru-search.webp"><img src="apps/web/public/judges/bengaluru-search.webp" width="400" alt="Search form with a 750 W drill and Bengaluru selected"></a>
      <p><strong>1. Enter the search</strong><br>Ask for a 750 W drill in Bengaluru.</p>
    </td>
    <td width="50%" valign="top">
      <a href="apps/web/public/judges/bengaluru-review.webp"><img src="apps/web/public/judges/bengaluru-review.webp" width="400" alt="Candidate shops, selection boxes, and recording consent beside the map"></a>
      <p><strong>2. Choose shops</strong><br>Review nearby shops and approve the selected calls.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="apps/web/public/judges/bengaluru-call.webp"><img src="apps/web/public/judges/bengaluru-call.webp" width="400" alt="A map thread leads to Lakshmi Hardware, whose status is Calling"></a>
      <p><strong>3. Follow the call</strong><br>Watch Reachable dial Lakshmi Hardware.</p>
    </td>
    <td width="50%" valign="top">
      <a href="apps/web/public/judges/bengaluru-result.webp"><img src="apps/web/public/judges/bengaluru-result.webp" width="400" alt="The shop didn’t pick up and Reachable offers to look farther around Jayanagar 3 East Block"></a>
      <p><strong>4. Decide whether to look farther</strong><br>The shop didn’t pick up, so stock stays unknown. Reachable asks before widening the search.</p>
    </td>
  </tr>
</table>

[Follow the walkthrough in the judges’ guide](https://reachable-bharat.vercel.app/judges#walkthrough).

## Recorded demo with simulated shops in Pune

The buyer wants a **750 W drill for up to ₹3,000**. Bhakkam Hardware has none, but names a shop
that wasn’t on the list. The referral leads to a drill, but the price is too high.

> Ranvata Hardware has it, but for ₹4,200, which is over your limit. Katraj is about 5.4 km away by road, 2 more calls. Should I call them?

The buyer says yes. The next shop, **Dongarmatha Hardware**, confirms **₹2,650** and says it has 3 in stock.
[Watch the full replay with Marathi calls and English captions](https://reachable-bharat.vercel.app/replay/pune-budget) · [Read the event log](fixtures/runs/pune-budget.jsonl)

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/flow-dark.svg">
  <img alt="An illustrated flow from asking for a drill through questions, planning, a call, and a ₹2,650 result. The labels show the Sarvam products at each step, with Voice Agents for real calls, Cowork for repeats, and Content Studio for dubbing." src="docs/readme/flow-light.svg" width="100%">
</picture>
</p>

## Built on Sarvam

| Product | Job | Status |
| --- | --- | --- |
| Dictate | Turns a spoken request into text the buyer can edit. | In the app |
| Document AI | Reads the item and specs from a photo of a label or bill. | In the app |
| Sarvam 105B | Builds the brief, asks follow-up questions, drives the LiveKit conversation, and writes the demo summary. | In the search flow |
| Saaras v4 | Streams the shopkeeper’s words in LiveKit, including mixed-language speech. | Demo and browser calls |
| Bulbul v4 Flash | Speaks for the agent and gives the simulated shops their voices. | Demo and browser calls |
| Mayura | Translates call turns and summaries so the buyer can follow along. | Captions and summaries |
| Sarvam Prism | Checks translations, ranks demo leads, and weighs transcript evidence for verdicts. | Demo and real-call outcomes |
| [Voice Agents](docs/SARVAM.md#voice-agents-first-real-call-28-dec-2026-0117-ist-verified) | Dials real shops and powers the own-phone test. Its tools report stock, prices, and referrals to the search. | Live with an invite |
| [Token Factory](apps/agent/reachable/tokenfactory.py) | Supplies a backup model when 105B fails or hasn’t started a reply in 2 seconds. | Verified in LiveKit calls |
| [Cowork](docs/COWORK.md) | Starts a repeat search on a schedule and turns the run into a short report. | Built and tested offline |
| Content Studio | Dubbed shopkeeper turns from the Marathi demo into English and Hindi for the demo films. | Used in demo production |

[See the integrations in the judges’ guide](https://reachable-bharat.vercel.app/judges#sarvam).

## Voice and languages

> हो, आमच्याकडे 750W-ची 13mm drill machine आहे. किंमत ₹2650 आहे. 3 pieces आहेत.<br>
> Yes, we have a 750W 13mm drill machine. The price is ₹2650. There are 3 pieces.

[Hear the call with Dongarmatha Hardware](https://reachable-bharat.vercel.app/voices/pune-budget/call-3.m4a) (Marathi, 29 s). The shopkeeper switches between Marathi and English mid-sentence. Reachable chooses the voice language for each sentence. A price alone never
makes it switch.

Each simulated shop has a distinct voice from [Sarvam’s Bulbul v4 Flash](docs/SARVAM.md) (`bulbul:v4-flash`). In Kannada, Bulbul sometimes
read ₹1,350 as ₹1,300. Reachable now writes prices out in words in every language and asks the shop
to confirm what it heard.

The browser call offers **11 languages** including Marathi, Hindi, English, Tamil, Telugu, Kannada, Bengali, Gujarati, Malayalam, Punjabi, and Odia. The first eight ran through scripted LiveKit call tests. The other three were exercised in searches with simulated shops. [See the per-language test results](docs/LANGUAGES.md).

## Architecture

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/architecture-dark.svg">
  <img alt="Next.js and FastAPI run on Vercel. Supabase stores runs, invite state, and private results. FastAPI uses LiveKit Cloud for demo and browser calls and Voice Agents for real phones. Dictate and Document AI handle intake, Prism and Mayura check and translate, Cowork uses the scheduling service API, and Content Studio dubs demo clips." src="docs/readme/architecture-light.svg" width="100%">
</picture>
</p>

Vercel serves the site, recorded replays, and the FastAPI backend. LiveKit Cloud in Mumbai runs demo searches and browser calls. Sarvam Voice Agents handles phone dialing and sends call status and transcripts back to FastAPI. Supabase stores demo events, invite state, and private phone-search results. [Read the architecture](docs/ARCHITECTURE.md) · [Deployment guide](docs/DEPLOY.md)

The workspace reads [run events](docs/CONTRACT.md) from LiveKit or a saved replay. The real-call status page follows backend updates from the phone search. A referral can add a lead, and a proposal pauses the search until the buyer answers. Sarvam keys stay on the server.

## Inside a LiveKit call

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

- **Demo shops are simulated.** The [Pune recording](fixtures/runs/README.md) keeps the original calls and timing. The English and summary were regenerated from the same events.
- **The buyer approves the real-shop calls and recording.** The first sentence identifies the agent as AI. Real phone calls also announce that they’re recorded.
- **No answer, busy or wrong number** leaves stock unknown. A quote over budget stays visible. Only the buyer can widen the search.
- **Browser calls and phone tests have separate retention.** [Browser call events](docs/API.md#what-is-kept) expire after 24 hours and the visitor’s browser-call audio isn’t saved. Real phone results have private links that expire after seven days. Connected own-phone tests can play the recording while Sarvam retains it. The [browser](apps/web/lib/app/searches.ts) keeps recent searches until cleared or replaced.
- **Send only the label.** Reachable strips location and camera data and discards the photo after reading it. Sarvam keeps it for 8 days.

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

Open [the workspace](http://localhost:3000/app) or [play the shopkeeper](http://localhost:3000/try). [Real phone calls require the Voice Agents and invite setup](docs/DEPLOY.md#calls-to-a-real-phone-sarvam-voice-agents).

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

## License

© 2026 Dnyanesh Nimbalkar. [PolyForm Noncommercial 1.0.0](LICENSE.md): free to read, run and change for non-commercial use.
For commercial use, contact the author: dnyaneshvn01@gmail.com
