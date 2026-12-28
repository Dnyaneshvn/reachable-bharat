"""Calls to a real phone through Voice Agents, with Voice Agents and Sarvam answering from here. No network.

The numbers are invented: 90000 00001 is the one on the allowlist.
"""

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any, get_args

import httpx
import pytest
from fastapi.testclient import TestClient

from reachable import settings
from reachable.api import app as module
from reachable.brief import Brief
from reachable.call import prompt
from reachable.phone import guard, routes
from reachable.phone.run import turns_of
from reachable.phone.voice_agents import LANGUAGE
from reachable.spoken import Spoken

ALLOWED, OTHER = "9000000001", "9000000009"
SECRET = "s3cret-for-tests-only-0123456789"
LIMITS = ("REACHABLE_PHONE_CALLS_PER_DAY", "REACHABLE_PHONE_CALL_SECONDS")
OWNER = "owner-key-for-tests-only-0123456789"
ENV = {
    "REACHABLE_REAL_CALLS": "on",
    "REACHABLE_PHONE_ALLOWLIST": "+91 90000 00001, 080 1234 5678",
    "REACHABLE_VOICE_AGENTS_KEY": "va-key-for-tests",
    "REACHABLE_VOICE_AGENTS_ORG": "org-1",
    "REACHABLE_VOICE_AGENTS_WORKSPACE": "ws-1",
    "REACHABLE_VOICE_AGENTS_APP": "app-1",
    "REACHABLE_VOICE_AGENTS_APP_VERSION": "3",
    "REACHABLE_VOICE_AGENTS_CONNECTION": "conn-1",
    "REACHABLE_VOICE_AGENTS_FROM": "+918000000000",
    "REACHABLE_PUBLIC_URL": "https://reachable.example/",
    "REACHABLE_PHONE_SECRET": SECRET,
    "REACHABLE_PHONE_OWNER_KEY": OWNER,
}
TRANSCRIPT = [
    {
        "role": "agent",
        "en_text": "Hello, I'm Reachable's AI assistant. Do you have a 750 watt drill machine?",
    },
    {"role": "user", "en_text": "Yes, we have it. ₹4000.", "indic_text": "ஆமா, இருக்கு. ₹4000."},
    {"role": "agent", "en_text": "₹4000, is that right?"},
    {"role": "user", "en_text": "Yes. Call me on 90000 00002 if you like."},
]


class Sarvam:
    """Voice Agents and Sarvam's APIs. `outbound` is what Voice Agents answers to a new call."""

    def __init__(self) -> None:
        self.outbound: httpx.Response = httpx.Response(200, json={"attempt_id": "att-1"})
        self.placed: list[httpx.Request] = []
        self.prism: list[dict[str, Any]] = []
        self.photon: list[dict[str, Any]] | httpx.Response = []  # places Photon finds, as features
        self.asked_photon: list[str] = []
        self.near: list[dict[str, Any]] = []  # shops Overpass finds near a referred place, as elements
        self.picks: list[object] = []  # what 105B answers, in turn, when asked to pick a place
        self.asked_105b: list[str] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if request.url.host == "apps.sarvam.ai":
            self.placed.append(request)
            return self.outbound
        if "overpass" in request.url.host:
            return httpx.Response(200, json={"elements": self.near})
        if request.url.host == "photon.komoot.io":
            self.asked_photon.append(request.url.params["q"])
            if isinstance(self.photon, httpx.Response):
                return self.photon
            return httpx.Response(200, json={"features": self.photon})
        body = json.loads(request.content)
        if request.url.path.endswith("/chat/completions") and self.picks:
            self.asked_105b.append(body["messages"][-1]["content"])
            call = {"function": {"name": "answer", "arguments": json.dumps({"choice": self.picks.pop(0)})}}
            message = {"role": "assistant", "content": None, "tool_calls": [call]}
            usage = {"prompt_tokens": 90, "completion_tokens": 5}
            return httpx.Response(200, json={"choices": [{"message": message}], "usage": usage})
        if "systemone" in request.url.path:
            self.prism.append(body)
            sure = {"has_item": 0.95, "says_yes": 0.9, "says_no": 0.05, "note_is_true": 0.9, "p4000": 0.9}
            answers = {q: {"noul": sure.get(q, 0.1)} for q in body["questions"]}
            return httpx.Response(200, json={"answers": answers, "usage": {"input_tokens": 100}})
        raise AssertionError(f"nothing else should be asked: {request.url}")


