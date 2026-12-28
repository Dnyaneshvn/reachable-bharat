"""Where runs live, so that the API and the agent can be on different machines.

With `SUPABASE_URL` set, in Supabase (`supabase/migrations`), over its HTTPS Data API: nothing to pool, and
the API on Vercel needs no database driver. Without it, in files and SQLite here, for development.
"""

import asyncio
import base64
import json
import logging
import os
import re
import sqlite3
import time
from collections.abc import Awaitable, Callable, Iterator
from contextlib import closing, contextmanager, suppress
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Literal, Protocol

import httpx

from reachable import settings
from reachable.events import RunEvent, parse_event
from reachable.runlog import read_events

logger = logging.getLogger("reachable.store")

Kind = Literal["demo", "try", "phone"]
KEEP = timedelta(hours=24)  # the migration says the same
_AREA_KEY = r"-?\d{1,3}\.\d{3},-?\d{1,3}\.\d{3}"  # as `anywhere.area.area_id` writes it, and the table checks


@dataclass(frozen=True)
class KeptCall:
    """Who answered, which no event says, and what it sounded like if that wasn't a visitor."""

    answered_by: Literal["simulated", "visitor"]
    sound: bytes | None = None  # Ogg Opus: the shop left, the agent right

    def __post_init__(self) -> None:
        if self.answered_by == "visitor" and self.sound:
            raise ValueError("a visitor is never recorded")


@dataclass(frozen=True)
class Quota:
    """How many uses one visitor, and everybody together, get since when. None is no limit."""

    kind: Literal[
        "plan",
        "demo",
        "try",
        "dictate",
        "photo",
        "place",
        "area",
        "new-area",
        "phone",
        "request",
        "invite",
        "invited",
    ]
    visitor_max: int
    visitor_since: datetime
    all_max: int | None
    all_since: datetime


class DailyLimit(Exception):
    def __init__(self, scope: str) -> None:
        super().__init__(scope)
        self.scope = scope  # "visitor" or "everyone"


class Store(Protocol):
    log_directory: Path | None
    """Where `RunLog` should keep a file, if this store reads files."""

    async def open_run(self, run_id: str, kind: Kind) -> None: ...

    async def drop_run(self, run_id: str) -> None:
        """It never got going: the run, and whatever it counted towards."""

    async def add(self, run_id: str, lines: list[str]) -> None:
        """Adding the same events again changes nothing."""

    async def read(self, run_id: str, after: int = 0) -> list[RunEvent] | None:
        """None if there is no such run, or no longer."""

    async def save_cost(self, run_id: str, cost: dict[str, Any]) -> None: ...

    async def keep_call(self, run_id: str, call_id: str, call: KeptCall) -> None: ...

    async def read_calls(self, run_id: str) -> dict[str, KeptCall]:
        """By call_id. A call that isn't in it is one nobody knows about."""

    async def reserve(self, quota: Quota, visitor: str, run_id: str | None, *, count: bool = True) -> int:
        """Checks and counts in one step. Returns how many the visitor has left, or raises `DailyLimit`."""

    async def give_back(self, run_id: str) -> None: ...

    async def read_area(self, key: str) -> dict[str, Any] | None:
        """A built area (`anywhere/service.py`), or None if there is none or it is past its time."""

    async def keep_area(self, key: str, built: dict[str, Any], expires_at: datetime) -> None:
        """Replaces one with the same key: a rebuild after it expired."""

    async def forget_old(self) -> None: ...

    async def check(self) -> None:
        """Raises if the store can't be used."""

    async def aclose(self) -> None: ...


