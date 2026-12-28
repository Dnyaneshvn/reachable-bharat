"""What the tools and the line turn into, as events."""

import json
import re
from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from conftest import Clock
from livekit.agents import Agent, ModelSettings, llm

from reachable import settings
from reachable.brief import DEMO
from reachable.call import prompt
from reachable.call.agent import ShopCaller
from reachable.call.record import CallRecord
from reachable.call.verdict import NOT_REACHED, Verdict, emit_verdict, judge, price_told, to_verdict
from reachable.places import PHALTAN
from reachable.runlog import read_events

NATIONAL = "9" + "0" * 5 + "1234"  # invented, and built here so no whole number is in the repo
SPOKEN = "नऊ शून्य शून्य शून्य शून्य शून्य एक दोन तीन चार"


def events(record: CallRecord, type_: str) -> list[dict[str, Any]]:
    skip = {"v", "run", "seq", "at", "type"}
    found = [e.model_dump() for e in record.log.events if e.type == type_]
    return [{k: v for k, v in event.items() if k not in skip} for event in found]


def connect(record: CallRecord) -> None:
    record.start()
    record.status("ringing")
    record.status("connected")


def say(record: CallRecord, speaker: str, text: str) -> None:
    if speaker == "shop":
        record.shop_turn(text, "mr-IN", final=True)
    else:
        record.agent_turn(record.new_turn(), text, "mr-IN", final=True)


def test_turns_share_an_id_until_final(record: CallRecord) -> None:
    connect(record)
    record.shop_turn("हो", "mr-IN", final=False)
    record.shop_turn("हो आहे", "mr-IN", final=True)
    record.shop_turn("तेराशे", "mr-IN", final=False)
    assert [(t["turn_id"], t["final"]) for t in events(record, "call.turn")] == [
        ("call-1-t1", False), ("call-1-t1", True), ("call-1-t2", False),
    ]  # fmt: skip


def test_interrupted_turn_is_replaced_by_what_was_heard(record: CallRecord) -> None:
    connect(record)
    turn = record.new_turn()
    record.agent_turn(turn, "बरं. किंमत किती आहे?", "mr-IN", final=True)
    record.agent_turn(turn, "बरं.", "mr-IN", final=True)
    assert record.transcript() == "Agent: बरं."


def test_found_with_a_price(record: CallRecord, clock: Clock) -> None:
    connect(record)
    say(record, "shop", "हो आहे, साडेतेराशे")
    record.record_availability(True, "4 in stock")
    record.record_price(1350)
    clock.now = 21.4
    record.end()
    emit_verdict(record, Verdict("yes", 0.97, "4 in stock"))
    assert events(record, "call.ended") == [{"call_id": "call-1", "duration_s": 21, "reached": True}]
    assert events(record, "verdict.set") == [
        {"lead_id": "lead-1", "call_id": "call-1", "has_item": "yes", "p_yes": 0.97, "price_inr": 1350,
         "note": "4 in stock"}
    ]  # fmt: skip


def test_no_price_before_the_shopkeeper_speaks(record: CallRecord) -> None:
    connect(record)
    assert record.record_price(1350).startswith("Not saved")
    assert record.price_inr is None


def test_a_price_is_dropped_when_the_verdict_is_no(record: CallRecord) -> None:
    connect(record)
    say(record, "shop", "सिंगलची आहे, तीनशे")
    record.record_price(300)
    record.end()
    emit_verdict(record, Verdict("no", 0.04))
    assert "price_inr" not in events(record, "verdict.set")[0]


def test_the_agent_never_asks_for_the_other_shops_number() -> None:
    """Both referral searches of 2026-12-27 spent a turn on it, and neither shop knew it."""
    said = prompt.instructions(DEMO)
    assert "Never ask for its phone number" in said and "ask once for its phone number" not in said


