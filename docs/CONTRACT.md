# Run-event contract (v1)

The single agreement between the agent (Python) and the web app (TypeScript). The agent emits events;
the web folds them into what it shows. If it isn't in an event, the UI doesn't know it.

Owner: backend. Changes: propose in `notes/HANDOFF.md`, the supervisor approves, the backend updates
`packages/run`, the Python mirror and the fixtures in the same commit, and bumps `v` if it breaks
anything.

## Rules
1. **Events are facts that happened**, in past tense, never snapshots.
2. **Nothing derived is emitted.** No counts, stages, rankings or "progress %". The reducer and selectors
   compute those. (Road distance is a fact we look up once, so it travels on `lead.added`.)
3. **Order by `seq`.** The reducer ignores an event whose `seq` it has already applied (idempotent), so
   replays and reconnects are safe.
4. **No real phone numbers in events.** Use `phone_masked` (`+91 98••• ••210`). The real number lives
   only in the agent's private store.
5. Text is stored in the language it was spoken in. `gloss_en`, `item_en` and `message_en` are optional
   English lines for the UI. `verdict.set.note` is English.
6. **Masking happens before emitting.** In a live call the agent reads the real number back to the shop;
   the `call.turn` text that leaves the agent has it masked.
7. `ranked`: has it, then `unknown` (never reached, may still have it), then `no`.

## Envelope (every event)
```ts
{ v: 1, run: string, seq: number, at: string /* ISO 8601, UTC */, type: string, ...payload }
```

## Events
| `type` | Payload | Notes |
|---|---|---|
| `run.started` | `buyer_lang: Lang`, `origin: Place`, `synthetic_shopkeeper?: boolean`, `started_by?: "cowork"` | first event of every run. `synthetic_shopkeeper: true`: the shops are simulated (the demo town), and the UI must say so. `started_by: "cowork"`: a repeat search our scheduled agent started (`docs/COWORK.md`), labelled "Repeat search · Cowork"; nobody watches it, so it has no questions and declines every proposal |
| `brief.question` | `question_id`, `about: "size" \| "budget" \| "needed_by"`, `text: string`, `text_en?: string`, `options: { id, label, label_en? }[]` (2 to 4) | before the plan, one at a time, at most 3, often none. `text` and `label` are in `buyer_lang`. The run waits for the answer |
| `brief.answer` | `question_id`, `answer: string \| null`, `option_id?: string` | what they chose or typed; `option_id` is left out if they typed it. `null`: they pressed "Search anyway", and no more questions come |
| `brief.set` | `item: string`, `item_en?: string`, `must_have: string[]`, `budget_inr?: number`, `needed_by?: "today" \| "tomorrow" \| "week"`, `area: Place & { radius_km: number }`, `source: "text" \| "voice" \| "photo"` | after the questions, with the answers in it: a size in `item`, the rest as limits. `must_have` also has `needed_by` as a phrase in the language of the calls. May be sent again if the buyer edits it |
| `lead.added` | `lead_id`, `shop: Shop`, `source: "buyer" \| "map" \| "referral"`, `referred_by?: lead_id`, `road_km?: number`, `road_estimate?: boolean` | `road_estimate: true`: `road_km` is the straight line × 1.3, not a route, so show "about 3.2 km". Only around a place chosen anywhere in India (`/api/area`) |
| `call.started` | `call_id`, `lead_id`, `attempt: number` | |
| `call.status` | `call_id`, `status: "dialing" \| "ringing" \| "connected" \| "no_answer" \| "busy" \| "failed"` | |
| `call.turn` | `call_id`, `turn_id`, `speaker: "agent" \| "shop"`, `text`, `lang: Lang`, `gloss_en?`, `final: boolean`, `backup?: {model, reason: "error" \| "slow", wait_s}` | partials (`final: false`) may be replaced by the final with the same `turn_id`. **The final may come again with `gloss_en`**, about a second later, everything else unchanged; some turns never get English. **A shop turn's final may also come again with another `lang`**, when Sarvam's language identification (about 0.6 s) decides what the words didn't. `backup`: on an agent turn Token Factory's open model wrote because 105B failed or was slow to start |
| `tone.applied` | `call_id`, `turn_id`, `style: "repair" \| "brisk" \| "calm_exit" \| "grateful"`, `reason: string` | only when not neutral; `reason` is short, shown in the UI |
| `call.ended` | `call_id`, `duration_s: number`, `reached: boolean` | |
| `verdict.set` | `lead_id`, `call_id`, `has_item: "yes" \| "no" \| "unknown"`, `p_yes: number \| null`, `price_inr?: number`, `note?: string` | `p_yes` from Sarvam Prism; `unknown` when not reached, or when they never said whether they have it. **`yes` without `price_inr` is shown as "Has it, price not confirmed"**, never as no price and never with a guess |
| `verdict.hint` | `lead_id`, `call_id`, `has_item: "yes" \| "no" \| "unknown"`, `price_inr?: number` | Calls to a phone only (Voice Agents): what the agent said it heard, during the call. **Not a verdict**: the `verdict.set` when the call ends is judged from the transcript and may differ. The reducer leaves it in `events` only |
| `referral.captured` | `call_id`, `from_lead_id`, `name: string`, `place_hint?: string`, `phone_masked?: string` | normally followed by a `lead.added` with `source: "referral"` |
| `proposal.raised` | `proposal_id`, `kind: "widen_area" \| "change_item" \| "over_budget" \| "call_referral"`, `message: string`, `message_en?: string`, `to_area?: Place & { radius_km }`, `new_leads?: number`, `lead_id?`, `place?: Place`, `heard?: string`, `candidates?: Place[]` | the run is paused until answered. `call_referral` (calls to a phone): ring the shop a shopkeeper sent us to? `place` is where we think it is (`approx`, or `unlocated`), `heard` the words as speech recognition wrote them, `candidates` the nearby places to correct it to. Ask "Katraj (heard as 'कॅटरज')?"; the answer may carry the chosen `place` |
| `proposal.answered` | `proposal_id`, `accepted: boolean`, `automatic?: boolean`, `place?: Place` | `automatic: true`: declined by the rule for a run nobody watches, not by a person. Only in a run with `started_by` |
| `summary.ready` | `lang: Lang`, `text: string`, `text_en: string`, `audio_url?: string`, `picks: { lead_id, price_inr?, road_km? }[]` | |
| `run.ended` | `reason: "found" \| "exhausted" \| "declined" \| "stopped"` | last event. `exhausted`: every lead tried, no widening possible. `declined`: the buyer said no to a proposal. |

