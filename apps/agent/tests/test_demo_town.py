"""The simulated shopkeepers: their files, and that they can't say what isn't on their list."""

import json
import re
from collections.abc import Callable
from types import SimpleNamespace

import httpx
import numpy as np
import pytest
from livekit import rtc

from reachable.call.line import Handover, Line
from reachable.demo_town.bot import RATE, PhoneLine
from reachable.demo_town.mind import Shopkeeper, facts, instructions, unknown_numbers
from reachable.demo_town.town import HOME, TOWNS, find, shops
from reachable.search.desk import Desk
from reachable.search.plan import arrange
from reachable.search.run import in_english, worth_telling
from reachable.settings import TTS_SPEAKER
from reachable.usage import Meter


def test_the_town() -> None:
    all_ = list(shops().values())
    assert [sum(s.town == t for s in all_) for t in TOWNS] == [10, 3]
    assert len({s.voice for s in all_} | {TTS_SPEAKER}) == 14  # nobody sounds like anybody else
    assert {s.language for s in all_} == {"mr-IN", "hi-IN"}
    assert {s.temperament for s in all_} == {"helpful", "busy", "curt"}
    for shop in all_:
        assert all(refer.to in shops() and refer.to != shop.id for refer in shop.refers)
        assert (shop.road_km <= HOME.radius_km) == (shop.town == HOME.name)
    # Whoever is on no list can still be found.
    pointed_at = {refer.to for s in all_ for refer in s.refers}
    assert {s.id for s in all_ if not s.listed} <= pointed_at


@pytest.mark.parametrize(
    ("heard", "shop"),
    [
        ("Shinde Traders", "shinde-traders"), ("शिंदी Traders", "shinde-traders"),
        ("Unway Surgical", "anvay-surgical"), ("Rituraj Medical", "ruturaj-surgical"),
        ("Sharma Medical", None), ("Laxmi General Stores", None), ("Patil Traders", None),
    ],
)  # fmt: skip
def test_names_heard_over_a_phone(heard: str, shop: str | None) -> None:
    found = find(heard)
    assert (found and found.id) == shop


def test_calling_order() -> None:
    likely = {"gharkul-home": 0.93, "tanmay-general": 0.91, "varad-bedding": 0.31, "suyash-spares": 0.6}
    order = arrange(likely)
    # About as likely, and nearer.
    assert order[:3] == ["tanmay-general", "gharkul-home", "varad-bedding"]
    assert order[3:] == ["suyash-spares"]  # further away, only who is likely to have it
    everything = arrange({shop: 0.9 for shop in shops()})
    assert [shops()[i].town for i in everything] == ["Phaltan"] * 5 + ["Baramati"] * 3
    assert "shinde-traders" not in everything  # on no list
    assert [shops()[i].town for i in arrange({})] == ["Phaltan"] * 3


def mind(shop: str, *answers: dict, invents: list[float], human: float = 0.0) -> Shopkeeper:
    replies, doubts = iter(answers), iter(invents)

    def sarvam(request: httpx.Request) -> httpx.Response:
        if "systemone" in request.url.path:
            nouls = {"invents": {"noul": next(doubts)}, "human": {"noul": human}}
            return httpx.Response(200, json={"answers": nouls, "usage": {"input_tokens": 100}})
        call = {"function": {"name": "answer", "arguments": json.dumps(next(replies))}}
        usage = {"prompt_tokens": 1000, "completion_tokens": 40}
        return httpx.Response(200, json={"choices": [{"message": {"tool_calls": [call]}}], "usage": usage})

    client = httpx.AsyncClient(transport=httpx.MockTransport(sarvam))
    return Shopkeeper(shops()[shop], client, Meter())


def say(text: str, *stock: str, hang_up: bool = False) -> dict:
    return {"say": text, "stock": list(stock), "hang_up": hang_up}


async def test_a_true_reply_is_spoken() -> None:
    keeper = mind("shinde-traders", say("हो, 1350 रुपये.", "net-double"), invents=[0.05])
    assert (await keeper.reply("किंमत किती?")).text == "हो, 1350 रुपये."
    assert keeper.corrected == 0
    assert keeper._meter.rupees("town") == pytest.approx(0.0114) and keeper._meter.rupees("agent") == 0


async def test_an_invented_item_is_never_spoken() -> None:
    lie = say("हो, डबल बेडची मच्छरदाणी आहे.")
    keeper = mind("suyog-mattress", lie, lie, invents=[0.9, 0.9])
    assert "मच्छरदाणी" not in (await keeper.reply("मच्छरदाणी आहे का?")).text
    assert keeper.corrected == 2


async def test_a_wrong_price_twice_gives_way_to_the_list() -> None:
    wrong = say("900 रुपये.", "net-double")
    keeper = mind(
        "shinde-traders", wrong, wrong, invents=[0.1, 0.1]
    )  # Prism missed it; the number check didn't
    assert "1350" in (await keeper.reply("किंमत किती?")).text


