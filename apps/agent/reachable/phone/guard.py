"""What must be true before a real phone rings, and before anything Voice Agents sends us is believed.

Read from the environment on every call, not at import, so that `REACHABLE_REAL_CALLS=off` stops calls without
a restart wherever the variable can be changed live.
"""

import hashlib
import hmac
import logging
import os
import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta, timezone

from reachable.call.numbers import mask_phone, normalise_phone

# Today's limits, kept when the variables are unset or not a whole number in range.
CALLS_PER_DAY = 3  # for everybody together: each one is a real phone ringing, at ₹3.50 a minute
CALL_SECONDS = 120  # the dashboard's max call length must match: only Voice Agents can hang up
_MOST_CALLS, _MOST_SECONDS = 50, 600  # a typo ("300") mustn't become 300 real calls
SECRET_HEADER = "X-Reachable-Secret"
logger = logging.getLogger("reachable.phone")


class Refused(Exception):
    """`code` is for the API's answer. The message never holds the number."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def _whole(name: str, default: int, most: int) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    value = int(raw) if raw.isdigit() else 0
    if not 1 <= value <= most:
        logger.warning("%s is %r, not a whole number from 1 to %d: using %d", name, raw, most, default)
        return default
    return value


def calls_per_day() -> int:
    """`REACHABLE_PHONE_CALLS_PER_DAY`, for everybody together."""
    return _whole("REACHABLE_PHONE_CALLS_PER_DAY", CALLS_PER_DAY, _MOST_CALLS)


def call_seconds() -> int:
    """`REACHABLE_PHONE_CALL_SECONDS`: after this, every tool tells the agent to end the call."""
    return _whole("REACHABLE_PHONE_CALL_SECONDS", CALL_SECONDS, _MOST_SECONDS)


def real_calls_on() -> bool:
    """Off unless it says on: a missing or mistyped value never rings anybody."""
    return os.environ.get("REACHABLE_REAL_CALLS", "off").strip().lower() == "on"


def ist_time() -> str:
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).strftime("%H:%M")


def shops_open() -> bool:
    hours = os.getenv("REACHABLE_CALL_HOURS", "09:00-20:30").strip()
    clock = r"(?:[01]\d|2[0-3]):[0-5]\d"
    if not re.fullmatch(f"{clock}-{clock}", hours):
        return False
    start, end = hours.split("-")
    return start <= ist_time() < end


def call_allowed_now(*, own: bool = False) -> bool:
    if shops_open():
        return True
    if not own:
        return False
    try:
        end = datetime.fromisoformat(os.environ.get("REACHABLE_SELF_CALL_ANYTIME_UNTIL", "").strip())
    except ValueError:
        return False
    return end.tzinfo is not None and datetime.now(UTC) < end


def allowlist() -> set[str]:
    """`REACHABLE_PHONE_ALLOWLIST`: numbers separated by commas, in any of +91 98…, 098… or 98…."""
    found = (normalise_phone(n) for n in os.environ.get("REACHABLE_PHONE_ALLOWLIST", "").split(","))
    return {n for n in found if n}


def allowed_number(typed: str, *, from_osm: bool = False) -> str:
    """The ten digits, if this number may be called. Refuses all others, and says nothing about the list."""
    if not real_calls_on():
        raise Refused("real_calls_off", "Real calls are switched off.")
    national = normalise_phone(typed)
    if national is None:
        raise Refused("invalid_number", "That isn't a whole Indian phone number.")
    if not from_osm and national not in allowlist():
        raise Refused("number_not_allowed", "That number can't be called.")
    return national


def masked(national: str) -> str:
    return mask_phone(national)


@dataclass(frozen=True)
class VoiceAgents:
    """Where to place calls. All of it is in Voice Agents' dashboard: the key under Settings → API Key."""

    key: str
    org: str
    workspace: str
    app_id: str
    app_version: int
    connection_id: str
    from_number: str  # the number the call comes from, as Voice Agents has it: "+9180…"
    public_url: str  # where Voice Agents reaches our API: its webhook goes to {public_url}/api/phone/ended
    secret: str


_NEEDED = {
    "key": "REACHABLE_VOICE_AGENTS_KEY",
    "org": "REACHABLE_VOICE_AGENTS_ORG",
    "workspace": "REACHABLE_VOICE_AGENTS_WORKSPACE",
    "app_id": "REACHABLE_VOICE_AGENTS_APP",
    "app_version": "REACHABLE_VOICE_AGENTS_APP_VERSION",
    "connection_id": "REACHABLE_VOICE_AGENTS_CONNECTION",
    "from_number": "REACHABLE_VOICE_AGENTS_FROM",
    "public_url": "REACHABLE_PUBLIC_URL",
    "secret": "REACHABLE_PHONE_SECRET",
}


def missing() -> list[str]:
    """The names of what isn't set. Names only: never a value."""
    return [name for name in _NEEDED.values() if not os.environ.get(name, "").strip()]


def voice_agents() -> VoiceAgents:
    if gaps := missing():
        raise Refused("not_configured", f"Calls to phones aren't set up: {', '.join(gaps)}.")
    values = {field: os.environ[name].strip() for field, name in _NEEDED.items()}
    if len(values["secret"]) < 24:
        raise Refused("not_configured", "REACHABLE_PHONE_SECRET is too short: use at least 24 characters.")
    try:
        version = int(values.pop("app_version"))
    except ValueError as error:
        raise Refused("not_configured", "REACHABLE_VOICE_AGENTS_APP_VERSION must be a number.") from error
    values["public_url"] = values["public_url"].rstrip("/")
    return VoiceAgents(app_version=version, **values)


def secret_ok(given: str | None) -> bool:
    """For the endpoints Voice Agents calls. A missing secret on our side refuses everything."""
    ours = os.environ.get("REACHABLE_PHONE_SECRET", "").strip()
    return bool(ours) and len(ours) >= 24 and given is not None and hmac.compare_digest(given, ours)


def owner_ok(authorization: str | None) -> bool:
    """`POST /api/phone/call` until there is sign-in: only the owner, with `REACHABLE_PHONE_OWNER_KEY` as a
    bearer token, so nobody else can use up the day's three calls. Unset or short, it lets nobody in."""
    ours = os.environ.get("REACHABLE_PHONE_OWNER_KEY", "").strip()
    if len(ours) < 24 or not authorization or not authorization.lower().startswith("bearer "):
        return False
    return hmac.compare_digest(authorization[7:].strip(), ours)


def run_token(run_id: str) -> str:
    """Goes out in the webhook's `metadata` and comes back with it. Voice Agents can't put a header on a
    webhook given with the call, so this stands in for the secret, without sending the secret itself."""
    ours = os.environ.get("REACHABLE_PHONE_SECRET", "").strip()
    return hmac.new(ours.encode(), f"phone-webhook:{run_id}".encode(), hashlib.sha256).hexdigest()


def token_ok(run_id: str, given: object) -> bool:
    ours = os.environ.get("REACHABLE_PHONE_SECRET", "").strip()
    return bool(ours) and isinstance(given, str) and hmac.compare_digest(given, run_token(run_id))
