"""A shop's landmark, from its own web page, found near the search's place in any town (backend-17)."""

import json
from pathlib import Path

import httpx
import pytest

from reachable import places
from reachable.anywhere import geo
from reachable.call.numbers import normalise_phone
from reachable.events import Area
from reachable.requests import webshops as web
from reachable.requests.webcache import WebCache
from reachable.store import FileStore
from reachable.usage import Meter

PHOTON = json.loads((Path(__file__).parents[3] / "fixtures" / "osm" / "photon-landmarks.json").read_text())
PHALTAN = Area(name="Phaltan", lat=17.9917, lng=74.4318, radius_km=5)
BARAMATI = Area(name="Baramati", lat=18.1514, lng=74.5815, radius_km=5)
SATARA = Area(name="Satara", lat=17.6805, lng=74.0183, radius_km=5)


@pytest.fixture(autouse=True)
def fresh() -> None:
    geo._searched.kept.clear()


def key(request: httpx.Request) -> str:
    q = request.url.params
    return f"{q['q']} @ {float(q['lat']):.2f},{float(q['lon']):.2f}" if "lat" in q else f"{q['q']} @ India"


def recorded(asked: list[str] | None = None) -> httpx.AsyncClient:
    """Photon as it answered on 28 Dec 2026. A question it wasn't asked then fails the test: no network."""

    def answer(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "photon.komoot.io", request.url
        if asked is not None:
            asked.append(key(request))
        return httpx.Response(200, json={"features": PHOTON[key(request)]})

    return httpx.AsyncClient(transport=httpx.MockTransport(answer))


def feature(name: str, lat: float, lng: float, kind: str = "highway=primary") -> dict:
    osm_key, osm_value = kind.split("=")
    properties = {"name": name, "osm_key": osm_key, "osm_value": osm_value, "countrycode": "IN"}
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [lng, lat]},
        "properties": properties,
    }


def photon(features: dict[str, list[dict]]) -> httpx.AsyncClient:
    """A made-up Photon: by query, any case, the same answer wherever it is asked."""
    by_query = {q.casefold(): found for q, found in features.items()}

    def answer(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"features": by_query.get(request.url.params["q"].casefold(), [])})

    return httpx.AsyncClient(transport=httpx.MockTransport(answer))


# The four landmarks named on the Phaltan pages in codex-07's dry run, and others in two towns that are in no
# list of ours. OpenStreetMap has no Shivaji Maharaj Chowk, Ded Chowk, Namdoshi petrol pump or Shriram
# Karkhana within 10 km of Phaltan (Photon and Overpass, 2026-12-28), so those three stay unlocated.
REPLAY = [
    (PHALTAN, "Shivaji Maharaj Chowk", None, None),
    (PHALTAN, "near Namdoshi petrol pump, Ring Road", None, ("रिंग रोड", 0.8)),
    (PHALTAN, "Ded Chowk", None, None),
    (PHALTAN, "opposite Shriram Karkhana", None, None),
    (PHALTAN, "एसटी स्टँड जवळ", "Near ST Stand", ("एसटी", 0.6)),
    (BARAMATI, "भिगवण चौक जवळ, बारामती", "Near Bhigwan Chowk, Baramati", ("Bhigwan chowk", 0.7)),
    (BARAMATI, "Opp. Indapur Chowk, Baramati", None, ("Indapur Chowk", 1.0)),
    (BARAMATI, "Ring Road", None, None),  # Phaltan's, 24 km off, is not this one: not placed there
    (SATARA, "मोती चौक, सातारा", "Moti Chowk, Satara", ("Moti Chowk", 3.0)),  # not "Moti Tale"
    (SATARA, "Near Rajwada, Satara", None, ("Rajwada", 3.2)),  # not "Rajwada Park"
    (SATARA, "Shivaji Maharaj Chowk", None, ("Chhatrapati Shivaji Maharaj Chowk", 1.6)),
]


@pytest.mark.parametrize(("area", "hint", "spelled", "expected"), REPLAY)
async def test_landmarks_from_shop_pages_replayed(
    area: Area, hint: str, spelled: str | None, expected: tuple[str, float] | None
) -> None:
    async with recorded() as client:
        found = await places.resolve(hint, area, client, "mr-IN", written=True, spelled=spelled)
    if expected is None:
        assert found.place.unlocated and found.how == "none"  # listed, never drawn at the town centre
        return
    name, distance = expected
    assert found.place.approx and not found.place.unlocated and found.place.name == name
    assert places.km(area.lat, area.lng, found.place.lat, found.place.lng) == pytest.approx(
        distance, abs=0.06
    )


@pytest.mark.parametrize(("hint", "town", "expected"), [
    ("near Namdoshi petrol pump, Ring Road", "Phaltan", ["namdoshi petrol pump", "ring road"]),
    ("Shop 4, Lakshmi Complex, near ST Stand", "Phaltan", ["lakshmi complex", "st stand"]),
    ("Main Road, Phaltan, Dist. Satara 415523", "Phaltan", []),  # nothing that says which
    ("ता. फलटण, जि. सातारा", "Phaltan", []),
    ("भिगवण चौक जवळ, बारामती", "Baramati", ["भिगवण चौक"]),
    ("காந்திபுரம் சந்திப்பு அருகில்", "Coimbatore", ["காந்திபுரம் சந்திப்பு"]),
    ("ಗಾಂಧಿನಗರ ಹತ್ತಿರ", "Mysuru", ["ಗಾಂಧಿನಗರ"]),
    ("बस स्टैंड के पास, इंदौर", "Indore", ["बस स्टैंड"]),
])  # fmt: skip
def test_the_landmarks_in_an_address(hint: str, town: str, expected: list[str]) -> None:
    assert places.pieces(hint, town) == expected


