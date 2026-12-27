"""The shops, from shops/*.yaml. Streets and distances are real; shops, people and stock are invented.

Distances: OSRM driving routes from where the buyer is in each town, 2026-12-26. © OpenStreetMap contributors.
"""

import re
from difflib import SequenceMatcher
from functools import cache
from pathlib import Path
from typing import Literal, get_args

import yaml
from pydantic import BaseModel, ConfigDict, Field

from reachable.events import Area, MaskedPhone, Place
from reachable.places import NARHE, PHALTAN

HOME = PHALTAN
TOWNS: dict[str, Area] = {  # where the buyer is. The first is the one the picker starts with.
    "Pune": NARHE,
    "Phaltan": PHALTAN,
    "Baramati": Area(name="Baramati", lat=18.1479, lng=74.5734, radius_km=5),
}
TOWN_LOCAL = {  # by script
    "Pune": {
        "Devanagari": "पुणे", "Tamil": "புனே", "Telugu": "పూణే", "Kannada": "ಪುಣೆ", "Bengali": "পুনে",
        "Gujarati": "પુણે",
    },
    "Phaltan": {
        "Devanagari": "फलटण", "Tamil": "பல்டன்", "Telugu": "ఫల్టణ్", "Kannada": "ಫಲ್ಟಣ್", "Bengali": "ফলটন",
        "Gujarati": "ફલટણ",
    },
    "Baramati": {
        "Devanagari": "बारामती", "Tamil": "பாராமதி", "Telugu": "బారామతి", "Kannada": "ಬಾರಾಮತಿ",
        "Bengali": "বারামতী", "Gujarati": "બારામતી",
    },
}  # fmt: skip
TownName = Literal["Pune", "Phaltan", "Baramati"]
# A place chosen anywhere in India (reachable/anywhere) joins TOWNS, AREAS and shops() under a key that is no
# name: two searches in two Ram Nagars may be on one worker. These say what to call it.
NAMES: dict[str, str] = {}
REGIONS: dict[str, str] = {}
# Parts of a city. The buyer is asked about one at a time, so they agree to Katraj and not to "Pune".
AREAS: dict[str, Area] = {
    "Narhe": NARHE,
    "Dhayari": Area(name="Dhayari", lat=18.4588, lng=73.8122, radius_km=1.5),
    "Sinhgad Road": Area(name="Sinhgad Road", lat=18.4700, lng=73.8220, radius_km=1.5),
    "Katraj": Area(name="Katraj", lat=18.4530, lng=73.8610, radius_km=1.5),
    "Bibwewadi": Area(name="Bibwewadi", lat=18.4750, lng=73.8620, radius_km=1.5),
    "Market Yard": Area(name="Market Yard", lat=18.4855, lng=73.8700, radius_km=1.5),
}
AREA_LOCAL = {
    "Narhe": {
        "Devanagari": "नऱ्हे", "Tamil": "நர்ஹே", "Telugu": "నర్హే", "Kannada": "ನರ್ಹೆ", "Bengali": "নরহে",
        "Gujarati": "નર્હે",
    },
    "Dhayari": {
        "Devanagari": "धायरी", "Tamil": "தாயரி", "Telugu": "ధాయరి", "Kannada": "ಧಾಯರಿ", "Bengali": "ধায়রি",
        "Gujarati": "ધાયરી",
    },
    "Sinhgad Road": {
        "Devanagari": "सिंहगड रोड", "Tamil": "சிங்ககட் ரோடு", "Telugu": "సింహగడ్ రోడ్", "Kannada": "ಸಿಂಹಗಡ ರೋಡ್",
        "Bengali": "সিংহগড় রোড", "Gujarati": "સિંહગઢ રોડ",
    },
    "Katraj": {
        "Devanagari": "कात्रज", "Tamil": "காத்ரஜ்", "Telugu": "కాత్రజ్", "Kannada": "ಕಾತ್ರಜ್", "Bengali": "কাত্রজ",
        "Gujarati": "કાત્રજ",
    },
    "Bibwewadi": {
        "Devanagari": "बिबवेवाडी", "Tamil": "பிப்வேவாடி", "Telugu": "బిబ్వేవాడి", "Kannada": "ಬಿಬ್ವೆವಾಡಿ",
        "Bengali": "বিবওয়েওয়াড়ি", "Gujarati": "બિબવેવાડી",
    },
    "Market Yard": {
        "Devanagari": "मार्केट यार्ड", "Tamil": "மார்க்கெட் யார்டு", "Telugu": "మార్కెట్ యార్డ్",
        "Kannada": "ಮಾರ್ಕೆಟ್ ಯಾರ್ಡ್", "Bengali": "মার্কেট ইয়ার্ড", "Gujarati": "માર્કેટ યાર્ડ",
    },
}  # fmt: skip
BY_ID = {name.lower(): name for name in TOWNS}  # what the API calls them


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Stock(_Strict):
    id: str
    name: str
    name_en: str
    sizes: list[str] = []
    price_inr: int
    pieces: int = 4


