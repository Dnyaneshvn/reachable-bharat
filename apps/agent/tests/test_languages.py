"""Every language a visitor can pick: nothing we say is missing, and numbers survive it. No network."""

import json
import re

import httpx
import pytest

from reachable.api.app import _WHAT_ITEM
from reachable.brief import demo
from reachable.bulbul import make_tts
from reachable.call import prompt
from reachable.call.language import SCRIPT_LANGUAGE, LanguageRouter, scripts, split_sentences
from reachable.call.numbers import DIGIT_WORDS, NumberMask, speakable
from reachable.call.rupees import in_words
from reachable.demo_town.mind import instructions
from reachable.demo_town.town import find, shops
from reachable.search import loop, words
from reachable.search.plan import _keys, arrange, directory, fits, local_name_ok, name_item, plan
from reachable.search.words import Finding, plain_summary, proposal
from reachable.spoken import NAME, SCRIPT, SPOKEN, letters, speaker
from reachable.usage import Meter

GUESTS = [lang for lang in SPOKEN if lang not in ("mr-IN", "hi-IN", "en-IN")]
every = pytest.mark.parametrize("lang", SPOKEN)
guest = pytest.mark.parametrize("lang", GUESTS)


def in_its_script(text: str, lang: str) -> bool:
    return scripts(text).most_common(1)[0][0] == letters(lang)


@every
def test_nothing_we_say_is_missing(lang: str) -> None:
    item = demo(lang).item
    said = [prompt.disclosure(lang), prompt.ask(lang, item), prompt.still_there(lang), prompt.thanks(lang),
            proposal(lang, town="Baramati", km=25.2, new=2, called=3, silent=1), _WHAT_ITEM[lang],
            *loop._NEEDED_BY[lang].values(), *demo(lang).must_have]  # fmt: skip
    for text in said:
        assert in_its_script(text, lang), text
    assert "AI" in said[0]  # AGENTS.md, rule 4
    assert item in said[1]
    assert NAME[lang] in prompt.instructions(demo(lang))
    # Each is said in one go, and in this language.
    for text in said[:4]:
        assert LanguageRouter(lang).route(text) == lang


