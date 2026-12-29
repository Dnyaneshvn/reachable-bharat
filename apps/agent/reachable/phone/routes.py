"""The endpoints: one the site calls to ring a phone, and the ones Voice Agents calls during and after it.

Voice Agents' tools send `X-Reachable-Secret` (or `Authorization: Bearer …`) with the shared secret; its
webhook brings back `metadata.token`, a keyed hash of the run, because a webhook given with the call takes no
headers. Anything without them is refused before it is read.
"""

import logging
import re
import secrets
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, ConfigDict, Field

from reachable import settings
from reachable.api.limits import visitor_id
from reachable.brief import Brief
from reachable.call import prompt
from reachable.call.numbers import NumberMask
from reachable.demo_town.town import HOME
from reachable.events import LeadAdded, Place
from reachable.phone import guard, voice_agents
from reachable.phone.registry import Registry
from reachable.phone.run import CALL, LEAD, SHOP, NeedsPlace, PhoneRun, judge_call, lock, turns_of
from reachable.search.plan import name_item
from reachable.spoken import NAME, Spoken
from reachable.store import DailyLimit, Quota, Store
from reachable.usage import Meter

logger = logging.getLogger("reachable.phone")
router = APIRouter(prefix="/api/phone")
# Told when a call's run has ended, with its events. `reachable.requests` adds itself, so this module needn't
# know about it.
AFTER_CALL: list[Callable[[Store, PhoneRun], Awaitable[None]]] = []


class PhoneError(Exception):
    """Answered as `{"error": {"code", "message"}}`, like every other error of the API."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code = status, code


def the_store(request: Request) -> Store:
    return request.app.state.store


def the_visitor(request: Request) -> str:
    """As `api.app.visitor`, which imports this module."""
    address = request.client.host if request.client else "unknown"
    if settings.ON_VERCEL:
        address = request.headers.get("x-forwarded-for", address).split(",")[0].strip()
    return visitor_id(address)


def outside() -> httpx.AsyncClient:
    """Replaced in tests."""
    return httpx.AsyncClient()


Runs = Annotated[Store, Depends(the_store)]
Visitor = Annotated[str, Depends(the_visitor)]
Client = Annotated[Callable[[], httpx.AsyncClient], Depends(lambda: outside)]


def from_voice_agents(
    x_reachable_secret: Annotated[str | None, Header()] = None,
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    bearer = authorization[7:] if authorization and authorization.lower().startswith("bearer ") else None
    if not (guard.secret_ok(x_reachable_secret) or guard.secret_ok(bearer)):
        raise PhoneError(401, "unauthorized", "Not from our Voice Agents app.")


Trusted = Annotated[None, Depends(from_voice_agents)]


# --- the site: ring a phone ---------------------------------------------------------------------------------


class Ring(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    phone: Annotated[str, Field(min_length=10, max_length=20)]
    item: Annotated[str, Field(min_length=1, max_length=100)]
    lang: Spoken = "mr-IN"
    max_price_inr: Annotated[int, Field(ge=1, le=10_000_000)] | None = None


def _midnight() -> datetime:
    now = datetime.now(UTC) + timedelta(hours=5, minutes=30)  # the day is India's
    return now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(hours=5, minutes=30)


def the_owner(authorization: Annotated[str | None, Header()] = None) -> None:
    """Before the body is read, and before anything about calls is said."""
    if not guard.owner_ok(authorization):
        raise PhoneError(401, "unauthorized", "Only the owner can start a call.")


Owner = Annotated[None, Depends(the_owner)]


@dataclass(frozen=True)
class Callee:
    """Who is rung. The owner's own phone, or a real shop a buyer asked for (`reachable.requests`)."""

    number: str
    from_osm: bool = False
    invite_id: str | None = None
    name: str = "Your phone"
    shop_id: str = SHOP
    place: dict[str, Any] | None = None  # the shop's, if known
    origin: dict[str, Any] | None = None  # where the buyer is; Phaltan for the owner's test calls
    intro: str | None = None  # the first sentence, if not `prompt.disclosure`
    own: bool = False  # a buyer's own phone, playing the shop: not a shop dial, so no 7-day block


REFUSALS = {
    "recent": "This shop was called this week.",
    "stopped": "This shop asked not to be called.",
    "invite_off": "This invite has been switched off.",
    "invite_cap": "No more calls on this invite today.",
}


def check_hours(*, own: bool = False) -> None:
    if not guard.call_allowed_now(own=own):
        raise PhoneError(409, "shops_closed", "Outside shop calling hours. Please try again later.")