class SoldOut(_Strict):
    name: str
    name_en: str
    back: str
    back_en: str


class Refers(_Strict):
    # The YAML says `for`; a shop sent on to the worker in a search order says `what` (backend-12).
    model_config = ConfigDict(extra="forbid", frozen=True, populate_by_name=True)

    to: str
    what: str = Field(alias="for")
    what_en: str = Field(alias="for_en")


class TownShop(_Strict):
    id: str
    name: str
    name_local: str
    kind: str
    town: str  # one of TOWNS
    area: str | None = None  # one of AREAS
    place: Place
    road_km: dict[str, float]  # from where the buyer is. A town that isn't here is too far to offer.
    phone_masked: MaskedPhone
    listed: bool = True
    language: Literal[
        "mr-IN", "hi-IN", "ta-IN", "te-IN", "kn-IN", "bn-IN", "gu-IN", "ml-IN", "pa-IN", "od-IN"
    ]
    voice: str
    temperament: Literal["helpful", "busy", "curt"]
    picks_up: float = Field(default=1, ge=0, le=1)
    asks_who: bool = False
    stock: list[Stock]
    sold_out: list[SoldOut] = []
    refers: list[Refers] = []

    @property
    def zone(self) -> str:
        """What the buyer is asked about before anybody there is rung."""
        return self.area or self.town

    @property
    def where(self) -> str:
        town = zone_name(self.town)
        return f"{zone_name(self.area)}, {town}" if self.area and self.area != self.town else town

    def event(self) -> dict[str, object]:
        """The `shop` of a `lead.added`: what a caller could know. Never the stock."""
        return {
            "id": self.id, "name": self.name, "name_local": self.name_local, "kind": self.kind,
            "place": self.place.model_dump(), "phone_masked": self.phone_masked,
        }  # fmt: skip


@cache
def shops() -> dict[str, TownShop]:
    """Those of the demo towns, and of any place `register`ed in this process since."""
    files = sorted((Path(__file__).parent / "shops").glob("*.yaml"))
    loaded = [
        TownShop.model_validate({"id": f.stem, **yaml.safe_load(f.read_text(encoding="utf-8"))})
        for f in files
    ]
    for shop in loaded:
        if shop.town not in get_args(TownName) or {*shop.road_km} - {*get_args(TownName)}:
            raise ValueError(f"{shop.id}: no demo town {shop.town}")
        if shop.area is not None and shop.area not in AREA_LOCAL:
            raise ValueError(f"{shop.id}: no part of Pune called {shop.area}")
    return {shop.id: shop for shop in loaded}


def zone_name(zone: str) -> str:
    return NAMES.get(zone, zone)


def _like(a: str, b: str) -> float:
    a, b = (re.sub(r"[^\w\u0900-\u0d7f]+", " ", s.casefold()).strip() for s in (a, b))
    if not a or not b:
        return 0
    first = SequenceMatcher(None, a.split()[0], b.split()[0]).ratio()
    if first < 0.55:
        return 0  # "Sharma Medical" and "Anushka Medical" share only what every chemist is called
    return max(SequenceMatcher(None, a, b).ratio(), 0.95 * first)


def find(name: str, name_local: str | None = None, town: str = HOME.name) -> TownShop | None:
    """The shop somebody meant. Names come through a phone and two alphabets, so "Shindi Trader" has to do,
    but the runner-up must be clearly further off: ringing the wrong shop is worse than ringing none."""

    def score(shop: TownShop) -> float:
        heard = [name, name_local or ""]
        return max(_like(h, n) for h in heard for n in (shop.name, shop.name_local))

    ranked = sorted((s for s in shops().values() if town in s.road_km), key=score, reverse=True)
    best, second = score(ranked[0]), score(ranked[1])
    return ranked[0] if best >= 0.75 and best - second >= 0.08 else None


def named_in(text: str, town: str) -> list[TownShop]:
    """The shops of `town` whose whole name is in what somebody said, in either alphabet."""
    said = text.casefold()
    return [
        shop for shop in shops().values()
        if town in shop.road_km
        and any(len(name) >= 6 and name.casefold() in said for name in (shop.name, shop.name_local))
    ]  # fmt: skip


def area(zone: str) -> Area:
    return AREAS.get(zone) or TOWNS[zone]


def local_name(zone: str, script: str) -> str:
    """In the buyer's script, or as it is called in English when there is no such name."""
    return (AREA_LOCAL.get(zone) or TOWN_LOCAL.get(zone) or {}).get(script) or zone_name(zone)
