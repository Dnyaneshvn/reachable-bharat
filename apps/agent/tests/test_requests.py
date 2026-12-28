"""Real calls on request: every refusal, and an approval from start to end. No network, no real calls.

Shops, people and numbers are invented: 90000 00001 is on the allowlist, 90000 00007 isn't.
"""

import json
import secrets
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs

import httpx
import pytest
from fastapi.testclient import TestClient

from reachable import settings
from reachable.api import app as module
from reachable.phone import guard, routes
from reachable.requests.recorded import RECORDED, intro_for_a_shop
from reachable.spoken import Spoken

LIMITS = ("REACHABLE_PHONE_CALLS_PER_DAY", "REACHABLE_PHONE_CALL_SECONDS")
OWNER = "owner-key-for-tests-only-0123456789"
SECRET = "s3cret-for-tests-only-0123456789"
ENV = {
    "REACHABLE_REAL_CALLS": "on",
    "REACHABLE_PHONE_ALLOWLIST": "9000000001",
    "REACHABLE_VOICE_AGENTS_KEY": "va-key-for-tests",
    "REACHABLE_VOICE_AGENTS_ORG": "org-1",
    "REACHABLE_VOICE_AGENTS_WORKSPACE": "ws-1",
    "REACHABLE_VOICE_AGENTS_APP": "app-1",
    "REACHABLE_VOICE_AGENTS_APP_VERSION": "3",
    "REACHABLE_VOICE_AGENTS_CONNECTION": "conn-1",
    "REACHABLE_VOICE_AGENTS_FROM": "+918000000000",
    "REACHABLE_PUBLIC_URL": "https://reachable.example",
    "REACHABLE_PHONE_SECRET": SECRET,
    "REACHABLE_PHONE_OWNER_KEY": OWNER,
}
AGREED, NOT_AGREED = "osm-n101", "osm-n102"
SHOPS = {  # as Overpass answers for one element
    "101": {
        "name": "Shinde Hardware",
        "shop": "hardware",
        "phone": "+91 90000 00001",
        "addr:street": "Katraj Road",
    },
    "102": {"name": "Patil Tools", "shop": "hardware", "contact:phone": "090000 00007"},
    "103": {"name": "Nameless number", "shop": "hardware"},  # no number at all
}
TRANSCRIPT = [
    {"role": "agent", "en_text": "Hello, I'm Reachable's AI assistant. This call is recorded."},
    {"role": "user", "en_text": "Yes, we have the drill. ₹2800.", "indic_text": "हो, आहे. ₹2800."},
]


class World:
    def __init__(self) -> None:
        self.placed: list[dict[str, Any]] = []
        self.overpass: httpx.Response | None = None
        self.near: list[dict[str, Any]] = []  # shops near a referred place
        self.asked_near: list[str] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        host = request.url.host
        if host == "apps.sarvam.ai":
            self.placed.append(json.loads(request.content))
            return httpx.Response(200, json={"attempt_id": f"att-{len(self.placed)}"})
        if "overpass" in host:
            if self.overpass is not None:
                return self.overpass
            query = parse_qs(request.content.decode())["data"][0]
            if "around:" in query:
                self.asked_near.append(query)
                return httpx.Response(200, json={"elements": self.near})
            number = request.content.decode().split("node%28")[1].split("%29")[0]
            tags = SHOPS.get(number)
            found = (
                [{"type": "node", "id": int(number), "lat": 18.45, "lon": 73.86, "tags": tags}]
                if tags
                else []
            )
            return httpx.Response(200, json={"elements": found})
        if host == "photon.komoot.io":
            return httpx.Response(200, json={"features": []})
        if request.url.path.endswith("/chat/completions"):  # 105B, picking a place: none of them
            call = {"function": {"name": "answer", "arguments": '{"choice": 0}'}}
            message = {"role": "assistant", "content": None, "tool_calls": [call]}
            usage = {"prompt_tokens": 90, "completion_tokens": 5}
            return httpx.Response(200, json={"choices": [{"message": message}], "usage": usage})
        if "systemone" in request.url.path:
            body = json.loads(request.content)
            sure = {"has_item": 0.95, "says_yes": 0.9, "says_no": 0.05, "note_is_true": 0.9, "p2800": 0.9}
            return httpx.Response(
                200, json={"answers": {q: {"noul": sure.get(q, 0.1)} for q in body["questions"]}}
            )
        raise AssertionError(f"nothing else should be asked: {request.url}")


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> World:
    unset = ("SUPABASE_URL", "SUPABASE_SECRET_KEY", "REACHABLE_NEEDS_SUPABASE", *LIMITS)  # whatever .env says
    for name in unset:
        monkeypatch.delenv(name, raising=False)
    for name, value in ENV.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr(settings, "RUNS", tmp_path)
    monkeypatch.setenv("REACHABLE_CALL_HOURS", "09:00-20:30")
    monkeypatch.setattr(guard, "ist_time", lambda: "12:00")
    monkeypatch.setenv("REACHABLE_WEB_LOOKUP", "off")
    fake = World()
    monkeypatch.setattr(routes, "outside", lambda: httpx.AsyncClient(transport=httpx.MockTransport(fake)))
    return fake


