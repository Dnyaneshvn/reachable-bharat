"""`/api/search`, `/api/try` and `/api/runs/:id/events`. `uv run reachable-api`, or a function on Vercel.

Keeps nothing in memory between requests: on Vercel the next one may reach another instance.
"""

import asyncio
import json
import logging
import os
import secrets
from collections.abc import AsyncIterator, Awaitable
from contextlib import asynccontextmanager, suppress
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal

import httpx
import uvicorn
from fastapi import Depends, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from livekit import api
from pydantic import BaseModel, ConfigDict, Field, field_validator

from reachable import settings
from reachable.api.limits import (
    TRY_WINDOW_SECONDS,
    count_search,
    count_try,
    may_plan,
    seconds_to_midnight,
    visitor_id,
)
from reachable.brief import DEMO, Brief, NeededBy
from reachable.demo_town.town import HOME
from reachable.events import Lang, Place, RunEvent
from reachable.search.order import COMMANDS, SEARCH
from reachable.search.plan import NotAnItem, plan
from reachable.store import DailyLimit, FileStore, Kind, Store, open_store
from reachable.usage import Meter

logger = logging.getLogger("reachable.api")

TOKEN_TTL = timedelta(minutes=10)
# For the UI to offer when somebody can't start one of their own.
RECORDED_SEARCH = "demo-found"


async def forget_on_time(store: Store) -> None:
    while True:
        await store.forget_old()
        await asyncio.sleep(600)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    store = app.state.store = open_store()
    # Supabase does this itself, on a schedule (supabase/migrations).
    forgetting = asyncio.create_task(forget_on_time(store)) if isinstance(store, FileStore) else None
    yield
    if forgetting:
        forgetting.cancel()
        with suppress(asyncio.CancelledError):
            await forgetting
    await store.aclose()


