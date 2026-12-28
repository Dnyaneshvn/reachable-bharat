"""Invites, permanent stops and a week of dial hashes. File mode uses the quota SQLite transaction."""

import hashlib
import sqlite3
from collections import Counter
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta

from reachable.store import FileStore, Store, SupabaseStore


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def stamp(days: int = 0) -> str:
    return (datetime.now(UTC) - timedelta(days=days)).isoformat()


@dataclass(frozen=True)
class Invite:
    id: str
    label: str
    kind: str
    per_day: int
    token_hash: str
    created_at: str
    switched_off_at: str | None = None
    last_used_at: str | None = None


class Registry:
    def __init__(self, store: Store) -> None:
        self.store = store
        self.remote = store if isinstance(store, SupabaseStore) else None

    @contextmanager
    def local(self) -> Iterator[sqlite3.Connection]:
        assert isinstance(self.store, FileStore)
        with self.store._uses() as db:
            db.row_factory = sqlite3.Row
            db.execute("""create table if not exists invites (
                id text primary key, label text, kind text, per_day integer, token_hash text unique,
                created_at text, switched_off_at text, last_used_at text)""")
            db.execute("""create table if not exists call_stops (
                number_hash text primary key, created_at text, how text)""")
            db.execute("""create table if not exists phone_dials (
                run_id text primary key, number_hash text, at text, shop integer, invite_id text)""")
            db.execute("delete from phone_dials where at <= ?", (stamp(7),))
            db.execute("""create table if not exists real_searches (
                id text primary key, version integer, data text, expires_at text)""")
            db.execute("delete from real_searches where expires_at <= ?", (stamp(),))
            db.execute("""create table if not exists access_requests (
                id text primary key, created_at text, name text, email text, note text,
                status text default 'waiting', token_hash text, invite_hash text, invite_id text,
                decided_at text, day text, unique(email,day))""")
            if "place" not in {r["name"] for r in db.execute("pragma table_info(access_requests)")}:
                db.execute("alter table access_requests add column place text")
            yield db

    async def add(self, invite: Invite) -> None:
        if self.remote:
            await self.remote._send("POST", "invites", json=asdict(invite))
        else:
            with self.local() as db:
                db.execute("insert into invites values (?,?,?,?,?,?,?,?)", tuple(asdict(invite).values()))

    async def invites(self, token: str | None = None) -> list[Invite]:
        if self.remote:
            params = {"order": "created_at.desc"}
            if token is not None:
                params["token_hash"] = f"eq.{digest(token)}"
            rows = (await self.remote._send("GET", "invites", params=params)).json()
            return [Invite(**r) for r in rows]
        with self.local() as db:
            rows = (
                db.execute("select * from invites order by created_at desc")
                if token is None
                else (db.execute("select * from invites where token_hash = ?", (digest(token),)))
            )
            return [Invite(**r) for r in rows]

    async def mark(self, invite_id: str, *, off: bool) -> bool:
        field = "switched_off_at" if off else "last_used_at"
        if self.remote:
            result = await self.remote._send(
                "PATCH",
                "invites",
                params={"id": f"eq.{invite_id}"},
                json={field: stamp()},
                headers={"Prefer": "return=representation"},
            )
            return bool(result.json())
        with self.local() as db:
            return bool(
                db.execute(f"update invites set {field} = ? where id = ?", (stamp(), invite_id)).rowcount
            )

    async def counts(self, day: datetime) -> Counter[str]:
        if self.remote:
            params = {"select": "invite_id", "at": f"gte.{day.isoformat()}", "invite_id": "not.is.null"}
            rows = (await self.remote._send("GET", "phone_dials", params=params)).json()
            return Counter(r["invite_id"] for r in rows)
        with self.local() as db:
            rows = db.execute(
                "select invite_id from phone_dials where at >= ? and invite_id is not null",
                (day.isoformat(),),
            )
            return Counter(r[0] for r in rows)

    async def stop(self, hashed: str, how: str) -> None:
        if self.remote:
            await self.remote._send(
                "POST",
                "call_stops",
                json={"number_hash": hashed, "how": how},
                headers={"Prefer": "resolution=ignore-duplicates"},
            )
        else:
            with self.local() as db:
                db.execute("insert or ignore into call_stops values (?,?,?)", (hashed, stamp(), how))

    async def number_for(self, run: str) -> str | None:
        if self.remote:
            params = {"select": "number_hash", "run_id": f"eq.{run}"}
            rows = (await self.remote._send("GET", "phone_dials", params=params)).json()
            return rows[0]["number_hash"] if rows else None
        with self.local() as db:
            row = db.execute("select number_hash from phone_dials where run_id = ?", (run,)).fetchone()
            return row[0] if row else None

    async def blocked(self, hashes: set[str]) -> dict[str, str]:
        """Owner list preview only. The atomic check still runs at dial time."""
        if not hashes:
            return {}
        if self.remote:
            return await self.remote._call("blocked_shops", p_hashes=list(hashes))
        with self.local() as db:
            blocked = {r[0]: "recent" for r in db.execute("select number_hash from phone_dials where shop")}
            blocked.update({r[0]: "stopped" for r in db.execute("select number_hash from call_stops")})
            return blocked

    async def claim(self, run: str, national: str, shop: bool, invite: str | None, day: datetime) -> str:
        hashed = digest(national)
        if self.remote:
            return await self.remote._call(
                "claim_dial", p_run=run, p_hash=hashed, p_shop=shop, p_invite=invite, p_day=day.isoformat()
            )
        with self.local() as db:
            if db.execute("select 1 from call_stops where number_hash = ?", (hashed,)).fetchone():
                return "stopped"
            if db.execute("select 1 from phone_dials where shop and number_hash = ?", (hashed,)).fetchone():
                return "recent"
            if invite:
                row = db.execute(
                    "select per_day from invites where id = ? and switched_off_at is null", (invite,)
                ).fetchone()
                if not row:
                    return "invite_off"
                count = db.execute(
                    "select count(*) from phone_dials where invite_id = ? and at >= ?",
                    (invite, day.isoformat()),
                ).fetchone()[0]
                if count >= row[0]:
                    return "invite_cap"
            db.execute("insert into phone_dials values (?,?,?,?,?)", (run, hashed, stamp(), shop, invite))
            return "ok"

    async def release(self, run: str) -> None:
        if self.remote:
            await self.remote._send("DELETE", "phone_dials", params={"run_id": f"eq.{run}"})
        else:
            with self.local() as db:
                db.execute("delete from phone_dials where run_id = ?", (run,))