async def test_the_plugin_takes_every_voice(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SARVAM_API_KEY", "none")
    voices = {(speaker(lang), lang) for lang in SPOKEN} | {(s.voice, s.language) for s in shops().values()}
    for voice, lang in voices:
        await make_tts(voice, lang, speech_sample_rate=16000).aclose()


@every
def test_the_plain_summary(lang: str) -> None:
    shop = ("Shinde Traders", "शिंदे ट्रेडर्स", "ST Stand Road", 0.9)
    has = plain_summary(lang, [Finding(*shop, "has it", 1350)], declined=False)
    assert "1,350" in has and "0.9" in has
    silent = plain_summary(lang, [Finding(*shop, "never answered")], declined=False)
    no = plain_summary(lang, [Finding(*shop, "doesn't have it")], declined=False)
    assert silent != no
    # A name in a script the buyer can't read is given in English letters.
    assert ("शिंदे" in has) == (SCRIPT[lang] == "Devanagari")
    assert words._SUMMARY[lang].keys() == words._SUMMARY["en-IN"].keys()
    assert words._PROPOSAL[lang].keys() == words._PROPOSAL["en-IN"].keys()


@every
def test_a_number_said_in_words_is_masked(lang: str) -> None:
    for n in range(2):  # the first way to say each digit, and the last
        said = [DIGIT_WORDS[lang][int(d)].split()[-n] for d in "9823045678"]
        masked = NumberMask()(f"{' '.join(said[:5])}, {' '.join(said[5:])}")
        assert masked == "+91 98••• ••678", said
    assert NumberMask()(demo(lang).item) == demo(lang).item


@pytest.mark.parametrize("digits", ["৯৮২৩০৪৫৬৭৮", "૯૮૨૩૦૪૫૬૭૮", "௯௮௨௩௦௪௫௬௭௮", "౯౮౨౩౦౪౫౬౭౮", "೯೮೨೩೦೪೫೬೭೮"])
def test_a_number_in_other_digits_is_masked(digits: str) -> None:
    assert NumberMask()(digits) == "+91 98••• ••678"


@pytest.mark.parametrize(
    "price", ["12500 ரூபாய்", "12500 రూపాయలు", "12500 ರೂಪಾಯಿ", "12500 টাকা", "12500 રૂપિયા", "₹12500"]
)
def test_a_price_is_not_masked(price: str) -> None:
    assert NumberMask()(price) == price


@pytest.mark.parametrize(
    ("n", "said"),
    [
        (7, "ಏಳು"), (19, "ಹತ್ತೊಂಬತ್ತು"), (45, "ನಲವತ್ತೈದು"), (350, "ಮುನ್ನೂರ ಐವತ್ತು"), (620, "ಆರುನೂರ ಇಪ್ಪತ್ತು"),
        (900, "ಒಂಬೈನೂರು"), (1000, "ಸಾವಿರ"), (1350, "ಸಾವಿರದ ಮುನ್ನೂರ ಐವತ್ತು"), (2400, "ಎರಡು ಸಾವಿರದ ನಾನ್ನೂರು"),
    ],
)  # fmt: skip
def test_kannada_numbers(n: int, said: str) -> None:
    assert in_words(n, "kn-IN") == said


def test_kannada_prices_are_read_in_words() -> None:
    assert speakable("₹1,350, ಸರಿನಾ?", "kn-IN") == "ಸಾವಿರದ ಮುನ್ನೂರ ಐವತ್ತು ರೂಪಾಯಿ, ಸರಿನಾ?"
    assert speakable("650 ರೂಪಾಯಿ.", "kn-IN") == "ಆರುನೂರ ಐವತ್ತು ರೂಪಾಯಿ."
    assert not re.search(r"\d", speakable("5 ಲೀಟರ್, 12000 ರೂಪಾಯಿ", "kn-IN"))
    assert speakable("1.5 ಲೀಟರ್", "kn-IN") == "1.5 ಲೀಟರ್"


def test_a_label_does_not_beat_the_letters() -> None:
    """As Saaras labelled them on 2026-12-26."""
    router = LanguageRouter("ta-IN")
    assert router.heard("₹350.", "ml-IN") == "ta-IN"
    assert router.heard("₹350 sariya?", "en-IN") == "ta-IN"
    assert router.heard("ஆமா இருக்கு", "ml-IN") == "ta-IN"
    assert LanguageRouter("mr-IN").heard("₹250.", "gu-IN") == "mr-IN"
    assert LanguageRouter("en-IN").heard("₹1350", "en-IN") == "en-IN"
    # And a real change of language is still one.
    assert router.heard("हाँ जी, है हमारे पास", "hi-IN") == "hi-IN"
    assert router.current == router.route("ठीक है") == "hi-IN"


@guest
def test_initials_do_not_end_a_sentence(lang: str) -> None:
    st = {"ta-IN": "எஸ். டி.", "te-IN": "ఎస్. టి.", "kn-IN": "ಎಸ್. ಟಿ.", "bn-IN": "এস. টি.", "gu-IN": "એસ. ટી.",
          "ml-IN": "എസ്. ടി.", "pa-IN": "ਐਸ. ਟੀ.", "od-IN": "ଏସ. ଟି."}  # fmt: skip
    said = f"{st[lang]} {demo(lang).item}. "
    assert split_sentences(said)[0] == [said.strip()]


# Malayalam, Punjabi and Odia have no shops in the demo towns: only round a place in their states.
@pytest.mark.parametrize("lang", [lang for lang in GUESTS if lang not in ("ml-IN", "pa-IN", "od-IN")])
def test_shops_of_a_language_are_rung_only_for_it(lang: str) -> None:
    speaking = [s for s in shops().values() if s.language == lang and s.town == "Phaltan"]
    assert len(speaking) == 2
    first = next(s for s in speaking if s.listed)
    assert not {s.id for s in speaking} & {s.id for s in directory("mr-IN")}
    even = {shop: 0.9 for shop in shops()}
    assert arrange(even, lang)[0] == first.id  # it comes before nearer ones
    assert arrange({**even, first.id: 0.1}, lang)[0] != first.id  # unless it surely doesn't sell the item
    assert first.id not in arrange(even)
    for shop in speaking:
        assert find(shop.name) == find("", shop.name_local) == shop
        assert in_its_script(shop.name_local + "".join(s.name for s in shop.stock), lang)
        assert NAME[lang] in instructions(shop)
    assert _keys(lang)[lang] == "item_local" and SCRIPT_LANGUAGE[letters(lang)] == lang


async def test_an_item_typed_in_another_script_is_named_again() -> None:
    asked = []

    def sarvam(request: httpx.Request) -> httpx.Response:
        asked.append(request)
        call = {"function": {"name": "answer", "arguments": json.dumps({"item": names.pop()})}}
        return httpx.Response(200, json={"choices": [{"message": {"tool_calls": [call]}}], "usage": usage})

    usage = {"prompt_tokens": 100, "completion_tokens": 10}
    names = ["मच्छरदाणी", "கொசுவலை"]
    async with httpx.AsyncClient(transport=httpx.MockTransport(sarvam)) as client:
        assert await name_item("मच्छरदाणी", "ta-IN", client, Meter()) == "கொசுவலை"
        assert await name_item("मच्छरदाणी", "ta-IN", client, Meter()) == "मच्छरदाणी"  # it didn't help
        assert len(asked) == 2
        for item, lang in (("mosquito net", "ta-IN"), ("मच्छरदाणी", "hi-IN"), ("5 L கொசுவலை", "ta-IN")):
            assert fits(item, lang) and await name_item(item, lang, client, Meter()) == item
        assert len(asked) == 2


def planner(
    local_names: list[str],
    spelt: str | None,
    mayura: str | None,
    asked: list[str],
    english: str = "750 watt mixer",
) -> httpx.MockTransport:
    """105B answers with these `item_local`s in turn; transliteration with `spelt` and Mayura with
    `mayura`, or an error if None. `asked` gets which of the two were asked, in order."""
    left = iter(local_names)

    def sarvam(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        if "systemone" in request.url.path:
            nouls = {shop: {"noul": 0.9} for shop in body["questions"]}
            return httpx.Response(200, json={"answers": nouls, "usage": {"input_tokens": 100}})
        if request.url.path.endswith("/transliterate"):
            asked.append("transliterate")
            assert body["source_language_code"] == "en-IN" and body["input"] == english
            return httpx.Response(200, json={"transliterated_text": spelt}) if spelt else httpx.Response(500)
        if request.url.path.endswith("/translate"):
            asked.append(f"mayura {body['mode']}")
            return httpx.Response(200, json={"translated_text": mayura}) if mayura else httpx.Response(500)
        planned = {"is_item": True, "item_mr": "मिक्सर", "item_hi": "मिक्सी", "item_en": english,
                   "item_local": next(left), "must_have": [], "max_price_inr": 0}  # fmt: skip
        call = {"function": {"name": "answer", "arguments": json.dumps(planned)}}
        usage = {"prompt_tokens": 100, "completion_tokens": 10}
        return httpx.Response(200, json={"choices": [{"message": {"tool_calls": [call]}}], "usage": usage})

    return httpx.MockTransport(sarvam)


MIXED = ["वॉటల", "वॉటల"]


@pytest.mark.parametrize(
    ("answers", "spelt", "mayura", "item", "asked"),
    [(["750 वॉటల మిక్సీ", "750 వాట్ల మిక్సీ"], None, None, "750 వాట్ల మిక్సీ", []),
     (MIXED, "750 వాట్ మిక్సర్", "750 వాట్ మిక్సీ", "750 వాట్ మిక్సర్", ["transliterate"]),
     (MIXED, None, "750 వాట్ మిక్సీ", "750 వాట్ మిక్సీ", ["transliterate", "mayura formal"]),
     (MIXED, "750 watt mixer", "750 వాట్ మిక్సీ", "750 వాట్ మిక్సీ", ["transliterate", "mayura formal"]),
     (["वॉటల", "750 watt mixer"], "750 watt mixer", "750 watt mixer", "750 watt mixer",
      ["transliterate", "mayura formal"]),
     (MIXED, None, None, "750 watt mixer", ["transliterate", "mayura formal"])],
)  # fmt: skip
async def test_an_item_in_two_scripts_is_spelt_then_translated_then_english(
    answers: list[str], spelt: str | None, mayura: str | None, item: str, asked: list[str]
) -> None:
    seen: list[str] = []
    async with httpx.AsyncClient(transport=planner(answers, spelt, mayura, seen)) as client:
        order = await plan(
            "మిక్సీ", client, Meter(), buyer_lang="te-IN", call_lang="te-IN", max_price_inr=None,
            needed_by=None, max_distance_km=5,
        )  # fmt: skip
    assert (order.brief.item, seen) == (item, asked)
    assert order.brief.also_called == ["मिक्सर", "मिक्सी", "750 watt mixer"]
    assert order.shops[0] == "sravanthi-appliances"


async def test_an_odia_name_in_english_is_asked_for_again_then_spelt(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """As in the Odia search of 2026-12-27, where the English name went into the call."""
    english, seen = "5 litre pressure cooker", []
    mock = planner([english, english], None, "ପାଞ୍ଚ ଲିଟର ପ୍ରେସର କୁକର", seen, english)
    async with httpx.AsyncClient(transport=mock) as client:
        order = await plan(
            "ପାଞ୍ଚ ଲିଟର ପ୍ରେସର କୁକର", client, Meter(), buyer_lang="od-IN", call_lang="od-IN", max_price_inr=None,
            needed_by=None, max_distance_km=5,
        )  # fmt: skip
    assert order.brief.item == "ପାଞ୍ଚ ଲିଟର ପ୍ରେସର କୁକର" and seen == ["transliterate", "mayura formal"]
    refused = [r.getMessage() for r in caplog.records if "refused" in r.getMessage()]
    assert refused == [f"item name refused in od-IN, attempt {n}: '5 litre pressure cooker'" for n in (1, 2)]
    # Marathi and Hindi names may be English alone, as before; and a name with its own letters is fine.
    for name, lang in (
        ("LED bulb", "mr-IN"),
        ("LED bulb", "hi-IN"),
        ("LED bulb", "en-IN"),
        ("5 L ଲିଟର", "od-IN"),
    ):
        assert local_name_ok(name, lang)
    assert not local_name_ok("LED bulb", "ta-IN") and not local_name_ok("5 L", "od-IN")


async def test_shops_are_not_told_the_budget() -> None:
    names = iter(
        [("3000 रुपयांपर्यंत ड्रिल मशीन", "drill machine up to 3000 rupees"), ("ड्रिल मशीन", "drill machine")]
    )
    likely = {"dongarmatha-hardware": 0.98, "bhakkam-hardware": 0.97, "prakashvat-electric": 0.11}

    def sarvam(request: httpx.Request) -> httpx.Response:
        if "systemone" in request.url.path:
            nouls = {
                shop: {"noul": likely.get(shop, 0.05)} for shop in json.loads(request.content)["questions"]
            }
            return httpx.Response(200, json={"answers": nouls, "usage": {"input_tokens": 100}})
        item, item_en = next(names)
        planned = {"is_item": True, "item_mr": item, "item_hi": item, "item_en": item_en, "must_have": [],
                   "max_price_inr": 3000}  # fmt: skip
        call = {"function": {"name": "answer", "arguments": json.dumps(planned)}}
        usage = {"prompt_tokens": 100, "completion_tokens": 10}
        return httpx.Response(200, json={"choices": [{"message": {"tool_calls": [call]}}], "usage": usage})

    async with httpx.AsyncClient(transport=httpx.MockTransport(sarvam)) as client:
        order = await plan(
            "ड्रिल मशीन हवी आहे, 3000 रुपयांपर्यंत", client, Meter(), buyer_lang="mr-IN", call_lang="mr-IN",
            max_price_inr=None, needed_by=None, max_distance_km=5, town="Pune",
        )  # fmt: skip
    assert (order.brief.item, order.brief.item_en, order.brief.budget_inr) == (
        "ड्रिल मशीन",
        "drill machine",
        3000,
    )
    assert order.shops[0] == "bhakkam-hardware" and "prakashvat-electric" in order.unlikely
    assert not {"bhakkam-hardware", "dongarmatha-hardware"} & {*order.unlikely}


@pytest.mark.parametrize(
    ("lang", "reply", "label"),
    [("ml-IN", "ഇല്ല, ഇവിടെ അത് ഇല്ല.", "ta-IN"), ("pa-IN", "ਹਾਂ ਜੀ, ਸਾਡੇ ਕੋਲ ਹੈ।", "hi-IN"),
     ("od-IN", "ହଁ, ଆମ ପାଖରେ ଅଛି।", "or-IN")],
)  # fmt: skip
def test_a_reply_in_a_new_language_is_recognised(lang: str, reply: str, label: str) -> None:
    """By its letters, whatever Saaras labels it, and Odia's `or-IN` is ours `od-IN`."""
    from reachable.langdetect import guess

    assert guess(reply) == lang
    assert LanguageRouter("hi-IN").heard(reply, label) == lang
    assert LanguageRouter("hi-IN").route(prompt.disclosure(lang)) == lang
