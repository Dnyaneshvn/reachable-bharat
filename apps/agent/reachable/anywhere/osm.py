"""One Overpass query per area: its roads and rivers for the map, the localities round it, and its real shops.

Measured 2026-12-27 round Gandhipuram (Coimbatore) and Sarasvatipuram (Mysuru): 2,315 and 2,133 elements,
2.2 and 2.1 MB, in 3.9 and 6.2 s from overpass-api.de. Data © OpenStreetMap contributors (ODbL).

The map is encoded like `apps/web/scripts/bake-map.ts` encodes the towns, so the same code draws it, but
from the area's own centre: a flat projection from Phaltan would be kilometres off in Chennai.
"""

import logging
import math
from dataclasses import dataclass, field
from typing import Any

import httpx

logger = logging.getLogger("reachable.anywhere")

USER_AGENT = "Reachable/1.0"
SERVERS = ("https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter")
TIMEOUT_S = 25

MAIN_REACH_M = 9000  # where a farther shop can be, and the map from high up
STREET_REACH_M = 1600  # small streets only round the buyer: all of them for 9 km came to 6 MB
SHOP_REACH_M = 5000
PLACE_REACH_M = 10000
REAL_SHOWN = 40
# The prompt's estimate (backend-12). The demo towns' 38 shops within 15 km are 0.9 to 2.0 times the straight
# line by road, 1.46 in the middle (their OSRM distances, 2026-12-27): so "about", and often more.
DETOUR = 1.3

ROAD_CLASS = {
    "motorway": 0, "trunk": 0, "primary": 0, "secondary": 1, "tertiary": 2, "unclassified": 3,
    "residential": 3, "living_street": 3,
}  # fmt: skip
# OpenStreetMap's tag, and what we call that kind of shop. Not clothes: 116 of 220 shops round Gandhipuram
# were, and nobody searches them for a drill.
KIND = {
    "shop=hardware": "hardware", "shop=doityourself": "hardware", "shop=tools": "hardware",
    "shop=electrical": "electrical", "shop=lighting": "electrical", "shop=electronics": "electronics",
    "shop=mobile_phone": "mobile", "shop=chemist": "chemist", "amenity=pharmacy": "chemist",
    "shop=appliance": "appliances", "shop=houseware": "kitchenware", "shop=kitchen": "kitchenware",
    "shop=trade": "building", "shop=paint": "paint", "shop=car_parts": "auto", "shop=furniture": "furniture",
    "shop=bed": "furniture", "shop=bag": "bags", "shop=fabric": "fabric", "shop=medical_supply": "surgical",
    "shop=general": "general", "shop=convenience": "general", "shop=variety_store": "general",
}  # fmt: skip
# Everything else in a response is dropped before it is kept: phone numbers, addresses, opening hours.
_KEPT_TAGS = ("name", "highway", "waterway", "place", "shop", "amenity")


def query(lat: float, lng: float) -> str:
    def around(reach: int) -> str:
        return f"(around:{reach},{lat},{lng})"

    shops = "|".join(sorted(tag.split("=")[1] for tag in KIND if tag.startswith("shop=")))
    main = "|".join(k for k, v in ROAD_CLASS.items() if v < 3)
    streets = "|".join(k for k, v in ROAD_CLASS.items() if v == 3)
    return (
        f"[out:json][timeout:{TIMEOUT_S}];("
        f'way["highway"~"^({main})$"]{around(MAIN_REACH_M)};'
        f'way["highway"~"^({streets})$"]{around(STREET_REACH_M)};'
        f'way["waterway"~"^(river|canal)$"]{around(MAIN_REACH_M)};'
        f'node["place"~"^(suburb|neighbourhood|quarter|village|town)$"]["name"]{around(PLACE_REACH_M)};'
        f'nwr["shop"~"^({shops})$"]{around(SHOP_REACH_M)};'
        f'nwr["amenity"="pharmacy"]{around(SHOP_REACH_M)};'
        ");out geom qt;"
    )


