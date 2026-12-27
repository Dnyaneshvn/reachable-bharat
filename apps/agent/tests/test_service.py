"""The service key for scheduled searches (`api/service.py`, `docs/COWORK.md`)."""

# ruff: noqa: F811  (the fixtures from test_api.py are imported, then asked for by name)

import os
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from test_api import ORDER, client, plan_without_limit, planned, rooms, search  # noqa: F401  (fixtures)
from test_search import DEAR, IN_KATRAJ, IN_PUNE, Town

from reachable import settings
from reachable.api import app as module
from reachable.runlog import RunLog
from reachable.search.desk import SKIPPED, Desk
from reachable.search.loop import begin

KEY = "test-service-key-0123456789abcdef"
WITH_KEY = {"Authorization": f"Bearer {KEY}"}


@pytest.fixture(autouse=True)
def service_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("REACHABLE_SERVICE_KEY", KEY)
    monkeypatch.delenv("REACHABLE_SERVICE_SEARCHES", raising=False)


def starts(search: TestClient, tmp_path: Path, count: int, headers: dict[str, str], tag: str) -> list[int]:
    urls = [planned(tmp_path, f"run_{tag}{n}") for n in range(count)]
    return [search.post(url, headers=headers).status_code for url in urls]


def test_the_key_has_its_own_limit_and_not_the_address(search: TestClient, tmp_path: Path) -> None:
    # Every schedule on Sarvam comes from the same few addresses. The address's own two are untouched.
    assert search.post("/api/search", json={"text": "छत्री"}, headers=WITH_KEY).json()["searches_left"] == 5
    assert starts(search, tmp_path, 6, WITH_KEY, "k") == [200] * 5 + [429]
    assert starts(search, tmp_path, 3, {}, "a") == [200, 200, 429]


def test_the_limit_for_the_key_can_be_set(
    search: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("REACHABLE_SERVICE_SEARCHES", "1")
    assert starts(search, tmp_path, 2, WITH_KEY, "k") == [200, 429]


def test_the_daily_cap_still_counts_the_key(
    search: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "SEARCHES_PER_DAY", 3)
    monkeypatch.setattr(module, "visitor_id", lambda _: os.urandom(4).hex())  # every page a new visitor
    assert starts(search, tmp_path, 2, {}, "a") == [200, 200]
    answers = [search.post(planned(tmp_path, f"run_k{n}"), headers=WITH_KEY) for n in range(2)]
    assert [a.status_code for a in answers] == [200, 429]
    assert answers[-1].json()["error"]["code"] == "daily_cap"
    assert starts(search, tmp_path, 1, {}, "b") == [429]  # and the key's search counted for everybody


@pytest.mark.parametrize("sent", ["Bearer wrong", f"Basic {KEY}", "Bearer ", f"Bearer {KEY}x", KEY])
def test_a_wrong_key_is_refused_not_counted_by_address(search: TestClient, sent: str) -> None:
    response = search.post("/api/search", json={"text": "छत्री"}, headers={"Authorization": sent})
    assert (response.status_code, response.json()["error"]["code"]) == (401, "wrong_key")
    assert KEY not in response.text


def test_no_key_on_the_server_means_no_key_works(search: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("REACHABLE_SERVICE_KEY")
    assert (
        search.post("/api/search", json={"text": "छत्री"}, headers={"Authorization": "Bearer "}).status_code
        == 401
    )
    assert search.post("/api/search", json={"text": "छत्री"}).json()["searches_left"] == 2


def test_without_the_key_nothing_changes(
    search: TestClient,
    rooms: dict[str, Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def gaps(*_: object) -> dict:
        return {"price_from": 400, "price_to": 1500}

    monkeypatch.setattr(module, "look_for_gaps", gaps)
    monkeypatch.setattr(module, "plan", plan_without_limit)
    body = search.post("/api/search", json={"text": "छत्री", "town": "pune"}).json()
    order = rooms[body["run_id"]]
    assert (body["searches_left"], body["questions"], order.started_by) == (2, 1, None)


def test_a_search_with_the_key_asks_nothing_and_says_who_started_it(
    search: TestClient,
    rooms: dict[str, Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def gaps(*_: object) -> dict:
        raise AssertionError("a scheduled search has its answers already, so 105B isn't asked for gaps")

    monkeypatch.setattr(module, "look_for_gaps", gaps)
    monkeypatch.setattr(module, "plan", plan_without_limit)
    body = search.post("/api/search", json={"text": "छत्री", "town": "pune"}, headers=WITH_KEY).json()
    order = rooms[body["run_id"]]
    assert (body["questions"], order.questions, order.started_by) == (0, [], "cowork")


# --- the run itself ---------------------------------------------------------------------------------------


async def test_nobody_watching_declines_every_proposal_and_says_so(tmp_path: Path) -> None:
    town = Town(tmp_path)
    town.desk = Desk(unattended=True)
    went = town.search(
        DEAR, [*IN_PUNE, *IN_KATRAJ], budget=3000, town="Pune", unlikely=("sukhnivas-general",)
    )
    assert await went == "declined"
    assert town.rang == ["bhakkam-hardware", "ranvata-hardware"]  # never Katraj on its own
    (asked,) = town.of("proposal.raised")
    (answered,) = town.of("proposal.answered")
    assert (answered.proposal_id, answered.accepted, answered.automatic) == (asked.proposal_id, False, True)
    # The report can still tell the buyer what going farther would find.
    assert "Katraj" in asked.message_en and "₹4,200" in town.of("summary.ready")[0].text_en
    assert [e.type for e in town.log.events[-3:]] == ["proposal.answered", "summary.ready", "run.ended"]


async def test_a_person_answering_is_not_automatic(tmp_path: Path) -> None:
    town = Town(tmp_path)
    assert (
        await town.search(DEAR, [*IN_PUNE, *IN_KATRAJ], budget=3000, town="Pune", buyer=False) == "declined"
    )
    (answered,) = town.of("proposal.answered")
    assert answered.automatic is None and "automatic" not in answered.model_dump()


async def test_nobody_watching_skips_questions() -> None:
    assert await Desk(unattended=True).ask_question("q-size") is SKIPPED


def test_the_run_says_it_was_a_repeat(tmp_path: Path) -> None:
    log = RunLog("run_r", tmp_path)
    begin(log, ORDER.model_copy(update={"started_by": "cowork"}))
    begin(log, ORDER)
    assert [e.started_by for e in log.events] == ["cowork", None]
