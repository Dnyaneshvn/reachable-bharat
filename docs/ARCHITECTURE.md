# Architecture

## Shape

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="readme/architecture-dark.svg">
  <img alt="Next.js on Vercel calls FastAPI, which stores state in Supabase and coordinates LiveKit or Sarvam Voice Agents. The diagram names the Sarvam products for intake, calls, results, scheduling, and film dubbing." src="readme/architecture-light.svg" width="100%">
</picture>

- **Intake.** The browser sends speech or a label photo to FastAPI. **Dictate** and **Document AI** extract text, and **Sarvam 105B** helps turn the request into a brief.
- **Demo and browser calls.** FastAPI opens a LiveKit room. **Saaras v4** transcribes speech, **105B Conversations** chooses what to ask and invokes the call tools, and **Bulbul v4 Flash** speaks the reply. **Token Factory** supplies a backup model on failure or a stalled reply.
- **Real phone calls.** With an invite and the buyer’s consent, FastAPI starts the selected calls through **Voice Agents**. Its tools report stock, price, and referrals. The webhook delivers final status and transcript. The own-phone test uses the same path with one destination.
- **Results.** **Sarvam Prism** evaluates transcript evidence and **Mayura** translates call turns or summaries. The demo workspace folds `RunEvent` messages from LiveKit or a saved `.jsonl` file. The real-call page reads private search status from FastAPI.
- **Scheduling and media.** **Cowork** automates a repeat search through a separate service credential. That path is tested offline. **Content Studio** dubbed shopkeeper turns for the demo films.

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
- **Phone search** (`reachable/requests/`). Resolves shop candidates, checks access and consent, and queues one Voice Agents dial at a time. It pauses for a decision before widening. Verified web leads can supplement map results when web discovery is enabled.

### `apps/web`: Next.js (App Router) on Vercel
- `/` introduces the product through recorded searches.
- `/app` accepts requests and shows the demo workspace or the real-shop preview according to invite access.
- `/try` lets the visitor play the shopkeeper in a LiveKit browser call.
- `/real-search/[id]` shows private phone-search status, widening proposals, and results. Connected own-phone tests can play the Sarvam recording when available.
- `/replay/[id]` plays a saved run from `fixtures/runs` without keys.
- `/judges` shows the real Bengaluru search, recorded Pune demo, own-phone test, and product map.
- OpenStreetMap supplies map data. Online leads with unknown coordinates appear in the map widget without a marker or distance.

## Data flow in a LiveKit call
1. Orchestrator emits `call.started` and creates a LiveKit room. The agent joins with the brief.
2. The agent speaks first: an AI disclosure plus the ask.
3. Each shopkeeper turn → Saaras final transcript → tone decision → LLM (with a one-turn hint) → tools
   and/or reply → language router → Bulbul.
4. On hang-up: transcript → **Prism** questions (`has_item` yes/no, `reached` yes/no, `price_confidence`
   score) → `verdict.set`. Referrals from tools → `referral.captured` → `lead.added`.

## Key decisions (details in `notes/LOG.md`)
- **Two call paths.** LiveKit gives demo and browser calls per-turn tone control and event streaming. Voice Agents handles real Indian phone dialing and reports outcomes to the backend.
- **Prism checks verdicts.** The verdict records the strength of the evidence behind the answer.
- **Replay is first-class.** Demos must survive bad Wi-Fi, and judges may open the link once.

## Environment
See [`.env.example`](../.env.example) for the Sarvam and LiveKit settings and the [deployment guide](DEPLOY.md#calls-to-a-real-phone-sarvam-voice-agents) for the phone path.