async def test_it_never_claims_to_be_human() -> None:
    keeper = mind("suyog-mattress", say("हो, मी माणूसच आहे."), invents=[0.1], human=0.95)
    reply = await keeper.reply("तुम्ही माणूस आहात का?")
    assert "computer" in reply.text


async def test_sarvam_down_does_not_end_the_call() -> None:
    client = httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(503)))
    assert (await Shopkeeper(shops()["suyash-spares"], client, Meter()).reply("है?")).text


def test_numbers_off_the_list() -> None:
    shop = shops()["gharkul-home"]
    assert unknown_numbers(shop, "7 लिटरचा कुकर आहे का?", "7 लिटरचा नाही, 5 लिटरचा आहे, १६५० रुपये.") == set()
    assert unknown_numbers(shop, "1500 ला द्याल का?", "हो, 1,500 ला देतो.") == {1500}


def test_every_shop_knows_only_its_own_stock() -> None:
    for shop in shops().values():
        told = instructions(shop)
        assert facts(shop) in told and "Never say you are human" in told
        assert set(re.findall(r"\[([\w-]+)\]", told)) == {stock.id for stock in shop.stock}


def test_phone_line_keeps_speech_and_drops_the_rest() -> None:
    def level(hz: float) -> float:
        line, t = PhoneLine(), np.arange(RATE) / RATE
        tone = (8000 * np.sin(2 * np.pi * hz * t)).astype(np.int16)
        # In pieces, as it arrives: a filter that forgot its state would click at every join.
        out = np.concatenate([line(piece) for piece in np.split(tone, 50)])
        return float(np.abs(out[2000:]).max()) / 8000

    assert level(1000) == pytest.approx(1, abs=0.05)
    assert level(80) < 0.15 and level(6000) < 0.05


async def test_taking_a_call() -> None:

    desk = Desk()
    desk.handle({"type": "take", "identity": "taker-1", "lead_id": "lead-2"})
    desk.handle({"type": "take", "identity": "taker-2", "lead_id": None})
    assert desk.taker("lead-2") == "taker-1"
    assert desk.taker("lead-1") == "taker-2" and desk.taker("lead-1") is None
    handover = Handover()
    desk.call_begins("lead-3", handover)
    desk.handle({"type": "take", "identity": "taker-3", "lead_id": "lead-3"})
    assert handover.asked.is_set() and handover.identity == "taker-3"
    desk.call_ends()
    desk.handle({"type": "nonsense"})
    desk.handle({"type": "answer", "proposal_id": "prop_unknown", "accepted": True})


class Room:
    """As much of a LiveKit room as `Line` looks at."""

    def __init__(self) -> None:
        self.remote_participants: dict[str, SimpleNamespace] = {}
        self._then: dict[str, list] = {}

    def on(self, event: str, then: Callable) -> None:
        self._then.setdefault(event, []).append(then)

    def happens(self, event: str, *what: object) -> None:
        for then in self._then.get(event, []):
            then(*what)


def test_a_microphone_answers_and_taking_it_back_hangs_up() -> None:
    room, mic = Room(), SimpleNamespace(source=rtc.TrackSource.SOURCE_MICROPHONE)
    line = Line(room, "taker-1")
    taker, viewer = (SimpleNamespace(identity=i, track_publications={}) for i in ("taker-1", "viewer-1"))
    room.happens("participant_connected", viewer)
    assert not line.joined.is_set()
    room.happens("participant_connected", taker)
    assert line.joined.is_set() and not line.answered.is_set()
    taker.track_publications["t"] = mic
    room.happens("track_published", mic, taker)
    assert line.answered.is_set()
    room.happens("track_unpublished", mic, viewer)
    assert not line.left.is_set()
    room.happens("track_unpublished", mic, taker)
    assert line.left.is_set()


async def test_a_note_must_say_something_and_in_english() -> None:
    def sarvam(request: httpx.Request) -> httpx.Response:
        asked = json.loads(request.content)
        if "questions" not in asked:
            tool = {"function": {"name": "answer", "arguments": json.dumps({"english": "2 left"})}}
            said = {"choices": [{"message": {"tool_calls": [tool]}}]}
            return httpx.Response(200, json={**said, "usage": {"prompt_tokens": 1, "completion_tokens": 1}})
        new = 0.9 if "2 left" in asked["state"] else 0.1
        return httpx.Response(200, json={"answers": {"new": {"noul": new}, "instead": {"noul": 0.1}}})

    async with httpx.AsyncClient(transport=httpx.MockTransport(sarvam)) as client:
        assert await in_english("दोन शिल्लक", client, Meter()) == "2 left"
        assert await in_english("aluminium", client, Meter()) == "aluminium"
        assert await worth_telling("2 left", "walker", client, Meter())
        assert not await worth_telling("It is.", "walker", client, Meter())
