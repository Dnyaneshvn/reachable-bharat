# Architecture

## Shape

```
 Buyer (web)                       Orchestrator (Python)                     Voice agent (Python)
 ───────────                       ─────────────────────                     ────────────────────
 voice / text / photo ──► intake: Dictate · Document AI · sarvam-105b ──► Brief
                                        │
                                        ▼
                          search loop: pick next shop, place call ──────►  LiveKit room
                                        ▲                                   Saaras v4  (hear)
                                        │                                   105B-conversations (think, tools)
                          verdict: Prism on transcript ◄──── call ends ───  Bulbul v4  (speak, tone per turn)
                                        │
                          referrals → new leads; radius gate → proposal to buyer
                                        │
                          summary: sarvam-105b → Mayura (buyer's language) → Bulbul (read aloud)

 Every step above emits a RunEvent → LiveKit data channel (live) or .jsonl (replay) → web UI folds them.
```

## Components

### `packages/run`: the run-event contract (TypeScript, shared)
- `RunEvent` union: `brief.set`, `lead.added`, `call.started`, `call.turn`, `call.ended`,
  `verdict.set`, `referral.captured`, `proposal.raised`, `proposal.answered`, `summary.ready`, …
- `reduce(state, event)`: pure, idempotent; replaying a `.jsonl` gives the same state as the live run.
- Events are deltas. Nothing derived (distance, counts, ranking, stage) is ever an event.
- Mirrored in Python (`apps/agent/reachable/events.py`) and kept in sync by a shared JSON schema and a
  fixture test.

### `apps/agent`: voice agent and orchestrator (Python 3.12, uv)
- **LiveKit Agents ≥ 1.9 with the Sarvam plugin** (`livekit-agents[sarvam]`):
  - STT: `sarvam.STTRealtime(model="saaras:v4", mode="codemix", language="auto")`
  - LLM: `sarvam.LLM(model="sarvam-105b-conversations")`: no reasoning step, so lower latency
  - TTS: `sarvam.TTS(model="bulbul:v4-flash", speaker=<persona>)`, wrapped in our language router and
    tone layer
  - Turn detection from STT (`turn_detection="stt"`), as the Sarvam LiveKit guide recommends. To verify.
- **Call tools** the LLM can use: `record_availability`, `record_price`, `record_referral`,
  `confirm_number_readback`, `end_call`.
- **Tone layer** (`reachable/tone/`): picks a delivery style before each reply; see `TONE.md`.
- **Language router**: picks the Bulbul language per sentence from its script plus what Saaras detected.
- **Orchestrator** (`reachable/search/`): brief → leads → call queue → verdicts → referrals → gate →
  summary. Plain asyncio; state is the event log.
- **Telephony** (stretch): LiveKit SIP with an Indian provider for real calls. Browser rooms come first.

### `apps/web`: Next.js (App Router) on Vercel
- `/`: start a search (voice, text or photo).
- `/run/[id]`: live view: map of shops, call cards with transcripts, verdict chips, proposal dialog.
- `/try`: **you play the shopkeeper**. The agent calls *you* in the browser (LiveKit room). This is the
  public live link anyone can use.
- `/replay/[id]`: recorded runs from `fixtures/runs`, no keys needed.
- Map: OpenStreetMap vector data baked at build time for the demo area (no tile keys).

## Data flow in one call
1. Orchestrator emits `call.started` and creates a LiveKit room. The agent joins with the brief.
2. The agent speaks first: an AI disclosure plus the ask.
3. Each shopkeeper turn → Saaras final transcript → tone decision → LLM (with a one-turn hint) → tools
   and/or reply → language router → Bulbul.
4. On hang-up: transcript → **Prism** questions (`has_item` yes/no, `reached` yes/no, `price_confidence`
   score) → `verdict.set`. Referrals from tools → `referral.captured` → `lead.added`.

## Key decisions (details in `notes/LOG.md`)
- **LiveKit over Sarvam Voice Agents.** We need per-turn tone control and our own tools and events. Sarvam
  Voice Agents stays an option if time allows.
- **Prism for verdicts, not the chat model.** We need a calibrated probability, not prose.
- **Replay is first-class.** Demos must survive bad Wi-Fi, and judges may open the link once.

## Environment
See `.env.example`. Keys: `SARVAM_API_KEY`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`.
