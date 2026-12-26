import re

import pytest

from reachable.call.numbers import NumberMask, digit_by_digit, digits_in, normalise_phone, speakable

# Built at run time: a real-looking number should never sit in a public repo.
NATIONAL = "9" + "0" * 5 + "1234"
WORDS_MR = "नऊ शून्य शून्य शून्य शून्य शून्य एक दोन तीन चार"


@pytest.mark.parametrize(
    "said",
    [
        NATIONAL, f"+91 {NATIONAL}", f"0{NATIONAL}", "90000 01234", "9 0 0 0 0 0 1 2 3 4", "९०००० ०१२३४",
        WORDS_MR, "nine double zero triple zero one two three four", "नौ ज़ीरो ज़ीरो 000 1 दो तीन चार",
    ],
)  # fmt: skip
def test_understands_and_masks_every_way_of_saying_it(said: str) -> None:
    assert normalise_phone(said) == NATIONAL
    assert NumberMask()(f"घ्या, {said}.") == "घ्या, +91 90••• ••234."


def test_incomplete_numbers_are_not_accepted() -> None:
    assert normalise_phone("98000 0123") is None
    assert normalise_phone("") is None


@pytest.mark.parametrize(
    "text",
    [
        "1350 रुपये", "तेराशे पन्नास", "₹12500 ला", "12500 रुपयांना", "एक हजार तीनशे पन्नास", "चार-पाच पीस आहेत",
        "double bed ची", "एक दोन दिवस लागतील", "रात्री 8 पर्यंत", "one or two pieces",
    ],
)  # fmt: skip
def test_prices_counts_and_times_stay(text: str) -> None:
    assert NumberMask()(text) == text


def test_a_number_given_in_two_breaths() -> None:
    mask = NumberMask()
    assert mask("घ्या 90000") == "घ्या •••••"
    assert mask("01234") == "•••••"
    assert mask("आणि 12 च्या आधी या") == "आणि •• च्या आधी या"
    assert mask("बरं") == "बरं"
    assert mask("12 वाजता") == "12 वाजता"


def test_partials_hide_the_start_of_a_number() -> None:
    mask = NumberMask()
    for heard in ("घ्या 90", "घ्या 9000", "घ्या 9000001"):
        assert not re.search(r"\d", mask(heard, final=False))


def test_spoken_digit_by_digit() -> None:
    assert digit_by_digit(NATIONAL) == "9 0 0 0 0, 0 1 2 3 4"
    assert speakable(f"{NATIONAL}, बरोबर?", "mr-IN") == "9 0 0 0 0, 0 1 2 3 4, बरोबर?"
    assert speakable("1350 रुपये, बरोबर?", "mr-IN") == "एक हजार तीनशे पन्नास रुपये, बरोबर?"
    assert digits_in(speakable(NATIONAL, "mr-IN")) == NATIONAL
