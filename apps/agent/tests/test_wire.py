"""Token Factory's backup and language detection, wired into the call (backend-15). No network: 105B, the
backup and Sarvam's language identification are fakes here."""

from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any

import pytest
from livekit.agents import Agent, APIError, ModelSettings, llm
from pydantic import ValidationError

from reachable import langdetect, tokenfactory
from reachable.brief import DEMO
from reachable.call.agent import ShopCaller, Utterance
from reachable.call.record import CallRecord
from reachable.events import event_adapter
from reachable.runlog import RunLog


def chunk(text: str) -> llm.ChatChunk:
    return llm.ChatChunk(id="1", delta=llm.ChoiceDelta(role="assistant", content=text))


class FakeBackup:
    """Token Factory's model, as `Backup._backup_llm` gives it."""

    def __init__(self, *said: str) -> None:
        self.said, self.asked = said, 0

    def chat(self, **_: object) -> AsyncIterator[llm.ChatChunk]:
        self.asked += 1

        async def stream() -> AsyncIterator[llm.ChatChunk]:
            for text in self.said:
                yield chunk(text)

        return stream()


def turns(record: CallRecord) -> list[dict[str, Any]]:
    return [e.model_dump(exclude_none=True) for e in record.log.events if e.type == "call.turn"]


async def answer(
    monkeypatch: pytest.MonkeyPatch,
    caller: ShopCaller,
    heard: str,
    primary: Any,  # noqa: ANN401
) -> tuple[str, str]:
    """What the agent says to `heard`, and the instructions the model was given."""
    given: list[str] = []

    async def model(_: object, chat_ctx: llm.ChatContext, *__: object) -> AsyncIterator[llm.ChatChunk]:
        given.append(chat_ctx.items[0].text_content or "")
        async for part in primary():
            yield part

    monkeypatch.setattr(Agent.default, "llm_node", model)
    context = llm.ChatContext.empty()
    context.add_message(role="system", content="Rules.")
    context.add_message(role="user", content=heard)
    said = [part async for part in caller.llm_node(context, [], ModelSettings())]
    return "".join(p for p in said if isinstance(p, str)).strip(), given[0]


async def failing() -> AsyncIterator[llm.ChatChunk]:
    raise APIError("105B refused")
    yield chunk("")  # an async generator


@pytest.fixture
def caller(record: CallRecord, monkeypatch: pytest.MonkeyPatch) -> ShopCaller:
    monkeypatch.delenv("REACHABLE_LLM_BACKUP", raising=False)
    record.start()
    record.status("connected")
    return ShopCaller(record, DEMO)


# --- the backup -----------------------------------------------------------------------------------------


async def test_when_105b_fails_the_backup_answers_and_the_next_turn_says_so(
    monkeypatch: pytest.MonkeyPatch, caller: ShopCaller
) -> None:
    backup = FakeBackup("ठीक आहे. ", "धन्यवाद.")
    monkeypatch.setattr(caller._backup, "_backup_llm", lambda: backup)
    said, _ = await answer(monkeypatch, caller, "नाही.", failing)
    assert said == "ठीक आहे. धन्यवाद." and backup.asked == 1
    switched = caller._switched
    assert switched and (switched["model"], switched["reason"]) == (tokenfactory.BACKUP_LLM, "error")
    assert caller.ledger.report()[tokenfactory.BACKUP_LLM]["backup"] == 1

    # The reply is spoken as the next agent turn, and its event names the backup.
    utterance = Utterance(caller.record.new_turn(), "mr-IN", ["ठीक आहे."], shown=True, backup=caller._switched)
    caller._show(utterance)
    [turn] = [t for t in turns(caller.record) if t["speaker"] == "agent"]
    assert turn["backup"] == {
        "model": tokenfactory.BACKUP_LLM,
        "reason": "error",
        "wait_s": switched["wait_s"],
    }


async def test_a_switch_during_a_turn_already_shown_marks_that_turn(caller: ShopCaller) -> None:
    caller._utterance = Utterance(caller.record.new_turn(), "mr-IN", ["नमस्कार."], shown=True)
    caller._on_switch("gemma4", "slow", 0.31)
    assert turns(caller.record)[-1]["backup"] == {"model": "gemma4", "reason": "slow", "wait_s": 0.31}
    assert caller._switched is None  # not again on the next turn


async def test_105b_answering_is_left_alone_and_writes_no_backup(
    monkeypatch: pytest.MonkeyPatch, caller: ShopCaller
) -> None:
    backup = FakeBackup("never")
    monkeypatch.setattr(caller._backup, "_backup_llm", lambda: backup)

    async def fine() -> AsyncIterator[llm.ChatChunk]:
        yield chunk("किंमत किती?")

    assert (await answer(monkeypatch, caller, "हो, आहे.", fine))[0] == "किंमत किती?"
    assert backup.asked == 0 and caller._switched is None
    assert caller.ledger.report() == {"sarvam-105b-conversations": {
        "replies": 1, "backup": 0, "llm_in": 0, "llm_out": 0, "rupees": 0.0}}  # fmt: skip


async def test_with_the_backup_switched_off_a_105b_failure_is_not_hidden(
    monkeypatch: pytest.MonkeyPatch, caller: ShopCaller
) -> None:
    monkeypatch.setenv("REACHABLE_LLM_BACKUP", "off")
    backup = FakeBackup("never")
    monkeypatch.setattr(caller._backup, "_backup_llm", lambda: backup)
    with pytest.raises(APIError):
        await answer(monkeypatch, caller, "नाही.", failing)
    assert backup.asked == 0


