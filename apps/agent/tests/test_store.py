"""Files and Supabase have to behave alike.

The Supabase half needs a database with the migration in it, so it runs only with REACHABLE_TEST_SUPABASE_URL
and REACHABLE_TEST_SUPABASE_KEY set. It deletes what it makes.
"""

import asyncio
import json
import os
import secrets
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest

from reachable.events import dump_event
from reachable.runlog import RunLog
from reachable.store import DailyLimit, Feed, FileStore, KeptCall, Quota, Store, SupabaseStore, open_store

TEST_URL, TEST_KEY = (os.environ.get(f"REACHABLE_TEST_SUPABASE_{name}") for name in ("URL", "KEY"))
needs_database = pytest.mark.skipif(not (TEST_URL and TEST_KEY), reason="no test database")
RUN = f"run_test_{secrets.token_hex(4)}"
WHO = secrets.token_hex(4)


@pytest.fixture(params=["files", pytest.param("supabase", marks=needs_database)])
async def store(request: pytest.FixtureRequest, tmp_path: Path) -> AsyncIterator[Store]:
    store = FileStore(tmp_path) if request.param == "files" else SupabaseStore(TEST_URL, TEST_KEY)
    yield store
    await store.drop_run(RUN)
    await store.aclose()


def events(store: Store, count: int) -> list[str]:
    """As the agent makes them: with files, the log writes them itself."""
    lines: list[str] = []
    log = RunLog(RUN, store.log_directory, lines.append)
    for n in range(count):
        log.emit(
            "call.turn",
            call_id="call-1",
            turn_id=f"t{n}",
            speaker="agent",
            lang="mr-IN",
            text="हो, ₹१३५०",
            final=True,
        )
    log.emit("verdict.set", lead_id="lead-1", call_id="call-1", has_item="unknown", p_yes=None)
    return lines


async def test_a_run_comes_back_as_it_was(store: Store) -> None:
    assert await store.read(RUN) is None
    await store.open_run(RUN, "try")
    assert await store.read(RUN) == []  # nobody has begun, but it exists
    lines = events(store, 1200)  # more than Supabase returns in one answer
    await store.add(RUN, lines)
    await store.add(RUN, lines[-3:])  # a second try, after a timeout
    assert [dump_event(event) for event in await store.read(RUN)] == lines
    assert [event.seq for event in await store.read(RUN, 1199)] == [1200, 1201]
    await store.save_cost(RUN, {"agent": {"rupees": 1.2}})
    await store.drop_run(RUN)
    assert await store.read(RUN) is None


async def test_the_sound_of_a_call_goes_with_its_run(store: Store) -> None:
    await store.open_run(RUN, "demo")
    assert await store.read_calls(RUN) == {}
    kept = {"call-1": KeptCall("simulated", bytes(range(256)) * 900), "call-2": KeptCall("visitor"),
            "call-3": KeptCall("simulated")}  # fmt: skip
    for call_id, call in kept.items():
        await store.keep_call(RUN, call_id, call)
    await store.keep_call(RUN, "call-2", kept["call-2"])  # a second try
    assert await store.read_calls(RUN) == kept
    await store.drop_run(RUN)
    assert await store.read_calls(RUN) == {}
    if isinstance(store, FileStore):
        assert not list(store.log_directory.glob("run_*"))


def quota(visitor_max: int, all_max: int | None = None) -> Quota:
    today = datetime.now(UTC) - timedelta(hours=1)
    return Quota("plan", visitor_max, today, all_max, today)


async def test_limits(store: Store) -> None:
    assert await store.reserve(quota(2), WHO, None, count=False) == 2
    assert await store.reserve(quota(2), WHO, RUN) == 1
    assert await store.reserve(quota(2), WHO, RUN) == 1  # the same run again
    with pytest.raises(DailyLimit) as everyone:
        await store.reserve(quota(2, all_max=1), WHO, None)
    assert everyone.value.scope == "everyone"
    with pytest.raises(DailyLimit) as visitor:
        await store.reserve(quota(1), WHO, None)
    assert visitor.value.scope == "visitor"
    assert await store.reserve(quota(1), WHO + "x", None, count=False) == 1
    await store.give_back(RUN)
    assert await store.reserve(quota(2), WHO, None, count=False) == 2


async def test_two_tabs_cannot_both_take_the_last_one(store: Store) -> None:
    who = secrets.token_hex(4)
    runs = [f"{RUN}_{n}" for n in range(8)]
    took = await asyncio.gather(*(store.reserve(quota(3), who, run) for run in runs), return_exceptions=True)
    for run in runs:
        await store.give_back(run)
    assert sum(isinstance(t, int) for t in took) == 3 and sum(isinstance(t, DailyLimit) for t in took) == 5


