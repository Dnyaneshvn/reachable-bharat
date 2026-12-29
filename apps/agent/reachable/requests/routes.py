"""Buyers ask for OSM shops. Invites and owner approvals share one dial path."""

import hmac
import logging
import re
import secrets
from typing import Annotated, Any, Literal

import httpx
from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, ConfigDict, Field, StrictBool

from reachable.anywhere.language import of_state
from reachable.anywhere.osm import DETOUR
from reachable.call.numbers import mask_phone
from reachable.events import LeadAdded, Place
from reachable.phone.registry import Invite, Registry, digest
from reachable.phone.routes import (
    REFUSALS,
    Answer,
    Callee,
    Client,
    Owner,
    PhoneError,
    Runs,
    Visitor,
    _midnight,
    answer_referral,
    check_hours,
    start_call,
)  # fmt: skip
from reachable.phone.run import PhoneRun
from reachable.places import km
from reachable.requests.book import KEEP, REQUEST_ID, Book, CallRequest, now
from reachable.requests.recorded import intro_for_a_shop
from reachable.requests.searches import Searches
from reachable.requests.shops import OSM_ID, ShopUnavailable, find_near, look_up
from reachable.runlog import fold_glosses
from reachable.search.words import UNCONFIRMED, Finding, plain_summary
from reachable.spoken import Spoken
from reachable.store import DailyLimit, Quota, Store

logger = logging.getLogger("reachable.requests")
SELF = "self"  # the shop id of a buyer's own phone, in a test call (`/api/real-search/self`)
router = APIRouter()

PER_ADDRESS, PER_DAY = 2, 50
TOKEN_HEADER = "X-Request-Token"
WAITING = "Waiting for the owner to approve the call."
NO_NUMBER = "OpenStreetMap has no phone number for this shop, so we can't call it."
MESSAGES = {
    "waiting": WAITING, "approved": "Calling the shop now.", "calling": "Calling the shop now.",
    "declined": "This call won't be made.", "done": "The call is over.",
    "failed": "We couldn't reach the shop.",
}  # fmt: skip
_EMAIL = re.compile(r"[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s.]{2,}")


def the_book(request: Request) -> Book:
    return request.app.state.book


Requests = Annotated[Book, Depends(the_book)]


def _message(found: CallRequest) -> str:
    if found.status != "waiting":
        return MESSAGES[found.status]
    return found.waiting_reason or (WAITING if found.shop_phone else NO_NUMBER)


InviteHeader = Annotated[str | None, Header(alias="X-Reachable-Invite")]


async def _invite(store: Store, token: str | None) -> Invite | None:
    if not token or len(token) != 32:
        return None
    rows = await Registry(store).invites(token)
    return rows[0] if rows else None


async def require_invite(store: Store, token: str | None) -> Invite:
    invite = await _invite(store, token)
    if not invite or invite.switched_off_at:
        raise PhoneError(
            403,
            "invite_required",
            "Real calls are by invite. Ask for access and we'll let you know on your status page.",
        )
    return invite


class NewInvite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    label: Annotated[str, Field(min_length=1, max_length=120)]
    kind: Literal["person", "reviewers"]
    per_day: Annotated[int, Field(strict=True, ge=1, le=30)] = 5


@router.post("/api/owner/invites", status_code=201)
async def create_invite(_: Owner, store: Runs, body: NewInvite) -> dict[str, str]:
    token = secrets.token_urlsafe(24)
    invite = Invite(
        id=f"inv_{secrets.token_urlsafe(12)}",
        token_hash=digest(token),
        created_at=now().isoformat(),
        **body.model_dump(),
    )
    await Registry(store).add(invite)
    return {"id": invite.id, "link": f"/join#i={token}"}


@router.get("/api/owner/invites")
async def list_invites(_: Owner, store: Runs) -> dict[str, Any]:
    registry = Registry(store)
    counts = await registry.counts(_midnight())
    return {
        "invites": [
            {
                "id": i.id,
                "label": i.label,
                "kind": i.kind,
                "per_day": i.per_day,
                "calls_today": counts[i.id],
                "last_used_at": i.last_used_at,
                "on": not i.switched_off_at,
            }
            for i in await registry.invites()
        ]
    }


