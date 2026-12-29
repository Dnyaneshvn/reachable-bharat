# Deploying

For the owner. Three places: **Vercel** (the web app and the API, one address), **Supabase** (runs and limits) and **LiveKit Cloud** (the agent).
Do the steps in order, and test on a preview first (step 4). Live since 27 Dec 2026: Supabase and the agent in Mumbai.

| Runs on | What | Needs |
|---|---|---|
| Vercel | `apps/web`, and `apps/agent` as a Python function under `/api` (`vercel.json`) | All variables below |
| Supabase | Nine migrations in `apps/agent/supabase/migrations/` | — |
| LiveKit Cloud | `reachable-agent start` (`apps/agent/Dockerfile`, `livekit.toml`) | `SARVAM_API_KEY`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY` |

## Variables

| Variable | Vercel | Fly | |
|---|---|---|---|
| `SARVAM_API_KEY` | yes | yes | server only |
| `LIVEKIT_URL` | yes | yes | `wss://….livekit.cloud`, the same project in both |
| `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | yes | yes | server only |
| `SUPABASE_URL` | yes | yes | `https://….supabase.co` |
| `SUPABASE_SECRET_KEY` | yes | yes | server only. The `sb_secret_…` key: it can read and write everything. |
| `NEXT_PUBLIC_API_URL` | yes | no | **Public.** The site's own address, e.g. `https://reachable-bharat.vercel.app` |
| `REACHABLE_VISITOR_SEARCHES`, `REACHABLE_DAILY_SEARCHES`, `REACHABLE_DAILY_TRIES` | if not 2, 15, 30 | no | How many live searches and `/try` calls a day |
| `REACHABLE_DAILY_DICTATIONS`, `REACHABLE_DAILY_PHOTOS` | if not 60, 30 | no | How many spoken requests and photos a day, for everybody together |
| `NEXT_PUBLIC_MAP_LOOK` | if not `clean` | no | The map's glow: `clean`, `medium` or `today`. Change it in Vercel as **Config**, then redeploy: it is written into the page at build time. |

**Never give a key a name that starts with `NEXT_PUBLIC_`:** those end up in the page. The model names in `.env.example` have defaults, so
set them only to change them, and then in both places. `REACHABLE_WEB_ORIGINS` isn't needed: the web app and the API share an address.

## 1. Supabase
1. Create a project in **Mumbai (ap-south-1)**.
2. SQL Editor: run `20261226120000_runs.sql`, `20261226120100_retention.sql`, `20261226150000_run_calls.sql`, `20261226190000_speak_and_photo.sql`, `20261227120000_areas.sql`, `20261228120000_call_requests.sql`, `20261228180000_invites_and_stops.sql`, `20261228210000_real_searches.sql` and `20261228220000_access_requests.sql`, in that order,
   each once. If some are in already, run only the rest. Without the third, searches work but their sound isn't kept. Without the fourth, `/api/dictate` and `/api/photo` don't work.
   Without the fifth, `/api/places` and `/api/area` fail: their limits count `place` and `area`, which the fourth doesn't allow.
   Run migration 7 before deploying the invite API. All real calls use its stop and dial tables.
   Migration 8 adds the private search queue and raises the invite ceiling to 30. Run migration 9 after it for access requests and atomic decisions.
   Without the sixth, `/api/requests` fails (no `call_requests` table, and the limit kind `request`).
3. Check that runs get deleted: `select jobname, schedule, active from cron.job;` shows `forget-old-runs`.
4. Settings → API Keys: copy the **secret** key (`sb_secret_…`). The project URL is under **Connect**.

## 2. The agent, on LiveKit Cloud
Use the same LiveKit project as Vercel's `LIVEKIT_` variables.
```sh
brew install livekit-cli && lk cloud auth          # choose that project
cd apps/agent
# .env.livekit, ignored by Git: SARVAM_API_KEY, SUPABASE_URL and SUPABASE_SECRET_KEY. LiveKit adds its own keys.
lk agent create --region ap-south --secrets-file .env.livekit .    # once: Mumbai, writes livekit.toml
lk agent deploy .                                                  # every later version
lk agent status                                                    # and lk agent logs
```
To change a secret: `lk agent update-secrets --secrets-file .env.livekit` (the agent restarts).
**Never run `reachable-agent` on your own computer against this project,** or it takes some of the calls. For local work, point `.env` at a local LiveKit server.
Deploy when nobody is searching: a call in progress gets up to five minutes to finish.

## 3. Vercel settings
In the existing project `reachable-bharat`:
1. **Environment Variables:** add the ones above, for Production and Preview.
2. **Build and Deployment → Root Directory:** change `apps/web` to the root of the repo (empty). Until you do, `vercel.json` is ignored and the
   site goes on as it is, without an API. This replaces the Root Directory step in `apps/web/DEPLOY.md`.

