"""Private seven-day web results and a shared IST credit counter."""

import json
import sqlite3
from dataclasses import asdict, dataclass
from datetime import timedelta
from typing import Literal

from reachable.phone.registry import Registry
from reachable.requests.book import now
from reachable.requests.shops import RealShop


@dataclass(frozen=True)
class WebShop(RealShop):
    source_url: str
    source_domain: str
    approx: bool
    unlocated: bool
    source: Literal["web"] = "web"


class WebCache(Registry):
    async def spend(self, day: str, delta: int = 0, limit: int | None = None) -> int:
        """Return total spent, or -1 if this reservation would go over."""
        if self.remote:
            return await self.remote._call("web_spend", p_day=day, p_delta=delta, p_limit=limit)
        with self.local() as db:
            db.execute("create table if not exists web_credits(day text primary key, spent integer)")
            db.execute("insert or ignore into web_credits values (?,0)", (day,))
            total = db.execute("select spent from web_credits where day=?", (day,)).fetchone()[0] + delta
            if limit is not None and total > limit:
                return -1
            db.execute("update web_credits set spent=? where day=?", (total, day))
            return total

    async def read(self, key: str) -> list[WebShop] | None:
        if self.remote:
            params = {"cache_key": f"eq.{key}", "expires_at": f"gt.{now().isoformat()}", "select": "shops"}
            rows = (await self.remote._send("GET", "web_shops", params=params)).json()
            data = rows[0]["shops"] if rows else None
        else:
            with self.local() as db:
                self.prepare(db)
                row = db.execute("select shops from web_shops where cache_key=?", (key,)).fetchone()
                data = json.loads(row[0]) if row else None
        return [WebShop(**r) for r in data] if data is not None else None

    async def write(self, key: str, shops: list[WebShop]) -> None:
        expires = (now() + timedelta(days=7)).isoformat()
        data = [asdict(shop) for shop in shops]
        if self.remote:
            await self.remote._send(
                "POST",
                "web_shops",
                headers={"Prefer": "resolution=merge-duplicates"},
                json={"cache_key": key, "shops": data, "expires_at": expires},
            )
        else:
            with self.local() as db:
                self.prepare(db)
                db.execute("insert or replace into web_shops values(?,?,?)", (key, json.dumps(data), expires))

    @staticmethod
    def prepare(db: sqlite3.Connection) -> None:
        db.execute(
            "create table if not exists web_shops(cache_key text primary key, shops text, expires_at text)"
        )
        db.execute("delete from web_shops where expires_at <= ?", (now().isoformat(),))
