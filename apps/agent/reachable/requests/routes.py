"""Asking for a real shop to be rung, seeing how it went, and the owner's approval.

Anybody may ask; nobody but the owner can make the phone ring, and then only through `phone.start_call` with
every guard it has. The buyer's email is kept for the daily limit and never shown or logged. The shop's number
comes from OpenStreetMap through our own lookup, never from the browser, and leaves only to be rung.
"""

import hashlib
import hmac
import logging
import re
import secrets
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, ConfigDict, Field, StrictBool

from reachable.anywhere.language import of_state
from reachable.anywhere.osm import DETOUR
from reachable.call.numbers import mask_phone
from reachable.events import LeadAdded, Place
from reachable.phone import guard
from reachable.phone.routes import (
    Answer,
    Callee,
    Client,
    Owner,
    PhoneError,
    Runs,
    Visitor,
    _midnight,
    answer_referral,
    start_call,
)  # fmt: skip
from reachable.phone.run import PhoneRun
from reachable.places import km
from reachable.requests.book import KEEP, REQUEST_ID, Book, CallRequest, now
from reachable.requests.recorded import intro_for_a_shop
from reachable.requests.shops import OSM_ID, ShopUnavailable, find_near, look_up
from reachable.search.words import UNCONFIRMED, Finding, plain_summary
from reachable.spoken import Spoken
from reachable.store import DailyLimit, Quota, Store

logger = logging.getLogger("reachable.requests")
router = APIRouter()

PER_EMAIL, PER_ADDRESS, PER_DAY = 1, 2, 50  # a day; every request still waits for the owner
TOKEN_HEADER = "X-Request-Token"
WAITING = "Waiting for the owner to approve the call."
NOT_AGREED = "We'll call when this shop has agreed to be called."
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


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _callable(found: CallRequest) -> bool:
    """Only shops that agreed: today, the numbers on the allowlist."""
    return bool(found.shop_phone) and found.shop_phone in guard.allowlist()


def _waiting(found: CallRequest) -> str:
    """Honest about why it waits: no number to ring, a shop that hasn't agreed, or only the owner."""
    if not found.shop_phone:
        return NO_NUMBER
    return WAITING if _callable(found) else NOT_AGREED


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
    email: Annotated[str, Field(min_length=3, max_length=254)]
    item: Annotated[str, Field(min_length=1, max_length=100)]
    budget_inr: Annotated[int, Field(ge=1, le=10_000_000)] | None = None
    place: Where
    shop_osm_id: Annotated[str, Field(max_length=20)]
    consent: StrictBool = False  # a tick, sent as `true`; pydantic would also take "yes" or 1 for a bool
    lang: Spoken | None = None


@router.post("/api/requests", status_code=201)
async def ask(store: Runs, book: Requests, visitor: Visitor, client: Client, body: Ask) -> dict[str, Any]:
    if body.consent is not True:
        raise PhoneError(400, "no_consent", "Tick the box to agree before asking for a call.")
    email = body.email.casefold()
    if not _EMAIL.fullmatch(email):
        raise PhoneError(400, "invalid_email", "That doesn't look like an email address.")
    if not OSM_ID.fullmatch(body.shop_osm_id):
        raise PhoneError(400, "invalid_shop", "Choose a shop from the list.")
    if await book.emails_since(email, _midnight()) >= PER_EMAIL:
        raise PhoneError(429, "daily_cap", "One request a day for each email address.")
    request_id = f"req_{secrets.token_urlsafe(12)}"
    try:
        await store.reserve(
            Quota("request", PER_ADDRESS, _midnight(), PER_DAY, _midnight()), visitor, request_id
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
        token_hash=_hash(token),
    )  # fmt: skip
    await book.add(found)
    logger.info(
        "request %s for %s: %s", request_id, shop.osm_id, "callable" if _callable(found) else "not agreed"
    )
    return {
        "id": request_id, "status": "waiting", "message": _waiting(found),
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
        or not hmac.compare_digest(found.token_hash, _hash(x_request_token))
    ):
        raise PhoneError(404, "not_found", "No such request.")
    if found.status == "calling" and found.run_id:
        found = await settle(store, book, found) or found  # in case the webhook's turn was missed
    message = MESSAGES[found.status] if found.status != "waiting" else _waiting(found)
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
    x_request_token: Annotated[str | None, Header()] = None,
) -> dict[str, Any]:
    """The buyer's yes or no to the shop a shopkeeper sent us to. A yes is a new request, for the owner."""
    found = await book.get(request_id) if REQUEST_ID.fullmatch(request_id) else None
    if (
        found is None
        or not x_request_token
        or not hmac.compare_digest(found.token_hash, _hash(x_request_token))
    ):
        raise PhoneError(404, "not_found", "No such request.")
    if not found.run_id:
        raise PhoneError(409, "already_answered", "No such proposal still open.")
    return await answer_referral(store, client, found.run_id, body)


