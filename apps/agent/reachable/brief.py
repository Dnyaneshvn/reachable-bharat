"""What the buyer wants."""

from typing import Literal

from pydantic import BaseModel, ConfigDict

from reachable.events import Lang
from reachable.spoken import Spoken

NeededBy = Literal["today", "tomorrow", "week"]


class Brief(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    lang: Lang = "mr-IN"
    item: str
    item_en: str | None = None
    also_called: list[str] = []  # the item in other languages, for when the shopkeeper switches
    must_have: list[str] = []
    budget_inr: int | None = None
    needed_by: NeededBy | None = None


# What `/try` asks for if the visitor names nothing: the item, and what it must have.
_DEMO: dict[Spoken, tuple[str, str]] = {
    "mr-IN": ("डबल बेडची मच्छरदाणी", "चेनवाली, उघडता येणारी"),
    "hi-IN": ("डबल बेड की मच्छरदानी", "चेन वाली, खुलने वाली"),
    "en-IN": ("double-bed mosquito net", "with a zip, so that it opens"),
    "ta-IN": ("டபுள் பெட் கொசுவலை", "ஜிப் வச்சது, திறக்கக்கூடியது"),
    "te-IN": ("డబుల్ బెడ్ దోమతెర", "జిప్ ఉన్నది, తెరవగలిగేది"),
    "kn-IN": ("ಡಬಲ್ ಬೆಡ್ ಸೊಳ್ಳೆ ಪರದೆ", "ಜಿಪ್ ಇರೋದು, ತೆಗೆಯೋಕೆ ಆಗೋದು"),
    "bn-IN": ("ডবল বেডের মশারি", "চেন দেওয়া, খোলা যায়"),
    "gu-IN": ("ડબલ બેડની મચ્છરદાની", "ચેનવાળી, ખૂલે એવી"),
    "ml-IN": ("ഡബിൾ ബെഡ് കൊതുകുവല", "സിപ്പ് ഉള്ളത്, തുറക്കാവുന്നത്"),
    "pa-IN": ("ਡਬਲ ਬੈੱਡ ਦੀ ਮੱਛਰਦਾਨੀ", "ਚੇਨ ਵਾਲੀ, ਖੁੱਲ੍ਹਣ ਵਾਲੀ"),
    "od-IN": ("ଡବଲ ବେଡ ମଶାରି", "ଚେନ ଥିବା, ଖୋଲି ହେଉଥିବା"),
}


def demo(lang: Lang) -> Brief:
    item, must_have = _DEMO.get(lang, _DEMO["hi-IN"])
    return Brief(
        lang=lang, item=item, item_en="Double-bed mosquito net", must_have=[must_have], budget_inr=1500
    )


DEMO = demo("mr-IN")
