"""Which language to speak each sentence in, and where sentences end.

Bulbul rejects a sentence with no letters from its `language_code`, and then the call goes silent while the
transcript looks fine (notes/LESSONS.md). So the language comes from the sentence itself, never from config.
"""

import re
import unicodedata
from collections import Counter
from collections.abc import AsyncIterable, AsyncIterator
from typing import get_args

from reachable.events import Lang

SUPPORTED: frozenset[str] = frozenset(get_args(Lang))
DEVANAGARI = ("mr-IN", "hi-IN")
SCRIPT_LANGUAGE = {
    "LATIN": "en-IN", "BENGALI": "bn-IN", "GUJARATI": "gu-IN", "KANNADA": "kn-IN", "MALAYALAM": "ml-IN",
    "ORIYA": "od-IN", "GURMUKHI": "pa-IN", "TAMIL": "ta-IN", "TELUGU": "te-IN",
}  # fmt: skip
_SCRIPT_OF = {lang: script for script, lang in SCRIPT_LANGUAGE.items()} | dict.fromkeys(
    DEVANAGARI, "DEVANAGARI"
)


_ENGLISH = frozenset(
    "a an and are at but can do don't english for from have how i in is it me my need no not of on one only "
    "our out please right shop so sorry speak stock that the there they this to we what when where which who "
    "will with yes you your".split()
)


def is_english(text: str) -> bool:
    """Saaras in `auto` often calls short Marathi `en-IN` and romanises it (2026-12-25): "नाही" came back as
    "Nahi." and "फक्त सिंगल बेडची आहे" as "Phakta single bedchi aahe." Real English has small words in it."""
    words = re.findall(r"[a-z']+", text.lower().replace("thank you", ""))
    return bool(words) and sum(word in _ENGLISH for word in words) >= max(1, len(words) / 3)


def scripts(text: str) -> Counter[str]:
    """Letters per script, e.g. {"DEVANAGARI": 12, "LATIN": 4}."""
    return Counter(unicodedata.name(c, "").split(" ")[0] for c in text if c.isalpha())


class LanguageRouter:
    """Follows the shopkeeper. `heard` takes what Saaras detected; `route` picks the voice's language."""

    def __init__(self, opening: Lang) -> None:
        self.current: Lang = opening
        self._devanagari: Lang = opening if opening in DEVANAGARI else "hi-IN"

    def heard(self, text: str, detected: str | None) -> Lang:
        """Takes in a finished turn, and returns the language it was in."""
        lang = "od-IN" if detected == "or-IN" else detected
        found = scripts(text)
        if not found:  # "₹1350." came back as Malayalam, Gujarati and Hindi (2026-12-26)
            return self.current
        if lang == "en-IN" and not is_english(text):
            return self.current if self.current != "en-IN" else self._devanagari
        # Letters say more than the label does.
        if lang not in SUPPORTED or (not found[_SCRIPT_OF[lang]] and found.keys() - {"LATIN"}):
            return self.route(text)
        # "हो", "हॅलो" and "OK" are too short to tell Marathi from Hindi, so they don't change our mind.
        if len(text.split()) >= 2:
            self.current = lang
            if lang in DEVANAGARI:
                self._devanagari = lang
        return lang

    def route(self, sentence: str) -> Lang:
        """An Indian script wins over Latin: "double bed ची" is Marathi, not English. Devanagari alone can't
        tell Marathi from Hindi, so what we last heard decides."""
        found = scripts(sentence)
        latin = found.pop("LATIN", 0)
        for script, _ in found.most_common():
            if script == "DEVANAGARI":
                return self._devanagari
            if script in SCRIPT_LANGUAGE:
                return SCRIPT_LANGUAGE[script]
        # Digits or punctuation only: any language can read them.
        return "en-IN" if latin else self.current


# A full stop after an initial or a short title doesn't end a sentence: "एस.टी. स्टँड", "डॉ. जोशी", "रु. 500".
_SHORT = """
    एस टी एम डॉ रु श्री कि मी नं Rs No Dr Mr Mrs எஸ் டி டாக்டர் ரூ கி மீ ఎస్ టి డా రూ కి మీ ಎಸ್ ಟಿ ಡಾ ರೂ ಕಿ ಮೀ
    এস টি ডা রু কি মি એસ ટી ડૉ રૂ કિ મી എസ് ടി ഡോ രൂ ਐਸ ਟੀ ਡਾ ਰੁ ଏସ ଟି ଡା
""".split()
_ABBREVIATION = re.compile(rf"(?:^|[\s.(])(?:{'|'.join(_SHORT)}|[A-Za-z])\.$")
_END = re.compile(r"[।?!.]+[\"'”’)]*(?=\s)|\n+")


def split_sentences(text: str) -> tuple[list[str], str]:
    """The complete sentences in `text`, and the unfinished rest."""
    sentences, start = [], 0
    for match in _END.finditer(text):
        if _ABBREVIATION.search(text[start : match.end()]):
            continue
        if sentence := text[start : match.end()].strip():
            sentences.append(sentence)
        start = match.end()
    return sentences, text[start:]


async def whole_sentences(chunks: AsyncIterable[str]) -> AsyncIterator[str]:
    """Regroups an LLM's token stream into whole sentences, each as soon as it is complete."""
    rest = ""
    async for chunk in chunks:
        done, rest = split_sentences(rest + chunk)
        for sentence in done:
            yield sentence
    if rest.strip():
        yield rest.strip()
