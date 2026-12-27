"""The languages the agent's own lines are written in, and that a visitor can pick.

Each has been through a real call (docs/LANGUAGES.md). Malayalam, Punjabi and Odia came last (backend-13).
Odia is `od-IN` here and at most of Sarvam; realtime Saaras and Dictate say `or-IN`, browsers and
OpenStreetMap `or`. Those are converted where they come in and go out.
"""

from typing import Literal, get_args

from reachable import settings

Spoken = Literal[
    "mr-IN", "hi-IN", "en-IN", "ta-IN", "te-IN", "kn-IN", "bn-IN", "gu-IN", "ml-IN", "pa-IN", "od-IN"
]  # fmt: skip
SPOKEN: tuple[Spoken, ...] = get_args(Spoken)

NAME: dict[str, str] = {
    "mr-IN": "Marathi", "hi-IN": "Hindi", "en-IN": "English", "ta-IN": "Tamil", "te-IN": "Telugu",
    "kn-IN": "Kannada", "bn-IN": "Bengali", "gu-IN": "Gujarati", "ml-IN": "Malayalam", "pa-IN": "Punjabi",
    "od-IN": "Odia",
}  # fmt: skip
SCRIPT: dict[str, str] = {
    "mr-IN": "Devanagari", "hi-IN": "Devanagari", "en-IN": "Latin", "ta-IN": "Tamil", "te-IN": "Telugu",
    "kn-IN": "Kannada", "bn-IN": "Bengali", "gu-IN": "Gujarati", "ml-IN": "Malayalam", "pa-IN": "Gurmukhi",
    "od-IN": "Odia",
}  # fmt: skip

# Bulbul personas made for the language. The Hindi one speaks these too, and Saaras understood both, so this
# rests on what Sarvam says they are for. Nobody has compared them by ear.
_SPEAKER = {
    "ta-IN": "thenmozhi_ta_customer", "te-IN": "bindu_te_customer", "kn-IN": "spoorthi_kn_customer",
    "bn-IN": "roopa_bn_conversational", "gu-IN": "pooja_gu_customer",
}  # fmt: skip


def speaker(opening: str) -> str:
    """The agent's voice. One for the whole call, whatever language it moves to: people don't change voice."""
    return _SPEAKER.get(opening, settings.TTS_SPEAKER)


def letters(lang: str) -> str:
    """The script as Unicode names its letters, as `call.language.scripts` counts them. Unicode says ORIYA."""
    return "ORIYA" if lang == "od-IN" else SCRIPT[lang].upper()


def written_in(lang: str) -> str:
    """For telling a model what to write: "Tamil in Tamil script"."""
    return "Indian English" if lang == "en-IN" else f"{NAME[lang]} in {SCRIPT[lang]} script"
