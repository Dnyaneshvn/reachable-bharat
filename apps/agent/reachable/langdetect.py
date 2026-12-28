"""Which language the shopkeeper speaks, turn by turn, and which language each of our sentences is really in.

Saaras's label is often wrong on short or mixed speech (call/language.py), and Devanagari alone can't tell
Marathi from Hindi. Two answers come together here:

- `guess` reads the words: instant and offline, so it can run before each reply and on each sentence before
  Bulbul speaks it. It says nothing when the words don't decide.
- `identify` asks Sarvam's language identification (`POST /text-lid`). On 32 shopkeeper replies in 8
  languages it was right 31 times, and on 8 of our own lines 8 times; it called "नाहीये! सकाळपासून नुसते फोन
  चालू आहेत, ठेवा आता." Hindi. But it took 0.50 to 1.89 s, median 0.6 s (2026-12-26), which is too long to
  wait for before a reply. So it starts when the shopkeeper's turn ends, and decides only what the words
  didn't.

Mayura with `source_language_code: auto` also detects the language and was as accurate on the same 32, but it
took a median 1.2 s and costs ₹2 per 1,000 characters, where identification costs ₹0.35.

The case that started this: Navpaya answered in Hindi, and our next line, "ठीक है, समजलं. तुम्हाला दुसरी कोणती
दुकान माहिती आहे का?", was tagged `hi-IN` because the router tagged every Devanagari sentence with the language
it last heard. That line is Marathi. `tag` now says so, and `note` tells 105B which language to answer in.
"""

import asyncio
import logging
import re
import time
from collections.abc import Callable
from dataclasses import dataclass

import httpx

from reachable import settings
from reachable.call.language import DEVANAGARI, SCRIPT_LANGUAGE, SUPPORTED, is_english, scripts
from reachable.events import Lang
from reachable.spoken import NAME
from reachable.usage import RUPEES, Meter

logger = logging.getLogger("reachable.langdetect")

# Words that are one language's and not the other's, as shopkeepers say them. Shared words ("दुकान", "रुपये",
# "ना", "का", "ठीक") are left out: they decide nothing.
_MARATHI = frozenset(
    """
    आहे आहेत आहेस आहात नाही नाहीये नाहीत होता होती होते हो होय आम्ही आमच्याकडे आमचं आमची आमचा तुम्ही तुम्हाला
    तुमच्याकडे तुमचं त्यांच्याकडे त्यांचा त्यांचं मला माझ्याकडे माझं मी काय कुठे कुणाकडे कोणी कोणती किती मिळेल मिळतील
    मिळेना बरोबर बरं आणि पण फक्त इथे तिथे मध्ये सांगा सांगतो सांगते सांगू बघा घ्या ठेवा ठेवतो ठेवत द्या देऊ येईल
    समजलं झालं झाली संपला संपली शिल्लक नक्की अवघड असतं असतो आता परत सध्या एवढंच एवढीच विचारा करते करतो बोलतेय
    बोलतोय लागेल लागतील याची याचा त्याची त्याचा किंमत
    """.split()
)
_HINDI = frozenset(
    """
    है हैं था थी थे नहीं हाँ हां जी हम हमारे हमारा हमारी आप आपके आपका आपको मैं मुझे मेरे मेरा उनके उनका वो वह
    यह ये क्या कहाँ किसके किसी कौन कितना कितनी कितने मिलेगा मिलेगी मिलेंगे मिल सही और लेकिन बस में पर के की
    को से बोलिए बोलो बताइए बताओ रखते रखा अभी जल्दी कीमत गया गई चाहिए सकता सकती सकते रहा रही रहे जाएगा पता बात
    """.split()
)
# The same, as Saaras writes Marathi it took for English: "Phakta single bedchi aahe."
_MARATHI_LATIN = frozenset(
    "aahe ahe aahet nahi nahiye aamchyakade amchyakade milel barobar phakta fakt kay".split()
)
_HINDI_LATIN = frozenset("hai hain nahin nahi haan ji hum humare milega sahi kya".split())
_WORD = re.compile(r"[\w\u0900-\u097f]+")
# Marathi endings on a longer word: "दाराची", "आठपर्यंत", "सकाळपासून". Not "-ला" or "-ने", which Hindi has too
# ("वाला", "अपने").
_MARATHI_ENDINGS = ("ची", "चा", "चे", "च्या", "चं", "मध्ये", "पर्यंत", "पासून", "साठी")


def _words(text: str) -> list[str]:
    return _WORD.findall(text.lower())


def _scores(text: str) -> tuple[int, int]:
    """Marathi words and Hindi words. "नहीं" counts for Hindi only, but "nahi" for both."""
    mr = hi = 0
    for word in _words(text):
        if word in _MARATHI or word in _MARATHI_LATIN:
            mr += 1
        elif word.endswith(_MARATHI_ENDINGS) and len(word) > 3 and word not in _HINDI:
            mr += 1
        if word in _HINDI or word in _HINDI_LATIN:
            hi += 1
    return mr, hi


