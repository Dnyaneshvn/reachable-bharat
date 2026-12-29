"""A transition is one settled call or buyer answer, followed by at most one placed call."""

import hmac
import re
import secrets
from collections.abc import AsyncIterator
from contextlib import AsyncExitStack
from datetime import datetime, timedelta
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, Header
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, StrictBool

from reachable import settings
from reachable.anywhere.language import of_state
from reachable.anywhere.osm import SHOP_REACH_M, Flat, road_km
from reachable.call.numbers import NumberMask, normalise_phone
from reachable.events import Area, Place
from reachable.phone import guard, routes, voice_agents
from reachable.phone.registry import digest
from reachable.phone.routes import REFUSALS, Answer, PhoneError, Runs, Visitor, _midnight
from reachable.phone.run import PhoneRun, lock
from reachable.places import resolve
from reachable.requests import webshops
from reachable.requests.book import KEEP, Book, CallRequest, now
from reachable.requests.routes import SELF, InviteHeader, Requests, Where, _dial, require_invite, settle
from reachable.requests.searches import Candidate, Row, Search, Searches
from reachable.requests.shops import RealShop, ShopUnavailable, find_near, item_kinds, nearby
from reachable.requests.webcache import WebCache, WebShop
from reachable.spoken import Spoken
from reachable.store import DailyLimit, Quota, Store
from reachable.usage import Meter

router = APIRouter(prefix="/api/real-search")
Token = Annotated[str | None, Header(alias="X-Request-Token")]
DEADLINE = timedelta(minutes=4)


class Preview(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    item: Annotated[str, Field(min_length=1, max_length=100)]
    place: Where
    lang: Spoken | None = None


class Start(Preview):
    name: Annotated[str, Field(min_length=1, max_length=80)] | None = None
    budget_inr: Annotated[int, Field(ge=1, le=10_000_000)] | None = None
    shop_ids: list[Annotated[str, Field(max_length=80)]] | None = Field(default=None, max_length=100)
    consent: StrictBool = False


class SelfStart(Preview):
    phone: Annotated[str, Field(min_length=10, max_length=20)]
    budget_inr: Annotated[int, Field(ge=1, le=10_000_000)] | None = None
    consent: StrictBool = False
    own_number: StrictBool = False


SELF_PER_DAY = 2


class Reply(Answer):
    accepted: StrictBool
    shop_ids: Annotated[list[Annotated[str, Field(max_length=80)]], Field(max_length=20)] | None = None


def distance(s: Search, p: RealShop | Place) -> float:
    return Flat(s.origin.lat, s.origin.lng).metres(p.lat, p.lng)


def description(origin: Place, shop: RealShop, candidate: Candidate | None = None) -> Row:
    """A call or skipped row, with where the map draws it. A shop a shopkeeper named has no preview id: it
    says whose call it came from instead."""
    row = shop_row(origin, shop)
    referred = candidate is not None and candidate.sender is not None
    return {
        "shop": row["name"],
        "shop_id": None if referred else row["id"],
        "road_km": row.get("road_km"),
        "source": row["source"],
        "source_domain": row.get("source_domain"),
        **{k: row[k] for k in ("lat", "lng") if k in row},
        "approx": row.get("approx", False),
        "unlocated": row.get("unlocated", False),
        "referred_from": candidate.source_id if referred and candidate else None,
    }


def shop_row(origin: Place, shop: RealShop) -> Row:
    row: Row = {"id": shop.osm_id, "name": webshops.public_text(shop.name), "source": "osm"}
    if isinstance(shop, WebShop):
        row.update(
            source="web",
            source_domain=webshops.public_text(shop.source_domain),
            approx=shop.approx,
            unlocated=shop.unlocated,
        )
        if shop.unlocated:
            return row
    metres = Flat(origin.lat, origin.lng).metres(shop.lat, shop.lng)
    return row | {"lat": shop.lat, "lng": shop.lng, "road_km": road_km(metres)}


async def authorized(store: Store, sid: str, token: str | None) -> Search:
    if token and re.fullmatch(r"rs_[\w-]{16}", sid, re.ASCII):
        search = await Searches(store).get(sid)
        if search and hmac.compare_digest(search.token_hash, digest(token)):
            return search
    raise PhoneError(404, "not_found", "No such search.")


async def limit_reason(store: Store, s: Search) -> str | None:
    if len(s.calls) >= s.limit:
        return "exhausted" if s.own_hash else "search_cap"  # a test call is one call, then simply over
    if not guard.real_calls_on():
        return "real_calls_off"
    if not guard.call_allowed_now(own=bool(s.own_hash)):
        return "shops_closed"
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
        shop_name=webshops.public_text(shop.name),
        shop_phone=shop.phone,
        shop_address=NumberMask()(shop.address) if shop.address else None,
        shop_lat=shop.lat,
        shop_lng=shop.lng,
        source="web" if isinstance(shop, WebShop) else ("referral" if candidate.sender else "buyer"),
        unlocated=isinstance(shop, WebShop) and shop.unlocated,
        referred_from=candidate.source_id,
        referring_shop=candidate.sender,
    )


