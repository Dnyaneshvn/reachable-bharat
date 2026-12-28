"""`/api/search`, `/api/try` and `/api/runs/:id/events`. `uv run reachable-api`, or a function on Vercel.

Keeps nothing in memory between requests: on Vercel the next one may reach another instance.
"""

import asyncio
import json
import logging
import os
import secrets
from collections import Counter
from collections.abc import AsyncIterator, Awaitable
from contextlib import asynccontextmanager, suppress
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal, Self

import httpx
import uvicorn
from fastapi import Depends, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from livekit import api
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from reachable import settings
from reachable.anywhere import geo
from reachable.anywhere.service import AreaCache, Built, area_for
from reachable.anywhere.town import register
from reachable.api import service
from reachable.api.limits import (
    TRY_WINDOW_SECONDS,
    count_area,
    count_dictation,
    count_new_area,
    count_photo,
    count_place_lookup,
    count_search,
    count_try,
    may_plan,
    seconds_to_midnight,
    visitor_id,
)
from reachable.brief import Brief, NeededBy, demo
from reachable.demo_town.town import BY_ID, HOME, TOWN_LOCAL, TOWNS, shops
from reachable.events import Place, RunEvent
from reachable.phone.routes import AFTER_CALL, REFERRED, PhoneError
from reachable.phone.routes import router as phone_routes
from reachable.requests.access import router as access_routes
from reachable.requests.book import Book, open_book
from reachable.requests.real import router as real_routes
from reachable.requests.routes import after_call, referred
from reachable.requests.routes import router as request_routes
from reachable.sarvam import dictate
from reachable.search.clarify import look_for_gaps, questions
from reachable.search.order import COMMANDS, SEARCH, NotAnItem
from reachable.search.photo import NoLabel, read_label
from reachable.search.plan import name_item, plan
from reachable.spoken import Spoken
from reachable.store import DailyLimit, FileStore, Kind, Store, open_store
from reachable.usage import Meter

logger = logging.getLogger("reachable.api")

TOKEN_TTL = timedelta(minutes=10)
# For the UI to offer when somebody can't start one of their own.
RECORDED_SEARCH = "demo-found"


async def forget_on_time(store: Store, book: Book) -> None:
    while True:
        await store.forget_old()  # runs and areas
        await book.forget_old()  # requests, and their calls' runs
        await asyncio.sleep(600)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    store = app.state.store = open_store()
    app.state.areas = AreaCache(store)
    book = app.state.book = open_book(store)
    told, ask_for = after_call(book), referred(book)
    AFTER_CALL.append(told)
    REFERRED.append(ask_for)
    # Supabase does this itself, on a schedule (supabase/migrations).
    forgetting = asyncio.create_task(forget_on_time(store, book)) if isinstance(store, FileStore) else None
    yield
    AFTER_CALL.remove(told)
    REFERRED.remove(ask_for)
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
    allow_headers=["Content-Type", "Authorization", "X-Request-Token", "X-Reachable-Invite"],
)


def the_store(request: Request) -> Store:
    return request.app.state.store


def visitor(request: Request) -> str:
    try:
        if by_key := service.caller(request):
            return by_key
    except service.WrongKey as error:
        raise ApiError(401, "wrong_key", "That key isn't valid here.") from error
    address = request.client.host if request.client else "unknown"
    if settings.ON_VERCEL:
        # Vercel overwrites this header, so it can't be made up. Anywhere else it could be.
        address = request.headers.get("x-forwarded-for", address).split(",")[0].strip()
    return visitor_id(address)


def the_areas(request: Request) -> AreaCache:
    return request.app.state.areas


Runs = Annotated[Store, Depends(the_store)]
Visitor = Annotated[str, Depends(visitor)]
Areas = Annotated[AreaCache, Depends(the_areas)]


def outside() -> httpx.AsyncClient:
    """For Photon, Nominatim, Overpass and Sarvam. The tests give it recorded answers."""
    return httpx.AsyncClient()


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, **extra: Any) -> None:  # noqa: ANN401
        super().__init__(message)
        self.status = status
        self.body = {"error": {"code": code, "message": message, **extra}}


@app.exception_handler(ApiError)
async def api_error(_: Request, error: ApiError) -> JSONResponse:
    return JSONResponse(error.body, error.status)


@app.exception_handler(PhoneError)
async def phone_error(_: Request, error: PhoneError) -> JSONResponse:
    return JSONResponse({"error": {"code": error.code, "message": str(error)}}, error.status)


