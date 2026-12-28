# Codex 01: the simulated shop stays in character, and one check for everything before the freeze

You work in the repo `reachable-bharat`. Reachable is a voice agent that phones local shops in Indian languages
for a buyer. Backend: `apps/agent` (Python, FastAPI, `uv`). Read `notes/HANDOFF.md` (last sections) and
`docs/API.md` first.

Two other workers are busy at the same time. **Don't touch** `apps/web/`, `apps/agent/reachable/call/`,
`tokenfactory.py`, `langdetect.py`, `phone/`, `requests/`. **Don't commit or push.** Report when done.

## 1. The simulated shopkeeper never breaks character

File: `apps/agent/reachable/demo_town/mind.py` (the made-up shopkeeper our agent calls in demo searches).

In a Marathi search on 27 Dec, the simulated shopkeeper said, in Hindi: "नमस्ते, मैं एक computer हूँ। हमारे पास drill
machine नहीं है।" ("I am a computer"). Two faults: it said it was a computer, and it left the call's language.

- The shopkeeper is a person who runs that shop. It never says it is a computer, AI, bot or model, whatever
  the agent says (our agent says it is an AI; the shopkeeper may react to that like a person would).
- It answers only in the call's language, the same one the agent speaks.
- If the model's reply still breaks either rule (says computer/AI/bot/कंप्यूटर/संगणक and the like, or is
  mostly in another script than the call's language), don't send it: ask once more, then fall back to a short
  fixed line in the call's language ("please say again" kind), using what `mind.py` already has if it has one.
- Tests (pytest, no network): the check catches the 27 Dec line; a clean Marathi reply passes; the fallback is
  used after two bad replies. Mock the model.

## 2. One pre-freeze check of the live site, spending nothing

File: `scripts/smoke.py` already tries the site from the outside. Add a `--requests` part that checks the new
features **without ringing anyone and without Sarvam credits**:

- `POST /api/phone/referral` and `/api/phone/verdict` with a **finished** run id (`--ended-run`, given on the
  command line) and the `X-Reachable-Secret` header from env `REACHABLE_PHONE_SECRET`: expect 200 and a `say`
  that says the call's time is up. An ended run is never changed by these.
- Without the secret: expect it refused.
- `GET /api/requests/req_nonexistent`: expect 404 `not_found`.
- `POST /api/requests` with consent missing or false: expect it refused (don't create a real request).
- The owner endpoints without the owner key: expect them refused.

Print one line per check, PASS/FAIL, and exit non-zero on any FAIL. Never print a secret or key. Read the exact
endpoint shapes from `docs/API.md` and `apps/agent/reachable/phone/routes.py` and `requests/` (read only).

Add a short "Before the freeze" note to the top of `scripts/smoke.py`'s docstring with the command.

## Done means

- `cd apps/agent && uv run pytest -q` all pass, `uv run ruff check .` clean.
- You ran `--requests` against `https://reachable-bharat.vercel.app` once and pasted its output in the report.
  (Ask the owner for a finished run id if you can't find one; don't make a new call.)
- A short report at the end of `notes/HANDOFF.md`: what changed, test counts, the smoke output.
