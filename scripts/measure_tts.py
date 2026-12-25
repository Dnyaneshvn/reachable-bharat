# /// script
# requires-python = ">=3.12"
# dependencies = ["httpx>=0.28", "websockets>=15"]
# ///
"""Bulbul first-audio latency and the cost of changing pace, over the WebSocket that calls use.

    uv run scripts/measure_tts.py        # 10 rounds, under a minute, about ₹8 of credits

Answers open question 3 in docs/SARVAM.md. Conditions take turns within each round, so a slow minute at the
server hits all of them. Connections stay open between utterances, as they do in a call.
"""

import argparse
import asyncio
import base64
import json
import statistics
import sys
import time
from dataclasses import dataclass

from websockets.asyncio.client import ClientConnection, connect

from check_sarvam import read_key

RATE = 16_000
FIRST = "नमस्कार, डबल बेडची मच्छरदाणी आहे का तुमच्याकडे?"
SECOND = "मोठ्या बेडसाठी हवी आहे, चेनवाली असेल तर बरं होईल."
SPEAKERS = {"bulbul:v4-flash": "ritu_hi_customer", "bulbul:v3": "ritu"}
PER_CHAR = {"bulbul:v4-flash": 2 / 1e3, "bulbul:v3": 3 / 1e3}
SLOW = 0.8


@dataclass
class Spoken:
    first_audio: float  # seconds from sending the text
    audio: float  # seconds of speech
    silence: float  # seconds a listener would wait mid-reply because audio arrived late


async def say(ws: ClientConnection, model: str, parts: list[tuple[str, float]]) -> Spoken:
    """Sends each (text, pace) with its own config and flush, back to back, and times the audio."""
    started = time.perf_counter()
    for text, pace in parts:
        config = {"language_code": "mr-IN", "speaker": SPEAKERS[model], "pace": pace,
                  "output_audio_codec": "linear16", "speech_sample_rate": RATE}
        for message in ({"type": "config", "data": config}, {"type": "text", "data": {"text": text}},
                        {"type": "flush"}):
            await ws.send(json.dumps(message))
    first, audio, silence, finals = None, 0.0, 0.0, 0
    while finals < len(parts):
        message = json.loads(await asyncio.wait_for(ws.recv(), timeout=15))
        now = time.perf_counter() - started
        if message["type"] == "error":
            raise RuntimeError(message["data"].get("message"))
        if message["type"] == "event" and message["data"].get("event_type") == "final":
            finals += 1
        if message["type"] == "audio":
            if first is None:
                first = now
            silence += max(0.0, now - (first + audio + silence))
            audio += len(base64.b64decode(message["data"]["audio"])) / 2 / RATE
    if first is None:
        raise RuntimeError("no audio came back")
    return Spoken(first, audio, silence)


async def measure(key: str, rounds: int) -> None:
    v4, v3 = "bulbul:v4-flash", "bulbul:v3"
    conditions = {
        "v4 Flash": (v4, [(FIRST, 1.0)]),
        "v3": (v3, [(FIRST, 1.0)]),
        f"v4 Flash, pace {SLOW}": (v4, [(FIRST, SLOW)]),
        "v4 Flash, 2 sentences, same pace": (v4, [(FIRST, 1.0), (SECOND, 1.0)]),
        f"v4 Flash, 2 sentences, then {SLOW}": (v4, [(FIRST, 1.0), (SECOND, SLOW)]),
    }
    results: dict[str, list[Spoken]] = {name: [] for name in conditions}
    cost = 0.0
    sockets: dict[str, ClientConnection] = {}
    try:
        for name, (model, _) in conditions.items():
            url = f"wss://api.sarvam.ai/text-to-speech/ws?model={model}&send_completion_event=true"
            sockets[name] = await connect(url, additional_headers={"api-subscription-key": key})
        for round_ in range(rounds + 1):
            for name, (model, parts) in conditions.items():
                spoken = await say(sockets[name], model, parts)
                cost += sum(len(text) for text, _ in parts) * PER_CHAR[model]
                if round_:  # round 0 warms each connection up
                    results[name].append(spoken)
    finally:
        for ws in sockets.values():
            await ws.close()

    print(f"{rounds} rounds, Marathi, median (min–max)\n")
    print(f"{'':<34} {'first audio, ms':>20} {'speech, s':>18} {'mid-reply gap, ms':>19}")
    for name, runs in results.items():
        cells = [spread([r.first_audio * 1000 for r in runs], 0), spread([r.audio for r in runs], 2),
                 spread([r.silence * 1000 for r in runs], 0)]
        print(f"{name:<34} {cells[0]:>20} {cells[1]:>18} {cells[2]:>19}")
    print(f"\nAbout ₹{cost:.2f} at list price.")


def spread(values: list[float], digits: int) -> str:
    return f"{statistics.median(values):.{digits}f} ({min(values):.{digits}f}–{max(values):.{digits}f})"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Measure Bulbul latency and pace changes.")
    parser.add_argument("--rounds", type=int, default=10)
    args = parser.parse_args()
    api_key = read_key()
    if not api_key:
        sys.exit("No SARVAM_API_KEY in the environment or .env. See .env.example.")
    asyncio.run(measure(api_key, args.rounds))
