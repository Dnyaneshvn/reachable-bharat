"""The shop hears that we are an AI, whole, before anything else, and Bulbul going quiet cuts no line."""

import asyncio
import itertools
from collections.abc import AsyncIterator
from types import SimpleNamespace

import numpy as np
import pytest
from livekit import rtc
from livekit.agents import ModelSettings, StopResponse, llm

from reachable.brief import DEMO
from reachable.call import agent as agent_module
from reachable.call import prompt
from reachable.call.agent import ShopCaller, Stalled, unstalled
from reachable.call.record import CallRecord


def frame() -> rtc.AudioFrame:
    return rtc.AudioFrame(np.zeros(240, np.int16).tobytes(), 24000, 1, 240)


class Line:
    """A session that plays what it is given, and says whether each line got through whole."""

    def __init__(self, caller: ShopCaller, whole: list[bool]) -> None:
        self.spoken: list[tuple[str, bool]] = []  # each line, and whether the shop heard all of it
        self._caller, self._whole = caller, iter(whole)

    def say(self, text: str, allow_interruptions: bool = True) -> SimpleNamespace:
        heard = next(self._whole, True)
        self.spoken.append((text, heard))

        async def wait_for_playout() -> None:
            await asyncio.sleep(0)
            self._caller._whole = heard

        return SimpleNamespace(wait_for_playout=wait_for_playout, interrupted=False)


def caller_on(
    record: CallRecord, monkeypatch: pytest.MonkeyPatch, whole: list[bool]
) -> tuple[ShopCaller, Line]:
    caller = ShopCaller(record, DEMO)
    line = Line(caller, whole)
    monkeypatch.setattr(ShopCaller, "session", line)
    return caller, line


QUESTION = prompt.ask(DEMO.lang, DEMO.item)
INTROS = {prompt.disclosure(DEMO.lang), prompt.intro_again(DEMO.lang)}


@pytest.mark.parametrize(
    "whole", [list(w) for n in (1, 2, 3) for w in itertools.product([True, False], repeat=n)]
)
async def test_no_item_question_before_a_whole_intro(
    record: CallRecord, monkeypatch: pytest.MonkeyPatch, whole: list[bool]
) -> None:
    caller, line = caller_on(record, monkeypatch, whole)
    await caller.open_call()
    said = [text for text, _ in line.spoken]
    if QUESTION in said:
        before = line.spoken[: said.index(QUESTION)]
        assert before and before[-1][0] in INTROS and before[-1][1], line.spoken
        assert said.count(QUESTION) == 1 and said[-1] == QUESTION
    else:
        assert not any(heard for _, heard in line.spoken)  # three broken intros, and nothing else
        assert caller.hung_up.is_set() and len(said) == agent_module.INTRO_TRIES


async def test_a_broken_intro_is_said_again_with_an_apology(
    record: CallRecord, monkeypatch: pytest.MonkeyPatch
) -> None:
    caller, line = caller_on(record, monkeypatch, [False, True])
    await caller.open_call()
    assert [text for text, _ in line.spoken] == [
        prompt.disclosure("mr-IN"),
        prompt.intro_again("mr-IN"),
        QUESTION,
    ]
    assert prompt.in_english(prompt.intro_again("mr-IN")) == (
        "Sorry, the line broke. I'm Reachable's AI assistant, calling for a customer."
    )
    assert all(
        prompt.says_ai(prompt.intro_again(lang))
        for lang in ("hi-IN", "ta-IN", "te-IN", "kn-IN", "bn-IN", "gu-IN")
    )


async def test_nothing_answers_them_before_the_intro_is_whole(
    record: CallRecord, monkeypatch: pytest.MonkeyPatch
) -> None:
    caller, _ = caller_on(record, monkeypatch, [False])
    hello = llm.ChatMessage(role="user", content=["हॅलो, कोण बोलतंय?"])
    with pytest.raises(StopResponse):
        await caller.on_user_turn_completed(llm.ChatContext.empty(), hello)


async def gaps(*pauses: float) -> AsyncIterator[SimpleNamespace]:
    """A Bulbul stream: a frame after each pause."""
    for pause in pauses:
        await asyncio.sleep(pause)
        yield SimpleNamespace(frame=frame())


async def test_a_stream_that_goes_quiet_is_stalled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(agent_module, "STALL_SECONDS", 0.1)
    got = 0
    with pytest.raises(Stalled):
        async for _ in unstalled(gaps(0.3, 0.01, 0.5, 0.01)):  # a slow first sound is not a stall
            got += 1
    assert got == 2


async def test_a_slow_listener_is_not_a_stall(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(agent_module, "STALL_SECONDS", 0.1)
    got = 0
    async for _ in unstalled(gaps(0, 0, 0, 0)):
        await asyncio.sleep(0.15)  # played in real time, slower than Bulbul sends
        got += 1
    assert got == 4


class Bulbul:
    """Streams that stall after two frames, as many times as asked, and then speak whole."""

    def __init__(self, stalls: int) -> None:
        self.stalls, self.streams = stalls, 0

    def update_options(self, **_: object) -> None:
        pass

    def stream(self) -> "Bulbul":
        self.streams += 1
        return self

    async def __aenter__(self) -> "Bulbul":
        return self

    async def __aexit__(self, *_: object) -> None:
        pass

    def push_text(self, _: str) -> None:
        pass

    def end_input(self) -> None:
        pass

    def __aiter__(self) -> AsyncIterator[SimpleNamespace]:
        if self.streams <= self.stalls:
            return gaps(0, 0, 5)
        return gaps(0, 0, 0, 0)


async def speak(
    record: CallRecord, monkeypatch: pytest.MonkeyPatch, stalls: int
) -> tuple[ShopCaller, int, Bulbul]:
    monkeypatch.setattr(agent_module, "STALL_SECONDS", 0.1)
    bulbul = Bulbul(stalls)
    monkeypatch.setattr(agent_module, "sarvam", SimpleNamespace(TTS=Bulbul))
    monkeypatch.setattr(ShopCaller, "session", SimpleNamespace(tts=bulbul))
    caller = ShopCaller(record, DEMO)

    async def text() -> AsyncIterator[str]:
        yield prompt.disclosure("mr-IN")

    frames = [f async for f in caller.tts_node(text(), ModelSettings())]
    return caller, len(frames), bulbul


async def test_a_stalled_sentence_is_spoken_again_once(
    record: CallRecord, monkeypatch: pytest.MonkeyPatch
) -> None:
    caller, frames, bulbul = await speak(record, monkeypatch, stalls=1)
    assert caller._whole and bulbul.streams == 2 and frames == 2 + 4


async def test_twice_stalled_it_isnt_whole(record: CallRecord, monkeypatch: pytest.MonkeyPatch) -> None:
    caller, _, bulbul = await speak(record, monkeypatch, stalls=2)
    assert not caller._whole and bulbul.streams == 2
