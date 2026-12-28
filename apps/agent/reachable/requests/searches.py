"""One durable queue per search. A transition only wins if its input version is still current."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from reachable.events import Place
from reachable.phone.registry import Registry
from reachable.requests.book import now
from reachable.requests.shops import RealShop
from reachable.requests.webcache import WebShop
from reachable.spoken import Spoken

type Row = dict[str, Any]


class Candidate(BaseModel):
    shop: WebShop | RealShop
    sender: str | None = None
    source_id: str | None = None


class Search(BaseModel):
    id: str
    version: int = 0
    expires_at: datetime
    token_hash: str
    invite_id: str
    name: str
    item: str
    budget_inr: int | None
    origin: Place
    language: Spoken
    limit: int
    queue: list[Candidate]
    farther: Place | None
    kinds: list[str] = Field(default_factory=list)
    widened: bool = False
    own_hash: str | None = None  # a test call to the buyer's own phone: that number's digest
    status: Literal["calling", "asking", "done", "stopped"] = "calling"
    reason: str | None = None
    started: datetime | None = None
    calls: list[Row] = Field(default_factory=list)
    skipped: list[Row] = Field(default_factory=list)
    questions: list[Row] = Field(default_factory=list)
    deal: Row | None = None
    best_over: Row | None = None

    def public(self) -> Row:
        return {
            "id": self.id,
            "item": self.item,
            "budget_inr": self.budget_inr,
            "language": self.language,
            "place": self.origin.name,
            "origin": {"lat": self.origin.lat, "lng": self.origin.lng},
            "limit": self.limit,
            "status": self.status,
            "reason": self.reason,
            "own_phone": self.own_hash is not None,
            **(
                {"message": "No nearby shop numbers found for this item. No calls made."}
                if self.reason == "no_numbers"
                else {}
            ),
            "calls": self.calls,
            "skipped": self.skipped,
            "deal": self.deal,
            "best_over": self.best_over,
            "questions": [{k: v for k, v in q.items() if not k.startswith("_")} for q in self.questions],
        }

    def end(self, reason: str) -> None:
        self.reason = reason
        self.status = "done" if reason in ("deal", "exhausted") else "stopped"
        self.questions.clear()
        self.queue.clear()


class Searches(Registry):
    async def all(self, search_id: str | None = None) -> list[Search]:
        if self.remote:
            params = {"expires_at": f"gt.{now().isoformat()}", "order": "expires_at.desc", "limit": "200"}
            if search_id:
                params["id"] = f"eq.{search_id}"
            rows = (await self.remote._send("GET", "real_searches", params=params)).json()
            return [Search.model_validate(r["data"]) for r in rows]
        with self.local() as db:
            rows = db.execute(
                """select data from real_searches where (? is null or id=?)
                              order by expires_at desc limit 200""",
                (search_id, search_id),
            )
            return [Search.model_validate_json(r[0]) for r in rows]

    async def get(self, search_id: str) -> Search | None:
        rows = await self.all(search_id)
        return rows[0] if rows else None

    async def save(self, search: Search) -> bool:
        """Version zero is new. Persist the next request ID before any outbound side effect."""
        old = search.version
        search.version += 1
        if self.remote:
            row = {
                "id": search.id,
                "version": search.version,
                "expires_at": search.expires_at.isoformat(),
                "data": search.model_dump(mode="json"),
            }
            if not old:
                await self.remote._send("POST", "real_searches", json=row)
                return True
            response = await self.remote._send(
                "PATCH",
                "real_searches",
                json=row,
                params={"id": f"eq.{search.id}", "version": f"eq.{old}"},
                headers={"Prefer": "return=representation"},
            )
            return bool(response.json())
        with self.local() as db:
            args = (search.version, search.model_dump_json(), search.expires_at.isoformat(), search.id)
            if not old:
                db.execute("insert into real_searches(version,data,expires_at,id) values(?,?,?,?)", args)
                return True
            return bool(
                db.execute(
                    """update real_searches set version=?,data=?,expires_at=?
                                      where id=? and version=?""",
                    (*args, old),
                ).rowcount
            )
