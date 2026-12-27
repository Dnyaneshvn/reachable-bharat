# Deploying

For the owner. Three places: **Vercel** (the web app and the API, one address), **Supabase** (runs and limits) and **LiveKit Cloud** (the agent).
Do the steps in order, and test on a preview first (step 4). Live since 27 Dec 2026: Supabase and the agent in Mumbai.

| Runs on | What | Needs |
|---|---|---|
| Vercel | `apps/web`, and `apps/agent` as a Python function under `/api` (`vercel.json`) | All variables below |
| Supabase | Four migrations in `apps/agent/supabase/migrations/` | — |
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

**Never give a key a name that starts with `NEXT_PUBLIC_`:** those end up in the page. The model names in `.env.example` have defaults, so
set them only to change them, and then in both places. `REACHABLE_WEB_ORIGINS` isn't needed: the web app and the API share an address.

## 1. Supabase
1. Create a project in **Mumbai (ap-south-1)**.
2. SQL Editor: run `20261226120000_runs.sql`, `20261226120100_retention.sql`, `20261226150000_run_calls.sql` and `20261226190000_speak_and_photo.sql`, in that order,
   each once. If some are in already, run only the rest. Without the third, searches work but their sound isn't kept. Without the fourth, `/api/dictate` and `/api/photo` don't work.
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
