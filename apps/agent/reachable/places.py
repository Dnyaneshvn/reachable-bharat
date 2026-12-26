"""Where a referred shop probably is.

The contract wants coordinates for every shop, but a referral is only words: "near the ST stand". A few
landmarks cover the demo towns; anything else sits at the centre of the search area. Either way it is a guess,
so a referral carries no `road_km`. Coordinates: © OpenStreetMap contributors, looked up 2026-12-25.
"""

from reachable.events import Area, Place

PHALTAN = Area(name="Phaltan", lat=17.9908, lng=74.4299, radius_km=5)
NARHE = Area(name="Narhe", lat=18.4447, lng=73.8217, radius_km=5)  # Shree Controls Chowk, Narhe Gaon Road

_Landmarks = tuple[tuple[tuple[str, ...], float, float], ...]
_PHALTAN: _Landmarks = (
    (("st stand", "s.t. stand", "bus stand", "एसटी", "एस.टी", "एस टी", "स्टँड", "स्टैंड"), 17.9912, 74.4372),
    (("ring road", "रिंग रोड"), 17.9854, 74.4359),
    (("jalmandir", "जलमंदिर", "जल मंदिर"), 17.9877, 74.4334),
    (("pandharpur", "पंढरपूर", "पंढरपुर"), 17.9971, 74.4326),
    (("dahiwadi", "दहिवडी"), 17.9862, 74.4392),
)
_PUNE: _Landmarks = (
    (("katraj", "कात्रज"), 18.4481, 73.8586),
    (("bibwewadi", "bibvewadi", "बिबवेवाडी"), 18.4750, 73.8601),
    (("market yard", "marketyard", "gultekdi", "मार्केट यार्ड", "गुलटेकडी"), 18.4866, 73.8670),
    (("dhayari", "धायरी"), 18.4588, 73.8122),
    (("vadgaon", "wadgaon", "वडगाव"), 18.4675, 73.8218),
    (("sinhgad", "sinhagad", "anand nagar", "सिंहगड", "आनंदनगर", "आनंद नगर"), 18.4736, 73.8217),
    (("narhe", "nare", "नऱ्हे", "नर्हे", "नरे"), 18.4462, 73.8255),
)
_LANDMARKS = {PHALTAN.name: _PHALTAN, NARHE.name: _PUNE}


def locate(hint: str | None, area: Area = PHALTAN) -> Place:
    said = (hint or "").lower()
    for names, lat, lng in _LANDMARKS.get(area.name, ()):
        if any(name in said for name in names):
            return Place(name=hint or area.name, lat=lat, lng=lng)
    return Place(name=hint or area.name, lat=area.lat, lng=area.lng)