class Unavailable(Exception):
    """Overpass didn't answer in time on either server."""


async def fetch(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    """The area as Overpass has it, with only the tags we use. The public server answers 429 or 504 when busy:
    then the next one, once each."""
    for server in SERVERS:
        try:
            response = await client.post(
                server, data={"data": query(lat, lng)}, headers={"User-Agent": USER_AGENT},
                timeout=TIMEOUT_S + 5,
            )  # fmt: skip
            response.raise_for_status()
            return slim(response.json())
        except (httpx.HTTPError, ValueError, TimeoutError) as error:
            logger.warning("overpass %s: %r", server, error)
    raise Unavailable


def slim(raw: dict[str, Any]) -> dict[str, Any]:
    def tags(t: dict[str, str]) -> dict[str, str]:
        return {k: v for k, v in t.items() if k in _KEPT_TAGS or k.startswith("name:")}

    elements = []
    for e in raw.get("elements", []):
        kept: dict[str, Any] = {"type": e["type"], "id": e["id"], "tags": tags(e.get("tags", {}))}
        for key in ("lat", "lon", "bounds"):
            if key in e:
                kept[key] = e[key]
        if "geometry" in e and ("highway" in e.get("tags", {}) or "waterway" in e.get("tags", {})):
            kept["geometry"] = [{"lat": g["lat"], "lon": g["lon"]} for g in e.get("geometry", []) if g]
        elements.append(kept)
    return {"elements": elements}


@dataclass(frozen=True)
class Flat:
    """Metres east and north of a point. Flat is fine for 10 km: under 0.1% off."""

    lat: float
    lng: float

    def __call__(self, lat: float, lng: float) -> tuple[float, float]:
        return (lng - self.lng) * 111_320 * math.cos(math.radians(self.lat)), (lat - self.lat) * 110_665

    def back(self, x: float, y: float) -> tuple[float, float]:
        return self.lat + y / 110_665, self.lng + x / (111_320 * math.cos(math.radians(self.lat)))

    def metres(self, lat: float, lng: float) -> float:
        return math.hypot(*self(lat, lng))


def road_km(metres: float) -> float:
    return round(metres * DETOUR / 1000, 1)


Pt = tuple[float, float]


def _simplify(points: list[Pt], tolerance: float) -> list[Pt]:
    """Douglas–Peucker, in metres."""
    if len(points) < 3:
        return points
    (ax, ay), (bx, by) = points[0], points[-1]
    dx, dy = bx - ax, by - ay
    length = math.hypot(dx, dy)
    far, at = 0.0, 0
    for i in range(1, len(points) - 1):
        px, py = points[i]
        d = math.hypot(px - ax, py - ay) if length == 0 else abs(dx * (py - ay) - dy * (px - ax)) / length
        if d > far:
            far, at = d, i
    if far <= tolerance:
        return [points[0], points[-1]]
    return [*_simplify(points[: at + 1], tolerance)[:-1], *_simplify(points[at:], tolerance)]


def _encode(points: list[Pt], unit: float) -> list[int]:
    out: list[int] = []
    px = py = 0
    for x, y in points:
        qx, qy = round(x / unit), round(y / unit)
        if out and (qx, qy) == (px, py):
            continue
        out += [qx - px, qy - py]
        px, py = qx, qy
    return out


@dataclass
class Street:
    name: str
    names: dict[str, str]
    road_class: int
    line: list[tuple[float, float]]  # lat, lng


@dataclass
class Locality:
    name: str
    names: dict[str, str]
    lat: float
    lng: float


@dataclass
class RealShop:
    id: str
    name: str
    names: dict[str, str]
    kind: str
    lat: float
    lng: float
    metres: float


@dataclass
class Parsed:
    roads: list[list[int]] = field(default_factory=list)
    water: list[list[int]] = field(default_factory=list)
    streets: list[Street] = field(default_factory=list)
    localities: list[Locality] = field(default_factory=list)
    shops: list[RealShop] = field(default_factory=list)  # every one, nearest first, for keeping clear of them


def _names(tags: dict[str, str]) -> dict[str, str]:
    return {k.removeprefix("name:"): v for k, v in tags.items() if k.startswith("name:")}


def parse(data: dict[str, Any], flat: Flat, unit: float = 1, tolerance: float = 3) -> Parsed:
    elements = data.get("elements", [])
    out = Parsed()
    is_road = [e for e in elements if e["tags"].get("highway") in ROAD_CLASS and e.get("geometry")]

    # Roads meet at points they share. Those are kept, so that a call can be led along the streets.
    uses: dict[tuple[float, float], int] = {}
    for e in is_road:
        for g in e["geometry"]:
            uses[g["lat"], g["lon"]] = uses.get((g["lat"], g["lon"]), 0) + 1
    rows = []
    for e in is_road:
        geometry = e["geometry"]
        points = [flat(g["lat"], g["lon"]) for g in geometry]
        kept: list[Pt] = []
        start = 0
        for i, g in enumerate(geometry):
            if i == 0 or (i < len(points) - 1 and uses[g["lat"], g["lon"]] < 2):
                continue
            kept += _simplify(points[start : i + 1], tolerance)[:-1]
            start = i
        kept.append(points[-1])
        coords = _encode(kept, unit)
        cls = ROAD_CLASS[e["tags"]["highway"]]
        if len(coords) >= 4:
            rows.append([cls, *coords])
        if e["tags"].get("name"):
            line = [(g["lat"], g["lon"]) for g in geometry]
            out.streets.append(Street(e["tags"]["name"], _names(e["tags"]), cls, line))
    out.roads = sorted(rows, key=lambda r: -r[0])  # the widest last, so it is drawn on top

    for e in elements:
        tags = e["tags"]
        if tags.get("waterway") and e.get("geometry"):
            line = _encode(_simplify([flat(g["lat"], g["lon"]) for g in e["geometry"]], 6), unit)
            if len(line) >= 4:
                out.water.append(line)
        elif tags.get("place") and "lat" in e and tags.get("name"):
            out.localities.append(Locality(tags["name"], _names(tags), e["lat"], e["lon"]))
        elif (kind := _kind(tags)) and tags.get("name"):
            lat, lng = _where(e)
            shop = RealShop(f"osm-{e['type'][0]}{e['id']}", tags["name"], _names(tags), kind, lat, lng, 0)
            shop.metres = flat.metres(lat, lng)
            out.shops.append(shop)
    out.shops.sort(key=lambda s: s.metres)
    return out


def _kind(tags: dict[str, str]) -> str | None:
    return KIND.get(f"shop={tags.get('shop')}") or KIND.get(f"amenity={tags.get('amenity')}")


def _where(e: dict[str, Any]) -> tuple[float, float]:
    if "lat" in e:
        return e["lat"], e["lon"]
    b = e["bounds"]
    return (b["minlat"] + b["maxlat"]) / 2, (b["minlon"] + b["maxlon"]) / 2


def name_tag(lang: str) -> str:
    """The `name:xx` OpenStreetMap writes a place's names in for `lang`. Odia is `or` there, `od-IN` here."""
    return "or" if lang == "od-IN" else lang[:2]


def real_shops(parsed: Parsed, script_code: str | None) -> list[dict[str, Any]]:
    """What the Real-shops list shows: name, kind, position, distance. Nothing a shop said, and no number."""
    shown = []
    for shop in parsed.shops:
        if shop.metres > SHOP_REACH_M or len(shown) == REAL_SHOWN:
            break
        entry: dict[str, Any] = {"id": shop.id, "name": shop.names.get("en", shop.name)}
        local = shop.names.get(script_code or "") or shop.name
        if not local.isascii() and local != entry["name"]:
            entry["name_local"] = local
        entry |= {
            "kind": shop.kind, "lat": round(shop.lat, 5), "lng": round(shop.lng, 5),
            "road_km": road_km(shop.metres), "road_estimate": True,
        }  # fmt: skip
        shown.append(entry)
    return shown
