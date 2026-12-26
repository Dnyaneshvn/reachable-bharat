# Voice agent and orchestrator

Python 3.12, LiveKit Agents + Sarvam. The design is in [ARCHITECTURE.md](../../docs/ARCHITECTURE.md), the endpoints in
[API.md](../../docs/API.md), what we know about the models in [SARVAM.md](../../docs/SARVAM.md).

```sh
cp ../../.env.example ../../.env   # then fill in the Sarvam and LiveKit keys
uv sync
uv run reachable-agent dev         # the worker: makes the calls
uv run reachable-api               # the API, on port 8000
uv run pytest -q                   # offline, no keys needed
```

| In `reachable/` | What |
|---|---|
| `call/` | One call: ring, talk, tools, transcript, verdict. `line.py` is the phone, `agent.py` the caller. |
| `search/` | Several calls: `clarify.py` finds what a vague request leaves out and `ask.py` puts it to the buyer, `plan.py` names the item and orders the shops, `loop.py` decides who to ring next and when to ask, `run.py` connects that to LiveKit, `desk.py` receives what the buyer presses, `words.py` writes questions and summaries. |
| `demo_town/` | The simulated shopkeepers: one YAML file per shop in `shops/`, `mind.py` answers from it and nothing else, `bot.py` is their phone. |
| `api/` | The HTTP API and the daily limits. |
| `spoken.py` | The eight languages a call can open in and the voice for each. `bulbul.py` lets LiveKit's plugin use voices it doesn't know yet. |
| `usage.py` | What each run spent at Sarvam, for the agent and the town separately. |
| `store.py` | Where runs and limits live: Supabase, or files on this machine. |

**Storage.** With `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in `.env`, runs are in Supabase, in the tables from `supabase/migrations/`, and are deleted
24 hours after they were started. Without them a run is `runs/<id>.jsonl`, with `runs/<id>.cost.json` next to it, deleted 24 hours after its last event.

**Sound.** `call/recorder.py` records the calls of a search in which our agent talks to a simulated shop, and nothing else. It is kept with the run.
`voices.py` turns it, or a transcript read by Bulbul, into the files the web app plays (format in [API.md](../../docs/API.md)).

**Deploying** is in [DEPLOY.md](../../docs/DEPLOY.md). The API installs only the main dependencies; what only the agent needs is in the `agent` extra.
To run the store's tests against a database too, set `REACHABLE_TEST_SUPABASE_URL` and `REACHABLE_TEST_SUPABASE_KEY`.

## A search in the demo town
```sh
uv run ../../scripts/run_search.py "डबल बेडची चेनवाली मच्छरदाणी" --max-price 1500
uv run ../../scripts/run_search.py "ডবল বেডের মশারি" --lang bn-IN --call-lang bn-IN
uv run ../../scripts/run_search.py "घडीचा वॉकर" --take lead-1              # answer the first shop yourself, with a made-up voice
uv run ../../scripts/run_search.py "wheelchair" --town baramati --reply 1 --reply skip   # answers our questions
uv run ../../scripts/measure_questions.py                                  # what 20 requests would be asked
uv run ../../scripts/save_run.py run_abc demo-found                        # keep one as a fixture
```

**To add a shop,** copy a file in `demo_town/shops/`. Names and numbers must be invented. `road_km` has the real distance from each town whose buyers may be sent there, and `area` is the part of Pune it is in. `listed: false` hides it from the plan, so that it is
only found if another shop names it. A shop that speaks neither Marathi nor Hindi is only called when `call_lang` is its language. Whether a shop picks up is drawn from the run ID and its own `picks_up` chance.

**To add a language,** the tests in `tests/test_languages.py` say what is missing. Then make the calls and write them down in
[LANGUAGES.md](../../docs/LANGUAGES.md): the web app offers only what is in it. One call to `/try` with a scripted shopkeeper:
`uv run ../../scripts/play_shopkeeper.py ta-IN`.
