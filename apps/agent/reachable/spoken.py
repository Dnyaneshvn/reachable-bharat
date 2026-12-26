"""The languages the agent's own lines are written in, and that a visitor can pick.

Each has been through a real call (docs/LANGUAGES.md). Saaras understands more of them, and the agent follows
a shopkeeper into those, but nobody has tried it: don't offer one before it is in that file.
"""

from typing import Literal, get_args

from reachable import settings

Spoken = Literal["mr-IN", "hi-IN", "en-IN", "ta-IN", "te-IN", "kn-IN", "bn-IN", "gu-IN"]
SPOKEN: tuple[Spoken, ...] = get_args(Spoken)

NAME: dict[str, str] = {
    "mr-IN": "Marathi", "hi-IN": "Hindi", "en-IN": "English", "ta-IN": "Tamil", "te-IN": "Telugu",
    "kn-IN": "Kannada", "bn-IN": "Bengali", "gu-IN": "Gujarati",
}  # fmt: skip
SCRIPT: dict[str, str] = {
    "mr-IN": "Devanagari", "hi-IN": "Devanagari", "en-IN": "Latin", "ta-IN": "Tamil", "te-IN": "Telugu",
    "kn-IN": "Kannada", "bn-IN": "Bengali", "gu-IN": "Gujarati",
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


def written_in(lang: str) -> str:
    """For telling a model what to write: "Tamil in Tamil script"."""
    return "Indian English" if lang == "en-IN" else f"{NAME[lang]} in {SCRIPT[lang]} script"
