"""A transition is one settled call or buyer answer, followed by at most one placed call."""

import hmac
import re
import secrets
from datetime import timedelta
from typing import Annotated

import httpx
from fastapi import APIRouter, Header
from pydantic import BaseModel, ConfigDict, Field, StrictBool

from reachable import settings
from reachable.anywhere.language import of_state
from reachable.anywhere.osm import SHOP_REACH_M, Flat, road_km
from reachable.call.numbers import NumberMask
from reachable.events import Area, Place
from reachable.phone import guard, routes
from reachable.phone.registry import digest
from reachable.phone.routes import REFUSALS, Answer, PhoneError, Runs, Visitor, _midnight
from reachable.phone.run import PhoneRun, lock
from reachable.places import resolve
from reachable.requests.book import KEEP, Book, CallRequest, now
from reachable.requests.routes import InviteHeader, Requests, Where, _dial, require_invite, settle
from reachable.requests.searches import Candidate, Row, Search, Searches
from reachable.requests.shops import RealShop, ShopUnavailable, find_near, nearby
from reachable.spoken import Spoken
from reachable.store import DailyLimit, Quota, Store

router = APIRouter(prefix="/api/real-search")
Token = Annotated[str | None, Header(alias="X-Request-Token")]
DEADLINE = timedelta(minutes=4)


