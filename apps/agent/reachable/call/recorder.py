"""Keeps the sound of a call between our agent and a simulated shopkeeper. Never one with a visitor.

LiveKit's own recorder does the work: left is the shop, right is the agent, both where they were heard. It
only gets what the agent hears and says, so somebody watching the search isn't in it.
"""

import asyncio
import contextlib
import logging
import tempfile
from pathlib import Path

from livekit.agents import AgentSession
from livekit.agents.voice.recorder_io import RecorderIO

logger = logging.getLogger("reachable.call")


class CallRecorder:
    def __init__(self) -> None:
        self._folder = tempfile.TemporaryDirectory(prefix="reachable-")
        self._path = Path(self._folder.name) / "call.ogg"
        self._recorder: RecorderIO | None = None
        self._closing: asyncio.Task[None] | None = None
        self._spoiled = False

    async def start(self, session: AgentSession) -> None:
        """When they pick up, so that the sound begins where the call does. A call goes on without it."""
        if self._spoiled:
            return
        try:
            recorder = RecorderIO(agent_session=session, sample_rate=16000, bit_rate=32_000)
            session.input.audio = recorder.record_input(session.input.audio)
            session.output.audio = recorder.record_output(session.output.audio)
            await recorder.start(output_path=self._path)
            self._recorder = recorder
        except Exception:
            logger.exception("this call can't be recorded")

    async def discard(self) -> None:
        """A visitor is taking over. What came before goes too, so nobody has to know where they began."""
        self._spoiled = True
        self.stop()
        await self._closed()
        self._path.unlink(missing_ok=True)

    def stop(self) -> None:
        """Doesn't wait for the file. Finishing it took 30 s on a very busy laptop, and the buyer waited that
        long for the verdict (2026-12-26)."""
        recorder, self._recorder = self._recorder, None
        if recorder:
            self._closing = asyncio.create_task(recorder.aclose())

    async def _closed(self) -> None:
        if self._closing:
            with contextlib.suppress(Exception):
                await self._closing

    async def take(self) -> bytes | None:
        """The Ogg file, once, when it is finished. None if there isn't any."""
        await self._closed()
        try:
            sound = None if self._spoiled or not self._path.exists() else self._path.read_bytes()
        finally:
            self._folder.cleanup()
        return sound or None
