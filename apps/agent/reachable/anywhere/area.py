"""`GET /api/area`: everything the map and both modes need for one place. docs/API.md, "Anywhere"."""

from datetime import datetime
from typing import Any

from reachable.anywhere.osm import Flat, Locality, Parsed, name_tag, real_shops, road_km

ATTRIBUTION = "© OpenStreetMap contributors"
RADIUS_KM = 5
FARTHER_RADIUS_KM = 1.5
UNIT = 1  # metre: Gandhipuram's roads in 93 KB, and 83 KB in 2 m (2026-12-27). The towns are in 0.5


def area_id(lat: float, lng: float) -> str:
    return f"{lat:.3f},{lng:.3f}"


def farther(locality: Locality, flat: Flat, script_code: str) -> dict[str, Any]:
    out: dict[str, Any] = {"name": locality.names.get("en", locality.name)}
    if local := locality.names.get(script_code):
        out["name_local"] = local
    return out | {
        "lat": round(locality.lat, 4), "lng": round(locality.lng, 4), "radius_km": FARTHER_RADIUS_KM,
        "road_km": road_km(flat.metres(locality.lat, locality.lng)),
    }  # fmt: skip


def respond(
    place: dict[str, Any],
    parsed: Parsed | None,
    shops: list[dict[str, Any]],  # what anybody may know of the invented ones: never their stock
    beyond: list[Locality],
    expires: datetime,
) -> dict[str, Any]:
    lat, lng = place["lat"], place["lng"]
    flat = Flat(lat, lng)
    code = name_tag(place["language"]["lang"])
    if parsed:
        world = {"status": "ok", "roads": parsed.roads, "water": parsed.water}
        real: dict[str, Any] = {"status": "ok", "shops": real_shops(parsed, code)}
    else:
        world = {"status": "unavailable", "roads": [], "water": []}
        real = {"status": "unavailable", "shops": []}
    return {
        "id": area_id(lat, lng),
        "place": place,
        "center": {"name": place["name"], "lat": lat, "lng": lng},
        "radius_km": RADIUS_KM,
        "map": {"status": world["status"], "origin": {"lat": lat, "lng": lng}, "unit": UNIT,
                "roads": world["roads"], "water": world["water"], "buildings": []},
        "demo": {"shops": shops, "farther": [farther(b, flat, code) for b in beyond]},
        "real": real,
        "attribution": ATTRIBUTION,
        "expires_at": expires.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
    }  # fmt: skip
