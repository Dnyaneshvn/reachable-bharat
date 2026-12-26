"""What the buyer is told: the question before going further, and the summary at the end.

105B writes the summary from facts. If it gets a number or an unanswered call wrong, the plain sentences here
are used instead. They are always true, only less pleasant.
"""

import json
import logging
from dataclasses import dataclass
from typing import Any, Literal

import httpx

from reachable.demo_town.mind import numbers
from reachable.demo_town.town import TOWN_LOCAL
from reachable.events import Lang
from reachable.sarvam import ask_json, ask_prism
from reachable.usage import Meter

logger = logging.getLogger("reachable.search")

_PROPOSAL = {
    "mr-IN": {
        "tried": "आतापर्यंत {called} दुकानांना फोन केला, पण तुम्हाला हवं तसं अजून मिळालं नाही.",
        "tried_one": "आतापर्यंत एका दुकानाला फोन केला, पण तुम्हाला हवं तसं अजून मिळालं नाही.",
        "none": "तुम्ही सांगितलेल्या अंतरात फोन करण्यासारखं दुकान नाही.",
        "silent": "{silent} दुकानांनी फोन उचलला नाही.", "silent_one": "एका दुकानाने फोन उचलला नाही.",
        "ask": "{town}पर्यंत, म्हणजे साधारण {km} किमीपर्यंत शोधू का? आणखी {n} फोन होतील.",
        "ask_one": "{town}पर्यंत, म्हणजे साधारण {km} किमीपर्यंत शोधू का? एकच फोन होईल.",
    },
    "hi-IN": {
        "tried": "अब तक {called} दुकानों को फ़ोन किया, पर आपको जैसा चाहिए वैसा अभी नहीं मिला।",
        "tried_one": "अब तक एक दुकान को फ़ोन किया, पर आपको जैसा चाहिए वैसा अभी नहीं मिला।",
        "none": "आपकी बताई दूरी में फ़ोन करने लायक कोई दुकान नहीं है।",
        "silent": "{silent} दुकानों ने फ़ोन नहीं उठाया।", "silent_one": "एक दुकान ने फ़ोन नहीं उठाया।",
        "ask": "{town} तक, यानी लगभग {km} किमी तक ढूँढूँ? {n} और फ़ोन होंगे।",
        "ask_one": "{town} तक, यानी लगभग {km} किमी तक ढूँढूँ? एक ही फ़ोन होगा।",
    },
    "en-IN": {
        "tried": "I've called {called} shops and haven't found what you want yet.",
        "tried_one": "I've called one shop and haven't found what you want yet.",
        "none": "There's no shop to call within the distance you gave.",
        "silent": "{silent} of them didn't pick up.", "silent_one": "One didn't pick up.",
        "ask": "Should I search farther, about {km} km away in {town}? That is {n} more calls.",
        "ask_one": "Should I search farther, about {km} km away in {town}? That is one more call.",
    },
}  # fmt: skip


def proposal(lang: Lang, *, town: str, km: float, new: int, called: int, silent: int) -> str:
    words = _PROPOSAL[lang]
    place = town if lang == "en-IN" else TOWN_LOCAL[town]
    parts = [words["none" if not called else "tried_one" if called == 1 else "tried"].format(called=called)]
    if silent:
        parts.append(words["silent_one" if silent == 1 else "silent"].format(silent=silent))
    parts.append(
        words["ask_one" if new == 1 else "ask"].format(town=place, km=round(km) if km >= 10 else km, n=new)
    )
    return " ".join(parts)


@dataclass(frozen=True)
class Finding:
    """One shop we rang, as the summary may tell it."""

    name: str
    name_local: str
    place: str
    road_km: float | None
    result: Literal["has it", "has it, but over the price limit", "has it, price not told", "doesn't have it",
                    "never answered", "answered, but it stayed unclear"]  # fmt: skip
    price_inr: int | None = None
    note: str | None = None


_SUMMARY = {
    "mr-IN": {
        "has": "{shop}कडे आहे, ₹{price} ला, {km} किमीवर.",
        "has_no_price": "{shop}कडे आहे, {km} किमीवर. किंमत कळली नाही.",
        "over": "{shop}कडे आहे, पण ₹{price} ला, म्हणजे तुमच्या मर्यादेपेक्षा जास्त.",
        "none": "फोन उचललेल्या दुकानांत तुम्हाला हवं तसं मिळालं नाही.",
        "silent": "{shops}: फोन उचलला नाही, त्यामुळे त्यांच्याकडे आहे की नाही ते कळलं नाही.",
        "declined": "तुमच्या सांगण्यानुसार पुढे शोधलं नाही.",
    },
    "hi-IN": {
        "has": "{shop} के पास है, ₹{price} में, {km} किमी दूर।",
        "has_no_price": "{shop} के पास है, {km} किमी दूर। कीमत पता नहीं चली।",
        "over": "{shop} के पास है, पर ₹{price} में, यानी आपकी सीमा से ज़्यादा।",
        "none": "जिन दुकानों ने फ़ोन उठाया, उनमें आपको जैसा चाहिए वैसा नहीं मिला।",
        "silent": "{shops}: फ़ोन नहीं उठाया, इसलिए उनके पास है या नहीं, यह पता नहीं चला।",
        "declined": "आपके कहने पर आगे नहीं ढूँढा।",
    },
    "en-IN": {
        "has": "{shop} has it for ₹{price}, {km} km away.",
        "has_no_price": "{shop} has it, {km} km away. They didn't say the price.",
        "over": "{shop} has it, but for ₹{price}, which is over your limit.",
        "none": "None of the shops that answered has what you want.",
        "silent": "{shops} didn't pick up, so we don't know whether they have it.",
        "declined": "As you asked, I didn't search any further.",
    },
}  # fmt: skip


