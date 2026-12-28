"""The voice on the phone: Saaras hears, Sarvam 105B thinks, Bulbul speaks."""

import asyncio
import contextlib
import logging
import os
import re
import time
from collections.abc import AsyncIterable, AsyncIterator, Callable
from dataclasses import dataclass, field
from typing import Literal
from urllib.parse import urlsplit

import httpx
from livekit import rtc
from livekit.agents import (
    Agent,
    AgentSession,
    AgentStateChangedEvent,
    APIError,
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

from reachable import settings, tokenfactory
from reachable.brief import Brief
from reachable.bulbul import make_tts
from reachable.call import prompt
from reachable.call.language import split_sentences, whole_sentences
from reachable.call.numbers import speakable
from reachable.call.pause import WAIT_SECONDS, WORDS_SECONDS, breaks_off
from reachable.call.record import CallRecord
from reachable.call.rupees import with_the_right_price
from reachable.events import Lang
from reachable.langdetect import ShopLanguage, note, tag
from reachable.spoken import speaker
from reachable.usage import Meter

logger = logging.getLogger("reachable.call")

# Bulbul sends a sentence faster than it is spoken, so a gap this long between two pieces of it means it has
# stopped. On 27 Dec it stopped after 0.7 s of the AI intro in 3 of 7 calls, and the plugin gave up only after
# 10 s, leaving the rest unsaid.
STALL_SECONDS = 1.5
INTRO_TRIES = 3  # then nobody can hear us, and the call ends


class Stalled(Exception):
    def __init__(self, gap: float) -> None:
        super().__init__(f"no audio for {gap:.1f} s")
        self.gap = gap


async def unstalled(stream: AsyncIterable[object]) -> AsyncIterator[rtc.AudioFrame]:
    """The frames of one Bulbul stream, or `Stalled` once a sentence that has started goes quiet. Counted from
    when the newest frame arrived, not when one was played, so a slow listener is never taken for a stall."""
    queue: asyncio.Queue[rtc.AudioFrame | BaseException | None] = asyncio.Queue()
    arrived: float | None = None  # before the first sound, the plugin's own timeout applies

    async def read() -> None:
        nonlocal arrived
        try:
            async for audio in stream:
                arrived = time.monotonic()
                queue.put_nowait(audio.frame)  # type: ignore[attr-defined]
            queue.put_nowait(None)
        except Exception as error:  # handed to the reader below
            queue.put_nowait(error)

    reader = asyncio.create_task(read())
    try:
        while True:
            if not queue.empty() or arrived is None:
                item = await queue.get()
            else:
                try:
                    item = await asyncio.wait_for(
                        queue.get(), max(0.0, arrived + STALL_SECONDS - time.monotonic())
                    )
                except TimeoutError:
                    raise Stalled(time.monotonic() - arrived) from None
            if item is None:
                return
            if isinstance(item, BaseException):
                raise item
            yield item
    finally:
        reader.cancel()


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
    backup: dict[str, object] | None = None  # Token Factory's model wrote it (`events.Backup`)

    @property
    def text(self) -> str:
        return " ".join(self.sentences)


class ShopCaller(Agent):
    def __init__(self, record: CallRecord, brief: Brief, meter: Meter | None = None) -> None:
        super().__init__(instructions=prompt.instructions(brief))
        self.record = record
        self.hung_up = asyncio.Event()
        self._item = brief.item
        self._last_sound = time.monotonic()
        self._utterance: Utterance | None = None
        self._goodbye: asyncio.Task[None] | None = None
        self._barge_in: asyncio.Task[None] | None = None
        # Open for the whole call. After httpx's 5 s it would connect anew for each question to Prism.
        self._client = httpx.AsyncClient(limits=httpx.Limits(keepalive_expiry=120))
        self._meter = meter
        # The shop's language from its words, and Sarvam's language identification when they don't decide.
        self._call_lang = brief.lang
        self.shop_lang = ShopLanguage(brief.lang, self._client, meter, on_identified=self._identified)
        self._heard: dict[str, str] = {}  # a finished turn's text, to its turn_id
        # 105B, or Token Factory's open model if 105B fails or is slow to start a reply.
        self.ledger = tokenfactory.LEDGER.get() or tokenfactory.Ledger(meter)
        self._backup = tokenfactory.Backup(self.ledger)
        self._switched: dict[str, object] | None = None  # for the next agent turn that is shown
        self._finals = 0  # finished lines heard
        self._stopped_at = 0.0  # when they last stopped talking
        self._answering: tuple[str, int] | None = None  # the line being answered, and `_finals` at the time
        self._cut: asyncio.Task[bool] | None = None  # did that line break off?
        self._spoke_last = False  # nothing from the shopkeeper since our last words
        self._introduced = False  # they have heard the whole AI intro
        self._whole = False  # the last thing said reached them without a break
        self._opening: asyncio.Task[None] | None = None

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
        self._opening = asyncio.create_task(self.open_call())

    async def open_call(self) -> None:
        """The AI intro, whole, before anything else. If it broke off, it is said again with an apology. The
        intro can't be talked over; the question after it can."""
        line = prompt.disclosure(self.shop_lang.current)
        for _ in range(INTRO_TRIES):
            speech = self.session.say(line, allow_interruptions=False)
            await speech.wait_for_playout()
            if self._whole and not speech.interrupted:
                self._introduced = True
                self.session.say(prompt.ask(self.shop_lang.current, self._item))
                return
            if self.hung_up.is_set():
                return
            logger.warning("%s: the AI intro didn't reach them whole, saying it again", self.record.call_id)
            line = prompt.intro_again(self.shop_lang.current)
        logger.warning("%s: the AI intro never got through, hanging up", self.record.call_id)
        self.hung_up.set()

    async def ask_if_there(self) -> None:
        await self.session.say(prompt.still_there(self.shop_lang.current))
        self._last_sound = time.monotonic()  # not noticed while it spoke; they get a full wait

    async def say_goodbye(self) -> None:
        """Out of time. Whatever it was saying gives way to a goodbye."""
        self._cut = None  # this one doesn't wait for them
        if (speech := self.session.current_speech) and speech.allow_interruptions:
            self.session.interrupt()
        with contextlib.suppress(TimeoutError):
            goodbye = self.session.say(prompt.thanks(self.shop_lang.current), allow_interruptions=False)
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
        # Not Saaras's own label: it called short Marathi English and romanised it (2026-12-25).
        lang = self.shop_lang.heard(text) if event.is_final else self.shop_lang.current
        turn_id = self.record.shop_turn(text, lang, final=event.is_final)
        if event.is_final:
            self._heard[text] = turn_id

    def _identified(self, text: str, lang: Lang) -> None:
        """The language identification answered after the turn was shown, and it isn't what we thought."""
        if turn_id := self._heard.get(text):
            self.record.relang(turn_id, lang)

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
        if not self._introduced:
            raise StopResponse()  # nothing before they have heard who we are; the intro answers "who is it?"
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
            breaks_off(asked, said, self.shop_lang.current, self._client, self._meter)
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
        # Waits at most 0.3 s for the language identification, if the words didn't decide.
        lang = await self.shop_lang.settled()
        if other := note(lang, self._call_lang):
            # On a Marathi call, 105B answered a Hindi shop in Hindi 3 times in 12 without this, and 12 in 12
            # with it (2026-12-26). The backup reads the same `chat_ctx`.
            chat_ctx = _with_note(chat_ctx, other)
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
        replies = Agent.default.llm_node(self, chat_ctx, tools, model_settings)
        if tokenfactory.backup_on():
            replies = self._backup.stream(replies, chat_ctx, tools, model_settings, on_switch=self._on_switch)
        async for part in _by_sentence(replies, check):
            if isinstance(part, str):
                said += part
            elif isinstance(part, llm.ChatChunk) and part.delta and part.delta.tool_calls:
                acted = True
                await self._let_them_finish()  # half a sentence is no reason to save anything, or to hang up
            yield part
        if not said.strip():
            # Only a tool call: no turn to mark, and the next line may be a fixed one, like the goodbye. The
            # ledger still counts it.
            self._switched = None
        if asked_who and not acted and self.record.has_item == "unknown" and not re.search(r"[?？]", said):
            yield (" " if said else "") + prompt.ask(lang, self._item)

    def _on_switch(self, model: str, reason: str, seconds: float) -> None:
        self._switched = {"model": model, "reason": reason, "wait_s": round(seconds, 2)}
        if self._utterance and not self._utterance.complete and self._utterance.backup is None:
            self._utterance.backup, self._switched = self._switched, None  # its first sentence came from us
            self._show(self._utterance)

    def _right_price(self, sentence: str) -> str:
        record = self.record
        right = with_the_right_price(
            sentence, tag(sentence, self.shop_lang.current), record.prices_said(), record.numbers_said()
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
        self._whole = False
        async for sentence in whole_sentences(text):
            lang = tag(sentence, self.shop_lang.current)
            if utterance is None:
                utterance = self._utterance = Utterance(self.record.new_turn(), lang, backup=self._switched)
                self._switched = None
            utterance.sentences.append(sentence)
            self._spoke_last = True
            self._show(utterance)
            tts = self.session.tts
            assert isinstance(tts, sarvam.TTS)
            tts.update_options(target_language_code=lang)
            price = next(reversed(self.record.prices_said()), None)
            spoken = speakable(sentence, lang, price=price)
            for attempt in (1, 2):
                started, frames = time.monotonic(), 0
                try:
                    async with tts.stream() as stream:
                        stream.push_text(spoken)
                        stream.end_input()
                        async for frame in unstalled(stream):
                            if not frames and (late := time.monotonic() - started) > STALL_SECONDS:
                                self._log_stall(Stalled(late), lang, attempt, 0, late, "slow start")
                            if silent:
                                await self._let_them_finish()
                                silent = False
                            frames += 1
                            yield frame
                    break
                except (Stalled, APIError) as error:
                    self._log_stall(error, lang, attempt, frames, time.monotonic() - started)
            else:  # twice: what is left of it goes unsaid, and the intro is said again
                if utterance:
                    utterance.complete = True
                    self._show(utterance)
                return
        self._whole = True
        if utterance:
            utterance.complete = True
            self._show(utterance)

    def _log_stall(
        self, error: Exception, lang: str, attempt: int, frames: int, seconds: float, what: str = "stall"
    ) -> None:
        """One line per stall, with the wall clock, so it can be matched against Sarvam's and LiveKit's."""
        logger.warning(
            "bulbul %s: call=%s at=%s lang=%s attempt=%d frames=%d after_s=%.1f livekit=%s error=%s",
            what, self.record.call_id, time.strftime("%Y-%m-%dT%H:%M:%S%z"), lang, attempt, frames, seconds,
            urlsplit(os.environ.get("LIVEKIT_URL", "")).hostname, error,
        )  # fmt: skip

    def _on_state(self, event: AgentStateChangedEvent) -> None:
        if event.new_state == "speaking" and self._utterance:
            self._utterance.shown = True
            self._show(self._utterance)

    def _show(self, utterance: Utterance) -> None:
        """Nothing goes in the transcript until its sound has started playing."""
        if utterance.shown:
            u = utterance
            self.record.agent_turn(u.turn_id, u.text, u.lang, final=u.complete, backup=u.backup)

    def _on_item(self, event: ConversationItemAddedEvent) -> None:
        """The framework cuts an interrupted reply to what was played. Do the same to the transcript."""
        item, utterance = event.item, self._utterance
        if item.type != "message" or item.role != "assistant" or utterance is None:
            return
        heard = (item.text_content or "").strip()
        if heard and (item.interrupted or not utterance.shown):
            self.record.agent_turn(
                utterance.turn_id, heard, utterance.lang, final=True, backup=utterance.backup
            )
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
            await self.session.say(prompt.thanks(self.shop_lang.current), allow_interruptions=False)
        self.hung_up.set()
