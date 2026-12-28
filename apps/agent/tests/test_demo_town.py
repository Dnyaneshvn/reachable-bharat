"""The simulated shopkeepers: their files, and that they can't say what isn't on their list."""

import json
import re
from collections.abc import Callable
from types import SimpleNamespace

import httpx
import numpy as np
import pytest
from livekit import rtc

from reachable.call import prompt
from reachable.call.line import Handover, Line
from reachable.demo_town.bot import RATE, PhoneLine
from reachable.demo_town.mind import (
    Shopkeeper,
    _goods,
    facts,
    instructions,
    off_item,
    out_of_character,
    unknown_numbers,
)
from reachable.demo_town.town import TOWNS, find, shops
from reachable.search.desk import Desk
from reachable.search.plan import arrange
from reachable.search.run import in_english, only_a_price, worth_telling
from reachable.spoken import NAME, SPOKEN, speaker
from reachable.usage import Meter


def test_the_town() -> None:
    all_ = list(shops().values())
    assert [sum(s.town == t for s in all_) for t in TOWNS] == [15, 20, 3]
    for start in TOWNS:  # nobody in one search sounds like anybody else
        voices = [s.voice for s in all_ if start in s.road_km]
        assert len({*voices} | {speaker(lang) for lang in SPOKEN}) == len(voices) + 6
    # Not Malayalam, Punjabi or Odia: those are only round a place in their states (backend-13).
    assert {s.language for s in all_} == {*SPOKEN} - {"en-IN", "ml-IN", "pa-IN", "od-IN"}
    assert {s.temperament for s in all_} == {"helpful", "busy", "curt"}
    for shop in all_:
        assert all(refer.to in shops() and refer.to != shop.id for refer in shop.refers)
        assert shop.town in shop.road_km
        for name, km in shop.road_km.items():
            near = shop.town == name and shop.area in (None, "Narhe", "Dhayari", "Sinhgad Road")
            assert (km <= TOWNS[name].radius_km) == near, shop.id
            assert find(shop.name, town=name) == find(shop.name_local, town=name) == shop
        for refer in shop.refers:
            assert shops()[refer.to].road_km.keys() == shop.road_km.keys()  # nobody sends you to another city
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
    from_there = arrange({shop: 0.9 for shop in shops()}, town="Baramati")
    assert [shops()[i].town for i in from_there] == ["Baramati"] * 3 + ["Phaltan"] * 3
    assert from_there[0] == "anvay-surgical"  # 300 m from the middle of Baramati
    assert [shops()[i].town for i in arrange({})] == ["Phaltan"] * 3


def test_the_order_in_pune() -> None:
    everything = [shops()[i] for i in arrange({shop: 0.9 for shop in shops()}, town="Pune")]
    zones = [s.zone for s in everything]
    assert zones[5:] == ["Katraj"] * 3 + ["Bibwewadi"] * 3 + ["Market Yard"] * 2
    assert not {"Katraj", "Bibwewadi", "Market Yard"} & {*zones[:5]}
    assert "Ranvata Hardware" not in {s.name for s in everything}  # on no list
    assert "Suryavela Household" not in {s.name for s in everything}  # speaks Gujarati: only if sent there
    assert find("Shinde Traders", town="Pune") is None and find("Bhakkam Hardware") is None


def mind(
    shop: str, *answers: dict, invents: list[float], machine: float = 0.0, asked: list[str] | None = None
) -> Shopkeeper:
    """A shopkeeper whose 105B writes `answers` in turn, and whose Prism doubts them by `invents`. `asked`
    collects the instructions each answer was written with."""
    replies, doubts = iter(answers), iter(invents)

    def sarvam(request: httpx.Request) -> httpx.Response:
        if "systemone" in request.url.path:
            nouls = {"invents": {"noul": next(doubts)}, "machine": {"noul": machine}}
            return httpx.Response(200, json={"answers": nouls, "usage": {"input_tokens": 100}})
        if asked is not None:
            asked.append(json.loads(request.content)["messages"][0]["content"])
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


# The shopkeeper is a person who runs the shop, and speaks the shop's language (backend: codex-01, part 1).
COMPUTER_27_DEC = "नमस्ते, मैं एक computer हूँ। हमारे पास drill machine नहीं है।"  # a Marathi search, in Hindi


@pytest.mark.parametrize(("shop", "said", "broke"), [
    ("dongarmatha-hardware", COMPUTER_27_DEC, "machine"),
    ("dongarmatha-hardware", "नमस्ते, मैं दुकानदार हूँ। हमारे पास drill machine नहीं है।", "language"),
    ("dongarmatha-hardware", "नाही, मी संगणक आहे.", "machine"),
    ("dongarmatha-hardware", "Yes, we have it. 2650 rupees.", "language"),
    ("dongarmatha-hardware", "हो, 750 watt ची ड्रिल मशीन आहे. 2650 रुपये.", None),  # "मशीन" is the item
    ("dongarmatha-hardware", "अच्छा, AI बोलताय? हो, आहे.", None),  # about the caller: Prism reads it
    ("dongarmatha-hardware", "₹2650.", None),
])  # fmt: skip
def test_a_reply_out_of_character_or_language_is_caught(shop: str, said: str, broke: str | None) -> None:
    assert out_of_character(shops()[shop], said) == broke


