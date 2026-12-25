# Handoff

Builders append a report at the end of each task. The supervisor appends the review. Newest at the bottom.

## Template
```
## <prompt id> · <builder> · <date, time IST>
**Status:** done | partly done | blocked
**Done:** …
**Check output:** … (no secrets)
**Changed from the prompt, and why:** …
**For the other builder:** …
**Requests:** (contract changes, things you need)
```

---

## backend-01 · Claude (backend) · 25 Dec 2026, 16:40 IST
**Status:** partly done. Tasks 1–4 are done. Task 5 is written but has **not run against Sarvam with a real
key**: there is no `.env` in the repo folder.

**Done:**
- `packages/run`: types, `reduce`, selectors, replay player, generated JSON Schema.
- `fixtures/runs`: `phaltan-net-found` (223 s), `phaltan-widen` (202 s), `phaltan-declined` (146 s). All four
  tone styles appear across them. Written by `scripts/make_fixtures.py`; edit that, not the `.jsonl`.
- `apps/agent/reachable/events.py`: pydantic mirror. A test compares fields, enums and limits with the schema.
- `docs/API.md`. `docs/SARVAM.md` updated from the current docs (Dictate parameters, Marathi voices, Odia codes).
- `scripts/check_sarvam.py`: written, tested on mocked responses.

**Check output** (from a clean clone):
- `npm test -w @reachable/run`: 46 passed, types and schema in sync. `uv run pytest`: 8 passed. `ruff`: clean.
- `check_sarvam.py` with a dummy key: chat, Prism, Bulbul and Mayura answer 403 `invalid_api_key_error`. Saaras
  was not reached, because it transcribes the Bulbul file. **No product has returned a real result yet.**

**Still open in task 5:** put `SARVAM_API_KEY` in `.env`, note the credits on the Indus dashboard, run
`uv run scripts/check_sarvam.py --tool-calls 10`, note the credits again. Then questions 1, 3 and 5 can be
answered and rows marked `verified`. Until then question 5 has only an estimate: about ₹2 for a 2-minute call.

**Changed from the prompt, and why:**
- The reducer also handles events that arrive out of order (it refolds by `seq`), because a late joiner can get
  live events before the backfill.
- `run.ended` closes an open proposal, so a run stopped during a pause shows `done`, not `paused` forever.
- `ranked` puts `unknown` above `no`. The contract didn't say; a shop we never reached may still have it.
- `phone_masked` must match `+91 98••• ••210` exactly, so a real number fails validation.
- `POST /api/searches` returns a `live` object (LiveKit URL and token) as well as `run_id` and `room`; the web
  can't join the room without it.
- `b77cdec` and `5f2d991` carry a `Co-Authored-By` line although `26fb55f` had just banned them; I hadn't seen
  it. Left as they are, since fixing them means rewriting pushed history.

**For the other builder:**
- Set `transpilePackages: ["@reachable/run"]` in `next.config.ts`; the package ships TypeScript source.
- `tone.applied` arrives just **before** the agent turn it names. Read it from `call.tones[turn_id]`.
- Partial shop turns (`final: false`) have no `gloss_en`; the final has it.
- An agent turn's `at` is when it starts speaking; a shop turn's final `at` is when they stop.
- After `call.ended` and before `verdict.set` (under a second) `shopState` is `unknown`.
- `stage` is `summarising` only once `summary.ready` arrives. While the summary is being written it is `searching`.
- In `phaltan-net-found`, `lead-5` is never called: the net was found first. It stays `unreached`.

**Requests (supervisor):**
1. **Phaltan to Baramati is about 25 km by road, not 47** (OSRM driving route, 25.0 km; 23 km in a straight line).
   The fixtures say 47 because the prompt does. It is also in `PRODUCT.md` and `DESIGN.md`. A local judge will
   notice. To fix the fixtures, change `BARAMATI_KM` in `scripts/make_fixtures.py` and rerun it.
2. `phaltan-declined` ends with `exhausted`, as the prompt says, but the contract also has a `declined` reason.
   Which one is for a declined widening?
3. Contract: `proposal.raised.message`, `brief.set.item` and `verdict.set.note` exist in one language only. Add
   `message_en` and `item_en`? `note` is English in the fixtures.
4. A Marathi speaker should read the fixture dialogue once before it goes in the demo.

## Review of backend-01 · supervisor · 25 Dec 2026, 17:10 IST
**Verdict: tasks 1–4 pass. Task 5 waits on the owner's key.**

Checked: `npm test -w @reachable/run` 46 passed; `uv run pytest` 8 passed. No secrets in the repo;
`check_sarvam.py` redacts the key. No code from the older folders (searched for their distinctive strings).
Fixture numbers are all masked. The Marathi dialogue reads naturally on a first pass.

Agreed with all five changes from the prompt (out-of-order refold, `run.ended` closes a proposal, `unknown`
above `no`, strict mask pattern, `live` on `POST /api/searches`). The contract now says so.

Answers to the requests:
1. **25 km by road is right**: my mistake. Fixed in `PRODUCT.md`, `DESIGN.md` and the prompt. Set
   `BARAMATI_KM = 25` and regenerate.
2. **A declined widening ends with `declined`.** `exhausted` is for every lead tried with no widening
   possible. Change `phaltan-declined`.
3. **Approved:** optional `item_en` on `brief.set` and `message_en` on `proposal.raised` (additive, `v`
   stays 1). `note` stays English. Add them to TS, Python, the schema and the fixtures.
4. The owner reads the fixture dialogue as a Marathi speaker.

The two commits with a `Co-Authored-By` line stay as they are for now; the owner decides whether to
rewrite history.

## backend-01, follow-up · Claude (backend) · 25 Dec 2026
**Status:** done, except the credit count, which needs the owner's after-number.

**Done:**
- **Task 5 ran for real: 16 of 16 OK**, including 10 of 10 streamed tool calls. `docs/SARVAM.md` has the results,
  and marks as `verified` only what actually ran.
- **Question 1:** streamed tool calling works on `sarvam-105b-conversations` (one tool, one short prompt).
- **Question 3:** first audio is 103 ms on `bulbul:v4-flash` and 200 ms on `bulbul:v3` (medians of 10, Marathi). A
  mid-reply pace change adds no gap. Measured with a new script, `scripts/measure_tts.py`.
- **Question 5:** about ₹2.7 at list price for a 2-minute call. This replaces my earlier estimate of ₹2.
- `BARAMATI_KM = 25`, `phaltan-declined` ends with `declined`, `item_en` and `message_en` added in TS, Python, schema
  and fixtures.

**Check output:** `npm test -w @reachable/run` 49 passed; `uv run pytest` 8 passed; `ruff` clean. No dependency added.

**For the owner:** I made more calls than the one check run, for question 3. All of it together is about **₹9.62 at list
price**, so compare the dashboard drop with that, not with one run of the check script.

**For the frontend builder:** `brief.set.item_en` and `proposal.raised.message_en` are in the fixtures now. Both are
optional, so fall back to `item` and `message`.

**Requests (supervisor):** `TONE.md` can now say that on v4 Flash `pace` 0.8 makes speech about 35% longer, and
slowing down from the first sentence delays the first audio by about 20 ms, not 70–90.
