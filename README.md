# Reachable

**Making the offline market reachable, in the languages India actually speaks.**

**Live:** https://reachable-bharat.vercel.app · recorded searches run now; live calls go up later today.

Reachable is a voice agent that phones local shops on your behalf. You type what you need, for example
*"openable mosquito net, double bed, near Phaltan"*. It calls
shops one by one in Marathi, Hindi or English (often all three in one sentence), finds out who has the item
and at what price, and asks shops that don't have it who else might. When the local search runs dry, it
stops and asks you before it widens the search to the next town.

Most small shops in tier-2 and tier-3 India have no website, no listing and no stock online. A phone call
is the only way to find out what they have. Reachable makes that call for you.

## Why now, and who pays

Voice AI in Indian languages only recently got good enough to hold a mixed Marathi–Hindi–English phone
call. That makes the offline market searchable for the first time. Buyers pay per search they would
otherwise spend an afternoon on; later, shops can pay to be found (they get leads they would never see
online).

## Built on Sarvam

| Sarvam product | What it does in Reachable |
|---|---|
| Saaras v4 | Hears the shopkeeper: realtime, code-mixed, language detected per call |
| Bulbul v4 | The agent's voice, with a delivery style that changes each turn |
| Sarvam 105B | Runs the call (`sarvam-105b-conversations`) and writes the search plan and summary (`sarvam-105b`) |
| Sarvam Prism | Turns each call into a verdict: has it / doesn't / never reached, with a probability |

Planned, not in the code yet: Mayura (summary in the buyer's language), Document AI (read a product label or old
bill), Dictate (describe the item by voice).

## Status

Day 2 (26 Dec 2026).

**Works now**
- **A real call, end to end:** the voice agent (LiveKit Agents + Sarvam) phones you in the browser on `/try`, says
  it's an AI first, asks for the item, reads the price back, records a referral with the number masked, and Sarvam
  Prism gives the verdict with a probability. Tested on LiveKit Cloud with the real models.
- **The web app:** landing page, recorded searches replayed on the real map of Phaltan, and the ledger, in English,
  Marathi and Hindi. Live at https://reachable-bharat.vercel.app (live calls go up once the agent is deployed).
- **Tests:** the event contract (TypeScript and Python), the agent, and the web app, all offline.

**Next:** the agent deployed so `/try` calls from the live site; a search across several shops with referrals and
the ask-before-going-farther step; a demo with simulated shops. Plan: [docs/PLAN.md](docs/PLAN.md).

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

## Rights

© 2026 Dnyanesh Nimbalkar. All rights reserved. The code is public so it can be read and judged; it is
not licensed for reuse.
