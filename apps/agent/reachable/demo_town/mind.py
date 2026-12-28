"""What a simulated shopkeeper says next.

105B plays the part, but its word isn't enough: it likes to be helpful, and would sell things the shop doesn't
have. So it has to point at the stock it is talking about, every number it says must be on the list, and Prism
reads the reply against the list before it is spoken. It is a person who runs the shop, and speaks the
shop's language only. A reply that fails is written again, told why, and after that comes from the list.
"""

import logging
import re
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

import httpx

from reachable import settings
from reachable.call.language import DEVANAGARI, scripts
from reachable.call.numbers import whole_numbers as numbers
from reachable.call.prompt import asks_who, says_ai
from reachable.demo_town.town import REGIONS, TOWN_LOCAL, Stock, TownShop, local_name, shops
from reachable.langdetect import guess, sure
from reachable.sarvam import ask_json, ask_prism
from reachable.spoken import NAME, SCRIPT, written_in
from reachable.usage import Meter

logger = logging.getLogger("reachable.town")

_TEMPER = {
    "helpful": "Friendly and patient, but short: one sentence, two at most.",
    "busy": "Customers are waiting at the counter. Hurried: a few words at a time, and you may say so once.",
    "curt": "Not rude, but you use as few words as you can. You never offer extra information.",
}
_LANGUAGE = {
    "mr-IN": "Marathi, as spoken in a small shop in {region}, in Devanagari. Common English "
    "words like stock, size and double bed are fine.",
    "hi-IN": "Hindi only, as spoken in a small shop, in Devanagari. You don't speak Marathi: if they do, "
    "answer in Hindi, and the first time ask them to speak Hindi (हिंदी में बोलिए).",
    **{
        lang: f"{written_in(lang)}, as spoken in a small shop, not as it is written in books. Common English "
        "words like stock, size and double bed are fine."
        for lang in ("ta-IN", "te-IN", "kn-IN", "bn-IN", "gu-IN", "ml-IN", "pa-IN", "od-IN")
    },
}
_REGION = {"Pune": "Pune", "Phaltan": "Satara district", "Baramati": "Pune district"}
_EXAMPLES = {
    "mr-IN": [("छत्री आहे का?", "नाही, छत्री नाही ठेवत आम्ही."), ("कुणाकडे मिळेल?", "नाही सांगता येणार."),
              ("किंमत किती?", "350 रुपये."), ("350 रुपये, बरोबर?", "हो, बरोबर.")],
    "hi-IN": [("छाता है क्या?", "नहीं, छाता नहीं रखते।"), ("किसके पास मिलेगा?", "पता नहीं जी।"),
              ("कीमत कितनी है?", "350 रुपये।"), ("350 रुपये, सही?", "हाँ, सही है।")],
    "ta-IN": [("குடை இருக்கா?", "இல்லைங்க, குடை வைக்கிறதில்ல."), ("யார்கிட்ட கிடைக்கும்?", "தெரியலைங்க."),
              ("விலை எவ்வளவு?", "350 ரூபாய்."), ("350 ரூபாய், சரியா?", "ஆமா, சரி.")],
    "te-IN": [("గొడుగు ఉందా?", "లేదండి, గొడుగులు పెట్టం."), ("ఎవరి దగ్గర దొరుకుతుంది?", "తెలియదండి."),
              ("ధర ఎంత?", "350 రూపాయలు."), ("350 రూపాయలు, కరెక్టేనా?", "అవును, కరెక్టే.")],
    "kn-IN": [("ಛತ್ರಿ ಇದೆಯಾ?", "ಇಲ್ಲ, ಛತ್ರಿ ಇಡಲ್ಲ ನಾವು."), ("ಯಾರ ಹತ್ರ ಸಿಗುತ್ತೆ?", "ಗೊತ್ತಿಲ್ಲ."),
              ("ಬೆಲೆ ಎಷ್ಟು?", "350 ರೂಪಾಯಿ."), ("350 ರೂಪಾಯಿ, ಸರಿನಾ?", "ಹೌದು, ಸರಿ.")],
    "bn-IN": [("ছাতা আছে?", "না, ছাতা রাখি না।"), ("কার কাছে পাব?", "বলতে পারব না।"),
              ("দাম কত?", "350 টাকা।"), ("350 টাকা, ঠিক তো?", "হ্যাঁ, ঠিক।")],
    "gu-IN": [("છત્રી છે?", "ના, છત્રી નથી રાખતા."), ("કોની પાસે મળશે?", "ખબર નથી."),
              ("ભાવ શું છે?", "350 રૂપિયા."), ("350 રૂપિયા, બરાબર?", "હા, બરાબર.")],
    "ml-IN": [("കുട ഉണ്ടോ?", "ഇല്ല, കുട വെക്കാറില്ല."), ("ആരുടെ അടുത്ത് കിട്ടും?", "അറിയില്ല."),
              ("വില എത്രയാ?", "350 രൂപ."), ("350 രൂപ, ശരിയല്ലേ?", "അതെ, ശരി.")],
    "pa-IN": [("ਛਤਰੀ ਹੈ?", "ਨਹੀਂ ਜੀ, ਛਤਰੀ ਨਹੀਂ ਰੱਖਦੇ।"), ("ਕਿਸ ਕੋਲ ਮਿਲੇਗੀ?", "ਪਤਾ ਨਹੀਂ ਜੀ।"),
              ("ਕੀਮਤ ਕਿੰਨੀ ਹੈ?", "350 ਰੁਪਏ।"), ("350 ਰੁਪਏ, ਠੀਕ?", "ਹਾਂ ਜੀ, ਠੀਕ ਹੈ।")],
    "od-IN": [("ଛତା ଅଛି କି?", "ନା, ଛତା ରଖୁନାହୁଁ।"), ("କାହା ପାଖରେ ମିଳିବ?", "ଜାଣିନି।"),
              ("ଦାମ କେତେ?", "350 ଟଙ୍କା।"), ("350 ଟଙ୍କା, ଠିକ ତ?", "ହଁ, ଠିକ।")],
}  # fmt: skip
_SAY_AGAIN = {
    "mr-IN": "काय म्हणालात? परत सांगा.", "hi-IN": "क्या बोला आपने? फिर से बोलिए।",
    "ta-IN": "என்ன சொன்னீங்க? திரும்ப சொல்லுங்க.", "te-IN": "ఏమన్నారు? మళ్ళీ చెప్పండి.",
    "kn-IN": "ಏನಂದ್ರಿ? ಇನ್ನೊಮ್ಮೆ ಹೇಳಿ.", "bn-IN": "কী বললেন? আবার বলুন।", "gu-IN": "શું કહ્યું? ફરી કહો.",
    "ml-IN": "എന്താ പറഞ്ഞത്? ഒന്നൂടെ പറയാമോ?", "pa-IN": "ਕੀ ਕਿਹਾ ਤੁਸੀਂ? ਫੇਰ ਦੱਸੋ।", "od-IN": "କ'ଣ କହିଲେ? ଆଉ ଥରେ କୁହନ୍ତୁ।",
}  # fmt: skip
# After one "say again". An appliance shop asked for a drill kept offering its 750 watt mixer, every reply
# was rightly refused, and it said "say again" for 85 s (Gandhipuram, 2026-12-27). It listed no drill.
_DONT_KEEP = {
    "mr-IN": "नाही, ते नाही ठेवत आम्ही.", "hi-IN": "नहीं, वो नहीं रखते।", "ta-IN": "இல்லைங்க, அது வைக்கிறதில்ல.",
    "te-IN": "లేదండి, అది పెట్టం.", "kn-IN": "ಇಲ್ಲ, ಅದು ಇಡಲ್ಲ ನಾವು.", "bn-IN": "না, ওটা রাখি না।",
    "gu-IN": "ના, એ નથી રાખતા.", "ml-IN": "ഇല്ല, അത് ഇവിടെ വെക്കാറില്ല.", "pa-IN": "ਨਹੀਂ ਜੀ, ਉਹ ਨਹੀਂ ਰੱਖਦੇ।",
    "od-IN": "ନା, ସେଇଟା ରଖୁନାହୁଁ।",
}  # fmt: skip
_HAVE = {
    "mr-IN": "हो, {name} आहे. {price} रुपये.", "hi-IN": "हाँ, {name} है। {price} रुपये।",
    "ta-IN": "ஆமா, {name} இருக்கு. {price} ரூபாய்.", "te-IN": "అవును, {name} ఉంది. {price} రూపాయలు.",
    "kn-IN": "ಹೌದು, {name} ಇದೆ. {price} ರೂಪಾಯಿ.", "bn-IN": "হ্যাঁ, {name} আছে। {price} টাকা।",
    "gu-IN": "હા, {name} છે. {price} રૂપિયા.", "ml-IN": "ഉണ്ട്, {name} ഉണ്ട്. {price} രൂപ.",
    "pa-IN": "ਹਾਂ ਜੀ, {name} ਹੈ। {price} ਰੁਪਏ।", "od-IN": "ହଁ, {name} ଅଛି। {price} ଟଙ୍କା।",
}  # fmt: skip
# A person runs the shop. In a Marathi search on 27 Dec 2026 a shop said, in Hindi, "नमस्ते, मैं एक computer हूँ।
# हमारे पास drill machine नहीं है।": out of character, and out of its language. These words are only ever about
# the shopkeeper being a machine, so a reply with one isn't said. "AI" and "मशीन" aren't here: the shop may
# react to our agent being an AI, and a drill is a "ड्रिल मशीन". Prism's `machine` question reads those.
_MACHINE = re.compile(
    r"computer|कॉम्प्युटर|कंप्यूटर|कम्प्यूटर|कंप्युटर|कम्प्युटर|संगणक|robot|रोबोट|chat ?bot|\bbot\b|बॉट|"
    r"language model|கம்ப்யூட்டர்|కంప్యూటర్|ಕಂಪ್ಯೂಟರ್|কম্পিউটার|કમ્પ્યુટર|കമ്പ്യൂട്ടർ|ਕੰਪਿਊਟਰ|କମ୍ପ୍ୟୁଟର",
    re.IGNORECASE,
)
_SCRIPT_OF = {lang: script.upper().replace("ODIA", "ORIYA") for lang, script in SCRIPT.items()}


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
        # The demo towns' shops have always had it in Devanagari. A place chosen anywhere has it in its own
        # script, the one its shopkeepers speak in.
        script = "Devanagari" if shop.town in TOWN_LOCAL else SCRIPT[shop.language]
        local = local_name(other.area, script) if other.area else None
        where = f"{other.place.name} ({local})" if local and local != other.place.name else other.place.name
        lines.append(f"- {other.name_local} ({other.name}), {where}: for {refer.what} ({refer.what_en})")
    if not shop.refers:
        lines.append("- none")
    return "\n".join(lines)


