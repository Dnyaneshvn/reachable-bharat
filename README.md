# Reachable

**Making the offline market reachable, in the languages India actually speaks.**

[![Live app](https://img.shields.io/badge/Live%20app-reachable--bharat.vercel.app-3d8f63?style=flat-square)](https://reachable-bharat.vercel.app)
[![Demo](https://img.shields.io/badge/Demo-a%20real%20search%2C%20with%20voices-2f6f6a?style=flat-square)](https://reachable-bharat.vercel.app/replay/pune-budget)
[![Teaser](https://img.shields.io/badge/Teaser-30%20s%20on%20X-2f6f6a?style=flat-square)](https://x.com/dnyaneshstwt/status/2136751683137065333)
[![Sarvam](https://img.shields.io/badge/Sarvam-9%20products-111827?style=flat-square)](#built-on-sarvam)
[![License](https://img.shields.io/badge/License-PolyForm%20Noncommercial-2f74c0?style=flat-square)](LICENSE.md)

**Demo:** [a real search from Narhe, Pune](https://reachable-bharat.vercel.app/replay/pune-budget), played back
with its voices: two questions, a referral, one shop over budget, the agent asks before going to Katraj, found
at ₹2,650. Recorded searches run now; live searches start once the agent is deployed.

Reachable phones local shops for you.

Tell it what you need. It calls shops one by one in the shopkeeper's language, asks who has it and for how
much, follows their referrals, keeps to your budget, and asks you before searching farther.

Most small shops in India have no website and no stock online. A phone call is the only way to know.
Reachable makes those calls, in 8 Indian languages tested in real calls: Marathi, Hindi, English, Tamil,
Telugu, Kannada, Bengali and Gujarati.

## Why now, and who pays

Shopkeepers in India switch languages mid-sentence. A voice agent can now hold that kind of multilingual
call, and at a low cost: the live search from Narhe took 3 calls and ₹5.56 of Sarvam usage, both sides of the
call included.

Who pays (planned; nothing is billed yet, see [docs/BUSINESS.md](docs/BUSINESS.md)):
- **People buying for themselves:** ₹99 per item found. The first search is free.
- **Businesses that source every day,** such as clinics, contractors and repair shops: ₹2,999 a month for 40
  searches.
- **Brands and distributors:** ₹12 per shop checked for stock.

The open question is the find rate: how often real shops have what was asked for. That is what we measure
next.

## Built on Sarvam

| Sarvam product | What it does in Reachable |
|---|---|
| Saaras v4 | Hears the shopkeeper: realtime, code-mixed, language detected per call |
| Bulbul v4 | The agent's voice, with a delivery style that changes each turn |
| Sarvam 105B | Runs the call (`sarvam-105b-conversations`) and writes the search plan and summary (`sarvam-105b`) |
| Sarvam Prism | Turns each call into a verdict: has it / doesn't / never reached, with a probability; also checks every English line for missing facts |
| Mayura | English under every call line; summaries in Tamil, Telugu, Kannada, Bengali and Gujarati |
| Dictate | Speak the request instead of typing it (up to 15 s; the audio isn't stored) |
| Document AI | A photo of a product label becomes the search (Sarvam keeps the photo for 8 days) |

Dictate and Document AI run live once the agent is deployed; the saved searches in `/app` already show Mayura's
English lines.

Built and tested, being wired into calls: Token Factory (a backup model when 105B fails mid-call, and the
simulated shopkeepers), Content Studio (dubbing the demo film; a shop answering in its owner's own voice).
Planned: Voice Agents (a real phone call), Cowork (repeat searches on a schedule).

## Status

Day 2 (26 Dec 2026).

**Works now**
- **A real call, end to end:** the voice agent (LiveKit Agents + Sarvam) phones you in the browser on `/try`, says
  it's an AI first, asks for the item, reads the price back, records a referral with the number masked, and Sarvam
  Prism gives the verdict with a probability. Tested on LiveKit Cloud with the real models.
- **A search across shops,** against demo towns of simulated shopkeepers (real Saaras, 105B, Bulbul and
  Prism on both ends): it asks only what's missing (size, budget), plans, calls one shop at a time, follows
  referrals, keeps to the budget, and asks before going farther. Live run today from Narhe, Pune: a 750 W drill
  under ₹3,000; a referral, one shop over budget, the agent asked before going to Katraj, found at ₹2,650. 3 calls,
  2 min 4 s, ₹5.56.
- **8 languages tested in real calls:** Marathi, Hindi, English, Tamil, Telugu, Kannada, Bengali, Gujarati.
- **The web app,** live at https://reachable-bharat.vercel.app: the landing descends from India at night into
  the town; the workspace at `/app` (ask by typing, voice or photo → questions → plan → calls → asks before going
  farther → result) plays the saved searches with their real voices, and English under every line. English,
  Marathi, Hindi.
- **Tests:** the event contract (TypeScript and Python), the agent, and the web app, all offline.

**Next:** the agent deployed (setup ready in [docs/DEPLOY.md](docs/DEPLOY.md)) so `/try` and `/app` run live
from the site. Plan: [docs/PLAN.md](docs/PLAN.md).

## What was built when

This repo was started on 25 Dec 2026. All code here was written during the hackathon. The idea and the
lessons come from an earlier personal prototype of mine; that prototype's code is not in this repo.
[notes/LESSONS.md](notes/LESSONS.md) lists what was learned from it.

## Layout

```
apps/agent      Python voice agent (LiveKit Agents + Sarvam)
apps/web        Next.js app: start a search, watch calls live, replay past runs
packages/run    Shared run-event contract (TypeScript), the single source of truth for the UI
docs/           Product, architecture, Sarvam API notes, hackathon rules, plan
notes/          Decision log, lessons, daily notes
fixtures/runs   Recorded runs (.jsonl) for replay and tests
scripts/        Dev and check scripts
demo/           Demo video script, screenshots, before/after audio
```

## Setup

Coming on Day 2. You will need Python 3.12, Node 24, a Sarvam API key and a LiveKit Cloud project.
Copy `.env.example` to `.env` and fill it in. Never commit `.env`.

## Hackathon

Built for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon) (Dec 25–30, 2026),
track **Stop Procrastinating**.

## License

© 2026 Dnyanesh Nimbalkar. [PolyForm Noncommercial 1.0.0](LICENSE.md): free to read, run and change for non-commercial use.
For commercial use, contact the author: dnyaneshvn01@gmail.com
