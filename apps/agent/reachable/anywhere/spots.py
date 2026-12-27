"""Where the invented shops of an area stand: on its real roads, some near the buyer and some in a real
locality further out, never on a real shop's spot. The same area always gets the same spots.

Like Narhe: shops within the search radius, one on no list that another names, and a few beyond it, so that
a referral and an "ask before going farther" can both happen.
"""

import itertools
import math
import random
import re
from dataclasses import dataclass

from reachable.anywhere.osm import Flat, Locality, Parsed, Street, road_km

# Straight-line metres from the buyer. × 1.3 by road they are 0.5 to 3.4 km: all inside the default 5 km.
NEAR_AT = (350, 800, 1300, 1900, 2600)
FAR_FROM, FAR_TO = 4600, 7000  # 6.0 to 9.1 km by road: beyond 5, not beyond belief
FAR_REACH = 700  # round the locality's own point
CLEAR_OF_REAL = 40  # metres from any real shop
APART = 200
STEP = 60
# Nobody has a shop on a flyover: the first spot round Gandhipuram was on one (2026-12-27).
_NO_SHOPS = re.compile(r"flyover|bridge|overpass|underpass|subway|railway|expressway|bypass", re.IGNORECASE)


@dataclass(frozen=True)
class Spot:
    lat: float
    lng: float
    street: str
    metres: float  # from the buyer

    @property
    def road_km(self) -> float:
        return road_km(self.metres)


@dataclass(frozen=True)
class Candidate:
    x: float
    y: float
    street: Street


def _along(street: Street, flat: Flat) -> list[Candidate]:
    points = [flat(lat, lng) for lat, lng in street.line]
    out = []
    for (ax, ay), (bx, by) in itertools.pairwise(points):
        length = math.hypot(bx - ax, by - ay)
        for i in range(max(1, int(length // STEP))):
            t = (i + 0.5) / max(1, int(length // STEP))
            out.append(Candidate(ax + (bx - ax) * t, ay + (by - ay) * t, street))
    return out


def street_name(street: Street) -> str:
    return street.names.get("en", street.name)


def place_shops(parsed: Parsed, flat: Flat, seed: str) -> tuple[list[Spot], Locality | None, list[Spot]]:
    """Five spots near the buyer, a locality further out, and two or three spots there."""
    rng = random.Random(seed)
    real = [flat(s.lat, s.lng) for s in parsed.shops]

    def clear(c: Candidate, taken: list[Candidate]) -> bool:
        if not taken:
            return all(math.hypot(c.x - x, c.y - y) >= CLEAR_OF_REAL for x, y in real)
        return all(math.hypot(c.x - t.x, c.y - t.y) >= APART for t in taken)

    streets = [s for s in parsed.streets if not _NO_SHOPS.search(street_name(s))]
    candidates = [c for c in (c for s in streets for c in _along(s, flat)) if clear(c, [])]
    near: list[Candidate] = []
    for target in NEAR_AT:
        ring = [c for c in candidates if abs(math.hypot(c.x, c.y) - target) <= 200 and clear(c, near)]
        # Shops are on the bigger roads, and on different ones. A lane will do when there is nothing else.
        used = {street_name(n.street) for n in near}
        main = [c for c in ring if c.street.road_class <= 2 and street_name(c.street) not in used]
        pool = main or ring
        if pool:
            near.append(rng.choice(pool))

    def far_ones(locality: Locality) -> list[Candidate]:
        lx, ly = flat(locality.lat, locality.lng)
        return [c for c in candidates if math.hypot(c.x - lx, c.y - ly) <= FAR_REACH]

    beyond = [loc for loc in parsed.localities if FAR_FROM <= flat.metres(loc.lat, loc.lng) <= FAR_TO]
    beyond.sort(key=lambda loc: (-len(far_ones(loc)), loc.name))
    locality = beyond[0] if beyond and far_ones(beyond[0]) else None
    far: list[Candidate] = []
    if locality:
        pool = far_ones(locality)
        rng.shuffle(pool)
        for c in pool:
            if len(far) < 3 and (not far or clear(c, far)):
                far.append(c)

    def spot(c: Candidate) -> Spot:
        lat, lng = flat.back(c.x, c.y)
        return Spot(round(lat, 5), round(lng, 5), street_name(c.street), math.hypot(c.x, c.y))

    return [spot(c) for c in near], locality, [spot(c) for c in far]


def place_blind(flat: Flat, seed: str) -> list[Spot]:
    """Without a map, near spots in any direction and none further out: with no locality to name there is
    nowhere to ask about going on to."""
    rng = random.Random(seed)
    out = []
    for target in NEAR_AT:
        angle = rng.uniform(0, 2 * math.pi)
        lat, lng = flat.back(target * math.cos(angle), target * math.sin(angle))
        out.append(Spot(round(lat, 5), round(lng, 5), "", target))
    return out
