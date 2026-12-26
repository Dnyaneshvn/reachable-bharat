"""Is a deployment working? Tries what a visitor would, from the outside.

    uv run --project apps/agent scripts/smoke.py https://reachable-bharat.vercel.app
    uv run --project apps/agent scripts/smoke.py https://reachable-bharat.vercel.app --call

Without `--call` it spends no Sarvam credits. With it, a made-up shopkeeper answers one real call (about ₹3).
Each run uses up one of the day's `/try` calls (`REACHABLE_DAILY_TRIES`).
For a local API without the web app: `--api-only`.
"""

import argparse
import asyncio
import base64
import json
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from typing import Any

REPLAY = "phaltan-net-found"


def fetch(url: str, body: dict | None = None) -> Any:  # noqa: ANN401
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(url, data, {"Content-Type": "application/json"} if data else {})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            text = response.read().decode()
            is_json = "json" in response.headers.get("content-type", "")
    except urllib.error.HTTPError as error:
        raise AssertionError(f"{error.code}: {error.read().decode(errors='replace')[:300]}") from error
    except urllib.error.URLError as error:
        raise AssertionError(f"no answer: {error.reason}") from error
    return json.loads(text) if is_json else text


def health(base: str) -> str:
    answer = fetch(f"{base}/api/health")
    assert isinstance(answer, dict) and answer["ok"], f"not healthy: {str(answer)[:200]}"
    return ", ".join(answer["checks"])


def replay(base: str) -> str:
    page = fetch(f"{base}/replay/{REPLAY}")
    assert "<html" in page, "no page"
    recorded = fetch(f"{base}/recordings/{REPLAY}")
    assert recorded, "the recording is empty"
    return f"/replay/{REPLAY}"


def room(base: str) -> str:
    """The agent stores its first events before anybody joins, so they show it is up and shares the store."""
    began = time.monotonic()
    started = fetch(f"{base}/api/try", {"lang": "mr-IN"})
    live = started["live"]
    claims = live["token"].split(".")[1]
    grant = json.loads(base64.urlsafe_b64decode(claims + "=" * (-len(claims) % 4)))["video"]
    assert grant["room"] == live["room"] == started["run_id"], "the token is for another room"
    assert live["url"].startswith("wss://") or base.startswith("http://"), live["url"]
    print(f"       a room and a token in {time.monotonic() - began:.1f} s, now waiting for the agent")
    while time.monotonic() - began < 30:
        events = fetch(f"{base}/api/runs/{started['run_id']}/events")["events"]
        if events:
            assert events[0]["type"] == "run.started", events[0]["type"]
            return f"the agent was there after {time.monotonic() - began:.1f} s"
        time.sleep(1)
    raise AssertionError(
        "no event within 30 s: the agent isn't running, or uses another Supabase or LiveKit project"
    )


def call(base: str) -> str:
    from play_shopkeeper import play  # needs the voice packages and the Sarvam key in .env

    events = asyncio.run(asyncio.wait_for(play("found", base), 240))
    kinds = [event["type"] for event in events]
    assert kinds[-1:] == ["run.ended"], f"it didn't end: {kinds[-3:]}"
    [verdict] = [event for event in events if event["type"] == "verdict.set"]
    assert verdict["has_item"] == "yes", verdict
    return f"{len(events)} events, found for ₹{verdict.get('price_inr')}"


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("base", help="where the site is, without a path")
    parser.add_argument("--call", action="store_true", help="also make one real call (about ₹3)")
    parser.add_argument("--api-only", action="store_true", help="skip the web app's pages")
    options = parser.parse_args()
    base = options.base.rstrip("/")
    checks: list[tuple[str, Callable[[str], str]]] = [("health", health)]
    if not options.api_only:
        checks.append(("replay", replay))
    # The empty room keeps the agent busy for a minute, and a call shows the same and more.
    checks.append(("call", call) if options.call else ("try", room))
    failed = 0
    for name, check in checks:
        try:
            print(f"ok     {name}: {check(base)}")
        except (AssertionError, KeyError, ValueError, TimeoutError) as error:
            failed += 1
            print(
                f"FAILED {name}: {error!r}"
                if not isinstance(error, AssertionError)
                else f"FAILED {name}: {error}"
            )
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