# --- after the call -----------------------------------------------------------------------------------------


def road_km(found: CallRequest) -> float:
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
    turns = [{"speaker": e.speaker, "text": e.text} for e in events if e.type == "call.turn" and e.final]
    return reached, {
        "line": plain_summary(lang, [finding], declined=False), "lang": lang, "has_item": has,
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
            await settle(store, book, found)

    return told


# --- a shop a shopkeeper sent us to ------------------------------------------------------------------------


def referred(book: Book):  # noqa: ANN201
    """For `phone.routes.REFERRED`: a yes to a referral. Finds the shop in OpenStreetMap near the place the
    buyer confirmed and makes it a request, waiting for the owner, like any other: nobody is rung here."""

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
            shop_lng=shop.lng, shop_phone=shop.phone, language=run.lang, token_hash=_hash(token),
            source="referral", referred_from=source.id if source else run.run_id,
        )  # fmt: skip
        await book.add(found)
        why = "callable" if _callable(found) else "no number" if not shop.phone else "not agreed"
        logger.info("referral %s from %s: %s, %s", found.id, run.run_id, shop.osm_id, why)
        return {"id": found.id, "status": "waiting", "message": _waiting(found),
                "shop": {"name": shop.name, "address": shop.address},
                "status_url": f"/request/{found.id}#t={token}", "token": token}  # fmt: skip

    return ask_for


# --- the owner ----------------------------------------------------------------------------------------------


@router.get("/api/owner/requests")
async def waiting_list(_: Owner, book: Requests) -> dict[str, Any]:
    """No email, and the number masked: the owner decides by the shop, not by who asked."""
    return {"requests": [{
        "id": r.id, "created_at": r.created_at, "status": r.status, "name": r.name, "item": r.item,
        "budget_inr": r.budget_inr, "place": r.place_label, "language": r.language, "run_id": r.run_id,
        "source": r.source, "referred_from": r.referred_from, "message": _waiting(r),
        "shop": {"osm_id": r.shop_osm_id, "name": r.shop_name, "address": r.shop_address,
                 "phone_masked": mask_phone(r.shop_phone) if r.shop_phone else None},
        "callable": _callable(r),
    } for r in await book.all()]}  # fmt: skip


async def _owned(book: Book, request_id: str) -> CallRequest:
    found = await book.get(request_id) if REQUEST_ID.fullmatch(request_id) else None
    if found is None:
        raise PhoneError(404, "not_found", "No such request.")
    if found.status != "waiting":
        raise PhoneError(409, "not_waiting", f"This request is {found.status}.")
    return found


@router.post("/api/owner/requests/{request_id}/approve")
async def approve(
    request_id: str, _: Owner, store: Runs, book: Requests, visitor: Visitor, client: Client
) -> dict[str, Any]:
    found = await _owned(book, request_id)
    if not found.shop_phone:
        raise PhoneError(409, "no_number", "OpenStreetMap has no number for this shop.")
    if await book.move(found.id, ("waiting",), status="approved") is None:
        raise PhoneError(409, "not_waiting", "Somebody else has just answered this request.")
    callee = Callee(
        number=found.shop_phone, name=found.shop_name, shop_id=f"phone-{found.shop_osm_id}",
        place={"name": found.shop_address or found.shop_name, "lat": found.shop_lat, "lng": found.shop_lng},
        origin={"name": found.place_label, "lat": found.place_lat, "lng": found.place_lng},
        intro=intro_for_a_shop(found.language),
    )  # fmt: skip
    try:
        placed = await start_call(
            store, visitor, client, callee, found.item, found.language, found.budget_inr
        )
    except PhoneError as refused:
        # Not rung: a guard said no (allowlist, off, caps), so it waits; or Voice Agents refused it.
        back = "failed" if refused.code == "call_failed" else "waiting"
        await book.move(found.id, ("approved",), status=back)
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