```ts
type Lang = "hi-IN" | "mr-IN" | "en-IN" | "bn-IN" | "gu-IN" | "kn-IN" | "ml-IN" | "od-IN" | "pa-IN" | "ta-IN" | "te-IN"
type Place = { name: string, lat: number, lng: number, approx?: boolean, unlocated?: boolean }
// approx: only roughly known (a landmark or neighbourhood a shopkeeper named). Draw it softer.
// unlocated: nobody knows where it is; lat/lng hold the run's area only because they're required.
//   Show the shop on the list, never on the map. (Both added 28 Dec 2026.)
type Shop  = { id: string, name: string, name_local?: string /* in the shop's own script */, kind?: string,
               place: Place, phone_masked?: string }
```

## Derived (selectors, never events)
- `stage(state)`: `"briefing" | "searching" | "calling" | "paused" | "summarising" | "done"`.
  **`paused` wins over everything** while a proposal is open, so the UI can never show activity during a
  pause.
- `openQuestion(state)`: the question waiting for an answer. The stage stays `briefing` until `brief.set`.
- `activeCall(state)`, `leads(state)` with their latest verdict, `coverage(state)` (reached / tried /
  total), `ranked(state)` (has it first, then by `p_yes`, then by `road_km`).
- A shop's state for the map: `unreached | dialing | connected | yes | no | unknown`.

## Transport
- **Live:** LiveKit data messages on topic `run-events`, one JSON event per message. Late joiners fetch
  `GET /api/runs/:id/events` and then continue live, dropping duplicates by `seq`.
- **Replay:** `fixtures/runs/<name>.jsonl`, one event per line. The player re-times by `at`, with a speed
  control.
