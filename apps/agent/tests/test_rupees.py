"""Prices as the voice says them, and the agent's own sentences about a price."""

import re
from typing import get_args

import pytest

from reachable.call.numbers import speakable
from reachable.call.record import CallRecord
from reachable.call.rupees import _SAY_BACK, _TO_99, RUPEES, in_words, prices_in, with_the_right_price
from reachable.spoken import Spoken

LANGUAGES = get_args(Spoken)
# Each was said by Bulbul and heard right by Saaras on 2026-12-26.
SAID = {
    "mr-IN": ("चार हजार दोनशे", "दोन हजार सहाशे पन्नास", "एक हजार तीनशे पन्नास"),
    "hi-IN": ("चार हज़ार दो सौ", "दो हज़ार छह सौ पचास", "एक हज़ार तीन सौ पचास"),
    "en-IN": (
        "four thousand two hundred",
        "two thousand six hundred fifty",
        "one thousand three hundred fifty",
    ),
    "ta-IN": ("நாலாயிரத்தி இருநூறு", "இரண்டாயிரத்தி அறுநூற்றி ஐம்பது", "ஆயிரத்தி முந்நூற்றி ஐம்பது"),
    "te-IN": ("నాలుగు వేల రెండు వందల", "రెండు వేల ఆరు వందల యాభై", "వెయ్యి మూడు వందల యాభై"),
    "kn-IN": ("ನಾಲ್ಕು ಸಾವಿರದ ಇನ್ನೂರು", "ಎರಡು ಸಾವಿರದ ಆರುನೂರ ಐವತ್ತು", "ಸಾವಿರದ ಮುನ್ನೂರ ಐವತ್ತು"),
    "bn-IN": ("চার হাজার দুশো", "দুই হাজার ছশো পঞ্চাশ", "এক হাজার তিনশো পঞ্চাশ"),
    "gu-IN": ("ચાર હજાર બસો", "બે હજાર છસો પચાસ", "એક હજાર ત્રણસો પચાસ"),
    # Not yet said by Bulbul: see docs/SARVAM.md for the test of these three.
    "ml-IN": ("നാലായിരത്തി ഇരുനൂറ്", "രണ്ടായിരത്തി അറുനൂറ്റി അമ്പത്", "ആയിരത്തി മുന്നൂറ്റി അമ്പത്"),
    "pa-IN": ("ਚਾਰ ਹਜ਼ਾਰ ਦੋ ਸੌ", "ਦੋ ਹਜ਼ਾਰ ਛੇ ਸੌ ਪੰਜਾਹ", "ਇੱਕ ਹਜ਼ਾਰ ਤਿੰਨ ਸੌ ਪੰਜਾਹ"),
    "od-IN": ("ଚାରି ହଜାର ଦୁଇ ଶହ", "ଦୁଇ ହଜାର ଛଅ ଶହ ପଚାଶ", "ଏକ ହଜାର ତିନି ଶହ ପଚାଶ"),
}


@pytest.mark.parametrize("lang", LANGUAGES)
def test_a_price_is_said_in_words(lang: str) -> None:
    for n, words in zip((4200, 2650, 1350), SAID[lang], strict=True):
        said = f"{words} {RUPEES[lang]}"
        for written in (f"₹{n}", f"₹{n:,}", f"{n} {RUPEES[lang]}"):
            assert speakable(f"{written}, OK?", lang) == f"{said}, OK?"
        assert speakable(f"{n}, OK?", lang, price=n) == f"{words}, OK?"


@pytest.mark.parametrize("lang", LANGUAGES)
def test_no_two_prices_sound_the_same(lang: str) -> None:
    every = [in_words(n, lang) for n in range(1, 10_000)]
    assert len(set(every)) == len(every)
    assert not any(re.search(r"\d|  |^ | $", words) for words in every)


@pytest.mark.parametrize("lang", _TO_99)
def test_every_number_to_99_has_its_own_word(lang: str) -> None:
    assert len(_TO_99[lang]) == len(set(_TO_99[lang])) == 99


def test_other_numbers_stay_digits() -> None:
    for text in ("13 mm, 750 watt", "1.5 लिटर", "₹1.5 लाख", "₹4 हजार", "रात्री 8 पर्यंत"):
        assert speakable(text, "mr-IN", price=4200) == text
    assert speakable("२६५० रुपये?", "mr-IN") == "दोन हजार सहाशे पन्नास रुपये?"
    assert speakable("4,200/- ना?", "mr-IN") == "चार हजार दोनशे रुपये ना?"


def test_prices_in_a_sentence() -> None:
    assert prices_in("13mm ची ₹4,200, आणि 750 watt ची 2650 रुपये") == [4200, 2650]
    assert prices_in("10 mm, 2 पीस") == []


def test_a_price_nobody_said_is_not_said() -> None:
    """₹4200 was read back as "चौवीसशे वीस रुपये?", which is 2,420 (2026-12-26)."""
    right = "₹4200, बरोबर ना?"
    assert with_the_right_price("चौवीसशे वीस रुपये?", "mr-IN", [4200]) == right
    assert with_the_right_price("₹2420, बरोबर?", "mr-IN", [4200]) == right
    for fine in ("₹4,200 ना?", "13 mm ची ₹4200?", "किती रुपये?", "हो, धन्यवाद."):
        assert with_the_right_price(fine, "mr-IN", [4200]) == fine
    assert with_the_right_price("₹2420, बरोबर?", "mr-IN", []) == "₹2420, बरोबर?"  # nothing to go by
    assert {*_SAY_BACK} == {*LANGUAGES}


def test_the_price_recorded_is_one_they_said(record: CallRecord) -> None:
    record.status("connected")
    record.shop_turn("हो, ₹4200.", "mr-IN", final=True)
    assert record.record_price(2420).startswith("Not saved: they said ₹4200")
    assert record.price_inr is None
    assert "₹4200" in record.record_price(4200)
    record.shop_turn("नाही, 4300 ला.", "mr-IN", final=True)
    assert record.record_price(4300).startswith("Saved")
    assert record.prices_said()[-1] == 4300


def test_a_price_read_back_and_answered_is_not_read_back_again(record: CallRecord) -> None:
    """The Tamil referral search of 2026-12-27: "₹4000 ஆ? அப்போ அது சரியா?", yes, saved, then "சரி, ₹4000.
    அது சரியா?" again."""
    record.status("connected")
    record.shop_turn("13 mm, 750W impact drill machine இருக்கு. ₹4000. 3 piece இருக்கு.", "ta-IN", final=True)
    record.agent_turn(record.new_turn(), "₹4000 ஆ? அப்போ அது சரியா?", "ta-IN", final=True)
    assert "Say it back once" in record.record_price(4000)  # read back, but no answer yet
    record.shop_turn("ஆமாம், ₹4000 சரிதான்.", "ta-IN", final=True)
    assert "don't say it again" in record.record_price(4000)
    assert record.price_inr == 4000


def test_a_price_read_back_wrong_is_read_back_again(record: CallRecord) -> None:
    record.status("connected")
    record.shop_turn("₹4000.", "ta-IN", final=True)
    record.agent_turn(record.new_turn(), "₹4000 ஆ?", "ta-IN", final=True)
    record.shop_turn("இல்ல, 4300.", "ta-IN", final=True)
    assert "Say it back once, written as ₹4300" in record.record_price(4300)
