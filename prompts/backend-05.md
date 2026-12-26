# backend-05 · Make it deployable: Vercel + Supabase + an always-on agent

**Priority: first today.** Pause backend-03 (keyterm experiment) where it is and finish it after this. The goal is a
live link the judges can open and call from. Commits are allowed again (26 Dec): stage only your paths, small
commits, no attribution lines.

## Target
- **Vercel, one project:** the web app (`apps/web`) and the API as a Python function (FastAPI). The browser keeps
  talking only to our API; no keys in the browser.
- **Supabase (Postgres):** the single store for run events, so the API on Vercel and the agent elsewhere share them.
- **The agent** (`reachable-agent start`) on Fly.io or Railway: one small always-on machine, outbound only to
  LiveKit Cloud and Sarvam. Ship a `Dockerfile` and the provider's config; don't deploy it yourself.

## Work
1. **Storage.** A `run_events` table (run id, seq, type, at, json payload), unique on (run, seq), and a `runs` table
   (id, kind: demo / try, created_at, expires_at). The agent writes events there (still mirroring to the LiveKit
   data topic); the API reads replays and `/try` results from there. Recorded fixtures stay files, served as static.
   SQL migration in `apps/agent/supabase/` (or `supabase/` at the root if you need it; say which).
2. **Retention.** `/try` runs expire 24 h after creation. A scheduled delete (Supabase `pg_cron`, or a Vercel
   Schedule hitting a protected endpoint), plus a check on read. `docs/API.md` states exactly what is kept and for
   how long; tell the frontend the final wording for the privacy line.
3. **API on Vercel.** Make FastAPI run as a Vercel Python function (no local disk, no long-lived state). Rate limits
   that don't depend on memory (store counters in Supabase). Origins from `REACHABLE_WEB_ORIGINS`.
4. **Config.** Every setting from env; list them in `.env.example` and `docs/DEPLOY.md` (new): which go on Vercel,
   which on the agent machine, which are server-only. Supabase: the service-role key only on the server and agent,
   never `NEXT_PUBLIC_*`.
5. **Deploy guide** (`docs/DEPLOY.md`): the exact owner steps, in order: create Supabase project and run the
   migration; `vercel link` and set env; deploy; start the agent on Fly/Railway; smoke test. Keep it short.
6. **Smoke test script** (`scripts/smoke.py <base-url>`): health, a replay loads, `/api/try` returns a room token,
   and (optional flag) one scripted call end to end against the deployed API.

## Don't
- Don't deploy, create accounts or projects, or put keys anywhere: the owner does that from `docs/DEPLOY.md`.
- Don't change the event contract; storage is behind it.

## Report
In `notes/HANDOFF.md`: what runs where, the env list, test results (local, against a local Supabase or a test
project if the owner has given you one), and anything the frontend must change (API base URL, privacy line).
