"""Web discovery uses only synthetic page excerpts and mocked network transports."""

import json
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from test_real_search import hook
from test_requests import OWNED, World, invite_link, shop_at

from reachable.events import Place
from reachable.phone import routes
from reachable.phone.registry import digest
from reachable.requests import webshops as web
from reachable.store import FileStore
from reachable.usage import Meter

pytest_plugins = ["test_requests"]
TOWN = Place(name="Phaltan", lat=17.9917, lng=74.4318)
BODY = {
    "item": "iPhone 17 256GB",
    "lang": "mr-IN",
    "place": {"label": TOWN.name, "lat": TOWN.lat, "lng": TOWN.lng},
}
PREVIEW = "/api/real-search/shops"


def contact(name: str, phone: str, **changes: Any) -> dict:  # noqa: ANN401
    return {
        "page": 0,
        "name": name,
        "phone": phone,
        "landmark_or_area": None,
        "is_shop_contact": True,
        "sells": True,
        **changes,
    }


class Results:
    def __init__(self, world: World) -> None:
        self.world = world
        self.credits = 2
        self.searches = 0
        self.queries = ["फलटण मोबाईल शॉप संपर्क"]
        self.pages = ["फलटण Good Mobile +91 90000 00001"]
        self.rows = [contact("Good Mobile", "9000000001")]
        self.fail = False

    def __call__(self, req: httpx.Request) -> httpx.Response:
        if req.url.host == "api.tavily.com":
            self.searches += 1
            assert req.headers["authorization"] == "Bearer fixture"
            data = json.loads(req.content)
            assert data["search_depth"] == "advanced" and data["country"] == "india"
            assert (
                data["include_usage"] and data["include_raw_content"] == "text" and data["max_results"] == 20
            )
            if self.fail:
                raise httpx.ReadTimeout("no reply")
            return httpx.Response(
                200,
                json={
                    "usage": {"credits": self.credits},
                    "results": [
                        {"url": "https://www.example.com/9000000001", "content": "", "raw_content": p}
                        for p in self.pages
                    ],
                },
            )
        if req.url.path.endswith("/chat/completions"):
            props = json.loads(req.content)["tools"][0]["function"]["parameters"]["properties"]
            if "queries" in props or "shops" in props:
                reply = {"queries": self.queries} if "queries" in props else {"shops": self.rows}
                call = {"function": {"arguments": json.dumps(reply)}}
                return httpx.Response(
                    200,
                    json={
                        "usage": {"prompt_tokens": 10, "completion_tokens": 5},
                        "choices": [{"message": {"tool_calls": [call]}}],
                    },
                )
        return self.world(req)

    def client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(transport=httpx.MockTransport(self))


@pytest.fixture
def results(world: World, monkeypatch: pytest.MonkeyPatch) -> Results:
    data = Results(world)
    monkeypatch.setenv("REACHABLE_WEB_LOOKUP", "tavily")
    monkeypatch.setenv("TAVILY_API_KEY", "fixture")
    monkeypatch.setenv("REACHABLE_WEB_CREDITS_PER_DAY", "60")
    monkeypatch.setattr(routes, "outside", data.client)
    return data


@pytest.fixture
def cache(tmp_path: Path) -> web.WebCache:
    return web.WebCache(FileStore(tmp_path))


@pytest.mark.parametrize("setting,key", [("off", "fixture"), ("tavily", "")])
async def test_disabled(results: Results, monkeypatch: pytest.MonkeyPatch, setting: str, key: str) -> None:
    monkeypatch.setenv("REACHABLE_WEB_LOOKUP", setting)
    monkeypatch.setenv("TAVILY_API_KEY", key)
    async with results.client() as client:
        meter = Meter()
        assert not await web.find("phone", TOWN, "mr-IN", client, meter)
        assert not meter.used["agent"] and not results.searches