async def start_call(
    store: Store,
    visitor: str,
    client: Callable[[], httpx.AsyncClient],
    callee: Callee,
    item: str,
    lang: Spoken,
    budget_inr: int | None,
) -> dict[str, Any]:
    """Every guard, then the run and the call. The only way a phone is rung."""
    try:
        national = guard.allowed_number(callee.number, from_osm=callee.from_osm)
        config = guard.voice_agents()
    except guard.Refused as refused:
        status = {"real_calls_off": 503, "not_configured": 503, "invalid_number": 400}.get(refused.code, 403)
        raise PhoneError(status, refused.code, str(refused)) from refused
    run_id = f"run_{secrets.token_urlsafe(12)}"
    intro = callee.intro or prompt.disclosure(lang)
    async with client() as http:
        brief = Brief(lang=lang, item=await name_item(item, lang, http, Meter()), budget_inr=budget_inr)
        registry = Registry(store)
        day, most = _midnight(), guard.calls_per_day()
        if not guard.real_calls_on():
            raise PhoneError(503, "real_calls_off", "Real calls are switched off.")
        if callee.from_osm:
            check_hours(own=callee.own)
        shop = callee.from_osm and not callee.own
        reason = await registry.claim(run_id, national, shop, callee.invite_id, day)
        if reason != "ok":
            raise PhoneError(409, reason, REFUSALS[reason])
        try:
            await store.reserve(Quota("phone", most, day, most, day), visitor, run_id)
        except DailyLimit as limit:
            await registry.release(run_id)
            raise PhoneError(429, "daily_cap", "No more real calls today.") from limit
        except Exception:
            await registry.release(run_id)
            raise
        try:
            await store.open_run(run_id, "phone")
            run = PhoneRun(store, run_id, [])
            origin = callee.origin or {"name": HOME.name, "lat": HOME.lat, "lng": HOME.lng}
            masked = guard.masked(national)
            run.log.emit("run.started", buyer_lang=lang, origin=origin)
            run.log.emit("brief.set", item=brief.item, must_have=[], budget_inr=brief.budget_inr,
                         area={**origin, "radius_km": 1}, source="text")  # fmt: skip
            shop = {
                "id": callee.shop_id,
                "name": callee.name,
                "place": callee.place or origin,
                "phone_masked": masked,
            }
            run.log.emit("lead.added", lead_id=LEAD, shop=shop, source="buyer")
            run.log.emit("call.started", call_id=CALL, lead_id=LEAD, attempt=1)
            run.log.emit("call.status", call_id=CALL, status="dialing")
            await run.save()
            variables = {
                "run_id": run_id, "item": brief.item, "budget": str(brief.budget_inr or ""),
                "language": NAME[lang], "intro": intro,
            }  # fmt: skip
        except Exception:
            await registry.release(run_id)
            await store.give_back(run_id)
            raise
        try:
            attempt = await voice_agents.place_call(
                http, config, national, lang, variables,
                {"run_id": run_id, "token": guard.run_token(run_id)}, intro,
            )  # fmt: skip
        except voice_agents.NotPlaced as error:
            await registry.release(run_id)
            await store.give_back(run_id)
            async with lock(run_id):
                run.finish("failed", [], None)
                run.close()
                await run.save()
            raise PhoneError(502, "call_failed", str(error)) from error
    if callee.invite_id:
        try:
            await registry.mark(callee.invite_id, off=False)
        except Exception:
            logger.warning("Could not update last use for %s", run_id)
    return {"run_id": run_id, "attempt_id": attempt, "phone_masked": masked,
            "max_duration_s": guard.call_seconds()}  # fmt: skip


@router.post("/call", status_code=201)
async def ring(_: Owner, store: Runs, visitor: Visitor, client: Client, body: Ring) -> dict[str, Any]:
    return await start_call(
        store, visitor, client, Callee(body.phone), body.item, body.lang, body.max_price_inr
    )


# --- Voice Agents, during the call --------------------------------------------------------------------------


class FromCall(BaseModel):
    """What a tool sends. Lenient: Voice Agents' tool editor decides the shape; extra fields are ignored."""

    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    run_id: Annotated[str, Field(max_length=80)]


async def _open(store: Store, run_id: str) -> PhoneRun:
    run = await PhoneRun.load(store, run_id)
    if run is None:
        raise PhoneError(404, "not_found", "No such call.")
    return run


def _stop_now(run: PhoneRun) -> str | None:
    """What the agent must do instead, if the call has to end. Voice Agents' own length limit is set in its
    dashboard; this holds even if that one isn't."""
    if not guard.real_calls_on():
        return "Real calls have been switched off. Say sorry, thank them, say goodbye and end the call now."
    if run.call_over or run.seconds_since_placed() > guard.call_seconds() + 30:  # 30 s of ringing
        return "The time for this call is up. Thank them, say goodbye and end the call now."
    return None


