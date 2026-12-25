"""Runs one `/api/try` call in a LiveKit room: ring, talk, hang up, verdict. `uv run reachable-agent dev`."""

import asyncio
import logging
import time
from contextlib import suppress

import httpx
from livekit import rtc
from livekit.agents import AgentServer, AgentSession, JobContext, cli, room_io
from livekit.agents.voice.transcription import TranscriptSynchronizer

from reachable import settings
from reachable.brief import Brief
from reachable.call.agent import ShopCaller, make_session
from reachable.call.record import CallRecord
from reachable.call.verdict import NOT_REACHED, emit_verdict, judge
from reachable.places import PHALTAN
from reachable.runlog import RunLog

logger = logging.getLogger("reachable.call")
# A busy laptop took 9 s to start a process on 2026-12-25; the default gives up at 10.
server = AgentServer(num_idle_processes=1, initialize_process_timeout=60)

TOPIC = "run-events"


class RoomFeed:
    """Sends events to the room in order. Publishing is async and `RunLog.emit` isn't, hence the queue."""

    def __init__(self, room: rtc.Room) -> None:
        self._room = room
        self._queue: asyncio.Queue[str] = asyncio.Queue()
        self._task = asyncio.create_task(self._run())

    def publish(self, line: str) -> None:
        self._queue.put_nowait(line)

    async def _run(self) -> None:
        while True:
            line = await self._queue.get()
            try:
                await self._room.local_participant.publish_data(line, reliable=True, topic=TOPIC)
            except Exception:
                # The event is in the log, so a client catches up from GET /events.
                logger.warning("could not publish an event", exc_info=True)
            finally:
                self._queue.task_done()

    async def aclose(self) -> None:
        with suppress(TimeoutError):
            await asyncio.wait_for(self._queue.join(), 5)
        self._task.cancel()


class Line:
    """The visitor's end. Joining makes it ring, publishing a microphone answers, leaving hangs up."""

    def __init__(self, room: rtc.Room) -> None:
        self.joined, self.answered, self.left = asyncio.Event(), asyncio.Event(), asyncio.Event()
        room.on("participant_connected", lambda p: self._see(p))
        room.on("track_published", lambda _, p: self._see(p))
        room.on("participant_disconnected", lambda p: self.left.set() if self._is_visitor(p) else None)
        room.on("disconnected", lambda _: self.left.set())
        for participant in room.remote_participants.values():
            self._see(participant)

    @staticmethod
    def _is_visitor(participant: rtc.RemoteParticipant) -> bool:
        return participant.identity == settings.VISITOR

    def _see(self, participant: rtc.RemoteParticipant) -> None:
        if not self._is_visitor(participant):
            return
        self.joined.set()
        tracks = participant.track_publications.values()
        if any(track.source == rtc.TrackSource.SOURCE_MICROPHONE for track in tracks):
            self.answered.set()


async def first_of(*events: asyncio.Event, timeout: float) -> asyncio.Event | None:
    waits = {asyncio.create_task(event.wait()): event for event in events}
    done, pending = await asyncio.wait(waits, timeout=timeout, return_when=asyncio.FIRST_COMPLETED)
    for task in pending:
        task.cancel()
    # In the order asked for, if two happened together.
    return next((event for task, event in waits.items() if task in done), None)


@server.rtc_session(agent_name=settings.AGENT_NAME)
async def answer_try(ctx: JobContext) -> None:
    brief = Brief.model_validate_json(ctx.job.metadata)
    await ctx.connect()
    feed = RoomFeed(ctx.room)
    log = RunLog(ctx.room.name, settings.RUNS, feed.publish)
    record = open_run(log, brief)
    try:
        await run_call(ctx, record, brief)
    except Exception:
        logger.exception("the call failed")
        if not record.ended:
            record.status("failed")
    finally:
        record.end()
        await close_run(record, brief)
        await feed.aclose()
        await asyncio.sleep(1)  # let the last packets land before the room goes away
        await ctx.delete_room()
        ctx.shutdown()


