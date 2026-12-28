"""Token Factory: the town's model, and the backup for our agent. Offline: Sarvam is faked."""

import asyncio
import json
from collections.abc import AsyncIterator

import httpx
import pytest
from livekit.agents import llm

from reachable import tokenfactory
from reachable.tokenfactory import Answer, Backup, Ledger, ask_json, rupees, with_backup


async def stream(*parts: str, wait: float = 0, fail: bool = False) -> AsyncIterator[str]:
    if wait:
        await asyncio.sleep(wait)
    if fail:
        raise RuntimeError("105B is down")
    for part in parts:
        yield part


def words(part: str) -> bool:
    return bool(part.strip())


async def collect(parts: AsyncIterator[str]) -> list[str]:
    return [part async for part in parts]


async def test_the_primary_answers_when_it_can() -> None:
    switched: list[str] = []
    parts = with_backup(
        stream("", "हो", " आहे"), lambda: stream("backup"), says_something=words, wait=1,
        on_switch=lambda reason, _: switched.append(reason),
    )  # fmt: skip
    assert await collect(parts) == ["", "हो", " आहे"]  # the empty part held back is still passed on
    assert switched == []


@pytest.mark.parametrize(("primary", "reason"), [({"fail": True}, "error"), ({"wait": 1}, "slow")])
async def test_the_backup_answers_when_105b_fails_or_is_slow(primary: dict, reason: str) -> None:
    switched: list[tuple[str, float]] = []
    parts = with_backup(
        stream("हो", **primary), lambda: stream("", "जी", " हाँ"), says_something=words, wait=0.05,
        on_switch=lambda r, s: switched.append((r, s)),
    )  # fmt: skip
    assert await collect(parts) == ["", "जी", " हाँ"]
    assert [r for r, _ in switched] == [reason]
    assert 0 <= switched[0][1] < 0.5


async def test_a_failure_after_the_first_word_is_not_hidden() -> None:
    """The first words have been spoken by then; a second model starting over would say them twice."""

    async def breaks() -> AsyncIterator[str]:
        yield "हो"
        raise RuntimeError("cut off")

    parts = with_backup(breaks(), lambda: stream("backup"), says_something=words, wait=1)
    with pytest.raises(RuntimeError):
        await collect(parts)


async def test_a_primary_that_says_nothing_is_its_answer() -> None:
    parts = with_backup(stream(""), lambda: stream("backup"), says_something=words, wait=1)
    assert await collect(parts) == [""]


def chunk(content: str | None = None, usage: tuple[int, int] | None = None) -> llm.ChatChunk:
    return llm.ChatChunk(
        id="c",
        delta=llm.ChoiceDelta(role="assistant", content=content) if content is not None else None,
        usage=llm.CompletionUsage(completion_tokens=usage[1], prompt_tokens=usage[0], total_tokens=sum(usage))
        if usage
        else None,
    )


class FakeLLM:
    def __init__(self, *parts: llm.ChatChunk) -> None:
        self.parts, self.asked = parts, 0

    def chat(self, **_: object) -> AsyncIterator[llm.ChatChunk]:
        self.asked += 1

        async def parts() -> AsyncIterator[llm.ChatChunk]:
            for part in self.parts:
                yield part

        return parts()


async def test_the_ledger_says_who_answered() -> None:
    ledger = Ledger()
    backup = Backup(ledger, primary="sarvam-105b-conversations", model="gemma4")
    fake = FakeLLM(chunk("हाँ जी"), chunk(usage=(960, 40)))
    backup._llm = fake  # type: ignore[assignment]

    async def fails() -> AsyncIterator[llm.ChatChunk]:
        raise RuntimeError("403")
        yield chunk("never")

    said = [p async for p in backup.stream(fails(), llm.ChatContext(), [], wait=0.5)]
    assert [p.delta.content for p in said if isinstance(p, llm.ChatChunk) and p.delta] == ["हाँ जी"]

    async def works() -> AsyncIterator[llm.ChatChunk]:
        yield chunk("हो")

    [p async for p in backup.stream(works(), llm.ChatContext(), [], wait=0.5)]
    assert fake.asked == 1
    first, second = ledger.answers
    assert (first.model, first.backup, first.reason, first.tokens_in, first.tokens_out) == (
        "gemma4", True, "error", 960, 40
    )  # fmt: skip
    assert first.wait is not None and first.wait < 0.5
    assert (second.model, second.backup) == ("sarvam-105b-conversations", False)
    report = ledger.report()
    assert report["gemma4"] == {"replies": 1, "backup": 1, "llm_in": 960, "llm_out": 40, "rupees": 0.04}
    assert report["sarvam-105b-conversations"]["replies"] == 1


def test_prices() -> None:
    # gemma4: ₹35 in and ₹90 out per million (GET /v2/models, 2026-12-26).
    assert rupees("gemma4", 1_000_000, 0) == 35
    assert Answer("gemma4", 0.3, 1000, 40).rupees == pytest.approx(0.0386)
    assert tokenfactory.TOWN_LLM in tokenfactory.PRICES
    assert tokenfactory.BACKUP_LLM in tokenfactory.PRICES


async def test_ask_json_names_the_model_and_turns_thinking_off() -> None:
    sent: list[dict] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        sent.append(json.loads(request.content))
        arguments = json.dumps({"stock": [], "say": "नाही.", "hang_up": False})
        call = {"function": {"name": "answer", "arguments": arguments}}
        return httpx.Response(200, json={
            "choices": [{"message": {"tool_calls": [call]}}],
            "usage": {"prompt_tokens": 1000, "completion_tokens": 20},
        })  # fmt: skip

    ledger = Ledger()
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        for model in ("gemma4", "deepseekv4.1-flash-1214"):
            answer = await ask_json(client, model, "system", [], {"type": "object"}, ledger=ledger)
            assert answer["say"] == "नाही."
    assert [body["model"] for body in sent] == ["gemma4", "deepseekv4.1-flash-1214"]
    assert "reasoning_effort" not in sent[0]  # gemma4 doesn't think unless asked
    assert sent[1]["reasoning_effort"] == "none"
    assert sent[0]["tool_choice"] == {"type": "function", "function": {"name": "answer"}}
    assert [a.model for a in ledger.answers] == ["gemma4", "deepseekv4.1-flash-1214"]


def test_the_backup_llm_points_at_token_factory() -> None:
    made = tokenfactory.make_backup_llm("gemma4")
    assert made.model == "gemma4"
    assert str(made._client.base_url).rstrip("/") == "https://api.sarvam.ai/v2"


def test_the_ledger_adds_open_models_to_the_meter_at_their_price() -> None:
    from reachable import usage

    meter = usage.Meter()
    ledger = Ledger(meter, "town")
    ledger.add(Answer("gemma4", 0.3, 1000, 40))  # ₹35 and ₹90 per million
    assert meter.used["town"]["open_llm_rupees"] == pytest.approx(0.0386)
    assert meter.rupees("town") == pytest.approx(0.0386)
    ledger.add(Answer("sarvam-105b", 0.3, 1000, 40))  # as `sarvam.ask_json` counts it
    assert meter.used["town"]["llm_in"] == 1000
    assert meter.rupees("town") == pytest.approx(0.0386 + 0.011)
    # A backup reply in a call: its tokens only as gemma4's, since the session counts 105B's alone.
    call = usage.Meter()
    Ledger(call).add(Answer("gemma4", 2.4, 1450, 20, backup=True, reason="slow", wait=0.2))
    assert dict(call.used["agent"]) == {"open_llm_rupees": pytest.approx(0.05255)}
