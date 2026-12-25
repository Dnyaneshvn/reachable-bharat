"""Where a referred shop probably is.

The contract wants coordinates for every shop, but a referral is only words: "near the ST stand". A few
landmarks cover the demo town; anything else sits at the centre of the search area. Either way it is a guess,
so a referral carries no `road_km`. Coordinates: © OpenStreetMap contributors, looked up 2026-12-25.
"""

from reachable.events import Area, Place

PHALTAN = Area(name="Phaltan", lat=17.9908, lng=74.4299, radius_km=5)

_LANDMARKS: tuple[tuple[tuple[str, ...], float, float], ...] = (
    (("st stand", "s.t. stand", "bus stand", "एसटी", "एस.टी", "एस टी", "स्टँड", "स्टैंड"), 17.9912, 74.4372),
    (("ring road", "रिंग रोड"), 17.9854, 74.4359),
    (("jalmandir", "जलमंदिर", "जल मंदिर"), 17.9877, 74.4334),
    (("pandharpur", "पंढरपूर", "पंढरपुर"), 17.9971, 74.4326),
    (("dahiwadi", "दहिवडी"), 17.9862, 74.4392),
)


def locate(hint: str | None, area: Area = PHALTAN) -> Place:
    said = (hint or "").lower()
    for names, lat, lng in _LANDMARKS if area.name == PHALTAN.name else ():
        if any(name in said for name in names):
            return Place(name=hint or area.name, lat=lat, lng=lng)
    return Place(name=hint or area.name, lat=area.lat, lng=area.lng)
