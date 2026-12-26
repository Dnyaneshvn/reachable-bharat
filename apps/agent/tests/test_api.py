import asyncio
import json
import os
import subprocess
import sys
import time
from collections.abc import Iterator
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock

import httpx
import jwt
import pytest
from fastapi.testclient import TestClient

from reachable import settings
from reachable.api import app as module
from reachable.api.limits import visitor_id
from reachable.brief import DEMO, Brief
from reachable.runlog import RunLog
from reachable.sarvam import Dictated
from reachable.search.order import SEARCH, SearchOrder
from reachable.search.plan import NotAnItem


@pytest.fixture
def rooms(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> dict[str, Any]:
    made: dict[str, Any] = {}

    async def create_room(room: str, metadata: str) -> None:
        if metadata.startswith(SEARCH):
            made[room] = SearchOrder.model_validate_json(metadata.removeprefix(SEARCH))
        else:
            made[room] = Brief.model_validate_json(metadata)

    monkeypatch.setattr(module, "create_room", create_room)
    monkeypatch.setattr(settings, "RUNS", tmp_path)
    for name in ("SUPABASE_URL", "SUPABASE_SECRET_KEY"):
        monkeypatch.delenv(name, raising=False)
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


@pytest.mark.parametrize("run_id", ["nope", "run_nope", "..%2F..%2F.env", "a.b", "demo-found"])
def test_unknown_runs(client: TestClient, run_id: str) -> None:
    assert client.get(f"/api/runs/{run_id}/events").status_code == 404


def test_bad_requests_and_custom_item(client: TestClient, rooms: dict[str, Brief]) -> None:
    for bad in ({"lang": "fr-FR"}, {"item": "x" * 101}, {"phone": "1"}):
        response = client.post("/api/try", json=bad)
        assert (response.status_code, response.json()["error"]["code"]) == (400, "invalid_request")
    client.post("/api/try", json={"lang": "hi-IN", "item": "प्रेशर कुकर"})
    assert list(rooms.values()) == [Brief(lang="hi-IN", item="प्रेशर कुकर")]


def test_try_limits(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    answers = [client.post("/api/try") for _ in range(6)]
    assert [a.status_code for a in answers] == [201] * 5 + [429]
    assert answers[-1].json()["error"]["code"] == "rate_limited"
    assert answers[-1].json()["error"]["retry_after_s"] == 600
    monkeypatch.setattr(settings, "TRIES_PER_DAY", 5)
    monkeypatch.setattr(module, "visitor_id", lambda _: "somebody else")
    assert client.post("/api/try").json()["error"]["code"] == "daily_cap"


def test_a_call_that_could_not_start_leaves_nothing_behind(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    async def down(*_: object) -> None:
        raise ConnectionError

    monkeypatch.setattr(module, "create_room", down)
    assert [client.post("/api/try").status_code for _ in range(6)] == [503] * 6
    assert list(tmp_path.glob("run_*")) == []


def test_visitors_are_told_apart_by_the_address_vercel_gives(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[str] = []
    monkeypatch.setattr(module, "visitor_id", lambda address: seen.append(address) or address)
    sent = {"X-Forwarded-For": "192.0.2.7"}
    client.post("/api/try", headers=sent)
    monkeypatch.setattr(settings, "ON_VERCEL", True)
    client.post("/api/try", headers=sent)
    assert seen == ["testclient", "192.0.2.7"]  # anywhere else the header could be made up


def test_health(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    class LiveKit:
        room = SimpleNamespace(list_rooms=AsyncMock())

        async def __aenter__(self) -> "LiveKit":
            return self

        async def __aexit__(self, *_: object) -> None: ...

    monkeypatch.setattr(module.api, "LiveKitAPI", LiveKit)
    monkeypatch.setenv("SARVAM_API_KEY", "x")
    assert client.get("/api/health").json() == {
        "ok": True, "checks": {"store": True, "livekit": True, "sarvam_key": True}
    }  # fmt: skip
    LiveKit.room.list_rooms.side_effect = ConnectionError("secret detail")
    broken = client.get("/api/health")
    assert broken.status_code == 503 and broken.json()["checks"]["livekit"] is False
    assert "secret" not in broken.text


def test_the_api_runs_without_the_voice_packages() -> None:
    """On Vercel they aren't installed (`agent` in pyproject.toml)."""
    code = "import sys, reachable.api.app; print({'livekit.agents', 'numpy'} & set(sys.modules))"
    assert subprocess.run([sys.executable, "-c", code], capture_output=True, text=True).stdout == "set()\n"


def test_runs_are_gone_after_a_day(client: TestClient, tmp_path: Path) -> None:
    old, new, cost = (tmp_path / name for name in ("run_old.jsonl", "run_new.jsonl", "run_old.cost.json"))
    for path in (old, new, cost):
        path.touch()
    for path in (old, cost):
        os.utime(path, (time.time() - 90_000,) * 2)
    # Not served even in the minutes before it is deleted.
    assert client.get("/api/runs/run_old/events").status_code == 404
    assert client.get("/api/runs/run_new/events").status_code == 200
    asyncio.run(client.app.state.store.forget_old())
    assert [path.exists() for path in (old, new, cost)] == [False, True, False]


ORDER = SearchOrder(brief=DEMO, buyer_lang="mr-IN", max_distance_km=5, shops=["suyog-mattress"])


@pytest.fixture
def search(client: TestClient, monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[Any]:
    """A client whose plans are canned and whose commands are kept."""

    async def plan(text: str, *_: object, **limits: Any) -> SearchOrder:  # noqa: ANN401
        if text == "hello":
            raise NotAnItem(text)
        client.planned = limits
        return ORDER

    async def tell_search(run_id: str, command: dict) -> None:
        client.told.append(command)

    monkeypatch.setattr(module, "plan", plan)
    monkeypatch.setattr(module, "tell_search", tell_search)
    client.told = []
    yield client


PHALTAN = {"name": "Phaltan", "lat": 17.9908, "lng": 74.4299}


def test_a_search(search: TestClient, rooms: dict[str, Any], tmp_path: Path) -> None:
    # Exactly what apps/web/lib/live/api.ts sends.
    ask = {"text": "मच्छरदाणी", "buyer_lang": "en-IN", "call_lang": "mr-IN", "origin": PHALTAN, "radius_km": 3,
           "max_price_inr": 1500, "needed_by": "week"}  # fmt: skip
    response = search.post("/api/search", json=ask)
    body = response.json()
    assert response.status_code == 201
    assert rooms == {body["run_id"]: ORDER}
    assert (body["max_calls"], body["max_call_s"], body["searches_left"]) == (8, 90, 2)
    assert search.planned["max_price_inr"] == 1500 and search.planned["needed_by"] == "week"
    assert search.planned["max_distance_km"] == 3
    assert grants(body["live"]["token"])["video"]["canPublish"] is False  # watching, not talking
    url = f"/api/search/{body['run_id']}/start"
    assert search.post(url).status_code == 404  # no worker took it, so it doesn't count
    planned(tmp_path, body["run_id"])
    assert search.post(url, json={}).json() == {"run_id": body["run_id"]}
    assert search.told == [{"type": "start"}]


def test_how_the_request_was_made(search: TestClient, rooms: dict[str, Any]) -> None:
    for source in ("voice", "photo"):
        run_id = search.post("/api/search", json={"text": "umbrella", "source": source}).json()["run_id"]
        assert rooms[run_id].source == source
    assert search.post("/api/search", json={"text": "umbrella", "source": "fax"}).status_code == 400


def planned(tmp_path: Path, run_id: str) -> str:
    RunLog(run_id, tmp_path).emit(
        "run.started", buyer_lang="mr-IN", origin=PHALTAN, synthetic_shopkeeper=True
    )
    return f"/api/search/{run_id}/start"


def test_two_searches_a_day(search: TestClient, tmp_path: Path) -> None:
    asked = search.post("/api/search", json={"text": "hello", "buyer_lang": "en-IN"})
    assert asked.status_code == 422 and asked.json()["error"]["code"] == "needs_detail"
    assert asked.json()["error"]["question"].startswith("What item")
    # Changing the question is free. Calling isn't, but pressing Start twice is one search.
    for _ in range(4):
        assert search.post("/api/search", json={"text": "छत्री"}).json()["searches_left"] == 2
    starts = [planned(tmp_path, f"run_{n}") for n in range(3)]
    assert [search.post(url).status_code for url in (starts[0], *starts)] == [200, 200, 200, 429]
    error = search.post("/api/search", json={"text": "छत्री"}).json()["error"]
    assert error["code"] == "rate_limited" and error["recorded_run"] == "demo-found"
    assert 0 < error["retry_after_s"] <= 86_401


def test_asking_without_end(search: TestClient) -> None:
    codes = [search.post("/api/search", json={"text": "hello"}).status_code for _ in range(21)]
    assert codes == [422] * 20 + [429]


def test_a_start_that_did_not_get_through_is_not_counted(
    search: TestClient, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    async def down(*_: object) -> None:
        raise module.ApiError(503, "unavailable", "")

    url = planned(tmp_path, "run_a")
    with monkeypatch.context() as broken:
        broken.setattr(module, "tell_search", down)
        assert search.post(url).status_code == 503
    assert search.post("/api/search", json={"text": "छत्री"}).json()["searches_left"] == 2


def test_stopping(search: TestClient, tmp_path: Path) -> None:
    log = running(tmp_path)
    assert search.post("/api/search/run_s/stop", json={}).status_code == 200
    log.emit("run.ended", reason="stopped")
    assert search.post("/api/search/run_s/stop").status_code == 200
    assert search.told == [{"type": "stop"}]


def test_the_daily_cap_is_for_everyone(
    search: TestClient, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(settings, "SEARCHES_PER_DAY", 2)
    monkeypatch.setattr(module, "visitor_id", lambda _: os.urandom(4).hex())
    answers = [search.post(planned(tmp_path, f"run_{n}")) for n in range(3)]
    assert [a.status_code for a in answers] == [200, 200, 429]
    assert answers[-1].json()["error"]["code"] == "daily_cap"
    assert search.post("/api/search", json={"text": "छत्री"}).json()["error"]["code"] == "daily_cap"


def test_visitors_are_not_stored_by_address(search: TestClient, tmp_path: Path) -> None:
    search.post("/api/search", json={"text": "छत्री"})
    assert b"testclient" not in (tmp_path / "limits.sqlite").read_bytes()
    same = {visitor_id("2001:db8::1"), visitor_id("2001:db8::ffff")}
    assert len(same) == 1 and visitor_id("192.0.2.1") != visitor_id("192.0.2.2")


def running(tmp_path: Path) -> RunLog:
    log, place = RunLog("run_s", tmp_path), {"name": "Phaltan", "lat": 17.9, "lng": 74.4}
    log.emit("run.started", buyer_lang="mr-IN", origin=place, synthetic_shopkeeper=True)
    for n in (1, 2):
        log.emit(
            "lead.added", lead_id=f"lead-{n}", shop={"id": "s", "name": "S", "place": place}, source="map"
        )
    log.emit("call.started", call_id="call-1", lead_id="lead-1", attempt=1)
    log.emit("call.ended", call_id="call-1", duration_s=0, reached=False)
    log.emit("proposal.raised", proposal_id="prop_1", kind="widen_area", message="?")
    return log


def test_answering_the_question(search: TestClient, tmp_path: Path) -> None:
    log, url = running(tmp_path), "/api/search/run_s/answer"
    yes, no = ({"proposal_id": "prop_1", "accepted": accepted} for accepted in (True, False))
    assert search.post(url, json=yes).status_code == 200
    assert search.told == [{"type": "answer", **yes}]
    assert search.post(url, json={**yes, "proposal_id": "prop_2"}).status_code == 404
    log.emit("proposal.answered", proposal_id="prop_1", accepted=True)
    assert search.post(url, json=yes).status_code == 200 and len(search.told) == 1  # again, harmless
    assert search.post(url, json=no).status_code == 409


def test_taking_a_call(search: TestClient, tmp_path: Path) -> None:
    log, url = running(tmp_path), "/api/search/run_s/take"
    body = search.post(url, json={"lead_id": "lead-2"}).json()
    claims = grants(body["live"]["token"])
    assert claims["video"]["canPublishSources"] == ["microphone"]
    assert search.told == [{"type": "take", "lead_id": "lead-2", "identity": claims["sub"]}]
    assert search.post(url).status_code == 200  # whichever is ringing or next
    assert search.post(url, json={"lead_id": "lead-1"}).json()["error"]["code"] == "already_called"
    assert search.post(url, json={"lead_id": "lead-9"}).status_code == 404
    log.emit("run.ended", reason="stopped")
    assert search.post(url).status_code == 409 and search.post("/api/search/run_s/start").status_code == 409


def test_only_searches_take_commands(search: TestClient, tmp_path: Path) -> None:
    assert search.post("/api/search/live-found/take").status_code == 404
    RunLog("run_try", tmp_path).emit(
        "run.started", buyer_lang="mr-IN", origin={"name": "P", "lat": 1, "lng": 1}
    )
    assert search.post("/api/search/run_try/take").status_code == 404


@pytest.mark.parametrize(
    "bad",
    [{}, {"text": " "}, {"text": "छत्री", "origin": {**PHALTAN, "lat": 18.52}},
     {"text": "छत्री", "max_price_inr": 0}, {"text": "छत्री", "buyer_lang": "pa-IN"}, {"text": "x" * 301}],
)  # fmt: skip
def test_bad_searches(search: TestClient, bad: dict) -> None:
    assert search.post("/api/search", json=bad).json()["error"]["code"] == "invalid_request"


def test_the_towns(client: TestClient) -> None:
    towns = client.get("/api/towns").json()["towns"]
    assert [(t["id"], t["languages"][0]) for t in towns] == [
        ("pune", "mr-IN"), ("phaltan", "mr-IN"), ("baramati", "mr-IN")]  # fmt: skip
    assert towns[0]["center"]["name"] == "Narhe" and "gu-IN" in towns[0]["languages"]
    assert towns[1]["center"] == PHALTAN and "ta-IN" in towns[1]["languages"]


GAPS = {"price_from": 400, "price_to": 1500}


def test_a_search_with_questions(
    search: TestClient, rooms: dict[str, Any], monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    async def gaps(*_: object) -> dict:
        return GAPS

    monkeypatch.setattr(module, "look_for_gaps", gaps)
    monkeypatch.setattr(module, "plan", plan_without_limit)
    # A page that sends no town can't show a question.
    assert search.post("/api/search", json={"text": "छत्री", "origin": PHALTAN}).json()["questions"] == 0
    body = search.post("/api/search", json={"text": "छत्री", "town": "baramati"}).json()
    assert body["questions"] == 1 and rooms[body["run_id"]].questions[0].about == "budget"
    wrong = search.post("/api/search", json={"text": "छत्री", "town": "satara"})
    assert wrong.status_code == 400 and "only pune, phaltan, baramati" in wrong.json()["error"]["message"]

    log = RunLog("run_q", tmp_path)
    log.emit("run.started", buyer_lang="mr-IN", origin=PHALTAN, synthetic_shopkeeper=True)
    options = [{"id": "up-to-800", "label": "₹800"}, {"id": "any", "label": "?"}]
    log.emit("brief.question", question_id="q-price", about="budget", text="?", options=options)
    url = "/api/search/run_q"
    assert search.post(f"{url}/start").json()["error"]["code"] == "no_plan_yet"
    for bad, code in [({"option_id": "x"}, 404), ({}, 400), ({"option_id": "any", "text": "a"}, 400)]:
        assert search.post(f"{url}/reply", json={"question_id": "q-price", **bad}).status_code == code
    chosen = {"question_id": "q-price", "option_id": "up-to-800"}
    assert search.post(f"{url}/reply", json=chosen).status_code == 200
    assert search.post(f"{url}/skip").status_code == 200
    assert search.told == [{"type": "reply", **chosen}, {"type": "skip"}]
    log.emit("brief.answer", question_id="q-price", answer="₹800", option_id="up-to-800")
    assert search.post(f"{url}/reply", json=chosen).status_code == 200  # pressed twice
    assert search.post(f"{url}/reply", json={**chosen, "option_id": "any"}).status_code == 409
    assert search.post(f"{url}/start").status_code == 409  # still planning
    log.emit("brief.set", item="छत्री", must_have=[], area={**PHALTAN, "radius_km": 5}, source="text")
    assert search.post(f"{url}/start").status_code == 200


async def plan_without_limit(*_: object, **limits: Any) -> SearchOrder:  # noqa: ANN401
    return ORDER.model_copy(update={"brief": DEMO.model_copy(update={"budget_inr": None})})


SOUND = {"content": b"OPUS", "headers": {"Content-Type": "audio/webm;codecs=opus"}}


@pytest.fixture
def heard(monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
    mock = AsyncMock(return_value=Dictated("5 लिटरचा प्रेशर कुकर पाहिजे।", "mr-IN", 4.2))
    monkeypatch.setattr(module, "dictate", mock)
    return mock


def test_dictate(client: TestClient, heard: AsyncMock, tmp_path: Path) -> None:
    response = client.post("/api/dictate", **SOUND)
    assert response.json() == {"text": "5 लिटरचा प्रेशर कुकर पाहिजे", "lang": "mr-IN"}
    assert heard.await_args.args[1:] == (b"OPUS", "audio/webm")
    kept = [path for path in tmp_path.rglob("*") if path.is_file()]
    assert all(b"OPUS" not in path.read_bytes() for path in kept)


@pytest.mark.parametrize(
    ("body", "status", "code"),
    [
        ({"content": b"x", "headers": {"Content-Type": "text/plain"}}, 415, "wrong_type"),
        ({"content": b"", "headers": {"Content-Type": "audio/webm"}}, 400, "invalid_request"),
        ({"content": b"x" * 1_000_001, "headers": {"Content-Type": "audio/webm"}}, 413, "too_big"),
    ],
)
def test_dictate_refuses_before_it_costs_anything(
    client: TestClient, heard: AsyncMock, body: dict, status: int, code: str
) -> None:
    response = client.post("/api/dictate", **body)
    assert (response.status_code, response.json()["error"]["code"]) == (status, code)
    heard.assert_not_awaited()


def test_dictate_when_it_goes_wrong(client: TestClient, heard: AsyncMock) -> None:
    request = httpx.Request("POST", "https://api.sarvam.ai/v2/dictate")

    def answer(status: int) -> httpx.HTTPStatusError:
        return httpx.HTTPStatusError("no", request=request, response=httpx.Response(status, request=request))

    for wrong, status, code in (
        (Dictated("", None, 3), 422, "not_heard"),
        (Dictated("a long story", "en-IN", 22), 413, "too_long"),
        (answer(400), 422, "not_heard"),
        (answer(429), 503, "unavailable"),
        (httpx.ConnectError("down"), 503, "unavailable"),
    ):
        heard.side_effect = [wrong]
        response = client.post("/api/dictate", **SOUND)
        assert (response.status_code, response.json()["error"]["code"]) == (status, code)


def test_dictate_limits(client: TestClient, heard: AsyncMock, monkeypatch: pytest.MonkeyPatch) -> None:
    for _ in range(settings.DICTATIONS_PER_VISITOR):
        assert client.post("/api/dictate", **SOUND).status_code == 200
    error = client.post("/api/dictate", **SOUND).json()["error"]
    assert error["code"] == "rate_limited" and error["retry_after_s"] > 0
    monkeypatch.setattr(settings, "DICTATIONS_PER_DAY", settings.DICTATIONS_PER_VISITOR)
    monkeypatch.setattr(module, "visitor_id", lambda _: "somebody else")
    assert client.post("/api/dictate", **SOUND).json()["error"]["code"] == "daily_cap"
