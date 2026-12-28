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
    assert set(entry) == {"name", "note", "id", "created_at", "status"}
    assert "example.com" not in listing.text.lower() and row["token"] not in listing.text
    assert entry["name"] == "Asha" and entry["note"] == "A drill"
    result = client.post(url + "/approve", headers=OWNED, json={"category": category})
    assert result.json() == {"id": row["id"], "status": "approved"}
    assert client.post(url + "/approve", headers=OWNED, json={"category": category}).status_code == 409
    assert client.post(url + "/decline", headers=OWNED).status_code == 409
    status = client.get(path, headers=headers).json()
    assert status == client.get(path, headers=headers).json()
    assert (status["status"], status["kind"], status["per_day"]) == ("approved", kind, limit)
    token = status["invite_token"]
    assert row["token"] != token and token not in result.text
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
        assert client.post("/api/access", json=BODY | {"email": email}).status_code == expected
    rows = client.get("/api/owner/access", headers=OWNED).json()["requests"]
    assert [r["status"] for r in rows] == ["waiting", "declined"]


@pytest.mark.parametrize(
    "data",
    [
        {},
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
