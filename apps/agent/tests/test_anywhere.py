"""A search from anywhere in India (backend-12), offline: Photon, Nominatim and Overpass as recorded on
2026-12-27 (`fixtures/osm/`), and stand-ins for 105B, Prism and Mayura."""

import gzip
import json
import math
import re
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from reachable import settings
from reachable.anywhere import geo, invent, osm, spots
from reachable.anywhere.area import respond
from reachable.anywhere.language import of_state
from reachable.anywhere.service import AreaCache, area_for
from reachable.anywhere.town import AreaTown, register
from reachable.demo_town import town as registry
from reachable.events import parse_event
from reachable.runlog import RunLog
from reachable.search.desk import Desk
from reachable.search.loop import Search, begin
from reachable.search.order import SearchOrder
from reachable.search.plan import arrange, directory
from reachable.search.words import Finding, plain_summary, proposal
from reachable.store import FileStore
from reachable.usage import Meter

ROOT = Path(__file__).resolve().parents[3]
OSM = ROOT / "fixtures" / "osm"
ANYWHERE = ROOT / "fixtures" / "api" / "anywhere"
GANDHIPURAM = (11.018, 76.968)
SARASVATIPURAM = (12.301, 76.630)


def recorded(name: str) -> Any:  # noqa: ANN401
    if name.endswith(".gz"):
        return json.loads(gzip.decompress((OSM / name).read_bytes()))
    return json.loads((OSM / name).read_text(encoding="utf-8"))


def parsed(name: str = "gandhipuram", at: tuple[float, float] = GANDHIPURAM) -> osm.Parsed:
    return osm.parse(recorded(f"overpass-{name}.json.gz"), osm.Flat(*at), unit=1)


# --- the language of a place ----------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("state", "lang"),
    [("Maharashtra", "mr-IN"), ("Tamil Nadu", "ta-IN"), ("Telangana", "te-IN"), ("Andhra Pradesh", "te-IN"),
     ("Karnataka", "kn-IN"), ("West Bengal", "bn-IN"), ("Gujarat", "gu-IN"), ("Uttar Pradesh", "hi-IN"),
     ("Bihar", "hi-IN"), ("Rajasthan", "hi-IN"), ("Delhi", "hi-IN"), ("Kerala", "ml-IN"), ("Punjab", "pa-IN"),
     ("Odisha", "od-IN")],
)  # fmt: skip
def test_a_state_has_its_language(state: str, lang: str) -> None:
    assert of_state(state) == {"lang": lang, "state": state, "fallback": False}


def test_a_language_we_dont_call_in_is_hindi_and_says_so() -> None:
    assert of_state("Assam") == {"lang": "hi-IN", "state": "Assam", "fallback": True}
    assert of_state("Puducherry")["fallback"] is True


# --- places -----------------------------------------------------------------------------------------------


def test_places_are_in_india_and_bigger_ones_first() -> None:
    found = geo.matches(recorded("photon-search-gandhipu.json")["features"])
    assert found[0]["name"] == "Gandhipuram" and found[0]["area"] == "Coimbatore"
    assert found[0]["language"]["lang"] == "ta-IN"
    assert len(found) == geo.SHOWN
    for place in found:
        assert set(place) == {"id", "name", "area", "district", "state", "lat", "lng", "language"}
        assert geo.in_india(place["lat"], place["lng"])
        assert round(place["lat"], 3) == place["lat"] and round(place["lng"], 3) == place["lng"]


def test_a_reverse_lookup_skips_postcodes_and_houses() -> None:
    place = geo.matches(recorded("photon-reverse-coimbatore.json")["features"])[0]
    assert (place["name"], place["state"], place["lat"], place["lng"]) == (
        "Gandhipuram",
        "Tamil Nadu",
        11.018,
        76.968,
    )


def test_nominatim_gives_no_ward_for_a_name() -> None:
    place = geo.from_nominatim(recorded("nominatim-reverse-coimbatore.json"))
    assert place["name"] == "Coimbatore" and place["state"] == "Tamil Nadu"


def serve(routes: dict[str, Any]) -> httpx.AsyncClient:
    """Answers each request from the first route whose pattern is in its URL. A number is a status."""
    seen: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        for pattern, body in routes.items():
            if pattern in str(request.url):
                return httpx.Response(body) if isinstance(body, int) else httpx.Response(200, json=body)
        raise AssertionError(f"nothing recorded for {request.url}")

    client = httpx.AsyncClient(transport=httpx.MockTransport(answer))
    client.seen = seen  # type: ignore[attr-defined]
    return client