@pytest.fixture
def client(world: World) -> Iterator[TestClient]:
    with TestClient(module.app) as client:
        yield client


OWNED = {"Authorization": f"Bearer {OWNER}"}


def ask(
    client: TestClient, email: str = "asha@example.com", shop: str = AGREED, **more: object
) -> httpx.Response:
    body = {
        "name": "Asha", "email": email, "item": "750 watt drill machine", "budget_inr": 3000,
        "place": {"label": "Katraj, Pune", "lat": 18.448, "lng": 73.858, "state": "Maharashtra"},
        "shop_osm_id": shop, "consent": True, **more,
    }  # fmt: skip
    return client.post("/api/requests", json=body, headers=invite_link(client)[1])


def legacy(client: TestClient, email: str = "asha@example.com", shop: str = AGREED) -> tuple[str, str]:
    """Existing pre-invite waiting row, still available for owner approval and buyer referrals."""
    from reachable.phone.registry import digest
    from reachable.requests.book import KEEP, CallRequest, now
    from reachable.requests.shops import first_number

    tags = SHOPS[shop[5:]]
    key, token = f"req_{secrets.token_urlsafe(12)}", secrets.token_urlsafe(24)
    row = CallRequest(
        id=key,
        created_at=now().isoformat(),
        expires_at=(now() + KEEP).isoformat(),
        status="waiting",
        name="Asha",
        email=email,
        item="750 watt drill machine",
        budget_inr=3000,
        place_label="Katraj, Pune",
        place_lat=18.448,
        place_lng=73.858,
        shop_osm_id=shop,
        shop_name=tags["name"],
        shop_address=tags.get("addr:street"),
        shop_lat=18.45,
        shop_lng=73.86,
        shop_phone=first_number(tags),
        language="mr-IN",
        token_hash=digest(token),
    )
    assert client.portal
    client.portal.call(module.app.state.book.add, row)
    return key, token


def seen(client: TestClient, request_id: str, token: str | None) -> httpx.Response:
    return client.get(f"/api/requests/{request_id}", headers={"X-Request-Token": token} if token else {})


# --- asking -------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("consent", [False, None, "yes"])
def test_without_consent_nothing_is_kept(client: TestClient, tmp_path: Path, consent: object) -> None:
    answer = (
        ask(client, consent=consent)
        if consent is not None
        else client.post("/api/requests", headers=invite_link(client)[1], json=ask_body())
    )
    # Not ticked, or missing: "no_consent". "yes" isn't a tick either: refused as a request we can't read.
    expected = "invalid_request" if consent == "yes" else "no_consent"
    assert (answer.status_code, answer.json()["error"]["code"]) == (400, expected)
    assert not list(tmp_path.glob("requests/*.json"))


def ask_body() -> dict[str, Any]:
    return {"name": "Asha", "email": "asha@example.com", "item": "drill", "shop_osm_id": AGREED,
            "place": {"label": "Katraj", "lat": 18.4, "lng": 73.8}}  # fmt: skip


def test_the_browser_cannot_give_a_number(client: TestClient) -> None:
    answer = ask(client, phone="+91 90000 00001")
    assert (answer.status_code, answer.json()["error"]["code"]) == (
        400,
        "invalid_request",
    )  # not a field we take


@pytest.mark.parametrize("email", ["not-an-email", "a@b", "two@@example.com"])
def test_an_email_that_isnt_one_is_refused(client: TestClient, email: str) -> None:
    assert ask(client, email).json()["error"]["code"] == "invalid_email"