@needs_database
async def test_expired_runs_are_refused_and_then_deleted() -> None:
    store = SupabaseStore(TEST_URL, TEST_KEY)
    await store.open_run(RUN, "try")
    await store.add(RUN, events(store, 1))
    await store._send(
        "PATCH", "runs", params={"id": f"eq.{RUN}"}, json={"expires_at": "2026-01-01T00:00:00Z"}
    )
    assert await store.read(RUN) is None
    await store.forget_old()
    for table, column in (("runs", "id"), ("run_events", "run")):
        assert (await store._send("GET", table, params={column: f"eq.{RUN}"})).json() == []
    await store.aclose()


async def test_an_area_is_kept_for_a_day_and_replaced(store: Store) -> None:
    key = f"{secrets.randbelow(90)}.{secrets.randbelow(1000):03d},99.999"  # nowhere real: tests can't collide
    later = datetime.now(UTC) + timedelta(hours=24)
    assert await store.read_area(key) is None
    await store.keep_area(key, {"response": {"id": key, "name": "ପୁରୀ"}, "town": {"shops": []}}, later)
    assert await store.read_area(key) == {"response": {"id": key, "name": "ପୁରୀ"}, "town": {"shops": []}}
    await store.keep_area(
        key, {"response": {"id": key}, "town": {}}, datetime.now(UTC) - timedelta(seconds=1)
    )
    assert await store.read_area(key) is None  # the rebuild replaced it, and that one is past its time
    await store.forget_old()
    with pytest.raises(ValueError):
        await FileStore(Path("x")).read_area("../runs")


async def test_an_area_goes_to_supabase_as_an_upsert() -> None:
    seen: list[httpx.Request] = []

    def supabase(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(201) if request.method == "POST" and "rpc" not in request.url.path else (
            httpx.Response(200, json=None))  # fmt: skip

    store = SupabaseStore("https://x.supabase.co/", "sb_secret_x", httpx.MockTransport(supabase))
    await store.keep_area("11.018,76.968", {"response": {}, "town": {}}, datetime(2026, 12, 28, tzinfo=UTC))
    assert await store.read_area("11.018,76.968") is None
    kept, read = seen
    assert kept.url.path == "/rest/v1/areas" and kept.url.params["on_conflict"] == "key"
    assert "merge-duplicates" in kept.headers["prefer"]
    assert json.loads(kept.content) == {"key": "11.018,76.968", "built": {"response": {}, "town": {}},
                                        "expires_at": "2026-12-28T00:00:00+00:00"}  # fmt: skip
    assert read.url.path == "/rest/v1/rpc/read_area" and json.loads(read.content) == {
        "p_key": "11.018,76.968"
    }
    await store.aclose()


async def test_the_key_is_sent_where_supabase_wants_it() -> None:
    seen: list[httpx.Request] = []

    def supabase(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(201)

    store = SupabaseStore("https://x.supabase.co/", "sb_secret_x", httpx.MockTransport(supabase))
    await store.add("run_x", events(store, 0))
    [request] = seen
    assert request.url.path == "/rest/v1/run_events" and request.headers["apikey"] == "sb_secret_x"
    assert "authorization" not in request.headers and "ignore-duplicates" in request.headers["prefer"]
    [row] = json.loads(request.content)
    assert row["payload"]["type"] == row["type"] == "verdict.set" and row["payload"]["p_yes"] is None


class Flaky:
    """A store that fails for a while."""

    def __init__(self, failures: int) -> None:
        self.failures, self.saved = failures, []

    async def add(self, _: str, lines: list[str]) -> None:
        if self.failures:
            self.failures -= 1
            raise httpx.ConnectError("down")
        self.saved += lines


async def test_the_room_gets_events_while_the_store_is_down(monkeypatch: pytest.MonkeyPatch) -> None:
    store, sent = Flaky(2), []

    async def send(line: str) -> None:
        sent.append(line)

    feed = Feed(store, "run_x", send)
    for line in "abc":
        feed.publish(line)
        await asyncio.sleep(0.01)
    assert sent == ["a", "b", "c"] and store.saved == ["a", "b", "c"]
    await feed.aclose()


async def test_what_was_not_stored_is_tried_again_at_the_end() -> None:
    async def send(_: str) -> None:
        raise ConnectionError  # and a room that is gone doesn't matter

    store = Flaky(1)
    feed = Feed(store, "run_x", send)
    feed.publish("a")
    await feed.aclose()
    assert store.saved == ["a"]


def test_half_a_setup_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    def setup(**env: Any) -> None:  # noqa: ANN401
        for name in ("SUPABASE_URL", "SUPABASE_SECRET_KEY", "REACHABLE_NEEDS_SUPABASE"):
            monkeypatch.delenv(name, raising=False)
        for name, value in env.items():
            monkeypatch.setenv(name, value)

    setup()
    assert isinstance(open_store(), FileStore)
    setup(SUPABASE_URL="https://x.supabase.co", SUPABASE_SECRET_KEY="x")
    assert isinstance(open_store(), SupabaseStore)
    for wrong in ({"SUPABASE_URL": "https://x.supabase.co"}, {"REACHABLE_NEEDS_SUPABASE": "1"}):
        setup(**wrong)
        with pytest.raises(RuntimeError, match="SUPABASE_URL"):
            open_store()
