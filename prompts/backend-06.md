# backend-06 · A real search across several shops, against a demo town of simulated shopkeepers

After backend-05 (deploy setup). Same rules: stage only your paths, small commits **only when the owner says**,
no attribution lines. Read `docs/CONTRACT.md`, `docs/PRODUCT.md` (search loop, consent, ethics) first.

## Why
Visitors and judges can't let the agent dial real numbers. So the workspace runs **the real agent** (real Saaras,
Bulbul, 105B, Prism) against a **demo town**: shopkeepers that are simulated, each with its own stock, prices,
habits and voice. Everything about the search is real except who answers.

## 1. The search loop (`apps/agent/search/`)
- Input: item (free text), place, buyer's language, optional limits (max price, needed by, max distance).
- **Plan** with `sarvam-105b`: normalise the item (names in mr/hi/en), pick and order shops from the town's list
  (nearest, most likely to stock it). Emit `brief.set` and `lead.added` for each.
- **Call** shops one at a time (one live call at a time keeps it followable), each through the existing call agent.
- **Referrals** become new leads (`referral.captured` → `lead.added`), called next if in range.
- **Stop** when a shop has it within limits (`run.ended: found`), or the local list is done.
- **Consent gate:** before any shop beyond the current radius, emit `proposal.raised` ("Search 10 km farther,
  about 6 calls?") and wait for `proposal.answered` from the buyer. Declined → `run.ended: declined`.
- **Summary** with `summary.ready`. Never reached stays "never reached", not "no".
- No contract changes unless needed; if you must, update TS, Python, schema and `docs/CONTRACT.md` together.

## 2. The demo town (`apps/agent/demo_town/`)
- One town to start: **Phaltan**, 8–10 shops on real roads (reuse the invented names already in the fixtures),
  plus 3 in Baramati for the consent step. Each shop is a YAML file: name (mr/en), place, category, stock with
  prices and sizes, language (mr / hi / code-mixed), temperament (helpful, busy, curt), habits (refers to X for Y,
  doesn't pick up 30% of the time, asks "who is this?").
- **A shopkeeper bot** joins the LiveKit room as the "shop" participant: Saaras hears the agent, `sarvam-105b`
  answers in character **from its YAML only** (it must not invent stock), Bulbul speaks with that shop's own
  voice, with a light phone-line filter. It never claims to be human if asked.
- **Take over a shop:** the API can hand one shop's call to the visitor's microphone instead of the bot (as
  `/try` does today).

## 3. API
- `POST /api/search` → run id + room token (anonymous). `POST /api/search/{id}/answer` for the consent gate.
  `POST /api/search/{id}/take` to take over the next or current shop call.
- Runs and events in Supabase (backend-05). Demo runs expire after 24 h, like `/try`.
- **Limits:** 3 searches per visitor per day, a daily global cap (env, default 100), max 8 calls per search, max
  90 s per call. At the cap, the API says so and the UI offers a recorded run.

## 4. Tests and proof
- Offline tests with scripted bots: found on first shop; no + referral → found; nobody answers → exhausted; consent
  declined; price over the limit → keep going.
- Three real runs against the demo town saved as fixtures: `demo-found`, `demo-referral`, `demo-widen`, with
  `synthetic_shopkeeper: true` on `run.started`.
- Cost per demo search measured (both sides) and added to `docs/SARVAM.md` and `docs/BUSINESS.md`.

Report in `notes/HANDOFF.md` and stop.