class Start(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    item: Annotated[str, Field(min_length=1, max_length=100)]
    name: Annotated[str, Field(min_length=1, max_length=80)] | None = None
    budget_inr: Annotated[int, Field(ge=1, le=10_000_000)] | None = None
    place: Where
    lang: Spoken | None = None
    consent: StrictBool = False


class Reply(Answer):
    accepted: StrictBool


def distance(s: Search, p: RealShop | Place) -> float:
    return Flat(s.origin.lat, s.origin.lng).metres(p.lat, p.lng)


def description(s: Search, shop: RealShop) -> Row:
    return {"shop": NumberMask()(shop.name), "road_km": road_km(distance(s, shop))}


async def authorized(store: Store, sid: str, token: str | None) -> Search:
    if token and re.fullmatch(r"rs_[\w-]{16}", sid, re.ASCII):
        search = await Searches(store).get(sid)
        if search and hmac.compare_digest(search.token_hash, digest(token)):
            return search
    raise PhoneError(404, "not_found", "No such search.")


async def limit_reason(store: Store, s: Search) -> str | None:
    if len(s.calls) >= s.limit:
        return "search_cap"
    if not guard.real_calls_on():
        return "real_calls_off"
    registry = Searches(store)
    day, cap = _midnight(), guard.calls_per_day()
    invite = next((i for i in await registry.invites() if i.id == s.invite_id), None)
    if not invite or invite.switched_off_at:
        return "invite_off"
    if (await registry.counts(day))[s.invite_id] >= invite.per_day:
        return "invite_cap"
    try:
        await store.reserve(Quota("phone", cap, day, cap, day), s.invite_id, None, count=False)
    except DailyLimit:
        return "daily_cap"
    return None


def request_for(s: Search, candidate: Candidate) -> CallRequest:
    shop = candidate.shop
    return CallRequest(
        id=f"req_{secrets.token_urlsafe(12)}",
        search_id=s.id,
        invite_id=s.invite_id,
        token_hash=digest(secrets.token_urlsafe(24)),
        status="approved",
        created_at=now().isoformat(),
        expires_at=s.expires_at.isoformat(),
        name=s.name,
        email=None,
        item=s.item,
        budget_inr=s.budget_inr,
        place_label=s.origin.name,
        place_lat=s.origin.lat,
        place_lng=s.origin.lng,
        language=s.language,
        shop_osm_id=shop.osm_id,
        shop_name=NumberMask()(shop.name),
        shop_phone=shop.phone,
        shop_address=NumberMask()(shop.address) if shop.address else None,
        shop_lat=shop.lat,
        shop_lng=shop.lng,
        source="referral" if candidate.sender else "buyer",
        referred_from=candidate.source_id,
        referring_shop=candidate.sender,
    )


def ask_farther(s: Search) -> None:
    if s.widened or any(q["kind"] == "farther" for q in s.questions):
        return
    target = s.farther or s.origin
    where = f"around {target.name}" if s.farther else f"up to 10 km from {target.name}"
    limit = f" within ₹{s.budget_inr:,}" if s.budget_inr else ""
    message = f"No confirmed match nearby{limit}. Look farther, {where}?"
    s.questions.append(
        {
            "kind": "farther",
            "proposal_id": "farther",
            "message": message,
            "message_en": message,
            "place": target.model_dump(exclude_none=True),
        }
    )


async def proceed(store: Store, book: Book, s: Search) -> bool:
    """The versioned write, before dialing, excludes competing polls, webhooks and duplicate answers."""
    repo = Searches(store)
    if not s.deal and (reason := await limit_reason(store, s)):
        s.end(reason)
    blocked = {}
    if s.queue:
        blocked = await repo.blocked({digest(c.shop.phone) for c in s.queue if c.shop.phone})
    while s.queue:
        candidate = s.queue.pop(0)
        shop = candidate.shop
        row = description(s, shop)
        if code := blocked.get(digest(shop.phone or "")):
            s.skipped.append(row | {"reason": REFUSALS[code]})
            continue
        request = request_for(s, candidate)
        s.calls.append(
            row
            | {
                "request_id": request.id,
                "status": "calling",
                "line": None,
                "price_inr": None,
                "has_item": "unknown",
                "reached": False,
                "transcript": [],
            }
        )
        s.status = "calling"
        s.started = now()
        if not await repo.save(s):
            return False
        await book.add(request)
        try:
            await _dial(store, book, s.invite_id, routes.outside, request, automatic=True)
            return True
        except PhoneError as error:
            s.calls.pop()
            if error.code not in ("stopped", "recent", "invalid_number", "call_failed"):
                s.end(error.code)
                break
            s.skipped.append(row | {"reason": str(error)})
    s.started = None
    if not s.reason:
        ask_farther(s)
        if s.questions:
            s.status = "asking"
        else:
            s.end("exhausted")
    return await repo.save(s)


async def referral(s: Search, q: Row, place: Place, http: httpx.AsyncClient, *, confirmed: bool) -> None:
    if not confirmed and (place.approx or place.unlocated or distance(s, place) > SHOP_REACH_M):
        s.questions.append(q)
        return
    try:
        shop = await find_near(http, q["_shop"], place.lat, place.lng)
    except ShopUnavailable:
        if confirmed:
            raise
        s.questions.append(q)
        return
    if not shop or not shop.phone:
        s.skipped.append(
            {
                "shop": q["_shop"],
                "road_km": None,
                "reason": "No matching shop with a number on OpenStreetMap.",
            }
        )
    elif not confirmed and distance(s, shop) > SHOP_REACH_M:
        q["place"] = {"name": NumberMask()(shop.address or shop.name), "lat": shop.lat, "lng": shop.lng}
        q["message"] = q["message_en"] = f"{q['_shop']} is outside the first area. Call there?"
        s.questions.append(q)
    else:
        s.queue = [c for c in s.queue if c.shop.osm_id != shop.osm_id]
        s.queue.insert(0, Candidate(shop=shop, sender=q["_sender"], source_id=q["_source"]))


async def referrals(s: Search, run: PhoneRun, request: CallRequest) -> None:
    async with routes.outside() as http:
        for proposal in run.open_referrals():
            lead = run._lead(proposal.lead_id or "")
            if not lead or not proposal.place:
                continue
            q = proposal.model_dump(
                exclude_none=True, include={"message", "message_en", "place", "heard", "candidates"}
            )
            q.update(
                kind="referral",
                proposal_id=f"{len(s.calls)}-{proposal.proposal_id}",
                _shop=lead.shop.name,
                _sender=request.shop_name,
                _source=request.id,
            )
            await referral(s, q, proposal.place, http, confirmed=False)


async def advance(store: Store, book: Book, sid: str, request_id: str) -> None:
    s = await Searches(store).get(sid)
    if not s or s.status != "calling" or not s.calls or s.calls[-1]["request_id"] != request_id:
        return
    req = await book.get(request_id)
    timed_out = s.started is not None and now() - s.started >= DEADLINE
    if req and req.status == "calling" and req.run_id:
        async with lock(req.run_id):
            run = await PhoneRun.load(store, req.run_id)
            if timed_out and run and not run.call_over:
                run.finish("failed", [], None)
                run.close()
                await run.save()
            if run and run.call_over:
                req = await settle(store, book, req) or await book.get(request_id)
    call = s.calls[-1]
    if req and req.result:
        call.update(req.result, status=req.status)
        price = call["price_inr"]
        if call["reached"] and call["has_item"] == "yes":
            if s.budget_inr is None or (price is not None and price <= s.budget_inr):
                s.deal = call
                s.end("deal")
            elif price is not None and (not s.best_over or price < s.best_over["price_inr"]):
                s.best_over = call
        if not s.deal and req.run_id and len(s.calls) < s.limit:
            run = await PhoneRun.load(store, req.run_id)
            if run and call["reached"]:
                await referrals(s, run, req)
    elif timed_out:
        call.update(status="failed", line="No call result arrived in four minutes.")
        if req:
            await book.move(req.id, ("calling", "approved"), status="failed")
    else:
        return
    await proceed(store, book, s)


async def area(place: Place, *, wider: bool = False) -> tuple[list[RealShop], Place | None]:
    try:
        async with routes.outside() as http:
            return await nearby(http, place.lat, place.lng, wider=wider)
    except ShopUnavailable as error:
        raise PhoneError(
            503, "shops_unavailable", "We couldn't look up nearby shops. Try again soon."
        ) from error


@router.post("", status_code=201)
async def start(
    body: Start, store: Runs, book: Requests, visitor: Visitor, invite_token: InviteHeader = None
) -> Row:
    invite = await require_invite(store, invite_token)
    if not body.consent:
        raise PhoneError(400, "no_consent", "Tick the box to agree before asking for a call.")
    token = secrets.token_urlsafe(24)
    origin = Place(name=NumberMask()(body.place.label), lat=body.place.lat, lng=body.place.lng)
    lang = body.lang or (of_state(body.place.state)["lang"] if body.place.state else "hi-IN")
    s = Search(
        id=f"rs_{secrets.token_urlsafe(12)}",
        invite_id=invite.id,
        token_hash=digest(token),
        name=body.name or invite.label[:80],
        item=body.item,
        budget_inr=body.budget_inr,
        origin=origin,
        language=lang,
        limit=guard._whole("REACHABLE_REAL_SEARCH_CALLS", settings.REAL_SEARCH_CALLS, 10),
        expires_at=now() + KEEP,
        queue=[],
        farther=None,
    )
    day = _midnight()
    try:
        await store.reserve(Quota("invited", 50, day, None, day), visitor, s.id)
    except DailyLimit as error:
        raise PhoneError(429, "daily_cap", "No more requests from here today.") from error
    if guard.real_calls_on():
        try:
            shops, s.farther = await area(origin)
        except PhoneError:
            await store.give_back(s.id)
            raise
        s.queue = [Candidate(shop=shop) for shop in shops]
    await proceed(store, book, s)
    return {"id": s.id, "status_url": f"/real-search/{s.id}#t={token}", "token": token}


@router.get("/{sid}")
async def status(sid: str, store: Runs, book: Requests, token: Token = None) -> Row:
    s = await authorized(store, sid, token)
    if s.status == "calling" and s.calls:
        current = s.calls[-1]["request_id"]
        req = await book.get(current)
        if (req and req.result) or (s.started and now() - s.started >= DEADLINE):
            await advance(store, book, s.id, current)
            s = await authorized(store, sid, token)
    return s.public()


@router.post("/{sid}/answer")
async def answer(sid: str, store: Runs, book: Requests, body: Reply, token: Token = None) -> Row:
    s = await authorized(store, sid, token)
    q = next((q for q in s.questions if q["proposal_id"] == body.proposal_id), None)
    if s.status != "asking" or not q:
        raise PhoneError(409, "already_answered", "No such proposal still open.")
    s.questions.remove(q)
    if (body.choice is not None and body.place) or (
        q["kind"] == "farther" and (body.choice is not None or body.place)
    ):
        raise PhoneError(400, "invalid_request", "Choose one place for a referral.")
    if q["kind"] == "farther":
        s.widened = True
        if body.accepted:
            shops, _ = await area(s.farther or s.origin, wider=s.farther is None)
            s.queue = [Candidate(shop=shop) for shop in shops if distance(s, shop) > SHOP_REACH_M]
    elif body.accepted:
        place = Place.model_validate(q["place"])
        async with routes.outside() as http:
            if body.choice is not None:
                candidates = q.get("candidates", [])
                if body.choice >= len(candidates):
                    raise PhoneError(400, "invalid_request", "Choose one of the places offered.")
                place = Place.model_validate(candidates[body.choice])
            elif body.place:
                where = Area(**s.origin.model_dump(), radius_km=5)
                place = (await resolve(body.place, where, http, s.language)).place
            if place.unlocated:
                raise PhoneError(409, "needs_place", "Choose a place from the list, or type it.")
            try:
                await referral(s, q, place, http, confirmed=True)
            except ShopUnavailable as error:
                raise PhoneError(503, "shops_unavailable", "We couldn't look up that shop.") from error
    if not await proceed(store, book, s):
        raise PhoneError(409, "already_answered", "Somebody else just answered.")
    return s.public()
