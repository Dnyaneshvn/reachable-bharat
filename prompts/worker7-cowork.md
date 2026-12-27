# Worker 7: repeat searches with Sarvam Cowork (Managed Agents)

Worker 5 read the docs and wrote `docs/COWORK.md`, which you should read first. Nothing was built. Its first blocker is gone:
the API is live at `https://reachable-bharat.vercel.app/api` (`/api/health` returns JSON). Build the rest.

## What it does
A buyer's search can repeat on a schedule ("every Monday at 9"). Each time, a Sarvam Managed Agent starts the same search
through our API, waits for the result, and writes a short report in the buyer's language: who has it, the price, and what
changed since last time.

## Rules for a run nobody watches
- It reuses the original search's brief, with the questions already answered. It never asks new ones.
- It **never** goes farther or over budget on its own: it declines every proposal. If it declined one, the report says so:
  "Not found within ₹3,000 near Narhe. Katraj has it for ₹2,650. Search there?"
- Demo shops only, as for every search on the site.

## Build
1. **Backend, its own key and limit** (`apps/agent/reachable/api/`):
   - **Key:** a service key, `REACHABLE_SERVICE_KEY` in `.env`, sent as a bearer token. With it, a search counts against its own
     visitor id and limit (`REACHABLE_SERVICE_SEARCHES`, default 5 a day), not the caller's IP address.
   - **Unchanged:** the daily cap for the whole site still applies. Without the key, everything works as today.
   - **Proposals:** a search started with the key declines every proposal automatically, and records that it did, as an event.
   - Keep this in its own small module. The backend worker is editing `api/` for Voice Agents, so touch shared files as little
     as you can, and note every shared file you change in `notes/HANDOFF.md`.
2. **The agent on Sarvam:** create it through the Managed Agents API with `SARVAM_API_KEY` from `.env`:
   - **Instructions:** a fixed prompt for the job above.
   - **Model:** `sarvam-105b`.
   - **Access to our API:** a Custom API for our host, with the service key as its secret, and the sandbox on.
   - **The run:** it starts the search, waits on `/api/runs/{id}/events` until `run.ended` (at most 5 minutes), then writes the report.
   Keep the setup as a script, `scripts/cowork_setup.py`, so it can be run again. It must never print a key.
3. **Schedule:** one cron, `0 9 * * 1`, `Asia/Kolkata`, `overlapPolicy: skip`, `maxRuntimeSec: 600`.
4. **Show it on the site:** the run it starts is a normal run, so it opens like any other. Mark it "Repeat search · Cowork" in
   the run's events, so the site can label it later. No frontend change now.

## Test
- Unit tests for the key: its own limit, the daily cap, proposals declined and recorded, and no key meaning no change.
- **Live, once:** create the agent and the schedule, then run it now with `POST /v1/crons/{id}/trigger`, on the Pune drill
  search. That is one search, about ₹6. **Ask me before you create anything on Sarvam, and before the trigger.**
- The service key has to be in Vercel too, as a Secret. Tell me its name when you're ready; the owner adds it. Never paste it.

## Then
- `docs/COWORK.md`: what was built, the agent's id (not a secret), and what the test run cost and returned.
- README's Cowork row changes from "Next" only when the live test has passed.
- Don't commit. Report what you built, file by file, and the live run's report text.
