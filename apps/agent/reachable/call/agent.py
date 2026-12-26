"""The voice on the phone: Saaras hears, Sarvam 105B thinks, Bulbul speaks."""

import asyncio
import contextlib
import logging
import re
import time
from collections.abc import AsyncIterable, AsyncIterator, Callable
from dataclasses import dataclass, field
from typing import Literal

import httpx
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
    llm,
)
from livekit.plugins import sarvam

from reachable import settings
from reachable.brief import Brief
from reachable.bulbul import make_tts
from reachable.call import prompt
from reachable.call.language import LanguageRouter, split_sentences, whole_sentences
from reachable.call.numbers import speakable
from reachable.call.pause import WAIT_SECONDS, WORDS_SECONDS, breaks_off
from reachable.call.record import CallRecord
from reachable.call.rupees import with_the_right_price
from reachable.events import Lang
from reachable.spoken import speaker
from reachable.usage import Meter

logger = logging.getLogger("reachable.call")


def make_session(opening: Lang) -> AgentSession:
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
        tts=make_tts(speaker(opening), opening, speech_sample_rate=24000),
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


def _with_note(chat_ctx: llm.ChatContext, note: str) -> llm.ChatContext:
    """A copy with `note` at the end of the instructions, for this reply only. The items themselves are shared
    with the real conversation, so none is changed."""
    noted = chat_ctx.copy()
    for i, item in enumerate(noted.items):
        if item.type == "message" and item.role == "system":
            noted.items[i] = llm.ChatMessage(
                id=item.id, role="system", content=[(item.text_content or "") + note]
            )
            break
    return noted