@router.post("/api/owner/invites/{invite_id}/off")
async def switch_off(_: Owner, store: Runs, invite_id: str) -> dict[str, Any]:
    if not re.fullmatch(r"inv_[A-Za-z0-9_-]{16}", invite_id) or not await Registry(store).mark(
        invite_id, off=True
    ):
        raise PhoneError(404, "not_found", "No such invite.")
    return {"id": invite_id, "on": False}


@router.get("/api/invites/me")
async def me(store: Runs, visitor: Visitor, token: InviteHeader = None) -> dict[str, Any]:
    day = _midnight()
    try:
        await store.reserve(Quota("invite", 100, day, None, day), visitor, None)
    except DailyLimit as limit:
        raise PhoneError(429, "rate_limited", "Too many invite checks today.") from limit
    invite = await _invite(store, token)
    if not invite:
        raise PhoneError(404, "not_found", "No such invite.")
    used = (await Registry(store).counts(day))[invite.id]
    return {
        "label": invite.label,
        "kind": invite.kind,
        "per_day": invite.per_day,
        "left_today": max(0, invite.per_day - used),
        "on": not invite.switched_off_at,
    }


class Stop(BaseModel):
    request_id: str


@router.post("/api/owner/stops")
async def stop(_: Owner, store: Runs, book: Requests, body: Stop) -> dict[str, bool]:
    found = await book.get(body.request_id) if REQUEST_ID.fullmatch(body.request_id) else None
    if not found:
        raise PhoneError(404, "not_found", "No such request.")
    if not found.shop_phone:
        raise PhoneError(409, "no_number", NO_NUMBER)
    await Registry(store).stop(digest(found.shop_phone), "owner")
    return {"ok": True}


# --- the buyer ----------------------------------------------------------------------------------------------


