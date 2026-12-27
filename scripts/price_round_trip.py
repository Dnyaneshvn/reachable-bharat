"""Bulbul says a price the way the agent does, and Saaras writes down what it heard.

    uv run --project apps/agent scripts/price_round_trip.py ml-IN pa-IN od-IN

For each language, 3 prices (₹1,350, ₹2,650, ₹4,200) in the agent's "₹{n}, is that right?" line, put into
words by `call/rupees.py`, spoken in the agent's voice. About ₹0.3 a language. Nothing is kept.
"""

import argparse
import io
import re
import wave

import httpx
from reachable import settings
from reachable.call.numbers import speakable
from reachable.call.rupees import _SAY_BACK
from reachable.spoken import speaker

PRICES = (1350, 2650, 4200)
RATE = 16_000
PER_TTS_CHAR, PER_STT_SECOND = 2 / 1000, 30 / 3600  # list prices, ₹


def say(client: httpx.Client, text: str, lang: str, voice: str) -> bytes:
    body = {"model": settings.TTS_MODEL, "text": text, "language_code": lang, "speaker": voice,
            "output_audio_codec": "linear16", "speech_sample_rate": RATE}  # fmt: skip
    with client.stream("POST", "/text-to-speech/stream", json=body) as response:
        if response.is_error:
            response.read()
            raise SystemExit(f"Bulbul {response.status_code}: {response.text[:300]}")
        pcm = b"".join(response.iter_bytes())
    out = io.BytesIO()
    with wave.open(out, "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(RATE)
        file.writeframes(pcm)
    return out.getvalue()


def hear(client: httpx.Client, audio: bytes) -> tuple[str, str]:
    response = client.post(
        "/speech-to-text", files={"file": ("price.wav", audio, "audio/wav")},
        data={"model": settings.STT_MODEL, "mode": "codemix", "language_code": "unknown"}, timeout=30,
    )  # fmt: skip
    response.raise_for_status()
    body = response.json()
    return body["transcript"], body.get("language_code") or "?"


def main(langs: list[str]) -> None:
    headers = {"api-subscription-key": settings.sarvam_key()}
    cost = 0.0
    right = 0
    with httpx.Client(base_url=settings.SARVAM_URL, headers=headers, timeout=30) as client:
        for lang in langs:
            voice = speaker(lang)
            for n in PRICES:
                line = speakable(_SAY_BACK[lang].format(n=n), lang)  # type: ignore[index]
                audio = say(client, line, lang, voice)
                seconds = (len(audio) - 44) / 2 / RATE
                heard, label = hear(client, audio)
                digits = [int(d.replace(",", "")) for d in re.findall(r"\d[\d,]*", heard)]
                ok = n in digits
                right += ok
                cost += len(line) * PER_TTS_CHAR + seconds * PER_STT_SECOND
                print(f"{lang} {voice} ₹{n}: said {line!r} ({seconds:.1f} s) | heard {label} {heard!r} "
                      f"{'OK' if ok else 'WRONG'}")  # fmt: skip
    print(f"{right}/{len(langs) * len(PRICES)} right, about ₹{cost:.2f}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("langs", nargs="+")
    main(parser.parse_args().langs)