@pytest.mark.parametrize(("typed", "on"), [(None, True), ("on", True), ("ON ", True), ("off", False),
                                           (" Off", False), ("anything", True)])  # fmt: skip
def test_the_backup_is_on_unless_switched_off(
    monkeypatch: pytest.MonkeyPatch, typed: str | None, on: bool
) -> None:
    if typed is None:
        monkeypatch.delenv("REACHABLE_LLM_BACKUP", raising=False)
    else:
        monkeypatch.setenv("REACHABLE_LLM_BACKUP", typed)
    assert tokenfactory.backup_on() is on


def test_a_jobs_ledger_is_shared_by_its_calls(record: CallRecord) -> None:
    ledger = tokenfactory.Ledger()
    token = tokenfactory.LEDGER.set(ledger)
    try:
        assert ShopCaller(record, DEMO).ledger is ledger
    finally:
        tokenfactory.LEDGER.reset(token)
    assert ShopCaller(record, DEMO).ledger is not ledger


def test_the_backup_field_is_checked() -> None:
    turn = {"v": 1, "run": "run_x", "seq": 1, "at": "2026-12-28T10:00:00Z", "type": "call.turn",
            "call_id": "call-1", "turn_id": "call-1-t2", "speaker": "agent", "text": "हो.", "lang": "mr-IN",
            "final": True}  # fmt: skip
    assert event_adapter.validate_python(turn).backup is None
    with_backup = {**turn, "backup": {"model": "gemma4", "reason": "slow", "wait_s": 0.4}}
    assert event_adapter.validate_python(with_backup).backup.reason == "slow"
    with pytest.raises(ValidationError):
        event_adapter.validate_python(
            {**turn, "backup": {"model": "gemma4", "reason": "tired", "wait_s": 0.4}}
        )


# --- the shop's language --------------------------------------------------------------------------------


def heard(caller: ShopCaller, text: str) -> None:
    # Saaras's label is ignored: on 25 Dec it called short Marathi English.
    caller._on_heard(SimpleNamespace(transcript=text, is_final=True, language="en-IN"))


async def test_a_shop_answering_in_hindi_gets_its_next_reply_in_hindi(
    monkeypatch: pytest.MonkeyPatch, caller: ShopCaller
) -> None:
    heard(caller, "नहीं है जी, हमारे पास नहीं मिलेगा.")
    assert turns(caller.record)[-1]["lang"] == "hi-IN"

    async def fine() -> AsyncIterator[llm.ChatChunk]:
        yield chunk("ठीक है.")

    _, told = await answer(monkeypatch, caller, "नहीं है जी.", fine)
    assert told == "Rules." + langdetect.note("hi-IN", "mr-IN") and "speaking Hindi, not Marathi" in told
    # Our own Marathi line is still tagged Marathi for the voice, whatever the shop speaks (the Navpaya bug).
    assert langdetect.tag("ठीक आहे, समजलं. तुम्हाला दुसरी कोणती दुकान माहिती आहे का?", "hi-IN") == "mr-IN"


async def test_the_same_language_adds_no_note(monkeypatch: pytest.MonkeyPatch, caller: ShopCaller) -> None:
    heard(caller, "नाही, आमच्याकडे नाहीये.")

    async def fine() -> AsyncIterator[llm.ChatChunk]:
        yield chunk("बरं.")

    assert (await answer(monkeypatch, caller, "नाही.", fine))[1] == "Rules."


async def test_when_the_words_dont_decide_sarvam_does_and_the_turn_is_corrected(
    monkeypatch: pytest.MonkeyPatch, caller: ShopCaller
) -> None:
    asked: list[str] = []

    async def identify(_: object, text: str, **__: object) -> langdetect.Identified:
        asked.append(text)
        return langdetect.Identified("hi-IN", "Deva", 0.6)

    monkeypatch.setattr(langdetect, "identify", identify)
    heard(caller, "दुकान ठीक")  # words both languages use
    assert turns(caller.record)[-1]["lang"] == "mr-IN"  # the call's language, for now
    assert await caller.shop_lang.settled(wait=1) == "hi-IN"
    first, again = turns(caller.record)[-2:]
    assert asked == ["दुकान ठीक"] and again == {
        **first,
        "seq": again["seq"],
        "at": again["at"],
        "lang": "hi-IN",
    }


# --- the log --------------------------------------------------------------------------------------------


def test_a_restated_turn_is_not_masked_again_nor_a_new_turn() -> None:
    log = RunLog("run_x", None)
    told: list[str] = []
    log.on_turn = lambda turn: told.append(turn.turn_id)
    turn = log.emit("call.turn", call_id="c", turn_id="c-t1", speaker="shop", text="नंबर 90000 01234 आहे",
                    lang="mr-IN", final=True)  # fmt: skip
    log.restate("c-t1", lang="hi-IN")
    log.restate("c-t1", lang="hi-IN")  # nothing new
    assert [e.lang for e in log.events] == ["mr-IN", "hi-IN"] and told == ["c-t1"]
    assert log.events[-1].text == turn.text
    log.gloss(turn, "The number is 90000 01234")  # an English line for the turn as first said
    glossed = log.events[-1]
    assert (glossed.lang, glossed.text) == ("hi-IN", turn.text)  # the correction stays
    assert glossed.gloss_en and "01234" not in glossed.gloss_en
