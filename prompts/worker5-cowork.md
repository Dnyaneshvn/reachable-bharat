# Worker 5: Cowork (repeat searches)

You're a fifth worker on Reachable (`~/Desktop/reachable-bharat`): a voice agent that phones local shops in Indian languages, follows referrals and asks before widening. Backend and frontend workers are working in this same folder right now.

Read first: `notes/HANDOFF.md`, `docs/CONTRACT.md`, `apps/agent/reachable/search/`, `apps/agent/reachable/api/`, `docs/DEPLOY.md`.

## Rules for working beside the others
- Most work is uncommitted, so don't use a git worktree. Work in this folder.
- New files only: `apps/agent/reachable/cowork.py`, `apps/agent/tests/test_cowork.py`, `docs/COWORK.md`.
- Don't edit existing files. For wiring, write the exact change in your report; backend applies it. Don't touch `apps/web`.
- Spend at most 20 credits. Keys from `.env` only. Don't commit.

## Step 1: read Sarvam Cowork's docs, then stop and report
What it is, how an agent is built and deployed there, whether it can run on a schedule, whether it can call our API (start a search, read the result), what it costs, and what data it keeps. If it can't do the job below, say so plainly and stop.

## Step 2 (only after my go): repeat searches
"Every Monday, find cement under ₹380 a bag near Narhe." A Cowork agent runs our search on a schedule, against the demo town only, and reports the result in the buyer's language.
- It uses our normal search (the same questions, calls and limits). It never calls real shops.
- The daily caps still apply (`REACHABLE_DAILY_SEARCHES`).
- For a shop owner, the same thing becomes a restock check.
- Test it with one scheduled run and one manual run.

## Report
Step 1 findings first, then stop.