async def _by_sentence(
    parts: AsyncIterable[llm.ChatChunk | str], check: Callable[[str], str]
) -> AsyncIterator[llm.ChatChunk | str]:
    """The same stream with its text in whole sentences, each as `check` returns it. That adds no wait: the
    voice needs a whole sentence anyway. What the framework keeps as the agent's words is then also what was
    said."""
    rest = ""
    async for part in parts:
        delta = part.delta if isinstance(part, llm.ChatChunk) else None
        text = part if isinstance(part, str) else delta.content if delta else None
        if text:
            done, rest = split_sentences(rest + text)
            for sentence in filter(None, map(check, done)):
                yield sentence + " "
        if isinstance(part, str):
            continue
        if delta and delta.tool_calls and rest.strip():
            if sentence := check(rest.strip()):
                yield sentence + " "
            rest = ""
        if delta and text:
            part = part.model_copy(update={"delta": delta.model_copy(update={"content": None})})
        yield part
    if rest.strip() and (sentence := check(rest.strip())):
        yield sentence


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
    def __init__(self, record: CallRecord, brief: Brief, meter: Meter | None = None) -> None:
        super().__init__(instructions=prompt.instructions(brief))
        self.record = record
        self.router = LanguageRouter(brief.lang)
        self.hung_up = asyncio.Event()
        self._item = brief.item
        self._last_sound = time.monotonic()
        self._utterance: Utterance | None = None
        self._goodbye: asyncio.Task[None] | None = None
        self._barge_in: asyncio.Task[None] | None = None
        # Open for the whole call. After httpx's 5 s it would connect anew for each question to Prism.
        self._client = httpx.AsyncClient(limits=httpx.Limits(keepalive_expiry=120))
        self._meter = meter
        self._finals = 0  # finished lines heard
        self._stopped_at = 0.0  # when they last stopped talking
        self._answering: tuple[str, int] | None = None  # the line being answered, and `_finals` at the time
        self._cut: asyncio.Task[bool] | None = None  # did that line break off?
        self._spoke_last = False  # nothing from the shopkeeper since our last words

    async def on_enter(self) -> None:
        """Runs while the phone is still ringing, so that both sockets are open when somebody picks up."""
        self.session.on("user_input_transcribed", self._on_heard)
        self.session.on("agent_state_changed", self._on_state)
        self.session.on("conversation_item_added", self._on_item)
        self.session.on("user_state_changed", self._on_user_state)
        assert self.session.tts
        self.session.tts.prewarm()
        with contextlib.suppress(httpx.HTTPError):
            await self._client.get(settings.SARVAM_URL, timeout=3)  # only to connect

    async def on_exit(self) -> None:
        await self._client.aclose()

    def pick_up(self) -> None:
        # The disclosure can't be talked over. The question after it can.
        self.session.say(prompt.disclosure(self.router.current), allow_interruptions=False)
        self.session.say(prompt.ask(self.router.current, self._item))

    async def ask_if_there(self) -> None:
        await self.session.say(prompt.still_there(self.router.current))
        self._last_sound = time.monotonic()  # not noticed while it spoke; they get a full wait

    async def say_goodbye(self) -> None:
        """Out of time. Whatever it was saying gives way to a goodbye."""
        self._cut = None  # this one doesn't wait for them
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
        self._finals += event.is_final
        lang = self.router.heard(text, event.language) if event.is_final else self.router.current
        self.record.shop_turn(text, lang, final=event.is_final)

    def _on_user_state(self, event: UserStateChangedEvent) -> None:
        if event.old_state == "speaking":
            self._stopped_at = time.monotonic()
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

    # --- letting them finish ----------------------------------------------------------------------------

    async def on_user_turn_completed(self, turn_ctx: llm.ChatContext, new_message: llm.ChatMessage) -> None:
        """They have stopped, and the reply to it is about to be written. Doesn't wait: `_let_them_finish`
        does, once there is something to say."""
        said = new_message.text_content or ""
        messages = [i for i in turn_ctx.items if i.type == "message"]
        if self._answering and not any(
            i.role == "user" and self._answering[0] in (i.text_content or "") for i in messages
        ):
            # The reply to the first half was dropped before the framework kept that half.
            new_message.content = [f"{self._answering[0]} {said}"]
        asked = next((i.text_content or "" for i in reversed(messages) if i.role == "assistant"), "")
        self._answering = new_message.text_content or "", self._finals
        self._cut = asyncio.create_task(
            breaks_off(asked, said, self.router.current, self._client, self._meter)
        )

    async def _let_them_finish(self) -> None:
        """Holds back a reply, and what it would save, while they may still be in the middle of a sentence. If
        they go on, the framework drops this reply for one to the whole of it, and this is cancelled."""
        if self._cut is None or self._answering is None:
            return
        if await asyncio.shield(self._cut):
            while (
                self.session.user_state != "speaking"
                and self._finals == self._answering[1]
                and time.monotonic() - self._stopped_at < WAIT_SECONDS
            ):
                await asyncio.sleep(0.02)
        # Also when the sentence was whole: they have begun another before we made a sound.
        spoke, waited_from = False, time.monotonic()
        while self.session.user_state == "speaking" and time.monotonic() - waited_from < 15:
            spoke = True
            await asyncio.sleep(0.02)
        # Their words come a moment after they stop. A cough has none, and costs this much.
        words_by = time.monotonic() + WORDS_SECONDS
        while spoke and self._finals == self._answering[1] and time.monotonic() < words_by:
            await asyncio.sleep(0.02)
        if self._finals != self._answering[1]:
            await asyncio.sleep(1)  # the reply to the rest is on its way, and it cancels this one

    # --- thinking ---------------------------------------------------------------------------------------

    async def llm_node(
        self, chat_ctx: llm.ChatContext, tools: list[llm.Tool], model_settings: ModelSettings
    ) -> AsyncIterator[llm.ChatChunk | str]:
        """What 105B says, except for two things it can't be left to say: who is calling, and a price."""
        last = chat_ctx.items[-1] if chat_ctx.items else None
        lang = self.router.current
        asked_who = bool(
            last
            and last.type == "message"
            and last.role == "user"
            and prompt.asks_who(last.text_content or "")
        )
        if asked_who:
            yield prompt.who(lang) + " "
            chat_ctx = _with_note(chat_ctx, prompt.told_who(lang, self._item))

        def check(sentence: str) -> str:
            # Told that this has been said, 105B still said it again (2026-12-26).
            return "" if asked_who and prompt.says_ai(sentence) else self._right_price(sentence)

        said, acted = "", False
        async for part in _by_sentence(Agent.default.llm_node(self, chat_ctx, tools, model_settings), check):
            if isinstance(part, str):
                said += part
            elif isinstance(part, llm.ChatChunk) and part.delta and part.delta.tool_calls:
                acted = True
                await self._let_them_finish()  # half a sentence is no reason to save anything, or to hang up
            yield part
        if asked_who and not acted and self.record.has_item == "unknown" and not re.search(r"[?？]", said):
            yield (" " if said else "") + prompt.ask(lang, self._item)

    def _right_price(self, sentence: str) -> str:
        record = self.record
        right = with_the_right_price(
            sentence, self.router.route(sentence), record.prices_said(), record.numbers_said()
        )
        if right != sentence:
            logger.warning("not said: %s", sentence)
        return right

    # --- speaking ---------------------------------------------------------------------------------------

    async def tts_node(
        self, text: AsyncIterable[str], model_settings: ModelSettings
    ) -> AsyncIterator[rtc.AudioFrame]:
        """Each whole sentence is synthesised on its own, in the language it is written in. If the shopkeeper
        talks over it, this is cancelled and the plugin drops the Bulbul socket, so nothing late is played."""
        utterance: Utterance | None = None
        silent = True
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
                price = next(reversed(self.record.prices_said()), None)
                stream.push_text(speakable(sentence, lang, price=price))
                stream.end_input()
                async for audio in stream:
                    if silent:
                        await self._let_them_finish()
                        silent = False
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
            name_local: The same name in the script of the language they speak, as they said it.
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
