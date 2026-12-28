"""Which language a shopkeeper speaks, and which language our own sentences are in. Offline: Sarvam's language
identification is faked."""

import asyncio
import json

import httpx
import pytest

from reachable.call.language import LanguageRouter
from reachable.langdetect import ShopLanguage, guess, identify, note, sure, tag

# Shopkeeper replies, mostly real turns from fixtures/runs, with the language a person would say they are in.
# On these 32 Sarvam's `/text-lid` was right 31 times (2026-12-26): it called the last Marathi one Hindi.
REPLIES = [
    ("हो, 5 L-चा pressure cooker आहे, ₹1650, 2 pieces शिल्लक आहेत.", "mr-IN"),
    ("हो, बरोबर.", "mr-IN"),
    ("नाही, आमच्याकडे मच्छरदाणी नाहीये. Shinde Traders, फलटण, ST Stand Road-ला मिळेल.", "mr-IN"),
    ("हो, आहे ना. Double bed ची, zip वाली, दोन्ही बाजूंनी उघडते.", "mr-IN"),
    ("चौदाशेची आहे, पण साडेतेराशेला देऊ.", "mr-IN"),
    ("हो, stock मध्ये चार-पाच पीस आहेत. रात्री आठपर्यंत दुकान चालू असतं.", "mr-IN"),
    ("नमस्कार, आमच्याकडे drill machine नाहीये. आम्ही फक्त extension board, LED bulb, table fan आणि दाराची bell "
     "ठेवतो.", "mr-IN"),
    ("Walker होता, पण मागच्या आठवड्यात संपला.", "mr-IN"),
    ("हॅलो? काय?", "mr-IN"),
    ("नाहीये! सकाळपासून नुसते फोन चालू आहेत, ठेवा आता.", "mr-IN"),
    ("Phakta single bedchi aahe.", "mr-IN"),
    ("Ho, aahe na, double bed chi.", "mr-IN"),
    ("हिंदी में बोलिए, मराठी कम समझ आती है।", "hi-IN"),
    ("नहीं, अभी नहीं है। 3 kilowatt वाला है, वो इसमें नहीं लगेगा।", "hi-IN"),
    ("अरे जल्दी बोलो, दुकान में customer खड़े हैं।", "hi-IN"),
    ("हाँ जी, टाइल कटर है। 3100 रुपये का है।", "hi-IN"),
    ("नल और पाइप के लिए जलवाहिका प्लंबिंग, बिबवेवाडी में मिल जाएगा।", "hi-IN"),
    ("हाँ, सही है।", "hi-IN"),
    ("Yes, we have it. Double bed size, 1350 rupees.", "en-IN"),
    ("Sorry, we don't keep mosquito nets. Try Shinde Traders near the ST stand.", "en-IN"),  # left to Sarvam
    ("Who is calling, please?", "en-IN"),
    ("No stock right now, come after two days.", "en-IN"),
    ("ஆமாங்க, 16 இட்லி பாத்திரம் இருக்கு. ₹1150, 4 pieces இருக்கு.", "ta-IN"),
    ("அவங்க number என்கிட்ட இல்லைங்க.", "ta-IN"),
    ("ఉందండి, 750 W-ల mixie 3 jar-లతో ఉంది. దీని ధర ₹3,450.", "te-IN"),
    ("తెలీదండి, వాళ్ళ phone number నా దగ్గర లేదు.", "te-IN"),
    ("ಇಲ್ಲ, ನಮ್ಮಲ್ಲಿ raincoat ಇಲ್ಲ. Malnad Rainwear, Panduranga Road-ನಲ್ಲಿ ಸಿಗಬಹುದು.", "kn-IN"),
    ("ಹೌದು, 650 ರೂಪಾಯಿ ಸರಿ ಇದೆ.", "kn-IN"),
    ("হ্যাঁ, double bed-এর মশারি আছে, ₹1250, 6 piece আছে।", "bn-IN"),
    ("না, phone number জানা নেই।", "bn-IN"),
    ("હા, છે. 6 foot-ની aluminium-ની સીડી ₹2,350 છે. 3 piece છે.", "gu-IN"),
    ("મારી પાસે એમનો phone number નથી.", "gu-IN"),
]  # fmt: skip

# Our agent's lines. The first is the one from Navpaya that was tagged `hi-IN` (notes/HANDOFF.md); the others
# are what 105B and the backup said after a shopkeeper answered in Hindi or Marathi (2026-12-26).
AGENT_LINES = [
    ("ठीक है, समजलं. तुम्हाला दुसरी कोणती दुकान माहिती आहे का?", "mr-IN"),
    ("ठीक है। क्या आपको किसी और दुकान के बारे में पता है जहाँ टाइल कटर मिल सके?", "hi-IN"),
    ("₹3100, बरोबर ना?", "mr-IN"),
    ("₹3100, सही है ना?", "hi-IN"),
    ("ठीक आहे. याची किंमत किती आहे?", "mr-IN"),
    ("कोई बात नहीं। क्या आप किसी और दुकान के बारे में जानते हैं जहाँ यह मिल सकता है?", "hi-IN"),
    ("त्याची किंमत काय आहे?", "mr-IN"),
    ("मी नंतर परत फोन करते.", "mr-IN"),
]