def test_referral_without_a_number_is_a_lead(record: CallRecord) -> None:
    connect(record)
    assert record.record_referral("Shinde Traders", "शिंदे ट्रेडर्स", "near the ST stand") == (
        "Saved. Don't ask for its phone number. Thank them."
    )
    record.record_referral("shinde traders")
    assert events(record, "referral.captured") == [
        {"call_id": "call-1", "from_lead_id": "lead-1", "name": "Shinde Traders",
         "place_hint": "near the ST stand"}
    ]  # fmt: skip
    (lead,) = events(record, "lead.added")
    assert (lead["source"], lead["referred_by"]) == ("referral", "lead-1")
    assert lead["shop"]["name_local"] == "शिंदे ट्रेडर्स"
    assert lead["shop"]["place"]["lat"] == 17.9912
    assert "road_km" not in lead


def test_null_is_not_a_place(record: CallRecord) -> None:
    connect(record)
    record.record_referral("Shinde Traders", place_hint="null")
    assert events(record, "referral.captured")[0].get("place_hint") is None
    assert events(record, "lead.added")[-1]["shop"]["place"]["name"] != "null"


def test_a_half_latin_local_name_is_left_out(record: CallRecord) -> None:
    record.record_referral("Shinde Traders", "शिंदी Traders")
    assert "name_local" not in events(record, "lead.added")[0]["shop"]


def test_unknown_place_falls_back_to_the_town_centre(record: CallRecord) -> None:
    record.record_referral("Shinde Traders", place_hint="next to my cousin's house")
    assert events(record, "lead.added")[0]["shop"]["place"]["lat"] == PHALTAN.lat


def test_a_number_needs_a_read_back_and_an_answer(record: CallRecord) -> None:
    connect(record)
    say(record, "shop", SPOKEN)
    assert record.record_referral("Shinde Traders", phone=NATIONAL).startswith("Not saved yet")
    say(record, "agent", "9 0 0 0 0, 0 1 2 3 4, बरोबर?")
    assert record.record_referral("Shinde Traders", phone=NATIONAL).startswith("Not saved yet")
    assert events(record, "referral.captured") == []
    say(record, "shop", "हो बरोबर")
    assert record.record_referral("Shinde Traders", phone=NATIONAL).startswith("Saved")
    assert events(record, "referral.captured")[0]["phone_masked"] == "+91 90••• ••234"
    assert NATIONAL not in re.sub(r"\D", "", record.log.path.read_text().split('"type":"referral')[1])


def test_an_incomplete_number_is_asked_for_again(record: CallRecord) -> None:
    connect(record)
    assert "9 digits" in record.record_referral("Shinde Traders", phone=NATIONAL[:9])
    assert "Don't ask again" in record.record_referral("Shinde Traders", phone=NATIONAL[:9])


def test_the_agent_can_say_how_many_digits(record: CallRecord) -> None:
    connect(record)
    say(record, "shop", "घ्या 90000")
    say(record, "agent", "नंबर 10 आकड्यांचा असतो.")
    assert events(record, "call.turn")[-1]["text"] == "नंबर 10 आकड्यांचा असतो."


def test_an_unconfirmed_number_is_dropped_but_the_shop_is_kept(record: CallRecord) -> None:
    connect(record)
    say(record, "shop", SPOKEN)
    record.record_referral("Shinde Traders", phone=NATIONAL)
    record.end()
    assert "phone_masked" not in events(record, "referral.captured")[0]


def test_a_late_number_updates_the_same_lead(record: CallRecord) -> None:
    connect(record)
    record.record_referral("Shinde Traders")
    say(record, "agent", f"{NATIONAL}, बरोबर?")
    say(record, "shop", "हो")
    record.record_referral("Shinde Traders", phone=NATIONAL)
    assert [(lead["lead_id"], "phone_masked" in lead["shop"]) for lead in events(record, "lead.added")] == [
        ("lead-1-r1", False), ("lead-1-r1", True),
    ]  # fmt: skip
    assert len(events(record, "referral.captured")) == 1


