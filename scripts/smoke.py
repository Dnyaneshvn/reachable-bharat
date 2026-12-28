"""Is a deployment working? Tries what a visitor would, from the outside.

Before the freeze, use a finished phone run. This mode skips /try and makes no calls.
uv run --project apps/agent scripts/smoke.py https://reachable-bharat.vercel.app --requests --ended-run RUN_ID

Regular checks
    uv run --project apps/agent scripts/smoke.py https://reachable-bharat.vercel.app
    uv run --project apps/agent scripts/smoke.py https://reachable-bharat.vercel.app --call

Without `--call` it spends no Sarvam credits. With it, a made-up shopkeeper answers one real call (about ₹3).
Each regular run uses up one of the day's `/try` calls (`REACHABLE_DAILY_TRIES`).
For a local API without the web app: `--api-only`.
"""

import argparse
import asyncio
import base64
import json
import os
import re
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from pathlib import Path
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    import httpx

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


def request_checks(client: "httpx.Client", run_id: str, secret: str) -> int:
    import httpx

    failed = 0

    def check(path: str, expected: int, code: str, body: dict | None = None, label: str = "") -> None:
        nonlocal failed
        method = "GET" if body is None else "POST"
        headers = {"X-Reachable-Secret": secret} if code == "time up" else {}
        # Never echo response bodies, headers or exception messages, even on failure.
        ok = False
        detail = "invalid response"
        try:
            response = client.request(method, path, json=body, headers=headers, follow_redirects=False)
            detail = f"HTTP {response.status_code}"
            if response.status_code == expected:
                if code == "html":
                    ok = "text/html" in response.headers.get("content-type", "") and "<html" in response.text
                elif code == "time up":
                    ok = "time for this call is up" in response.json()["say"].lower()
                else:
                    ok = response.json()["error"]["code"] == code
        except httpx.HTTPError as exc:
            detail = type(exc).__name__
        except (ValueError, TypeError, KeyError, AttributeError):
            pass
        failed += int(not ok)
        result = f"{expected} {code}" if ok else f"expected {expected} {code}, got {detail}"
        print(f"{'PASS' if ok else 'FAIL'} {method} {path}{label} ({result})", flush=True)

    for tool, fields in (("referral", {"name": "Example Hardware"}), ("verdict", {"has_item": False})):
        path = "/api/phone/" + tool
        body = {"run_id": run_id, **fields}
        check(path, 200, "time up", body, " finished run")
        check(path, 401, "unauthorized", body, " without secret")

    check("/api/requests/req_nonexistent", 404, "not_found")
    search = {"name": "Smoke", "item": "drill", "place": {"label": "Pune", "lat": 18.448, "lng": 73.858}}
    ask = search | {"shop_osm_id": "osm-n0"}
    # The invite gate runs before consent validation.
    check("/api/requests", 403, "invite_required", ask, " missing consent")
    check("/api/requests", 403, "invite_required", ask | {"consent": False}, " false consent")
    check("/api/requests", 403, "invite_required", ask | {"consent": True}, " uninvited")
    check("/api/real-search", 403, "invite_required", search | {"consent": True}, " uninvited")
    check("/api/access", 400, "no_consent", {"name": "Smoke", "email": "smoke@example.com"})

    for resource in ("requests", "access", "invites"):
        check("/api/owner/" + resource, 401, "unauthorized")
    # Use nonexistent targets and an invalid invite so even a missing gate cannot grant access.
    for path, payload in {
        "/api/owner/requests/req_nonexistent/approve": {},
        "/api/owner/requests/req_nonexistent/decline": {},
        "/api/owner/access/acc_nonexistent/approve": {"category": "tester"},
        "/api/owner/access/acc_nonexistent/decline": {},
        "/api/owner/invites": {},
        "/api/owner/invites/inv_nonexistent/off": {},
        "/api/owner/stops": {"request_id": "req_nonexistent"},
        "/api/phone/call": {"phone": "not-a-number", "item": "drill"},
        "/api/phone/runs/run_nonexistent/answer": {"proposal_id": "missing", "accepted": False},
    }.items():
        check(path, 401, "unauthorized", payload)
    for page in ("/join", "/access/x", "/real-search/x"):
        check(page, 200, "html")
    return int(bool(failed))


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("base", help="where the site is, without a path")
    parser.add_argument("--call", action="store_true", help="also make one real call (about ₹3)")
    parser.add_argument("--api-only", action="store_true", help="skip the web app's pages")
    parser.add_argument("--requests", action="store_true", help="only check phone tools, gates and pages")
    parser.add_argument("--ended-run", help="finished phone run ID for --requests")
    options = parser.parse_args()
    base = options.base.rstrip("/")
    if options.requests:
        import httpx
        from dotenv import dotenv_values

        if (
            options.call
            or options.api_only
            or not re.fullmatch(r"run_[A-Za-z0-9_-]+", options.ended_run or "")
        ):
            parser.error("--requests requires --ended-run RUN_ID and runs alone")
        url = httpx.URL(base)
        if url.scheme != "https" and url.host not in {"localhost", "127.0.0.1", "::1"}:
            parser.error("--requests requires HTTPS outside localhost")
        env = dotenv_values(Path(__file__).resolve().parents[1] / ".env", interpolate=False)
        secret = (env.get("REACHABLE_PHONE_SECRET") or os.getenv("REACHABLE_PHONE_SECRET", "")).strip()
        if not secret:
            parser.error("missing REACHABLE_PHONE_SECRET")
        with httpx.Client(base_url=base, timeout=30) as client:
            raise SystemExit(request_checks(client, options.ended_run, secret))
    if options.ended_run:
        parser.error("--ended-run requires --requests")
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