@pytest.mark.parametrize(("text", "lang"), REPLIES)
def test_guess_is_never_wrong(text: str, lang: str) -> None:
    """It may say nothing, but what it says is right."""
    assert guess(text) in (lang, None)


def test_guess_decides_most_by_itself() -> None:
    sure_and_right = [text for text, lang in REPLIES if sure(text) and guess(text) == lang]
    assert len(sure_and_right) >= 28
    assert all(guess(text) == lang for text, lang in REPLIES if sure(text))


def test_what_guess_leaves_open() -> None:
    assert guess("₹1350.") is None
    assert guess("हो, ठीक.") is None or not sure("हो, ठीक.")  # "ठीक" is both
    assert not sure("हॅलो? काय?")  # one word is not enough to switch


@pytest.mark.parametrize(("line", "lang"), AGENT_LINES)
def test_tag_follows_the_words_not_the_shop(line: str, lang: str) -> None:
    assert tag(line, "hi-IN") == lang
    assert tag(line, "mr-IN") == lang


def test_the_router_got_the_navpaya_line_wrong() -> None:
    """What `tag` replaces: the router tags any Devanagari with the language it last heard."""
    router = LanguageRouter("mr-IN")
    router.heard("हाँ जी, टाइल कटर है। 3100 रुपये का है।", "hi-IN")
    assert router.route(AGENT_LINES[0][0]) == "hi-IN"
    assert tag(AGENT_LINES[0][0], router.current) == "mr-IN"


def test_tag_without_words_to_go_by() -> None:
    assert tag("₹3100?", "hi-IN") == "hi-IN"
    assert tag("₹3100?", "ta-IN") == "ta-IN"
    assert tag("OK.", "mr-IN") == "en-IN"
    assert tag("ठीक.", "ta-IN") == "hi-IN"  # Devanagari can't be voiced as Tamil


def test_note() -> None:
    assert note("mr-IN", "mr-IN") == ""
    said = note("hi-IN", "mr-IN")
    assert "speaking Hindi, not Marathi" in said and "in Hindi" in said


def lid(answers: dict[str, str], seen: list[str], delay: float = 0) -> httpx.AsyncClient:
    async def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/text-lid"
        text = json.loads(request.content)["input"]
        seen.append(text)
        await asyncio.sleep(delay)
        return httpx.Response(
            200, json={"request_id": "r", "language_code": answers[text], "script_code": "Deva"}
        )

    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


async def test_identify() -> None:
    seen: list[str] = []
    async with lid({"x": "or-IN", "y": "fr-FR"}, seen) as client:
        assert (await identify(client, "x")).lang == "od-IN"
        assert (await identify(client, "y")).lang is None


async def test_identification_is_counted_by_its_characters() -> None:
    from reachable.usage import Meter

    meter, said = Meter(), "दुकान ठीक"
    async with lid({said: "hi-IN", (said * 200)[:1000]: "hi-IN"}, []) as client:
        await identify(client, said, meter=meter)
        await identify(client, said * 200, meter=meter)  # cut to the 1,000 the endpoint takes
    assert meter.used["agent"]["lid_chars"] == len(said) + 1000
    assert meter.rupees("agent") == pytest.approx((len(said) + 1000) * 0.35 / 1000)


async def test_shop_language_asks_only_when_the_words_dont_decide() -> None:
    seen: list[str] = []
    async with lid(
        {"Sorry, we don't keep mosquito nets. Try Shinde Traders near the ST stand.": "en-IN"}, seen
    ) as c:
        shop = ShopLanguage("mr-IN", c)
        assert shop.heard("हाँ जी, टाइल कटर है। 3100 रुपये का है।") == "hi-IN"
        assert shop.heard("हो, बरोबर.") == "mr-IN"
        assert seen == []
        # Too few English words for `is_english`, so Sarvam is asked, and the reply waits for it.
        assert (
            shop.heard("Sorry, we don't keep mosquito nets. Try Shinde Traders near the ST stand.") == "mr-IN"
        )
        assert await shop.settled() == "en-IN"
        assert len(seen) == 1


async def test_a_slow_answer_doesnt_hold_up_the_reply() -> None:
    seen: list[str] = []
    async with lid({"हॅलो? काय?": "mr-IN"}, seen, delay=1) as client:
        shop = ShopLanguage("hi-IN", client)
        shop.heard("हॅलो? काय?")
        assert await shop.settled(wait=0.05) == "hi-IN"  # it doesn't wait a second
        await asyncio.sleep(1.1)
        assert shop.current == "mr-IN"  # and is in time for the reply after


async def test_a_failed_answer_keeps_the_guess() -> None:
    async def down(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503)

    async with httpx.AsyncClient(transport=httpx.MockTransport(down)) as client:
        shop = ShopLanguage("hi-IN", client)
        shop.heard("नाही आहे")  # two Marathi words: sure, so nobody is asked
        assert shop.current == "mr-IN"
        shop.heard("Phakta single bedchi.")  # one Marathi word: asks, fails, and keeps "mr-IN"
        assert await shop.settled() == "mr-IN"


def test_one_word_doesnt_switch() -> None:
    shop = ShopLanguage("hi-IN")
    shop.heard("हो")
    assert shop.current == "hi-IN"
    shop.heard("ಹೌದು")  # but another script does
    assert shop.current == "kn-IN"
