"""Voice Agents and Overpass run entirely on the test transport."""

import asyncio
import json

import httpx
import pytest
from fastapi.testclient import TestClient
from test_requests import OWNED, SECRET, TRANSCRIPT, World, invite_link, shop_at

from reachable.call.verdict import Verdict
from reachable.phone import guard, routes

pytest_plugins = ["test_requests"]

BODY = {
    "item": "drill",
    "budget_inr": 3000,
    "consent": True,
    "lang": "en-IN",
    "place": {"label": "Katraj", "lat": 18.448, "lng": 73.858},
}


def start(
    client: TestClient, world: World, size: int = 3, per_day: int = 21, **extra: object
) -> tuple[str, dict[str, str]]:
    world.near = [
        shop_at(i, 18.448 + i / 1000, 73.858, name=f"Shop {i}", phone=f"+9190000000{i:02}")
        for i in range(size, 0, -1)
    ]
    _, headers = invite_link(client, per_day)
    res = client.post("/api/real-search", headers=headers, json=BODY | extra)
    assert res.status_code == 201, res.text
    row = res.json()
    path = "/api/real-search/" + row["id"]
    assert row["status_url"] == path[4:] + "#t=" + row["token"]
    return path, {"X-Request-Token": row["token"]}


def hook(
    client: TestClient,
    world: World,
    monkeypatch: pytest.MonkeyPatch,
    price: int | None = None,
    *,
    miss: bool = False,
    index: int = -1,
) -> None:
    async def judge(*args: object, **kwargs: object) -> tuple[Verdict, int | None]:
        return Verdict("no" if price is None else "yes", 0.99), price

    monkeypatch.setattr(routes, "judge_call", judge)
    meta = world.placed[index]["webhook_config"]["metadata"]
    res = client.post(
        "/api/phone/ended",
        json={
            "webhook_config": {"metadata": meta},
            "interaction_transcript": TRANSCRIPT,
            "status": "busy" if miss else "connected",
        },
    )
    assert res.status_code == 200, res.text


