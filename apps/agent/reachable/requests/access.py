"""Waitlist for real calls. Only the winning approval returns a contact and a link to the owner."""

import base64
import hashlib
import hmac
import os
import re
import secrets
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Header, Response
from pydantic import BaseModel, ConfigDict, Field, StrictBool

from reachable import settings
from reachable.api.limits import IST
from reachable.phone import guard
from reachable.phone.registry import Registry, digest, stamp
from reachable.phone.routes import Owner, PhoneError, Runs, Visitor, _midnight
from reachable.requests.book import now
from reachable.requests.routes import _EMAIL, PER_ADDRESS, PER_DAY
from reachable.store import DailyLimit, Quota

router = APIRouter()
ACCESS_ID = re.compile(r"acc_[A-Za-z0-9_-]{16}")
MESSAGES = {
    "waiting": "You're on the waitlist. We'll email your invite, or come back on this device.",
    "approved": "You're in. You can make real calls now.",
    "declined": "We can't offer real calls right now. You're still welcome to try the demo.",
}


def invite_token(token: str) -> str:
    # The random status secret is supplied again on every read. Neither bearer value needs storing.
    raw = hashlib.sha256(f"reachable-access-invite:{token}".encode()).digest()
    return base64.urlsafe_b64encode(raw[:24]).decode()


def approved_token(invite_id: str) -> str:
    # A fresh random invite ID at approval lets the status page reproduce the link without
    # storing the bearer token. A separate stable key can outlive owner-key rotations.
    key = (
        os.getenv("REACHABLE_WAITLIST_SECRET", "").strip()
        or os.getenv("REACHABLE_PHONE_OWNER_KEY", "").strip()
    )
    if len(key) < 24:
        raise PhoneError(503, "not_configured", "Waitlist approvals are not configured.")
    raw = hmac.digest(key.encode(), f"reachable-waitlist:{invite_id}".encode(), "sha256")
    return base64.urlsafe_b64encode(raw[:24]).decode()


class Access(Registry):
    async def add_request(self, row: dict[str, str | None]) -> int:
        if self.remote:
            return await self.remote._call("join_waitlist", **{f"p_{k}": v for k, v in row.items()})
        with self.local() as db:
            created = now()
            position = db.execute("select count(*)+1 from access_requests where status='waiting'").fetchone()[
                0
            ]
            inserted = db.execute(
                """insert or ignore into access_requests
                (id,name,email,note,place,created_at,token_hash,invite_hash,day)
                values (:id,:name,:email,:note,:place,:created_at,:token_hash,:invite_hash,:day)""",
                row | {"created_at": created.isoformat(), "day": created.astimezone(IST).date().isoformat()},
            )
            return position if inserted.rowcount else 0

    async def records(self, access_id: str | None = None) -> list[dict[str, Any]]:
        if access_id:
            fields = "status,token_hash,invite_id,invite_hash"
            if self.remote:
                params = {"select": fields, "id": f"eq.{access_id}"}
                return (await self.remote._send("GET", "access_requests", params=params)).json()
            with self.local() as db:
                return [
                    dict(r)
                    for r in db.execute(f"select {fields} from access_requests where id=?", (access_id,))
                ]
        # Project only fields needed for the owner list. Even the DB response excludes email.
        fields = "id,name,note,place,created_at,status,decided_at"
        if self.remote:
            params = {"select": fields + ",invites(label)", "order": "status.desc,created_at.desc"}
            rows = (await self.remote._send("GET", "access_requests", params=params)).json()
            for row in rows:
                row["invite_label"] = (row.pop("invites") or {}).get("label")
        else:
            with self.local() as db:
                rows = [
                    dict(r)
                    for r in db.execute(f"""select {fields},
                     (select label from invites where invites.id=access_requests.invite_id) as invite_label
                     from access_requests order by status desc,created_at desc""")
                ]
        for row in rows:
            decided = row.pop("decided_at")
            if row["status"] == "approved":
                row["approved_at"] = decided
            else:
                row.pop("invite_label")
        return rows

    async def decide(self, access_id: str, category: str | None) -> dict[str, Any]:
        invite_id = kind = limit = token = hashed = None
        if category:
            invite_id = f"inv_{secrets.token_urlsafe(12)}"
            kind, env, default = settings.ACCESS_CATEGORIES[category]
            limit = guard._whole(env, default, 30)
            token = approved_token(invite_id)
            hashed = digest(token)
        if self.remote:
            result = await self.remote._call(
                "decide_waitlist",
                p_id=access_id,
                p_invite=invite_id,
                p_kind=kind,
                p_limit=limit,
                p_hash=hashed,
            )
        else:
            with self.local() as db:
                row = db.execute(
                    "select status,name,email from access_requests where id=?", (access_id,)
                ).fetchone()
                if not row:
                    return {"status": "not_found"}
                if row["status"] != "waiting":
                    return {"status": "not_waiting", "decision": row["status"]}
                decided = stamp()
                if invite_id:
                    db.execute(
                        """insert into invites(id,label,kind,per_day,token_hash,created_at)
                                values(?,?,?,?,?,?)""",
                        (invite_id, row["name"], kind, limit, hashed, decided),
                    )
                    result = {"status": "approved", "name": row["name"], "email": row["email"]}
                else:
                    result = {"status": "declined"}
                db.execute(
                    """update access_requests set status=?,invite_id=?,decided_at=?,
                             invite_hash=coalesce(?,invite_hash) where id=?""",
                    (result["status"], invite_id, decided, hashed, access_id),
                )
        if result["status"] == "approved":
            result.update(invite_link=f"/join#i={token}", kind=kind, per_day=limit)
        return result