def test_no_number_reaches_the_log(record: CallRecord) -> None:
    connect(record)
    for text in (SPOKEN, NATIONAL, "90000 01234"):
        say(record, "shop", text)
        say(record, "agent", text)
    record.record_availability(False, f"call {NATIONAL}")
    record.end()
    emit_verdict(record, NOT_REACHED)
    for event in record.log.events:
        text = f"{getattr(event, 'text', '')}{getattr(event, 'note', '')}"
        assert "शून्य" not in text and not re.search(r"\d[\s\d]{5,}", text)


async def test_nobody_answers(record: CallRecord) -> None:
    record.start()
    record.status("ringing")
    record.status("no_answer")
    record.end()

    def no_network(_: httpx.Request) -> httpx.Response:
        raise AssertionError("Prism should not be asked about a call nobody answered")

    async with httpx.AsyncClient(transport=httpx.MockTransport(no_network)) as client:
        emit_verdict(record, await judge(record, DEMO.item, client))
    assert events(record, "call.ended") == [{"call_id": "call-1", "duration_s": 0, "reached": False}]
    assert events(record, "verdict.set") == [
        {"lead_id": "lead-1", "call_id": "call-1", "has_item": "unknown", "p_yes": None}
    ]


async def test_asking_if_they_are_there_leaves_time_to_answer() -> None:
    async def say(_: str) -> None: ...

    session = SimpleNamespace(say=say, agent_state="listening", user_state="listening")
    caller = SimpleNamespace(session=session, shop_lang=SimpleNamespace(current="mr-IN"), _last_sound=0.0)
    assert ShopCaller.quiet_for(caller) > settings.SILENCE_SECONDS
    await ShopCaller.ask_if_there(caller)
    assert ShopCaller.quiet_for(caller) < 1


async def test_picked_up_but_silent_is_not_reached(record: CallRecord) -> None:
    connect(record)
    say(record, "agent", "तुमच्याकडे मच्छरदाणी आहे का?")
    record.end()
    async with httpx.AsyncClient() as client:
        assert await judge(record, DEMO.item, client) == NOT_REACHED


async def test_prism_gets_the_masked_transcript(record: CallRecord) -> None:
    connect(record)
    say(record, "shop", f"नाही, शिंदेंना विचारा, {NATIONAL}")
    asked: list[str] = []

    def prism(request: httpx.Request) -> httpx.Response:
        asked.append(request.content.decode())
        nouls = {"has_item": 0.031, "says_yes": 0.02, "says_no": 0.97}
        return httpx.Response(200, json={"answers": {name: {"noul": p} for name, p in nouls.items()}})

    async with httpx.AsyncClient(transport=httpx.MockTransport(prism)) as client:
        assert await judge(record, DEMO.item, client) == Verdict("no", 0.031)
    assert '"sarvam-prism"' in asked[0] and NATIONAL not in asked[0]


@pytest.mark.parametrize(("sure", "price"), [(0.92, 5200), (0.3, None)])
async def test_a_price_the_agent_forgot_to_record(record: CallRecord, sure: float, price: int | None) -> None:
    connect(record)
    say(record, "shop", "72 इंचाची गादी आहे, ₹5,200.")
    say(record, "agent", "मी किंमत नोंदवली आहे.")

    def prism(request: httpx.Request) -> httpx.Response:
        asked = json.loads(request.content)["questions"]
        assert set(asked) == {"p72", "p5200"}  # only what somebody said
        answers = {"p72": {"noul": 0.02}, "p5200": {"noul": sure}}
        return httpx.Response(200, json={"answers": answers})

    async with httpx.AsyncClient(transport=httpx.MockTransport(prism)) as client:
        assert await price_told(record, "गादी", client) == price