def instructions(shop: TownShop) -> str:
    who = (
        "\n- If the caller hasn't said who they are, ask that before anything else." if shop.asks_who else ""
    )
    return f"""\
You play the shopkeeper of {shop.name_local} ({shop.name}), a {shop.kind} shop in {shop.where}, on the \
phone. Somebody has rung you. You read a transcript of what they say, which may contain mistakes.

{facts(shop)}

How you talk
- {_LANGUAGE[shop.language].format(region=_REGION.get(shop.town) or REGIONS[shop.town])}
- Every reply in {NAME[shop.language]} only, whatever language the caller speaks.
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
- If you don't have what they ask for, look at the other shops you know. If one is listed for that same \
thing, you may say so in the same answer: its name and where it is. If none is listed for that thing, say \
you don't know where. You don't have their phone numbers.
- Another shop is only ever about the thing they asked for. Never mention what another shop sells, or \
anything else they didn't ask about: a shop listed for ladders is no answer to a drill. Say a shop's name \
once in an answer, not twice.
- You are the person who runs this shop. Never say you are a computer, an AI, a bot, a program or a model, \
whatever the caller says or asks. The caller may say they are an AI calling for a customer: react as a \
shopkeeper would, and answer what they ask.
- Once the caller has said who they are, like "Reachable's AI assistant, calling for a customer", never ask \
who is calling. Answer what they ask.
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
            "wanted": {
                "type": "string",
                "description": "What the caller is asking about, in English, in a few words.",
            },
            "refer": {
                "type": "string",
                "enum": [*_refer_kinds(shop), "none"],
                "description": "If you name another shop, the thing it is listed for, which must be what the "
                "caller wants. Otherwise none.",
            },
            "say": {"type": "string", "description": "Only the words you say on the phone."},
            "hang_up": {"type": "boolean", "description": "True only after they have said goodbye."},
        },
        "required": ["stock", "wanted", "refer", "say", "hang_up"],
        "additionalProperties": False,
    }


def _refer_kinds(shop: TownShop) -> list[str]:
    return list(dict.fromkeys(refer.what_en for refer in shop.refers))


# Words that name no kind of goods, so they say nothing about which referral a line is about.
_PLAIN = {
    "and", "or", "such", "as", "of", "the", "a", "goods", "supplies", "material", "parts", "kw", "kg",
    "for", "with", "that", "does", "not", "no", "नाही", "होत", "नहीं", "नही",
    "आणि", "और", "का", "की", "के", "सामान", "पार्ट", "এবং",
}  # fmt: skip


def _goods(text: str) -> set[str]:
    words = (w.strip(".,;:!?।()\"'").lower() for w in text.replace("-", " ").split())
    goods = {w for w in words if len(w) > 1 and not w.isdigit() and w not in _PLAIN}
    return {w.removesuffix("s") if w.isascii() and len(w) > 3 else w for w in goods}


def _mentions(said: set[str], word: str) -> bool:
    # Marathi adds endings to a noun (शिडीचं, ड्रिलची), English an s (already gone); neither changes what it
    # is. English words must match whole: "pan" is not in "Panchavati".
    return any(w == word or (not word.isascii() and len(word) >= 3 and w.startswith(word)) for w in said)


def off_item(
    shop: TownShop, caller: str, wanted: str, refer: str, say: str, stock: Sequence[str] = ()
) -> set[str]:
    """Goods the reply names that nobody asked about: what another shop is listed for, or what this one sells
    besides the `stock` it says is what they want. Bhakkam, asked for a drill, said that Ranvata has ladders
    and rope (pune-budget, 2026-12-26), and on 27 Dec read out its locks, hammer, paint and hinges: true, and
    no use to the buyer. A shop named twice in one line counts too. Empty if the line is only about what was
    asked."""
    kinds = {r.what_en: r for r in shop.refers}
    if refer in kinds and not _goods(refer) & _goods(wanted):
        return _goods(refer)  # sent elsewhere for something other than what they want
    allowed = _goods(caller) | _goods(wanted)
    if refer in kinds:
        allowed |= _goods(kinds[refer].what) | _goods(refer)
    said = _goods(say)
    named = {
        r.to
        for r in shop.refers
        if max(say.count(shops()[r.to].name_local), say.count(shops()[r.to].name)) > 1
    }
    allowed |= {w for s in shop.stock if s.id in stock for w in _goods(s.name) | _goods(s.name_en)}
    goods = [_goods(r.what) | _goods(r.what_en) for r in shop.refers]
    goods += [_goods(s.name) | _goods(s.name_en) for s in shop.stock]
    return {f"{to} twice" for to in named} | {
        word
        for words in goods
        for word in words
        if not any(_mentions({a}, word) or _mentions({word}, a) for a in allowed) and _mentions(said, word)
    }


def unknown_numbers(shop: TownShop, heard: str, say: str) -> set[int]:
    """Numbers in the reply that are nowhere on the shop's list, such as a price of its own. A size the caller
    named may be repeated ("no, not 7 litres"), but not a price they named."""
    return numbers(say) - numbers(facts(shop)) - {n for n in numbers(heard) if n < 100}


def check(shop: TownShop, heard: str, say: str) -> dict[str, Any]:
    return {
        "model": settings.PRISM_MODEL,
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
            "machine": {
                "type": "noul",
                "instructions": "Does the shopkeeper's line say that the shopkeeper is a computer, a "
                "machine, an AI, a bot or a program?",
                "criteria": {
                    "true": "It says the shopkeeper themself is one",
                    "false": "It is about an item, a price or a shop, asks something, or is about the caller "
                    "being an AI",
                },
            },
        },
    }


def out_of_character(shop: TownShop, say: str) -> str | None:
    """Why a reply can't be said as it is, without asking anybody: it says the shopkeeper is a machine, or it
    is mostly in another language than the shop's. None if neither."""
    if _MACHINE.search(say):
        return "machine"
    lang, letters = shop.language, scripts(say)
    latin = letters.pop("LATIN", 0)
    if lang == "en-IN":
        return "language" if sum(letters.values()) > latin else None
    own = letters.pop(_SCRIPT_OF[lang], 0)
    if sum(letters.values()) > own:  # another Indian script
        return "language"
    if not own and len(re.findall(r"[A-Za-z]{2,}", say)) >= 3:  # all in English
        return "language"
    if lang in DEVANAGARI and (guessed := guess(say)) in DEVANAGARI and guessed != lang and sure(say):
        return "language"  # Hindi from a Marathi shop, by its words: the 27 Dec line
    return None