@router.post("/stop")
async def stop_calls(_: Trusted, store: Runs, body: FromCall) -> dict[str, str]:
    async with lock(body.run_id):
        run = await _open(store, body.run_id)
        if stop := _stop_now(run):
            return {"say": stop}
        registry = Registry(store)
        hashed = await registry.number_for(body.run_id)
        if not hashed:
            raise PhoneError(404, "not_found", "No number for this call.")
        await registry.stop(hashed, "on_call")
    return {"say": "Sorry for the trouble. We won't call you again. Say goodbye and end the call."}


@router.post("/brief")
async def brief_for(_: Trusted, store: Runs, body: FromCall) -> dict[str, Any]:
    run = await _open(store, body.run_id)
    found = run.brief
    say = _stop_now(run) or f"Ask whether they have {found.item}."
    return {
        "item": found.item, "must_have": found.must_have,
        "budget_inr": found.budget_inr, "language": NAME[run.lang], "intro": prompt.disclosure(run.lang),
        "say": say,
    }  # fmt: skip


class Heard(FromCall):
    has_item: bool | str | None = None
    price_inr: int | float | str | None = None


def _yes_no(value: bool | str | None) -> bool | None:
    if isinstance(value, bool) or value is None:
        return value
    said = value.strip().lower()
    return (
        True
        if said in ("yes", "true", "haan", "1")
        else False
        if said in ("no", "false", "nahi", "0")
        else None
    )


def _rupees(value: int | float | str | None) -> int | None:
    if value is None or isinstance(value, bool):
        return None
    digits = re.sub(r"[^\d.]", "", str(value)).split(".")[0]
    return int(digits) if digits and 0 < int(digits) < 10_000_000 else None


@router.post("/verdict")
async def verdict(_: Trusted, store: Runs, body: Heard) -> dict[str, str]:
    """What the agent says it heard, kept as a hint. The verdict is ours, judged when the call ends from the
    transcript Voice Agents sends then: its tools get none. One answer, whatever it said, so the agent can't
    be sent round asking again."""
    async with lock(body.run_id):
        run = await _open(store, body.run_id)
        if stop := _stop_now(run):
            return {"say": stop}
        run.connected()
        run.hint(_yes_no(body.has_item), _rupees(body.price_inr))
        await run.save()
    return {"say": "Saved. Thank them, say goodbye and end the call."}


class Named(FromCall):
    name: Annotated[str, Field(min_length=1, max_length=120)]
    place_hint: Annotated[str, Field(max_length=200)] | None = None


# Call 3, 28 Dec 2026: told only "Thank them", the agent said "अच्छा, धन्यवाद. म्हणजे शिंदे हार्डवेअरमध्ये
# मिळेल का?", a Hindi word and the name asked back. Voice Agents gives the model this reply through the tool's
# response template (`{{say}}`), and hangs up with its own End call tool.
_IN_ITS_WORDS: dict[str, str] = {"mr-IN": ' In Marathi say "बरं" or "ठीक आहे", never "अच्छा".'}


def after_referral(lang: str, place: str | None) -> str:
    end = (
        "Don't say the shop back or ask anything more, not even its phone number. Thank them once, say "
        f"goodbye, then end the call. Only {NAME[lang]} words.{_IN_ITS_WORDS.get(lang, '')}"
    )
    if not place:
        return f"Saved. {end}"
    example = f' (in Marathi: "{place}, बरोबर?")' if lang == "mr-IN" else ""
    # A place is easily misheard: "कात्रज" was heard as "कॅटरज" (28 Dec 2026). Said back once, then saved.
    return (
        f"Saved. If you haven't said the place back yet, say it once as a question{example} and wait for "
        "their answer. If they correct it, call save_referral again with the same shop and the right place. "
        "Then: "
        f"{end}"
    )


@router.post("/referral")
async def referral(_: Trusted, store: Runs, body: Named) -> dict[str, str]:
    async with lock(body.run_id):
        run = await _open(store, body.run_id)
        if stop := _stop_now(run):
            return {"say": stop}
        run.connected()
        run.referral(body.name, body.place_hint)
        await run.save()
    return {"say": after_referral(run.lang, body.place_hint)}


# --- the buyer's answer to a referral ----------------------------------------------------------------------


