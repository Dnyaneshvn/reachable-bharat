"""Places in India by name, for the search box, and by position, for "Use my location".

Photon (photon.komoot.io) answers as somebody types. Nominatim is only the fall-back for a position: its
policy allows no search-as-you-type and at most one request a second. Both are asked from here, never from
the browser, with a User-Agent that names the app and nobody else. Data © OpenStreetMap contributors
(ODbL).

Seen 2026-12-27: Photon's `county` is the taluk or district ("Coimbatore North", "Mysuru taluk"), `city`
the town, and `district` a ward ("Ward 51"), so `area` is the city and `district` the county. With
`osm_tag=place` the reverse lookup gives the nearest locality, not a hostel.
"""

import asyncio
import logging
import math
import re
import time
from typing import Any

import httpx

from reachable.anywhere.language import of_state
from reachable.anywhere.osm import USER_AGENT

logger = logging.getLogger("reachable.anywhere")

PHOTON = "https://photon.komoot.io"
NOMINATIM = "https://nominatim.openstreetmap.org"
INDIA = (68.1, 6.5, 97.5, 35.7)  # west, south, east, north
SHOWN = 8
# Not streets or buildings: the search starts at a place, and its name is what the calls say.
PLACES = {"city", "town", "village", "suburb", "neighbourhood", "quarter", "locality", "hamlet", "borough"}
TIMEOUT_S = 6


class OutsideIndia(Exception):
    pass


class NotFound(Exception):
    pass


class Unavailable(Exception):
    pass


def rounded(value: float) -> float:
    """About 100 m. A visitor's position is never used, kept or sent on more exactly than this."""
    return round(value, 3)


def in_india(lat: float, lng: float) -> bool:
    west, south, east, north = INDIA
    return south <= lat <= north and west <= lng <= east


class _Cache:
    """In this process only: it holds what people typed, so it lasts an hour and is never written down."""

    def __init__(self, seconds: float, most: int = 2000) -> None:
        self.seconds, self.most = seconds, most
        self.kept: dict[str, tuple[float, Any]] = {}

    def get(self, key: str) -> Any:  # noqa: ANN401
        hit = self.kept.get(key)
        if hit and time.monotonic() - hit[0] < self.seconds:
            return hit[1]
        self.kept.pop(key, None)
        return None

    def put(self, key: str, value: Any) -> None:  # noqa: ANN401
        if len(self.kept) >= self.most:
            self.kept.pop(next(iter(self.kept)))
        self.kept[key] = (time.monotonic(), value)


_searched = _Cache(3600)
_reversed = _Cache(3600)


def place(
    osm_id: str, name: str, area: str | None, district: str | None, state: str, lat: float, lng: float
) -> dict[str, Any]:
    return {
        "id": osm_id, "name": name, "area": area if area != name else None, "district": district,
        "state": state, "lat": rounded(lat), "lng": rounded(lng), "language": dict(of_state(state)),
    }  # fmt: skip


def from_photon(feature: dict[str, Any]) -> dict[str, Any] | None:
    p = feature.get("properties", {})
    if p.get("countrycode") != "IN" or not p.get("name") or not p.get("state"):
        return None
    if p.get("osm_key") != "place" or p.get("osm_value") not in PLACES:
        return None
    lng, lat = feature["geometry"]["coordinates"]
    osm_id = f"osm-{p.get('osm_type', 'N').lower()}{p.get('osm_id')}"
    return place(osm_id, p["name"], p.get("city"), p.get("county"), p["state"], lat, lng)


async def search(client: httpx.AsyncClient, q: str) -> list[dict[str, Any]]:
    key = " ".join(q.casefold().split())
    if (hit := _searched.get(key)) is not None:
        return hit
    west, south, east, north = INDIA
    params = {
        "q": q, "limit": 15, "lang": "en", "osm_tag": "place", "bbox": f"{west},{south},{east},{north}",
    }  # fmt: skip
    try:
        response = await client.get(
            f"{PHOTON}/api/", params=params, headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT_S
        )
        response.raise_for_status()
        features = response.json()["features"]
    except (httpx.HTTPError, KeyError, ValueError) as error:
        logger.warning("photon search: %r", error)
        raise Unavailable from error
    found = matches(features)
    _searched.put(key, found)
    return found


