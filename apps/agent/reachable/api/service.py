"""Searches started by our own scheduled agent (Sarvam Managed Agents, `docs/COWORK.md`), not by a page.

Every scheduled run comes from Sarvam's addresses, so counting it by address would put all of them, and
everybody else on Sarvam, under one visitor's limit. The agent sends `REACHABLE_SERVICE_KEY` as a bearer token
instead, and gets a visitor of its own with its own daily limit. The limit for the whole site still applies.

Nobody watches such a run, so it is planned without questions and declines every proposal (`search/desk.py`).
"""

import hmac
import os

from fastapi import Request

# Not an address and not a hash of one, so no visitor of the site can ever be counted as it.
VISITOR = "service:cowork"
STARTED_BY = "cowork"


class WrongKey(Exception):
    """A bearer token was sent, and it isn't the service key."""


def searches_a_day() -> int:
    return int(os.environ.get("REACHABLE_SERVICE_SEARCHES", "5"))


def is_service(visitor: str) -> bool:
    return visitor == VISITOR


def caller(request: Request) -> str | None:
    """`VISITOR` with the right key, None without one. A wrong key is refused rather than counted by address,
    so a schedule with a stale key fails where somebody will see it."""
    sent = request.headers.get("authorization")
    if sent is None:
        return None
    scheme, _, token = sent.partition(" ")
    key = os.environ.get("REACHABLE_SERVICE_KEY", "")
    if scheme.lower() != "bearer" or not key or not hmac.compare_digest(token.strip().encode(), key.encode()):
        raise WrongKey
    return VISITOR
