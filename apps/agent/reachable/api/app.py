"""`POST /api/try` and `GET /api/runs/:id/events`. `uv run reachable-api`."""

import logging
import os
import re
import secrets
import time
from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Annotated, Any

import uvicorn
from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from livekit import api
from pydantic import BaseModel, ConfigDict, Field

from reachable import settings
from reachable.brief import DEMO, Brief
from reachable.events import Lang
from reachable.runlog import read_events

logger = logging.getLogger("reachable.api")

TOKEN_TTL = timedelta(minutes=10)
KEEP_TRANSCRIPTS = timedelta(hours=24)
# Every call spends Sarvam credits, and anyone can press the button.
CALLS_PER_WINDOW, WINDOW_SECONDS = 5, 600

app = FastAPI(title="Reachable", docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("REACHABLE_WEB_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
recent_calls: dict[str, deque[float]] = defaultdict(deque)


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, **extra: Any) -> None:  # noqa: ANN401
        super().__init__(message)
        self.status = status
        self.body = {"error": {"code": code, "message": message, **extra}}


@app.exception_handler(ApiError)
async def api_error(_: Request, error: ApiError) -> JSONResponse:
    return JSONResponse(error.body, error.status)


@app.exception_handler(RequestValidationError)
async def invalid_request(_: Request, error: RequestValidationError) -> JSONResponse:
    first = error.errors()[0]
    where = ".".join(str(part) for part in first["loc"])
    return await api_error(_, ApiError(400, "invalid_request", f"{where}: {first['msg']}"))


class Try(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    lang: Lang = "mr-IN"
    item: Annotated[str, Field(min_length=1, max_length=100)] | None = None


def live(room: str, *, can_speak: bool) -> dict[str, str]:
    """What a browser needs to join. A viewer gets a random identity, so it can't pass for the visitor."""
    grants = api.VideoGrants(
        room_join=True, room=room, can_subscribe=True, can_publish=can_speak, can_publish_data=False,
        can_publish_sources=["microphone"] if can_speak else [],
    )  # fmt: skip
    identity = settings.VISITOR if can_speak else f"viewer-{secrets.token_hex(6)}"
    token = api.AccessToken().with_identity(identity).with_grants(grants).with_ttl(TOKEN_TTL).to_jwt()
    expires = (datetime.now(UTC) + TOKEN_TTL).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    return {"room": room, "url": os.environ["LIVEKIT_URL"], "token": token, "expires_at": expires}


async def create_room(room: str, brief: Brief) -> None:
    """Creating the room with a dispatch in it brings the agent along."""
    async with api.LiveKitAPI() as livekit:
        await livekit.room.create_room(
            api.CreateRoomRequest(
                name=room,
                empty_timeout=60,
                departure_timeout=10,
                max_participants=10,
                agents=[
                    api.RoomAgentDispatch(agent_name=settings.AGENT_NAME, metadata=brief.model_dump_json())
                ],
            )
        )


def check_rate(address: str) -> None:
    now, calls = time.monotonic(), recent_calls[address]
    while calls and now - calls[0] > WINDOW_SECONDS:
        calls.popleft()
    if len(calls) >= CALLS_PER_WINDOW:
        wait = round(WINDOW_SECONDS - (now - calls[0])) + 1
        raise ApiError(429, "rate_limited", "Too many calls from this address.", retry_after_s=wait)
    calls.append(now)


def forget_old_transcripts() -> None:
    limit = time.time() - KEEP_TRANSCRIPTS.total_seconds()
    for path in settings.RUNS.glob("run_*.jsonl"):
        if path.stat().st_mtime < limit:
            path.unlink(missing_ok=True)


@app.post("/api/try", status_code=201)
async def try_it(request: Request, body: Try | None = None) -> dict[str, Any]:
    body = body or Try()
    check_rate(request.client.host if request.client else "unknown")
    brief = DEMO.model_copy(update={"lang": body.lang})
    if body.item:
        brief = Brief(lang=body.lang, item=body.item)
    run_id = f"run_{secrets.token_urlsafe(12)}"
    settings.RUNS.mkdir(parents=True, exist_ok=True)
    forget_old_transcripts()
    try:
        await create_room(run_id, brief)
    except Exception as error:
        logger.exception("could not create a room")
        raise ApiError(503, "unavailable", "Could not start a call.") from error
    # So that GET /events knows the run before the agent has written anything.
    (settings.RUNS / f"{run_id}.jsonl").touch()
    return {
        "run_id": run_id,
        "live": live(run_id, can_speak=True),
        "max_duration_s": settings.MAX_CALL_SECONDS,
    }


def find_run(run_id: str) -> Path:
    if re.fullmatch(r"[A-Za-z0-9_-]{1,64}", run_id):
        for directory in (settings.RUNS, settings.RECORDED):
            if (path := directory / f"{run_id}.jsonl").is_file():
                return path
    raise ApiError(404, "not_found", "No such run.")


@app.get("/api/runs/{run_id}/events")
def events(run_id: str, after: Annotated[int, Query(ge=0)] = 0) -> dict[str, Any]:
    path = find_run(run_id)
    everything = read_events(path)
    going = path.parent == settings.RUNS and not (everything and everything[-1].type == "run.ended")
    return {
        "run_id": run_id,
        "live": live(run_id, can_speak=False) if going else None,
        "events": [event.model_dump() for event in everything if event.seq > after],
    }


def main() -> None:
    uvicorn.run(app, host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "8000")))