@pytest.fixture
def sarvam(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Sarvam:
    unset = ("SUPABASE_URL", "SUPABASE_SECRET_KEY", "REACHABLE_NEEDS_SUPABASE", *LIMITS)  # whatever .env says
    for name in unset:
        monkeypatch.delenv(name, raising=False)
    for name, value in ENV.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr(settings, "RUNS", tmp_path)
    fake = Sarvam()
    monkeypatch.setattr(routes, "outside", lambda: httpx.AsyncClient(transport=httpx.MockTransport(fake)))
    return fake


@pytest.fixture
def client(sarvam: Sarvam) -> Iterator[TestClient]:
    with TestClient(module.app) as client:
        yield client


def ring(
    client: TestClient, phone: str = "+91 90000 00001", key: str | None = OWNER, **more: object
) -> httpx.Response:
    headers = {"Authorization": f"Bearer {key}"} if key else {}
    body = {"phone": phone, "item": "750 வாட் டிரில் மெஷின்", "lang": "ta-IN", **more}
    return client.post("/api/phone/call", json=body, headers=headers)


def events(tmp_path: Path, run_id: str) -> list[dict[str, Any]]:
    return [json.loads(line) for line in (tmp_path / f"{run_id}.jsonl").read_text().splitlines()]


def types(tmp_path: Path, run_id: str) -> list[str]:
    return [e["type"] for e in events(tmp_path, run_id)]


TRUSTED = {guard.SECRET_HEADER: SECRET}


# --- the guardrails ---------------------------------------------------------------------------------------


def test_only_the_owner_can_start_a_call(
    client: TestClient, sarvam: Sarvam, monkeypatch: pytest.MonkeyPatch
) -> None:
    for key in (None, "wrong", OWNER[:-1], f"{OWNER}x", SECRET):  # the tools' secret isn't the owner's key
        answer = ring(client, key=key)
        assert answer.status_code == 401 and answer.json()["error"]["code"] == "unauthorized"
    assert (
        client.post("/api/phone/call", json={}, headers={"Authorization": OWNER}).status_code == 401
    )  # no "Bearer"
    assert client.post("/api/phone/call", content=b"not json").status_code == 401  # before the body is read
    monkeypatch.setenv("REACHABLE_REAL_CALLS", "off")
    assert ring(client, key="wrong").status_code == 401  # says nothing about whether calls are on
    monkeypatch.setenv("REACHABLE_REAL_CALLS", "on")
    for unset in ("", "too-short-a-key"):  # without a proper key on our side, nobody gets in
        monkeypatch.setenv("REACHABLE_PHONE_OWNER_KEY", unset)
        assert ring(client, key=unset or "x").status_code == 401
    monkeypatch.setenv("REACHABLE_PHONE_OWNER_KEY", OWNER)
    assert ring(client).status_code == 201 and len(sarvam.placed) == 1


def test_off_stops_everything(client: TestClient, sarvam: Sarvam, monkeypatch: pytest.MonkeyPatch) -> None:
    for value in ("off", "", "yes", "ON "):  # only "on" rings, whatever its case and spaces
        monkeypatch.setenv("REACHABLE_REAL_CALLS", value)
        answer = ring(client)
        if value == "ON ":
            assert answer.status_code == 201
            continue
        assert answer.status_code == 503 and answer.json()["error"]["code"] == "real_calls_off"
    monkeypatch.delenv("REACHABLE_REAL_CALLS")
    assert ring(client).json()["error"]["code"] == "real_calls_off"
    assert len(sarvam.placed) == 1


@pytest.mark.parametrize(
    ("phone", "status", "code"),
    [("+91 90000 00009", 403, "number_not_allowed"), ("12345", 422, None), ("9000000", 422, None),
     ("+44 7700 900123", 400, "invalid_number"), ("1234567890", 400, "invalid_number")],
)  # fmt: skip
def test_only_numbers_on_the_allowlist_are_called(
    client: TestClient, sarvam: Sarvam, phone: str, status: int, code: str | None
) -> None:
    answer = ring(client, phone)
    assert answer.status_code in (status, 400)
    if code:
        assert answer.json()["error"]["code"] == code
    assert phone.replace(" ", "")[-6:] not in answer.text  # the answer never repeats the number
    assert sarvam.placed == []


def test_every_spelling_of_an_allowed_number_is_allowed(monkeypatch: pytest.MonkeyPatch) -> None:
    for name, value in ENV.items():
        monkeypatch.setenv(name, value)
    assert guard.allowlist() == {ALLOWED, "8012345678"}
    for typed in ("9000000001", "+919000000001", "09000000001", "+91 90000-00001"):
        assert guard.allowed_number(typed) == ALLOWED
    monkeypatch.setenv("REACHABLE_PHONE_ALLOWLIST", "")
    with pytest.raises(guard.Refused):
        guard.allowed_number(ALLOWED)  # an empty list allows nobody


def test_three_calls_a_day(client: TestClient, sarvam: Sarvam) -> None:
    assert [ring(client).status_code for _ in range(4)] == [201, 201, 201, 429]
    assert ring(client).json()["error"]["code"] == "daily_cap" and len(sarvam.placed) == 3


def test_the_daily_calls_and_their_minutes_come_from_the_environment(
    client: TestClient, sarvam: Sarvam, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("REACHABLE_PHONE_CALLS_PER_DAY", "1")
    monkeypatch.setenv("REACHABLE_PHONE_CALL_SECONDS", "90")
    first = ring(client)
    assert first.status_code == 201 and first.json()["max_duration_s"] == 90
    assert ring(client).status_code == 429 and len(sarvam.placed) == 1


@pytest.mark.parametrize(("typed", "calls", "seconds"), [
    ("", 3, 120), ("7", 7, 7), (" 50 ", 50, 50),  # unset: today's
    ("0", 3, 120), ("-5", 3, 120), ("two", 3, 120), ("3.5", 3, 120),  # not a whole number from 1
    ("51", 3, 51), ("601", 3, 120),  # over the most a typo may ask for: 50 calls, 600 s
])  # fmt: skip
def test_a_missing_or_mistyped_limit_keeps_todays(
    monkeypatch: pytest.MonkeyPatch, typed: str, calls: int, seconds: int
) -> None:
    monkeypatch.setenv("REACHABLE_PHONE_CALLS_PER_DAY", typed)
    monkeypatch.setenv("REACHABLE_PHONE_CALL_SECONDS", typed)
    assert (guard.calls_per_day(), guard.call_seconds()) == (calls, seconds)


def test_a_call_that_was_never_placed_does_not_count(
    client: TestClient, sarvam: Sarvam, tmp_path: Path
) -> None:
    sarvam.outbound = httpx.Response(500, json={"detail": f"bad number +91{ALLOWED}"})
    answer = ring(client)
    assert answer.status_code == 502 and answer.json()["error"]["code"] == "call_failed"
    run_id = next(p.stem for p in tmp_path.glob("run_*.jsonl"))
    assert types(tmp_path, run_id)[-4:] == ["call.status", "call.ended", "verdict.set", "run.ended"]
    verdict = events(tmp_path, run_id)[-2]
    assert (verdict["has_item"], verdict["p_yes"]) == ("unknown", None)  # never reached is not a no
    sarvam.outbound = httpx.Response(200, json={"attempt_id": "att-2"})
    assert [ring(client).status_code for _ in range(3)] == [201, 201, 201]


def test_without_its_settings_nothing_is_called(
    client: TestClient, sarvam: Sarvam, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("REACHABLE_VOICE_AGENTS_KEY")
    monkeypatch.setenv("REACHABLE_PHONE_SECRET", "short")
    answer = ring(client)
    assert answer.status_code == 503 and answer.json()["error"]["code"] == "not_configured"
    assert "REACHABLE_VOICE_AGENTS_KEY" in answer.text and "va-key" not in answer.text
    monkeypatch.setenv("REACHABLE_VOICE_AGENTS_KEY", "va-key-for-tests")
    assert "too short" in ring(client).text and sarvam.placed == []


# --- placing it ---------------------------------------------------------------------------------------------


def test_a_call_is_a_run_and_the_number_is_masked_everywhere(
    client: TestClient, sarvam: Sarvam, tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level("DEBUG")
    answer = ring(client, max_price_inr=5000)
    assert answer.status_code == 201
    body = answer.json()
    assert body["phone_masked"] == "+91 90••• ••001" and body["max_duration_s"] == 120
    [request] = sarvam.placed
    assert request.url.path == "/api/outbounds/v1/orgs/org-1/workspaces/ws-1/outbounds"
    assert request.headers["x-api-key"] == "va-key-for-tests"
    sent = json.loads(request.content)
    assert sent["user_config"] == {"user_phone_number": f"+91{ALLOWED}"}
    assert sent["app_config"]["app_id"] == "app-1" and sent["app_config"]["app_version"] == 3
    assert sent["app_config"]["connection_config"] == {
        "connection_id": "conn-1",
        "agent_phone_number": "+918000000000",
    }
    assert sent["app_config"]["app_overrides"] == {
        "initial_language_name": "Tamil", "initial_bot_message": prompt.disclosure("ta-IN"),
    }  # fmt: skip
    variables = sent["app_config"]["agent_variables"]
    assert variables["run_id"] == body["run_id"] and variables["item"] == "750 வாட் டிரில் மெஷின்"
    assert variables["budget"] == "5000" and "AI" in variables["intro"]
    hook = sent["webhook_config"]
    assert hook["url"] == "https://reachable.example/api/phone/ended"
    assert hook["metadata"] == {"run_id": body["run_id"], "token": guard.run_token(body["run_id"])}
    assert SECRET not in request.content.decode()  # the secret itself never leaves
    run = events(tmp_path, body["run_id"])
    assert [e["type"] for e in run] == [
        "run.started",
        "brief.set",
        "lead.added",
        "call.started",
        "call.status",
    ]
    assert run[2]["shop"]["phone_masked"] == "+91 90••• ••001" and run[1]["budget_inr"] == 5000
    for kept in [*(p.read_bytes() for p in tmp_path.rglob("*") if p.is_file()), caplog.text.encode()]:
        assert ALLOWED.encode() not in kept and b"90000 00001" not in kept
    assert client.get(f"/api/runs/{body['run_id']}/events").status_code == 200


@pytest.mark.parametrize("lang", get_args(Spoken))
def test_every_call_opens_with_our_ai_disclosure_in_its_language(
    client: TestClient, sarvam: Sarvam, lang: str
) -> None:
    assert ring(client, lang=lang, item="750 watt drill machine").status_code == 201
    overrides = json.loads(sarvam.placed[-1].content)["app_config"]["app_overrides"]
    # The first thing said is ours, whatever the dashboard's welcome message is.
    assert overrides["initial_bot_message"] == prompt.disclosure(lang)
    assert "AI" in overrides["initial_bot_message"] and overrides["initial_language_name"] == LANGUAGE[lang]


# --- what Voice Agents calls --------------------------------------------------------------------------------


@pytest.mark.parametrize("path", ["/api/phone/brief", "/api/phone/verdict", "/api/phone/referral"])
def test_the_tools_want_the_secret(client: TestClient, path: str) -> None:
    run_id = ring(client).json()["run_id"]
    body = {"run_id": run_id, "name": "Thirumalai Hardware"}
    for headers in (
        {},
        {guard.SECRET_HEADER: "wrong"},
        {"Authorization": "Bearer wrong"},
        {"Authorization": SECRET},
    ):
        answer = client.post(path, json=body, headers=headers)
        assert answer.status_code == 401 and answer.json()["error"]["code"] == "unauthorized"
    for headers in (TRUSTED, {"Authorization": f"Bearer {SECRET}"}):
        assert client.post(path, json=body, headers=headers).status_code == 200


def test_the_brief(client: TestClient) -> None:
    run_id = ring(client, max_price_inr=5000).json()["run_id"]
    brief = client.post("/api/phone/brief", json={"run_id": run_id}, headers=TRUSTED).json()
    assert brief["item"] == "750 வாட் டிரில் மெஷின்" and brief["budget_inr"] == 5000
    assert brief["language"] == "Tamil" and brief["intro"].startswith("வணக்கம்")
    assert client.post("/api/phone/brief", json={"run_id": "run_nope"}, headers=TRUSTED).status_code == 404


def test_a_verdict_during_the_call_is_only_a_hint(client: TestClient, sarvam: Sarvam, tmp_path: Path) -> None:
    run_id = ring(client).json()["run_id"]
    # What Voice Agents' save_verdict sends: no transcript, only the agent's guesses.
    for said in (
        {"has_item": "yes", "price_inr": "₹5,000"},
        {"has_item": "no"},
        {"has_item": "not sure"},
        {},
    ):
        answer = client.post("/api/phone/verdict", json={"run_id": run_id, **said}, headers=TRUSTED)
        # One answer whatever it heard: never "ask again".
        assert answer.json() == {"say": "Saved. Thank them, say goodbye and end the call."}
    run = events(tmp_path, run_id)
    hints = [(e["has_item"], e.get("price_inr")) for e in run if e["type"] == "verdict.hint"]
    assert hints == [("yes", 5000), ("no", None), ("unknown", None), ("unknown", None)]
    assert "verdict.set" not in types(tmp_path, run_id) and sarvam.prism == []  # nothing judged yet


def hinted(client: TestClient, run_id: str, has_item: str, price: int | None = None) -> None:
    client.post("/api/phone/verdict", json={"run_id": run_id, "has_item": has_item, "price_inr": price},
                headers=TRUSTED)  # fmt: skip


def verdict_of(tmp_path: Path, run_id: str) -> tuple[str, float | None, int | None]:
    [found] = [e for e in events(tmp_path, run_id) if e["type"] == "verdict.set"]
    return found["has_item"], found["p_yes"], found.get("price_inr")


def test_at_the_end_the_verdict_comes_from_the_transcript(
    client: TestClient, sarvam: Sarvam, tmp_path: Path
) -> None:
    run_id = ring(client).json()["run_id"]
    hinted(client, run_id, "no", 5000)  # the agent got both wrong
    client.post("/api/phone/ended", json=webhook(run_id))
    # They said yes and ₹4000: Prism finds that in the transcript, and the agent's ₹5000 never counts.
    assert verdict_of(tmp_path, run_id) == ("yes", 0.95, 4000)
    assert any("p4000" in asked["questions"] for asked in sarvam.prism)

    run_id = ring(client).json()["run_id"]
    hinted(client, run_id, "yes", 4000)
    sarvam.prism.clear()
    client.post("/api/phone/ended", json=webhook(run_id))
    # A hinted price they did say is taken as it is, without asking Prism about prices.
    assert verdict_of(tmp_path, run_id) == ("yes", 0.95, 4000)
    assert not any(q.startswith("p") for asked in sarvam.prism for q in asked["questions"] if q[1:].isdigit())


def test_a_price_only_the_agent_said_does_not_count(client: TestClient, tmp_path: Path) -> None:
    run_id = ring(client).json()["run_id"]
    hinted(client, run_id, "yes", 4000)
    agreed = [
        {"role": "agent", "en_text": "Hello, I'm an AI assistant. Do you have a drill machine? Is it ₹4000?"},
        {"role": "user", "en_text": "Yes, we have it, that's right."},
    ]
    client.post("/api/phone/ended", json=webhook(run_id, interaction_transcript=agreed))
    # Prism is sure of p4000 here, but the shopkeeper never said 4000: "has it, price not confirmed".
    assert verdict_of(tmp_path, run_id) == ("yes", 0.95, None)


@pytest.mark.parametrize("transcript", [None, [], "", [{"role": "agent", "en_text": "Hello?"}]])
def test_without_a_transcript_the_verdict_stays_unknown(
    client: TestClient, sarvam: Sarvam, tmp_path: Path, transcript: object
) -> None:
    run_id = ring(client).json()["run_id"]
    hinted(client, run_id, "yes", 4000)
    client.post("/api/phone/ended", json=webhook(run_id, interaction_transcript=transcript))
    # Never the agent's guess: without the shopkeeper's words there is nothing to judge.
    assert verdict_of(tmp_path, run_id) == ("unknown", None, None)
    assert (
        types(tmp_path, run_id)[-1] == "run.ended" and events(tmp_path, run_id)[-1]["reason"] == "exhausted"
    )
    assert sarvam.prism == []


def town(name: str, lat: float, lng: float) -> dict[str, Any]:
    """A place as Photon answers it."""
    return {
        "geometry": {"coordinates": [lng, lat]},
        "properties": {"countrycode": "IN", "name": name, "state": "Maharashtra", "osm_key": "place",
                       "osm_value": "town", "osm_type": "N", "osm_id": 1},
    }  # fmt: skip


def referred(client: TestClient, tmp_path: Path, run_id: str, name: str, place: str | None) -> dict[str, Any]:
    client.post(
        "/api/phone/referral", json={"run_id": run_id, "name": name, "place_hint": place}, headers=TRUSTED
    )
    return [e for e in events(tmp_path, run_id) if e["type"] == "lead.added"][-1]


def test_a_referral_is_a_lead_once(client: TestClient, tmp_path: Path) -> None:
    run_id = ring(client).json()["run_id"]
    named = {"run_id": run_id, "name": "Thirumalai Hardware", "place_hint": "Lonand"}
    for _ in range(2):
        client.post("/api/phone/referral", json=named, headers=TRUSTED)
    run = events(tmp_path, run_id)
    assert [e["type"] for e in run].count("referral.captured") == 1
    lead = [e for e in run if e["type"] == "lead.added"][-1]
    assert (lead["lead_id"], lead["referred_by"], lead["shop"]["name"]) == (
        "lead-1-r1", "lead-1", "Thirumalai Hardware")  # fmt: skip


def test_after_a_referral_the_agent_only_thanks_them_and_ends(client: TestClient) -> None:
    for lang, extra in (("mr-IN", 'never "अच्छा"'), ("ta-IN", None)):
        run_id = ring(client, lang=lang, item="750 watt drill machine").json()["run_id"]
        named = {"run_id": run_id, "name": "शिंदे हार्डवेअर"}
        say = client.post("/api/phone/referral", json=named, headers=TRUSTED).json()["say"]
        assert say.startswith(
            "Saved. Don't say the shop back or ask anything more, not even its phone number."
        )
        assert (
            "say goodbye, then end the call" in say and "as a question" not in say
        )  # no place: nothing to check
        assert f"Only {'Marathi' if lang == 'mr-IN' else 'Tamil'} words." in say
        assert (extra in say) if extra else "अच्छा" not in say


def test_a_place_is_said_back_once_and_can_be_corrected(client: TestClient, tmp_path: Path) -> None:
    run_id = ring(client, lang="mr-IN", item="750 watt drill machine").json()["run_id"]
    named = {"run_id": run_id, "name": "शिंदे हार्डवेअर", "place_hint": "कॅटरज"}
    say = client.post("/api/phone/referral", json=named, headers=TRUSTED).json()["say"]
    assert 'say it once as a question (in Marathi: "कॅटरज, बरोबर?")' in say
    assert "call save_referral again with the same shop and the right place" in say
    assert say.endswith('never "अच्छा".')  # and then only thanks and goodbye
    client.post("/api/phone/referral", json=named, headers=TRUSTED)  # the same again: nothing new
    client.post("/api/phone/referral", json={**named, "place_hint": "कात्रज"}, headers=TRUSTED)  # corrected
    run = events(tmp_path, run_id)
    assert [e["type"] for e in run].count("referral.captured") == 1
    leads = [e for e in run if e["type"] == "lead.added" and e["lead_id"] == "lead-1-r1"]
    assert [lead["shop"]["place"]["name"] for lead in leads] == ["कॅटरज", "कात्रज"]


def test_the_livekit_agent_says_a_place_back_before_saving_it() -> None:
    from reachable.call.prompt import instructions

    text = instructions(Brief(lang="mr-IN", item="ड्रिल मशीन"))
    assert "say the place back once as a question" in text and '"कात्रज, बरोबर?"' in text
    assert text.index("say the place back") < text.index("Then call record_referral with the place")


def ended_with_referral(client: TestClient, tmp_path: Path, place: str | None) -> list[dict[str, Any]]:
    run_id = ring(client, lang="mr-IN", item="750 watt drill machine").json()["run_id"]
    named = {"run_id": run_id, "name": "शिंदे हार्डवेअर", "place_hint": place}
    client.post("/api/phone/referral", json=named, headers=TRUSTED)
    client.post("/api/phone/ended", json=webhook(run_id))
    return events(tmp_path, run_id)


def proposal_of(run: list[dict[str, Any]]) -> dict[str, Any]:
    [raised] = [e for e in run if e["type"] == "proposal.raised"]
    return raised


def test_a_misheard_place_we_know_is_proposed_under_its_own_name(
    client: TestClient, sarvam: Sarvam, tmp_path: Path
) -> None:
    # Call 3, 28 Dec 2026: "कॅटरजला शिंदे हार्डवेअरला बघा", with Katraj heard as "कॅटरज".
    run = ended_with_referral(client, tmp_path, "कॅटरज")
    raised = proposal_of(run)
    assert (raised["kind"], raised["lead_id"], raised["heard"]) == ("call_referral", "lead-1-r1", "कॅटरज")
    assert raised["place"] == {"name": "कात्रज", "lat": 18.4481, "lng": 73.8586, "approx": True}
    assert "candidates" not in raised  # sure: nothing to choose from
    assert raised["message"] == "कात्रज येथील शिंदे हार्डवेअर ला फोन करायचा का?"
    assert raised["message_en"] == "Call शिंदे हार्डवेअर in कात्रज?"
    assert run[-1]["type"] == "proposal.raised"  # the run waits for the buyer's answer
    assert sarvam.asked_photon == [] and sarvam.asked_105b == []


def test_a_place_photon_knows_near_the_town_is_proposed(
    client: TestClient, sarvam: Sarvam, tmp_path: Path
) -> None:
    sarvam.photon = [town("Lonand", 18.0414, 74.1866), town("Lonand", 21.0, 79.0)]
    raised = proposal_of(ended_with_referral(client, tmp_path, "Lonand"))
    assert raised["place"] == {"name": "Lonand", "lat": 18.041, "lng": 74.187, "approx": True}
    assert sarvam.asked_105b == []


def test_when_unsure_105b_picks_one_of_the_places_near_the_run(
    client: TestClient, sarvam: Sarvam, tmp_path: Path
) -> None:
    sarvam.photon, sarvam.picks = [], [3]
    raised = proposal_of(ended_with_referral(client, tmp_path, "Kothrud a"))
    names = [c["name"] for c in raised["candidates"]]
    assert raised["place"]["name"] == names[2] and raised["place"]["approx"] is True
    [asked] = sarvam.asked_105b
    assert "Words heard: Kothrud a" in asked and all(
        f"{n}. {name}" in asked for n, name in enumerate(names, 1)
    )


@pytest.mark.parametrize("pick", [0, 99, -1, "Pune", True])  # none, or anything that isn't one of the list
def test_105b_can_only_choose_never_invent(
    client: TestClient, sarvam: Sarvam, tmp_path: Path, pick: object
) -> None:
    sarvam.photon, sarvam.picks = [], [pick]
    raised = proposal_of(ended_with_referral(client, tmp_path, f"Kothrud {pick}"))
    assert raised["place"]["unlocated"] is True and raised["place"]["name"] == f"Kothrud {pick}"
    assert raised["candidates"]  # the places near the run, to correct it to
    assert raised["message"].startswith(f"Kothrud {pick} येथील")


def test_a_place_photon_cannot_answer_is_still_asked_about(
    client: TestClient, sarvam: Sarvam, tmp_path: Path
) -> None:
    sarvam.photon, sarvam.picks = httpx.Response(503), [0]
    raised = proposal_of(ended_with_referral(client, tmp_path, "Somewhere odd"))
    assert raised["place"]["unlocated"] is True


def test_no_place_said_is_proposed_in_the_town(client: TestClient, sarvam: Sarvam, tmp_path: Path) -> None:
    raised = proposal_of(ended_with_referral(client, tmp_path, None))
    assert "heard" not in raised and raised["place"]["approx"] is True and sarvam.asked_105b == []


def answer(client: TestClient, run_id: str, **body: object) -> httpx.Response:
    return client.post(f"/api/phone/runs/{run_id}/answer", json={"proposal_id": "prop-lead-1-r1", **body},
                       headers={"Authorization": f"Bearer {OWNER}"})  # fmt: skip


def test_the_buyer_confirms_or_corrects_where_the_referred_shop_is(
    client: TestClient, sarvam: Sarvam, tmp_path: Path
) -> None:
    sarvam.photon, sarvam.picks = [], [0]
    run = ended_with_referral(client, tmp_path, "Kothrud x")
    run_id, offered = run[0]["run"], proposal_of(run)["candidates"]
    assert client.post(f"/api/phone/runs/{run_id}/answer", json={"proposal_id": "prop-lead-1-r1",
                       "accepted": True}).status_code == 401  # fmt: skip
    assert answer(client, run_id, accepted=True, choice=len(offered)).status_code == 400  # not one offered
    assert answer(client, run_id, accepted=True, choice=0, place="Katraj").status_code == 400
    chosen = answer(client, run_id, accepted=True, choice=1)
    assert chosen.status_code == 200 and chosen.json()["place"] == offered[1]
    run = events(tmp_path, run_id)
    assert run[-3]["type"] == "proposal.answered" and run[-3]["place"] == offered[1]
    assert run[-2]["type"] == "lead.added" and run[-2]["shop"]["place"] == offered[1]
    assert run[-1] == {**run[-1], "type": "run.ended", "reason": "found"}  # the first shop had it
    assert answer(client, run_id, accepted=True).json()["error"]["code"] == "already_answered"


def test_a_typed_place_is_looked_up_and_a_no_ends_the_run_declined(
    client: TestClient, sarvam: Sarvam, tmp_path: Path
) -> None:
    sarvam.photon, sarvam.picks = [], [0]
    run_id = ended_with_referral(client, tmp_path, "Kothrud y")[0]["run"]
    typed = answer(client, run_id, accepted=True, place="Katraj").json()
    assert typed["place"] == {"name": "कात्रज", "lat": 18.4481, "lng": 73.8586, "approx": True}

    sarvam.picks = [0]
    run = ended_with_referral(client, tmp_path, "Kothrud z")
    # The first shop said yes in TRANSCRIPT, so "found" wins over the "no" to the referral.
    answer(client, run[0]["run"], accepted=False)
    assert events(tmp_path, run[0]["run"])[-1]["reason"] == "found"


def test_the_tools_tell_the_agent_to_stop(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    run_id = ring(client).json()["run_id"]
    monkeypatch.setattr(guard, "call_seconds", lambda: -60)  # as if the two minutes were long gone
    for path in ("/api/phone/verdict", "/api/phone/referral"):
        said = client.post(path, json={"run_id": run_id, "name": "x"}, headers=TRUSTED).json()["say"]
        assert "end the call now" in said
    monkeypatch.setattr(guard, "call_seconds", lambda: 120)
    monkeypatch.setenv("REACHABLE_REAL_CALLS", "off")
    said = client.post("/api/phone/brief", json={"run_id": run_id}, headers=TRUSTED).json()["say"]
    assert "switched off" in said


# --- the end ------------------------------------------------------------------------------------------------


def webhook(run_id: str, status: str = "connected", token: str | None = None, **more: Any) -> dict[str, Any]:  # noqa: ANN401
    return {
        "attempt_id": "att-1", "status": status, "app_id": "app-1", "app_version": 3,
        "channel_info": {"channel_type": "v2v", "channel_provider": "exotel",
                         "agent_phone_number": "+918000000000"},
        "duration": 41.2 if status == "connected" else None,
        "interaction_transcript": TRANSCRIPT if status == "connected" else None,
        "webhook_config": {"url": "https://reachable.example/api/phone/ended",
                           "metadata": {"run_id": run_id, "token": token or guard.run_token(run_id)}},
        **more,
    }  # fmt: skip


def test_the_webhook_wants_the_runs_token(client: TestClient, tmp_path: Path) -> None:
    run_id = ring(client).json()["run_id"]
    other = ring(client).json()["run_id"]
    for body in (
        webhook(run_id, token="0" * 64),
        webhook(run_id, token=guard.run_token(other)),
        {"status": "x"},
    ):
        assert client.post("/api/phone/ended", json=body).status_code == 401
    assert "run.ended" not in types(tmp_path, run_id)


def test_the_end_of_a_call_is_told_in_a_searchs_order(client: TestClient, tmp_path: Path) -> None:
    run_id = ring(client).json()["run_id"]
    assert client.post("/api/phone/ended", json=webhook(run_id)).json() == {"ok": True}
    run = events(tmp_path, run_id)
    assert [e["type"] for e in run][4:] == ["call.status", "call.status", *["call.turn"] * 4,
                                             "call.ended", "verdict.set", "run.ended"]  # fmt: skip
    turns = [e for e in run if e["type"] == "call.turn"]
    assert [t["speaker"] for t in turns] == ["agent", "shop", "agent", "shop"]
    assert (turns[1]["text"], turns[1]["lang"]) == (
        "ஆமா, இருக்கு. ₹4000.",
        "ta-IN",
    )  # their words, not the English
    assert "90000 00002" not in turns[3]["text"] and "+91 90••• ••002" in turns[3]["text"]
    assert run[-3] == {**run[-3], "duration_s": 41, "reached": True}
    assert (run[-2]["has_item"], run[-2]["price_inr"]) == ("yes", 4000) and run[-1]["reason"] == "found"
    # Said twice, kept once.
    assert client.post("/api/phone/ended", json=webhook(run_id)).status_code == 200
    assert len(events(tmp_path, run_id)) == len(run)


@pytest.mark.parametrize("status", ["no_answer", "busy", "failed", "something new"])
def test_nobody_reached_is_not_a_no(client: TestClient, tmp_path: Path, status: str) -> None:
    run_id = ring(client).json()["run_id"]
    client.post("/api/phone/ended", json=webhook(run_id, status))
    run = events(tmp_path, run_id)
    assert run[-4]["status"] == (status if status != "something new" else "failed")
    assert (run[-3]["reached"], run[-2]["has_item"], run[-2]["p_yes"], run[-1]["reason"]) == (
        False, "unknown", None, "exhausted")  # fmt: skip


def test_a_transcript_in_any_shape() -> None:
    expected = [("agent", "Do you have it?"), ("shop", "ஆமா")]
    shapes = [
        [
            {"role": "agent", "en_text": "Do you have it?"},
            {"role": "user", "en_text": "Yes", "indic_text": "ஆமா"},
        ],
        json.dumps([{"role": "assistant", "content": "Do you have it?"}, {"role": "user", "text": "ஆமா"}]),
        "Agent: Do you have it?\nUser: ஆமா\nnoise without a role",
    ]
    for shape in shapes:
        assert turns_of(shape) == expected
    assert turns_of(None) == turns_of({"x": 1}) == turns_of([1, {"role": "user"}]) == []


def test_a_yes_from_the_owners_own_call_is_a_request_from_that_run(
    client: TestClient, sarvam: Sarvam, tmp_path: Path
) -> None:
    tags = {"name": "Shinde Hardware", "shop": "hardware", "phone": "9000000009"}
    sarvam.near = [{"type": "way", "id": 77, "center": {"lat": 18.45, "lon": 73.86}, "tags": tags}]
    run_id = ended_with_referral(client, tmp_path, "कॅटरज")[0]["run"]
    made = answer(client, run_id, accepted=True).json()["request"]
    assert made["message"] == "We'll call when this shop has agreed to be called."  # not on the allowlist
    owner = {"Authorization": f"Bearer {OWNER}"}
    rows = client.get("/api/owner/requests", headers=owner).json()["requests"]
    [row] = [r for r in rows if r["id"] == made["id"]]
    assert (row["source"], row["referred_from"], row["name"]) == ("referral", run_id, "The owner's call")
    assert row["shop"]["osm_id"] == "osm-w77" and row["place"] == "कात्रज" and row["callable"] is False
