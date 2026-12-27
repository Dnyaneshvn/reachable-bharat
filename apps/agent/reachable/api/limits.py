"""How much one visitor, and everybody together, may use. Days are IST days. The counting is in `store.py`."""

import hashlib
import hmac
import ipaddress
import os
from datetime import datetime, timedelta, timezone

from reachable import settings
from reachable.api import service
from reachable.store import Quota, Store

IST = timezone(timedelta(hours=5, minutes=30))
# A plan that is never started costs little, so changing the question is free. Within reason.
PLANS_PER_VISITOR = 20
TRIES_PER_WINDOW, TRY_WINDOW_SECONDS = 5, 600


def today() -> str:
    return datetime.now(IST).date().isoformat()


def seconds_to_midnight() -> int:
    now = datetime.now(IST)
    midnight = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return int((midnight - now).total_seconds()) + 1


def visitor_id(address: str) -> str:
    """Tells visitors apart without keeping their address. New every day, so days can't be joined up.
    A home gets a whole /64 of IPv6 addresses, so that counts as one."""
    try:
        ip = ipaddress.ip_address(address)
        if ip.version == 6:
            address = str(ipaddress.ip_network(f"{ip}/64", strict=False))
    except ValueError:
        pass
    secret = os.environ["LIVEKIT_API_SECRET"].encode()
    return hmac.new(secret, f"{today()}|{address}".encode(), hashlib.sha256).hexdigest()[:32]


def _midnight() -> datetime:
    return datetime.now(IST).replace(hour=0, minute=0, second=0, microsecond=0)


def _searches(visitor: str) -> Quota:
    # The scheduled agent has its own share. Its searches count towards everybody's day like any other.
    mine = service.searches_a_day() if service.is_service(visitor) else settings.SEARCHES_PER_VISITOR
    return Quota("demo", mine, _midnight(), settings.SEARCHES_PER_DAY, _midnight())


async def may_plan(store: Store, visitor: str) -> int:
    """Counts a plan. Returns how many searches this visitor can still start today."""
    left = await store.reserve(_searches(visitor), visitor, None, count=False)
    await store.reserve(Quota("plan", PLANS_PER_VISITOR, _midnight(), None, _midnight()), visitor, None)
    return left


async def count_search(store: Store, visitor: str, run_id: str) -> None:
    """Once, however often Start is pressed."""
    await store.reserve(_searches(visitor), visitor, run_id)


async def count_dictation(store: Store, visitor: str) -> None:
    most = settings.DICTATIONS_PER_VISITOR, settings.DICTATIONS_PER_DAY
    await store.reserve(Quota("dictate", most[0], _midnight(), most[1], _midnight()), visitor, None)


async def count_photo(store: Store, visitor: str) -> None:
    most = settings.PHOTOS_PER_VISITOR, settings.PHOTOS_PER_DAY
    await store.reserve(Quota("photo", most[0], _midnight(), most[1], _midnight()), visitor, None)


async def count_try(store: Store, visitor: str, run_id: str) -> None:
    since = datetime.now(IST) - timedelta(seconds=TRY_WINDOW_SECONDS)
    await store.reserve(
        Quota("try", TRIES_PER_WINDOW, since, settings.TRIES_PER_DAY, _midnight()), visitor, run_id
    )


async def count_place_lookup(store: Store, visitor: str) -> None:
    most = settings.PLACE_LOOKUPS_PER_VISITOR, settings.PLACE_LOOKUPS_PER_DAY
    await store.reserve(Quota("place", most[0], _midnight(), most[1], _midnight()), visitor, None)


async def count_area(store: Store, visitor: str) -> None:
    quota = Quota("area", settings.AREAS_PER_VISITOR, _midnight(), None, _midnight())
    await store.reserve(quota, visitor, None)


async def count_new_area(store: Store, visitor: str) -> None:
    """Only when the shops are written: that costs credits. A visitor's own share is the same as for areas."""
    quota = Quota(
        "new-area", settings.AREAS_PER_VISITOR, _midnight(), settings.NEW_AREAS_PER_DAY, _midnight()
    )
    await store.reserve(quota, visitor, None)