def test_budget_and_webhook_replays(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("REACHABLE_PHONE_CALLS_PER_DAY", "50")
    path, h = start(client, world, 7)
    assert client.get(path).status_code == 404
    assert len(world.placed) == 1
    hook(client, world, monkeypatch)
    assert len(world.placed) == 2
    hook(client, world, monkeypatch, 100, index=0)
    assert len(world.placed) == 2
    hook(client, world, monkeypatch, 4100)
    hook(client, world, monkeypatch, miss=True)
    hook(client, world, monkeypatch, 3600)
    hook(client, world, monkeypatch, 3000)
    res = client.get(path, headers=h)
    s = res.json()
    assert s["deal"]["shop"] == "Shop 5" and s["status"] == "done"
    assert s["best_over"]["price_inr"] == 3600 and s["calls"][2]["has_item"] == "unknown"
    assert s["calls"][0]["transcript"] and "900000" not in res.text
    assert client.get(path + "/recording", headers=h).status_code == 404
    hook(client, world, monkeypatch, 50)
    assert len(world.placed) == 5 and client.get(path, headers=h).json() == s
    assert client.get("/api/owner/requests", headers=OWNED).json()["searches"][0]["deal"] == s["deal"]


@pytest.mark.parametrize(
    "env,per_day,count,reason",
    [
        ("50", 21, 7, "search_cap"),
        ("50", 1, 1, "invite_cap"),
        ("1", 5, 1, "daily_cap"),
        ("off", 5, 0, "real_calls_off"),
    ],
)
def test_caps(
    client: TestClient,
    world: World,
    monkeypatch: pytest.MonkeyPatch,
    env: str,
    per_day: int,
    count: int,
    reason: str,
) -> None:
    monkeypatch.setenv("REACHABLE_REAL_CALLS" if env == "off" else "REACHABLE_PHONE_CALLS_PER_DAY", env)
    path, h = start(client, world, 9, per_day)
    for _ in range(count):
        hook(client, world, monkeypatch)
    s = client.get(path, headers=h).json()
    assert len(world.placed) == count and s["status"] == "stopped" and s["reason"] == reason


def test_skip_and_widen_only_with_consent(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    start(client, world, 1)
    hook(client, world, monkeypatch, 2500)
    path, h = start(client, world, 1)
    s = client.get(path, headers=h).json()
    assert s["status"] == "asking" and "week" in s["skipped"][0]["reason"]
    assert len(world.placed) == 1 and not s["calls"]
    world.near = [shop_at(111, 18.51, 73.858, name="Far", phone="+919000000009")]
    body = {"proposal_id": "farther", "accepted": True}
    s = client.post(path + "/answer", json=body, headers=h).json()
    assert s["status"] == "asking" and len(world.placed) == 1  # found, not called
    shops = s["questions"][0]["shops"]
    assert s["questions"][0]["kind"] == "choose" and [x["name"] for x in shops] == ["Far"]
    assert "9000000009" not in json.dumps(s) and 'phone": "' not in json.dumps(s)
    assert client.post(path + "/answer", json=body, headers=h).status_code == 409
    pick = {"proposal_id": "choose", "accepted": True, "shop_ids": []}
    assert client.post(path + "/answer", json=pick, headers=h).status_code == 400
    pick["shop_ids"] = [shops[0]["id"]]
    assert client.post(path + "/answer", json=pick, headers=h).json()["status"] == "calling"
    hook(client, world, monkeypatch)
    assert len(world.placed) == 2 and client.get(path, headers=h).json()["reason"] == "exhausted"


@pytest.mark.parametrize(
    "hint,lat,automatic", [("Katraj", 18.45, True), ("Katraj", 18.51, False), ("कॅटरज", 18.45, False)]
)
def test_referrals(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch, hint: str, lat: float, automatic: bool
) -> None:
    path, h = start(client, world, 2)
    world.near = [shop_at(99, lat, 73.858, name="Patil Tools", phone="+919000000009")]
    run_id = world.placed[0]["webhook_config"]["metadata"]["run_id"]
    client.post(
        "/api/phone/referral",
        headers={guard.SECRET_HEADER: SECRET},
        json={"run_id": run_id, "name": "Patil Tools", "place_hint": hint},
    )
    hook(client, world, monkeypatch)
    assert len(world.placed) == 2
    if not automatic:
        assert world.placed[1]["user_config"]["user_phone_number"] == "+919000000002"
        hook(client, world, monkeypatch)
        s = client.get(path, headers=h).json()
        q = next(q for q in s["questions"] if q["kind"] == "referral")
        assert (
            client.post(
                path + "/answer", headers=h, json={"proposal_id": q["proposal_id"], "accepted": True}
            ).status_code
            == 200
        )
    assert world.placed[-1]["user_config"]["user_phone_number"] == "+919000000009"
    assert "Shop 1 said you might have it." in world.placed[-1]["app_config"]["agent_variables"]["intro"]


def test_timeout_then_late_hook(client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    from datetime import timedelta

    from reachable.requests import real

    path, h = start(client, world)
    monkeypatch.setattr(real, "DEADLINE", timedelta(0))
    assert client.get(path, headers=h).json()["calls"][0]["status"] == "failed"
    monkeypatch.setattr(real, "DEADLINE", timedelta(minutes=4))
    hook(client, world, monkeypatch, 100, index=0)
    assert len(world.placed) == 2 and not client.get(path, headers=h).json()["deal"]


def test_invite_and_tick(client: TestClient, world: World) -> None:
    assert client.post("/api/real-search", json=BODY).status_code == 403
    _, h = invite_link(client)
    for consent in [False, 1, "true"]:
        assert client.post("/api/real-search", headers=h, json=BODY | {"consent": consent}).status_code == 400
    assert not world.placed


def test_permanent_stop_and_search_versions(client: TestClient, world: World) -> None:
    from reachable.api.app import app
    from reachable.requests.searches import Searches

    path, h = start(client, world, 1)
    first = client.get(path, headers=h).json()
    req = first["calls"][0]["request_id"]
    assert client.post("/api/owner/stops", json={"request_id": req}, headers=OWNED).status_code == 200
    path, h = start(client, world, 2)
    row = client.get(path, headers=h).json()
    assert "asked not" in row["skipped"][0]["reason"]
    assert row["calls"][0]["shop"] == "Shop 2"

    async def race() -> None:
        repo = Searches(app.state.store)
        a, b = await repo.get(row["id"]), await repo.get(row["id"])
        assert a and b and await repo.save(a)
        assert not await repo.save(b)

    asyncio.run(race())


@pytest.mark.parametrize("budget,expected", [(None, "done"), (3000, "calling")])
def test_price_missing(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch, budget: int | None, expected: str
) -> None:
    path, h = start(client, world, budget_inr=budget)

    async def yes(*args: object, **kwargs: object) -> tuple[Verdict, None]:
        return Verdict("yes", 0.99), None

    monkeypatch.setattr(routes, "judge_call", yes)
    meta = world.placed[0]["webhook_config"]["metadata"]
    client.post(
        "/api/phone/ended",
        json={
            "webhook_config": {"metadata": meta},
            "interaction_transcript": TRANSCRIPT,
            "status": "connected",
        },
    )
    assert client.get(path, headers=h).json()["status"] == expected


def test_no_matching_numbers(client: TestClient, world: World) -> None:
    path, headers = start(client, world, item="iPhone 17")
    status = client.get(path, headers=headers).json()
    assert status["reason"] == "no_numbers" and "No calls" in status["message"]
    assert not world.placed


def test_call_hours(client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    _, h = invite_link(client)
    monkeypatch.setattr(guard, "ist_time", lambda: "09:00")
    assert guard.shops_open()
    monkeypatch.setattr(guard, "ist_time", lambda: "20:30")
    res = client.post("/api/real-search", headers=h, json=BODY)
    assert res.status_code == 409 and res.json()["error"]["code"] == "shops_closed"
    assert not world.placed
    res = client.post("/api/phone/call", headers=OWNED, json={"phone": "9000000001", "item": "drill"})
    assert res.status_code == 201 and len(world.placed) == 1


def test_farther_also_looks_on_the_web_for_the_next_town(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    from reachable.requests import real
    from reachable.requests.webcache import WebShop

    asked: list[str] = []

    async def find(item: str, place: object, lang: str, *args: object, **kwargs: object) -> list[WebShop]:
        asked.append(getattr(place, "name", ""))
        if getattr(place, "name", "") != "Ambegaon":
            return []
        shop = WebShop(
            osm_id="web-1",
            name="Ambegaon Tools",
            address=None,
            lat=18.50,
            lng=73.858,
            phone="+919000000011",
            source_url="https://example.in/a",
            source_domain="example.in",
            approx=False,
            unlocated=True,
        )
        return [shop]

    monkeypatch.setattr(real.webshops, "find", find)
    village = shop_at(300, 18.50, 73.858, name="Ambegaon", place="village")
    world.near = [village, shop_at(1, 18.449, 73.858, name="Shop 1", phone="+919000000001")]
    _, headers = invite_link(client, 21)
    row = client.post("/api/real-search", headers=headers, json=BODY).json()
    path, h = "/api/real-search/" + row["id"], {"X-Request-Token": row["token"]}
    world.near = [village]
    hook(client, world, monkeypatch)
    assert client.get(path, headers=h).json()["status"] == "asking"
    body = {"proposal_id": "farther", "accepted": True}
    s = client.post(path + "/answer", json=body, headers=h).json()
    q = s["questions"][0]
    assert s["status"] == "asking" and "Ambegaon" in asked and "Ambegaon" in q["message"]
    assert [x["name"] for x in q["shops"]] == ["Ambegaon Tools"] and q["shops"][0]["source"] == "web"
    pick = {"proposal_id": "choose", "accepted": True, "shop_ids": ["web-1"]}
    s = client.post(path + "/answer", json=pick, headers=h).json()
    assert s["status"] == "calling" and s["calls"][-1]["shop"] == "Ambegaon Tools"
    assert world.placed[-1]["user_config"]["user_phone_number"] == "+919000000011"


def test_farther_with_nothing_found_says_so(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    path, h = start(client, world, 1)
    world.near = []
    hook(client, world, monkeypatch)
    body = {"proposal_id": "farther", "accepted": True}
    s = client.post(path + "/answer", json=body, headers=h).json()
    assert s["status"] == "stopped" and s["reason"] == "none_farther" and len(world.placed) == 1


def test_choosing_none_of_the_farther_shops_calls_nobody(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    path, h = start(client, world, 1)
    world.near = [shop_at(111, 18.51, 73.858, name="Far", phone="+919000000009")]
    hook(client, world, monkeypatch)
    client.post(path + "/answer", json={"proposal_id": "farther", "accepted": True}, headers=h)
    s = client.post(path + "/answer", json={"proposal_id": "choose", "accepted": False}, headers=h).json()
    assert s["status"] == "done" and len(world.placed) == 1


def own_call(client: TestClient, headers: dict[str, str], phone: str, **extra: object):  # noqa: ANN201
    body = {k: v for k, v in BODY.items() if k != "consent"}
    return client.post(
        "/api/real-search/self",
        headers=headers,
        json=body | {"phone": phone, "consent": True, "own_number": True} | extra,
    )


def test_own_phone_rings_once_as_the_shop(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, headers = invite_link(client, 21)
    assert own_call(client, headers, "90000 00077", own_number=False).status_code == 400
    assert own_call(client, headers, "12345").status_code in (400, 422)
    row = own_call(client, headers, "+91 90000 00077").json()
    path, h = "/api/real-search/" + row["id"], {"X-Request-Token": row["token"]}
    assert world.placed[-1]["user_config"]["user_phone_number"] == "+919000000077"
    s = client.get(path, headers=h).json()
    assert (
        s["own_phone"] is True and s["calls"][0]["shop"] == "Your phone" and "9000000077" not in json.dumps(s)
    )
    hook(client, world, monkeypatch)
    s = client.get(path, headers=h).json()
    assert s["status"] == "done" and not s["questions"]  # never asks to look farther
    # Not a shop dial: the same number can test again today, and can still be called as a shop.
    assert own_call(client, headers, "9000000077").status_code == 201
    assert own_call(client, headers, "9000000077").status_code == 429
    assert own_call(client, headers, "9000000078").status_code == 409
    assert len(world.placed) == 2


@pytest.mark.parametrize(
    "until, expected",
    [
        ("", 409),
        ("2000-01-01T00:00:00+05:30", 409),
        ("2999-01-01T00:00:00", 409),
        ("2999-01-01T00:00:00+05:30", 201),
    ],
)
def test_own_phone_after_hours_is_scoped_to_consented_test_calls(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch, until: str, expected: int
) -> None:
    monkeypatch.setattr(guard, "ist_time", lambda: "23:00")
    monkeypatch.setenv("REACHABLE_SELF_CALL_ANYTIME_UNTIL", until)
    _, headers = invite_link(client, 21)
    for endpoint in ("/api/real-search/shops", "/api/real-search"):
        body = (
            BODY
            if endpoint == "/api/real-search"
            else {key: val for key, val in BODY.items() if key not in ("budget_inr", "consent")}
        )
        res = client.post(endpoint, headers=headers, json=body)
        assert res.status_code == 409 and res.json()["error"]["code"] == "shops_closed"
    assert own_call(client, headers, "9000000077", consent=False).status_code == 400
    assert own_call(client, {}, "9000000077").status_code in (401, 403)
    assert not world.placed
    res = own_call(client, headers, "9000000077")
    assert res.status_code == expected
    if expected == 201:
        assert len(world.placed) == 1
        assert world.placed[0]["user_config"]["user_phone_number"] == "+919000000077"
    else:
        assert res.json()["error"]["code"] == "shops_closed" and not world.placed


def test_own_phone_needs_an_invite(client: TestClient) -> None:
    assert own_call(client, {}, "9000000077").status_code in (401, 403)


def test_own_recording_is_private_and_matches_the_exact_run(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, invite = invite_link(client, 5)
    started = own_call(client, invite, "9000000077").json()
    path = f"/api/real-search/{started['id']}/recording"
    headers = {"X-Request-Token": started["token"]}
    assert client.get(path, headers=headers).status_code == 404  # still calling
    hook(client, world, monkeypatch, price=2800)  # an existing webhook without a recording ID

    run_id = world.placed[0]["webhook_config"]["metadata"]["run_id"]
    interaction_id = "20261229/fake-recording-01"
    matches = False
    recording_status = 200
    requested: list[httpx.Request] = []

    def analytics(request: httpx.Request) -> httpx.Response:
        requested.append(request)
        assert request.url.host == "apps.sarvam.ai"
        assert request.headers["X-API-Key"] == "va-key-for-tests"
        if request.url.path.endswith("/interactions"):
            assert {"field": "agent_variables.run_id", "operator": "equals", "value": run_id} in json.loads(
                request.url.params["filter_conditions"]
            )
            return httpx.Response(
                200,
                json={
                    "total": 1,
                    "items": [
                        {
                            "interaction_id": interaction_id,
                            "agent_variables": {"run_id": run_id if matches else "another-run"},
                        }
                    ],
                },
            )
        assert request.url.path.endswith(f"/recordings/{interaction_id}")
        return httpx.Response(recording_status, content=b"RIFF-test", headers={"Content-Type": "audio/wav"})

    monkeypatch.setattr(
        routes, "outside", lambda: httpx.AsyncClient(transport=httpx.MockTransport(analytics))
    )
    assert client.get(path).status_code == 404
    assert client.get(path, headers={"X-Request-Token": "wrong-token"}).status_code == 404
    assert requested == []
    assert client.get(path, headers=headers).status_code == 404
    assert len(requested) == 1  # never asked for the other run's WAV

    matches = True
    ready = client.get(path, headers=headers)
    assert ready.status_code == 200 and ready.content == b"RIFF-test"
    assert ready.headers["content-type"] == "audio/wav" and "no-store" in ready.headers["cache-control"]
    recording_status = 404
    assert client.get(path, headers=headers).status_code == 404
