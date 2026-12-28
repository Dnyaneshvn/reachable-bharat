"""`scripts/cowork_setup.py`, and the program the agent runs in Sarvam's sandbox, against a fake curl."""

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

from reachable import settings

sys.path.insert(0, str(settings.ROOT / "scripts"))
import cowork_setup

FAKE_CURL = r"""#!/usr/bin/env python3
import json, os, sys
args = sys.argv[1:]
method, url = args[args.index("-X") + 1], args[args.index("-X") + 2]
with open(os.environ["CURL_LOG"], "a") as log:
    log.write(json.dumps([method, url]) + "\n")
events = [json.loads(line) for line in open(os.environ["RUN_EVENTS"])]
if url.endswith("/api/search"):
    print(json.dumps(json.loads(os.environ["PLANNED"])))
elif "/events?after=" in url:
    after = int(url.rsplit("=", 1)[1])
    print(json.dumps({"run_id": "run_t", "events": [e for e in events if e["seq"] > after]}))
else:
    print(json.dumps({"run_id": "run_t"}))
"""


def declined_run(tmp_path: Path) -> Path:
    """The Pune drill search as a scheduled run goes: Katraj declined by the rule, so no third call."""
    events = [json.loads(line) for line in cowork_setup.FIRST_RUN.read_text().splitlines()]
    cut = next(i for i, e in enumerate(events) if e["type"] == "proposal.answered")
    kept = events[: cut + 1]
    kept[-1] = {**kept[-1], "accepted": False, "automatic": True}
    seq, at = kept[-1]["seq"], kept[-1]["at"]
    kept += [
        {"v": 1, "run": "run_t", "seq": seq + 1, "at": at, "type": "summary.ready", "lang": "mr-IN",
         "text": "रानवाटा हार्डवेअरकडे ₹4,200 ला आहे.", "text_en": "Ranvata Hardware has it for ₹4,200.",
         "picks": []},
        {"v": 1, "run": "run_t", "seq": seq + 2, "at": at, "type": "run.ended", "reason": "declined"},
    ]  # fmt: skip
    path = tmp_path / "events.jsonl"
    path.write_text("".join(json.dumps(e, ensure_ascii=False) + "\n" for e in kept))
    return path


def follow(tmp_path: Path, planned: dict) -> tuple[dict, list]:
    bin_ = tmp_path / "bin"
    bin_.mkdir()
    (bin_ / "curl").write_text(FAKE_CURL)
    (bin_ / "curl").chmod(0o755)
    (tmp_path / "follow.py").write_text(cowork_setup.FOLLOW)
    (tmp_path / "request.json").write_text(json.dumps(cowork_setup.REQUEST, ensure_ascii=False))
    env = {**os.environ, "PATH": f"{bin_}:{os.environ['PATH']}", "CURL_LOG": str(tmp_path / "curl.log"),
           "RUN_EVENTS": str(declined_run(tmp_path)), "PLANNED": json.dumps(planned)}  # fmt: skip
    done = subprocess.run(
        [sys.executable, "follow.py", "request.json"], cwd=tmp_path, env=env, capture_output=True, text=True,
        timeout=30, check=True,
    )  # fmt: skip
    calls = [json.loads(line) for line in (tmp_path / "curl.log").read_text().splitlines()]
    return json.loads(done.stdout), calls


def test_the_digest_of_a_declined_repeat(tmp_path: Path) -> None:
    digest, calls = follow(tmp_path, {"run_id": "run_t"})
    host = f"https://{cowork_setup.HOST}/api"
    assert calls[0] == ["POST", f"{host}/search"]
    assert ["POST", f"{host}/search/run_t/start"] in calls
    assert not any(u.endswith(("/answer", "/reply", "/skip", "/take", "/stop")) for _, u in calls)
    assert (digest["ended"], digest["calls"], digest["budget_inr"], digest["near"]) == (
        "declined",
        2,
        3000,
        "Narhe",
    )
    assert [(s["shop"], s["has_it"], s["price_inr"]) for s in digest["shops"]] == [
        ("Bhakkam Hardware", "no", None),
        ("Ranvata Hardware", "yes", 4200),
    ]
    (declined,) = digest["declined"]
    assert (declined["to"], declined["more_calls"], declined["automatic"]) == ("Katraj", 2, True)
    assert digest["summary_en"] == "Ranvata Hardware has it for ₹4,200."


def test_a_refused_search_says_why(tmp_path: Path) -> None:
    error = {"error": {"code": "daily_cap", "message": "The demo is used up for today."}}
    digest, calls = follow(tmp_path, error)
    assert digest == error and len(calls) == 1


def test_the_schedule_message_has_the_request_and_last_time() -> None:
    message = cowork_setup.prompt()
    assert json.dumps(cowork_setup.REQUEST, ensure_ascii=False) in message
    assert "- Dongarmatha Hardware (Satara Road, Katraj, 5.3 km): yes, ₹2,650\n" in message
    assert "Narhe, 1.0 km): yes, ₹4,200\n" in message


def test_the_agent_has_only_the_sandbox() -> None:
    body = cowork_setup.settings_body()
    assert body["model"] == "sarvam-105b"
    assert [tool for tool, on in body["builtin_tools"].items() if on] == ["sandbox"]
    assert cowork_setup.FOLLOW.strip() in cowork_setup.INSTRUCTIONS


def test_nothing_it_prints_has_a_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SARVAM_API_KEY", "sk_sarvam_" + "a" * 30)
    monkeypatch.setenv("REACHABLE_SERVICE_KEY", "s" * 40)
    sarvam = cowork_setup.Sarvam(apply=False)
    assert sarvam.clean(f"401 {'s' * 40} and sk_sarvam_{'a' * 30}") == "401 ••• and •••"


@pytest.mark.parametrize(("url", "host"), [
    ("https://reachable.example", "reachable.example"),
    (" https://reachable.example/ ", "reachable.example"),
    ("http://reachable.example", ""),  # the service key must never travel in the clear
    ("https://reachable.example/api", ""),  # the API is at /api on the host, so nothing may come after it
    ("https://reachable.example?x=1", ""),
    ("reachable.example", ""),
    ("", ""),
])  # fmt: skip
def test_the_host_comes_from_the_public_url(url: str, host: str) -> None:
    assert cowork_setup.host_of(url) == host


def test_without_a_public_url_it_stops_before_asking_sarvam(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cowork_setup, "HOST", "")
    monkeypatch.setattr(sys, "argv", ["cowork_setup.py", "--show"])
    monkeypatch.setattr(cowork_setup, "Sarvam", lambda **_: pytest.fail("Sarvam was asked"))
    with pytest.raises(SystemExit, match="REACHABLE_PUBLIC_URL"):
        cowork_setup.main()