class Where(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    label: Annotated[str, Field(min_length=1, max_length=200)]
    lat: Annotated[float, Field(ge=-90, le=90)]
    lng: Annotated[float, Field(ge=-180, le=180)]
    state: Annotated[str, Field(max_length=60)] | None = None


class Ask(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: Annotated[str, Field(min_length=1, max_length=80)]
    email: Annotated[str, Field(min_length=3, max_length=254)] | None = None
    item: Annotated[str, Field(min_length=1, max_length=100)]
    budget_inr: Annotated[int, Field(ge=1, le=10_000_000)] | None = None
    place: Where
    shop_osm_id: Annotated[str, Field(max_length=20)]
    consent: StrictBool = False  # a tick, sent as `true`; pydantic would also take "yes" or 1 for a bool
    lang: Spoken | None = None


@router.post("/api/requests", status_code=201)
async def ask(
    store: Runs,
    book: Requests,
    visitor: Visitor,
    client: Client,
    body: Ask,
    invite_token: InviteHeader = None,
) -> dict[str, Any]:
    invite = await require_invite(store, invite_token)
    if body.consent is not True:
        raise PhoneError(400, "no_consent", "Tick the box to agree before asking for a call.")
    check_hours()
    email = body.email.casefold() if body.email else None
    if email and not _EMAIL.fullmatch(email):
        raise PhoneError(400, "invalid_email", "That doesn't look like an email address.")
    if not OSM_ID.fullmatch(body.shop_osm_id):
        raise PhoneError(400, "invalid_shop", "Choose a shop from the list.")
    request_id = f"req_{secrets.token_urlsafe(12)}"
    try:
        await store.reserve(
            Quota("invited", PER_DAY, _midnight(), None, _midnight()),
            visitor,
            request_id,
        )
    except DailyLimit as limit:
        raise PhoneError(429, "daily_cap", "No more requests from here today.") from limit
    try:
        async with client() as http:
            shop = await look_up(http, body.shop_osm_id)
    except ShopUnavailable as error:
        await store.give_back(request_id)
        raise PhoneError(
            503, "shops_unavailable", "We can't look the shop up just now. Try again soon."
        ) from error
    if shop is None:
        await store.give_back(request_id)
        raise PhoneError(404, "unknown_shop", "We can't find that shop.")
    token = secrets.token_urlsafe(24)
    created = now()
    lang = body.lang or (of_state(body.place.state)["lang"] if body.place.state else "hi-IN")
    found = CallRequest(
        id=request_id, created_at=created.isoformat(), expires_at=(created + KEEP).isoformat(),
        status="waiting",
        name=body.name, email=email, item=body.item, budget_inr=body.budget_inr, place_label=body.place.label,
        place_lat=body.place.lat, place_lng=body.place.lng, shop_osm_id=shop.osm_id, shop_name=shop.name,
        shop_address=shop.address, shop_lat=shop.lat, shop_lng=shop.lng, shop_phone=shop.phone, language=lang,
        token_hash=digest(token), invite_id=invite.id,
    )  # fmt: skip
    await book.add(found)
    return {
        "id": request_id, **await _automatic(store, book, visitor, client, found),
        # Shown once: there is no email. In the fragment, so it never reaches a server's logs.
        "status_url": f"/request/{request_id}#t={token}", "token": token,
    }  # fmt: skip


@router.get("/api/requests/{request_id}")
async def status(
    request_id: str,
    store: Runs,
    book: Requests,
    x_request_token: Annotated[str | None, Header()] = None,
) -> dict[str, Any]:
    """The same answer for no such request and a wrong token: neither says whether the other exists."""
    found = await book.get(request_id) if REQUEST_ID.fullmatch(request_id) else None
    if (
        found is None
        or not x_request_token
        or not hmac.compare_digest(found.token_hash, digest(x_request_token))
    ):
        raise PhoneError(404, "not_found", "No such request.")
    if found.status == "calling" and found.run_id:
        found = await settle(store, book, found) or found  # in case the webhook's turn was missed
    message = _message(found)
    answer: dict[str, Any] = {
        "id": found.id, "status": found.status, "message": message, "created_at": found.created_at,
        "expires_at": found.expires_at, "item": found.item, "budget_inr": found.budget_inr,
        "place": found.place_label, "shop": {"name": found.shop_name, "address": found.shop_address},
        "language": found.language,
    }  # fmt: skip
    if found.result:
        answer["result"] = found.result
    if found.status in ("done", "failed") and found.run_id:
        run = await PhoneRun.load(store, found.run_id)
        if run and (asks := run.open_referrals()):
            # The shopkeeper sent us to another shop: the buyer says where, and whether to ask for it.
            answer["referrals"] = [e.model_dump(exclude_none=True, include=_ASKED) for e in asks]
    return answer


_ASKED = {"proposal_id", "message", "message_en", "place", "heard", "candidates"}


@router.post("/api/requests/{request_id}/answer")
async def answer(
    request_id: str,
    store: Runs,
    book: Requests,
    client: Client,
    body: Answer,
    visitor: Visitor,
    x_request_token: Annotated[str | None, Header()] = None,
) -> dict[str, Any]:
    """A yes creates a new request with the original invite."""
    found = await book.get(request_id) if REQUEST_ID.fullmatch(request_id) else None
    if (
        found is None
        or not x_request_token
        or not hmac.compare_digest(found.token_hash, digest(x_request_token))
    ):
        raise PhoneError(404, "not_found", "No such request.")
    if not found.run_id:
        raise PhoneError(409, "already_answered", "No such proposal still open.")
    reply = await answer_referral(store, client, found.run_id, body)
    made = reply.get("request")
    if found.invite_id and made and made.get("id"):
        child = await book.get(made["id"])
        if child:
            made.update(await _automatic(store, book, visitor, client, child))
    return reply


# --- after the call -----------------------------------------------------------------------------------------


def road_km(found: CallRequest) -> float | None:
    if found.unlocated:
        return None
    return round(km(found.place_lat, found.place_lng, found.shop_lat, found.shop_lng) * DETOUR, 1)


def result_of(found: CallRequest, run: PhoneRun) -> tuple[bool, dict[str, Any]]:
    """What the buyer sees: the search's own summary line, in their language, and the call's words, numbers
    masked as in every event."""
    events = run.log.events
    verdict = next((e for e in reversed(events) if e.type == "verdict.set"), None)
    ended = next((e for e in events if e.type == "call.ended"), None)
    reached = bool(ended and ended.reached)
    has, price = (verdict.has_item, verdict.price_inr) if verdict else ("unknown", None)
    if not reached:
        said = "never answered"
    elif has == "yes" and price is None:
        said = UNCONFIRMED
    elif has == "yes":
        over = found.budget_inr is not None and price > found.budget_inr
        said = "has it, but over the price limit" if over else "has it"
    else:
        said = "doesn't have it" if has == "no" else "answered, but it stayed unclear"
    finding = Finding(
        found.shop_name, found.shop_name, found.place_label, road_km(found), said, price, about=True
    )
    lang = found.language
    # English under the original, where the record has it: the line's own English, and a turn's gloss (a
    # phone run glosses none yet). Never a new translation here: the page falls back to the English verdict.
    turns = [
        {"speaker": e.speaker, "text": e.text, **({"text_en": e.gloss_en} if e.gloss_en else {})}
        for e in fold_glosses(events)
        if e.type == "call.turn" and e.final
    ]
    english = {} if lang == "en-IN" else {"line_en": plain_summary("en-IN", [finding], declined=False)}
    return reached, {
        "line": plain_summary(lang, [finding], declined=False), **english, "lang": lang, "has_item": has,
        "price_inr": price if has == "yes" else None, "reached": reached, "transcript": turns,
    }  # fmt: skip


async def settle(store: Store, book: Book, found: CallRequest) -> CallRequest | None:
    run = await PhoneRun.load(store, found.run_id) if found.run_id else None
    if run is None or not run.call_over:  # a referral may still wait for the buyer: the call is over
        return None
    reached, result = result_of(found, run)
    return await book.move(found.id, ("calling",), status="done" if reached else "failed", result=result)


def after_call(book: Book):  # noqa: ANN201
    async def told(store: Store, run: PhoneRun) -> None:
        if found := await book.by_run(run.run_id):
            settled = await settle(store, book, found)
            if settled and settled.search_id:
                from reachable.requests.real import advance

                await advance(store, book, settled.search_id, settled.id)

    return told


# --- a shop a shopkeeper sent us to ------------------------------------------------------------------------


def referred(book: Book):  # noqa: ANN201
    """For `phone.routes.REFERRED`: a yes to a referral. Finds the shop in OpenStreetMap near the place the
    buyer confirmed and makes it a request, inheriting the original invite."""

    async def ask_for(
        store: Store, run: PhoneRun, lead: LeadAdded, place: Place, http: httpx.AsyncClient
    ) -> dict[str, Any]:
        try:
            shop = await find_near(http, lead.shop.name, place.lat, place.lng)
        except ShopUnavailable as error:
            raise PhoneError(
                503, "shops_unavailable", "We can't look the shop up just now. Try again soon."
            ) from error
        if shop is None:
            nobody = (
                f"We couldn't find {lead.shop.name} near {place.name} on OpenStreetMap, so we can't call it."
            )
            return {"id": None, "status": None, "message": nobody}
        source = await book.by_run(run.run_id)  # a buyer's request; or the owner's own call, with no buyer
        token, created = secrets.token_urlsafe(24), now()
        found = CallRequest(
            id=f"req_{secrets.token_urlsafe(12)}", created_at=created.isoformat(),
            expires_at=(created + KEEP).isoformat(), status="waiting",
            name=source.name if source else "The owner's call", email=None, item=run.brief.item,
            budget_inr=run.brief.budget_inr,
            place_label=source.place_label if source else place.name,
            place_lat=source.place_lat if source else place.lat,
            place_lng=source.place_lng if source else place.lng,
            shop_osm_id=shop.osm_id, shop_name=shop.name, shop_address=shop.address, shop_lat=shop.lat,
            shop_lng=shop.lng, shop_phone=shop.phone, language=run.lang, token_hash=digest(token),
            invite_id=source.invite_id if source else None,
            referring_shop=source.shop_name if source else None,
            source="referral", referred_from=source.id if source else run.run_id,
        )  # fmt: skip
        await book.add(found)
        return {"id": found.id, "status": "waiting", "message": _message(found),
                "shop": {"name": shop.name, "address": shop.address},
                "status_url": f"/request/{found.id}#t={token}", "token": token}  # fmt: skip

    return ask_for


# --- the owner ----------------------------------------------------------------------------------------------


@router.get("/api/owner/requests")
async def waiting_list(_: Owner, book: Requests, store: Runs) -> dict[str, Any]:
    """No email, and the number masked: the owner decides by the shop, not by who asked."""
    registry = Registry(store)
    labels = {i.id: i.label for i in await registry.invites()}
    rows = [r for r in await book.all() if not r.search_id or r.run_id]
    phones = {r.id: digest(r.shop_phone) for r in rows if r.shop_phone and r.status == "waiting"}
    blocked = await registry.blocked(set(phones.values()))
    reasons = {key: REFUSALS[blocked[h]] for key, h in phones.items() if h in blocked}

    searches = [s.public() | {"invite_label": labels.get(s.invite_id)} for s in await Searches(store).all()]
    return {"searches": searches, "requests": [{
        "id": r.id, "created_at": r.created_at, "status": r.status, "name": r.name, "item": r.item,
        "budget_inr": r.budget_inr, "place": r.place_label, "language": r.language, "run_id": r.run_id,
        "source": r.source, "referred_from": r.referred_from, "message": reasons.get(r.id, _message(r)),
        "search_id": r.search_id, "invite_label": labels.get(r.invite_id), "result": r.result,
        "shop": {"osm_id": r.shop_osm_id, "name": r.shop_name, "address": r.shop_address,
                 "phone_masked": mask_phone(r.shop_phone) if r.shop_phone else None},
        "callable": r.id in phones and r.id not in reasons,
    } for r in rows]}  # fmt: skip


async def _owned(book: Book, request_id: str) -> CallRequest:
    found = await book.get(request_id) if REQUEST_ID.fullmatch(request_id) else None
    if found is None:
        raise PhoneError(404, "not_found", "No such request.")
    if found.search_id or found.status != "waiting":
        raise PhoneError(409, "not_waiting", f"This request is {found.status}.")
    return found


@router.post("/api/owner/requests/{request_id}/approve")
async def approve(
    request_id: str, _: Owner, store: Runs, book: Requests, visitor: Visitor, client: Client
) -> dict[str, Any]:
    return await _dial(store, book, visitor, client, await _owned(book, request_id), automatic=False)


async def _automatic(
    store: Store, book: Book, visitor: str, client: Client, found: CallRequest
) -> dict[str, str]:
    if not found.invite_id or not found.shop_phone:
        return {"status": found.status, "message": _message(found)}
    try:
        await _dial(store, book, visitor, client, found, automatic=True)
    except PhoneError:
        found = await book.get(found.id) or found
        return {"status": found.status, "message": _message(found)}
    return {"status": "calling", "message": MESSAGES["calling"]}


async def _dial(
    store: Store, book: Book, visitor: str, client: Client, found: CallRequest, *, automatic: bool
) -> dict[str, Any]:
    own = found.shop_osm_id == SELF
    check_hours(own=own)
    if not found.shop_phone:
        raise PhoneError(409, "no_number", "OpenStreetMap has no number for this shop.")
    if not found.search_id and await book.move(found.id, ("waiting",), status="approved") is None:
        raise PhoneError(409, "not_waiting", "Somebody else has just answered this request.")
    flags = {"unlocated": True} if found.unlocated else {"approx": True} if found.source == "web" else {}
    callee = Callee(
        from_osm=True, invite_id=found.invite_id if automatic else None,
        number=found.shop_phone, name=found.shop_name, shop_id=f"phone-{found.shop_osm_id}",
        place={"name": found.shop_address or found.shop_name, "lat": found.shop_lat, "lng": found.shop_lng,
               **flags},
        origin={"name": found.place_label, "lat": found.place_lat, "lng": found.place_lng},
        intro=intro_for_a_shop(found.language, found.referring_shop),
        own=own,
    )  # fmt: skip
    try:
        placed = await start_call(
            store, visitor, client, callee, found.item, found.language, found.budget_inr
        )
    except PhoneError as refused:
        # Keep the reason for subsequent status checks without exposing server configuration.
        back = "failed" if found.search_id or refused.code == "call_failed" else "waiting"
        reason = "Real calls are not set up yet." if refused.code == "not_configured" else str(refused)
        await book.move(found.id, ("approved",), status=back, waiting_reason=reason)
        logger.info("request %s not called: %s", found.id, refused.code)
        raise
    await book.move(found.id, ("approved",), status="calling", run_id=placed["run_id"])
    logger.info("request %s calling %s", found.id, placed["phone_masked"])
    return {"id": found.id, "status": "calling", **placed}


@router.post("/api/owner/requests/{request_id}/decline")
async def decline(request_id: str, _: Owner, book: Requests) -> dict[str, str]:
    found = await _owned(book, request_id)
    if await book.move(found.id, ("waiting",), status="declined") is None:
        raise PhoneError(409, "not_waiting", "Somebody else has just answered this request.")
    return {"id": found.id, "status": "declined"}
