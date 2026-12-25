import json
import os
import time
from collections.abc import Iterator
from pathlib import Path

import jwt
import pytest
from fastapi.testclient import TestClient

from reachable import settings
from reachable.api import app as module
from reachable.brief import DEMO, Brief
from reachable.runlog import RunLog


@pytest.fixture
def rooms(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> dict[str, Brief]:
    made: dict[str, Brief] = {}

    async def create_room(room: str, brief: Brief) -> None:
        made[room] = brief

    monkeypatch.setattr(module, "create_room", create_room)
    monkeypatch.setattr(settings, "RUNS", tmp_path)
    module.recent_calls.clear()
    return made


@pytest.fixture
def client(rooms: dict[str, Brief]) -> Iterator[TestClient]:
    with TestClient(module.app) as client:
        yield client


def grants(token: str) -> dict:
    return jwt.decode(token, options={"verify_signature": False})


def test_try_starts_the_demo_call(client: TestClient, rooms: dict[str, Brief]) -> None:
    response = client.post("/api/try", headers={"Origin": "http://localhost:3000"})
    assert response.status_code == 201
    assert response.headers["access-control-allow-origin"] == "http://localhost:3000"
    body = response.json()
    assert rooms == {body["run_id"]: DEMO}
    assert body["max_duration_s"] == 180
    claims = grants(body["live"]["token"])
    assert claims["sub"] == "visitor"
    assert claims["video"]["canPublishSources"] == ["microphone"]
    assert os.environ["LIVEKIT_API_SECRET"] not in response.text


def test_a_new_run_can_be_watched_but_not_joined_as_the_visitor(client: TestClient) -> None:
    run_id = client.post("/api/try").json()["run_id"]
    body = client.get(f"/api/runs/{run_id}/events").json()
    assert body["events"] == []
    claims = grants(body["live"]["token"])
    assert claims["sub"] != "visitor" and claims["video"]["canPublish"] is False


def test_events_after(client: TestClient, tmp_path: Path) -> None:
    log = RunLog("run_x", tmp_path)
    for status in ("dialing", "ringing", "no_answer"):
        log.emit("call.status", call_id="call-1", status=status)
    log.emit("verdict.set", lead_id="lead-1", call_id="call-1", has_item="unknown", p_yes=None)
    log.emit("run.ended", reason="exhausted")
    body = client.get("/api/runs/run_x/events?after=3").json()
    assert body["live"] is None
    assert [json.dumps(e) for e in body["events"]] == [
        json.dumps(json.loads(line)) for line in log.path.read_text().splitlines()[3:]
    ]
    assert body["events"][0]["p_yes"] is None


def test_recorded_runs_are_served(client: TestClient) -> None:
    body = client.get("/api/runs/phaltan-net-found/events").json()
    assert body["live"] is None and len(body["events"]) > 50


@pytest.mark.parametrize("run_id", ["nope", "..%2F..%2F.env", "a.b"])
def test_unknown_runs(client: TestClient, run_id: str) -> None:
    assert client.get(f"/api/runs/{run_id}/events").status_code == 404


def test_bad_requests_and_custom_item(client: TestClient, rooms: dict[str, Brief]) -> None:
    for bad in ({"lang": "fr-FR"}, {"item": "x" * 101}, {"phone": "1"}):
        response = client.post("/api/try", json=bad)
        assert (response.status_code, response.json()["error"]["code"]) == (400, "invalid_request")
    client.post("/api/try", json={"lang": "hi-IN", "item": "प्रेशर कुकर"})
    assert list(rooms.values()) == [Brief(lang="hi-IN", item="प्रेशर कुकर")]


def test_rate_limit(client: TestClient) -> None:
    codes = [client.post("/api/try").status_code for _ in range(6)]
    assert codes == [201] * 5 + [429]


def test_old_transcripts_are_deleted(client: TestClient, tmp_path: Path) -> None:
    old, new = tmp_path / "run_old.jsonl", tmp_path / "run_new.jsonl"
    for path in (old, new):
        path.touch()
    os.utime(old, (time.time() - 90_000,) * 2)
    client.post("/api/try")
    assert (old.exists(), new.exists()) == (False, True)
