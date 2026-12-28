"""The repeat search on Sarvam Managed Agents (docs/COWORK.md). Run it again to update what is there.

    uv run --project apps/agent scripts/cowork_setup.py            # what it would do; changes nothing
    uv run --project apps/agent scripts/cowork_setup.py --apply    # agent, Custom API, schedule
    uv run --project apps/agent scripts/cowork_setup.py --trigger  # run the schedule now: one search, ~₹6
    uv run --project apps/agent scripts/cowork_setup.py --last     # the newest run: status, cost, report

Reads SARVAM_API_KEY, REACHABLE_SERVICE_KEY and REACHABLE_PUBLIC_URL (the host) from .env. The keys are never
printed: every line this prints, an error body included, has both taken out first.
"""

import argparse
import json
import os
import sys
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
from reachable import settings  # loads .env

BASE = "https://chat.sarvamclaw.sarvam.ai"


def host_of(url: str) -> str:
    """The host the agent may call, from `REACHABLE_PUBLIC_URL`: an https address and nothing after it, since
    the API is at /api on it. Empty if it isn't one; `main` stops then, before anything reaches Sarvam."""
    found = urlparse(url.strip())
    if found.scheme != "https" or not found.hostname or found.path not in ("", "/") or found.query:
        return ""
    return found.hostname


HOST = host_of(os.environ.get("REACHABLE_PUBLIC_URL", ""))  # .env is loaded by `settings`, above
AGENT = "reachable-repeat-search"
CUSTOM_API = "Reachable Bharat API"
SCHEDULE = "Repeat search: 750 W drill near Narhe"
EVERY_MONDAY_AT_9 = "0 9 * * 1"

# The Pune drill search (fixtures/runs/pune-budget.jsonl), with its two answers in it: 750 W, up to ₹3,000.
REQUEST = {
    "text": "750 वॅट ड्रिल मशीन",
    "buyer_lang": "mr-IN",
    "call_lang": "mr-IN",
    "town": "pune",
    "radius_km": 5,
    "max_price_inr": 3000,
}
FIRST_RUN = settings.RECORDED / "pune-budget.jsonl"

# What the agent runs in its sandbox. Doing the polling in code, not in model turns, keeps a run to a few turns
# and the same every week. curl, because Sarvam adds the service key to requests made to HOST from there.
FOLLOW = r"""
import json, subprocess, sys, time

API = "https://HOST/api"


def call(method, path, body=None):
    args = ["curl", "-sS", "--max-time", "60", "-X", method, API + path, "-H", "Content-Type: application/json"]
    if body is not None:
        args += ["--data-binary", json.dumps(body, ensure_ascii=False)]
    out = subprocess.run(args, capture_output=True, text=True).stdout
    try:
        return json.loads(out)
    except ValueError:
        return {"error": {"code": "not_json", "message": out[:300]}}


def events(run, after):
    return call("GET", f"/runs/{run}/events?after={after}").get("events", [])


request = json.load(open(sys.argv[1]))
planned = call("POST", "/search", request)
if "run_id" not in planned:
    print(json.dumps({"error": planned.get("error", planned)}, ensure_ascii=False))
    sys.exit()
run, seen = planned["run_id"], []
# The worker joins the room and writes the plan first. Start counts only once it is there.
for _ in range(30):
    seen += events(run, seen[-1]["seq"] if seen else 0)
    if any(e["type"] == "brief.set" for e in seen):
        break
    time.sleep(3)
started = call("POST", f"/search/{run}/start")
if "error" in started:
    print(json.dumps({"run_id": run, "error": started["error"]}, ensure_ascii=False))
    sys.exit()
deadline = time.time() + 300
while time.time() < deadline and not (seen and seen[-1]["type"] == "run.ended"):
    time.sleep(10)
    seen += events(run, seen[-1]["seq"] if seen else 0)
ended = seen[-1]["reason"] if seen and seen[-1]["type"] == "run.ended" else None
if ended is None:
    call("POST", f"/search/{run}/stop")
shops = {e["lead_id"]: e for e in seen if e["type"] == "lead.added"}
brief = next((e for e in reversed(seen) if e["type"] == "brief.set"), {})
summary = next((e for e in reversed(seen) if e["type"] == "summary.ready"), {})
answered = {e["proposal_id"]: e for e in seen if e["type"] == "proposal.answered"}
digest = {
    "run_id": run,
    "ended": ended or "did not finish in 5 minutes, stopped",
    "item": brief.get("item"), "item_en": brief.get("item_en"), "budget_inr": brief.get("budget_inr"),
    "near": (brief.get("area") or {}).get("name"),
    "calls": sum(e["type"] == "call.started" for e in seen),
    "shops": [
        {"shop": shops[e["lead_id"]]["shop"]["name"], "shop_local": shops[e["lead_id"]]["shop"].get("name_local"),
         "place": shops[e["lead_id"]]["shop"]["place"]["name"], "road_km": shops[e["lead_id"]].get("road_km"),
         "has_it": e["has_item"], "price_inr": e.get("price_inr"), "note": e.get("note")}
        for e in seen if e["type"] == "verdict.set" and e["lead_id"] in shops
    ],
    "declined": [
        {"message": e["message"], "message_en": e.get("message_en"), "to": (e.get("to_area") or {}).get("name"),
         "more_calls": e.get("new_leads"), "automatic": answered.get(e["proposal_id"], {}).get("automatic")}
        for e in seen if e["type"] == "proposal.raised"
        and answered.get(e["proposal_id"], {}).get("accepted") is False
    ],
    "summary": summary.get("text"), "summary_en": summary.get("text_en"),
}
print(json.dumps(digest, ensure_ascii=False, indent=1))
""".replace("HOST", HOST)