@pytest.mark.parametrize(("piece", "name", "same"), [
    ("भिगवण चौक", "Bhigwan chowk", True),  # any script
    ("मोती चौक", "Moti Chowk", True),
    ("ಗಾಂಧಿನಗರ", "Gandhinagar", True),
    ("Shivaji Maharaj Chowk", "Chhatrapati Shivaji Maharaj Chowk", True),  # honorifics aside
    ("Shivaji Maharaj Chowk", "Shivaji Nagar", False),  # another kind of place
    ("Bhigwan Chowk", "Bhigwan Road", False),
    ("Ded Chowk", "Mahaveer Chowk", False),  # another name
    ("Ded Chowk", "Ded chowk", True),
    ("Ded Chowk", "Dudh Dairy", False),  # one sound alike is not enough
    ("ಗಾಂಧಿನಗರ", "Gandhi Bazaar", False),
    ("st stand", "Baramati Bus Stand", True),  # a town has one
    ("lakshmi complex", "Lakshmi Road", False),
])  # fmt: skip
def test_same_landmark(piece: str, name: str, same: bool) -> None:
    assert places.same_landmark(piece, name) is same


COIMBATORE = Area(name="Coimbatore", lat=11.0168, lng=76.9558, radius_km=5)


async def test_a_spelling_finds_a_landmark_in_any_language_but_must_say_the_same_name() -> None:
    junction = feature("Gandhipuram Junction", 11.0183, 76.9662, "highway=traffic_signals")
    hall = feature("Town Hall", 10.9940, 76.9610, "amenity=townhall")
    said = "காந்திபுரம் சந்திப்பு அருகில்"
    async with photon({"Gandhipuram Junction": [junction], "Town Hall": [hall]}) as client:
        found = await places.resolve(
            said, COIMBATORE, client, "ta-IN", written=True, spelled="Gandhipuram Junction"
        )
        assert found.place.name == "Gandhipuram Junction" and found.place.approx
        # A spelling that names another place isn't asked, and isn't believed.
        found = await places.resolve(said, COIMBATORE, client, "ta-IN", written=True, spelled="Town Hall")
        assert found.place.unlocated


async def test_the_town_itself_is_no_landmark() -> None:
    mysuru = Area(name="Mysuru", lat=12.3052, lng=76.6552, radius_km=5)
    town = feature("Mysuru", 12.3052, 76.6552, "place=city")
    async with photon({"ಮೈಸೂರು": [town], "Mysore": [town]}) as client:
        found = await places.resolve("ಮೈಸೂರು", mysuru, client, "kn-IN", written=True, spelled="Mysore")
    assert found.place.unlocated  # never at the town centre as if it were known


async def test_written_words_get_no_sound_alike_and_no_guess() -> None:
    asked: list[str] = []
    async with recorded(asked) as client:
        found = await places.resolve("Ded Chowk", PHALTAN, client, "mr-IN", written=True)
    # Heard, "Ded" might have been a sound-alike of ours, and 105B would choose: written, it is what it says.
    assert found.how == "none" and found.candidates == []
    assert asked == ["ded chowk @ 17.99,74.43", "Ded Chowk @ India"]


async def page_shop(area: Area, landmark: str, spelled: str | None, client: httpx.AsyncClient):  # noqa: ANN201
    number = normalise_phone("9000000001")
    assert number
    text = f"Good Mobile, {landmark}. Call 9000000001. {area.name}"
    page = web.Page("https://example.com/good", "example.com", text, {number: text}, False)
    row = web.Contact(
        page=0, name="Good Mobile", phone="9000000001", landmark_or_area=landmark,
        landmark_in_english=spelled, is_shop_contact=True, sells=True,
    )  # fmt: skip
    lookup = web.Lookup(WebCache(FileStore(Path("/nonexistent"))))
    return await web.verified(row, page, area, "mr-IN", client, Meter(), lookup), lookup


async def test_a_web_shop_in_a_town_of_no_list_comes_out_near_its_landmark() -> None:
    async with recorded() as client:
        shop, _ = await page_shop(BARAMATI, "भिगवण चौक जवळ", "Near Bhigwan Chowk", client)
    assert shop and shop.approx and not shop.unlocated
    assert places.km(BARAMATI.lat, BARAMATI.lng, shop.lat, shop.lng) == pytest.approx(0.7, abs=0.06)


async def test_a_web_shop_whose_landmark_isnt_found_stays_unlocated() -> None:
    async with recorded() as client:
        shop, _ = await page_shop(PHALTAN, "Ded Chowk", None, client)
    assert shop and shop.unlocated and not shop.approx


async def test_a_landmark_found_farther_than_10_km_still_drops_the_shop() -> None:
    lonand = feature("Lonand", 18.0414, 74.1866, "place=town")
    lonand["properties"] |= {"state": "Maharashtra", "osm_type": "N", "osm_id": 1}
    async with photon({"Lonand": [lonand]}) as client:
        shop, lookup = await page_shop(PHALTAN, "Lonand", None, client)
    assert shop is None and lookup.drops["over 10 km"] == 1  # 26 km: a shop in another town