def test_a_shop_we_cant_find_is_refused_and_doesnt_count(client: TestClient, world: World) -> None:
    assert ask(client, "a@example.com", shop="osm-n999").json()["error"]["code"] == "unknown_shop"
    assert ask(client, "b@example.com", shop="not-osm").json()["error"]["code"] == "invalid_shop"
    world.overpass = httpx.Response(504)
    assert ask(client, "c@example.com").json()["error"]["code"] == "shops_unavailable"
    world.overpass = None
    assert [ask(client, f"{n}@example.com").status_code for n in "de"] == [201, 201]  # none of those counted


@pytest.mark.parametrize(("shop", "message"), [
    (AGREED, "Waiting for the owner to approve the call."),
    (NOT_AGREED, "Waiting for the owner to approve the call."),  # its number isn't on the allowlist
    ("osm-n103", "OpenStreetMap has no phone number for this shop, so we can't call it."),  # no number at all
])  # fmt: skip
def test_older_requests_still_show_their_status(client: TestClient, shop: str, message: str) -> None:
    key, token = legacy(client, shop=shop)
    body = seen(client, key, token).json()
    assert (body["status"], body["message"]) == ("waiting", message)


def test_the_status_wants_its_token_and_shows_no_email_or_number(client: TestClient) -> None:
    request_id, token = legacy(client)
    for wrong in (None, "x" * 32, token[:-1] + ("A" if token[-1] != "A" else "B")):
        refused = seen(client, request_id, wrong)
        assert refused.status_code == 404 and refused.json()["error"]["code"] == "not_found"
    assert seen(client, "req_" + "a" * 16, token).status_code == 404  # the same answer as a wrong token
    shown = seen(client, request_id, token)
    assert shown.status_code == 200 and shown.json()["shop"] == {
        "name": "Shinde Hardware",
        "address": "Katraj Road",
    }
    assert (
        "asha@example.com" not in shown.text and "00001" not in shown.text and "token_hash" not in shown.text
    )


# --- the owner ----------------------------------------------------------------------------------------------


@pytest.mark.parametrize("path", ["/api/owner/requests", "approve", "decline"])
def test_only_the_owner_sees_and_answers_requests(client: TestClient, world: World, path: str) -> None:
    request_id = legacy(client)[0]
    url = path if path.startswith("/") else f"/api/owner/requests/{request_id}/{path}"
    send = client.get if path.startswith("/") else client.post
    for headers in ({}, {"Authorization": "Bearer wrong"}, {"Authorization": f"Bearer {SECRET}"}):
        answer = send(url, headers=headers)
        assert answer.status_code == 401 and answer.json()["error"]["code"] == "unauthorized"
    assert world.placed == []


def test_the_owner_sees_the_shop_masked_and_never_the_email(client: TestClient) -> None:
    legacy(client, "asha@example.com")
    legacy(client, "ravi@example.com", shop=NOT_AGREED)
    listed = client.get("/api/owner/requests", headers=OWNED)
    rows = listed.json()["requests"]
    assert [(r["shop"]["name"], r["shop"]["phone_masked"], r["callable"]) for r in rows] == [
        ("Patil Tools", "+91 90••• ••007", True), ("Shinde Hardware", "+91 90••• ••001", True)]  # fmt: skip
    assert "@example.com" not in listed.text and "9000000001" not in listed.text


