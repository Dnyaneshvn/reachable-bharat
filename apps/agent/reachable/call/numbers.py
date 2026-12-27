"""Phone numbers: reading them out, and keeping them out of events.

People say a number in pieces and in words ("नऊ आठ डबल दोन…"), and a transcript may hold any of it. A price
has at most four digits in a row here, or a ₹ next to it, so five or more digits in a row count as a number.
"""

import re
import unicodedata
from collections.abc import Callable

from reachable.call.rupees import say_prices

# 0 to 9 in each language: how we say it first, then other ways people do, and English in its letters.
DIGIT_WORDS: dict[str, list[str]] = {
    "mr-IN": ["शून्य झिरो", "एक वन", "दोन टू", "तीन थ्री", "चार फोर", "पाच पांच फाईव्ह", "सहा सिक्स",
              "सात सेव्हन", "आठ एट", "नऊ नाईन"],
    "hi-IN": ["शून्य ज़ीरो जीरो", "एक वन", "दो टू", "तीन थ्री", "चार फोर", "पाँच पांच फाइव", "छह छः छे सिक्स",
              "सात सेवन", "आठ एट", "नौ नाइन"],
    "en-IN": ["zero oh", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"],
    "ta-IN": ["சைபர் ஜீரோ பூஜ்யம் பூஜ்ஜியம் சுழியம்", "ஒன்று ஒன்னு ஒண்ணு ஒன்", "இரண்டு ரெண்டு டூ",
              "மூன்று மூணு த்ரீ", "நான்கு நாலு ஃபோர் போர்", "ஐந்து அஞ்சு ஃபைவ் பைவ்", "ஆறு சிக்ஸ்", "ஏழு செவன்",
              "எட்டு எய்ட்", "ஒன்பது ஒம்பது நைன்"],
    "te-IN": ["సున్నా జీరో", "ఒకటి వన్", "రెండు టూ", "మూడు త్రీ", "నాలుగు ఫోర్", "ఐదు అయిదు ఫైవ్", "ఆరు సిక్స్",
              "ఏడు సెవెన్", "ఎనిమిది ఎయిట్", "తొమ్మిది నైన్"],
    "kn-IN": ["ಸೊನ್ನೆ ಜೀರೋ ಝೀರೋ", "ಒಂದು ಒನ್", "ಎರಡು ಟೂ", "ಮೂರು ತ್ರೀ", "ನಾಲ್ಕು ನಾಕು ಫೋರ್", "ಐದು ಫೈವ್",
              "ಆರು ಸಿಕ್ಸ್", "ಏಳು ಸೆವೆನ್", "ಎಂಟು ಏಟ್", "ಒಂಬತ್ತು ಒಂಭತ್ತು ನೈನ್"],
    "bn-IN": ["শূন্য জিরো", "এক ওয়ান", "দুই টু", "তিন থ্রি", "চার ফোর", "পাঁচ ফাইভ", "ছয় সিক্স", "সাত সেভেন",
              "আট এইট", "নয় নাইন"],
    "gu-IN": ["શૂન્ય ઝીરો", "એક વન", "બે ટુ", "ત્રણ થ્રી", "ચાર ફોર", "પાંચ પાંચ ફાઈવ", "છ સિક્સ", "સાત સેવન",
              "આઠ એટ", "નવ નાઈન"],
    "ml-IN": ["പൂജ്യം സീറോ", "ഒന്ന് വൺ", "രണ്ട് ടൂ", "മൂന്ന് ത്രീ", "നാല് ഫോർ", "അഞ്ച് ഫൈവ്", "ആറ് സിക്സ്",
              "ഏഴ് സെവൻ", "എട്ട് എയ്റ്റ്", "ഒൻപത് ഒമ്പത് നൈൻ"],
    "pa-IN": ["ਸਿਫ਼ਰ ਜ਼ੀਰੋ ਜੀਰੋ", "ਇੱਕ ਵਨ", "ਦੋ ਟੂ", "ਤਿੰਨ ਥ੍ਰੀ", "ਚਾਰ ਫੋਰ", "ਪੰਜ ਫਾਈਵ", "ਛੇ ਸਿਕਸ", "ਸੱਤ ਸੈਵਨ",
              "ਅੱਠ ਏਟ", "ਨੌਂ ਨੌ ਨਾਈਨ"],
    "od-IN": ["ଶୂନ ଶୂନ୍ୟ ଜିରୋ", "ଏକ ୱାନ", "ଦୁଇ ଟୁ", "ତିନି ଥ୍ରୀ", "ଚାରି ଫୋର", "ପାଞ୍ଚ ଫାଇଭ", "ଛଅ ସିକ୍ସ", "ସାତ ସେଭେନ",
              "ଆଠ ଏଟ", "ନଅ ନାଇନ"],
}  # fmt: skip


def _spellings(word: str) -> set[str]:
    """Letters with a dot below (ज़, য়, ડ઼) are written as one character or as two, and look the same."""
    apart = unicodedata.normalize("NFD", word)
    return {
        word, apart, apart.replace("\u09af\u09bc", "\u09df"), apart.replace("\u091c\u093c", "\u095b"),
        apart.replace("\u0a1c\u0a3c", "\u0a5b"), apart.replace("\u0a2b\u0a3c", "\u0a5e"),  # ਜ਼ ਫ਼
    }  # fmt: skip


_DIGIT_WORD = {
    spelling: str(digit)
    for words in DIGIT_WORDS.values()
    for digit, said in enumerate(words)
    for word in said.split()
    for spelling in _spellings(word)
}
_REPEAT = {
    **dict.fromkeys("double डबल டபுள் డబుల్ ಡಬಲ್ ডবল ডাবল ડબલ ഡബിൾ ਡਬਲ ଡବଲ".split(), 2),
    **dict.fromkeys("triple ट्रिपल ட்ரிபிள் ట్రిపుల్ ಟ್ರಿಪಲ್ ট্রিপল ટ્રિપલ ട്രിപ്പിൾ ਟ੍ਰਿਪਲ ଟ୍ରିପଲ".split(), 3),
}

# Python's \w leaves out vowel signs, which are half of every Indian word. This is all Indian scripts.
_LETTER = r"[\w\u0900-\u0d7f]"
_WORD = "|".join(sorted(map(re.escape, _DIGIT_WORD), key=len, reverse=True))
_TIMES = "|".join(_REPEAT)
_UNIT = rf"(?:\d|(?<!{_LETTER})(?:(?:{_TIMES})\s+)?(?:{_WORD})(?!{_LETTER}))"
_RUN = re.compile(rf"(?:\+\s?)?{_UNIT}(?:[\s,.\-–]{{0,3}}{_UNIT})*", re.IGNORECASE)
_MONEY_BEFORE = re.compile(r"(?:₹|\brs\.?|रु\.?|ரூ\.?|రూ\.?|ರೂ\.?|রু\.?|રૂ\.?|രൂ\.?|ਰੁ\.?)\s*$", re.IGNORECASE)
_MONEY_AFTER = re.compile(
    r"^\s*(?:/-|₹|rs\b|rupees?|रुप|रु\b|रु\.|ரூபா|ரூ\.|రూపా|రూ\.|ರೂಪಾ|ರೂ\.|টাকা|রুপি|રૂપિ|રૂ\.|രൂപ|ਰੁਪ|ଟଙ୍କା)", re.IGNORECASE
)


def digits_in(text: str) -> str:
    """Every digit said or written in `text`, in order: "नऊ आठ double 2" → "9822"."""
    out = []
    for token in re.findall(rf"\d|[^\W\d_]{_LETTER}*", text.lower()):
        out.append(str(int(token)) if token.isdecimal() else token)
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


def speakable(text: str, lang: str, *, price: int | None = None) -> str:
    """Spells out phone numbers, which Bulbul would otherwise read as "ninety-eight thousand…", and puts
    prices in words. `price` is the one they told us, which counts as a price even without a ₹."""

    def spell(_: str, digits: str) -> str | None:
        if len(digits) < 7:
            return None
        national = normalise_phone(digits)
        return digit_by_digit(national) if national else " ".join(digits)

    return say_prices(_replace_runs(text, spell), lang, price=price)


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


def whole_numbers(text: str) -> set[int]:
    """Every number written in digits, with "1,350" as one."""
    return {int(n) for n in re.findall(r"\d+", re.sub(r"(?<=\d),(?=\d)", "", text))}