async def test_page_evidence(results: Results, cache: web.WebCache) -> None:
    results.pages += [
        "Pune Other 9000000002",
        "Phaltan " + " ".join(f"Branch Pune 90000000{i:02}" for i in range(10, 60)),
    ]
    results.rows += [
        contact("Wrong page", "9000000002"),
        contact("Made up", "9000000003"),
        contact("Invalid", "1000000000"),
        contact("Other", "9000000002", page=1),
        contact("Finance", "9000000010", page=2),
        contact("Head office", "9000000001", is_shop_contact=False),
        contact("Wrong kind", "9000000001", sells=False),
        contact("Duplicate", "9000000001"),
    ]
    lookup = web.Lookup(cache)
    async with results.client() as client:
        [shop] = await web.find("phone", TOWN, "mr-IN", client, Meter(), lookup=lookup)
    assert shop.name == "Good Mobile" and shop.unlocated
    assert lookup.drops["invalid or absent from page"] == 3
    assert lookup.drops["ambiguous directory entry"] == 1
    assert lookup.drops["town not verified"] == lookup.drops["wrong kind"] == 1
    assert lookup.drops["duplicate"] == lookup.drops["not a shop contact"] == 1


async def test_credit_cap_and_cache(results: Results, cache: web.WebCache) -> None:
    await cache.spend(web.day(), 58)
    async with results.client() as client:
        meter = Meter()
        results.queries += ["more", "last"]
        shops = await web.find("phone", TOWN, "mr-IN", client, meter, lookup=web.Lookup(cache))
        assert shops and meter.used["agent"]["tavily_credits"] == 2 and meter.used["agent"]["llm_calls"] == 2
        again = web.Lookup(cache)
        assert await web.find("iPhone", TOWN, "mr-IN", client, Meter(), lookup=again) == shops
        assert again.web == "cached" and again.left == 0
        miss = web.Lookup(cache)
        assert not await web.find("drill", TOWN, "mr-IN", client, Meter(), lookup=miss)
        assert miss.web == "cap" and results.searches == 1
        await cache.stop(digest("9000000001"), "owner")
        assert not await web.find("phone", TOWN, "mr-IN", client, Meter(), lookup=web.Lookup(cache))


def mobile() -> dict:
    return shop_at(1, TOWN.lat, TOWN.lng, shop="mobile_phone", name="Local 9000000002", phone="9000000002")


def test_preview_then_order(
    client: TestClient, world: World, results: Results, monkeypatch: pytest.MonkeyPatch
) -> None:
    world.near = [mobile(), shop_at(2, TOWN.lat, TOWN.lng, name="Hardware", phone="9000000003")]
    assert client.post(PREVIEW, json=BODY).status_code == 403 and not results.searches
    _, h = invite_link(client)
    results.credits = 1
    res = client.post(PREVIEW, headers=h, json=BODY)
    assert res.status_code == 200
    assert "900000" not in res.text and "phone" not in res.text.lower()
    data = res.json()
    osm, shop = data["shops"]
    assert osm["source"] == "osm" and shop["source"] == "web" and shop["source_domain"] == "example.com"
    assert shop["unlocated"] and "lat" not in shop and "road_km" not in shop
    assert data["web"] == "used" and data["credits_left_today"] == 59
    assert client.post(PREVIEW, headers=h, json=BODY).json()["web"] == "cached"
    assert not world.placed
    ids = [shop["id"], "unknown", shop["id"], osm["id"]]
    created = client.post(
        "/api/real-search", headers=h, json=BODY | {"shop_ids": ids, "consent": True}
    ).json()
    assert results.searches == 1
    assert world.placed[0]["user_config"]["user_phone_number"] == "+919000000001"
    hook(client, world, monkeypatch)
    assert world.placed[1]["user_config"]["user_phone_number"] == "+919000000002"
    status = client.get("/api/real-search/" + created["id"], headers={"X-Request-Token": created["token"]})
    assert "900000" not in status.text
    first, second = status.json()["calls"]
    assert first["source"] == "web" and first["source_domain"] == "example.com" and first["road_km"] is None
    assert second["source"] == "osm"
    assert "web" in [r["source"] for r in client.get("/api/owner/requests", headers=OWNED).json()["requests"]]
    assert not client.post(PREVIEW, headers=h, json=BODY).json()["shops"]


def test_dedup_and_failure(client: TestClient, world: World, results: Results) -> None:
    _, h = invite_link(client)
    world.near = [mobile()]
    results.pages[0] += " Local 9000000002"
    results.rows = [contact("Also local", "9000000002")]
    [shop] = client.post(PREVIEW, headers=h, json=BODY).json()["shops"]
    assert shop["source"] == "osm"
    results.fail = True
    reply = client.post(PREVIEW, headers=h, json=BODY | {"lang": "en-IN"}).json()
    assert reply["shops"] == [shop] and reply["web"] == "failed"


