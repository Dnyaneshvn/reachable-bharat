"""Bulbul through LiveKit's plugin, for the agent and for the simulated shopkeepers."""

from typing import Any

from livekit.plugins import sarvam
from livekit.plugins.sarvam.tts import MODEL_SPEAKER_COMPATIBILITY

from reachable import settings


def make_tts(speaker: str, lang: str, **options: Any) -> sarvam.TTS:  # noqa: ANN401
    """The plugin refuses a voice that isn't on its own list, and 1.9.7 doesn't have the Tamil, Telugu and
    Kannada ones of December 2026: a call ended before it began. The API takes them (2026-12-26)."""
    known = MODEL_SPEAKER_COMPATIBILITY[settings.TTS_MODEL]["all"]
    if speaker not in known:
        known.append(speaker)
    return sarvam.TTS(
        model=settings.TTS_MODEL, speaker=speaker, target_language_code=lang,
        output_audio_codec="linear16", api_key=settings.sarvam_key(), **options,
    )  # fmt: skip
