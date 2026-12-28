"""What the map draws from `GET /api/real-search/{id}`: positions, ids, referral threads, English, connected
(backend-17). Everything on the test transports; numbers like +919000000001."""

import re

import pytest
from fastapi.testclient import TestClient
from test_real_search import BODY, hook, start
from test_requests import SECRET, World, invite_link, shop_at
from test_webshops import PREVIEW, TOWN, Results, contact, mobile

from reachable.phone import guard

pytest_plugins = ["test_requests", "test_webshops"]


def private(text: str) -> None:
    """No phone number and no page URL, anywhere in a response."""
    bare = re.sub(r"\b(?:rs|req|web|run)_[\w-]+|osm-[nwr]\d+|\d+\.\d+", "", text)  # our ids, positions
    assert not re.search(r"\d{5}", bare), "a number"
    assert "http" not in text and "/9000" not in text, "a URL"


def test_positions_ids_and_the_origin(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    path, h = start(client, world, 2)
    s = client.get(path, headers=h).json()
    assert s["origin"] == {"lat": BODY["place"]["lat"], "lng": BODY["place"]["lng"]}
    [call] = s["calls"]
    assert call["shop_id"] == "osm-n1" and (call["lat"], call["lng"]) == (18.449, 73.858)  # nearest first
    assert (call["approx"], call["unlocated"], call["referred_from"]) == (False, False, None)
    hook(client, world, monkeypatch)
    s = client.get(path, headers=h)
    private(s.text)
    first, second = s.json()["calls"]
    assert first["status"] == "done" and second["shop_id"] == "osm-n2"


def test_connected_once_the_shopkeeper_answers(client: TestClient, world: World) -> None:
    path, h = start(client, world, 1)
    assert client.get(path, headers=h).json()["calls"][0]["status"] == "calling"  # ringing
    run_id = world.placed[0]["webhook_config"]["metadata"]["run_id"]
    said = client.post(
        "/api/phone/verdict", headers={guard.SECRET_HEADER: SECRET},
        json={"run_id": run_id, "has_item": "yes", "price_inr": "2800"},
    )  # fmt: skip
    assert said.status_code == 200
    s = client.get(path, headers=h).json()
    assert s["status"] == "calling" and (s["calls"][0]["status"], s["calls"][0]["reached"]) == (
        "connected",
        True,
    )
    assert s["calls"][0]["has_item"] == "unknown"  # the agent's hint is no verdict


def test_english_under_the_original(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    path, h = start(client, world, 1, lang="mr-IN")
    hook(client, world, monkeypatch, price=2800)
    call = client.get(path, headers=h).json()["calls"][0]
    assert call["line"] != call["line_en"] and "2,800" in call["line_en"] and "has it" in call["line_en"]
    # A phone run glosses no turn yet, so no turn has English: the page shows the verdict's.
    assert call["transcript"] and not any("text_en" in turn for turn in call["transcript"])


def test_an_english_line_has_no_second_english(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    path, h = start(client, world, 1)
    hook(client, world, monkeypatch, price=2800)
    assert "line_en" not in client.get(path, headers=h).json()["calls"][0]


def test_a_referral_says_whose_call_it_came_from(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    path, h = start(client, world, 2)
    world.near = [shop_at(99, 18.45, 73.858, name="Patil Tools", phone="+919000000009")]
    run_id = world.placed[0]["webhook_config"]["metadata"]["run_id"]
    client.post(
        "/api/phone/referral", headers={guard.SECRET_HEADER: SECRET},
        json={"run_id": run_id, "name": "Patil Tools", "place_hint": "Katraj"},
    )  # fmt: skip
    hook(client, world, monkeypatch)
    s = client.get(path, headers=h)
    private(s.text)
    first, referred = s.json()["calls"]
    assert referred["shop"] == "Patil Tools" and referred["shop_id"] is None
    assert referred["referred_from"] == first["request_id"] and first["referred_from"] is None
    assert (referred["lat"], referred["lng"], referred["approx"]) == (18.45, 73.858, False)  # its OSM point


def test_a_referred_shop_with_no_number_keeps_the_place_it_was_said_to_be(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    path, h = start(client, world, 2)
    world.near = []  # nobody by that name on OpenStreetMap
    run_id = world.placed[0]["webhook_config"]["metadata"]["run_id"]
    client.post(
        "/api/phone/referral", headers={guard.SECRET_HEADER: SECRET},
        json={"run_id": run_id, "name": "Patil Tools", "place_hint": "Katraj"},
    )  # fmt: skip
    hook(client, world, monkeypatch)
    s = client.get(path, headers=h).json()
    [skipped] = [row for row in s["skipped"] if row["shop"] == "Patil Tools"]
    assert skipped["approx"] and not skipped["unlocated"]  # Katraj, roughly, where the referral put it
    assert skipped["lat"] == pytest.approx(18.448, abs=0.001) and skipped["road_km"] is None
    assert skipped["shop_id"] is None and skipped["referred_from"] == s["calls"][0]["request_id"]


def test_web_rows_on_the_map(
    client: TestClient, world: World, results: Results, monkeypatch: pytest.MonkeyPatch
) -> None:
    world.near = [mobile()]
    results.pages = ["फलटण Good Mobile, Market +91 90000 00004", "फलटण Far Mobile, Ded Chowk 9000000003"]
    results.rows = [
        contact("Good Mobile", "9000000004", landmark_or_area="Market"),
        contact("Far Mobile", "9000000003", page=1, landmark_or_area="Ded Chowk"),
    ]

    async def resolve(hint: str, *args: object, **kwargs: object):  # noqa: ANN202
        from reachable.events import Place
        from reachable.places import Resolved

        assert kwargs["written"] is True
        if hint == "Market":
            market = Place(name="Market", lat=TOWN.lat + 0.01, lng=TOWN.lng, approx=True)
            return Resolved(market, hint, [], "photon")
        return Resolved(Place(name=hint, lat=TOWN.lat, lng=TOWN.lng, unlocated=True), hint, [], "none")

    from reachable.requests import webshops

    monkeypatch.setattr(webshops.places, "resolve", resolve)
    _, h = invite_link(client)
    place = {"label": TOWN.name, "lat": TOWN.lat, "lng": TOWN.lng}
    asked = {"item": "iPhone 17 256GB", "lang": "mr-IN", "place": place}
    shops = client.post(PREVIEW, headers=h, json=asked).json()["shops"]
    ids = [shop["id"] for shop in shops]
    body = asked | {"consent": True, "shop_ids": ids[1:]}
    created = client.post("/api/real-search", headers=h, json=body).json()
    path, token = "/api/real-search/" + created["id"], {"X-Request-Token": created["token"]}
    hook(client, world, monkeypatch)
    s = client.get(path, headers=token)
    private(s.text)
    near, unknown = s.json()["calls"]
    assert near["shop_id"] == ids[1] and near["approx"] and near["lat"] == pytest.approx(TOWN.lat + 0.01)
    assert (
        unknown["shop_id"] == ids[2]
        and unknown["unlocated"]
        and "lat" not in unknown
        and "lng" not in unknown
    )
    assert unknown["road_km"] is None and near["source_domain"] == "example.com"
