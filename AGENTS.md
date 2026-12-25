# Rules for coding agents

Read before changing anything: `docs/PRODUCT.md` (what and why), `docs/ARCHITECTURE.md` (how),
`docs/SARVAM.md` (API facts, verified vs unverified), `docs/PLAN.md` (what is next), and the latest
entries in `notes/LOG.md`.

## Who does what
| Role | Owns | Never edits |
|---|---|---|
| **Backend builder** (Claude) | `packages/run/`, `apps/agent/`, `scripts/`, `fixtures/`, `docs/API.md`, `docs/SARVAM.md` | `apps/web/`, `design/` |
| **Frontend builder** (Claude, its own session) | `apps/web/`, `design/` | everything the backend owns |
| **Supervisor** (Claude) | `prompts/`, `docs/` (other files), `notes/LOG.md`, reviews in `notes/HANDOFF.md` | product code |

- Work comes as prompt files in `prompts/` (`backend-NN.md`, `frontend-NN.md`). Do only what the prompt asks.
- Finish by appending your report to `notes/HANDOFF.md`, then stop for review.
- **The contract (`docs/CONTRACT.md`, `packages/run`) changes only through the backend**, after a request
  in `notes/HANDOFF.md` and supervisor approval.
- The browser never calls Sarvam and never holds a key. All Sarvam calls are in `apps/agent`.
- Both builders work in **this same folder** on `main`, so they share one working copy. Git rules:
  - Stage only your own paths: `git add <your folders>`. Never `git add -A`, `git add .` or `git commit -a`.
  - Never `git stash`, `git reset`, `git checkout -- .`, `git clean` or `git pull`: they would touch the
    other builder's unfinished work. Both builders commit to the same local repo, so there is nothing to pull.
  - **`package.json` (root) and `package-lock.json` are shared.** Whoever adds a dependency stages both in
    the same commit as the code that needs it.
  - Commit, then `git push`. If git reports `index.lock`, wait a few seconds and retry.
  - **Commit messages: no AI attribution lines** (no `Co-Authored-By`, no "Generated with"). Plain,
    short messages in the imperative.

## Hackathon rules that shape the work
- **All code is new, written from 25 Dec 2026.** Do not copy files or code from `~/Desktop/aurorax`,
  `~/Desktop/reachable` or `~/Desktop/bolna`. Reuse ideas and lessons (`notes/LESSONS.md`), not code.
- **Commit every day** (the build streak counts commits on the public repo). Small, real commits.
- **The repo is public.** Never commit `.env`, keys, call recordings of real people or phone numbers of
  real shops without consent. Fixtures use invented shops and numbers.
- Every Sarvam product listed in the README must be used by a real feature, not a stub call.

## Product rules (do not break these)
1. **Show what the agent is doing while it does it.** Every step is a `RunEvent`. The UI is a fold of
   events; nothing derived (counts, distance, ranking) is ever emitted as an event.
2. **Stop and ask before the search changes shape.** Widening the radius, changing the item or going over
   budget is a proposal the buyer accepts or declines. Nothing happens silently.
3. **Never reached is not "doesn't have it."** No answer, busy or wrong number leave the verdict `unknown`.
4. **The agent says it is an AI** in its first sentence on every call, and never pretends to be the buyer.
5. **Language follows the person.** Detect what the shopkeeper speaks; choose the voice language per
   sentence, never from config alone.

## Sarvam specifics
- Always set `model` explicitly. Current IDs: `saaras:v4`, `bulbul:v4-flash`, `sarvam-105b`,
  `sarvam-105b-conversations`, `sarvam-prism`, `mayura:v1`, `sarvam-vision-v1`. Do not use removed
  models (`sarvam-m`, `sarvam-30b`) or deprecated ones (`saarika:v2.5`, `saaras:v2.5`).
- Chat uses `/v2/chat/completions`, not the legacy `/v1`.
- Bulbul has no SSML. Tone comes from pace, pitch, loudness, persona and wording (see `docs/TONE.md`).
- Before calling something "verified" in `docs/SARVAM.md`, run it against the real API and note the date.

## Code style
- Python 3.12 in `apps/agent`, managed with `uv`. Type hints, `ruff`, `pytest`. Tests run offline.
- TypeScript in `apps/web` and `packages/run`, npm workspaces, strict mode, `vitest`.
- Comments explain why, not what. Write measured facts with the number and the date.
- Log decisions and dead ends in `notes/LOG.md`, newest first, one dated entry each.
