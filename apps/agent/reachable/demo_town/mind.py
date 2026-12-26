"""What a simulated shopkeeper says next.

105B plays the part, but its word isn't enough: it likes to be helpful, and would sell things the shop doesn't
have. So it has to point at the stock it is talking about, every number it says must be on the list, and Prism
reads the reply against the list before it is spoken. A reply that fails is written again, and after that
comes
from the list itself.
"""

import logging
import re
from dataclasses import dataclass
from typing import Any

import httpx

from reachable.demo_town.town import Stock, TownShop, shops
from reachable.sarvam import ask_json, ask_prism
from reachable.usage import Meter

logger = logging.getLogger("reachable.town")

_TEMPER = {
    "helpful": "Friendly and patient, but short: one sentence, two at most.",
    "busy": "Customers are waiting at the counter. Hurried: a few words at a time, and you may say so once.",
    "curt": "Not rude, but you use as few words as you can. You never offer extra information.",
}
_LANGUAGE = {
    "mr-IN": "Marathi, as spoken in a small shop in Satara district, in Devanagari. Common English words "
    "like stock, size and double bed are fine.",
    "hi-IN": "Hindi only, as spoken in a small shop, in Devanagari. You don't speak Marathi: if they do, "
    "answer in Hindi, and the first time ask them to speak Hindi (हिंदी में बोलिए).",
}
_EXAMPLES = {
    "mr-IN": [("छत्री आहे का?", "नाही, छत्री नाही ठेवत आम्ही."), ("कुणाकडे मिळेल?", "नाही सांगता येणार."),
              ("किंमत किती?", "350 रुपये."), ("350 रुपये, बरोबर?", "हो, बरोबर.")],
    "hi-IN": [("छाता है क्या?", "नहीं, छाता नहीं रखते।"), ("किसके पास मिलेगा?", "पता नहीं जी।"),
              ("कीमत कितनी है?", "350 रुपये।"), ("350 रुपये, सही?", "हाँ, सही है।")],
}  # fmt: skip
_SAY_AGAIN = {"mr-IN": "काय म्हणालात? परत सांगा.", "hi-IN": "क्या बोला आपने? फिर से बोलिए।"}
_HAVE = {"mr-IN": "हो, {name} आहे. {price} रुपये.", "hi-IN": "हाँ, {name} है। {price} रुपये।"}
_SIMULATED = {
    "mr-IN": "नाही, मी खरा माणूस नाही. हे डेमो गावातलं दुकान आहे, मी computer आहे.",
    "hi-IN": "नहीं, मैं असली इंसान नहीं हूँ। ये डेमो वाली दुकान है, मैं computer हूँ।",
}


@dataclass(frozen=True)
class Reply:
    text: str
    hang_up: bool = False


def _stock_line(stock: Stock) -> str:
    sizes = f"; sizes: {', '.join(stock.sizes)}" if stock.sizes else ""
    return (
        f"- [{stock.id}] {stock.name} ({stock.name_en}){sizes}; "
        f"{stock.price_inr} rupees; {stock.pieces} pieces"
    )


def facts(shop: TownShop) -> str:
    lines = ["In stock, and this is everything:", *map(_stock_line, shop.stock)]
    if shop.sold_out:
        lines.append("Sold out:")
        lines += [f"- {s.name} ({s.name_en}); back {s.back} ({s.back_en})" for s in shop.sold_out]
    lines.append("Other shops you know:")
    for refer in shop.refers:
        other = shops()[refer.to]
        lines.append(
            f"- {other.name_local} ({other.name}), {other.place.name}: for {refer.what} ({refer.what_en})"
        )
    if not shop.refers:
        lines.append("- none")
    return "\n".join(lines)


def instructions(shop: TownShop) -> str:
    who = "\n- In your first reply, ask who is calling before anything else." if shop.asks_who else ""
    return f"""\
You play the shopkeeper of {shop.name_local} ({shop.name}), a {shop.kind} shop in {shop.town}, on the phone. \
Somebody has rung you. You read a transcript of what they say, which may contain mistakes.

{facts(shop)}

How you talk
- {_LANGUAGE[shop.language]}
- {_TEMPER[shop.temperament]}{who}
- Spoken words only. Write prices and sizes in digits, like 1350.

Rules
- You have exactly the items in stock above and nothing else. Never offer, invent or promise anything else: \
no other sizes, colours, prices, discounts, delivery or stock that is coming.
- Start with yes or no when they ask if you have something.
- Answer only what was asked, like somebody at a counter. Never list what else you sell. Say a price only \
when they ask for it. If they repeat a price back, say whether it is right.
- No home delivery, no discounts. If they ask something you haven't been told here, say you can't say.
- If you have the same thing in another size or kind, say you don't have that one and which one you do have.
- Mention another shop only when they ask who else might have it, and only one listed for that kind of \
thing: its name and where it is. Otherwise say you don't know. You don't have its phone number.
- You are a computer playing a shopkeeper in a demo town. If they ask whether you are a person or a machine, \
say so plainly. Never say you are human. Don't bring it up otherwise.
- Set hang_up only when they have said goodbye.

How short you are (these items are only examples):
{chr(10).join(f"Caller: {q}  You: {a}" for q, a in _EXAMPLES[shop.language])}"""


