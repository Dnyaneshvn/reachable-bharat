"""The voice on the phone: Saaras hears, Sarvam 105B thinks, Bulbul speaks."""

import asyncio
import contextlib
import logging
import time
from collections.abc import AsyncIterable, AsyncIterator
from dataclasses import dataclass, field
from typing import Literal

from livekit import rtc
from livekit.agents import (
    Agent,
    AgentSession,
    AgentStateChangedEvent,
    ConversationItemAddedEvent,
    ModelSettings,
    RunContext,
    StopResponse,
    UserInputTranscribedEvent,
    UserStateChangedEvent,
    function_tool,
)
from livekit.plugins import sarvam

from reachable import settings
from reachable.brief import Brief
from reachable.call import prompt
from reachable.call.language import LanguageRouter, whole_sentences
from reachable.call.numbers import speakable
from reachable.call.record import CallRecord
from reachable.events import Lang

logger = logging.getLogger("reachable.call")


def make_session() -> AgentSession:
    return AgentSession(
        stt=sarvam.STTRealtime(
            model=settings.STT_MODEL,
            language="auto",
            mode="codemix",
            # No `keyterms`. With the item as one, "नाही, आमच्याकडे बेडशीट आहेत" came back as "…डबल बेडची
            # मच्छरदाणी आहे", twice out of two (2026-12-25): a no turned into a yes.
            # The server's default waits about 1.5 s after the last word (measured 2026-12-25).
            vad_min_silence_ms=400,
            api_key=settings.sarvam_key(),
        ),
        llm=sarvam.LLM(
            model=settings.CALL_LLM,
            # The plugin would pick the legacy /v1 for this model.
            base_url=f"{settings.SARVAM_URL}/v2",
            api_key=settings.sarvam_key(),
            temperature=0.3,
            max_tokens=300,
        ),
        tts=sarvam.TTS(
            model=settings.TTS_MODEL,
            speaker=settings.TTS_SPEAKER,
            target_language_code=settings.OPENING_LANGUAGE,
            speech_sample_rate=24000,
            output_audio_codec="linear16",
            api_key=settings.sarvam_key(),
        ),
        # Saaras decides when the shopkeeper has stopped; a second detector would only add delay.
        vad=None,
        turn_handling={
            "turn_detection": "stt",
            "endpointing": {"min_delay": 0.05, "max_delay": 1.0},
            "interruption": {"mode": "vad", "min_words": 1, "resume_false_interruption": False},
            # A reply drafted early and thrown away would leave a turn nobody heard in the transcript.
            "preemptive_generation": {"enabled": False},
        },
        max_tool_steps=4,
    )


@dataclass
class Utterance:
    turn_id: str
    lang: Lang
    sentences: list[str] = field(default_factory=list)
    complete: bool = False
    shown: bool = False

    @property
    def text(self) -> str:
        return " ".join(self.sentences)


