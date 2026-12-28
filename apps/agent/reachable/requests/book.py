"""Where requests are kept: Supabase's `call_requests` in production, files on one machine otherwise.

A row holds the buyer's email and the shop's number. Neither leaves this module except to the owner's approve
(the number, to ring it) and the daily email count. Nothing here logs them.
"""

import asyncio
import json
import os
import re
from contextlib import suppress
from dataclasses import asdict, dataclass, replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Literal, Protocol

from reachable.phone.registry import Registry, digest
from reachable.store import FileStore, Store, SupabaseStore

Status = Literal["waiting", "approved", "declined", "calling", "done", "failed"]
KEEP = timedelta(days=7)  # the migration says the same
REQUEST_ID = re.compile(r"req_[A-Za-z0-9_-]{16}")


@dataclass(frozen=True)
class CallRequest:
    id: str
    created_at: str
    expires_at: str
    status: Status
    name: str
    email: str | None  # none for a referral from the owner's own call
    item: str
    budget_inr: int | None
    place_label: str
    place_lat: float
    place_lng: float
    shop_osm_id: str
    shop_name: str
    shop_address: str | None
    shop_lat: float
    shop_lng: float
    shop_phone: str | None
    language: str
    token_hash: str
    search_id: str | None = None
    invite_id: str | None = None
    waiting_reason: str | None = None
    referring_shop: str | None = None
    run_id: str | None = None
    result: dict[str, Any] | None = None
    updated_at: str | None = None
    unlocated: bool = False
    source: Literal["buyer", "referral", "web"] = "buyer"
    referred_from: str | None = None  # the request, or the owner's run, whose call named this shop

    @classmethod
    def from_row(cls, row: dict[str, Any]) -> "CallRequest":
        known = cls.__dataclass_fields__
        return cls(**{k: v for k, v in row.items() if k in known})


def now() -> datetime:
    return datetime.now(UTC)


class Book(Protocol):
    async def add(self, request: CallRequest) -> None: ...

    async def get(self, request_id: str) -> CallRequest | None:
        """None if there is none, or it has expired."""

    async def all(self) -> list[CallRequest]:
        """Newest first; expired ones left out."""

    async def by_run(self, run_id: str) -> CallRequest | None: ...

    async def move(self, request_id: str, was: tuple[Status, ...], **changes: Any) -> CallRequest | None:  # noqa: ANN401
        """Changes it only if its status is still one of `was`, so two approvals can't both ring."""

    async def emails_since(self, email: str, since: datetime) -> int: ...

    async def forget_old(self) -> None: ...


class SupabaseBook:
    """The table is locked to the secret key (migration `20261228120000_call_requests.sql`)."""

    def __init__(self, store: SupabaseStore) -> None:
        self._send = store._send  # the same client and key as the runs

    async def add(self, request: CallRequest) -> None:
        await self._send("POST", "call_requests", json=asdict(request), headers={"Prefer": "return=minimal"})

    async def _rows(self, **where: str) -> list[CallRequest]:
        params = {"select": "*", "expires_at": f"gt.{now().isoformat()}", **where}
        response = await self._send("GET", "call_requests", params=params)
        return [CallRequest.from_row(r) for r in response.json()]

    async def get(self, request_id: str) -> CallRequest | None:
        found = await self._rows(id=f"eq.{request_id}")
        return found[0] if found else None

    async def all(self) -> list[CallRequest]:
        return await self._rows(order="created_at.desc", limit="200")

    async def by_run(self, run_id: str) -> CallRequest | None:
        found = await self._rows(run_id=f"eq.{run_id}")
        return found[0] if found else None

    async def move(self, request_id: str, was: tuple[Status, ...], **changes: Any) -> CallRequest | None:  # noqa: ANN401
        changes["updated_at"] = now().isoformat()
        response = await self._send(
            "PATCH", "call_requests", json=changes, headers={"Prefer": "return=representation"},
            params={"id": f"eq.{request_id}", "status": f"in.({','.join(was)})"},
        )  # fmt: skip
        rows = response.json()
        return CallRequest.from_row(rows[0]) if rows else None

    async def emails_since(self, email: str, since: datetime) -> int:
        params = {"select": "id", "email": f"eq.{email}", "created_at": f"gte.{since.isoformat()}"}
        return len((await self._send("GET", "call_requests", params=params)).json())

    async def forget_old(self) -> None:
        pass  # `forget_old_runs`, every 10 minutes in Supabase, takes them and their runs


