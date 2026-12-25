from collections.abc import AsyncIterator

import pytest

from reachable.call.language import LanguageRouter, split_sentences, whole_sentences


def heard(*turns: tuple[str, str]) -> LanguageRouter:
    router = LanguageRouter("mr-IN")
    for text, detected in turns:
        router.heard(text, detected)
    return router


def test_opens_in_marathi_before_anyone_speaks() -> None:
    assert LanguageRouter("mr-IN").route("नमस्कार, मी AI असिस्टंट बोलतेय.") == "mr-IN"


def test_devanagari_follows_what_was_heard() -> None:
    router = heard(("हिंदी में बोलिए", "hi-IN"))
    assert router.route("डबल बेड की मच्छरदानी है?") == "hi-IN"
    router.heard("मराठीत बोला ना", "mr-IN")
    assert router.route("डबल बेडची मच्छरदाणी आहे का?") == "mr-IN"


@pytest.mark.parametrize("detected", ["mr-IN", "hi-IN"])
def test_latin_only_is_english_whatever_was_heard(detected: str) -> None:
    assert heard(("हो आहे ना", detected)).route("Okay, thank you.") == "en-IN"


@pytest.mark.parametrize("sentence", ["Double bed ची net आहे का?", "Stock मध्ये आहे, right?", "OK, बरं."])
def test_mixed_sentence_is_the_indian_language(sentence: str) -> None:
    assert heard(("हो आहे ना", "mr-IN")).route(sentence) == "mr-IN"


def test_devanagari_after_english_keeps_the_last_devanagari_language() -> None:
    router = heard(("जल्दी बोलो भाई", "hi-IN"), ("yes we have it", "en-IN"))
    assert router.current == "en-IN"
    assert router.route("ठीक है।") == "hi-IN"


def test_other_scripts() -> None:
    assert LanguageRouter("mr-IN").route("கொசு வலை இருக்கிறதா?") == "ta-IN"


def test_one_short_word_does_not_change_the_language() -> None:
    assert heard(("हिंदी में बोलिए", "hi-IN"), ("हो", "mr-IN")).current == "hi-IN"


@pytest.mark.parametrize(
    "text", ["Phakta single bedchi aahe.", "Nahi.", "Hello, bola.", "Thik hai. Thank you.", "Ho barobar."]
)
def test_romanised_marathi_is_not_english(text: str) -> None:
    router = LanguageRouter("mr-IN")
    assert router.heard(text, "en-IN") == "mr-IN"
    assert router.current == "mr-IN"


@pytest.mark.parametrize("text", ["Yes, we have it.", "Can you speak in English?", "No, only single bed."])
def test_real_english_is(text: str) -> None:
    router = LanguageRouter("mr-IN")
    assert router.heard(text, "en-IN") == "en-IN"
    assert router.current == "en-IN"


def test_numbers_and_unknown_languages() -> None:
    router = heard(("हो आहे ना", "mr-IN"), ("...", "xx-XX"), ("...", None))
    assert router.route("1350?") == "mr-IN"


@pytest.mark.parametrize(
    ("text", "expected", "rest"),
    [
        ("हो. आहे का? बघा", ["हो.", "आहे का?"], " बघा"),
        ("ठीक है। शुक्रिया।", ["ठीक है।"], " शुक्रिया।"),
        ("एस.टी. स्टँडजवळ शिंदे ट्रेडर्स. बरं ", ["एस.टी. स्टँडजवळ शिंदे ट्रेडर्स."], " बरं "),
        ("रु. 500 ला. ", ["रु. 500 ला."], " "),
        ("1.5 मीटर", [], "1.5 मीटर"),
    ],
)
def test_sentence_ends(text: str, expected: list[str], rest: str) -> None:
    assert split_sentences(text) == (expected, rest)


async def test_streamed_tokens_come_out_as_whole_sentences() -> None:
    async def tokens() -> AsyncIterator[str]:
        for token in ["बरं", ". ", "कि", "ंमत कि", "ती आहे", "?", " Thank", " you"]:
            yield token

    assert [s async for s in whole_sentences(tokens())] == ["बरं.", "किंमत किती आहे?", "Thank you"]
