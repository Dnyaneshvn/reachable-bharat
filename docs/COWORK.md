# Sarvam Cowork for repeat searches

Step 1 findings, read on 26 Dec 2026. Nothing here has been run yet: no agent was created and no credits were spent.

## Where the docs are
- Cowork used to be called Work Agents. It was renamed on 28 Aug 2026 (changelog).
- **The `docs.sarvam.ai/cowork/...` pages now redirect to the docs home** (`308`), and `/llms.txt` doesn't list Cowork any more.
  Everything below comes from the changelog and from **Managed Agents** (`docs.sarvam.ai/managed-agents/`), the API for the same agents.
  `concepts.md` says: "Agents made in Cowork, Sarvam's no-code workspace, don't have a draft. Changes to them apply right away."
  So Cowork is the no-code app and Managed Agents is the API for the same thing.

## What it is
A hosted agent: instructions, a model, built-in tools (web search, a `sandbox`, clarify, schedules), MCP connectors,
Custom APIs, skills, knowledge bases and sub-agents. Sarvam runs the agent loop and keeps the sessions.
Base URL `https://chat.sarvamclaw.sarvam.ai`, with the headers `Authorization: Bearer $SARVAM_API_KEY` and `X-Panja-Origin: managed_agents`.
SDKs: `sarvam-managed-agents` (PyPI) and `@sarvam/managed-agents` (npm), plus the CLI `@sarvam/cli`.

## How one is built and deployed
You create the agent, save a version, deploy it, then open a session and send a message (`POST /v2/agents`,
`/versions`, `/deploy`, `/v1/conversations`, `/v1/responses`). Agents made in the Cowork app are live at once.
Models: `deepseekv4.1-flash-1017` (default), `deepseekv4.1-flash`, `glm5.3`, `gemma4`, `sarvam-105b`.

## Schedules: yes
`POST /v2/crons` takes a cron expression, an IANA timezone, a `promptTemplate`, an `overlapPolicy` (`skip`, `buffer_one`, `allow`)
and `maxRuntimeSec` (10 to 3,600). `POST /v1/crons/{id}/trigger` runs it now, and that run is recorded as `manual`.
By default the answer goes to a new web session. It can also go to Slack, Teams or WhatsApp.
"Every Monday at 9:00" is `0 9 * * 1` with `Asia/Kolkata`.
**A scheduled run has nobody watching it, so it can't wait for a tool approval** (`production/security.md`).

## Calling our API: yes, if it is on public HTTPS
- **Custom API:** a host plus `bearer`, `basic` or `headers` auth. Sarvam adds the secret to the agent's requests, and the model never sees it.
  The agent makes the request from its `sandbox`, so the sandbox has to be on. This is the simplest way.
- **MCP connector:** our own MCP server, `https://` only. More work for us, but the tools would be typed.
- **Function tools** run in our own code and need our process to send results back. That isn't suited to a run nobody is watching.
- **Webhooks:** a signed request to our server when a turn completes, fails or waits for an answer.

## What it costs
- There is no price for Cowork or Managed Agents itself in the docs I could read. You pay for model tokens at
  Token Factory prices: `deepseekv4.1-flash-1017` costs ₹14 in, ₹0.25 cached and ₹55 out per 1M tokens (introductory until the end of 2026),
  and `sarvam-105b` costs ₹10, ₹0.25 and ₹25. Session details show `cost_inr`, but the docs call it "an estimate, not what your balance is charged."
- One weekly run is a few model turns: a few paise. **The search it starts costs what any search costs** (₹5 to ₹6 for three calls, in `notes/HANDOFF.md`).
- Billing goes to the person who created the key.

## What data it keeps
- Sessions, with their messages, steps, tokens and cost, are kept **until you delete them**. No retention period is given.
  Deleting an agent deletes its sessions, but not its MCP servers or Custom APIs.
- Trigger events are kept for 7 days. Files are up to 20 MiB, one session each.
- Custom API secrets are never returned or shown. Keys are server-side only, because the API blocks browser calls (CORS).
- **The docs don't say where the data is stored** (region) or whether it is used for training. Ask Sarvam before real buyers use it.

## Can it do the job?
The platform can, but **our side isn't ready.** What blocks it, and what would need deciding:

1. **The API isn't public.** On 26 Dec 2026, `https://reachable-bharat.vercel.app/api/health` returned the web page, not JSON
   (the Root Directory step in `docs/DEPLOY.md` hasn't been done). The Cowork sandbox can't reach `localhost`.
   A temporary tunnel would work for a test, but there would be nothing on it every Monday.
2. **The limits count by IP address.** `visitor()` uses `x-forwarded-for`. Every Cowork run comes from Sarvam's addresses,
   so all scheduled searches would share one visitor's 2 a day, and anybody else using Cowork would share them too.
   The daily cap (`REACHABLE_DAILY_SEARCHES`) would still apply as it should. A scheduled agent needs its own key and its own visitor id.
   That is a backend change.
3. **The questions and proposals need a buyer.** A search can stop with `brief.question` or a proposal (`widen_area`, over budget).
   Product rule 2 says nothing changes shape silently, and a scheduled run has nobody to ask. Options: the agent always declines proposals
   and skips questions, and reports what it would have asked. Or the run stops and the question goes to the buyer, on WhatsApp for example.
   **Needs your decision.**
4. **Demo town only.** `SearchFor` already allows only demo towns, so the agent can't call real shops through `/api/search`.
   Narhe is in the Pune demo town, and `navpaya-building` and `ranvata-hardware` mention cement.
5. **Waiting for the result.** A search takes about 2 minutes. The agent polls `/api/runs/{id}/events` from the sandbox, within `maxRuntimeSec` (up to 3,600 s).
   The result, a `run.ended` and the summary, it translates or passes on in the buyer's language.

The shortest path for Step 2: deploy the API, give it a service key with its own quota (a small backend change), add a
Custom API for our host, and create one agent with one Monday schedule. Then test with `trigger`.
