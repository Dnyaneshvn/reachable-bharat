# Worker 3: Token Factory and language detection

You're a third worker on Reachable (`~/Desktop/reachable-bharat`): a voice agent that phones local shops in Indian languages, follows referrals and asks before widening. Backend and frontend workers are working in this same folder right now.

Read first: `notes/HANDOFF.md`, `docs/CONTRACT.md`, `apps/agent/reachable/sarvam.py`, `apps/agent/reachable/demo_town/`, `apps/agent/reachable/call/`.

## Rules for working beside the others
- Most work is uncommitted, so don't use a git worktree (it would start from old code). Work in this folder.
- Put your code in **new files only**: `apps/agent/reachable/tokenfactory.py`, `apps/agent/reachable/langdetect.py`, and tests `apps/agent/tests/test_tokenfactory.py`, `test_langdetect.py`.
- Don't edit existing files. Where your code must be wired in, write the exact change you'd make (file, function, a few lines) in your report. The backend worker will apply it.
- Don't touch `apps/web`. Don't change the event contract.
- Read Sarvam's docs before each part. If a product can't really do its job, say so and stop that part.
- Spend at most 30 credits. Keys come from `.env` only and never go in code, logs or reports.
- Don't commit.

## 1. Token Factory
Two jobs:
1. **The simulated shopkeepers** in the demo town run on an open model from Token Factory (pick one that speaks Marathi and Hindi well), so 105B is kept for our agent. Compare it with 105B on the same 10 shopkeeper turns, in Marathi and Hindi: does it stay in character, answer the product question, keep its stock and price, and name the right referral? Also compare cost and latency.
2. **Backup for our agent:** if 105B errors or takes longer than a set time during a call, the next reply comes from Token Factory and the call goes on. Test it by forcing 105B to fail. Measure the time from the failure to the reply. The ledger must record which model answered.

## 2. Language detection (Mayura / Sarvam Translate)
Detect the language of each shopkeeper reply. When the shop answers in a different language from the call's, the agent replies in the shop's language and tags its line with that language. Known case: Navpaya answered in Hindi, and the agent's next line was tagged `hi-IN` but was mostly Marathi. Measure on at least 20 replies across the 8 languages (mr, hi, en, ta, te, kn, bn, gu), including mixed Marathi–English.

## Report
What you built, the measurements, the cost, the files you created, and the exact wiring changes for backend.
