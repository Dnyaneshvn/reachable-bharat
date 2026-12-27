"""The language of the calls in a place, from its state. Only those in docs/LANGUAGES.md: a state whose
language we don't call in gets Hindi, and the response says so."""

from typing import TypedDict

from reachable.spoken import Spoken

_STATES: dict[str, Spoken] = {
    "Maharashtra": "mr-IN",
    "Tamil Nadu": "ta-IN",
    "Telangana": "te-IN",
    "Andhra Pradesh": "te-IN",
    "Karnataka": "kn-IN",
    "West Bengal": "bn-IN",
    "Gujarat": "gu-IN",
    "Kerala": "ml-IN",
    "Lakshadweep": "ml-IN",
    "Punjab": "pa-IN",
    "Odisha": "od-IN",
    **dict.fromkeys(
        ("Uttar Pradesh", "Bihar", "Madhya Pradesh", "Rajasthan", "Haryana", "Delhi",
         "National Capital Territory of Delhi", "Chandigarh", "Himachal Pradesh", "Uttarakhand", "Jharkhand",
         "Chhattisgarh"),
        "hi-IN",
    ),
}  # fmt: skip
# What is spoken there instead, where the contract has a code for it. Only for the screen to name it. Empty
# since Malayalam, Punjabi and Odia were added (backend-13); kept for the next language that isn't.
_UNTRIED: dict[str, str] = {}


class Language(TypedDict, total=False):
    lang: Spoken
    state: str
    fallback: bool
    state_lang: str


def of_state(state: str) -> Language:
    lang = _STATES.get(state)
    if lang:
        return {"lang": lang, "state": state, "fallback": False}
    fallback: Language = {"lang": "hi-IN", "state": state, "fallback": True}
    if state in _UNTRIED:
        fallback["state_lang"] = _UNTRIED[state]
    return fallback