class FileBook:
    """One file each, next to the runs."""

    def __init__(self, store: FileStore) -> None:
        self.store = store
        self.directory = store.log_directory / "requests"
        self._lock = asyncio.Lock()
        # Match migration 7 for calls placed before the local dial ledger existed.
        if self.directory.exists():
            with Registry(store).local() as db:
                for path in self.directory.glob("req_*.json"):
                    row = self._read(path)
                    if not row or not row.shop_phone or not row.run_id:
                        continue
                    if row.status in ("calling", "done", "failed"):
                        db.execute(
                            "insert or ignore into phone_dials values (?,?,?,1,?)",
                            (
                                row.run_id,
                                digest(row.shop_phone),
                                row.updated_at or row.created_at,
                                row.invite_id,
                            ),
                        )

    def _path(self, request_id: str) -> Path:
        if not REQUEST_ID.fullmatch(request_id):
            raise ValueError("not a request id")
        return self.directory / f"{request_id}.json"

    def _read(self, path: Path) -> CallRequest | None:
        try:
            found = CallRequest.from_row(json.loads(path.read_text(encoding="utf-8")))
        except (FileNotFoundError, ValueError, TypeError):
            return None
        return found if datetime.fromisoformat(found.expires_at) > now() else None

    def _write(self, request: CallRequest) -> None:
        path = self._path(request.id)
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        part.write_text(json.dumps(asdict(request), ensure_ascii=False), encoding="utf-8")
        os.replace(part, path)

    async def add(self, request: CallRequest) -> None:
        async with self._lock:
            self._write(request)

    async def get(self, request_id: str) -> CallRequest | None:
        return self._read(self._path(request_id)) if REQUEST_ID.fullmatch(request_id) else None

    async def all(self) -> list[CallRequest]:
        found = [r for p in self.directory.glob("req_*.json") if (r := self._read(p))]
        return sorted(found, key=lambda r: r.created_at, reverse=True)

    async def by_run(self, run_id: str) -> CallRequest | None:
        return next((r for r in await self.all() if r.run_id == run_id), None)

    async def move(self, request_id: str, was: tuple[Status, ...], **changes: Any) -> CallRequest | None:  # noqa: ANN401
        async with self._lock:
            found = await self.get(request_id)
            if found is None or found.status not in was:
                return None
            moved = replace(found, **changes, updated_at=now().isoformat())
            self._write(moved)
            return moved

    async def emails_since(self, email: str, since: datetime) -> int:
        found = (r for p in self.directory.glob("req_*.json") if (r := self._read(p)))
        return sum(1 for r in found if r.email == email and datetime.fromisoformat(r.created_at) >= since)

    async def forget_old(self) -> None:
        """Expired requests, and the runs of their calls."""
        with Registry(self.store).local():
            pass  # also expire private queues on a quiet server
        for path in self.directory.glob("req_*.json"):
            with suppress(FileNotFoundError, ValueError, TypeError, KeyError):
                row = json.loads(path.read_text(encoding="utf-8"))
                if datetime.fromisoformat(row["expires_at"]) <= now():
                    if row.get("run_id"):
                        await self.store.drop_run(row["run_id"])
                    path.unlink()


def open_book(store: Store) -> Book:
    if isinstance(store, SupabaseStore):
        return SupabaseBook(store)
    if isinstance(store, FileStore):
        return FileBook(store)
    raise TypeError(f"no requests for {type(store).__name__}")
