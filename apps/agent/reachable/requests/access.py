"""Access to real calls. Only the status-link holder can recover an approved invite."""

import base64
import hashlib
import hmac
import re
import secrets
from typing import Annotated, Any, Literal

import httpx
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
    "waiting": "We'll show your invite here once it's approved.",
    "approved": "You're in. You can make real calls now.",
    "declined": "We can't offer real calls right now. You're still welcome to try the demo.",
}


def invite_token(token: str) -> str:
    # The random status secret is supplied again on every read. Neither bearer value needs storing.
    raw = hashlib.sha256(f"reachable-access-invite:{token}".encode()).digest()
    return base64.urlsafe_b64encode(raw[:24]).decode()


class Access(Registry):
    async def add_request(self, row: dict[str, str | None]) -> bool:
        if self.remote:
            try:
                await self.remote._send("POST", "access_requests", json=row)
            except httpx.HTTPStatusError as error:
                if error.response.status_code == 409:
                    return False
                raise
            return True
        with self.local() as db:
            return bool(
                db.execute(
                    """insert or ignore into access_requests
                (id,name,email,note,created_at,token_hash,invite_hash,day)
                values (:id,:name,:email,:note,:created_at,:token_hash,:invite_hash,:day)""",
                    row | {"day": now().astimezone(IST).date().isoformat()},
                ).rowcount
            )

    async def records(self, access_id: str | None = None) -> list[dict[str, Any]]:
        # Exclude email even from the database response. Only private status reads need a token hash.
        fields = "status,token_hash,invite_id" if access_id else "id,name,note,created_at,status"
        if self.remote:
            params = {"select": fields, "order": "status.desc,created_at.desc"}
            if access_id:
                params["id"] = f"eq.{access_id}"
            return (await self.remote._send("GET", "access_requests", params=params)).json()
        with self.local() as db:
            rows = db.execute(
                f"""select {fields} from access_requests where (? is null or id=?)
                                order by status desc, created_at desc""",
                (access_id, access_id),
            )
            return [dict(r) for r in rows]

    async def decide(self, access_id: str, category: str | None) -> str:
        invite_id = kind = limit = None
        if category:
            invite_id = f"inv_{secrets.token_urlsafe(12)}"
            kind, env, default = settings.ACCESS_CATEGORIES[category]
            limit = guard._whole(env, default, 30)
        if self.remote:
            return await self.remote._call(
                "decide_access", p_id=access_id, p_invite=invite_id, p_kind=kind, p_limit=limit
            )
        with self.local() as db:
            row = db.execute(
                "select status,name,invite_hash from access_requests where id=?", (access_id,)
            ).fetchone()
            if not row:
                return "not_found"
            if row["status"] != "waiting":
                return "not_waiting"
            decided = stamp()
            if invite_id:
                db.execute(
                    """insert into invites(id,label,kind,per_day,token_hash,created_at)
                            values(?,?,?,?,?,?)""",
                    (invite_id, row["name"], kind, limit, row["invite_hash"], decided),
                )
            result = "approved" if invite_id else "declined"
            db.execute(
                "update access_requests set status=?,invite_id=?,decided_at=? where id=?",
                (result, invite_id, decided, access_id),
            )
            return result


class Apply(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: Annotated[str, Field(min_length=1, max_length=80)]
    email: Annotated[str, Field(min_length=3, max_length=254)]
    note: Annotated[str, Field(max_length=300)] | None = None
    consent: StrictBool = False


class Grant(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: Literal["tester", "real_search"]


@router.post("/api/access", status_code=201)
async def apply(store: Runs, visitor: Visitor, body: Apply) -> dict[str, str]:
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
        added = await Access(store).add_request(
            {
                "id": key,
                "created_at": stamp(),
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
    if not added:
        await store.give_back(key)
        raise PhoneError(429, "daily_cap", "One access request per email address each day.")
    return {"id": key, "status_url": f"/access/{key}#t={token}", "token": token}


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
        token = invite_token(x_request_token)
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


async def decide(store: Runs, key: str, category: str | None) -> dict[str, str]:
    result = await Access(store).decide(key, category) if ACCESS_ID.fullmatch(key) else "not_found"
    if result == "not_found":
        raise PhoneError(404, result, "No such access request.")
    if result == "not_waiting":
        raise PhoneError(409, result, "This request has already been answered.")
    return {"id": key, "status": result}


@router.post("/api/owner/access/{access_id}/approve")
async def approve(_: Owner, store: Runs, access_id: str, body: Grant) -> dict[str, str]:
    return await decide(store, access_id, body.category)


@router.post("/api/owner/access/{access_id}/decline")
async def decline(_: Owner, store: Runs, access_id: str) -> dict[str, str]:
    return await decide(store, access_id, None)