`vercel.json` uses Vercel Services, which is in beta.

## 4. Deploy, first as a preview
```sh
npm i -g vercel && vercel link           # at the root of the repo; pick the existing project
vercel                                   # a preview, with its own address
```
Open the preview's `/api/health`: it should say `"ok": true`. The preview's pages call the address in `NEXT_PUBLIC_API_URL`, so test
`/try` and `/app` in production. Then `vercel --prod`, or push to `main`.

If something is wrong: **Deployments** → the last good one → **Instant Rollback**, and set Root Directory back to `apps/web`.

## 5. Smoke test
```sh
uv run --project apps/agent scripts/smoke.py https://reachable-bharat.vercel.app          # free
uv run --project apps/agent scripts/smoke.py https://reachable-bharat.vercel.app --call   # one real call, about ₹3
```

| It says | Look at |
|---|---|
| `500` from everything | `SUPABASE_URL` or `SUPABASE_SECRET_KEY` is missing on Vercel. The API won't start without them. |
| `health` … `store: false` | `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, and whether the first migration ran |
| `health` … `livekit: false` | The three `LIVEKIT_` variables on Vercel |
| `no event within 30 s` | `lk agent logs`. The agent is down, or has another Supabase or LiveKit project than Vercel. |
| `429` | The limits. Each smoke test uses one of the day's `/try` calls; five in ten minutes is the most from one address. |

## Costs and limits
- **To spend less, or stop:** set `REACHABLE_DAILY_SEARCHES` and `REACHABLE_DAILY_TRIES` on Vercel (0 stops them) and redeploy. Recordings go on working.
- At 15 searches and 30 `/try` calls the worst day is about ₹550; see `docs/BUSINESS.md` for a normal one.
- LiveKit Cloud's free Build plan has 1,000 agent session minutes a month and five sessions at once. The agent sleeps when idle, so the
  first search after a quiet spell can wait 10–20 s. One agent takes four runs at once (`REACHABLE_RUNS_AT_ONCE`); the next visitor is told
  that no agent is free.
- Supabase pauses free projects with little activity over 7 days, and emails about a week before. Watch for that mail until judging ends, or
  use a paid plan.

## Calls to a real phone (Sarvam Voice Agents)
Off unless `REACHABLE_REAL_CALLS=on`. Variables, all in `.env` or Vercel, never in the repo:

| Variable | Where it comes from |
|---|---|
| `REACHABLE_REAL_CALLS` | `on` to allow calls. Anything else, or nothing, stops them, and tells a call in progress to end. |
| `REACHABLE_PHONE_ALLOWLIST` | Comma-separated owner test phones for direct calls. Shop requests use server-side OpenStreetMap numbers. |
| `REACHABLE_PHONE_SECRET` | 24 or more random characters: `python3 -c "import secrets; print(secrets.token_urlsafe(32))"`. Goes into the agent's tools. |
| `REACHABLE_PHONE_OWNER_KEY` | Another 24 or more, made the same way and different from the secret. Use `Authorization: Bearer …` for owner endpoints and direct test calls. Existing invites work independently. |
| `REACHABLE_VOICE_AGENTS_KEY` | Voice Agents → Settings → API Key (sent as `X-API-Key`) |
| `REACHABLE_VOICE_AGENTS_ORG`, `_WORKSPACE` | The IDs in the outbound URL, from the dashboard |
| `REACHABLE_VOICE_AGENTS_APP`, `_APP_VERSION` | The agent below, and its published version |
| `REACHABLE_VOICE_AGENTS_CONNECTION`, `_FROM` | The phone connection and its number, `+91…`, as in Phone numbers: ours is rented from Sarvam (KYC done 27 Dec 2026). Kept in `.env`, not here. |
| `REACHABLE_PUBLIC_URL` | Where Voice Agents reaches our API, `https://…`. Not `127.0.0.1`. `scripts/cowork_setup.py` takes its host from it too, and stops if it isn't `https://` plus a host and nothing after it. |
| `REACHABLE_PHONE_CALLS_PER_DAY` | Set `REACHABLE_PHONE_CALLS_PER_DAY=50` for the shared IST daily cap. Default is 3. A whole number from 1 to 50; anything else keeps 3. |
| `REACHABLE_TESTER_PER_DAY`, `REACHABLE_REVIEWERS_PER_DAY` | Access approvals default to 5 for tester (person) and 21 for real_search (reviewers). Optional overrides accept 1–30. Existing invites keep their original limits. |
| `REACHABLE_REAL_SEARCH_CALLS` | Set `REACHABLE_REAL_SEARCH_CALLS=7` (default 7, range 1–10). Migration 8 raises the invite limit to 30. Set the reviewers link to 21 for three full searches. |
| `REACHABLE_SELF_CALL_ANYTIME_UNTIL` | Optional ISO 8601 timestamp with a timezone. Until then, invited and consented own-phone tests can run outside shop hours. Real-shop hours and all call limits still apply to their respective paths. An empty or invalid value preserves the usual hours. |
| `REACHABLE_PHONE_CALL_SECONDS` | Optional, default `120`: after this, every tool tells the agent to end the call. 1 to 600; anything else keeps 120. Set the agent's max call length in the dashboard to match: only Voice Agents can hang up. |