async def near(
    client: httpx.AsyncClient, q: str, lat: float, lng: float, reach_km: float
) -> list[dict[str, Any]]:
    """Anything named `q` within about `reach_km`: a chowk, a road, a temple, a bus stand, not only places.
    For a shop's landmark ("Bhigwan Chowk", Baramati). Biased to the point and boxed round it, since a name
    like "Shivaji Chowk" is in every town. Photon matches written names only: "पोवई नाका" found nothing in
    Satara, "Powai Naka" and "Povai Naka" found it (2026-12-28)."""
    key = f"near|{rounded(lat)}|{rounded(lng)}|{reach_km}|{' '.join(q.casefold().split())}"
    if (hit := _searched.get(key)) is not None:
        return hit
    dlat = reach_km / 110.6
    dlng = reach_km / (111.3 * max(0.2, math.cos(math.radians(lat))))
    params = {
        "q": q, "limit": 10, "lat": lat, "lon": lng,
        "bbox": f"{lng - dlng},{lat - dlat},{lng + dlng},{lat + dlat}",
    }  # fmt: skip
    try:
        response = await client.get(
            f"{PHOTON}/api/", params=params, headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT_S
        )
        response.raise_for_status()
        features = response.json()["features"]
    except (httpx.HTTPError, KeyError, ValueError) as error:
        logger.warning("photon near: %r", error)
        raise Unavailable from error
    found = []
    for feature in features:
        p = feature.get("properties", {})
        try:
            f_lng, f_lat = feature["geometry"]["coordinates"][:2]
        except (KeyError, TypeError, ValueError):
            continue
        if p.get("name") and p.get("countrycode", "IN") == "IN":
            kind = f"{p.get('osm_key')}={p.get('osm_value')}"
            found.append({"name": p["name"], "lat": f_lat, "lng": f_lng, "kind": kind})
    _searched.put(key, found)
    return found


# Photon put five hamlets before Gandhipuram in Coimbatore for "gandhipu" (2026-12-27). Bigger places first,
# and otherwise in its order.
_SIZE = {"city": 0, "town": 0, "borough": 1, "suburb": 1, "quarter": 1, "village": 2, "neighbourhood": 2,
         "locality": 2, "hamlet": 3}  # fmt: skip


def matches(features: list[dict[str, Any]]) -> list[dict[str, Any]]:
    found: list[tuple[int, dict[str, Any]]] = []
    for feature in features:
        p = from_photon(feature)
        same = (p["name"], p["area"], p["district"]) if p else None
        if p and same not in {(f["name"], f["area"], f["district"]) for _, f in found}:
            found.append((_SIZE[feature["properties"]["osm_value"]], p))
    return [p for _, p in sorted(found, key=lambda f: f[0])][:SHOWN]


async def reverse(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    lat, lng = rounded(lat), rounded(lng)
    if not in_india(lat, lng):
        raise OutsideIndia
    key = f"{lat},{lng}"
    if (hit := _reversed.get(key)) is not None:
        return hit
    try:
        found = await _photon_reverse(client, lat, lng)
    except Unavailable:
        found = await _nominatim_reverse(client, lat, lng)
    _reversed.put(key, found)
    return found


async def _photon_reverse(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    params = {"lat": lat, "lon": lng, "lang": "en", "osm_tag": "place", "radius": 5, "limit": 5}
    try:
        response = await client.get(
            f"{PHOTON}/reverse", params=params, headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT_S
        )
        response.raise_for_status()
        features = response.json()["features"]
    except (httpx.HTTPError, KeyError, ValueError) as error:
        logger.warning("photon reverse: %r", error)
        raise Unavailable from error
    if features and all(f.get("properties", {}).get("countrycode") != "IN" for f in features):
        raise OutsideIndia
    for feature in features:
        if p := from_photon(feature):
            return p
    raise NotFound


_nominatim_lock = asyncio.Lock()
_nominatim_last = 0.0


async def _nominatim_reverse(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    global _nominatim_last
    async with _nominatim_lock:  # one request a second, from this process
        await asyncio.sleep(max(0.0, _nominatim_last + 1.05 - time.monotonic()))
        _nominatim_last = time.monotonic()
        params = {"format": "jsonv2", "lat": lat, "lon": lng, "zoom": 14, "accept-language": "en"}
        try:
            response = await client.get(
                f"{NOMINATIM}/reverse", params=params, headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT_S
            )
            response.raise_for_status()
            found = response.json()
        except (httpx.HTTPError, ValueError) as error:
            logger.warning("nominatim reverse: %r", error)
            raise Unavailable from error
    return from_nominatim(found)


def from_nominatim(found: dict[str, Any]) -> dict[str, Any]:
    address = found.get("address") or {}
    if "error" in found or not address:
        raise NotFound
    if address.get("country_code") != "in":
        raise OutsideIndia
    town = address.get("city") or address.get("town")
    # Its suburb round Gandhipuram was "Ward 51" (2026-12-27): a number is no name to give a buyer.
    named = (
        address.get(k) for k in ("neighbourhood", "quarter", "suburb", "village", "hamlet", "town", "city")
    )
    name = next((n for n in named if n and not re.match(r"ward\b", n, re.IGNORECASE)), None)
    if not name or not address.get("state"):
        raise NotFound
    osm_id = f"osm-{found.get('osm_type', 'node')[0]}{found.get('osm_id')}"
    district = address.get("state_district") or address.get("county")
    return place(osm_id, name, town, district, address["state"], float(found["lat"]), float(found["lon"]))