class Apply(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: Annotated[str, Field(min_length=1, max_length=80)]
    email: Annotated[str, Field(min_length=3, max_length=254)]
    note: Annotated[str, Field(max_length=300)] | None = None
    place: Annotated[str, Field(max_length=80)] | None = None
    consent: StrictBool = False


class Grant(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: Literal["tester", "real_search"]


@router.post("/api/access", status_code=201)
async def apply(store: Runs, visitor: Visitor, body: Apply, response: Response) -> dict[str, str | int]:
    response.headers["Cache-Control"] = "private, no-store"
    if not body.consent:
        raise PhoneError(400, "no_consent", "Tick the box to agree before asking for access.")
    email = body.email.lower()
    if not _EMAIL.fullmatch(email):
        raise PhoneError(400, "invalid_email", "That doesn't look like an email address.")
    key, token = f"acc_{secrets.token_urlsafe(12)}", secrets.token_urlsafe(24)
    day = _midnight()
    try:
        await store.reserve(Quota("request", PER_ADDRESS, day, PER_DAY, day), visitor, key)
    except DailyLimit as limit:
        raise PhoneError(429, "daily_cap", "No more access requests from here today.") from limit
    try:
        position = await Access(store).add_request(
            {
                "id": key,
                "place": body.place or None,
                "name": body.name,
                "email": email,
                "note": body.note or None,
                "token_hash": digest(token),
                "invite_hash": digest(invite_token(token)),
            }
        )
    except Exception:
        await store.give_back(key)
        raise
    if not position:
        await store.give_back(key)
        raise PhoneError(429, "daily_cap", "One access request per email address each day.")
    return {"id": key, "status_url": f"/access/{key}#t={token}", "token": token, "position": position}


@router.get("/api/access/{access_id}")
async def status(
    access_id: str, store: Runs, response: Response, x_request_token: Annotated[str | None, Header()] = None
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "private, no-store"
    access = Access(store)
    rows = await access.records(access_id) if ACCESS_ID.fullmatch(access_id) else []
    if (
        not rows
        or not x_request_token
        or not hmac.compare_digest(rows[0]["token_hash"], digest(x_request_token))
    ):
        raise PhoneError(404, "not_found", "No such access request.")
    row = rows[0]
    answer: dict[str, Any] = {"status": row["status"], "message": MESSAGES[row["status"]]}
    if row["status"] == "approved":
        # Already-approved migration 9 links must still work.
        token = invite_token(x_request_token)
        if not hmac.compare_digest(digest(token), row["invite_hash"]):
            token = approved_token(row["invite_id"])
        invites = await access.invites(token)
        if not invites or invites[0].id != row["invite_id"]:
            raise PhoneError(404, "not_found", "No such access request.")
        invite = invites[0]
        answer.update(invite_token=token, kind=invite.kind, per_day=invite.per_day)
        if invite.switched_off_at:
            answer["message"] = "This invite has been switched off."
    return answer


@router.get("/api/owner/access")
async def owner_access(_: Owner, store: Runs) -> dict[str, Any]:
    return {"requests": await Access(store).records()}


async def decide(store: Runs, key: str, category: str | None) -> dict[str, Any]:
    if not ACCESS_ID.fullmatch(key):
        raise PhoneError(404, "not_found", "No such access request.")
    result = await Access(store).decide(key, category)
    if result["status"] == "not_found":
        raise PhoneError(404, "not_found", "No such access request.")
    if result["status"] == "not_waiting":
        decision = result["decision"]
        raise PhoneError(409, "not_waiting", f"This request has already been {decision}.")
    return {"id": key, **result}


@router.post("/api/owner/access/{access_id}/approve")
async def approve(_: Owner, store: Runs, access_id: str, body: Grant, response: Response) -> dict[str, Any]:
    response.headers["Cache-Control"] = "private, no-store"
    return await decide(store, access_id, body.category)


@router.post("/api/owner/access/{access_id}/decline")
async def decline(_: Owner, store: Runs, access_id: str) -> dict[str, str]:
    return await decide(store, access_id, None)