**Two things only the dashboard can do:**
- **The 2 minutes.** Only Voice Agents can hang up, so set the agent's max call length to 2 minutes. Our side
  can only tell the agent: after 120 s and 30 s of ringing, every tool answers "end the call now", and a longer
  call is logged by the webhook.
- **Recording.** The docs (read 27 Dec 2026) say every connected call is recorded, as one stereo WAV, and give
  no switch to turn it off. Recordings are in Monitor → Call Logs; public links are off by default. Shop calls announce recording in the opening. Tell test callers before a test call.

**The agent, in the Voice Agents dashboard:**
1. Max call length **2 minutes**. Starting language from the call (`initial_language_name` is sent with each).
2. The first line: our API sends the AI disclosure as `app_overrides.initial_bot_message` with every call, in
   the call's language, so it replaces the welcome message whatever that says. Before that, two calls on 28 Dec
   2026 opened with the default greeting.
3. Instructions: **agent v5**, exactly as committed (28 Dec 2026; `REACHABLE_VOICE_AGENTS_APP_VERSION=5` in
   `.env` and on Vercel). One line, so it can be copied as it is:
   ```text
   You are Reachable's AI assistant, phoning a shop for a customer. The call has already opened with the intro, which says you are an AI: never say it again. Never say you are the customer. Speak only in the language named in the variable language, in short, simple sentences. Ask if they have the item named in the variable item. If they have it, ask the price, say the price back once and ask if it is right, then call tool:save_verdict with what they said. If they don't have it, ask once whether another shop might have it. If they name one and say where, say the place back once as a question ("कात्रज, बरोबर?") and wait for their answer; then call tool:save_referral with the shop's name in name and the place as they confirmed it in place_hint. If they correct the place after, call tool:save_referral again with the right place. Never ask for any phone number. Don't bargain. When a tool replies, do what it says: thank them, say goodbye and end the call. In Marathi say बरं or ठीक आहे, never अच्छा. You are a woman: always use feminine first-person forms, for example Marathi बोलतेय, विचारते and Hindi बोल रही हूँ, पूछ रही हूँ. Keep the whole call under two minutes.
   ```
   **A tool name can't be followed directly by a full stop:** the editor reads "save_verdict." as the tool's
   name. Hence "tool:save_verdict with what they said".
4. Three HTTPS tools, all `POST`, header `X-Reachable-Secret` = the secret, timeout 10 s:
   - Add `stop_calls` → `{REACHABLE_PUBLIC_URL}/api/phone/stop`, body `{"run_id": "{{run_id}}"}`,
     response template `@say`. Append this instruction to v5 before publishing a new version.
     “If they ask never to be called again, immediately call tool:stop_calls with run_id, follow its
     reply in their language and end the call.” Set `REACHABLE_VOICE_AGENTS_APP_VERSION` to the published version.
   - `save_verdict` → `{REACHABLE_PUBLIC_URL}/api/phone/verdict`, body `{"run_id": "{{run_id}}", "has_item":
     …, "price_inr": …}`. Response template: `@say`. Only a hint: the verdict is judged from the
     transcript the webhook brings.
   - `save_referral` → `/api/phone/referral`, body `{"run_id": "{{run_id}}", "name": …, "place_hint": …}`.
     Response template: `@say` too. A tool's reply reaches the model only through its template (Voice
     Agents docs, read 28 Dec 2026). The reply says to thank them, say goodbye and end the call, and
     not to say the shop back. On call 3 the agent asked "…शिंदे हार्डवेअरमध्ये मिळेल का?" instead.
5. **Voice: Ishita** (since v3, 28 Dec 2026). The instructions ask for feminine first-person forms, as our
   fixed lines already use ("मी रीचेबलची AI असिस्टंट बोलतेय"), so the agent's own sentences match them. v4 sends
   `@say` from both tools; v5 adds the place said back (step 3).

The webhook needs no setting: each call names `/api/phone/ended` and carries its own token.

Keep `REACHABLE_REAL_CALLS=off` until migration 9 and the new agent version are ready. This switch
stops both shop and test calls. An empty allowlist only disables direct test calls.