app = FastAPI(title="Reachable", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("REACHABLE_WEB_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


def the_store(request: Request) -> Store:
    return request.app.state.store


def visitor(request: Request) -> str:
    address = request.client.host if request.client else "unknown"
    if settings.ON_VERCEL:
        # Vercel overwrites this header, so it can't be made up. Anywhere else it could be.
        address = request.headers.get("x-forwarded-for", address).split(",")[0].strip()
    return visitor_id(address)


Runs = Annotated[Store, Depends(the_store)]
Visitor = Annotated[str, Depends(visitor)]


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, **extra: Any) -> None:  # noqa: ANN401
        super().__init__(message)
        self.status = status
        self.body = {"error": {"code": code, "message": message, **extra}}


@app.exception_handler(ApiError)
async def api_error(_: Request, error: ApiError) -> JSONResponse:
    return JSONResponse(error.body, error.status)


@app.exception_handler(httpx.HTTPError)
async def store_error(_: Request, error: httpx.HTTPError) -> JSONResponse:
    logger.error("the store failed: %r", error)
    return await api_error(_, ApiError(503, "unavailable", "Could not reach the runs."))


@app.exception_handler(RequestValidationError)
async def invalid_request(_: Request, error: RequestValidationError) -> JSONResponse:
    first = error.errors()[0]
    where = ".".join(str(part) for part in first["loc"])
    return await api_error(_, ApiError(400, "invalid_request", f"{where}: {first['msg']}"))


class Try(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    lang: Lang = "mr-IN"
    item: Annotated[str, Field(min_length=1, max_length=100)] | None = None


def live(room: str, *, speaks_as: str | None = None) -> dict[str, str]:
    """What a browser needs to join. A viewer gets a random identity, so it can't pass for a speaker."""
    can_speak = speaks_as is not None
    grants = api.VideoGrants(
        room_join=True, room=room, can_subscribe=True, can_publish=can_speak, can_publish_data=False,
        can_publish_sources=["microphone"] if can_speak else [],
    )  # fmt: skip
    identity = speaks_as or f"viewer-{secrets.token_hex(6)}"
    token = api.AccessToken().with_identity(identity).with_grants(grants).with_ttl(TOKEN_TTL).to_jwt()
    expires = (datetime.now(UTC) + TOKEN_TTL).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    return {"room": room, "url": os.environ["LIVEKIT_URL"], "token": token, "expires_at": expires}


async def create_room(room: str, metadata: str) -> None:
    """Creating the room with a dispatch in it brings the agent along."""
    async with api.LiveKitAPI() as livekit:
        await livekit.room.create_room(
            api.CreateRoomRequest(
                name=room,
                empty_timeout=60,
                departure_timeout=10,
                max_participants=10,
                agents=[api.RoomAgentDispatch(agent_name=settings.AGENT_NAME, metadata=metadata)],
            )
        )


def over_limit(limit: DailyLimit, visitor_wait: int | None = None) -> ApiError:
    code, message = {
        "visitor": ("rate_limited", "That was the last one for now from this address."),
        "everyone": ("daily_cap", "The demo is used up for today."),
    }[limit.scope]
    wait = visitor_wait if visitor_wait and limit.scope == "visitor" else seconds_to_midnight()
    return ApiError(429, code, message, retry_after_s=wait, recorded_run=RECORDED_SEARCH)


def new_run_id() -> str:
    return f"run_{secrets.token_urlsafe(12)}"


async def start_run(store: Store, run_id: str, kind: Kind, metadata: str) -> None:
    # Before the room, because the agent stores its first event as soon as it is in there.
    await store.open_run(run_id, kind)
    try:
        await create_room(run_id, metadata)
    except Exception as error:
        logger.exception("could not create a room")
        await store.drop_run(run_id)
        raise ApiError(503, "unavailable", "Could not start a call.") from error


@app.get("/api/health")
async def health(store: Runs) -> JSONResponse:
    """Says what is wrong without saying anything about it."""

    async def livekit_answers() -> None:
        async with api.LiveKitAPI() as livekit:
            await livekit.room.list_rooms(api.ListRoomsRequest(names=["health"]))

    async def works(check: Awaitable[None]) -> bool:
        try:
            await asyncio.wait_for(check, 5)
        except Exception as error:
            logger.error("health: %r", error)
            return False
        return True

    stored, connected = await asyncio.gather(works(store.check()), works(livekit_answers()))
    checks = {"store": stored, "livekit": connected, "sarvam_key": bool(os.environ.get("SARVAM_API_KEY"))}
    return JSONResponse({"ok": all(checks.values()), "checks": checks}, 200 if all(checks.values()) else 503)


@app.post("/api/try", status_code=201)
async def try_it(store: Runs, visitor: Visitor, body: Try | None = None) -> dict[str, Any]:
    body = body or Try()
    brief = DEMO.model_copy(update={"lang": body.lang})
    if body.item:
        brief = Brief(lang=body.lang, item=body.item)
    run_id = new_run_id()
    try:
        await count_try(store, visitor, run_id)
    except DailyLimit as limit:
        raise over_limit(limit, TRY_WINDOW_SECONDS) from limit
    await start_run(store, run_id, "try", brief.model_dump_json())
    return {
        "run_id": run_id,
        "live": live(run_id, speaks_as=settings.VISITOR),
        "max_duration_s": settings.MAX_CALL_SECONDS,
    }


Spoken = Literal["mr-IN", "hi-IN", "en-IN"]  # what the agent's own lines are written in


class SearchFor(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    text: Annotated[str, Field(min_length=1, max_length=300)]
    buyer_lang: Spoken = "mr-IN"
    call_lang: Spoken = "mr-IN"
    origin: Place = Place(**HOME.model_dump(exclude={"radius_km"}))
    radius_km: Annotated[float, Field(gt=0, le=50)] = 5
    max_price_inr: Annotated[int, Field(gt=0, le=1_000_000)] | None = None
    needed_by: NeededBy | None = None

    @field_validator("origin")
    @classmethod
    def in_the_demo_town(cls, origin: Place) -> Place:
        # Road distances were worked out from the middle of town, so somewhere else would get wrong ones.
        if max(abs(origin.lat - HOME.lat), abs(origin.lng - HOME.lng)) > 0.05:
            raise ValueError("the demo town is Phaltan")
        return origin


_WHAT_ITEM = {
    "mr-IN": "कोणती वस्तू शोधायची आहे? उदाहरणार्थ, पाच लिटरचा प्रेशर कुकर.",
    "hi-IN": "कौन सी चीज़ ढूँढनी है? जैसे, पाँच लीटर का प्रेशर कुकर।",
    "en-IN": "What item should I look for? For example, a 5 litre pressure cooker.",
}


@app.post("/api/search", status_code=201)
async def search(store: Runs, visitor: Visitor, body: SearchFor) -> dict[str, Any]:
    """Plans a search. Nobody is called before `/start`, and only that counts towards the day's limit."""
    try:
        left = await may_plan(store, visitor)
    except DailyLimit as limit:
        raise over_limit(limit) from limit
    try:
        async with httpx.AsyncClient() as client:
            order = await plan(
                body.text, client, Meter(), buyer_lang=body.buyer_lang, call_lang=body.call_lang,
                max_price_inr=body.max_price_inr, needed_by=body.needed_by, max_distance_km=body.radius_km,
            )  # fmt: skip
    except NotAnItem as error:
        message = "That isn't something a shop sells."
        raise ApiError(422, "needs_detail", message, question=_WHAT_ITEM[body.buyer_lang]) from error
    except RuntimeError as error:
        raise ApiError(503, "unavailable", "Could not plan the search.") from error
    run_id = new_run_id()
    await start_run(store, run_id, "demo", SEARCH + order.model_dump_json())
    return {
        "run_id": run_id,
        "live": live(run_id),
        "max_calls": settings.CALLS_PER_SEARCH,
        "max_call_s": settings.SEARCH_CALL_SECONDS,
        "searches_left": left,
    }


async def tell_search(run_id: str, command: dict[str, Any]) -> None:
    """To the worker that runs the search, wherever that is. Sent with the server's key, which is how it knows
    the message isn't from a browser."""
    try:
        async with api.LiveKitAPI() as livekit:
            await livekit.room.send_data(
                api.SendDataRequest(
                    room=run_id,
                    data=json.dumps(command).encode(),
                    kind=api.DataPacket.Kind.RELIABLE,
                    topic=COMMANDS,
                )
            )
    except Exception as error:
        logger.exception("could not reach the search")
        raise ApiError(503, "unavailable", "Could not reach the search.") from error


async def running_search(store: Store, run_id: str) -> list[RunEvent]:
    so_far = await store.read(run_id)
    if not so_far or not getattr(so_far[0], "synthetic_shopkeeper", None):
        raise ApiError(404, "not_found", "No such search.")
    return so_far


def has_ended(events: list[RunEvent]) -> bool:
    return bool(events) and events[-1].type == "run.ended"


@app.post("/api/search/{run_id}/start")
async def start(store: Runs, visitor: Visitor, run_id: str) -> dict[str, Any]:
    if has_ended(await running_search(store, run_id)):
        raise ApiError(409, "ended", "That search is over.")
    try:
        await count_search(store, visitor, run_id)
    except DailyLimit as limit:
        raise over_limit(limit) from limit
    try:
        await tell_search(run_id, {"type": "start"})
    except ApiError:
        await store.give_back(run_id)
        raise
    return {"run_id": run_id}


@app.post("/api/search/{run_id}/stop")
async def stop(store: Runs, run_id: str) -> dict[str, Any]:
    if not has_ended(await running_search(store, run_id)):
        await tell_search(run_id, {"type": "stop"})
    return {"run_id": run_id}


class Answer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    proposal_id: Annotated[str, Field(max_length=64)]
    accepted: bool


@app.post("/api/search/{run_id}/answer")
async def answer(store: Runs, run_id: str, body: Answer) -> dict[str, Any]:
    so_far = await running_search(store, run_id)
    if not any(e.type == "proposal.raised" and e.proposal_id == body.proposal_id for e in so_far):
        raise ApiError(404, "not_found", "No such proposal.")
    given = next(
        (e for e in so_far if e.type == "proposal.answered" and e.proposal_id == body.proposal_id), None
    )
    if (given and given.accepted != body.accepted) or (not given and has_ended(so_far)):
        raise ApiError(409, "already_answered", "That was answered differently, or the search is over.")
    if not given:
        await tell_search(run_id, {"type": "answer", **body.model_dump()})
    return {"run_id": run_id, **body.model_dump()}


class Take(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lead_id: Annotated[str, Field(max_length=64)] | None = None


@app.post("/api/search/{run_id}/take")
async def take(store: Runs, run_id: str, body: Take | None = None) -> dict[str, Any]:
    so_far, lead_id = await running_search(store, run_id), body.lead_id if body else None
    if has_ended(so_far):
        raise ApiError(409, "ended", "That search is over.")
    if lead_id:
        if not any(e.type == "lead.added" and e.lead_id == lead_id for e in so_far):
            raise ApiError(404, "not_found", "No such shop in this search.")
        calls = {e.call_id: e.lead_id for e in so_far if e.type == "call.started"}
        if lead_id in {calls[e.call_id] for e in so_far if e.type == "call.ended"}:
            raise ApiError(409, "already_called", "That shop has already been called.")
    identity = f"taker-{secrets.token_hex(6)}"
    await tell_search(run_id, {"type": "take", "lead_id": lead_id, "identity": identity})
    return {"run_id": run_id, "lead_id": lead_id, "live": live(run_id, speaks_as=identity)}


@app.get("/api/runs/{run_id}/events")
async def events(store: Runs, run_id: str, after: Annotated[int, Query(ge=0)] = 0) -> dict[str, Any]:
    everything = await store.read(run_id)
    if everything is None:
        raise ApiError(404, "not_found", "No such run.")
    return {
        "run_id": run_id,
        "live": None if has_ended(everything) else live(run_id),
        "events": [event.model_dump() for event in everything if event.seq > after],
    }


def main() -> None:
    uvicorn.run(app, host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "8000")))