def open_run(log: RunLog, brief: Brief) -> CallRecord:
    centre = PHALTAN.model_dump(exclude={"radius_km"})
    log.emit("run.started", buyer_lang=brief.lang, origin=centre)
    log.emit("brief.set", item=brief.item, item_en=brief.item_en, must_have=brief.must_have,
             budget_inr=brief.budget_inr, area=PHALTAN.model_dump(), source="text")  # fmt: skip
    shop = {"id": "shop-1", "name": "Your shop", "name_local": "तुमचं दुकान", "place": centre}
    log.emit("lead.added", lead_id="lead-1", shop=shop, source="buyer")
    record = CallRecord(log, call_id="call-1", lead_id="lead-1")
    record.start()
    return record


async def run_call(ctx: JobContext, record: CallRecord, brief: Brief) -> None:
    line = Line(ctx.room)
    if not await first_of(line.joined, timeout=60):
        record.status("failed")
        return
    record.status("ringing")
    ringing_since = time.monotonic()

    caller = ShopCaller(record, brief.item, brief.must_have, brief.lang)
    session = make_session()
    closed = asyncio.Event()
    session.on("close", lambda _: closed.set())
    await session.start(
        caller,
        room=ctx.room,
        record=False,  # "Visitor audio is not recorded" (docs/API.md)
        room_options=room_io.RoomOptions(
            participant_identity=settings.VISITOR,
            # LiveKit's own transcription topic would carry unmasked phone numbers. `run-events` has the text.
            text_output=False,
            text_input=False,
        ),
    )
    track_what_is_heard(session)
    ring_left = settings.RING_SECONDS - (time.monotonic() - ringing_since)
    if await first_of(line.answered, line.left, timeout=ring_left) is not line.answered:
        record.status("no_answer")
        record.end()
        await session.aclose()
        return
    record.status("connected")
    caller.pick_up()
    silence = asyncio.create_task(watch_silence(caller))
    ended = await first_of(caller.hung_up, line.left, closed, timeout=settings.MAX_CALL_SECONDS)
    why = {caller.hung_up: "agent hung up", line.left: "visitor left"}.get(ended, "stopped")
    logger.info("call over: %s", why)
    silence.cancel()
    record.end()
    await session.aclose()


def track_what_is_heard(session: AgentSession) -> None:
    """Paces the agent's words against its voice, so an interrupted reply is cut to what was played, in the
    model's history and in our transcript. The framework does this only while it publishes transcripts, which
    is off because those would carry unmasked numbers. Here the text goes nowhere."""
    synchronizer = TranscriptSynchronizer(next_in_chain_audio=session.output.audio, next_in_chain_text=None)
    session.output.audio = synchronizer.audio_output
    session.output.transcription = synchronizer.text_output


async def watch_silence(caller: ShopCaller) -> None:
    """Asks once if they are still there, then gives up."""
    asked = False
    while not caller.hung_up.is_set():
        await asyncio.sleep(0.5)
        if caller.quiet_for() < settings.SILENCE_SECONDS:
            continue
        if asked:
            logger.info("nobody is talking any more")
            caller.hung_up.set()
            return
        asked = True
        await caller.ask_if_there()


async def close_run(record: CallRecord, brief: Brief) -> None:
    verdict = NOT_REACHED
    async with httpx.AsyncClient() as client:
        for attempt in (1, 2):
            try:
                verdict = await judge(record, brief.item, client)
                break
            except (httpx.HTTPError, KeyError, ValueError):
                logger.warning("Prism failed, attempt %d", attempt, exc_info=True)
    emit_verdict(record, verdict)
    if verdict.has_item == "yes":
        reason = "found"
    else:
        # A shop we were told about but haven't called means the search isn't used up.
        reason = "stopped" if record.referrals else "exhausted"
    record.log.emit("run.ended", reason=reason)


def main() -> None:
    cli.run_app(server)