def test_preview_closed_and_unknown_ids(
    client: TestClient, world: World, results: Results, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, h = invite_link(client)
    reply = client.post(
        "/api/real-search", headers=h, json=BODY | {"consent": True, "shop_ids": ["web_unknown"]}
    )
    assert reply.status_code == 201 and not world.placed and not results.searches
    monkeypatch.setattr(web.guard, "ist_time", lambda: "08:59")
    assert client.post(PREVIEW, headers=h, json=BODY).status_code == 409
    assert not results.searches


def test_shop_identity() -> None:
    for generic in ("फलटण", "मोबाईल", "Mobile Store", "टर अँड इलेक्ट्रॉनिक्स"):
        assert not web.named_shop(generic, "Phaltan")
    for name in ("माळी मोबाईल", "SS MOBILE", "Aniket mobile"):
        assert web.named_shop(name, "Phaltan")


def test_osm_sufficient(client: TestClient, world: World, results: Results) -> None:
    _, h = invite_link(client)
    world.near = [
        shop_at(i, TOWN.lat, TOWN.lng, shop="electronics", name=f"Electronics {i}", phone=f"900000000{i}")
        for i in range(1, 8)
    ]
    data = client.post(PREVIEW, headers=h, json=BODY).json()
    assert len(data["shops"]) == 7 and not results.searches and not world.placed


def test_landmark_requires_permission(
    client: TestClient, world: World, results: Results, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, h = invite_link(client)
    results.pages = ["Good Mobile Market 9000000001", "Far Mobile Castle 9000000002"]
    results.rows[0]["landmark_or_area"] = "Market"
    results.rows.append(contact("Far Mobile", "9000000002", page=1, landmark_or_area="Castle"))

    async def resolve(hint: str, *args: object, **kwargs: object) -> web.places.Resolved:
        point = Place(name=hint, lat=TOWN.lat + (0.06 if hint == "Market" else 0.11), lng=TOWN.lng)
        return web.places.Resolved(point, hint, [], "photon")

    monkeypatch.setattr(web.places, "resolve", resolve)
    [shop] = client.post(PREVIEW, headers=h, json=BODY).json()["shops"]
    assert shop["approx"] and not shop["unlocated"] and shop["road_km"] > 5
    row = client.post("/api/real-search", headers=h, json=BODY | {"consent": True}).json()
    path = "/api/real-search/" + row["id"]
    token = {"X-Request-Token": row["token"]}
    assert client.get(path, headers=token).json()["status"] == "asking" and not world.placed
    reply = client.post(path + "/answer", headers=token, json={"proposal_id": "farther", "accepted": True})
    assert reply.json()["calls"][0]["source"] == "web" and len(world.placed) == 1


def test_unlocated_summary(client: TestClient, results: Results, monkeypatch: pytest.MonkeyPatch) -> None:
    _, h = invite_link(client)
    row = client.post("/api/real-search", headers=h, json=BODY | {"consent": True}).json()
    hook(client, results.world, monkeypatch, 2000)
    status = client.get("/api/real-search/" + row["id"], headers={"X-Request-Token": row["token"]}).json()
    assert status["deal"]["road_km"] is None
    line = status["deal"]["line"]
    assert "2,000" in line and "किमी" not in line and "None" not in line


async def test_head_office_even_if_model_agrees(results: Results, cache: web.WebCache) -> None:
    results.pages = ["Phaltan Good Mobile Head office 9000000001"]
    async with results.client() as client:
        lookup = web.Lookup(cache)
        assert not await web.find("phone", TOWN, "mr-IN", client, Meter(), lookup=lookup)
        assert lookup.drops["central contact"] == 1


def test_hours_rechecked_between_calls(
    client: TestClient, world: World, results: Results, monkeypatch: pytest.MonkeyPatch
) -> None:
    world.near = [mobile()]
    _, h = invite_link(client)
    row = client.post("/api/real-search", headers=h, json=BODY | {"consent": True}).json()
    assert len(world.placed) == 1
    monkeypatch.setattr(web.guard, "ist_time", lambda: "20:30")
    hook(client, world, monkeypatch)
    status = client.get("/api/real-search/" + row["id"], headers={"X-Request-Token": row["token"]}).json()
    assert status["reason"] == "shops_closed" and len(world.placed) == 1
