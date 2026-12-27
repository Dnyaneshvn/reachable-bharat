"""An area, built once and kept for a day: its place, map, real shops and invented shops.

Kept in the store (Supabase's `areas` table, or a file in development) under its rounded point, for everybody
alike, with nothing about who asked. Overpass's policy asks for no more than needed, and the invented shops
cost credits, so a second visitor gets the same ones, from whichever API instance answers.
"""

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from reachable.anywhere import geo, osm
from reachable.anywhere.area import area_id, respond
from reachable.anywhere.invent import invent
from reachable.anywhere.spots import place_blind, place_shops
from reachable.anywhere.town import AreaTown
from reachable.store import Store
from reachable.usage import Meter

logger = logging.getLogger("reachable.anywhere")

KEEP = timedelta(hours=24)
# Without OpenStreetMap the shops stand anywhere and the map is empty: try again soon.
KEEP_WITHOUT_MAP = timedelta(minutes=10)


@dataclass(frozen=True)
class Built:
    response: dict[str, Any]
    town: AreaTown


class AreaCache:
    def __init__(self, store: Store) -> None:
        self.store = store

    async def read(self, key: str) -> Built | None:
        kept = await self.store.read_area(key)
        return None if kept is None else Built(kept["response"], AreaTown.model_validate(kept["town"]))

    async def write(self, key: str, built: Built) -> None:
        body = {"response": built.response, "town": built.town.model_dump(mode="json", by_alias=True)}
        try:
            await self.store.keep_area(key, body, datetime.fromisoformat(built.response["expires_at"]))
        except httpx.HTTPError:
            # It is built and paid for: this search can still go on, and the next visitor builds it again.
            logger.warning("could not keep area %s", key, exc_info=True)


_building: dict[str, asyncio.Lock] = {}


async def area_for(
    client: httpx.AsyncClient,
    lat: float,
    lng: float,
    *,
    cache: AreaCache,
    count_new: Callable[[], Awaitable[None]],
    meter: Meter | None = None,
) -> Built:
    """Raises `geo.OutsideIndia`, `geo.NotFound` or `geo.Unavailable` if there is no place to build it for."""
    lat, lng = geo.rounded(lat), geo.rounded(lng)
    if not geo.in_india(lat, lng):
        raise geo.OutsideIndia
    key = area_id(lat, lng)
    if hit := await cache.read(key):
        return hit
    async with _building.setdefault(key, asyncio.Lock()):  # two visitors at once get one area
        if hit := await cache.read(key):
            return hit
        started = time.monotonic()
        meter = meter or Meter()
        found = await geo.reverse(client, lat, lng)
        place = {**found, "lat": lat, "lng": lng}  # where they chose, named after the place nearest to it
        await count_new()
        try:
            parsed = osm.parse(await osm.fetch(client, lat, lng), osm.Flat(lat, lng), unit=1)
        except osm.Unavailable:
            parsed = None
        flat = osm.Flat(lat, lng)
        if parsed:
            near, locality, far = place_shops(parsed, flat, key)
            real_names = list(dict.fromkeys(n for s in parsed.shops for n in (s.name, *s.names.values())))
        else:
            near, locality, far, real_names = place_blind(flat, key), None, [], []
        town = await invent(
            client, meter, key=key, place=place, near=near, locality=locality if far else None, far=far,
            real_names=real_names,
        )  # fmt: skip
        expires = datetime.now(UTC) + (KEEP if parsed else KEEP_WITHOUT_MAP)
        shown = [town.public(shop) for shop in town.shops if shop.listed]
        beyond = [locality] if locality and far else []
        built = Built(respond(place, parsed, shown, beyond, expires), town)
        await cache.write(key, built)
        logger.info(
            "area %s: %d shops, map %s, %.1f s, ₹%.2f", key, len(town.shops), "ok" if parsed else "none",
            time.monotonic() - started, meter.rupees("town") + meter.rupees("agent"),  # Mayura's is "agent"
        )  # fmt: skip
        return built
