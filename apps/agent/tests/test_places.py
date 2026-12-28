"""Where a referred shop is put: our landmarks, matched across scripts and mishearings, nothing made up."""

import pytest

from reachable.events import Area
from reachable.places import NARHE, PHALTAN, locate, skeleton

COIMBATORE = Area(name="Coimbatore", lat=11.0168, lng=76.9558, radius_km=5)


@pytest.mark.parametrize(
    ("spellings", "same"),
    [
        (["कॅटरज", "कात्रज", "Katraj", "KATRAJ"], "ktrj"),  # Saaras heard "कॅटरज" on 28 Dec 2026
        (["बिबवेवाडी", "Bibwewadi", "Bibvewadi"], "bvd"),
        (["धायरी", "Dhayari"], "dyr"),
        (["सिंहगड", "Sinhgad"], "sngd"),
        (["சென்னை", "Chennai"], "cn"),
    ],
)
def test_a_name_sounds_the_same_in_any_script(spellings: list[str], same: str) -> None:
    assert {skeleton(s) for s in spellings} == {same}


@pytest.mark.parametrize(
    ("said", "lat"),
    [
        ("कॅटरज", 18.4481),
        ("कॅटरजला शिंदे", 18.4481),  # "in Katraj": the ending doesn't hide it
        ("Katraj chowk", 18.4481),
        ("near the ST stand", 17.9912),
        ("एसटी स्टँड जवळ", 17.9912),
    ],
)
def test_a_place_we_know_is_put_there_roughly(said: str, lat: float) -> None:
    found = locate(said, PHALTAN)
    assert (found.name, found.lat, found.approx, found.unlocated) == (said, lat, True, None)


def test_a_name_is_not_a_place_because_it_sounds_a_little_alike() -> None:
    # `snd` is shorter than `stnd` ("स्टँड"): before 28 Dec 2026 this put Shinde Hardware at the ST stand.
    assert locate("शिंदे हार्डवेअर", PHALTAN).unlocated is True


def test_a_place_nobody_knows_is_unlocated_and_none_said_is_the_town_roughly() -> None:
    unknown = locate("Kothrud", PHALTAN)
    assert unknown.unlocated is True and unknown.approx is None
    assert "unlocated" not in locate("Katraj", NARHE).model_dump()
    none = locate(None, NARHE)
    assert (none.name, none.lat, none.approx) == ("Narhe", NARHE.lat, True)


def test_a_landmark_far_from_the_run_is_not_used() -> None:
    # Katraj is a Pune landmark; from Coimbatore it is 800 km away, so it isn't the Katraj they meant.
    assert locate("Katraj", COIMBATORE).unlocated is True
