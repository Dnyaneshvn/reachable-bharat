"""One phone call in a LiveKit room: ring, talk, hang up. The other end is any participant with a microphone:
a visitor's browser, or a simulated shopkeeper."""

import asyncio
import contextlib
import logging
import time
from collections.abc import Awaitable, Callable

from livekit import rtc
from livekit.agents import AgentSession, room_io
from livekit.agents.voice.transcription import TranscriptSynchronizer

from reachable import settings
from reachable.brief import Brief
from reachable.call.agent import ShopCaller, make_session
from reachable.call.record import CallRecord
from reachable.call.recorder import CallRecorder
from reachable.usage import Meter

logger = logging.getLogger("reachable.call")

# Kept back from the longest call for a goodbye, so nobody is cut off mid-sentence.
GOODBYE_SECONDS = 6


class Line:
    """The other end. Joining makes it ring, a microphone answers, taking that back or leaving hangs up."""

    def __init__(self, room: rtc.Room, identity: str) -> None:
        self.identity = identity
        self.joined, self.answered, self.left = asyncio.Event(), asyncio.Event(), asyncio.Event()
        room.on("participant_connected", lambda p: self._see(p))
        room.on("track_published", lambda _, p: self._see(p))
        room.on("track_unpublished", lambda track, p: self._silenced(track, p))
        room.on("participant_disconnected", lambda p: self.left.set() if p.identity == identity else None)
        room.on("disconnected", lambda _: self.left.set())
        for participant in room.remote_participants.values():
            self._see(participant)

    def _see(self, participant: rtc.RemoteParticipant) -> None:
        if participant.identity != self.identity:
            return
        self.joined.set()
        tracks = participant.track_publications.values()
        if any(track.source == rtc.TrackSource.SOURCE_MICROPHONE for track in tracks):
            self.answered.set()

    def _silenced(self, track: rtc.RemoteTrackPublication, participant: rtc.RemoteParticipant) -> None:
        if participant.identity == self.identity and track.source == rtc.TrackSource.SOURCE_MICROPHONE:
            self.left.set()


class Handover:
    """Somebody else wants to be the shop in this call. `asked` is set with their `identity`."""

    def __init__(self, release: Callable[[], Awaitable[None]] | None = None) -> None:
        self.identity = ""
        self.asked = asyncio.Event()
        self._release = release
        self.happened = False

    def ask(self, identity: str) -> None:
        self.identity = identity
        self.asked.set()

    async def release(self) -> None:
        """The one who had the call puts the phone down."""
        self.happened = True
        if self._release:
            await self._release()


async def first_of(*events: asyncio.Event, timeout: float) -> asyncio.Event | None:
    waits = {asyncio.create_task(event.wait()): event for event in events}
    done, pending = await asyncio.wait(waits, timeout=max(timeout, 0), return_when=asyncio.FIRST_COMPLETED)
    for task in pending:
        task.cancel()
    # In the order asked for, if two happened together.
    return next((event for task, event in waits.items() if task in done), None)


async def run_call(
    room: rtc.Room,
    record: CallRecord,
    brief: Brief,
    line: Line,
    *,
    ring_seconds: float,
    max_seconds: float,
    meter: Meter,
    stop: asyncio.Event | None = None,
    handover: Handover | None = None,
    recorder: CallRecorder | None = None,
) -> None:
    """Rings `line` and talks to whoever answers. Returns with the call ended in `record`.

    Leave `recorder` out if `line` is a visitor. If one takes over, it is emptied before they are heard."""
    record.status("ringing")
    ringing_since = time.monotonic()
    stop, handover = stop or asyncio.Event(), handover or Handover()

    caller = ShopCaller(record, brief, meter)
    session = make_session(brief.lang)
    closed = asyncio.Event()
    session.on("close", lambda _: closed.set())
    try:
        await session.start(
            caller,
            room=room,
            record=False,  # "Visitor audio is not recorded" (docs/API.md)
            room_options=room_io.RoomOptions(
                participant_identity=line.identity,
                # `line.left` ends the call. The session would also close when a call changes hands.
                close_on_disconnect=False,
                # LiveKit's own transcription topic would carry unmasked phone numbers. `run-events` has the
                # text.
                text_output=False,
                text_input=False,
            ),
        )
        track_what_is_heard(session)

        async def switch() -> Line:
            """From here on the caller hears only the new one."""
            new = Line(room, handover.identity)
            if recorder:
                await recorder.discard()
            session.room_io.set_participant(new.identity)
            handover.asked.clear()
            await handover.release()
            logger.info("the call changed hands")
            return new

        while True:
            left = ring_seconds - (time.monotonic() - ringing_since)
            happened = await first_of(line.answered, line.left, stop, handover.asked, timeout=left)
            if happened is not handover.asked:
                break
            line, ringing_since = await switch(), time.monotonic()  # it rings for them now
            ring_seconds = settings.RING_SECONDS
        if happened is not line.answered:
            record.status("no_answer")
            return

        if recorder:
            await recorder.start(session)
        record.status("connected")
        caller.pick_up()
        silence = asyncio.create_task(watch_silence(caller))
        end_by = time.monotonic() + max_seconds - GOODBYE_SECONDS
        try:
            while True:
                waiting = [caller.hung_up, line.left, closed, stop]
                # Mid-call the shopkeeper keeps talking until the new one has a microphone on.
                new = Line(room, handover.identity) if handover.asked.is_set() else None
                waiting.append(new.answered if new else handover.asked)
                happened = await first_of(*waiting, timeout=end_by - time.monotonic())
                if new and happened is new.answered:
                    line = await switch()
                elif happened is not handover.asked:
                    break
            if happened is None:
                logger.info("out of time")
                await caller.say_goodbye()
        finally:
            silence.cancel()
    finally:
        record.end()
        if recorder:
            recorder.stop()
        await session.aclose()
        meter.add_session("agent", session.usage)
        # The session leaves its voice published. The next shop in a search would listen to both.
        for sid in list(room.local_participant.track_publications):
            with contextlib.suppress(Exception):
                await room.local_participant.unpublish_track(sid)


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
