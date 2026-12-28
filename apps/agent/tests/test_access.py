"""Access decisions, invite-only calls and legacy referral compatibility use the same fake network."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from test_requests import OWNED, World, ask_body, invite_link, invited

pytest_plugins = ["test_requests"]
BODY = {"name": "Asha", "email": "Asha@Example.com", "note": "A drill", "consent": True}


@pytest.mark.parametrize("category,kind,limit", [("tester", "person", 5), ("real_search", "reviewers", 21)])
def test_grant(
    client: TestClient, world: World, tmp_path: Path, category: str, kind: str, limit: int
) -> None:
    posted = client.post("/api/access", json=BODY)
    assert posted.status_code == 201
    row = posted.json()
    path = f"/api/access/{row['id']}"
    assert row["status_url"] == f"{path[4:]}#t={row['token']}"
    headers = {"X-Request-Token": row["token"]}
    assert client.get(path).status_code == 404
    assert client.get(path, headers={"X-Request-Token": "wrong"}).status_code == 404
    waiting = client.get(path, headers=headers).json()
    assert waiting["status"] == "waiting" and "invite_token" not in waiting
    url = f"/api/owner/access/{row['id']}"
    assert client.get("/api/owner/access").status_code == 401
    assert client.post(url + "/approve", json={"category": category}).status_code == 401
    assert client.post(url + "/decline").status_code == 401
    assert client.post(url + "/approve", headers=OWNED, json={"category": "free"}).status_code == 400
    listing = client.get("/api/owner/access", headers=OWNED)
    [entry] = listing.json()["requests"]
    assert set(entry) == {"name", "note", "place", "id", "created_at", "status"}
    assert "example.com" not in listing.text.lower() and row["token"] not in listing.text
    assert entry["name"] == "Asha" and entry["note"] == "A drill"
    result = client.post(url + "/approve", headers=OWNED, json={"category": category})
    assert result.status_code == 200 and "no-store" in result.headers["Cache-Control"]
    repeat = client.post(url + "/approve", headers=OWNED, json={"category": category})
    assert repeat.status_code == 409 and repeat.json()["error"]["code"] == "not_waiting"
    assert "already been approved" in repeat.json()["error"]["message"]
    assert "invite_link" not in repeat.text and "example.com" not in repeat.text.lower()
    assert client.post(url + "/decline", headers=OWNED).status_code == 409
    status = client.get(path, headers=headers).json()
    assert status == client.get(path, headers=headers).json()
    assert (status["status"], status["kind"], status["per_day"]) == ("approved", kind, limit)
    token = status["invite_token"]
    assert row["token"] != token
    assert result.json() == {
        "id": row["id"],
        "status": "approved",
        "invite_link": f"/join#i={token}",
        "email": "asha@example.com",
        "name": "Asha",
        "kind": kind,
        "per_day": limit,
    }
    listing = client.get("/api/owner/access", headers=OWNED)
    [approved] = listing.json()["requests"]
    assert approved["approved_at"] and approved["invite_label"] == "Asha"
    for response in (listing, repeat):
        assert "example.com" not in response.text.lower() and token not in response.text
        assert row["token"] not in response.text and "email" not in response.text
    data = (tmp_path / "limits.sqlite").read_bytes()
    assert token.encode() not in data and row["token"].encode() not in data
    [grant] = client.get("/api/owner/invites", headers=OWNED).json()["invites"]
    assert grant["label"] == "Asha"
    h = {"X-Reachable-Invite": token}
    me = client.get("/api/invites/me", headers=h).json()
    assert me["on"] and me["left_today"] == limit and me["kind"] == kind
    assert not world.placed
    assert invited(client, h)["status"] == "calling" and len(world.placed) == 1


def test_decline_and_daily_limits(client: TestClient) -> None:
    row = client.post("/api/access", json=BODY).json()
    url = f"/api/owner/access/{row['id']}"
    assert client.post(url + "/decline", headers=OWNED).status_code == 200
    assert client.post(url + "/approve", headers=OWNED, json={"category": "tester"}).status_code == 409
    answer = client.get(f"/api/access/{row['id']}", headers={"X-Request-Token": row["token"]}).json()
    assert answer["status"] == "declined" and "invite_token" not in answer
    assert not client.get("/api/owner/invites", headers=OWNED).json()["invites"]
    for email, expected in [(" ASHA@example.com ", 429), ("b@example.com", 201), ("c@example.com", 429)]:
        reply = client.post("/api/access", json=BODY | {"email": email})
        assert reply.status_code == expected
        if expected == 201:
            assert reply.json()["position"] == 1
    rows = client.get("/api/owner/access", headers=OWNED).json()["requests"]
    assert [r["status"] for r in rows] == ["waiting", "declined"]


@pytest.mark.parametrize(
    "data",
    [
        {},
        {"consent": True, "place": "x" * 81},
        {"consent": "true"},
        {"consent": 1},
        {"consent": False},
        {"consent": True, "note": "x" * 301},
        {"consent": True, "email": "a@b"},
    ],
)
def test_bad_access(client: TestClient, data: dict[str, object]) -> None:
    assert (
        client.post("/api/access", json={"name": "Test", "email": "t@example.com"} | data).status_code == 400
    )
    assert not client.get("/api/owner/access", headers=OWNED).json()["requests"]


def test_invite_required(client: TestClient, world: World) -> None:
    key, off = invite_link(client)
    client.post(f"/api/owner/invites/{key}/off", headers=OWNED)
    assert not client.get("/api/invites/me", headers=off).json()["on"]
    for headers in [{}, {"X-Reachable-Invite": "x" * 32}, off]:
        response = client.post("/api/requests", json=ask_body() | {"consent": True}, headers=headers)
        assert response.status_code == 403
        assert response.json()["error"] == {
            "code": "invite_required",
            "message": "Real calls are by invite. Ask for access and we'll let you know on your status page.",
        }
    assert not world.placed and not client.get("/api/owner/requests", headers=OWNED).json()["requests"]


def test_waitlist_position_and_place(client: TestClient) -> None:
    first = client.post("/api/access", json=BODY | {"place": " Pune "}).json()
    second = client.post("/api/access", json=BODY | {"email": "b@example.com"}).json()
    assert (first["position"], second["position"]) == (1, 2)
    rows = client.get("/api/owner/access", headers=OWNED).json()["requests"]
    by_id = {row["id"]: row for row in rows}
    assert by_id[first["id"]]["place"] == "Pune"
    assert by_id[first["id"]]["note"] == BODY["note"]
    assert by_id[second["id"]]["place"] is None