class SupabaseStore:
    log_directory = None

    def __init__(self, url: str, key: str, transport: httpx.AsyncBaseTransport | None = None) -> None:
        # Secret keys go in `apikey` and not in `Authorization`: they aren't JWTs.
        self._http = httpx.AsyncClient(
            base_url=f"{url.rstrip('/')}/rest/v1/", headers={"apikey": key}, timeout=5, transport=transport
        )

    async def _send(self, method: str, path: str, **request: Any) -> httpx.Response:  # noqa: ANN401
        response = await self._http.request(method, path, **request)
        response.raise_for_status()
        return response

    async def _call(self, function: str, **arguments: Any) -> Any:  # noqa: ANN401
        response = await self._send("POST", f"rpc/{function}", json=arguments)
        return response.json() if response.content else None

    async def open_run(self, run_id: str, kind: Kind) -> None:
        await self._send("POST", "runs", json={"id": run_id, "kind": kind})

    async def drop_run(self, run_id: str) -> None:
        await self.give_back(run_id)
        await self._send("DELETE", "runs", params={"id": f"eq.{run_id}"})

    async def add(self, run_id: str, lines: list[str]) -> None:
        events = [json.loads(line) for line in lines]
        rows = [
            {"run": run_id, "seq": e["seq"], "type": e["type"], "at": e["at"], "payload": e} for e in events
        ]
        # After a timeout nobody knows whether the first try arrived.
        await self._send(
            "POST", "run_events", params={"on_conflict": "run,seq"}, json=rows,
            headers={"Prefer": "resolution=ignore-duplicates,return=minimal"},
        )  # fmt: skip

    async def read(self, run_id: str, after: int = 0) -> list[RunEvent] | None:
        found = await self._call("read_run", p_run=run_id, p_after=after)
        return None if found is None else [parse_event(json.dumps(event)) for event in found]

    async def save_cost(self, run_id: str, cost: dict[str, Any]) -> None:
        await self._send("PATCH", "runs", params={"id": f"eq.{run_id}"}, json={"cost": cost})

    async def keep_call(self, run_id: str, call_id: str, call: KeptCall) -> None:
        row = {"run": run_id, "call_id": call_id, "answered_by": call.answered_by}
        if call.sound:
            row["sound"] = f"\\x{call.sound.hex()}"  # how Postgres writes bytes
        await self._send(
            "POST", "run_calls", params={"on_conflict": "run,call_id"}, json=row, timeout=20,
            headers={"Prefer": "resolution=ignore-duplicates,return=minimal"},
        )  # fmt: skip

    async def read_calls(self, run_id: str) -> dict[str, KeptCall]:
        found = await self._call("read_calls", p_run=run_id) or {}
        return {
            call_id: KeptCall(call["answered_by"], base64.b64decode(call["sound"] or "") or None)
            for call_id, call in found.items()
        }

    async def reserve(self, quota: Quota, visitor: str, run_id: str | None, *, count: bool = True) -> int:
        answer = await self._call(
            "reserve", p_kind=quota.kind, p_visitor=visitor, p_run=run_id, p_visitor_max=quota.visitor_max,
            p_visitor_since=quota.visitor_since.isoformat(), p_all_max=quota.all_max,
            p_all_since=quota.all_since.isoformat(), p_count=count,
        )  # fmt: skip
        if answer["refused"]:
            raise DailyLimit(answer["refused"])
        return answer["left"]

    async def give_back(self, run_id: str) -> None:
        await self._send("DELETE", "uses", params={"run": f"eq.{run_id}"})

    async def read_area(self, key: str) -> dict[str, Any] | None:
        return await self._call("read_area", p_key=key)

    async def keep_area(self, key: str, built: dict[str, Any], expires_at: datetime) -> None:
        row = {"key": key, "built": built, "expires_at": expires_at.isoformat()}
        await self._send(
            "POST", "areas", params={"on_conflict": "key"}, json=row, timeout=20,
            headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
        )  # fmt: skip

    async def forget_old(self) -> None:
        await self._call("forget_old_runs")  # areas too

    async def check(self) -> None:
        await self._send("GET", "runs", params={"select": "id", "limit": "1"})

    async def aclose(self) -> None:
        await self._http.aclose()