def ask_farther(s: Search) -> None:
    if s.widened or any(q["kind"] == "farther" for q in s.questions):
        return
    target = s.farther or s.origin
    where = f"around {target.name}" if s.farther else f"up to 10 km from {target.name}"
    limit = f" within ₹{s.budget_inr:,}" if s.budget_inr else ""
    summary = f"No confirmed match nearby{limit}." if s.calls else "No callable numbers nearby."
    if s.queue:
        summary = "The next shop is outside the first 5 km."
    message = f"{summary} Look farther, {where}?"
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
    if not s.reason and (reason := await limit_reason(store, s)):
        s.end(reason)
    blocked = {}
    if s.queue:
        blocked = await repo.blocked({digest(c.shop.phone) for c in s.queue if c.shop.phone})
    while s.queue:
        candidate = s.queue.pop(0)
        shop = candidate.shop
        row = description(s.origin, shop, candidate)
        if code := blocked.get(digest(shop.phone or "")):
            s.skipped.append(row | {"reason": REFUSALS[code]})
            continue
        if (
            isinstance(shop, WebShop)
            and not shop.unlocated
            and not s.widened
            and distance(s, shop) > SHOP_REACH_M
        ):
            s.queue.insert(0, candidate)
            s.farther = None
            break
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
        # Where the shopkeeper said it is, as roughly as that was known.
        at = {"lat": place.lat, "lng": place.lng} if not place.unlocated else {}
        s.skipped.append(
            {
                "shop": q["_shop"],
                "shop_id": None,
                "source": "osm",
                "source_domain": None,
                "road_km": None,
                **at,
                "approx": not place.unlocated,
                "unlocated": place.unlocated,
                "referred_from": q["_source"],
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
                if s.own_hash is None:  # a tester's made-up shop names never ring a real shop
                    await referrals(s, run, req)
    elif timed_out:
        call.update(status="failed", line="No call result arrived in four minutes.")
        if req:
            await book.move(req.id, ("calling", "approved"), status="failed")
    else:
        return
    await proceed(store, book, s)


async def area(place: Place, kinds: list[str], *, wider: bool = False) -> tuple[list[RealShop], Place | None]:
    try:
        async with routes.outside() as http:
            return await nearby(http, place.lat, place.lng, tags_allowed=kinds, wider=wider)
    except ShopUnavailable as error:
        raise PhoneError(
            503, "shops_unavailable", "We couldn't look up nearby shops. Try again soon."
        ) from error


def location(body: Preview) -> tuple[Place, Spoken]:
    place = Place(name=NumberMask()(body.place.label), lat=body.place.lat, lng=body.place.lng)
    lang = body.lang or (of_state(body.place.state)["lang"] if body.place.state else "hi-IN")
    return place, lang


async def discover(
    store: Store, body: Preview, *, selected: list[str] | None = None, skipped: list[Row] | None = None
) -> tuple[list[RealShop], Place | None, webshops.Lookup]:
    origin, lang = location(body)
    meter = Meter()
    async with routes.outside() as http:
        kinds = await item_kinds(body.item, http, meter)
        osm, farther = await area(origin, kinds)
        cache = WebCache(store)
        blocked = await cache.blocked({digest(shop.phone) for shop in osm if shop.phone})
        lookup = webshops.Lookup(cache, kinds, cache_only=selected is not None)
        for shop in osm:
            if code := blocked.get(digest(shop.phone or "")):
                if skipped is not None and (selected is None or shop.osm_id in selected):
                    skipped.append(description(origin, shop) | {"reason": REFUSALS[code]})
            elif not any(shop.phone == other.phone for other in lookup.osm):
                lookup.osm.append(shop)
        web = await webshops.find(body.item, origin, lang, http, meter, lookup=lookup)
    if selected is None:
        web.sort(
            key=lambda shop: (
                not shop.unlocated and Flat(origin.lat, origin.lng).metres(shop.lat, shop.lng) > SHOP_REACH_M
            )
        )
    shops = [*lookup.osm, *web]
    if selected is not None:
        by_id = {shop.osm_id: shop for shop in shops}
        shops = [by_id[key] for key in dict.fromkeys(selected) if key in by_id]
    return shops, farther, lookup


@router.post("/shops")
async def preview(body: Preview, store: Runs, invite_token: InviteHeader = None) -> Row:
    await require_invite(store, invite_token)
    routes.check_hours()
    origin, _ = location(body)
    shops, _, lookup = await discover(store, body)
    return {
        "shops": [shop_row(origin, shop) for shop in shops],
        "web": lookup.web,
        "credits_left_today": lookup.left,
    }


@router.post("", status_code=201)
async def start(
    body: Start, store: Runs, book: Requests, visitor: Visitor, invite_token: InviteHeader = None
) -> Row:
    invite = await require_invite(store, invite_token)
    if not body.consent:
        raise PhoneError(400, "no_consent", "Tick the box to agree before asking for a call.")
    routes.check_hours()
    token = secrets.token_urlsafe(24)
    origin, lang = location(body)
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
            shops, s.farther, lookup = await discover(store, body, selected=body.shop_ids, skipped=s.skipped)
            s.kinds = lookup.kinds or []
        except PhoneError:
            await store.give_back(s.id)
            raise
        s.queue = [Candidate(shop=shop) for shop in shops]
        if not s.queue and not s.skipped:
            s.end("no_numbers")
    await proceed(store, book, s)
    return {"id": s.id, "status_url": f"/real-search/{s.id}#t={token}", "token": token}


@router.post("/self", status_code=201)
async def self_call(
    body: SelfStart, store: Runs, book: Requests, visitor: Visitor, invite_token: InviteHeader = None
) -> Row:
    """The buyer's own phone rings and they play the shop: the whole real flow, with no shop involved. Only
    with an invite, one number per invite, two a day, counted in the invite's calls; the stop list holds."""
    invite = await require_invite(store, invite_token)
    if not body.consent or not body.own_number:
        raise PhoneError(400, "no_consent", "Tick both boxes to agree before asking for a call.")
    routes.check_hours(own=True)
    national = normalise_phone(body.phone)
    if national is None:
        raise PhoneError(400, "invalid_number", "That isn't a whole Indian mobile number.")
    own = digest(national)
    repo, day = Searches(store), _midnight()
    mine = [x for x in await repo.all() if x.invite_id == invite.id and x.own_hash]
    if any(x.own_hash != own for x in mine):
        raise PhoneError(409, "other_number", "This invite already rings another number.")
    if sum(1 for x in mine if x.expires_at - KEEP >= day) >= SELF_PER_DAY:
        raise PhoneError(429, "self_cap", "Two test calls a day. Try again tomorrow.")
    token = secrets.token_urlsafe(24)
    origin, lang = location(body)
    s = Search(
        id=f"rs_{secrets.token_urlsafe(12)}",
        invite_id=invite.id,
        token_hash=digest(token),
        name=invite.label[:80],
        item=body.item,
        budget_inr=body.budget_inr,
        origin=origin,
        language=lang,
        limit=1,
        expires_at=now() + KEEP,
        queue=[],
        farther=None,
        widened=True,  # one call, then done: never asks to look farther
        own_hash=own,
    )
    try:
        await store.reserve(Quota("invited", 50, day, None, day), visitor, s.id)
    except DailyLimit as error:
        raise PhoneError(429, "daily_cap", "No more requests from here today.") from error
    shop = RealShop(
        osm_id=SELF, name="Your phone", address=None, lat=origin.lat, lng=origin.lng, phone=national
    )
    s.queue = [Candidate(shop=shop)]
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
        elif req and req.run_id and await answered(store, req.run_id):
            # Shown, not saved: the call's row stays "calling" in the search until its result settles it.
            s.calls[-1] = s.calls[-1] | {"status": "connected", "reached": True}
    return s.public()


async def own_phone_recording(
    sid: str, store: Runs, book: Requests, client: routes.Client, token: Token = None
) -> AsyncIterator[httpx.Response]:
    search = await authorized(store, sid, token)
    if not search.own_hash or search.status != "done" or not search.calls:
        raise PhoneError(404, "not_found", "No recording for this search.")
    req = await book.get(search.calls[0]["request_id"])
    if (
        not req
        or req.search_id != sid
        or req.shop_osm_id != SELF
        or req.status != "done"
        or not req.run_id
        or not req.result
        or not req.result.get("reached")
    ):
        raise PhoneError(404, "not_found", "No recording for this search.")

    margin = timedelta(minutes=1)
    start = datetime.fromisoformat(req.created_at) - margin
    end = min(now(), datetime.fromisoformat(req.updated_at or req.created_at) + margin)
    # The request-scoped dependency keeps Sarvam's response open until the player has received the WAV.
    async with AsyncExitStack() as upstream:
        try:
            config = guard.voice_agents()
            http = await upstream.enter_async_context(client())
            url = await voice_agents.recording_url(
                http, config, req.run_id, start.isoformat(), end.isoformat()
            )
            if url is None:
                raise PhoneError(404, "not_found", "This recording isn't available.")
            wav = await upstream.enter_async_context(
                http.stream("GET", url, headers={"X-API-Key": config.key})
            )
            if wav.status_code == 404:
                raise PhoneError(404, "not_found", "This recording isn't available.")
            wav.raise_for_status()
        except (guard.Refused, httpx.HTTPError, ValueError) as error:
            raise PhoneError(
                503, "recording_unavailable", "Couldn't load the recording. Try again."
            ) from error
        if wav.headers.get("content-type", "").split(";", 1)[0].lower() not in {"audio/wav", "audio/x-wav"}:
            raise PhoneError(503, "recording_unavailable", "Couldn't load the recording. Try again.")
        yield wav


@router.get("/{sid}/recording")
async def recording(wav: Annotated[httpx.Response, Depends(own_phone_recording)]) -> StreamingResponse:
    return StreamingResponse(
        wav.aiter_bytes(), media_type="audio/wav",
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )  # fmt: skip


async def answered(store: Store, run_id: str) -> bool:
    """The shopkeeper picked up. Voice Agents says so only through its tools, the first time the agent asks
    one (`/api/phone/verdict` or `/referral`), so a call shows ringing until then."""
    run = await PhoneRun.load(store, run_id)
    return bool(run) and any(e.type == "call.status" and e.status == "connected" for e in run.log.events)


async def farther_web(store: Store, s: Search, osm: list[RealShop]) -> list[WebShop]:
    """The buyer said yes to looking farther: the same web lookup, for the next town out. Only shops this
    search hasn't already called or skipped."""
    if s.farther is None:
        return []
    lookup = webshops.Lookup(WebCache(store), s.kinds or None)
    lookup.osm.extend(osm)
    async with routes.outside() as http:
        web = await webshops.find(s.item, s.farther, s.language, http, Meter(), lookup=lookup)
    seen = {row.get("shop_id") for row in [*s.calls, *s.skipped]}
    return [shop for shop in web if shop.osm_id not in seen]


@router.post("/{sid}/answer")
async def answer(sid: str, store: Runs, book: Requests, body: Reply, token: Token = None) -> Row:
    s = await authorized(store, sid, token)
    q = next((q for q in s.questions if q["proposal_id"] == body.proposal_id), None)
    if s.status != "asking" or not q:
        raise PhoneError(409, "already_answered", "No such proposal still open.")
    s.questions.remove(q)
    if (body.choice is not None and body.place) or (
        q["kind"] in ("farther", "choose") and (body.choice is not None or body.place)
    ):
        raise PhoneError(400, "invalid_request", "Choose one place for a referral.")
    if body.shop_ids is not None and q["kind"] != "choose":
        raise PhoneError(400, "invalid_request", "Only a list of shops takes shop_ids.")
    if body.accepted:
        routes.check_hours()
    if q["kind"] == "farther":
        s.widened = True
        if s.queue:
            # A web shop between 5 and 10 km triggered this question. Preserve the buyer's order.
            if not body.accepted:
                s.queue = [c for c in s.queue if distance(s, c.shop) <= SHOP_REACH_M]
        elif body.accepted:
            shops, _ = await area(s.farther or s.origin, s.kinds, wider=s.farther is None)
            near = [shop for shop in shops if distance(s, shop) > SHOP_REACH_M]
            found = [*near, *await farther_web(store, s, near)]
            if not found:
                s.end("none_farther")
            else:
                # Found, not called: the buyer ticks which, as in the first list.
                s.queue = [Candidate(shop=shop) for shop in found]
                target = s.farther or s.origin
                message = f"Shops around {target.name}. Choose which to call."
                s.questions.append(
                    {
                        "kind": "choose",
                        "proposal_id": "choose",
                        "message": message,
                        "message_en": message,
                        "place": target.model_dump(exclude_none=True),
                        "shops": [shop_row(s.origin, shop) for shop in found],
                    }
                )
                s.status = "asking"
                if not await Searches(store).save(s):
                    raise PhoneError(409, "already_answered", "Somebody else just answered.")
                return s.public()
    elif q["kind"] == "choose":
        if body.accepted:
            by_id = {c.shop.osm_id: c for c in s.queue}
            s.queue = [by_id[key] for key in dict.fromkeys(body.shop_ids or []) if key in by_id]
            if not s.queue:
                raise PhoneError(400, "invalid_request", "Tick at least one shop to call.")
        else:
            s.queue = []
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
