"""Phone numbers: reading them out, and keeping them out of events.

People say a number in pieces and in words ("नऊ आठ डबल दोन…"), and a transcript may hold any of it. A price
has at most four digits in a row here, or a ₹ next to it, so five or more digits in a row count as a number.
"""

import re
from collections.abc import Callable

_DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
_WORDS = {
    "0": "शून्य झिरो ज़ीरो जीरो zero oh", "1": "एक one वन", "2": "दोन दो two टू", "3": "तीन three थ्री",
    "4": "चार four फोर", "5": "पाच पाँच पांच five फाइव फाईव्ह", "6": "सहा छह छः छे six सिक्स",
    "7": "सात seven सेवन सेव्हन", "8": "आठ eight एट", "9": "नऊ नौ nine नाइन नाईन",
}  # fmt: skip
_DIGIT_WORD = {word: digit for digit, words in _WORDS.items() for word in words.split()}
_REPEAT = {"double": 2, "डबल": 2, "triple": 3, "ट्रिपल": 3}

_WORD = "|".join(sorted(map(re.escape, _DIGIT_WORD), key=len, reverse=True))
_TIMES = "|".join(_REPEAT)
_UNIT = rf"(?:[0-9०-९]|(?<![\w\u0900-\u097f])(?:(?:{_TIMES})\s+)?(?:{_WORD})(?![\w\u0900-\u097f]))"
_RUN = re.compile(rf"(?:\+\s?)?{_UNIT}(?:[\s,.\-–]{{0,3}}{_UNIT})*", re.IGNORECASE)
_MONEY_BEFORE = re.compile(r"(?:₹|\brs\.?|रु\.?)\s*$", re.IGNORECASE)
_MONEY_AFTER = re.compile(r"^\s*(?:/-|₹|rs\b|rupees?|रुप|रु\b|रु\.)", re.IGNORECASE)


def digits_in(text: str) -> str:
    """Every digit said or written in `text`, in order: "नऊ आठ double 2" → "9822"."""
    out = []
    for token in re.findall(r"[0-9०-९]|[^\W\d_][\w\u0900-\u097f]*", text.lower()):
        if len(token) == 1 and token.translate(_DEVANAGARI_DIGITS).isdigit():
            out.append(token.translate(_DEVANAGARI_DIGITS))
        else:
            out.append(token)
    result, times = "", 1
    for token in out:
        if token in _REPEAT:
            times = _REPEAT[token]
            continue
        digit = token if token.isdigit() else _DIGIT_WORD.get(token, "")
        result += digit * times
        times = 1
    return result


def normalise_phone(spoken: str) -> str | None:
    """The ten national digits, or None if it isn't a complete Indian number. Landlines count: an STD code
    and a local number make ten too."""
    digits = digits_in(spoken)
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    return digits if len(digits) == 10 and digits[0] not in "01" else None


def mask_phone(national: str) -> str:
    return f"+91 {national[:2]}••• ••{national[-3:]}"


def digit_by_digit(national: str) -> str:
    """Grouped the way people say it, so the voice pauses and the shopkeeper can follow."""
    return ", ".join(" ".join(part) for part in (national[:5], national[5:]))


def _replace_runs(text: str, replace: Callable[[str, str], str | None]) -> str:
    def swap(match: re.Match[str]) -> str:
        money = _MONEY_BEFORE.search(text[: match.start()]) or _MONEY_AFTER.match(text[match.end() :])
        if money:
            return match[0]
        return replace(match[0], digits_in(match[0])) or match[0]

    return _RUN.sub(swap, text)


def speakable(text: str) -> str:
    """Spells out phone numbers, which Bulbul would otherwise read as "ninety-eight thousand…"."""

    def spell(_: str, digits: str) -> str | None:
        if len(digits) < 7:
            return None
        national = normalise_phone(digits)
        return digit_by_digit(national) if national else " ".join(digits)

    return _replace_runs(text, spell)


class NumberMask:
    """Masks phone numbers in one call's transcript.

    Stateful, because a number is often given in two breaths: "98230" … "45678". After a turn that holds part
    of a number, any digits in the next turns are treated as more of it.
    """

    def __init__(self) -> None:
        self._dictating = False

    def __call__(self, text: str, *, final: bool = True) -> str:
        found = False

        def hide(run: str, digits: str) -> str | None:
            nonlocal found
            # A partial may be the start of a number, and it can't be taken back once it is sent.
            limit = 2 if self._dictating or not final else 5
            if len(digits) < limit:
                return None
            found = found or len(digits) >= 5 or self._dictating
            national = normalise_phone(digits)
            tail = " " if run[-1].isspace() else ""
            return (mask_phone(national) if national else "•" * len(digits)) + tail

        masked = _replace_runs(text, hide)
        if final:
            self._dictating = found
        return masked