async def test_no_price_told_and_prism_down(record: CallRecord) -> None:
    connect(record)
    down = httpx.MockTransport(lambda _: httpx.Response(503))
    async with httpx.AsyncClient(transport=down) as client:
        say(record, "shop", "हो, 2 आहेत.")
        assert await price_told(record, "गादी", client) is None  # nothing to ask
        say(record, "shop", "350 रुपये.")
        assert await price_told(record, "गादी", client) is None


@pytest.mark.parametrize(("said", "kept"), [(0.9, "4 in stock"), (0.2, None)])
async def test_a_note_nobody_said_is_dropped(record: CallRecord, said: float, kept: str | None) -> None:
    connect(record)
    say(record, "shop", "हो आहे")
    record.record_availability(True, "4 in stock")
    nouls = {"has_item": 0.9, "says_yes": 0.96, "says_no": 0.02, "note_is_true": said}
    answer = {"answers": {name: {"noul": noul} for name, noul in nouls.items()}}
    prism = httpx.MockTransport(lambda _: httpx.Response(200, json=answer))
    async with httpx.AsyncClient(transport=prism) as client:
        assert await judge(record, DEMO.item, client) == Verdict("yes", 0.9, kept)


@pytest.mark.parametrize(
    ("has", "yes", "no", "expected"),
    [
        (0.97, 0.96, 0.02, Verdict("yes", 0.97)),
        (0.03, 0.02, 0.97, Verdict("no", 0.03)),
        (0.2, 0.05, 0.96, Verdict("no", 0.2)),  # "only a 500 watt one"
        # What Prism said on 2026-12-26 to answers that aren't any. Each used to be a no, or a yes.
        (0.07, 0.03, 0.41, Verdict("unknown", None)),  # "I'm not a real person, I'm a computer"
        (0.14, 0.05, 0.11, Verdict("unknown", None)),  # "no, I have no time now"
        (0.16, 0.04, 0.04, Verdict("unknown", None)),  # "no no, wrong number"
        (0.78, 0.06, 0.03, Verdict("unknown", None)),  # "wait, I'll have a look"
    ],
)
def test_verdicts(has: float, yes: float, no: float, expected: Verdict) -> None:
    assert to_verdict(has, yes, no) == expected


@pytest.mark.parametrize("lang", ["mr-IN", "hi-IN", "en-IN", "ta-IN"])
def test_first_sentence_says_it_is_an_ai(lang: Any) -> None:  # noqa: ANN401
    first = prompt.disclosure(lang)
    assert "AI" in first
    assert not re.search(r"[.?!।]\s", first)


def test_the_log_reads_back_and_skips_a_half_written_line(record: CallRecord) -> None:
    connect(record)
    with record.log.path.open("a") as file:
        file.write('{"v":1,"run":"run_te')
    assert read_events(record.log.path) == record.log.events
    assert [e.seq for e in record.log.events] == [1, 2, 3, 4]


def test_the_worker_is_full_when_it_has_enough_calls_and_not_when_it_is_busy() -> None:
    from reachable.call import worker

    def load(jobs: int) -> float:
        return worker.fullness(SimpleNamespace(active_jobs=[None] * jobs))

    assert load(0) == 0 and load(settings.RUNS_AT_ONCE - 1) < 0.99 <= load(settings.RUNS_AT_ONCE)


ASKED = {
    "mr-IN": ["मी कोण बोलतंय ते आधी सांगा.", "कोण बोलतंय?", "तुम्ही कोण?", "हो आहे, पण कोण बोलताय?"],
    "hi-IN": ["कौन बोल रहा है?", "आप कौन?", "कहाँ से बोल रहे हो?"],
    "en-IN": ["Who is this?", "Who's calling?", "Kon boltay?"],
    "ta-IN": ["யாரு பேசுறீங்க?", "நீங்க யாரு?"],
    "te-IN": ["ఎవరు మాట్లాడుతున్నారు?", "మీరు ఎవరు?"],
    "kn-IN": ["ಯಾರು ಮಾತಾಡ್ತಿರೋದು?", "ನೀವು ಯಾರು?"],
    "bn-IN": ["কে বলছেন?", "আপনি কে?"],
    "gu-IN": ["કોણ બોલે છે?", "તમે કોણ?"],
}  # fmt: skip