INSTRUCTIONS = f"""You run repeat searches for Reachable Bharat, a service that phones local shops in India to find
an item for a buyer. Nobody is watching while you work: never ask anything, and finish on your own.

Each message gives you a search request as JSON, the buyer's language, and what the last search found.

## Do this, in the sandbox
1. Write the request JSON, exactly as given, to `request.json`.
2. Write the program below to `follow.py`, exactly as it is, and run `python3 follow.py request.json`.
   It starts the search through https://{HOST}/api, waits for it to end (at most 5 minutes), and prints a digest.
   The service key is added to those requests for you: never look for it, print it or send it anywhere else.
   If `python3` is missing, do the same steps with curl: POST /api/search, wait until GET /api/runs/{{id}}/events
   has `brief.set`, POST /api/search/{{id}}/start, then read the events every 10 seconds until `run.ended`.
3. Write the report from the digest.

```python
{FOLLOW.strip()}
```

## Rules
- Use only https://{HOST}/api. Never call /answer, /reply, /skip or /take, and never change the request: not the
  item, the place, the distance or the price limit. Going farther or paying more is the buyer's decision.
  The search declines every offer to go farther by itself; the digest lists those under `declined`.
- The shops are demo shops with simulated shopkeepers. Say so in one short clause.
- `has_it: "unknown"` means the shop was not reached or stayed unclear. Never write that such a shop doesn't
  have it.
- If the digest has `error`, say in one or two sentences that the search could not run this time and why
  (for example the day's limit was reached), and stop.

## The report
Write it in the buyer's language only, as plain text, in at most 6 short lines:
1. Found or not, within the price limit and near which place: the shop, its price, how far.
2. A shop that has it for more than the limit, with its price.
3. What changed since last time: a new price, a shop that has it now or doesn't any more, or "nothing changed".
4. If the digest has `declined`: say it was not found within the limit near the place, name where a shop had it
   last time and for how much, and ask whether to search there. For example, in English: "Not found within
   ₹3,000 near Narhe. Last time Dongarmatha Hardware in Katraj had it for ₹2,650. Search there?"
5. One clause saying these are demo shops, then the run id.
Write prices as ₹2,650. Use the shops' names as the digest gives them, in the buyer's script if it has one.
"""