app.include_router(phone_routes)
app.include_router(request_routes)
app.include_router(real_routes)
app.include_router(access_routes)


@app.exception_handler(httpx.HTTPError)
async def store_error(_: Request, error: httpx.HTTPError) -> JSONResponse:
    logger.error("the store failed: %r", error)
    return await api_error(_, ApiError(503, "unavailable", "Could not reach the runs."))


@app.exception_handler(RequestValidationError)
async def invalid_request(_: Request, error: RequestValidationError) -> JSONResponse:
    first = error.errors()[0]
    where = ".".join(str(part) for part in first["loc"])
    return await api_error(
        _, ApiError(400, "invalid_request", f"{where}: {first['msg'].removeprefix('Value error, ')}")
    )


class Try(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    lang: Spoken = "mr-IN"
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
    run_id = new_run_id()
    try:
        await count_try(store, visitor, run_id)
    except DailyLimit as limit:
        raise over_limit(limit, TRY_WINDOW_SECONDS) from limit
    if body.item:
        async with httpx.AsyncClient(timeout=6) as client:
            brief = Brief(lang=body.lang, item=await name_item(body.item, body.lang, client, Meter()))
    else:
        brief = demo(body.lang)
    await start_run(store, run_id, "try", brief.model_dump_json())
    return {
        "run_id": run_id,
        "live": live(run_id, speaks_as=settings.VISITOR),
        "max_duration_s": settings.MAX_CALL_SECONDS,
    }


# What browsers record in: WebM in Chrome and Firefox, MP4 in Safari.
AUDIO = {"audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav"}
# Fifteen seconds of Opus or AAC is about 250 KB. Sarvam itself takes no clip over 30 s, so nobody can spend
# more than that here.
MOST_AUDIO = 1_000_000


async def body_of(request: Request, kinds: set[str], most: int) -> tuple[bytes, str]:
    """The file itself is the request's body: no form around it, and nothing of it is written to disk."""
    kind = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if kind not in kinds:
        raise ApiError(415, "wrong_type", f"Send one of {', '.join(sorted(kinds))}.")
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > most:
            raise ApiError(413, "too_big", f"At most {most // 1000} KB.", max_bytes=most)
    if not data:
        raise ApiError(400, "invalid_request", "The body is empty.")
    return bytes(data), kind


@app.post("/api/dictate")
async def dictate_it(request: Request, store: Runs, visitor: Visitor) -> dict[str, Any]:
    """The request spoken instead of typed. Only turns it into text: the buyer sees that before it is sent."""
    audio, kind = await body_of(request, AUDIO, MOST_AUDIO)
    try:
        await count_dictation(store, visitor)
    except DailyLimit as limit:
        raise over_limit(limit) from limit
    try:
        async with httpx.AsyncClient() as client:
            heard = await dictate(client, audio, kind, meter=Meter())
    except httpx.HTTPStatusError as error:
        if error.response.status_code == 400:  # not a sound file, or over 30 s
            raise ApiError(422, "not_heard", "Could not read that recording.") from error
        logger.error("dictate: %r", error)
        raise ApiError(503, "unavailable", "Could not listen just now. Typing works.") from error
    except (httpx.HTTPError, KeyError, ValueError) as error:
        logger.error("dictate: %r", error)
        raise ApiError(503, "unavailable", "Could not listen just now. Typing works.") from error
    if heard.seconds > settings.DICTATION_SECONDS + 1:
        raise ApiError(413, "too_long", f"At most {settings.DICTATION_SECONDS} seconds.")
    # It ends Marathi and Gujarati with a danda, which neither uses, and the box needs no full stop anyway.
    text = heard.text.rstrip("।. ")
    if not text:
        raise ApiError(422, "not_heard", "Nobody could be heard in that.")
    return {"text": text[:300], "lang": heard.lang}


PICTURES = {"image/jpeg", "image/png", "image/webp"}
MOST_PICTURE = 4_000_000  # Vercel turns away a request over 4.5 MB before it gets here

_WHICH_ONE: dict[Spoken, str] = {
    "mr-IN": "यातली कोणती वस्तू शोधू?",
    "hi-IN": "इनमें से कौन सी चीज़ ढूँढूँ?",
    "en-IN": "Which one should I look for?",
    "ta-IN": "இதுல எதைத் தேடணும்?",
    "te-IN": "వీటిలో ఏది వెతకాలి?",
    "kn-IN": "ಇದರಲ್ಲಿ ಯಾವುದನ್ನು ಹುಡುಕಬೇಕು?",
    "bn-IN": "এর মধ্যে কোনটা খুঁজব?",
    "gu-IN": "આમાંથી કઈ વસ્તુ શોધું?",
    "ml-IN": "ഇതിൽ ഏതാണ് തിരയേണ്ടത്?",
    "pa-IN": "ਇਹਨਾਂ ਵਿੱਚੋਂ ਕਿਹੜੀ ਚੀਜ਼ ਲੱਭਾਂ?",
    "od-IN": "ଏଥିରୁ କେଉଁଟା ଖୋଜିବି?",
}


@app.post("/api/photo")
async def photo(
    request: Request, store: Runs, visitor: Visitor, buyer_lang: Spoken = "mr-IN"
) -> dict[str, Any]:
    """A label or a list instead of typing. Gives the line to put in the ask box, or a choice of them."""
    picture, _ = await body_of(request, PICTURES, MOST_PICTURE)
    try:
        await count_photo(store, visitor)
    except DailyLimit as limit:
        raise over_limit(limit) from limit
    try:
        async with httpx.AsyncClient() as client:
            label = await read_label(picture, buyer_lang, client, Meter())
    except NoLabel as error:
        raise ApiError(422, "no_label", "Only the label, please.") from error
    except (httpx.HTTPError, TimeoutError, KeyError, TypeError, ValueError) as error:
        logger.error("photo: %r", error)
        raise ApiError(503, "unavailable", "Could not read that just now. Typing works.") from error
    if len(label.items) == 1:
        return {"text": label.items[0], "read": label.read, "question": None}
    question = {
        "text": _WHICH_ONE[buyer_lang],
        "text_en": _WHICH_ONE["en-IN"],
        "options": [{"id": f"item-{i}", "label": item} for i, item in enumerate(label.items, 1)],
    }
    return {"text": None, "read": label.read, "question": question}


class At(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lat: Annotated[float, Field(ge=-90, le=90)]
    lng: Annotated[float, Field(ge=-180, le=180)]


class SearchFor(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    text: Annotated[str, Field(min_length=1, max_length=300)]
    buyer_lang: Spoken = "mr-IN"
    call_lang: Spoken = "mr-IN"
    town: str | None = None
    place: At | None = None  # anywhere in India, instead of a town (docs/API.md, "Anywhere")
    # From before there was a choice of towns. A page that sends no `town` can't show our questions either, so
    # it doesn't get any. Goes once /app sends `town`.
    origin: Place = Place(**HOME.model_dump(exclude={"radius_km"}))
    radius_km: Annotated[float, Field(gt=0, le=50)] = 5
    max_price_inr: Annotated[int, Field(gt=0, le=1_000_000)] | None = None
    needed_by: NeededBy | None = None
    source: Literal["text", "voice", "photo"] = "text"

    @model_validator(mode="after")
    def a_town_or_a_place(self) -> Self:
        if self.town and self.place:
            raise ValueError("send town or place, not both")
        return self

    @field_validator("town")
    @classmethod
    def is_a_demo_town(cls, town: str | None) -> str | None:
        if town is not None and town not in BY_ID:
            raise ValueError(f"no demo town {town[:40]!r}, only {', '.join(BY_ID)}")
        return town

    @field_validator("origin")
    @classmethod
    def in_the_demo_town(cls, origin: Place) -> Place:
        # Road distances were worked out from the middle of town, so somewhere else would get wrong ones.
        if max(abs(origin.lat - HOME.lat), abs(origin.lng - HOME.lng)) > 0.05:
            raise ValueError("the demo town is Phaltan")
        return origin


@app.get("/api/towns")
async def towns() -> dict[str, Any]:
    """For the picker. The first language is the town's own."""
    listed = []
    for town_id, name in BY_ID.items():
        spoken = Counter(shop.language for shop in shops().values() if shop.town == name)
        center = TOWNS[name].model_dump(exclude={"radius_km"})
        languages = [lang for lang, _ in spoken.most_common()]
        listed.append(
            {"id": town_id, "name": name, "name_local": TOWN_LOCAL[name]["Devanagari"],
             "state": "Maharashtra", "languages": languages, "center": center}
        )  # fmt: skip
    return {"towns": listed}


ATTRIBUTION = {"attribution": "© OpenStreetMap contributors"}


@app.get("/api/places")
async def places(store: Runs, visitor: Visitor, q: Annotated[str, Query(max_length=80)]) -> dict[str, Any]:
    """For the search box, as the buyer types. Through here, never from the browser to Photon."""
    if len(q.strip()) < 2:
        raise ApiError(400, "invalid_request", "q: at least 2 characters")
    await count_lookup(store, visitor)
    try:
        async with outside() as client:
            return {"places": await geo.search(client, q.strip()), **ATTRIBUTION}
    except geo.Unavailable as error:
        raise ApiError(503, "unavailable", "Could not look up places.") from error


Lat = Annotated[float, Query(ge=-90, le=90)]
Lng = Annotated[float, Query(ge=-180, le=180)]


@app.get("/api/places/reverse")
async def reverse(store: Runs, visitor: Visitor, lat: Lat, lng: Lng) -> dict[str, Any]:
    """For "Use my location". Only the rounded point is used."""
    await count_lookup(store, visitor)
    try:
        async with outside() as client:
            return {"place": await geo.reverse(client, lat, lng)}
    except geo.OutsideIndia as error:
        raise ApiError(422, "outside_india", "That point isn't in India.") from error
    except geo.NotFound as error:
        raise ApiError(404, "not_found", "No named place near there.") from error
    except geo.Unavailable as error:
        raise ApiError(503, "unavailable", "Could not look up places.") from error


async def count_lookup(store: Store, visitor: str) -> None:
    try:
        await count_place_lookup(store, visitor)
    except DailyLimit as limit:
        raise over_limit(limit) from limit


@app.get("/api/area")
async def area(store: Runs, areas: Areas, visitor: Visitor, lat: Lat, lng: Lng) -> dict[str, Any]:
    """The map, the invented shops and the real ones round a place. Slow the first time anybody asks."""
    try:
        await count_area(store, visitor)
    except DailyLimit as limit:
        raise over_limit(limit) from limit
    async with outside() as client:
        return (await place_for(At(lat=lat, lng=lng), client, store, areas, visitor)).response


async def place_for(at: At, client: httpx.AsyncClient, store: Store, areas: AreaCache, visitor: str) -> Built:
    async def count_new() -> None:
        try:
            await count_new_area(store, visitor)
        except DailyLimit as limit:
            raise over_limit(limit) from limit

    try:
        built = await area_for(client, at.lat, at.lng, cache=areas, count_new=count_new)
    except geo.OutsideIndia as error:
        raise ApiError(422, "outside_india", "That place isn't in India.") from error
    except geo.NotFound as error:
        raise ApiError(404, "not_found", "No named place near there.") from error
    except (geo.Unavailable, httpx.HTTPError) as error:
        logger.error("area: %r", error)
        raise ApiError(503, "unavailable", "Could not build that place just now.") from error
    register(built.town)  # so this process can plan a search there
    return built


_WHAT_ITEM: dict[Spoken, str] = {
    "mr-IN": "कोणती वस्तू शोधायची आहे? उदाहरणार्थ, पाच लिटरचा प्रेशर कुकर.",
    "hi-IN": "कौन सी चीज़ ढूँढनी है? जैसे, पाँच लीटर का प्रेशर कुकर।",
    "en-IN": "What item should I look for? For example, a 5 litre pressure cooker.",
    "ta-IN": "எந்தப் பொருளைத் தேடணும்? உதாரணமா, அஞ்சு லிட்டர் பிரஷர் குக்கர்.",
    "te-IN": "ఏ వస్తువు వెతకాలి? ఉదాహరణకు, ఐదు లీటర్ల ప్రెషర్ కుక్కర్.",
    "kn-IN": "ಯಾವ ವಸ್ತು ಹುಡುಕಬೇಕು? ಉದಾಹರಣೆಗೆ, ಐದು ಲೀಟರ್ ಪ್ರೆಶರ್ ಕುಕ್ಕರ್.",
    "bn-IN": "কোন জিনিস খুঁজব? যেমন, পাঁচ লিটারের প্রেশার কুকার।",
    "gu-IN": "કઈ વસ્તુ શોધવી છે? જેમ કે, પાંચ લિટરનું પ્રેશર કૂકર.",
    "ml-IN": "ഏത് സാധനമാണ് തിരയേണ്ടത്? ഉദാഹരണത്തിന്, അഞ്ച് ലിറ്റർ പ്രഷർ കുക്കർ.",
    "pa-IN": "ਕਿਹੜੀ ਚੀਜ਼ ਲੱਭਣੀ ਹੈ? ਜਿਵੇਂ, ਪੰਜ ਲੀਟਰ ਦਾ ਪ੍ਰੈਸ਼ਰ ਕੁੱਕਰ।",
    "od-IN": "କେଉଁ ଜିନିଷ ଖୋଜିବାକୁ ହେବ? ଯେମିତି, ପାଞ୍ଚ ଲିଟରର ପ୍ରେସର କୁକର।",
}


@app.post("/api/search", status_code=201)
async def search(store: Runs, areas: Areas, visitor: Visitor, body: SearchFor) -> dict[str, Any]:
    """Plans a search. Nobody is called before `/start`, and only that counts towards the day's limit."""
    try:
        left = await may_plan(store, visitor)
    except DailyLimit as limit:
        raise over_limit(limit) from limit
    try:
        async with outside() as client:
            built = await place_for(body.place, client, store, areas, visitor) if body.place else None
            town = built.town.key if built else BY_ID[body.town or HOME.name.lower()]
            call_lang = body.call_lang
            if built and "call_lang" not in body.model_fields_set:
                call_lang = built.response["place"]["language"]["lang"]
            # Nobody is there to answer a question in a scheduled search: its request already has the answers.
            unattended = service.is_service(visitor)
            looking = asyncio.create_task(gaps_in(body, client, ask=not unattended))
            try:
                order = await plan(
                    body.text, client, Meter(), buyer_lang=body.buyer_lang, call_lang=call_lang,
                    max_price_inr=body.max_price_inr, needed_by=body.needed_by,
                    max_distance_km=body.radius_km, town=town,
                )  # fmt: skip
                asked = questions(await looking, order.brief, body.buyer_lang)
            finally:
                looking.cancel()
            update = {"questions": asked, "source": body.source, "area": built.town if built else None,
                      "started_by": service.STARTED_BY if unattended else None}  # fmt: skip
            order = order.model_copy(update=update)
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
        "questions": len(order.questions),
    }


async def gaps_in(body: SearchFor, client: httpx.AsyncClient, *, ask: bool = True) -> dict[str, Any]:
    if not ask or (not body.town and not body.place):
        return {}
    try:
        return await asyncio.wait_for(look_for_gaps(body.text, body.buyer_lang, client, Meter()), 6)
    except TimeoutError:
        return {}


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


def still_asking(events: list[RunEvent]) -> bool:
    kinds = {event.type for event in events}
    return "brief.question" in kinds and "brief.set" not in kinds


@app.post("/api/search/{run_id}/start")
async def start(store: Runs, visitor: Visitor, run_id: str) -> dict[str, Any]:
    so_far = await running_search(store, run_id)
    if has_ended(so_far):
        raise ApiError(409, "ended", "That search is over.")
    if still_asking(so_far):
        raise ApiError(409, "no_plan_yet", "Answer the question or skip it. Then there is a plan to start.")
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


class Reply(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    question_id: Annotated[str, Field(max_length=64)]
    option_id: Annotated[str, Field(max_length=64)] | None = None
    text: Annotated[str, Field(min_length=1, max_length=100)] | None = None

    @model_validator(mode="after")
    def one_of_them(self) -> Self:
        if (self.option_id is None) == (self.text is None):
            raise ValueError("send option_id or text, not both")
        return self


@app.post("/api/search/{run_id}/reply")
async def reply(store: Runs, run_id: str, body: Reply) -> dict[str, Any]:
    so_far = await running_search(store, run_id)
    asked = next(
        (e for e in so_far if e.type == "brief.question" and e.question_id == body.question_id), None
    )
    if not asked or (body.option_id and body.option_id not in {o.id for o in asked.options}):
        raise ApiError(404, "not_found", "No such question or option.")
    given = next((e for e in so_far if e.type == "brief.answer" and e.question_id == body.question_id), None)
    same = given and (given.option_id == body.option_id if body.option_id else given.answer == body.text)
    if (given and not same) or (not given and has_ended(so_far)):
        raise ApiError(409, "already_answered", "That was answered differently, or the search is over.")
    if not given:
        await tell_search(run_id, {"type": "reply", **body.model_dump(exclude_none=True)})
    return {"run_id": run_id, **body.model_dump(exclude_none=True)}


@app.post("/api/search/{run_id}/skip")
async def skip(store: Runs, run_id: str) -> dict[str, Any]:
    """ "Search anyway": no more questions, and a plan with what is known. Harmless once there is a plan."""
    if not has_ended(await running_search(store, run_id)):
        await tell_search(run_id, {"type": "skip"})
    return {"run_id": run_id}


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