@pytest.mark.parametrize("lang", ASKED)
def test_asked_who_is_calling(lang: Any) -> None:  # noqa: ANN401
    assert all(prompt.asks_who(text) for text in ASKED[lang])
    assert "AI" in prompt.who(lang) and len(prompt.who(lang)) < 100
    assert not prompt.asks_who(prompt.ask(lang, "drill"))


@pytest.mark.parametrize(
    "text",
    ["हो, आहे.", "कोणती पाहिजे?", "तुम्ही कोणता साईज म्हणताय?", "आप कौन सा चाहते हैं?", "Which one do you want?",
     "कोणाकडे मिळेल माहीत नाही.", "আপনি কেমন চান?"],
)  # fmt: skip
def test_not_asked_who_is_calling(text: str) -> None:
    assert not prompt.asks_who(text)


async def reply(
    monkeypatch: pytest.MonkeyPatch, record: CallRecord, heard: str, *written: str
) -> tuple[str, str]:
    """What the agent says to `heard` when 105B writes `written`, and the instructions 105B was given."""
    given: list[llm.ChatContext] = []

    async def model(_: object, chat_ctx: llm.ChatContext, *__: object) -> AsyncIterator[llm.ChatChunk]:
        given.append(chat_ctx)
        for text in written:
            yield llm.ChatChunk(id="1", delta=llm.ChoiceDelta(role="assistant", content=text))

    monkeypatch.setattr(Agent.default, "llm_node", model)
    caller = ShopCaller(record, DEMO)
    context = llm.ChatContext.empty()
    context.add_message(role="system", content="Rules.")
    context.add_message(role="user", content=heard)
    said = [part async for part in caller.llm_node(context, [], ModelSettings())]
    assert context.items[0].text_content == "Rules."  # the note is for this reply only
    return "".join(p for p in said if isinstance(p, str)).strip(), given[0].items[0].text_content or ""


async def test_asked_who_is_calling_it_says_so_and_asks_again(
    monkeypatch: pytest.MonkeyPatch, record: CallRecord
) -> None:
    who, ask = prompt.who("mr-IN"), prompt.ask("mr-IN", DEMO.item)
    connect(record)
    say(record, "shop", "मी कोण बोलतंय ते आधी सांगा.")
    said, told = await reply(monkeypatch, record, "मी कोण बोलतंय ते आधी सांगा.", "तुमच्याकडे ", "मच्छरदाणी आहे का?")
    assert said == f"{who} तुमच्याकडे मच्छरदाणी आहे का?" and "already answered" in told
    # 105B says it again, forgets the question, or says nothing.
    assert (await reply(monkeypatch, record, "Kon boltay?", f"{who} {ask}"))[0] == f"{who} {ask}"
    assert (await reply(monkeypatch, record, "कोण बोलतंय?", "ठीक आहे."))[0] == f"{who} ठीक आहे. {ask}"
    assert (await reply(monkeypatch, record, "कोण बोलतंय?"))[0] == f"{who} {ask}"
    # They have it, and ask who is calling: the question isn't asked twice.
    record.record_availability(True)
    assert (await reply(monkeypatch, record, "कोण बोलतंय?", "किंमत सांगाल."))[0] == f"{who} किंमत सांगाल."


async def test_the_agent_reads_back_the_price_they_said(
    monkeypatch: pytest.MonkeyPatch, record: CallRecord
) -> None:
    connect(record)
    say(record, "shop", "₹4200")
    said, told = await reply(monkeypatch, record, "₹4200", "चौवीसशे वीस ", "रुपये?")
    assert said == "₹4200, बरोबर ना?" and told == "Rules."
    assert (await reply(monkeypatch, record, "₹4200", "₹4200, बरोबर?"))[0] == "₹4200, बरोबर?"