class FileStore:
    """One machine only. `RunLog` writes the events, and an empty file is a run nobody has begun."""

    def __init__(self, directory: Path) -> None:
        self.log_directory = directory

    def _path(self, run_id: str) -> Path:
        if not re.fullmatch(r"run_[A-Za-z0-9_-]{1,60}", run_id):
            raise ValueError("not a run ID")
        return self.log_directory / f"{run_id}.jsonl"

    @staticmethod
    def _expired(path: Path) -> bool:
        """Counted from the last event. Linux doesn't say when a file was created."""
        return path.stat().st_mtime < time.time() - KEEP.total_seconds()

    async def open_run(self, run_id: str, kind: Kind) -> None:
        self.log_directory.mkdir(parents=True, exist_ok=True)
        self._path(run_id).touch()

    async def drop_run(self, run_id: str) -> None:
        await self.give_back(run_id)
        for path in self.log_directory.glob(f"{self._path(run_id).stem}.*"):
            path.unlink()

    async def add(self, run_id: str, lines: list[str]) -> None:
        """`RunLog` has done it."""

    async def read(self, run_id: str, after: int = 0) -> list[RunEvent] | None:
        with suppress(ValueError, FileNotFoundError):
            if not self._expired(path := self._path(run_id)):
                return [event for event in read_events(path) if event.seq > after]
        return None

    async def save_cost(self, run_id: str, cost: dict[str, Any]) -> None:
        self._path(run_id).with_suffix(".cost.json").write_text(json.dumps(cost) + "\n", encoding="utf-8")

    async def keep_call(self, run_id: str, call_id: str, call: KeptCall) -> None:
        run = self._path(run_id)
        if call.sound:
            run.with_suffix(f".{call_id}.ogg").write_bytes(call.sound)
        path = run.with_suffix(".calls.json")
        known = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        path.write_text(json.dumps({**known, call_id: call.answered_by}) + "\n", encoding="utf-8")

    async def read_calls(self, run_id: str) -> dict[str, KeptCall]:
        run = self._path(run_id)
        path = run.with_suffix(".calls.json")
        if not path.exists() or self._expired(path):
            return {}
        calls = {}
        for call_id, by in json.loads(path.read_text(encoding="utf-8")).items():
            sound = run.with_suffix(f".{call_id}.ogg")
            calls[call_id] = KeptCall(by, sound.read_bytes() if sound.exists() else None)
        return calls

    @contextmanager
    def _uses(self) -> Iterator[sqlite3.Connection]:
        """Checked and counted under one lock, so two tabs can't both take the last one."""
        self.log_directory.mkdir(parents=True, exist_ok=True)
        path = self.log_directory / "limits.sqlite"
        with closing(sqlite3.connect(path, isolation_level=None, timeout=5)) as db:
            db.execute("CREATE TABLE IF NOT EXISTS uses (kind TEXT, visitor TEXT, run TEXT, at REAL)")
            db.execute("BEGIN IMMEDIATE")
            try:
                yield db
                db.execute("COMMIT")
            except BaseException:
                db.execute("ROLLBACK")
                raise

    async def reserve(self, quota: Quota, visitor: str, run_id: str | None, *, count: bool = True) -> int:
        q = quota
        with self._uses() as db:

            def used(where: str, *values: object) -> int:
                found = db.execute(f"SELECT count(*) FROM uses WHERE kind = ? AND {where}", (q.kind, *values))
                return found.fetchone()[0]

            mine = used("visitor = ? AND at >= ?", visitor, q.visitor_since.timestamp())
            if run_id and used("run = ?", run_id):
                return max(q.visitor_max - mine, 0)
            if mine >= q.visitor_max:
                raise DailyLimit("visitor")
            if q.all_max is not None and used("at >= ?", q.all_since.timestamp()) >= q.all_max:
                raise DailyLimit("everyone")
            if count:
                db.execute("INSERT INTO uses VALUES (?, ?, ?, ?)", (q.kind, visitor, run_id, time.time()))
            return q.visitor_max - mine - count

    async def give_back(self, run_id: str) -> None:
        with self._uses() as db:
            db.execute("DELETE FROM uses WHERE run = ?", (run_id,))

    def _area(self, key: str) -> Path:
        if not re.fullmatch(_AREA_KEY, key):
            raise ValueError("not an area key")
        return self.log_directory / "areas" / f"{key.replace(',', '_')}.json"

    @staticmethod
    def _area_expired(kept: dict[str, Any]) -> bool:
        return datetime.fromisoformat(kept["expires_at"]) <= datetime.now(UTC)

    async def read_area(self, key: str) -> dict[str, Any] | None:
        path = self._area(key)
        try:
            kept = json.loads(path.read_text(encoding="utf-8"))
            if not self._area_expired(kept):
                return kept["built"]
        except (FileNotFoundError, ValueError, KeyError, TypeError):
            return None
        with suppress(FileNotFoundError):
            path.unlink()
        return None

    async def keep_area(self, key: str, built: dict[str, Any], expires_at: datetime) -> None:
        path = self._area(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        kept = {"expires_at": expires_at.isoformat(), "built": built}
        part.write_text(json.dumps(kept, ensure_ascii=False), encoding="utf-8")
        os.replace(part, path)  # a reader never sees half of one

    async def forget_old(self) -> None:
        for path in self.log_directory.glob("run_*"):
            with suppress(FileNotFoundError):
                if self._expired(path):
                    path.unlink()
        for path in self.log_directory.glob("areas/*.json"):
            with suppress(FileNotFoundError, ValueError, KeyError, TypeError):
                if self._area_expired(json.loads(path.read_text(encoding="utf-8"))):
                    path.unlink()
        with self._uses() as db:
            db.execute("DELETE FROM uses WHERE at < ?", ((datetime.now(UTC) - 2 * KEEP).timestamp(),))

    async def check(self) -> None:
        self.log_directory.mkdir(parents=True, exist_ok=True)

    async def aclose(self) -> None:
        pass


def open_store() -> Store:
    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SECRET_KEY")
    if url and key:
        return SupabaseStore(url, key)
    if url or key or os.environ.get("REACHABLE_NEEDS_SUPABASE") or settings.ON_VERCEL:
        # Files on a machine nobody else can read look fine until the first visitor waits for an event.
        raise RuntimeError("Set both SUPABASE_URL and SUPABASE_SECRET_KEY. See docs/DEPLOY.md.")
    return FileStore(settings.RUNS)


class Feed:
    """Events to the store, then to the room, in order.

    Stored first, because the API looks there when the buyer answers something they have just seen. If the
    store is slow or down the room still gets them, and they are saved with a later batch.
    """

    WAIT = 2.0

    def __init__(self, store: Store, run_id: str, send: Callable[[str], Awaitable[None]]) -> None:
        self._store, self._run, self._send = store, run_id, send
        self._queue: asyncio.Queue[str] = asyncio.Queue()
        self._unsaved: list[str] = []
        self._task = asyncio.create_task(self._go())

    def publish(self, line: str) -> None:
        self._queue.put_nowait(line)

    async def _go(self) -> None:
        while True:
            batch = [await self._queue.get()]
            while not self._queue.empty():
                batch.append(self._queue.get_nowait())
            self._unsaved += batch
            await self._save(self.WAIT)
            for line in batch:
                try:
                    await self._send(line)
                except Exception:
                    # It is in the store, so a client catches up from GET /events.
                    logger.warning("could not send an event", exc_info=True)
                finally:
                    self._queue.task_done()

    async def _save(self, wait: float) -> bool:
        try:
            await asyncio.wait_for(self._store.add(self._run, self._unsaved), wait)
        except (httpx.HTTPError, TimeoutError) as error:
            logger.warning("%d events not stored yet: %r", len(self._unsaved), error)
            return False
        self._unsaved = []
        return True

    async def aclose(self) -> None:
        with suppress(TimeoutError):
            await asyncio.wait_for(self._queue.join(), 10)
        self._task.cancel()
        for pause in (0.5, 2, 5):
            if not self._unsaved or await self._save(5):
                return
            await asyncio.sleep(pause)
        if self._unsaved:
            logger.error("%s: %d events were never stored", self._run, len(self._unsaved))
