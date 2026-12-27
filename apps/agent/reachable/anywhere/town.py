"""An area's invented shops as a town the search already knows how to call round.

The API writes it, and it goes to the worker inside the search order, so the worker needs no cache of its own
and the shops a buyer was shown are the ones that get rung.
"""

from typing import Any

from pydantic import BaseModel, ConfigDict

from reachable.demo_town import town as registry
from reachable.demo_town.town import TownShop
from reachable.events import Area


class AreaTown(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    key: str  # the area's id: its rounded point
    home: Area  # where the buyer is, as `run.started` has it
    city: str  # what an address there ends with: "Coimbatore"
    region: str  # for the shopkeepers' way of speaking: "Coimbatore North, Tamil Nadu"
    zones: dict[str, Area]  # the buyer's own first, then those further out
    local: dict[str, dict[str, str]]  # a zone's name by script
    shops: list[TownShop]

    def zone_key(self, name: str) -> str:
        return f"{self.key}/{name}"

    def public(self, shop: TownShop) -> dict[str, Any]:
        """As `GET /api/area` lists it: what a caller could know, never the stock."""
        return {
            **shop.event(), "road_km": shop.road_km[self.key], "road_estimate": True,
            "zone": registry.zone_name(shop.zone), "language": shop.language, "simulated": True,
        }  # fmt: skip


def register(area: AreaTown) -> None:
    """Into the registries the search, the planner and the shopkeepers read. Harmless to do again.

    It replaces what an earlier build of the same area put there. Shops added on top of an earlier build's
    were planned, and the worker, which knew only the new ones, broke on the first (2026-12-27)."""
    known = registry.shops()
    for old in [
        i for i, shop in known.items() if shop.town == area.key and i not in {s.id for s in area.shops}
    ]:
        del known[old]
    for old in [k for k in registry.AREAS if k.startswith(f"{area.key}/") and k not in area.zones]:
        for kept in (registry.AREAS, registry.NAMES, registry.AREA_LOCAL):
            kept.pop(old, None)
    registry.TOWNS[area.key] = area.home
    registry.NAMES[area.key] = area.city
    registry.REGIONS[area.key] = area.region
    for key, zone in area.zones.items():
        registry.AREAS[key] = zone
        registry.NAMES[key] = zone.name
        registry.AREA_LOCAL[key] = area.local.get(key, {})
    for shop in area.shops:
        known[shop.id] = shop