def guess(text: str) -> Lang | None:
    """The language of `text` from its letters and words, or None if they don't decide."""
    found = scripts(text)
    latin = found.pop("LATIN", 0)
    for script, _ in found.most_common():
        if script in SCRIPT_LANGUAGE:
            return SCRIPT_LANGUAGE[script]  # type: ignore[return-value]
        if script == "DEVANAGARI":
            mr, hi = _scores(text)
            return "mr-IN" if mr > hi else "hi-IN" if hi > mr else None
    if not latin:
        return None  # "₹1350." is in every language
    mr, hi = _scores(text)
    if mr > hi:
        return "mr-IN"
    if is_english(text):
        return "en-IN"
    return "hi-IN" if hi > mr else None


def sure(text: str) -> bool:
    """Whether `guess` can be trusted without asking: another script, or two words more of one language."""
    found = scripts(text)
    found.pop("LATIN", None)
    if found and "DEVANAGARI" not in found:
        return True
    mr, hi = _scores(text)
    return abs(mr - hi) >= 2 or (not found and is_english(text) and not mr)


@dataclass(frozen=True)
class Identified:
    lang: Lang | None  # None if Sarvam named a language we don't speak, or none
    script: str | None
    seconds: float


async def identify(client: httpx.AsyncClient, text: str, *, meter: Meter | None = None) -> Identified:
    """By `POST /text-lid`: at most 1,000 characters, ₹0.35 per 1,000 (pricing page, 2026-12-26)."""
    text = text[:1000]
    started = time.monotonic()
    response = await client.post(
        f"{settings.SARVAM_URL}/text-lid",
        headers={"api-subscription-key": settings.sarvam_key()},
        json={"input": text},
        timeout=4,
    )
    response.raise_for_status()
    # Counted only once `usage.py` prices it, so that a report never holds a cost it can't add up.
    if meter is not None and "lid_chars" in RUPEES:
        meter.add("agent", "lid_chars", len(text))  # type: ignore[arg-type]
    body = response.json()
    lang = "od-IN" if body.get("language_code") == "or-IN" else body.get("language_code")
    return Identified(
        lang if lang in SUPPORTED else None, body.get("script_code"), time.monotonic() - started
    )


class ShopLanguage:
    """The language the shopkeeper speaks now. `heard` takes each finished turn and decides at once from
    its words if it can, else starts `identify` and keeps the language it had until that answers. `settled`
    waits a little for it before a reply is written."""

    def __init__(
        self,
        call: Lang,
        client: httpx.AsyncClient | None = None,
        meter: Meter | None = None,
        *,
        on_identified: Callable[[str, Lang], None] | None = None,
    ) -> None:
        """`on_identified(text, lang)`: identification changed our mind on a turn after `heard` returned."""
        self.call, self.current = call, call
        self._client, self._meter = client, meter
        self._asking: asyncio.Task[None] | None = None
        self._on_identified = on_identified

    def heard(self, text: str) -> Lang:
        """Takes a finished turn, and returns the language it was decided to be in for now."""
        if self._asking:
            self._asking.cancel()
            self._asking = None
        lang = guess(text)
        if lang and sure(text):
            self._follow(lang, text)
        elif self._client and scripts(text):
            self._asking = asyncio.create_task(self._ask(text, lang))
        elif lang:
            self._follow(lang, text)
        return self.current

    def _follow(self, lang: Lang, text: str) -> None:
        # "हो", "हॅलो" and "OK" are too short to change our mind, unless the script itself is another one.
        found = scripts(text)
        found.pop("LATIN", None)
        other_script = bool(found) and "DEVANAGARI" not in found
        if other_script or len(_words(text)) >= 2:
            if lang != self.current:
                logger.info("the shop speaks %s now: %s", lang, text)
            self.current = lang

    async def _ask(self, text: str, guessed: Lang | None) -> None:
        assert self._client
        try:
            found = await identify(self._client, text, meter=self._meter)
        except (httpx.HTTPError, ValueError, KeyError) as error:
            logger.warning("language identification failed: %r", error)
            found = Identified(None, None, 0)
        before = self.current
        if lang := found.lang or guessed:
            self._follow(lang, text)
        if self.current != before and self._on_identified:
            self._on_identified(text, self.current)

    async def settled(self, wait: float = 0.3) -> Lang:
        """The language to answer in, after waiting at most `wait` seconds for an answer still on its way."""
        if self._asking and not self._asking.done():
            try:
                await asyncio.wait_for(asyncio.shield(self._asking), wait)
            except TimeoutError:
                pass
        return self.current


def note(shop: Lang, call: Lang) -> str:
    """For the end of 105B's instructions, for one reply, when the shopkeeper has switched language."""
    if shop == call:
        return ""
    return (
        f"\n\nThe shopkeeper is speaking {NAME[shop]}, not {NAME[call]}. Write every word of your next reply "
        f"in {NAME[shop]}. Don't mix in {NAME[call]}."
    )


def tag(sentence: str, shop: Lang) -> Lang:
    """The language one of our sentences is really in, for Bulbul and the transcript. What the words say comes
    first; only if they don't decide does the shopkeeper's language."""
    lang = guess(sentence)
    if lang:
        return lang
    found = scripts(sentence)
    latin = found.pop("LATIN", 0)
    if "DEVANAGARI" in found:
        return shop if shop in DEVANAGARI else "hi-IN"
    return "en-IN" if latin and not found else shop
