"""Writes `fixtures/api/anywhere/`, the responses of docs/API.md "Anywhere", from what Photon, Nominatim and
Overpass really returned (`fixtures/osm/`, recorded 2026-12-27). The invented shops are examples written
here by hand: the API has 105B write them. Offline.

    cd apps/agent && uv run python ../../scripts/anywhere_fixtures.py

"""

import gzip
import json
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from reachable.anywhere import geo, osm, spots
from reachable.anywhere.area import respond
from reachable.events import parse_event

ROOT = Path(__file__).resolve().parents[1]
OSM = ROOT / "fixtures" / "osm"
OUT = ROOT / "fixtures" / "api" / "anywhere"
EXPIRES = datetime(2026, 12, 28, 11, 30, tzinfo=UTC)


@dataclass
class Example:
    id: str
    name: str
    name_local: str
    kind: str
    phone_masked: str
    listed: bool = True
    spot: spots.Spot | None = None
    zone: str = ""
    language: str = ""

    def public(self) -> dict[str, Any]:
        assert self.spot
        return {
            "id": self.id, "name": self.name, "name_local": self.name_local, "kind": self.kind,
            "place": {"name": ", ".join(filter(None, (self.spot.street, self.zone))), "lat": self.spot.lat,
                      "lng": self.spot.lng},
            "phone_masked": self.phone_masked, "road_km": self.spot.road_km, "road_estimate": True,
            "zone": self.zone, "language": self.language, "simulated": True,
        }  # fmt: skip


# Five near (the fourth on no list), then up to three in the locality further out.
EXAMPLES = {
    "gandhipuram": [
        Example("sim-kalaivani-hardware", "Kalaivani Hardware", "கலைவாணி ஹார்டுவேர்", "hardware",
                "+91 94••• ••318"),
        Example("sim-thendral-electricals", "Thendral Electricals", "தென்றல் எலக்ட்ரிக்கல்ஸ்", "electrical",
                "+91 98••• ••062"),
        Example("sim-aruvi-vessels", "Aruvi Vessels", "அருவி பாத்திரக் கடை", "kitchenware",
                "+91 90••• ••547"),
        Example("sim-vettri-tools", "Vettri Tools", "வெற்றி டூல்ஸ்", "hardware",
                "+91 99••• ••730", listed=False),
        Example("sim-nilavu-mobiles", "Nilavu Mobiles", "நிலவு மொபைல்ஸ்", "mobile", "+91 87••• ••214"),
        Example("sim-kurinji-hardware", "Kurinji Hardware", "குறிஞ்சி ஹார்டுவேர்", "hardware",
                "+91 95••• ••681"),
        Example("sim-malarvizhi-appliances", "Malarvizhi Appliances", "மலர்விழி அப்ளையன்சஸ்", "appliances",
                "+91 93••• ••409"),
    ],
    "sarasvatipuram": [
        Example("sim-sampige-hardware", "Sampige Hardware", "ಸಂಪಿಗೆ ಹಾರ್ಡ್‌ವೇರ್", "hardware",
                "+91 94••• ••825"),
        Example("sim-mallige-electricals", "Mallige Electricals", "ಮಲ್ಲಿಗೆ ಎಲೆಕ್ಟ್ರಿಕಲ್ಸ್", "electrical",
                "+91 99••• ••146"),
        Example("sim-belaku-steel", "Belaku Steel Vessels", "ಬೆಳಕು ಸ್ಟೀಲ್ ಪಾತ್ರೆ", "kitchenware",
                "+91 81••• ••370"),
        Example("sim-nandadeepa-tools", "Nandadeepa Tools", "ನಂದಾದೀಪ ಟೂಲ್ಸ್", "hardware", "+91 97••• ••592",
                listed=False),
        Example("sim-chandana-mobiles", "Chandana Mobiles", "ಚಂದನ ಮೊಬೈಲ್ಸ್", "mobile", "+91 88••• ••903"),
        Example("sim-kalpavruksha-hardware", "Kalpavruksha Hardware", "ಕಲ್ಪವೃಕ್ಷ ಹಾರ್ಡ್‌ವೇರ್", "hardware",
                "+91 96••• ••257"),
        Example("sim-hamsa-appliances", "Hamsa Appliances", "ಹಂಸ ಅಪ್ಲೈಯನ್ಸಸ್", "appliances",
                "+91 91••• ••638"),
    ],
}  # fmt: skip


def write(name: str, body: Any) -> None:  # noqa: ANN401
    text = json.dumps(body, ensure_ascii=False, indent=1 if "area-" not in name else None)
    (OUT / name).write_text(text + "\n", encoding="utf-8")
    print(f"{name}  {len(text) / 1024:.0f} KB")


