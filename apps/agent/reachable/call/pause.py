"""Has the shopkeeper finished, or only stopped to think?

Saaras can't say: it ends every line with a full stop, also "Ho aahe pan." ("yes we have it, but"). So the
last word decides, or else Prism. Prism takes about 70 ms, while the reply is being written, so a finished
sentence is answered as fast as before.
"""

import logging

import httpx

from reachable import settings
from reachable.events import Lang
from reachable.sarvam import ask_prism
from reachable.usage import Meter

logger = logging.getLogger("reachable.call")

# How long to wait for the rest after a line that breaks off, from when Saaras calls it over, which is about
# 0.5 s after the last word.
WAIT_SECONDS = 2.0
WORDS_SECONDS = 0.6  # for the words, once Saaras says they stopped
_LIMIT = 0.4
_QUESTION = {
    "type": "noul",
    "instructions": "Do the shopkeeper's last words break off in the middle of a sentence?",
    "criteria": {
        "true": "The last word needs something after it: but, and, or, then, that, of, its price is, I, you, "
        "at the shop of",
        "false": "The words are a full reply. Short ones are full too: yes, no, hello, a price, a place, we "
        "have it",
    },
}


# Nobody ends a sentence with these. In both scripts, because Saaras often writes in Latin letters. Words that
# can also end one are left out: "की" in Marathi ("आहे की", of course we have it), "तो" in Hindi, "કે" in
# Gujarati.
_GO_ON: dict[Lang, str] = {
    "mr-IN": "पण परंतु आणि किंवा म्हणजे कारण तर pan parantu aani ani kinva mhanje karan tar",
    "hi-IN": "लेकिन मगर और क्योंकि अगर मतलब यानी कि lekin magar aur kyunki agar matlab yaani ki",
    "bn-IN": "কিন্তু এবং কারণ যদি মানে kintu ebong karon jodi mane",
    "gu-IN": "પણ અને કારણ એટલે જો pan ane karan etle",
    "ta-IN": "ஆனா ஆனால் ஏன்னா அல்லது aana aanaa aanal aanaal",
    "te-IN": "కానీ కాని అయితే మరియు ఎందుకంటే kaani kani kaanee ayithe ayite",
    "kn-IN": "ಆದರೆ ಆದ್ರೆ ಮತ್ತು ಅಥವಾ ಯಾಕಂದ್ರೆ aadare adare aadre adre mattu",
    "ml-IN": "പക്ഷേ പക്ഷെ എന്നാൽ കാരണം അല്ലെങ്കിൽ pakshe ennal karanam",
    "pa-IN": "ਪਰ ਲੇਕਿਨ ਅਤੇ ਕਿਉਂਕਿ ਜੇ ਮਤਲਬ par lekin ate kyunki matlab",
    "od-IN": "କିନ୍ତୁ ଏବଂ କାରଣ ଯଦି ମାନେ kintu ebang karana jadi",
    "en-IN": "but and or because if",
}


def goes_on(said: str, lang: Lang) -> bool:
    """Whether the last word is one that needs more after it. "आणि?" is a question, so it doesn't count."""
    words = said.lower().strip().rstrip(".।!,… ").split()
    return bool(words) and words[-1] in _GO_ON.get(lang, "").split()


async def breaks_off(
    asked: str, said: str, lang: Lang, client: httpx.AsyncClient, meter: Meter | None
) -> bool:
    """On 23 lines cut in the middle, in 8 languages, this found 17: the list alone 10, Prism alone 15. Of 116
    finished ones it took 2 for cut, both short lines made for the test, and none of the 92 from saved runs
    (2026-12-26). The limit was chosen on the same lines, and the list was written after reading them.

    Prism alone isn't enough: it gave "yes, right, but" 0.94 after one question and 0.15 after another.
    Without the question it does worse. It is asked alone, because next to other questions its score changes,
    once from 0.1 to 0.85.

    No answer counts as finished, so a Prism that is down can't keep the agent silent."""
    if goes_on(said, lang):
        logger.info("they aren't finished: the last word needs more")
        return True
    state = (
        "A phone call in an Indian language, sometimes written in Latin letters. The line is written down "
        f"without punctuation at its end.\n\nCaller: {asked}\nShopkeeper: {said.strip().rstrip('.।! ')}"
    )
    body = {"model": settings.PRISM_MODEL, "state": state, "questions": {"cut": _QUESTION}}
    try:
        p = (await ask_prism(client, body, meter=meter, timeout=0.8))["cut"]
    except (httpx.HTTPError, KeyError, ValueError) as error:
        logger.info("couldn't ask whether they had finished: %r", error)
        return False
    if p >= _LIMIT:
        logger.info("they aren't finished (%.2f)", p)
    return p >= _LIMIT