@pytest.fixture(autouse=True)
def fresh_caches(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(geo, "_searched", geo._Cache(3600))
    monkeypatch.setattr(geo, "_reversed", geo._Cache(3600))


async def test_a_search_is_asked_once_an_hour() -> None:
    async with serve({"photon.komoot.io/api/": recorded("photon-search-sarasvatipuram.json")}) as client:
        first = await geo.search(client, "Sarasvatipuram")
        again = await geo.search(client, "  sarasvatipuram ")
        assert first == again and first[0]["area"] == "Mysuru"
        assert len(client.seen) == 1  # type: ignore[attr-defined]
        request = client.seen[0]  # type: ignore[attr-defined]
        assert request.headers["user-agent"] == "Reachable/1.0"
        assert request.url.params["osm_tag"] == "place" and request.url.params["bbox"] == "68.1,6.5,97.5,35.7"


async def test_reverse_rounds_before_it_asks() -> None:
    async with serve({"photon.komoot.io/reverse": recorded("photon-reverse-mysuru.json")}) as client:
        place = await geo.reverse(client, 12.30123456, 76.62987654)
        assert place["name"] == "Sarasvatipuram"
        params = client.seen[0].url.params  # type: ignore[attr-defined]
        assert (params["lat"], params["lon"]) == ("12.301", "76.63")


async def test_outside_india_is_never_asked() -> None:
    async with serve({}) as client:
        with pytest.raises(geo.OutsideIndia):
            await geo.reverse(client, 51.5, -0.12)


async def test_without_photon_nominatim_answers() -> None:
    routes = {"photon": 502, "nominatim": recorded("nominatim-reverse-coimbatore.json")}
    async with serve(routes) as client:
        place = await geo.reverse(client, *GANDHIPURAM)
        assert place["name"] == "Coimbatore"
        assert client.seen[1].url.params["zoom"] == "14"  # type: ignore[attr-defined]


async def test_nominatim_is_asked_at_most_once_a_second(monkeypatch: pytest.MonkeyPatch) -> None:
    waits: list[float] = []

    async def sleep(seconds: float) -> None:
        waits.append(seconds)

    monkeypatch.setattr(geo.asyncio, "sleep", sleep)
    monkeypatch.setattr(geo, "_nominatim_last", 0.0)
    routes = {"photon": 502, "nominatim": recorded("nominatim-reverse-coimbatore.json")}
    async with serve(routes) as client:
        await geo.reverse(client, 11.018, 76.968)
        await geo.reverse(client, 11.019, 76.968)
    assert waits[1] > 0.9


# --- OpenStreetMap ----------------------------------------------------------------------------------------


def test_the_query_asks_once_for_everything() -> None:
    query = osm.query(*GANDHIPURAM)
    assert query.count("around:") == 6
    assert "mobile_phone" in query and "pharmacy" in query and "clothes" not in query


def test_no_phone_number_is_kept() -> None:
    raw = {"elements": [{"type": "node", "id": 1, "lat": 11, "lon": 77, "tags": {
        "name": "A Shop", "shop": "hardware", "phone": "+91 98765 43210", "contact:phone": "1",
        "addr:street": "x", "website": "y", "name:ta": "ஒரு கடை"}}]}  # fmt: skip
    assert osm.slim(raw)["elements"][0]["tags"] == {
        "name": "A Shop",
        "shop": "hardware",
        "name:ta": "ஒரு கடை",
    }
    for name in ("gandhipuram", "sarasvatipuram"):
        for element in recorded(f"overpass-{name}.json.gz")["elements"]:
            assert not {"phone", "contact:phone", "addr:street", "website"} & set(element["tags"])


def decode(row: list[int], unit: float, start: int = 0) -> list[tuple[float, float]]:
    """As `apps/web/lib/map/load.ts` does it."""
    x = y = 0
    out = []
    for i in range(start, len(row) - 1, 2):
        x, y = x + row[i], y + row[i + 1]
        out.append((x * unit, y * unit))
    return out


def test_the_map_is_drawn_from_the_place_itself() -> None:
    area = parsed()
    assert len(area.roads) > 1000 and area.water
    assert [r[0] for r in area.roads] == sorted((r[0] for r in area.roads), reverse=True)
    far = max(math.hypot(*p) for row in area.roads for p in decode(row, 1, 1))
    assert 9000 < far < 30_000  # a road that reaches 9 km goes on past it
    near = min(math.hypot(*p) for row in area.roads for p in decode(row, 1, 1))
    assert near < 100
    # The same projection back: a road's first point is where OpenStreetMap has it.
    flat = osm.Flat(*GANDHIPURAM)
    assert flat(*flat.back(1234.0, -567.0)) == pytest.approx((1234.0, -567.0))


def test_real_shops_are_name_kind_place_and_distance() -> None:
    shown = osm.real_shops(parsed(), "ta")
    assert len(shown) == osm.REAL_SHOWN
    assert [s["road_km"] for s in shown] == sorted(s["road_km"] for s in shown)
    kinds = set(osm.KIND.values())
    for shop in shown:
        assert set(shop) <= {"id", "name", "name_local", "kind", "lat", "lng", "road_km", "road_estimate"}
        assert shop["kind"] in kinds and shop["road_estimate"] is True and shop["road_km"] <= 5 * osm.DETOUR
        assert shop["id"].startswith("osm-")
        if "name_local" in shop:
            assert not shop["name_local"].isascii()


async def test_overpass_busy_is_the_next_server() -> None:
    routes = {"overpass-api.de": 504, "private.coffee": recorded("overpass-sarasvatipuram.json.gz")}
    async with serve(routes) as client:
        data = await osm.fetch(client, *SARASVATIPURAM)
    assert len(data["elements"]) > 2000


async def test_overpass_down_is_unavailable() -> None:
    async with serve({"overpass": 429}) as client:
        with pytest.raises(osm.Unavailable):
            await osm.fetch(client, *GANDHIPURAM)


# --- where the invented shops stand ---------------------------------------------------------------------


def test_invented_shops_stand_near_and_far_but_never_on_a_real_one() -> None:
    area, flat = parsed(), osm.Flat(*GANDHIPURAM)
    near, locality, far = spots.place_shops(area, flat, "11.018,76.968")
    assert len(near) == 5 and locality and locality.name == "Vadavalli" and len(far) >= 2
    assert all(s.road_km <= 5 for s in near) and all(s.road_km > 5 for s in far)
    for spot in near + far:
        assert spot.street and not re.search("flyover|bridge", spot.street, re.IGNORECASE)
        here = flat(spot.lat, spot.lng)
        assert all(math.dist(here, flat(r.lat, r.lng)) >= spots.CLEAR_OF_REAL - 1 for r in area.shops)
    assert len({s.street for s in near}) == 5
    assert spots.place_shops(area, flat, "11.018,76.968") == (near, locality, far)


def test_without_a_map_the_shops_are_only_near() -> None:
    blind = spots.place_blind(osm.Flat(*GANDHIPURAM), "11.018,76.968")
    assert len(blind) == 5 and all(s.road_km <= 5 and s.street == "" for s in blind)


# --- the invented shops themselves ----------------------------------------------------------------------

TAMIL = ["அம்ப்ரெல்", "போஸ்கெட்", "செண்டோர்", "ட்ரோவன்", "எஸ்கெல்", "ஃபைரம்", "க்ளோவின்", "ஹெஸ்டர்", "ஐவ்ரென்",
         "ஜாஸ்கோல்", "கெம்பிள்", "லோர்வின்"]  # fmt: skip


class Writer:
    """105B as a stand-in: a shop for whatever part it is asked to write, a new name each time."""

    def __init__(self, names: list[str] | None = None) -> None:
        # Unlike each other and every real shop round Gandhipuram, first words and all.
        words = ("Ambrel", "Bosket", "Cendor", "Drovan", "Eskel", "Fyrum", "Glovin", "Hestor", "Ivren",
                 "Jaskol", "Kemble", "Lorvin")  # fmt: skip
        self.names = names or [f"{w} Stores" for w in words]
        self.asked: list[str] = []

    async def __call__(self, client: Any, system: str, messages: Any, schema: dict, **_: Any) -> dict:  # noqa: ANN401
        self.asked.append(system)
        n = len(self.asked) - 1
        kind = re.search(r"It is a (.+?) shop", system)[1]  # type: ignore[index]
        items = {
            "hardware": ["claw hammer", "brass padlock", "door hinge", "screws"],
            "electrical": ["ceiling fan", "LED bulb", "copper wire", "extension board"],
            "kitchenware": ["pressure cooker", "steel plate", "tiffin box", "gas stove"],
            "general store": ["torch", "battery", "umbrella", "bucket"],
            "appliances": ["mixer grinder", "iron box", "water heater", "table fan"],
        }[kind]
        if "drill machine for about" in system:  # the parts that have the drill
            items = ["13 mm 750 watt drill machine", *items[1:]]  # in the name: allowed too
        answer = {
            "name_en": self.names[n % len(self.names)], "name_local": f"{TAMIL[n % len(TAMIL)]} ஸ்டோர்ஸ்",
            "stock": [{"name_local": f"பொருள் {i}", "name_en": e, "size": "", "price_inr": 100 + 50 * i}
                      for i, e in enumerate(items)],
        }  # fmt: skip
        if "translations" in schema["properties"]:
            answer["translations"] = ["டிரில் மெஷின்"] * schema["properties"]["translations"]["minItems"]
        return answer


async def everything_alike(client: Any, body: dict, **_: Any) -> dict[str, float]:  # noqa: ANN401
    return dict.fromkeys(body["questions"], 0.9)


@pytest.fixture
def writer(monkeypatch: pytest.MonkeyPatch) -> Writer:
    writer = Writer()
    monkeypatch.setattr(invent, "ask_json", writer)
    monkeypatch.setattr(invent, "ask_prism", everything_alike)
    return writer


@pytest.fixture
def registered() -> Iterator[None]:
    """`register` writes into the demo town's registries: take it out again."""
    before = {
        name: dict(getattr(registry, name)) for name in ("TOWNS", "AREAS", "AREA_LOCAL", "NAMES", "REGIONS")
    }
    shops = dict(registry.shops())
    yield
    for name, kept in before.items():
        live = getattr(registry, name)
        live.clear()
        live.update(kept)
    registry.shops().clear()
    registry.shops().update(shops)


PLACE = {"id": "osm-n295998158", "name": "Gandhipuram", "area": "Coimbatore", "district": "Coimbatore North",
         "state": "Tamil Nadu", "lat": 11.018, "lng": 76.968, "language": of_state("Tamil Nadu")}  # fmt: skip


async def gandhipuram(real: list[str] | None = None) -> AreaTown:
    area, flat = parsed(), osm.Flat(*GANDHIPURAM)
    near, locality, far = spots.place_shops(area, flat, "11.018,76.968")
    names = real if real is not None else [s.name for s in area.shops]
    async with serve({}) as client:
        return await invent.invent(client, Meter(), key="11.018,76.968", place=PLACE, near=near,
                                   locality=locality, far=far, real_names=names)  # fmt: skip


async def test_each_shop_has_its_part(writer: Writer) -> None:
    town = await gandhipuram()
    assert len(town.shops) == 8 and len(writer.asked) == 8
    hardware, _, kitchen, tools, _, far_hardware, appliances, _ = town.shops
    assert not tools.listed and all(s.listed for s in town.shops if s is not tools)
    assert [r.to for r in hardware.refers] == [tools.id, tools.id]
    assert [r.to for r in kitchen.refers] == [appliances.id]
    assert {s.zone for s in town.shops[:5]} == {"11.018,76.968/Gandhipuram"}
    assert {s.zone for s in town.shops[5:]} == {"11.018,76.968/Vadavalli"}
    assert all(s.id.startswith("sim-") and s.language == "ta-IN" for s in town.shops)
    assert all(s.road_km["11.018,76.968"] <= 5 for s in town.shops[:5])
    assert all(s.road_km["11.018,76.968"] > 5 for s in town.shops[5:])
    assert "drill" in tools.stock[0].name_en and "drill" in far_hardware.stock[0].name_en
    assert not any("drill" in s.name_en for s in hardware.stock)
    agents = {settings.TTS_SPEAKER, "thenmozhi_ta_customer"}
    assert not {s.voice for s in town.shops} & agents
    assert len({s.voice for s in town.shops[:4]}) == 4
    assert "Tamil in Tamil script" in writer.asked[0] and "Gandhipuram, Coimbatore" in writer.asked[0]
    assert (town.city, town.region) == ("Coimbatore", "Coimbatore, Tamil Nadu")


async def test_a_name_like_a_real_shops_is_written_again(writer: Writer) -> None:
    writer.names = ["Murugan Hardware", *writer.names]
    town = await gandhipuram(real=["Murugan stores"])
    assert "Murugan Hardware" not in {s.name for s in town.shops}
    assert "Murugan Hardware" in writer.asked[-1]  # told not to, the second time


def test_a_part_is_checked() -> None:
    written = invent.Written("Kalai Hardware", "கலை ஹார்டுவேர்", [
        {"name_local": "டிரில்", "name_en": "750 W drill", "size": "", "price_inr": 4000}], [])  # fmt: skip
    with pytest.raises(invent.Wrong, match="mustn't"):
        invent.check(invent.NEAR[0], "ta-IN", written, [])
    with pytest.raises(invent.Wrong, match="no 'cooker'"):
        invent.check(invent.NEAR[2], "ta-IN", written, [])
    with pytest.raises(invent.Wrong, match="not in kn-IN"):
        invent.check(invent.NEAR[3], "kn-IN", written, [])
    with pytest.raises(invent.Wrong, match="like Kalai Tools"):
        invent.check(invent.NEAR[3], "ta-IN", written, ["Kalai Tools"])
    invent.check(invent.NEAR[3], "ta-IN", written, ["Kalaivani Medicals"])


def test_a_drill_says_its_wattage() -> None:
    plain = {"name_local": "டிரில்", "name_en": "drill machine", "size": "13 mm", "price_inr": 2600}
    with pytest.raises(invent.Wrong, match="has no"):
        invent.check(invent.FAR[0], "ta-IN", invent.Written("Kalai Tools", "கலை டூல்ஸ்", [plain], []), [])
    rated = {**plain, "size": "13 mm, 750 watt"}
    invent.check(invent.FAR[0], "ta-IN", invent.Written("Kalai Tools", "கலை டூல்ஸ்", [rated], []), [])


def test_an_honorific_is_no_likeness() -> None:
    assert invent.alike("Shree Ganesh General Store", "Sree Murugan Medicines") < 0.75
    assert invent.alike("Murugan Tools", "Murugan stores") >= 0.75


async def test_prism_catches_a_ceiling_phone(monkeypatch: pytest.MonkeyPatch) -> None:
    async def doubts_one(client: Any, body: dict, **_: Any) -> dict[str, float]:  # noqa: ANN401
        return {q: 0.1 if "ஃபோன்" in v["instructions"] else 0.9 for q, v in body["questions"].items()}

    monkeypatch.setattr(invent, "ask_prism", doubts_one)
    fan = {"name_local": "சீலிங் ஃபோன்", "name_en": "ceiling fan", "size": "", "price_inr": 1850}
    written = invent.Written("Kalai Electricals", "கலை", [fan], [])
    with pytest.raises(invent.Wrong, match="not the same item"):
        await invent.same_items(httpx.AsyncClient(), Meter(), "ta-IN", written)


async def test_when_105b_fails_a_yaml_shop_stands_in(monkeypatch: pytest.MonkeyPatch) -> None:
    async def broken(*_: Any, **__: Any) -> dict:  # noqa: ANN401
        raise httpx.ConnectError("down")

    said: list[tuple[str, str]] = []

    async def mayura(client: Any, text: str, source: str, target: str, *, meter: Any, mode: str) -> str:  # noqa: ANN401
        said.append((text, mode))
        if mode == "formal" and text == "brass padlock":
            raise httpx.HTTPStatusError(
                "500", request=httpx.Request("POST", "x"), response=httpx.Response(500)
            )
        return f"{text} தமிழில்" if text != "Bhakkam Hardware" else "பக்கம் ஹார்டுவேர்"

    async def sounded(client: Any, text: str, target: str, *, meter: Any) -> str:  # noqa: ANN401
        return {"Bhakkam Hardware": "பாக்ம் ஹார்ட்வேர்"}.get(text, text)

    monkeypatch.setattr(invent, "ask_json", broken)
    monkeypatch.setattr(invent, "translate", mayura)
    monkeypatch.setattr(invent, "transliterate", sounded)
    town = await gandhipuram()
    hardware = town.shops[0]
    assert (hardware.name, hardware.name_local) == ("Bhakkam Hardware", "பாக்ம் ஹார்ட்வேர்")
    assert not any(text == "Bhakkam Hardware" for text, _ in said)  # Mayura would translate a name
    assert ("brass padlock", "modern-colloquial") in said  # after formal failed
    assert [s.name_en for s in hardware.stock] == [
        s.name_en for s in registry.shops()["bhakkam-hardware"].stock
    ]
    assert hardware.refers[0].what == "drill machines தமிழில்"
    assert town.shops[3].stock[0].sizes == ["13 mm", "750 watt"]  # Ranvata's drill, every size kept


# --- the search, round a place --------------------------------------------------------------------------


def test_odia_names_are_or_in_openstreetmap() -> None:
    assert [osm.name_tag(lang) for lang in ("od-IN", "ml-IN", "pa-IN", "ta-IN")] == ["or", "ml", "pa", "ta"]


def test_each_new_language_has_shop_voices_and_keeps_the_agents() -> None:
    pools = invent.voices()
    for lang, tag in (("ml-IN", "_ml_"), ("pa-IN", "_pa_"), ("od-IN", "_or_")):
        assert len(pools[lang]) >= 4 and all(tag in v for v in pools[lang])
        assert settings.TTS_SPEAKER not in pools[lang]


async def test_a_registered_area_is_searched_like_a_town(writer: Writer, registered: None) -> None:
    town = await gandhipuram()
    register(town)
    key = town.key
    listed = [s.id for s in directory("ta-IN", key)]
    assert town.shops[3].id not in listed and len(listed) == 7
    order = arrange(dict.fromkeys(listed, 0.9), "ta-IN", key)
    assert order[:4] == [s.id for s in town.shops[:5] if s.listed]
    assert registry.shops()[town.shops[0].id].where == "Gandhipuram, Coimbatore"
    assert registry.shops()[town.shops[5].id].where == "Vadavalli, Coimbatore"
    assert proposal("en-IN", town=f"{key}/Vadavalli", km=9.5, new=2, called=4, silent=0).endswith(
        "Vadavalli is about 9.5 km away by road, 2 more calls. Should I call them?"
    )
    assert "வடவள்ளி" in proposal("ta-IN", town=f"{key}/Vadavalli", km=9.5, new=2, called=4, silent=0)


async def test_an_area_built_again_replaces_its_shops(writer: Writer, registered: None) -> None:
    first = await gandhipuram()
    register(first)
    writer.names = [
        f"{w} Mart"
        for w in (
            "Quillon",
            "Rastev",
            "Sombrin",
            "Tuvessa",
            "Umbrik",
            "Vexadel",
            "Wyndell",
            "Xantor",
            "Yorvesh",
            "Zelphin",
            "Arkoby",
            "Brintul",
        )
    ]
    again = await gandhipuram()
    assert {s.id for s in again.shops}.isdisjoint(s.id for s in first.shops)
    register(again)
    planned = [s.id for s in directory("ta-IN", again.key)]
    assert planned and set(planned) <= {s.id for s in again.shops}
    assert not {s.id for s in first.shops} & set(registry.shops())


async def test_its_leads_say_their_distance_is_a_guess(
    writer: Writer, registered: None, tmp_path: Path
) -> None:
    town = await gandhipuram()
    register(town)
    order = SearchOrder.model_validate({
        "brief": {"lang": "ta-IN", "item": "டிரில் மெஷின்", "item_en": "drill machine"}, "buyer_lang": "ta-IN",
        "max_distance_km": 5, "shops": [s.id for s in town.shops if s.listed], "town": town.key, "area": town,
    })  # fmt: skip
    order = SearchOrder.model_validate_json(order.model_dump_json())  # as it reaches the worker
    log = RunLog("run_anywhere", tmp_path)
    begin(log, order)
    search = Search(order, log, Desk(), phone=None, judge=None, write=None)  # type: ignore[arg-type]
    search._add_leads()
    started, *leads = log.events
    assert started.origin.model_dump() == {"name": "Gandhipuram", "lat": 11.018, "lng": 76.968}
    assert started.synthetic_shopkeeper is True
    assert len(leads) == 4 and all(e.road_estimate is True for e in leads)
    for event in log.events:
        parse_event(event.model_dump_json())


def test_a_guess_is_told_as_about() -> None:
    found = Finding("Kalai Tools", "கலை டூல்ஸ்", "x", 2.7, "has it", 4000, about=True)
    assert "சுமார் 2.7 கிமீ" in plain_summary("ta-IN", [found], declined=False)
    assert "about 2.7 km away" in plain_summary("en-IN", [found], declined=False)
    assert "about" not in plain_summary(
        "en-IN", [Finding("A", "A", "x", 2.7, "has it", 4000)], declined=False
    )


# --- an area, built and kept ----------------------------------------------------------------------------


def area_routes(overpass: Any) -> dict[str, Any]:  # noqa: ANN401
    return {"photon.komoot.io/reverse": recorded("photon-reverse-coimbatore.json"), "overpass": overpass}


async def test_an_area_is_built_once_a_day(writer: Writer, tmp_path: Path) -> None:
    cache, counted = AreaCache(FileStore(tmp_path)), []

    async def count() -> None:
        counted.append(1)

    async with serve(area_routes(recorded("overpass-gandhipuram.json.gz"))) as client:
        built = await area_for(client, 11.01849, 76.96812, cache=cache, count_new=count)
        again = await area_for(client, 11.018, 76.968, cache=cache, count_new=count)
        assert len(client.seen) == 2 and counted == [1]  # type: ignore[attr-defined]
    body = built.response
    assert again.response == body and again.town == built.town
    assert body["id"] == "11.018,76.968" and body["center"] == {
        "name": "Gandhipuram",
        "lat": 11.018,
        "lng": 76.968,
    }
    assert body["map"]["status"] == "ok" and body["map"]["buildings"] == [] and body["real"]["status"] == "ok"
    assert len(body["demo"]["shops"]) == 7 and body["demo"]["farther"][0]["name"] == "Vadavalli"
    for shop in body["demo"]["shops"]:
        assert shop["simulated"] is True and shop["road_estimate"] is True and "stock" not in shop
    expires = datetime.fromisoformat(body["expires_at"])
    assert timedelta(hours=23) < expires - datetime.now(UTC) <= timedelta(hours=24)


async def test_without_overpass_the_demo_still_works(writer: Writer, tmp_path: Path) -> None:
    async with serve(area_routes(504)) as client:
        built = await area_for(client, *GANDHIPURAM, cache=AreaCache(FileStore(tmp_path)), count_new=nothing)
    body = built.response
    assert body["map"] == {"status": "unavailable", "origin": {"lat": 11.018, "lng": 76.968}, "unit": 1,
                           "roads": [], "water": [], "buildings": []}  # fmt: skip
    assert body["real"] == {"status": "unavailable", "shops": []}
    assert len(body["demo"]["shops"]) == 4 and body["demo"]["farther"] == []
    assert datetime.fromisoformat(body["expires_at"]) - datetime.now(UTC) <= timedelta(minutes=10)


async def nothing() -> None:
    pass


async def test_an_old_area_is_forgotten(tmp_path: Path) -> None:
    store, old = FileStore(tmp_path), datetime.now(UTC) - timedelta(seconds=1)
    await store.keep_area("11.018,76.968", {"response": {}, "town": {}}, old)
    assert await AreaCache(store).read("11.018,76.968") is None and not list((tmp_path / "areas").iterdir())
    await store.keep_area("12.301,76.630", {"response": {}, "town": {}}, old)
    await store.keep_area("12.302,76.630", {"response": {}, "town": {}}, old + timedelta(hours=1))
    await store.forget_old()
    assert [p.name for p in (tmp_path / "areas").iterdir()] == ["12.302_76.630.json"]


async def test_an_area_the_store_cannot_keep_is_still_used(writer: Writer, tmp_path: Path) -> None:
    class Down(FileStore):
        async def keep_area(self, *_: object) -> None:
            raise httpx.ConnectError("down")

    async with serve(area_routes(504)) as client:
        built = await area_for(client, *GANDHIPURAM, cache=AreaCache(Down(tmp_path)), count_new=nothing)
    assert len(built.response["demo"]["shops"]) == 4 and built.town.shops


# --- the fixtures the web app builds against ------------------------------------------------------------


@pytest.mark.parametrize(
    "name", ["area-gandhipuram.json", "area-sarasvatipuram.json", "area-real-unavailable.json"]
)
def test_the_area_fixtures_have_the_shape_of_the_response(name: str) -> None:
    fixture = json.loads((ANYWHERE / name).read_text(encoding="utf-8"))
    shaped = respond(fixture["place"], None, [], [], datetime.now(UTC))
    assert set(fixture) == set(shaped)
    assert set(fixture["map"]) == set(shaped["map"])
    for shop in fixture["demo"]["shops"]:
        assert set(shop) == {"id", "name", "name_local", "kind", "place", "phone_masked", "road_km",
                             "road_estimate", "zone", "language", "simulated"}  # fmt: skip


def test_the_area_fixtures_are_what_the_code_makes() -> None:
    """`scripts/anywhere_fixtures.py` wrote them from the recordings. Map and real shops are the code's."""
    for name, at in (("gandhipuram", GANDHIPURAM), ("sarasvatipuram", SARASVATIPURAM)):
        fixture = json.loads((ANYWHERE / f"area-{name}.json").read_text(encoding="utf-8"))
        area = parsed(name, at)
        assert fixture["map"]["roads"] == area.roads and fixture["map"]["water"] == area.water
        assert fixture["real"]["shops"] == osm.real_shops(area, fixture["place"]["language"]["lang"][:2])


def test_the_search_fixture_events_are_in_the_contract() -> None:
    body = json.loads((ANYWHERE / "search-place-events.json").read_text(encoding="utf-8"))
    events = [parse_event(json.dumps(e, ensure_ascii=False)) for e in body["events"]]
    assert {e.road_estimate for e in events if e.type == "lead.added"} == {True}


# --- the API ----------------------------------------------------------------------------------------------


@pytest.fixture
def api(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, writer: Writer, registered: None
) -> Iterator[TestClient]:
    from reachable.api import app as module
    from reachable.search.order import SEARCH

    made: dict[str, SearchOrder] = {}

    async def create_room(room: str, metadata: str) -> None:
        made[room] = SearchOrder.model_validate_json(metadata.removeprefix(SEARCH))

    routes = {
        "photon.komoot.io/api/": recorded("photon-search-gandhipu.json"),
        "photon.komoot.io/reverse": recorded("photon-reverse-coimbatore.json"),
        "overpass": recorded("overpass-gandhipuram.json.gz"),
    }
    monkeypatch.setattr(module, "outside", lambda: serve(routes))
    monkeypatch.setattr(module, "create_room", create_room)
    monkeypatch.setattr(settings, "RUNS", tmp_path)
    for name in ("SUPABASE_URL", "SUPABASE_SECRET_KEY"):
        monkeypatch.delenv(name, raising=False)

    async def plan(text: str, client: Any, meter: Any, *, town: str, call_lang: str, **_: Any) -> SearchOrder:  # noqa: ANN401
        listed = [s.id for s in directory(call_lang, town)]  # type: ignore[arg-type]
        return SearchOrder.model_validate({"brief": {"lang": call_lang, "item": text}, "buyer_lang": "ta-IN",
                                           "max_distance_km": 5, "shops": listed, "town": town})  # fmt: skip

    async def no_gaps(*_: Any) -> dict:  # noqa: ANN401
        return {}

    monkeypatch.setattr(module, "plan", plan)
    monkeypatch.setattr(module, "look_for_gaps", no_gaps)
    with TestClient(module.app) as client:
        client.made = made  # type: ignore[attr-defined]
        yield client


def test_places_through_our_api(api: TestClient) -> None:
    body = api.get("/api/places", params={"q": "gandhipu"}).json()
    assert (
        body["places"][0]["name"] == "Gandhipuram" and body["attribution"] == "© OpenStreetMap contributors"
    )
    short = api.get("/api/places", params={"q": " a "})
    assert short.status_code == 400 and short.json()["error"]["code"] == "invalid_request"


def test_my_location_outside_india(api: TestClient) -> None:
    response = api.get("/api/places/reverse", params={"lat": 48.8566, "lng": 2.3522})
    assert response.status_code == 422 and response.json()["error"]["code"] == "outside_india"
    assert (
        api.get("/api/places/reverse", params={"lat": 11.0181, "lng": 76.9677}).json()["place"]["lat"]
        == 11.018
    )


def test_place_lookups_are_limited(api: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "PLACE_LOOKUPS_PER_VISITOR", 2)
    codes = [api.get("/api/places", params={"q": "gandhipu"}).status_code for _ in range(3)]
    assert codes == [200, 200, 429]


def test_an_area_and_a_search_there_have_the_same_shops(api: TestClient) -> None:
    area = api.get("/api/area", params={"lat": 11.018, "lng": 76.968}).json()
    shown = {s["id"] for s in area["demo"]["shops"]}
    created = api.post("/api/search", json={"text": "டிரில் மெஷின்", "buyer_lang": "ta-IN",
                                            "place": {"lat": 11.018, "lng": 76.968}})  # fmt: skip
    assert created.status_code == 201, created.text
    order = api.made[created.json()["run_id"]]  # type: ignore[attr-defined]
    assert order.town == "11.018,76.968" and order.area and order.brief.lang == "ta-IN"
    assert {s.id for s in order.area.shops if s.listed} == shown
    assert set(order.shops) == shown


def test_a_town_and_a_place_together_are_refused(api: TestClient) -> None:
    response = api.post(
        "/api/search", json={"text": "drill", "town": "pune", "place": {"lat": 11, "lng": 77}}
    )
    assert response.status_code == 400 and "not both" in response.json()["error"]["message"]


def test_a_search_outside_india_is_refused(api: TestClient) -> None:
    response = api.post("/api/search", json={"text": "drill", "place": {"lat": 51.5, "lng": -0.12}})
    assert response.status_code == 422 and response.json()["error"]["code"] == "outside_india"
