"""The shops, from shops/*.yaml. Streets and distances are real; shops, people and stock are invented.

Distances: OSRM driving routes from the centre of Phaltan, 2026-12-26. © OpenStreetMap contributors.
"""

import re
from difflib import SequenceMatcher
from functools import cache
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field

from reachable.events import Area, MaskedPhone, Place
from reachable.places import PHALTAN

HOME = PHALTAN
TOWNS: dict[str, Area] = {
    "Phaltan": PHALTAN,
    "Baramati": Area(name="Baramati", lat=18.1479, lng=74.5734, radius_km=5),
}
TOWN_LOCAL = {"Phaltan": "फलटण", "Baramati": "बारामती"}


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
    to: str
    what: str = Field(alias="for")
    what_en: str = Field(alias="for_en")


class TownShop(_Strict):
    id: str
    name: str
    name_local: str
    kind: str
    town: Literal["Phaltan", "Baramati"]
    place: Place
    road_km: float
    phone_masked: MaskedPhone
    listed: bool = True
    language: Literal["mr-IN", "hi-IN"]
    voice: str
    temperament: Literal["helpful", "busy", "curt"]
    picks_up: float = Field(default=1, ge=0, le=1)
    asks_who: bool = False
    stock: list[Stock]
    sold_out: list[SoldOut] = []
    refers: list[Refers] = []

    def event(self) -> dict[str, object]:
        """The `shop` of a `lead.added`: what a caller could know. Never the stock."""
        return {
            "id": self.id, "name": self.name, "name_local": self.name_local, "kind": self.kind,
            "place": self.place.model_dump(), "phone_masked": self.phone_masked,
        }  # fmt: skip


@cache
def shops() -> dict[str, TownShop]:
    files = sorted((Path(__file__).parent / "shops").glob("*.yaml"))
    loaded = [
        TownShop.model_validate({"id": f.stem, **yaml.safe_load(f.read_text(encoding="utf-8"))})
        for f in files
    ]
    return {shop.id: shop for shop in loaded}


def _like(a: str, b: str) -> float:
    a, b = (re.sub(r"[^\w\u0900-\u097f]+", " ", s.casefold()).strip() for s in (a, b))
    if not a or not b:
        return 0
    first = SequenceMatcher(None, a.split()[0], b.split()[0]).ratio()
    if first < 0.55:
        return 0  # "Sharma Medical" and "Anushka Medical" share only what every chemist is called
    return max(SequenceMatcher(None, a, b).ratio(), 0.95 * first)


def find(name: str, name_local: str | None = None) -> TownShop | None:
    """The shop somebody meant. Names come through a phone and two alphabets, so "Shindi Trader" has to do,
    but the runner-up must be clearly further off: ringing the wrong shop is worse than ringing none."""

    def score(shop: TownShop) -> float:
        heard = [name, name_local or ""]
        return max(_like(h, n) for h in heard for n in (shop.name, shop.name_local))

    ranked = sorted(shops().values(), key=score, reverse=True)
    best, second = score(ranked[0]), score(ranked[1])
    return ranked[0] if best >= 0.75 and best - second >= 0.08 else None