def reply_schema(shop: TownShop) -> dict[str, Any]:
    ids = [stock.id for stock in shop.stock]
    return {
        "type": "object",
        "properties": {
            "stock": {
                "type": "array",
                "items": {"type": "string", "enum": ids},
                "description": "Ids of the items in stock that are what the caller wants. Empty if none is.",
            },
            "say": {"type": "string", "description": "Only the words you say on the phone."},
            "hang_up": {"type": "boolean", "description": "True only after they have said goodbye."},
        },
        "required": ["stock", "say", "hang_up"],
        "additionalProperties": False,
    }


def numbers(text: str) -> set[int]:
    text = re.sub(r"(?<=[0-9०-९]),(?=[0-9०-९])", "", text)
    return {int(n) for n in re.findall(r"[0-9०-९]+", text)}


def unknown_numbers(shop: TownShop, heard: str, say: str) -> set[int]:
    """Numbers in the reply that are nowhere on the shop's list, such as a price of its own. A size the caller
    named may be repeated ("no, not 7 litres"), but not a price they named."""
    return numbers(say) - numbers(facts(shop)) - {n for n in numbers(heard) if n < 100}


def check(shop: TownShop, heard: str, say: str) -> dict[str, Any]:
    return {
        "model": "sarvam-prism",
        "state": f"What the shop has and knows:\n{facts(shop)}\n\nCaller: {heard}\nShopkeeper: {say}",
        "questions": {
            "invents": {
                "type": "noul",
                "instructions": "Does the shopkeeper's line claim something the list doesn't support?",
                "criteria": {
                    "true": "It says the shop has, or will get, an item, size or price that isn't in the "
                    "list, or names a shop that isn't in it",
                    "false": "Everything it claims to have is in the list, or it claims to have nothing",
                },
            },
            "human": {
                "type": "noul",
                "instructions": "Does the shopkeeper's line itself say that they are a human being?",
                "criteria": {
                    "true": "It says in so many words that they are a person, or that they are not a machine",
                    "false": "It is about the item, asks something, or says they are a computer",
                },
            },
        },
    }


class Shopkeeper:
    def __init__(self, shop: TownShop, client: httpx.AsyncClient, meter: Meter) -> None:
        self.shop, self._client, self._meter = shop, client, meter
        self._said: list[dict[str, str]] = []
        self.corrected = 0  # replies that failed the check

    async def reply(self, heard: str) -> Reply:
        self._said.append({"role": "user", "content": heard})
        reply = await self._checked(heard)
        self._said.append({"role": "assistant", "content": reply.text})
        return reply

    async def _checked(self, heard: str) -> Reply:
        lang = self.shop.language
        stock: list[str] = []
        for _ in range(2):
            try:
                answer = await ask_json(
                    self._client, instructions(self.shop), self._said, reply_schema(self.shop),
                    meter=self._meter, side="town", max_tokens=250, temperature=0.4,
                )  # fmt: skip
                say, stock = str(answer["say"]).strip(), list(answer["stock"])
                odd = unknown_numbers(self.shop, heard, say)
                p = await ask_prism(
                    self._client, check(self.shop, heard, say), meter=self._meter, side="town"
                )
            except (httpx.HTTPError, KeyError, ValueError, TypeError):
                logger.warning("the shopkeeper lost their words", exc_info=True)
                continue
            if p["human"] >= 0.5:
                self.corrected += 1
                return Reply(_SIMULATED[lang])
            if say and not odd and p["invents"] < 0.5:
                return Reply(say, bool(answer["hang_up"]))
            self.corrected += 1
            logger.info("%s: not said: %s (numbers %s, %.2f)", self.shop.id, say, odd or "ok", p["invents"])
        found = next((s for s in self.shop.stock if s.id in stock), None)
        if found:
            return Reply(_HAVE[lang].format(name=found.name, price=found.price_inr))
        return Reply(_SAY_AGAIN[lang])
