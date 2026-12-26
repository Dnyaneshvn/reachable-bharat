# backend-09 · A real phone rings: Sarvam Voice Agents for outbound calls (spike first)

After backend-07. Today our calls happen in the browser (LiveKit). Reachable's promise is that a **real phone**
rings at the shop. Sarvam's hosted **Voice Agents** platform has telephony (rented numbers via Vobiz, or Exotel /
Twilio / Plivo) and an **Instant Outbound API** with a result webhook. Use it for that one job. Same rules: no
commits until the owner says, keys only from `.env`, no attribution.

## Step 1 · Spike (max 1 hour), then stop and report
Read docs.sarvam.ai (Voice Agents: deploy, phone numbers, Instant Outbound, webhooks, API tools, pricing) and the
owner's platform account (platform.sarvam.ai), and answer:
- Can this account place an outbound call today? Number rental, KYC or approval needed, how long it takes.
- Price per minute (listed from ₹3) and whether hackathon credits cover it.
- Can an agent on the platform call **our** backend mid-call (API tools) to get the item and report the answer,
  so the shop's reply still becomes our events (`turn`, `verdict`, `referral.captured`)?
- Languages and voices available there vs. our LiveKit agent.
Write the answers in `docs/SARVAM.md`. **Stop** and wait for the owner's go before step 2.

## Step 2 · If it's a go: "Call my phone" (owner and judges only)
- One new path, beside the browser call: `POST /api/phone` starts an Instant Outbound call from the Voice Agents
  agent to **a number on an allowlist** (`REACHABLE_PHONE_ALLOWLIST` in env: the owner's number, numbers judges
  give). Never any other number. Never a real shop.
- The platform agent uses the same opening (says it's an AI first), the same item and the same rules as ours, via
  API tools pointing at our API. The webhook result and tool calls become our events, so `/app` shows the call
  like any other.
- Store no phone numbers in runs or logs: masked only (`+91 98••• ••210`). No recordings.
- Caps: 5 phone calls a day, 2 minutes each.

## Proof
One real call to the owner's phone, saved as a fixture with the number masked; the cost; the time from request to
ring. Report in `notes/HANDOFF.md` and stop.