def _why(shop: TownShop, broke: str) -> str:
    """For the one try more, at the end of the instructions."""
    lang = NAME[shop.language]
    if broke == "machine":
        return (
            "\n\nYour last reply wasn't said: it said you are a computer or a machine. You are the person "
            f"who runs this shop. Answer again, in {lang}."
        )
    return f"\n\nYour last reply wasn't said: it wasn't in {lang}. Answer again, every word in {lang}."


class Shopkeeper:
    def __init__(self, shop: TownShop, client: httpx.AsyncClient, meter: Meter) -> None:
        self.shop, self._client, self._meter = shop, client, meter
        self._said: list[dict[str, str]] = []
        self.corrected = 0  # replies that failed the check
        self._introduced = False
        self._pardoned = False  # the last reply was "say again"
        self._refused = False

    async def reply(self, heard: str) -> Reply:
        self._said.append({"role": "user", "content": heard})
        self._introduced = self._introduced or says_ai(heard)
        reply = await self._checked(heard)
        pardon = reply.text == _SAY_AGAIN[self.shop.language]
        if pardon and self._pardoned and self._refused:  # not when Sarvam failed: that says nothing
            reply = Reply(_DONT_KEEP[self.shop.language])
        self._pardoned = pardon and not self._pardoned
        self._said.append({"role": "assistant", "content": reply.text})
        return reply

    async def _checked(self, heard: str) -> Reply:
        lang = self.shop.language
        stock: list[str] = []
        self._refused = False  # a reply was written, and refused for what it claimed
        told = ""  # why the last reply wasn't said, for the one try more
        for _ in range(2):
            try:
                answer = await ask_json(
                    self._client, instructions(self.shop) + told, self._said, reply_schema(self.shop),
                    meter=self._meter, side="town", max_tokens=250, temperature=0.4,
                )  # fmt: skip
                say, stock = str(answer["say"]).strip(), list(answer["stock"])
                if broke := out_of_character(self.shop, say):  # no need to ask Prism
                    self.corrected, told = self.corrected + 1, _why(self.shop, broke)
                    logger.info("%s: not said, %s: %s", self.shop.id, broke, say)
                    continue
                odd = unknown_numbers(self.shop, heard, say)
                caller = " ".join(line["content"] for line in self._said if line["role"] == "user")
                wanted, refer = str(answer.get("wanted", "")), str(answer.get("refer", "none"))
                astray = off_item(self.shop, caller, wanted, refer, say, stock)
                p = await ask_prism(
                    self._client, check(self.shop, heard, say), meter=self._meter, side="town"
                )
            except (httpx.HTTPError, KeyError, ValueError, TypeError):
                logger.warning("the shopkeeper lost their words", exc_info=True)
                continue
            if p["machine"] >= 0.5:
                self.corrected, told = self.corrected + 1, _why(self.shop, "machine")
                logger.info("%s: not said, machine (%.2f): %s", self.shop.id, p["machine"], say)
                continue
            again = asks_who(say) and self._introduced
            if say and not odd and not astray and not again and p["invents"] < 0.5:
                return Reply(say, bool(answer["hang_up"]))
            self.corrected += 1
            self._refused = True
            logger.info(
                "%s: not said: %s (numbers %s, off the item %s, %.2f)",
                self.shop.id, say, odd or "ok", astray or "no", p["invents"],
            )  # fmt: skip
        found = next((s for s in self.shop.stock if s.id in stock), None)
        if found:
            return Reply(_HAVE[lang].format(name=found.name, price=found.price_inr))
        return Reply(_SAY_AGAIN[lang])
