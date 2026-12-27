"""A shopkeeper who stops to think isn't talked over, and one who has finished doesn't wait."""

import asyncio
import json
import time
from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import get_args

import httpx
import pytest
from livekit.agents import Agent, ModelSettings, llm

from reachable.brief import DEMO
from reachable.call import agent as agent_module
from reachable.call.agent import ShopCaller
from reachable.call.pause import breaks_off, goes_on
from reachable.call.record import CallRecord
from reachable.events import Lang


@pytest.mark.parametrize(("p", "cut"), [(0.95, True), (0.4, True), (0.3, False)])
async def test_prism_judges_the_words_without_the_full_stop(p: float, cut: bool) -> None:
    asked: list[str] = []

    def prism(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        asked.append(body["state"])
        assert list(body["questions"]) == ["cut"]  # next to other questions the score changes
        return httpx.Response(200, json={"answers": {"cut": {"noul": p}}})

    async with httpx.AsyncClient(transport=httpx.MockTransport(prism)) as client:
        assert await breaks_off("आहे का?", "Tyachi kimmat aahe. ", "mr-IN", client, None) is cut
    assert asked[0].endswith("Shopkeeper: Tyachi kimmat aahe")


@pytest.mark.parametrize(
    ("said", "lang", "more"),
    [
        ("Ho barobar pan.", "mr-IN", True),
        ("हो, बरोबर, पण.", "mr-IN", True),
        ("Haan hai, lekin.", "hi-IN", True),
        ("Irukku, aanaal.", "ta-IN", True),
        ("हो, आहे की.", "mr-IN", False),
        ("हाँ, है तो.", "hi-IN", False),
        ("Aani?", "mr-IN", False),
        ("पण आमच्याकडे नाही.", "mr-IN", False),
        ("", "mr-IN", False),
    ],
)
async def test_a_last_word_that_needs_more(said: str, lang: Lang, more: bool) -> None:
    assert goes_on(said, lang) is more
    if more:

        def nobody(_: httpx.Request) -> httpx.Response:
            raise AssertionError("no need to ask Prism")

        async with httpx.AsyncClient(transport=httpx.MockTransport(nobody)) as client:
            assert await breaks_off("", said, lang, client, None)


def test_a_shop_can_speak_any_language() -> None:
    assert not any(goes_on("yes.", lang) for lang in get_args(Lang))


@pytest.mark.parametrize("status", [429, 500, None])
async def test_when_prism_fails_they_have_finished(status: int | None) -> None:
    def prism(request: httpx.Request) -> httpx.Response:
        if status is None:
            raise httpx.ReadTimeout("", request=request)
        return httpx.Response(status)

    async with httpx.AsyncClient(transport=httpx.MockTransport(prism)) as client:
        assert await breaks_off("आहे का?", "Tyachi kimmat aahe.", "mr-IN", client, None) is False


class Held:
    """A caller that has just heard a line, with the session it would have."""

    def __init__(self, record: CallRecord, monkeypatch: pytest.MonkeyPatch, *, cut: bool) -> None:
        self.session = SimpleNamespace(user_state="listening", agent_state="thinking")
        monkeypatch.setattr(ShopCaller, "session", self.session)
        monkeypatch.setattr(agent_module, "WAIT_SECONDS", 0.3)
        monkeypatch.setattr(agent_module, "WORDS_SECONDS", 0.1)

        async def judged(*_: object) -> bool:
            return cut

        monkeypatch.setattr(agent_module, "breaks_off", judged)
        self.caller = ShopCaller(record, DEMO)
        self.caller._introduced = True  # past the AI intro
        self.context = llm.ChatContext.empty()

    async def hears(self, text: str) -> llm.ChatMessage:
        self.caller._finals += 1
        self.caller._stopped_at = time.monotonic()
        message = llm.ChatMessage(role="user", content=[text])
        await self.caller.on_user_turn_completed(self.context, message)
        return message

    async def waits(self) -> float:
        since = time.monotonic()
        await self.caller._let_them_finish()
        return time.monotonic() - since


async def test_a_finished_line_is_answered_at_once(
    record: CallRecord, monkeypatch: pytest.MonkeyPatch
) -> None:
    held = Held(record, monkeypatch, cut=False)
    assert await held.waits() < 0.05  # nothing heard yet, as for the greeting
    await held.hears("हो, आहे.")
    assert await held.waits() < 0.05


async def test_a_line_that_breaks_off_is_answered_only_after_a_while(
    record: CallRecord, monkeypatch: pytest.MonkeyPatch
) -> None:
    held = Held(record, monkeypatch, cut=True)
    await held.hears("त्याची किंमत आहे.")
    assert 0.25 < await held.waits() < 0.6


async def test_it_waits_while_they_are_talking(record: CallRecord, monkeypatch: pytest.MonkeyPatch) -> None:
    held = Held(record, monkeypatch, cut=False)
    await held.hears("हो, आहे.")
    held.session.user_state = "speaking"
    waiting = asyncio.create_task(held.waits())
    await asyncio.sleep(0.15)
    assert not waiting.done()
    held.session.user_state = "listening"  # a cough: no words came of it
    assert await waiting < 0.4


async def test_it_waits_for_the_words_they_just_said(
    record: CallRecord, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Saaras says they stopped, and what they said a moment later. In between the first reply got out."""
    held = Held(record, monkeypatch, cut=False)
    await held.hears("हो, आहे.")
    held.session.user_state = "speaking"
    waiting = asyncio.create_task(held.waits())
    await asyncio.sleep(0.05)
    held.session.user_state = "listening"
    await asyncio.sleep(0.05)
    held.caller._finals += 1
    await asyncio.sleep(0.5)
    assert not waiting.done()  # the reply to all of it cancels this one
    waiting.cancel()


async def test_the_goodbye_when_time_is_up_does_not_wait(
    record: CallRecord, monkeypatch: pytest.MonkeyPatch
) -> None:
    held = Held(record, monkeypatch, cut=True)
    await held.hears("त्याची किंमत आहे.")
    held.session.current_speech = None

    def say(*_: object, **__: object) -> SimpleNamespace:
        return SimpleNamespace(wait_for_playout=lambda: asyncio.sleep(0))

    held.session.say = say
    await held.caller.say_goodbye()
    assert await held.waits() < 0.05


async def test_a_dropped_first_half_is_put_back(record: CallRecord, monkeypatch: pytest.MonkeyPatch) -> None:
    held = Held(record, monkeypatch, cut=True)
    await held.hears("त्याची किंमत आहे.")
    assert (await held.hears("साडेतेराशे.")).text_content == "त्याची किंमत आहे. साडेतेराशे."
    # Kept by the framework: not said twice.
    held.context.add_message(role="user", content="त्याची किंमत आहे. साडेतेराशे.")
    assert (await held.hears("हो.")).text_content == "हो."


async def test_nothing_is_saved_from_half_a_line(record: CallRecord, monkeypatch: pytest.MonkeyPatch) -> None:
    held = Held(record, monkeypatch, cut=True)
    await held.hears("नाही हो, म्हणजे.")

    async def model(*_: object) -> AsyncIterator[llm.ChatChunk]:
        call = llm.FunctionToolCall(name="end_call", arguments='{"reason": "done"}', call_id="1")
        yield llm.ChatChunk(id="1", delta=llm.ChoiceDelta(role="assistant", tool_calls=[call]))

    monkeypatch.setattr(Agent.default, "llm_node", model)
    since = time.monotonic()
    async for _ in held.caller.llm_node(llm.ChatContext.empty(), [], ModelSettings()):
        assert time.monotonic() - since > 0.25