class ShopCaller(Agent):
    def __init__(self, record: CallRecord, brief: Brief) -> None:
        super().__init__(instructions=prompt.instructions(brief))
        self.record = record
        self.router = LanguageRouter(brief.lang)
        self.hung_up = asyncio.Event()
        self._item = brief.item
        self._last_sound = time.monotonic()
        self._utterance: Utterance | None = None
        self._goodbye: asyncio.Task[None] | None = None
        self._barge_in: asyncio.Task[None] | None = None
        self._spoke_last = False  # nothing from the shopkeeper since our last words

    async def on_enter(self) -> None:
        """Runs while the phone is still ringing, so that both sockets are open when somebody picks up."""
        self.session.on("user_input_transcribed", self._on_heard)
        self.session.on("agent_state_changed", self._on_state)
        self.session.on("conversation_item_added", self._on_item)
        self.session.on("user_state_changed", self._on_user_state)
        assert self.session.tts
        self.session.tts.prewarm()

    def pick_up(self) -> None:
        # The disclosure can't be talked over. The question after it can.
        self.session.say(prompt.disclosure(self.router.current), allow_interruptions=False)
        self.session.say(prompt.ask(self.router.current, self._item))

    async def ask_if_there(self) -> None:
        await self.session.say(prompt.still_there(self.router.current))
        self._last_sound = time.monotonic()  # not noticed while it spoke; they get a full wait

    async def say_goodbye(self) -> None:
        """Out of time. Whatever it was saying gives way to a goodbye."""
        if (speech := self.session.current_speech) and speech.allow_interruptions:
            self.session.interrupt()
        with contextlib.suppress(TimeoutError):
            goodbye = self.session.say(prompt.thanks(self.router.current), allow_interruptions=False)
            await asyncio.wait_for(goodbye.wait_for_playout(), 5)

    def quiet_for(self) -> float:
        """Seconds since either side made a sound, or the agent was working on a reply."""
        if self.session.agent_state in ("speaking", "thinking") or self.session.user_state == "speaking":
            self._last_sound = time.monotonic()
        return time.monotonic() - self._last_sound

    # --- hearing ----------------------------------------------------------------------------------------

    def _on_heard(self, event: UserInputTranscribedEvent) -> None:
        text = event.transcript.strip()
        if not text:
            return
        self._spoke_last = False
        lang = self.router.heard(text, event.language) if event.is_final else self.router.current
        self.record.shop_turn(text, lang, final=event.is_final)

    def _on_user_state(self, event: UserStateChangedEvent) -> None:
        if event.new_state == "speaking" and self.session.agent_state == "speaking":
            self._barge_in = asyncio.create_task(self._stop_if_talked_over())

    async def _stop_if_talked_over(self) -> None:
        """The framework waits for the first words of a transcript, about 1.5 s after they start talking.
        Saaras says when speech starts, so go by that. The wait lets a cough or a "हं" pass: Saaras needs
        0.4 s of silence to call it over, so only sounds longer than about 0.2 s get through."""
        await asyncio.sleep(0.6)
        speech = self.session.current_speech
        if self.session.user_state == "speaking" and speech and speech.allow_interruptions:
            self.session.interrupt()

    # --- speaking ---------------------------------------------------------------------------------------

    async def tts_node(
        self, text: AsyncIterable[str], model_settings: ModelSettings
    ) -> AsyncIterator[rtc.AudioFrame]:
        """Each whole sentence is synthesised on its own, in the language it is written in. If the shopkeeper
        talks over it, this is cancelled and the plugin drops the Bulbul socket, so nothing late is played."""
        utterance: Utterance | None = None
        async for sentence in whole_sentences(text):
            lang = self.router.route(sentence)
            if utterance is None:
                utterance = self._utterance = Utterance(self.record.new_turn(), lang)
            utterance.sentences.append(sentence)
            self._spoke_last = True
            self._show(utterance)
            tts = self.session.tts
            assert isinstance(tts, sarvam.TTS)
            tts.update_options(target_language_code=lang)
            async with tts.stream() as stream:
                stream.push_text(speakable(sentence))
                stream.end_input()
                async for audio in stream:
                    yield audio.frame
        if utterance:
            utterance.complete = True
            self._show(utterance)

    def _on_state(self, event: AgentStateChangedEvent) -> None:
        if event.new_state == "speaking" and self._utterance:
            self._utterance.shown = True
            self._show(self._utterance)

    def _show(self, utterance: Utterance) -> None:
        """Nothing goes in the transcript until its sound has started playing."""
        if utterance.shown:
            u = utterance
            self.record.agent_turn(u.turn_id, u.text, u.lang, final=u.complete)

    def _on_item(self, event: ConversationItemAddedEvent) -> None:
        """The framework cuts an interrupted reply to what was played. Do the same to the transcript."""
        item, utterance = event.item, self._utterance
        if item.type != "message" or item.role != "assistant" or utterance is None:
            return
        heard = (item.text_content or "").strip()
        if heard and (item.interrupted or not utterance.shown):
            self.record.agent_turn(utterance.turn_id, heard, utterance.lang, final=True)
        self._utterance = None

    # --- tools ------------------------------------------------------------------------------------------

    @function_tool
    async def record_availability(self, has_item: bool, note: str | None = None) -> str:
        """Save whether this shop has the item, as soon as the shopkeeper has made it clear.

        Args:
            has_item: True only if they have this kind of item now.
            note: What the shopkeeper said that the customer should know, in a few English words, like
                "4 in stock" or "only single-bed size". Leave it out if they only said yes or no. Never repeat
                what the customer asked for.
        """
        return self.record.record_availability(has_item, note)

    @function_tool
    async def record_price(self, price_inr: int) -> str:
        """Save the price the shopkeeper said. Never guess one.

        Args:
            price_inr: The price in rupees, as a number. "साडेतेराशे" is 1350.
        """
        return self.record.record_price(price_inr)

    @function_tool
    async def record_referral(
        self,
        name: str,
        name_local: str | None = None,
        place_hint: str | None = None,
        phone: str | None = None,
    ) -> str:
        """Save another shop the shopkeeper suggested.

        Args:
            name: The shop's name in English letters, like "Shinde Traders".
            name_local: The same name in Devanagari, as they said it.
            place_hint: Where it is, in English, in their words, like "near the ST stand".
            phone: Its phone number, digits only, if they gave one.
        """
        return self.record.record_referral(name, name_local, place_hint, phone)

    @function_tool
    async def end_call(
        self,
        ctx: RunContext,
        reason: Literal["done", "busy", "wrong_number", "not_interested", "no_response"],
    ) -> None:
        """Hang up. Say thank you and goodbye in the same turn, before calling this.

        Args:
            reason: Why the call is over.
        """
        logger.info("end_call: %s", reason)
        said_goodbye = self._spoke_last
        if self._goodbye is None:
            self._goodbye = asyncio.create_task(self._hang_up_after(ctx, said_goodbye))
        raise StopResponse()

    async def _hang_up_after(self, ctx: RunContext, said_goodbye: bool) -> None:
        await ctx.speech_handle.wait_for_playout()
        if not said_goodbye:
            await self.session.say(prompt.thanks(self.router.current), allow_interruptions=False)
        self.hung_up.set()