def test_each_shop_keeps_its_own_language() -> None:
    by_lang = {s.language: s for s in shops().values()}
    assert out_of_character(by_lang["hi-IN"], "हाँ जी, टाइल कटर है। 3100 रुपये का है।") is None
    assert out_of_character(by_lang["mr-IN"], "हाँ जी, टाइल कटर है। 3100 रुपये का है।") == "language"
    for lang, other in (("ta-IN", "हाँ जी, है।"), ("gu-IN", "ஆமா, இருக்கு.")):
        if lang in by_lang:
            assert out_of_character(by_lang[lang], other) == "language"


async def test_the_27_dec_line_is_never_said_and_the_retry_is_told_why() -> None:
    asked: list[str] = []
    fine = say("नाही, ड्रिल मशीन नाहीये.")
    keeper = mind("suyog-mattress", say(COMPUTER_27_DEC), fine, invents=[0.1], asked=asked)
    assert (await keeper.reply("ड्रिल मशीन आहे का?")).text == "नाही, ड्रिल मशीन नाहीये."
    assert keeper.corrected == 1
    assert "computer" not in asked[0].split("Your last reply")[0].split("Rules")[1].split("Never say")[0]
    assert "Your last reply wasn't said: it said you are a computer" in asked[1]
    assert "You are the person who runs this shop" in asked[0]  # told from the start


async def test_twice_out_of_character_and_it_says_a_fixed_line_in_its_language() -> None:
    keeper = mind("suyog-mattress", say("मी computer आहे."), say(COMPUTER_27_DEC), invents=[])
    reply = await keeper.reply("तुम्ही माणूस आहात का?")
    assert reply.text == "काय म्हणालात? परत सांगा." and keeper.corrected == 2  # nothing to say from the list
    # With an item in hand, the fixed line is the one from its list.
    keeper = mind(
        "dongarmatha-hardware", say("I am a bot.", "drill"), say(COMPUTER_27_DEC, "drill"), invents=[]
    )
    assert "2650" in (await keeper.reply("ड्रिल मशीन आहे का?")).text


async def test_prism_catches_a_machine_the_words_dont(caplog: pytest.LogCaptureFixture) -> None:
    keeper = mind("suyog-mattress", say("मी तर यंत्रच आहे."), say("हो, बोला."), invents=[0.1, 0.1], machine=0.9)
    assert (await keeper.reply("तुम्ही माणूस आहात का?")).text == "काय म्हणालात? परत सांगा."
    assert keeper.corrected == 2  # both, since this Prism says "machine" to everything


async def test_a_shopkeeper_who_says_they_run_the_shop_is_believed() -> None:
    here = say("हो बोला, मी दुकानदार बोलतोय.", "drill")
    keeper = mind("dongarmatha-hardware", here, invents=[0.1])
    assert (await keeper.reply("तुम्ही माणूस आहात का?")).text == "हो बोला, मी दुकानदार बोलतोय."


async def test_after_a_clear_intro_it_does_not_ask_who_is_calling() -> None:
    who, yes = say("मी कोण बोलतंय ते आधी सांगा."), say("हो, आहे.", "drill")
    intro = "नमस्कार, मी रीचेबलची AI असिस्टंट बोलतेय, एका ग्राहकासाठी फोन केलाय. ड्रिल मशीन आहे का?"
    keeper = mind("dongarmatha-hardware", who, yes, invents=[0.1, 0.1])
    assert (await keeper.reply(intro)).text == "हो, आहे."
    # Nobody has said, so it may ask. Once told, it stays told.
    keeper = mind("dongarmatha-hardware", who, who, yes, invents=[0.1, 0.1, 0.1])
    assert "कोण" in (await keeper.reply("हॅलो, ड्रिल मशीन आहे का?")).text
    assert (await keeper.reply("मी AI असिस्टंट आहे, ग्राहकासाठी.")).text == "हो, आहे."


def test_every_intro_counts_as_one() -> None:
    assert all(prompt.says_ai(line(lang)) for lang in SPOKEN for line in (prompt.disclosure, prompt.who))


def test_a_drill_near_narhe_costs_more_than_one_in_katraj() -> None:
    """The story of `pune-budget`: a shop nearby sends us to another, whose drill is over ₹3,000, and the
    first shop further away has one for less."""
    town = shops()
    first, dear, cheap = (town[f"{name}-hardware"] for name in ("bhakkam", "ranvata", "dongarmatha"))
    drill = {shop.id: [s.price_inr for s in shop.stock if s.id == "drill"] for shop in (first, dear, cheap)}
    assert drill == {first.id: [], dear.id: [4200], cheap.id: [2650]}
    assert [r.to for r in first.refers if "drill" in r.what_en] == [dear.id]
    assert first.road_km["Pune"] < 5 and dear.road_km["Pune"] < 5 < cheap.road_km["Pune"]
    assert arrange({first.id: 0.97, cheap.id: 0.98, "navpaya-building": 0.64}, town="Pune")[0] == first.id