def last_time(path: Path = FIRST_RUN) -> str:
    """What the buyer's own search found, for the first repeat to compare with."""
    events = [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    leads = {e["lead_id"]: e for e in events if e["type"] == "lead.added"}
    when = events[0]["at"][:10]
    lines = [f"Last time ({when}, the buyer's own search, which went on to Katraj when they agreed):"]
    for e in events:
        if e["type"] != "verdict.set":
            continue
        lead = leads[e["lead_id"]]
        where = f"{lead['shop']['name']} ({lead['shop']['place']['name']}, {lead.get('road_km')} km)"
        price = f", ₹{e['price_inr']:,}" if e.get("price_inr") else ""
        lines.append(f"- {where}: {e['has_item']}{price}")
    return "\n".join(lines)


def prompt() -> str:
    return (
        "Repeat search, every Monday at 9:00 IST.\n\n"
        f"Request:\n{json.dumps(REQUEST, ensure_ascii=False)}\n\n"
        "The buyer's language: Marathi (mr-IN). Write the report in Marathi.\n\n"
        f"{last_time()}\n"
    )


def settings_body() -> dict[str, Any]:
    return {
        "version": 1,
        "model": "sarvam-105b",
        "reasoning": "low",
        "temperature": 0.2,
        "max_output_tokens": 2000,
        "limits": {"max_turns": 12, "max_tool_calls_per_turn": 12, "max_tokens_per_turn": 200_000},
        # Only the sandbox: nobody is there to clarify with, and the agent must not make its own schedules.
        "builtin_tools": {
            "web_search": False,
            "sandbox": True,
            "code_mode": False,
            "todo": False,
            "schedules": False,
            "clarify": False,
            "subagents": False,
        },
        "metadata": {"repo": "reachable-bharat", "doc": "docs/COWORK.md"},
    }


class Sarvam:
    def __init__(self, *, apply: bool) -> None:
        self.apply = apply
        self._secrets = [s for s in (settings.sarvam_key(), service_key()) if s]
        self._http = httpx.Client(
            base_url=BASE,
            timeout=60,
            headers={"Authorization": f"Bearer {settings.sarvam_key()}", "X-Panja-Origin": "managed_agents"},
        )

    def clean(self, text: str) -> str:
        for secret in self._secrets:
            text = text.replace(secret, "•••")
        return text

    def say(self, text: str) -> None:
        print(self.clean(text))

    def read(self, path: str, **params: Any) -> Any:  # noqa: ANN401
        return self._send("GET", path, params=params)

    def write(self, method: str, path: str, body: dict[str, Any] | None = None, what: str = "") -> Any:  # noqa: ANN401
        if not self.apply:
            self.say(f"  would {method} {path}{f'  ({what})' if what else ''}")
            return {}
        return self._send(method, path, json=body if body is not None else {})

    def _send(self, method: str, path: str, **request: Any) -> Any:  # noqa: ANN401
        response = self._http.request(method, path, **request)
        if response.is_error:
            sys.exit(self.clean(f"{method} {path}: {response.status_code} {response.text[:500]}"))
        return response.json() if response.content else {}

    def find(self, path: str, name: str) -> dict[str, Any] | None:
        listed = self.read(path, limit=100)
        return next((item for item in listed.get("data", []) if item.get("name") == name), None)


def service_key() -> str:
    key = os.environ.get("REACHABLE_SERVICE_KEY", "")
    if len(key) < 32:
        sys.exit("REACHABLE_SERVICE_KEY is missing from .env or shorter than 32 characters.")
    return key


def set_up(sarvam: Sarvam) -> None:
    agent = sarvam.find("/v2/agents", AGENT)
    if agent is None:
        sarvam.say(f"agent {AGENT}: new")
        body = {"name": AGENT, "description": "Repeats a Reachable Bharat search on a schedule and reports.",
                "instructions": INSTRUCTIONS, "settings": settings_body()}  # fmt: skip
        agent = sarvam.write("POST", "/v2/agents", body, "create, sarvam-105b, sandbox only")
    else:
        sarvam.say(f"agent {AGENT}: {agent['id']}, updating")
        sarvam.write("PUT", f"/v1/agents/{agent['id']}/instructions", {"data": INSTRUCTIONS}, "instructions")
        sarvam.write("PATCH", f"/v1/agents/{agent['id']}/settings", settings_body(), "settings")
    agent_id = agent.get("id", "<new agent>")
    sarvam.write("POST", f"/v2/agents/{agent_id}/versions", {"note": "cowork_setup.py"}, "save a version")
    sarvam.write("POST", f"/v2/agents/{agent_id}/deploy", {}, "make it live")

    auth = {"type": "bearer", "token": service_key()}
    api = sarvam.find("/v2/custom-apis", CUSTOM_API)
    if api is None:
        sarvam.say(f"Custom API {CUSTOM_API} for {HOST}: new")
        body = {"name": CUSTOM_API, "host": HOST, "auth": auth,
                "description": "Reachable Bharat: start a demo-town search and read its events."}  # fmt: skip
        api = sarvam.write("POST", "/v2/custom-apis", body, "create, bearer REACHABLE_SERVICE_KEY")
    else:
        sarvam.say(f"Custom API {CUSTOM_API}: {api['id']}, key set again from .env")
        sarvam.write("PATCH", f"/v2/custom-apis/{api['id']}", {"auth": auth}, "bearer REACHABLE_SERVICE_KEY")
    api_id = api.get("id", "<new Custom API>")
    attached = sarvam.read(f"/v1/agents/{agent_id}/custom-apis") if "id" in agent else {}
    if not any(a.get("id") == api_id for a in attached.get("data", [])):
        sarvam.write("POST", f"/v1/agents/{agent_id}/custom-apis", {"customApiId": api_id}, "attach")

    schedule = {
        "scheduleSpec": EVERY_MONDAY_AT_9, "timezone": "Asia/Kolkata", "promptTemplate": prompt(),
        "overlapPolicy": "skip", "maxRuntimeSec": 600,
    }  # fmt: skip
    cron = sarvam.find("/v2/crons", SCHEDULE)
    if cron is None:
        channel = sarvam.read("/v1/channels", type="web")["data"][0]["id"]
        sarvam.say(f"schedule {SCHEDULE!r}: new, {EVERY_MONDAY_AT_9} Asia/Kolkata")
        body = {"name": SCHEDULE, "agentId": agent_id, "channelId": channel, **schedule,
                "deliveryTarget": {"channel": "web", "address": "default"}}  # fmt: skip
        cron = sarvam.write("POST", "/v2/crons", body, "create, skip overlaps, 600 s")
    else:
        sarvam.say(f"schedule {SCHEDULE!r}: {cron['id']}, updating")
        sarvam.write("PATCH", f"/v2/crons/{cron['id']}", schedule, "time, prompt and limits")
    if sarvam.apply:
        next_at = cron.get("nextFireAt")
        sarvam.say(f"\nagent {agent_id}\nCustom API {api_id}\nschedule {cron.get('id')}, next {next_at}")
    else:
        sarvam.say("\nNothing was changed. With --apply, the schedule's message is:\n")
        sarvam.say(prompt())


def schedule_id(sarvam: Sarvam) -> str:
    cron = sarvam.find("/v2/crons", SCHEDULE)
    if cron is None:
        sys.exit("No schedule yet. Run with --apply first.")
    return cron["id"]


def trigger(sarvam: Sarvam) -> None:
    cron = schedule_id(sarvam)
    started = sarvam.write("POST", f"/v1/crons/{cron}/trigger", {}, "run it now")
    sarvam.say(f"triggered: {json.dumps(started)}")
    for _ in range(70):  # the schedule allows 600 s
        time.sleep(10)
        run = newest_run(sarvam, cron)
        if run and run.get("status") not in {"queued", "running"}:
            break
    show_last(sarvam)


def newest_run(sarvam: Sarvam, cron: str) -> dict[str, Any] | None:
    runs = sarvam.read(f"/v1/crons/{cron}/runs", limit=1).get("data", [])
    return runs[0] if runs else None


def show_last(sarvam: Sarvam) -> None:
    cron = schedule_id(sarvam)
    run = newest_run(sarvam, cron)
    if run is None:
        sys.exit("The schedule has not run yet.")
    sarvam.say(json.dumps({k: v for k, v in run.items() if k != "output"}, indent=1, ensure_ascii=False))
    session = run.get("conversationId") or run.get("conversation_id")
    if not session:
        return
    agent = sarvam.find("/v2/agents", AGENT)
    if agent:
        summary = sarvam.read(f"/v1/agents/{agent['id']}/conversations/{session}/summary")
        sarvam.say(f"\nsession summary: {json.dumps(summary, ensure_ascii=False)}")
    messages = sarvam.read(f"/v1/conversations/{session}/messages").get("data", [])
    replies = [m for m in messages if m.get("role") == "assistant"]
    if replies:
        parts = replies[-1].get("parts", [])
        text = "\n".join(p.get("text", "") for p in parts if p.get("type") in {"text", "output_text"})
        sarvam.say(f"\nthe report:\n{text or json.dumps(parts, ensure_ascii=False)}")


def main() -> None:
    help_ = argparse.RawDescriptionHelpFormatter
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=help_)
    parser.add_argument("--apply", action="store_true", help="create or update on Sarvam")
    parser.add_argument("--trigger", action="store_true", help="run the schedule now: one real search")
    parser.add_argument("--last", action="store_true", help="the newest run and its report")
    parser.add_argument("--show", action="store_true", help="print the agent's instructions and stop")
    args = parser.parse_args()
    if not HOST:
        sys.exit("Set REACHABLE_PUBLIC_URL in .env to the deployed app, like https://example.vercel.app")
    if args.show:
        print(INSTRUCTIONS)
        return
    sarvam = Sarvam(apply=args.apply or args.trigger)
    if args.trigger:
        trigger(sarvam)
    elif args.last:
        show_last(sarvam)
    else:
        set_up(sarvam)


if __name__ == "__main__":
    main()