def test_approved_it_rings_with_the_recording_line_then_shows_the_result(
    client: TestClient, world: World, tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level("DEBUG")
    request_id, token = legacy(client)
    approved = client.post(f"/api/owner/requests/{request_id}/approve", headers=OWNED)
    assert approved.status_code == 200 and approved.json()["status"] == "calling"
    run_id = approved.json()["run_id"]
    [sent] = world.placed
    assert sent["user_config"] == {"user_phone_number": "+919000000001"}
    opening = sent["app_config"]["app_overrides"]["initial_bot_message"]
    assert opening == intro_for_a_shop("mr-IN") and opening.endswith("हा कॉल रेकॉर्ड केला जात आहे.")
    assert sent["app_config"]["agent_variables"]["intro"] == opening
    assert seen(client, request_id, token).json()["status"] == "calling"
    run = [json.loads(line) for line in (tmp_path / f"{run_id}.jsonl").read_text().splitlines()]
    lead = run[2]["shop"]
    assert (lead["id"], lead["name"], lead["phone_masked"]) == (
        "phone-osm-n101",
        "Shinde Hardware",
        "+91 90••• ••001",
    )
    assert run[0]["origin"]["name"] == "Katraj, Pune"

    hook = {"status": "connected", "duration": 30, "interaction_transcript": TRANSCRIPT,
            "webhook_config": {"metadata": {"run_id": run_id, "token": guard.run_token(run_id)}}}  # fmt: skip
    assert client.post("/api/phone/ended", json=hook).status_code == 200
    done = seen(client, request_id, token).json()
    assert done["status"] == "done"
    result = done["result"]
    assert (result["has_item"], result["price_inr"], result["reached"], result["lang"]) == (
        "yes",
        2800,
        True,
        "mr-IN",
    )
    assert result["line"].startswith("Shinde Hardwareकडे आहे, ₹2,800 ला")  # the search's own Marathi line
    assert result["transcript"][1] == {"speaker": "shop", "text": "हो, आहे. ₹2800."}
    for kept in [*(p.read_bytes() for p in tmp_path.rglob("*.jsonl")), caplog.text.encode()]:
        assert b"9000000001" not in kept and b"asha@example.com" not in kept


@pytest.mark.parametrize(("setting", "value", "code"), [
    ("REACHABLE_REAL_CALLS", "off", "real_calls_off"),
])  # fmt: skip
def test_approval_keeps_every_guard_and_the_request_waits(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch, setting: str, value: str, code: str
) -> None:
    request_id, token = legacy(client)
    monkeypatch.setenv(setting, value)
    refused = client.post(f"/api/owner/requests/{request_id}/approve", headers=OWNED)
    assert refused.json()["error"]["code"] == code and world.placed == []
    assert seen(client, request_id, token).json()["status"] == "waiting"


def test_a_shop_without_a_number_cannot_be_approved(client: TestClient, world: World) -> None:
    request_id = legacy(client, shop="osm-n103")[0]
    refused = client.post(f"/api/owner/requests/{request_id}/approve", headers=OWNED)
    assert (refused.status_code, refused.json()["error"]["code"]) == (409, "no_number") and world.placed == []


def test_the_daily_call_cap_holds_for_requests_too(client: TestClient, world: World) -> None:
    for _ in range(3):
        client.post(
            "/api/phone/call", headers=OWNED, json={"phone": "9000000001", "item": "drill", "lang": "mr-IN"}
        )
    request_id = legacy(client)[0]
    refused = client.post(f"/api/owner/requests/{request_id}/approve", headers=OWNED)
    assert refused.json()["error"]["code"] == "daily_cap" and len(world.placed) == 3


def test_answered_once(client: TestClient, world: World) -> None:
    first, second = legacy(client, "a@example.com")[0], legacy(client, "b@example.com")[0]
    assert client.post(f"/api/owner/requests/{first}/approve", headers=OWNED).status_code == 200
    again = client.post(f"/api/owner/requests/{first}/approve", headers=OWNED)
    assert (again.status_code, again.json()["error"]["code"]) == (409, "not_waiting") and len(
        world.placed
    ) == 1
    assert client.post(f"/api/owner/requests/{second}/decline", headers=OWNED).json()["status"] == "declined"
    assert client.post(f"/api/owner/requests/{second}/approve", headers=OWNED).status_code == 409
    assert client.post("/api/owner/requests/req_nope/approve", headers=OWNED).status_code == 404


def test_a_call_nobody_answered_is_failed_not_a_no(client: TestClient, world: World) -> None:
    request_id, token = legacy(client)
    run_id = client.post(f"/api/owner/requests/{request_id}/approve", headers=OWNED).json()["run_id"]
    hook = {
        "status": "no_answer",
        "webhook_config": {"metadata": {"run_id": run_id, "token": guard.run_token(run_id)}},
    }
    client.post("/api/phone/ended", json=hook)
    shown = seen(client, request_id, token).json()
    assert shown["status"] == "failed" and shown["result"]["has_item"] == "unknown"
    assert "फोन उचलला नाही" in shown["result"]["line"]  # "didn't pick up", never "doesn't have it"


# --- the recording line, and forgetting ---------------------------------------------------------------------


def test_a_real_shop_hears_that_the_call_is_recorded_in_every_language() -> None:
    from typing import get_args

    langs: tuple[Spoken, ...] = get_args(Spoken)
    assert set(RECORDED) == set(langs)
    for lang in langs:
        assert intro_for_a_shop(lang).endswith(RECORDED[lang]) and "AI" in intro_for_a_shop(lang)


def test_expired_requests_go_with_their_runs(client: TestClient, tmp_path: Path) -> None:
    request_id = legacy(client)[0]
    run_id = client.post(f"/api/owner/requests/{request_id}/approve", headers=OWNED).json()["run_id"]
    path = tmp_path / "requests" / f"{request_id}.json"
    row = json.loads(path.read_text())
    row["expires_at"] = (datetime.now(UTC) - timedelta(minutes=1)).isoformat()
    path.write_text(json.dumps(row))
    import asyncio

    asyncio.run(module.app.state.book.forget_old())
    assert not path.exists() and not (tmp_path / f"{run_id}.jsonl").exists()


def test_supabase_keeps_requests_and_moves_them_only_from_the_status_they_had() -> None:
    import asyncio

    from reachable.requests.book import CallRequest, SupabaseBook
    from reachable.store import SupabaseStore

    sent: list[httpx.Request] = []

    def supabase(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        if request.method == "PATCH":
            return httpx.Response(200, json=[])  # nobody was still waiting
        if request.method == "POST":
            return httpx.Response(201)
        return httpx.Response(200, json=[])

    row = CallRequest(
        id="req_" + "a" * 16, created_at="2026-12-28T10:00:00+00:00", expires_at="2027-01-04T10:00:00+00:00",
        status="waiting", name="Asha", email="asha@example.com", item="drill", budget_inr=None,
        place_label="Katraj",
        place_lat=18.4, place_lng=73.8, shop_osm_id=AGREED, shop_name="Shinde Hardware", shop_address=None,
        shop_lat=18.45, shop_lng=73.86, shop_phone="9000000001", language="mr-IN", token_hash="0" * 64,
    )  # fmt: skip

    async def go() -> None:
        store = SupabaseStore("https://db.example", "secret", transport=httpx.MockTransport(supabase))
        book = SupabaseBook(store)
        await book.add(row)
        assert await book.move(row.id, ("waiting",), status="approved") is None
        assert await book.emails_since("asha@example.com", datetime(2026, 12, 28, tzinfo=UTC)) == 0
        assert await book.get(row.id) is None
        await store.aclose()

    asyncio.run(go())
    add, move, count, get = sent
    assert add.url.path == "/rest/v1/call_requests" and json.loads(add.content)["shop_phone"] == "9000000001"
    assert move.method == "PATCH" and move.url.params["status"] == "in.(waiting)"
    assert move.url.params["id"] == f"eq.{row.id}" and json.loads(move.content)["status"] == "approved"
    assert count.url.params["email"] == "eq.asha@example.com" and count.url.params["created_at"].startswith(
        "gte."
    )
    assert get.url.params["expires_at"].startswith("gt.")  # an expired one is never read


def test_the_result_is_shown_while_a_referral_still_waits_for_an_answer(
    client: TestClient, world: World
) -> None:
    request_id, token = legacy(client)
    run_id = client.post(f"/api/owner/requests/{request_id}/approve", headers=OWNED).json()["run_id"]
    named = {"run_id": run_id, "name": "Thirumalai Hardware", "place_hint": "कॅटरज"}
    client.post("/api/phone/referral", json=named, headers={guard.SECRET_HEADER: SECRET})
    hook = {"status": "connected", "duration": 30, "interaction_transcript": TRANSCRIPT,
            "webhook_config": {"metadata": {"run_id": run_id, "token": guard.run_token(run_id)}}}  # fmt: skip
    client.post("/api/phone/ended", json=hook)
    assert seen(client, request_id, token).json()["status"] == "done"


# --- a shop a shopkeeper sent us to -------------------------------------------------------------------------


def shop_at(osm: int, lat: float, lng: float, **tags: str) -> dict[str, Any]:
    return {"type": "node", "id": osm, "lat": lat, "lon": lng, "tags": {"shop": "hardware", **tags}}


NEAR_KATRAJ = [
    shop_at(201, 18.4520, 73.8600, name="Sandeep Stores", phone="9000000002"),  # sounds alike, isn't it
    shop_at(202, 18.4600, 73.8620, name="Shinde Hardware & Paints", phone="+91 90000 00008"),
    shop_at(203, 18.4700, 73.8700, **{"name": "Shinde Hardware", "name:mr": "शिंदे हार्डवेअर"}),  # no number
]


def called_and_referred(
    client: TestClient, place: str | None = "कॅटरज", email: str = "asha@example.com"
) -> tuple[str, str]:
    """A buyer's request, approved and rung; the shopkeeper sends us to another shop. Its id and token."""
    request_id, token = legacy(client, email)
    run_id = client.post(f"/api/owner/requests/{request_id}/approve", headers=OWNED).json()["run_id"]
    named = {"run_id": run_id, "name": "शिंदे हार्डवेअर", "place_hint": place}
    client.post("/api/phone/referral", json=named, headers={guard.SECRET_HEADER: SECRET})
    hook = {"status": "connected", "duration": 30, "interaction_transcript": TRANSCRIPT,
            "webhook_config": {"metadata": {"run_id": run_id, "token": guard.run_token(run_id)}}}  # fmt: skip
    client.post("/api/phone/ended", json=hook)
    return request_id, token


def say(client: TestClient, request_id: str, token: str, **body: object) -> httpx.Response:
    return client.post(f"/api/requests/{request_id}/answer", headers={"X-Request-Token": token},
                       json={"proposal_id": "prop-lead-1-r1", **body})  # fmt: skip


def listed(client: TestClient, request_id: str) -> dict[str, Any]:
    rows = client.get("/api/owner/requests", headers=OWNED).json()["requests"]
    return next(r for r in rows if r["id"] == request_id)


def test_a_yes_to_a_referral_is_a_request_waiting_for_the_owner(client: TestClient, world: World) -> None:
    world.near = NEAR_KATRAJ
    request_id, token = called_and_referred(client)
    [asked] = seen(client, request_id, token).json()["referrals"]
    assert (asked["heard"], asked["place"]["name"]) == ("कॅटरज", "कात्रज")  # "Katraj (heard as 'कॅटरज')?"
    assert "candidates" not in asked

    placed = len(world.placed)
    answer = say(client, request_id, token, accepted=True)
    assert answer.status_code == 200
    made = answer.json()["request"]
    assert (made["status"], made["message"]) == ("waiting", "Waiting for the owner to approve the call.")
    assert made["shop"]["name"] == "Shinde Hardware & Paints"  # the nearest with the name, not Sandeep
    assert len(world.placed) == placed  # nobody is rung until the owner says so
    [near] = world.asked_near
    assert "around:3000,18.44810,73.85860" in near  # round Katraj, where the buyer confirmed it is
    assert "referrals" not in seen(client, request_id, token).json()  # answered

    row = listed(client, made["id"])
    assert (row["source"], row["referred_from"], row["name"]) == ("referral", request_id, "Asha")
    assert row["place"] == "Katraj, Pune" and row["callable"] is True  # the buyer's place, for the distance
    assert row["shop"]["phone_masked"] != "9000000001"
    rung = client.post(f"/api/owner/requests/{made['id']}/approve", headers=OWNED)
    assert rung.status_code == 200
    assert world.placed[-1]["user_config"]["user_phone_number"] == "+919000000008"
    status = seen(client, made["id"], made["token"]).json()
    assert status["status"] == "calling" and "email" not in status


def test_a_referred_shop_without_a_number_stays_waiting_and_says_why(
    client: TestClient, world: World
) -> None:
    world.near = [NEAR_KATRAJ[2]]  # found under its Marathi name, with no number
    request_id, token = called_and_referred(client)
    made = say(client, request_id, token, accepted=True).json()["request"]
    assert made["message"] == "OpenStreetMap has no phone number for this shop, so we can't call it."
    assert listed(client, made["id"])["message"] == made["message"]
    refused = client.post(f"/api/owner/requests/{made['id']}/approve", headers=OWNED)
    assert refused.json()["error"]["code"] == "no_number"


def test_a_referred_shop_openstreetmap_doesnt_have_makes_no_request(client: TestClient, world: World) -> None:
    world.near = [NEAR_KATRAJ[0]]
    request_id, token = called_and_referred(client)
    made = say(client, request_id, token, accepted=True).json()["request"]
    nobody = "We couldn't find शिंदे हार्डवेअर near कात्रज on OpenStreetMap, so we can't call it."
    assert made == {"id": None, "status": None, "message": nobody}
    assert len(client.get("/api/owner/requests", headers=OWNED).json()["requests"]) == 1


def test_if_openstreetmap_is_down_the_answer_isnt_kept_and_can_be_given_again(
    client: TestClient, world: World
) -> None:
    request_id, token = called_and_referred(client)
    world.overpass = httpx.Response(504)
    down = say(client, request_id, token, accepted=True)
    assert (down.status_code, down.json()["error"]["code"]) == (503, "shops_unavailable")
    assert seen(client, request_id, token).json()["referrals"]  # still open
    world.overpass, world.near = None, NEAR_KATRAJ
    assert say(client, request_id, token, accepted=True).json()["request"]["status"] == "waiting"


def test_a_yes_needs_a_place_we_know(client: TestClient, world: World) -> None:
    request_id, token = called_and_referred(client, place="Xyzzy nagar")
    world.near = NEAR_KATRAJ
    unknown = say(client, request_id, token, accepted=True)
    assert (unknown.status_code, unknown.json()["error"]["code"]) == (409, "needs_place")
    assert world.asked_near == []
    typed = say(client, request_id, token, accepted=True, place="Katraj").json()
    assert typed["place"]["name"] == "कात्रज" and typed["request"]["status"] == "waiting"


def test_only_the_buyer_answers_their_referral_and_a_no_looks_for_nothing(
    client: TestClient, world: World
) -> None:
    request_id, token = called_and_referred(client)
    assert say(client, request_id, "wrong-token", accepted=True).status_code == 404
    declined = say(client, request_id, token, accepted=False).json()
    assert declined["accepted"] is False and "request" not in declined and world.asked_near == []
    assert say(client, request_id, token, accepted=True).json()["error"]["code"] == "already_answered"


@pytest.mark.parametrize(("said", "names", "same"), [
    ("शिंदे हार्डवेअर", ["Shinde Hardware"], True),
    ("शिंदे हार्डवेअर", ["Shinde Hardware & Paints"], True),
    ("Shinde Hardware", ["शिंदे हार्डवेअर"], True),
    ("शिंदे", ["Sandeep Stores"], False),  # a short name must be the whole of it
    ("शिंदे हार्डवेअर", ["Patil Hardware"], False),
])  # fmt: skip
def test_a_shop_is_known_by_its_sound_across_scripts(said: str, names: list[str], same: bool) -> None:
    from reachable.requests.shops import same_shop

    assert same_shop(said, names) is same


def invite_link(client: TestClient, per_day: int = 5) -> tuple[str, dict[str, str]]:
    response = client.post(
        "/api/owner/invites", headers=OWNED, json={"label": "Panel", "kind": "reviewers", "per_day": per_day}
    )
    assert response.status_code == 201
    row = response.json()
    return row["id"], {"X-Reachable-Invite": row["link"].split("/join#i=")[1]}


def invited(client: TestClient, headers: dict[str, str], shop: str = NOT_AGREED) -> dict[str, Any]:
    body = {**ask_body(), "consent": True, "shop_osm_id": shop, "lang": "en-IN"}
    del body["email"]
    response = client.post("/api/requests", json=body, headers=headers)
    assert response.status_code == 201
    return response.json()


def test_invited_dials_once_and_list_keeps_token_private(client: TestClient, world: World) -> None:
    _, headers = invite_link(client)
    assert invited(client, headers, "osm-n103")["status"] == "waiting"
    first = invited(client, headers)
    assert first["status"] == "calling"
    assert first["status_url"] == f"/request/{first['id']}#t={first['token']}"
    assert listed(client, first["id"])["invite_label"] == "Panel"
    again = invited(client, headers)
    assert again["status"] == "waiting" and "this week" in again["message"]
    assert len(world.placed) == 1
    assert client.get("/api/invites/me", headers=headers).json()["left_today"] == 4
    response = client.get("/api/owner/invites", headers=OWNED)
    assert headers["X-Reachable-Invite"] not in response.text and "token" not in response.text
    [row] = response.json()["invites"]
    assert row["calls_today"] == 1 and row["last_used_at"] and row["on"]


@pytest.mark.parametrize(
    "rule,why",
    [
        ("limit", "this invite"),
        ("global", "real calls today"),
        ("kill", "switched off"),
    ],
)
def test_invite_waits(
    client: TestClient, world: World, monkeypatch: pytest.MonkeyPatch, rule: str, why: str
) -> None:
    _, headers = invite_link(client, 1 if rule == "limit" else 5)
    if rule == "kill":
        monkeypatch.setenv("REACHABLE_REAL_CALLS", "off")
    else:
        monkeypatch.setenv("REACHABLE_PHONE_CALLS_PER_DAY", "1" if rule == "global" else "3")
        assert invited(client, headers, AGREED)["status"] == "calling"
    waiting = invited(client, headers)
    assert waiting["status"] == "waiting" and why in waiting["message"]
    assert seen(client, waiting["id"], waiting["token"]).json()["message"] == waiting["message"]
    assert len(world.placed) == int(rule in ("global", "limit"))


def test_owner_stop_blocks_invited_and_approval(client: TestClient, world: World) -> None:
    request_id = legacy(client)[0]
    assert client.post("/api/owner/stops", headers=OWNED, json={"request_id": request_id}).json()["ok"]
    _, headers = invite_link(client)
    assert not listed(client, request_id)["callable"]
    assert "asked not" in invited(client, headers, AGREED)["message"]
    refused = client.post(f"/api/owner/requests/{request_id}/approve", headers=OWNED)
    assert refused.json()["error"]["code"] == "stopped" and not world.placed


@pytest.mark.parametrize("ended", [True, False])
def test_phone_stop_only_while_live(client: TestClient, ended: bool) -> None:
    _, headers = invite_link(client)
    first = invited(client, headers)
    run_id = listed(client, first["id"])["run_id"]
    if ended:
        hook = {
            "status": "no_answer",
            "webhook_config": {"metadata": {"run_id": run_id, "token": guard.run_token(run_id)}},
        }
        client.post("/api/phone/ended", json=hook)
    assert client.post("/api/phone/stop", json={"run_id": run_id}).status_code == 401
    reply = client.post("/api/phone/stop", json={"run_id": run_id}, headers={guard.SECRET_HEADER: SECRET})
    assert ("is up" if ended else "won't call") in reply.json()["say"]
    assert ("this week" if ended else "asked not") in invited(client, headers)["message"]


def test_invited_referral_inherits_invite_and_names_sender(client: TestClient, world: World) -> None:
    world.near = NEAR_KATRAJ
    _, headers = invite_link(client)
    first = invited(client, headers)
    run_id = listed(client, first["id"])["run_id"]
    named = {"run_id": run_id, "name": "शिंदे हार्डवेअर", "place_hint": "कॅटरज"}
    client.post("/api/phone/referral", json=named, headers={guard.SECRET_HEADER: SECRET})
    hook = {
        "status": "connected",
        "duration": 30,
        "interaction_transcript": TRANSCRIPT,
        "webhook_config": {"metadata": {"run_id": run_id, "token": guard.run_token(run_id)}},
    }
    client.post("/api/phone/ended", json=hook)
    assert listed(client, first["id"])["result"]["reached"]
    made = say(client, first["id"], first["token"], accepted=True).json()["request"]
    assert made["status"] == "calling"
    opening = world.placed[-1]["app_config"]["app_overrides"]["initial_bot_message"]
    assert "Patil Tools said you might have it." in opening
    assert client.get("/api/invites/me", headers=headers).json()["left_today"] == 3


def test_invite_access_and_bounds(client: TestClient) -> None:
    body = {"kind": "person", "label": "Test"}
    assert client.post("/api/owner/invites", json=body).status_code == 401
    assert client.get("/api/owner/invites").status_code == 401
    assert client.get("/api/invites/me").status_code == 404
    for limit in (0, 31, True):
        response = client.post("/api/owner/invites", json={**body, "per_day": limit}, headers=OWNED)
        assert response.status_code == 400
    assert client.post("/api/owner/invites", json=body, headers=OWNED).status_code == 201
    assert client.get("/api/owner/invites", headers=OWNED).json()["invites"][0]["per_day"] == 5


def test_provider_refusal_returns_both_slots(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    from reachable.phone import voice_agents

    async def refuse(*args: object) -> str:
        raise voice_agents.NotPlaced("Unavailable")

    _, headers = invite_link(client, 1)
    monkeypatch.setenv("REACHABLE_PHONE_CALLS_PER_DAY", "1")
    with monkeypatch.context() as patch:
        patch.setattr(voice_agents, "place_call", refuse)
        assert invited(client, headers)["status"] == "failed"
    assert client.get("/api/invites/me", headers=headers).json()["left_today"] == 1
    assert invited(client, headers)["status"] == "calling"


def test_existing_file_calls_still_block_a_repeat(client: TestClient, tmp_path: Path) -> None:
    from reachable.requests.book import FileBook
    from reachable.store import FileStore

    request_id = legacy(client)[0]
    path = tmp_path / "requests" / f"{request_id}.json"
    row = json.loads(path.read_text())
    path.write_text(json.dumps({**row, "status": "failed", "run_id": "run_old"}))
    FileBook(FileStore(tmp_path))
    _, headers = invite_link(client)
    assert "this week" in invited(client, headers, AGREED)["message"]