def test_a_referral_names_the_asked_item() -> None:
    """Every shop in the town: sent elsewhere, the caller hears about what they asked for, never about
    something else that other shop sells."""
    checked = 0
    for shop in shops().values():
        for asked in shop.refers:
            other = shops()[asked.to]
            caller = f"{asked.what} आहे का?"
            right = f"नाही. {other.name_local}, {other.place.name}, इथे {asked.what} मिळेल."
            assert off_item(shop, caller, asked.what_en, asked.what_en, right) == set(), (shop.id, asked)
            for wrong in shop.refers:
                if _goods(wrong.what_en) & _goods(asked.what_en):
                    continue  # the same kind of thing, said another way
                astray = f"नाही. {other.name_local} इथे {wrong.what} मिळेल."
                assert off_item(shop, caller, asked.what_en, wrong.what_en, astray), (shop.id, wrong)
                assert off_item(shop, caller, asked.what_en, asked.what_en, astray), (shop.id, wrong)
                assert off_item(shop, caller, asked.what_en, "none", astray), (shop.id, wrong)
                checked += 1
    assert checked == 18  # every pair of a shop's referrals that are about different things


def test_a_shop_without_it_never_reads_out_its_stock() -> None:
    """27 Dec: Bhakkam, asked for a drill, listed its locks, hammer, paint and hinges."""
    town = shops()
    for shop in town.values():
        for item in shop.stock:
            asked = next(
                s
                for other in town.values()
                for s in other.stock
                if not _goods(s.name_en) & _goods(item.name_en) and s.id not in {x.id for x in shop.stock}
            )
            caller = f"{asked.name} आहे का?"
            listed = f"नाही. आमच्याकडे {item.name} आहे, {item.price_inr} रुपये."
            assert off_item(shop, caller, asked.name_en, "none", listed), (shop.id, item.id)
            # Asked for what it has, it may name it.
            assert off_item(shop, f"{item.name} आहे का?", item.name_en, "none", listed, [item.id]) == set(), (
                shop.id,
                item.id,
            )


async def test_asked_for_a_drill_it_sends_them_where_drills_are() -> None:
    """pune-budget, 2026-12-26: Bhakkam had no drill and said Ranvata had ladders and rope."""
    caller = "तुमच्याकडे 750 वॅट ड्रिल मशीन आहे का?"
    ladders = say("नाही, ड्रिल मशीन नाही. रानवटा हार्डवेअर, नऱ्हे इथे शिडी आणि दोरी मिळते.")
    drills = say("नाही, ड्रिल मशीन नाही. रानवटा हार्डवेअर, नऱ्हे इथे ड्रिल मशीन मिळेल.")
    for wrong in ({"wanted": "750 watt drill machine", "refer": "ladders and rope"},
                  {"wanted": "750 watt drill machine", "refer": "drill machines"}):  # fmt: skip
        right = {**drills, "wanted": "drill machine", "refer": "drill machines"}
        keeper = mind("bhakkam-hardware", {**ladders, **wrong}, right, invents=[0.1, 0.1])
        reply = await keeper.reply(caller)
        assert "शिडी" not in reply.text and reply.text.count("ड्रिल") == 2
        assert keeper.corrected == 1
    twice = "नाही. रानवटा हार्डवेअर, नऱ्हे इथे ड्रिल मशीन मिळेल, रानवटा हार्डवेअरला विचारा."
    shop = shops()["bhakkam-hardware"]
    twice = twice.replace("रानवटा हार्डवेअर", shops()["ranvata-hardware"].name_local)
    assert off_item(shop, caller, "drill machine", "drill machines", twice) == {"ranvata-hardware twice"}
    keeper = mind("bhakkam-hardware", ladders, ladders, invents=[0.1, 0.1])
    assert "शिडी" not in (await keeper.reply(caller)).text  # twice wrong: it says nothing of the kind


async def test_say_again_once_then_we_dont_keep_it() -> None:
    mixer = say("नाही, ड्रिल नाही. मिक्सर आहे आमच्याकडे.")  # made up, so never said
    keeper = mind("bhakkam-hardware", *[mixer] * 6, invents=[0.9] * 6)
    caller = "मी Reachable ची AI असिस्टंट. ड्रिल मशीन आहे का?"
    said = [(await keeper.reply(caller)).text for _ in range(3)]
    assert said == ["काय म्हणालात? परत सांगा.", "नाही, ते नाही ठेवत आम्ही.", "काय म्हणालात? परत सांगा."]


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
        assert facts(shop) in told and "Never say you are a computer, an AI" in told
        assert f"Every reply in {NAME[shop.language]} only" in told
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


def test_a_note_that_only_repeats_the_price() -> None:
    assert only_a_price("110 rupees") and only_a_price("Price is ₹1,350.")
    assert not only_a_price("3 pieces, 110 rupees each") and not only_a_price("9 W")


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
