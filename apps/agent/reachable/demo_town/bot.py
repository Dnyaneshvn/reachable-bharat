"""A simulated shopkeeper's end of the line: joins the room like a phone, listens, and talks.

The caller gets nothing from it but sound. Saaras hears the agent, `mind.Shopkeeper` answers, Bulbul speaks in
the shop's own voice, and a filter makes it sound like it came down a phone line.
"""

import asyncio
import contextlib
import logging
import random
import time

import httpx
import numpy as np
from livekit import rtc
from livekit.agents import stt as lk_stt
from livekit.plugins import sarvam

from reachable import settings
from reachable.demo_town.mind import Shopkeeper
from reachable.demo_town.town import TownShop
from reachable.usage import Meter

logger = logging.getLogger("reachable.town")

RATE = 16000
# After the agent's last word. It says who it is and what it wants in two breaths, and a shopkeeper who
# answers the first one talks over the second.
WAIT_SECONDS = 0.7
PACE = {"helpful": 1.0, "busy": 1.15, "curt": 1.05}


class PhoneLine:
    """300–3400 Hz, what a phone carries. Light: Saaras and people still have to follow it."""

    def __init__(self, taps: int = 129) -> None:
        n = np.arange(taps) - (taps - 1) / 2

        def low_pass(hz: float) -> np.ndarray:
            return 2 * hz / RATE * np.sinc(2 * hz / RATE * n)

        self._kernel = (low_pass(3400) - low_pass(300)) * np.hamming(taps)
        self._tail = np.zeros(taps - 1)

    def __call__(self, samples: np.ndarray) -> np.ndarray:
        joined = np.concatenate([self._tail, samples.astype(float)])
        self._tail = joined[len(joined) - len(self._tail) :]
        return np.clip(np.convolve(joined, self._kernel, "valid"), -32768, 32767).astype(np.int16)


class ShopPhone:
    """Rings when it joins. `answer()` picks up; `aclose()` hangs up."""

    def __init__(self, shop: TownShop, client: httpx.AsyncClient, meter: Meter, seed: str) -> None:
        self.shop, self._meter = shop, meter
        self._mind = Shopkeeper(shop, client, meter)
        # Seeded by the run, so one shop does the same all through it.
        chance = random.Random(f"{seed}:{shop.id}")
        self.will_answer = chance.random() < shop.picks_up
        self._rings_for = chance.uniform(2.5, 6)
        self._room = rtc.Room()
        self._line = PhoneLine()
        self._tasks: list[asyncio.Task[None]] = []
        self._heard: list[str] = []
        self._talking, self._last_word = False, 0.0
        self._source: rtc.AudioSource | None = None
        self._stt = sarvam.STTRealtime(
            model=settings.STT_MODEL, language="auto", mode="codemix", vad_min_silence_ms=400,
            api_key=settings.sarvam_key(),
        )  # fmt: skip
        self._tts = sarvam.TTS(
            model=settings.TTS_MODEL, speaker=shop.voice, target_language_code=shop.language,
            speech_sample_rate=RATE, output_audio_codec="linear16", pace=PACE[shop.temperament],
            api_key=settings.sarvam_key(),
        )  # fmt: skip

    async def ring(self, url: str, token: str, caller: str) -> None:
        """`caller` is the only participant it listens to; a buyer may be watching in the same room."""

        def hear(track: rtc.Track, _: rtc.RemoteTrackPublication, participant: rtc.RemoteParticipant) -> None:
            if participant.identity == caller and track.kind == rtc.TrackKind.KIND_AUDIO:
                self._tasks.append(asyncio.create_task(self._listen(track)))

        self._room.on("track_subscribed", hear)
        await self._room.connect(url, token)
        if self.will_answer:
            self._tasks.append(asyncio.create_task(self._pick_up()))

    async def _pick_up(self) -> None:
        self._tts.prewarm()
        await asyncio.sleep(self._rings_for)
        self._source = rtc.AudioSource(RATE, 1, queue_size_ms=200)
        track = rtc.LocalAudioTrack.create_audio_track("phone", self._source)
        options = rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_MICROPHONE)
        await self._room.local_participant.publish_track(track, options)
        await self._converse()

    async def _listen(self, track: rtc.Track) -> None:
        stream = self._stt.stream()

        async def feed() -> None:
            audio = rtc.AudioStream(track, sample_rate=RATE, num_channels=1, frame_size_ms=100)
            async for event in audio:
                # Billed by the second of sound sent, so nothing is sent before they pick up.
                if self._source:
                    stream.push_frame(event.frame)
                    self._meter.add("town", "stt_s", event.frame.duration)

        feeding = asyncio.create_task(feed())
        try:
            async for event in stream:
                self._on_speech(event)
        finally:
            feeding.cancel()
            await stream.aclose()

    def _on_speech(self, event: lk_stt.SpeechEvent) -> None:
        kind = lk_stt.SpeechEventType
        text = event.alternatives[0].text.strip() if event.alternatives else ""
        if event.type == kind.START_OF_SPEECH:
            self._talking = True
        elif event.type == kind.END_OF_SPEECH:
            self._talking, self._last_word = False, time.monotonic()
        elif event.type == kind.FINAL_TRANSCRIPT and text:
            self._heard.append(text)
            self._talking, self._last_word = False, time.monotonic()

    async def _converse(self) -> None:
        """One reply at a time. What the caller says meanwhile waits for the next."""
        while True:
            await asyncio.sleep(0.05)
            if not self._heard or self._talking or time.monotonic() - self._last_word < WAIT_SECONDS:
                continue
            heard = " ".join(self._heard)
            self._heard.clear()
            reply = await self._mind.reply(heard)
            await self._say(reply.text)
            if reply.hang_up:
                await asyncio.sleep(1.5)  # let the caller finish their own goodbye
                await self._room.disconnect()
                return

    async def _say(self, text: str) -> None:
        assert self._source
        self._meter.add("town", "tts_chars", len(text))
        async with self._tts.stream() as stream:
            stream.push_text(text)
            stream.end_input()
            async for audio in stream:
                samples = self._line(np.frombuffer(audio.frame.data, np.int16))
                await self._source.capture_frame(rtc.AudioFrame(samples.tobytes(), RATE, 1, len(samples)))
        await self._source.wait_for_playout()

    async def aclose(self) -> None:
        for task in self._tasks:
            if task is not asyncio.current_task():
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError, Exception):
                    await task
        await self._room.disconnect()
        await self._tts.aclose()
        await self._stt.aclose()