class Answer(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    proposal_id: Annotated[str, Field(max_length=64)]
    accepted: bool
    choice: Annotated[int, Field(ge=0, le=20)] | None = None  # one of the proposal's `candidates`
    place: Annotated[str, Field(min_length=1, max_length=120)] | None = None  # or typed


# A yes to a referral: find the shop, and ask the owner to ring it (set by the app).
Referred = Callable[[Store, PhoneRun, LeadAdded, Place, httpx.AsyncClient], Awaitable[dict[str, Any]]]
REFERRED: list[Referred] = []


async def answer_referral(
    store: Store, client: Callable[[], httpx.AsyncClient], run_id: str, body: Answer
) -> dict[str, Any]:
    """Yes or no to ringing a referred shop, and where it really is. Nothing is kept until the shop has been
    looked for, so a lookup that fails can be answered again. Nobody is rung here: a yes makes a request
    that waits for the owner, through every guard a request has."""
    if body.choice is not None and body.place:
        raise PhoneError(400, "invalid_request", "Send a choice or a place, not both.")
    async with lock(run_id):
        run = await _open(store, run_id)
        async with client() as http:
            try:
                checked = await run.where_to(
                    body.proposal_id, body.accepted, http, choice=body.choice, typed=body.place
                )
            except ValueError as error:
                raise PhoneError(400, "invalid_request", "That isn't one of the places offered.") from error
            except NeedsPlace as unknown:
                raise PhoneError(409, "needs_place", f"We don't know where {unknown} is. Choose a place from "
                                 "the list, or type it.") from unknown  # fmt: skip
            if checked is None:
                raise PhoneError(409, "already_answered", "No such proposal still open.")
            raised, lead, chosen = checked
            place = chosen or lead.shop.place
            request = None
            if body.accepted:  # before anything is kept: with files, an event is written as it is emitted
                for referred in REFERRED:
                    request = await referred(store, run, lead, place, http)
            run.answered(raised, lead, body.accepted, chosen)
        await run.save()
    answer = {"run_id": run_id, "proposal_id": body.proposal_id, "accepted": body.accepted,
              "place": place.model_dump()}  # fmt: skip
    if body.accepted:
        answer["request"] = request
    return answer


@router.post("/runs/{run_id}/answer")
async def answer(run_id: str, _: Owner, store: Runs, client: Client, body: Answer) -> dict[str, Any]:
    """The owner's own calls: theirs to answer."""
    return await answer_referral(store, client, run_id, body)


# --- Voice Agents, after the call ---------------------------------------------------------------------------


@router.post("/ended")
async def ended(store: Runs, client: Client, request: Request) -> dict[str, bool]:
    """Voice Agents' webhook (docs.sarvam.ai/api-reference/instant-outbound/webhook-payload). Says the same
    thing again harmlessly: a run that has ended is left as it is."""
    try:
        payload = await request.json()
    except ValueError as error:
        raise PhoneError(400, "invalid_request", "Not JSON.") from error
    metadata = (
        ((payload.get("webhook_config") or {}).get("metadata") or {}) if isinstance(payload, dict) else {}
    )
    run_id = metadata.get("run_id")
    if not isinstance(run_id, str) or not guard.token_ok(run_id, metadata.get("token")):
        raise PhoneError(401, "unauthorized", "Not from our Voice Agents app.")
    status = payload.get("status")
    if status not in ("connected", "no_answer", "busy", "failed"):
        status = "failed"
    async with lock(run_id):
        run = await _open(store, run_id)
        if run.call_over:
            return {"ok": True}
        turns = turns_of(payload.get("interaction_transcript")) if status == "connected" else []
        duration = payload.get("duration") if isinstance(payload.get("duration"), int | float) else None
        if duration and duration > (limit := guard.call_seconds()) + 10:
            logger.warning("call %s lasted %.0f s, over the %d s limit", run_id, duration, limit)
        async with client() as http:
            judged = None
            if turns and not run.has("verdict.set"):
                judged = await judge_call(run.brief.item, turns, http, hinted_price=run.hinted_price())
            run.finish(status, turns, duration, judged)
            await run.propose_referrals(http)  # the buyer confirms where, before anybody rings it
        run.close()
        await run.save()
    why = payload.get("failure_reason")
    provider = (payload.get("channel_info") or {}).get("channel_provider")
    logger.info(
        "call %s ended: %s, %d turns, provider=%s, reason=%s",
        run_id,
        status,
        len(turns),
        provider if isinstance(provider, str) else None,
        NumberMask()(why)[:200] if isinstance(why, str) else None,
    )
    for after in AFTER_CALL:
        try:
            await after(store, run)
        except Exception:  # the call is saved; whatever else was waiting for it must not undo that
            logger.exception("after call %s", run_id)
    return {"ok": True}