def plain_summary(lang: Lang, findings: list[Finding], *, declined: bool) -> str:
    words = _SUMMARY[lang]

    def name(finding: Finding) -> str:
        return finding.name if lang == "en-IN" else finding.name_local

    parts = []
    for f in findings:
        if f.result == "has it":
            key = "has" if f.price_inr else "has_no_price"
            parts.append(
                words[key].format(shop=name(f), price=f"{f.price_inr:,}" if f.price_inr else "", km=f.road_km)
            )
        elif f.result == "has it, price not told":
            parts.append(words["has_no_price"].format(shop=name(f), km=f.road_km))
    if not any(f.result == "has it" for f in findings) and any(
        f.result != "never answered" for f in findings
    ):
        parts.insert(0, words["none"])
    parts += [words["over"].format(shop=name(f), price=f"{f.price_inr:,}")
              for f in findings if f.result == "has it, but over the price limit"]  # fmt: skip
    if silent := [name(f) for f in findings if f.result == "never answered"]:
        parts.append(words["silent"].format(shops=", ".join(silent)))
    if declined:
        parts.append(words["declined"])
    return " ".join(parts)


_LANGUAGES = {"mr-IN": "Marathi in Devanagari", "hi-IN": "Hindi in Devanagari", "en-IN": "Indian English"}
_WRITE = """\
You tell a buyer how a search by phone went, from the facts given. Two or three short, plain sentences, \
spoken style, no lists.
1. Who has the item, the price and how far it is, and what else they said, if anything. Or that nobody we \
reached has it.
2. Shops that have it only over the price limit, if any: say that it is over.
3. Shops that never answered, if any: name them and say that we don't know whether they have it. Never say \
they don't.
Use only the facts. Write numbers in digits exactly as given, prices like ₹1,350. Don't advise.
`text` in {language}, with each shop's local name. `text_en` says the same in English, with its English \
name."""


def _facts(item: str, findings: list[Finding], *, limit: int | None) -> str:
    # Without the addresses, which it respells ("Bhigwan Chowk" became "भीमगाव चौक"), and without the
    # distance to shops there is no reason to go to. Once somebody has it, the shops that don't are left out:
    # it went through them all.
    somebody = any(f.result.startswith("has it") for f in findings)
    rows: list[dict[str, Any]] = [
        {
            "they_also_said" if k == "note" else k: v  # "The note is 48 inch", it wrote
            for k, v in f.__dict__.items()
            if v is not None and k != "place" and (k != "road_km" or f.result.startswith("has it"))
        }
        for f in findings
        if not (somebody and f.result == "doesn't have it")
    ]
    facts: dict[str, Any] = {"item": item, "shops_called": rows}
    if limit:
        facts["price_limit_inr"] = limit
    return json.dumps(facts, ensure_ascii=False)


async def summary(
    lang: Lang,
    item: str,
    findings: list[Finding],
    client: httpx.AsyncClient,
    meter: Meter,
    *,
    declined: bool = False,
    limit: int | None = None,
) -> tuple[str, str]:
    """In the buyer's language, and in English."""
    plain = tuple(plain_summary(to, findings, declined=declined) for to in (lang, "en-IN"))
    facts = _facts(item, findings, limit=limit)
    schema = {
        "type": "object",
        "properties": {"text": {"type": "string"}, "text_en": {"type": "string"}},
        "required": ["text", "text_en"],
        "additionalProperties": False,
    }
    check = {
        "wrong": {
            "type": "noul",
            "instructions": "Does the summary say anything that the facts don't, or contradict them?",
        },
        "silent_as_no": {
            "type": "noul",
            "instructions": "Does the summary say that a shop that never answered doesn't have the item?",
        },
    }
    try:
        written = await ask_json(
            client,
            _WRITE.format(language=_LANGUAGES[lang]),
            [{"role": "user", "content": facts}],
            schema,
            meter=meter,
        )
        text, text_en = written["text"].strip(), written["text_en"].strip()
        if lang == "en-IN":
            text = text_en
        if not text or not text_en:
            raise ValueError("an empty summary")
        if odd := numbers(f"{text} {text_en}") - numbers(facts) - {*range(len(findings) + 1)}:
            raise ValueError(f"numbers that aren't in the facts: {odd}")
        for version in {text, text_en}:
            body = {
                "model": "sarvam-prism",
                "state": f"Facts:\n{facts}\n\nSummary:\n{version}",
                "questions": check,
            }
            p = await ask_prism(client, body, meter=meter)
            if max(p.values()) >= 0.5:
                raise ValueError(f"Prism doubts it: {p}")
        if declined:  # 105B turned this into "there is no need to search any further"
            text, text_en = (
                f"{text} {_SUMMARY[lang]['declined']}",
                f"{text_en} {_SUMMARY['en-IN']['declined']}",
            )
        return text, text_en
    except (httpx.HTTPError, KeyError, AttributeError, TypeError, ValueError) as error:
        logger.warning("using the plain summary: %s", error)
        return plain[0], plain[1]