def recorded(name: str) -> Any:  # noqa: ANN401
    return json.loads((OSM / name).read_text(encoding="utf-8"))


def area(name: str, place: dict[str, Any], with_osm: bool = True) -> dict[str, Any]:
    flat = osm.Flat(place["lat"], place["lng"])
    data = json.loads(gzip.decompress((OSM / f"overpass-{name}.json.gz").read_bytes()))
    parsed = osm.parse(data, flat, unit=1)
    near, locality, far = spots.place_shops(parsed, flat, f"{place['lat']},{place['lng']}")
    if not with_osm:
        near, far = spots.place_blind(flat, f"{place['lat']},{place['lng']}"), []
    examples = [replace(e) for e in EXAMPLES[name]]
    real_names = {s.name.casefold() for s in parsed.shops}
    assert not real_names & {e.name.casefold() for e in examples}, "an example is a real shop's name"
    assert locality
    zone_far = locality.names.get("en", locality.name)
    for example, spot in zip(examples, [*near, *far], strict=False):
        example.spot, example.language = spot, place["language"]["lang"]
        example.zone = place["name"] if spot in near else zone_far
    shown = [e for e in examples if e.listed and e.spot]
    if not with_osm:
        return respond(place, None, [e.public() for e in shown], [], EXPIRES)
    return respond(place, parsed, [e.public() for e in shown], [locality], EXPIRES)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    attribution = {"attribution": "© OpenStreetMap contributors"}
    for name in ("gandhipu", "sarasvatipuram", "none"):
        found = geo.matches(recorded(f"photon-search-{name}.json")["features"])
        write(f"places-{name}.json", {"places": found, **attribution})
    coimbatore = geo.matches(recorded("photon-reverse-coimbatore.json")["features"])[0]
    mysuru = geo.matches(recorded("photon-reverse-mysuru.json")["features"])[0]
    write("reverse-coimbatore.json", {"place": coimbatore})
    write("reverse-mysuru.json", {"place": mysuru})
    outside = {"error": {"code": "outside_india", "message": "That point isn't in India."}}
    write("reverse-outside.json", outside)
    write("error-outside-india.json", outside)
    write(
        "error-unavailable.json", {"error": {"code": "unavailable", "message": "Could not look up places."}}
    )
    write("area-gandhipuram.json", area("gandhipuram", coimbatore))
    write("area-sarasvatipuram.json", area("sarasvatipuram", mysuru))
    write("area-real-unavailable.json", area("gandhipuram", coimbatore, with_osm=False))
    gandhipuram = area("gandhipuram", coimbatore)
    request = {"text": "750 வாட் டிரில் மெஷின்", "buyer_lang": "ta-IN", "place": {"lat": 11.018, "lng": 76.968},
               "radius_km": 5}  # fmt: skip
    live = {"room": "run_anywhere1", "url": "ws://127.0.0.1:7890", "token": "eyJhbGciOi…",
            "expires_at": "2026-12-27T11:40:00.000Z"}  # fmt: skip
    response = {"run_id": "run_anywhere1", "live": live, "max_calls": 8, "max_call_s": 90, "searches_left": 1,
                "questions": 1}  # fmt: skip
    write("search-place.json", {"request": request, "response": response})
    write("search-place-events.json", events(gandhipuram))


def events(area_body: dict[str, Any]) -> dict[str, Any]:
    """The first events of a search from a place, to show where `road_estimate` goes."""
    center, shops = area_body["center"], area_body["demo"]["shops"]

    def at(seq: int) -> dict[str, Any]:
        return {"v": 1, "run": "run_anywhere1", "seq": seq, "at": f"2026-12-27T11:30:{seq:02d}.000Z"}

    listed = [
        at(1) | {"type": "run.started", "buyer_lang": "ta-IN", "origin": center,
                 "synthetic_shopkeeper": True},
        at(2) | {"type": "brief.set", "item": "750 வாட் டிரில் மெஷின்", "item_en": "750 watt drill machine",
                 "must_have": [], "area": center | {"radius_km": 5}, "source": "text"},
    ]  # fmt: skip
    for i, shop in enumerate(s for s in shops if s["zone"] == center["name"]):
        public = {k: shop[k] for k in ("id", "name", "name_local", "kind", "place", "phone_masked")}
        listed.append(
            at(3 + i) | {"type": "lead.added", "lead_id": f"lead-{i + 1}", "shop": public, "source": "map",
                         "road_km": shop["road_km"], "road_estimate": True}
        )  # fmt: skip
    for event in listed:
        parse_event(json.dumps(event, ensure_ascii=False))
    return {"run_id": "run_anywhere1", "live": None, "events": listed}


if __name__ == "__main__":
    main()
