# /// script
# requires-python = ">=3.12"
# dependencies = ["httpx>=0.28"]
# ///
"""One real call to each Sarvam product we use: OK or FAIL, latency, and what came back.

    uv run scripts/check_sarvam.py                  # well under ₹1
    uv run scripts/check_sarvam.py --tool-calls 10  # is streamed tool calling reliable?

Reads SARVAM_API_KEY from the environment or .env, and never prints it. Audio goes to demo/raw/, which git
ignores. Exits 1 if anything failed.
"""

import argparse
import json
import os
import sys
import time
import wave
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import httpx

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "demo" / "raw"
SAMPLE_RATE = 16_000

SPOKEN_MR = "नमस्कार, डबल बेडची मच्छरदाणी आहे का तुमच्याकडे?"
SPOKEN_EN = "Hello, do you have a mosquito net for a double bed?"

# List prices on pay as you go, in rupees (docs.sarvam.ai pricing page, 2026-12-25).
PER_INPUT_TOKEN, PER_OUTPUT_TOKEN, PER_PRISM_TOKEN = 10 / 1e6, 25 / 1e6, 4 / 1e6
PER_TTS_CHAR, PER_TRANSLATE_CHAR, PER_STT_SECOND = 2 / 1e3, 2 / 1e3, 0.49 / 60

TOOL = {
    "type": "function",
    "function": {
        "name": "record_price",
        "description": "Record the price the shopkeeper quoted for the item.",
        "parameters": {
            "type": "object",
            "properties": {"price_inr": {"type": "integer", "description": "Price in rupees"}},
            "required": ["price_inr"],
        },
    },
}


class CheckFailed(Exception):
    pass


def expect(condition: bool, message: str) -> None:
    if not condition:
        raise CheckFailed(message)


def read_key() -> str | None:
    if key := os.environ.get("SARVAM_API_KEY"):
        return key
    env = ROOT / ".env"
    for line in env.read_text(encoding="utf-8").splitlines() if env.exists() else []:
        name, _, value = line.partition("=")
        if name.strip() == "SARVAM_API_KEY":
            return value.strip().strip("\"'") or None
    return None


class Checks:
    """Each check returns a one-line result, or raises. `cost` adds up the list price of what was used."""

    def __init__(self, client: httpx.Client) -> None:
        self.client = client
        self.cost = 0.0

    def post(self, path: str, **kwargs: Any) -> dict[str, Any]:  # noqa: ANN401
        response = self.client.post(path, **kwargs)
        raise_for_status(response)
        return response.json()

    def stream_chat(self, body: dict[str, Any]) -> tuple[str, list[dict[str, str]], float]:
        """Returns the text, the assembled tool calls and the seconds to the first token."""
        text, calls, first = "", {}, None
        body = {"model": "sarvam-105b-conversations", "max_tokens": 120, "stream": True,
                "stream_options": {"include_usage": True}, **body}
        started = time.perf_counter()
        for chunk in sse(self.client, "/v2/chat/completions", body):
            if usage := chunk.get("usage"):
                self.cost += usage["prompt_tokens"] * PER_INPUT_TOKEN
                self.cost += usage["completion_tokens"] * PER_OUTPUT_TOKEN
            for choice in chunk.get("choices", []):
                delta = choice.get("delta", {})
                if first is None and (delta.get("content") or delta.get("tool_calls")):
                    first = time.perf_counter() - started
                text += delta.get("content") or ""
                for part in delta.get("tool_calls") or []:
                    call = calls.setdefault(part.get("index", 0), {"name": "", "arguments": ""})
                    for field in call:
                        call[field] += (part.get("function") or {}).get(field) or ""
        expect(first is not None, "the stream ended with no text and no tool call")
        return text.strip(), list(calls.values()), first

    def chat(self) -> str:
        text, _, first = self.stream_chat({"messages": [
            {"role": "system", "content": "You are on a phone call with a shopkeeper. Reply in Marathi, in "
                                          "one short sentence."},
            {"role": "user", "content": "मच्छरदाणी आहे, पण सिंगल बेडची आहे."},
        ]})
        expect(any("\u0900" <= c <= "\u097f" for c in text), f"no Devanagari in the reply: {text!r}")
        return f"first token {first * 1000:.0f} ms: {text}"

    def tool_call(self) -> str:
        text, calls, first = self.stream_chat({"tools": [TOOL], "tool_choice": "auto", "messages": [
            {"role": "system", "content": "You are on a phone call with a shopkeeper. When they quote a "
                                          "price, call record_price."},
            {"role": "user", "content": "हो, आहे. तेराशे पन्नास रुपयांना देतो."},
        ]})
        expect(bool(calls), f"answered in text instead of calling the tool: {text!r}")
        call = calls[0]
        expect(call["name"] == "record_price", f"called {call['name']!r}")
        try:
            args = json.loads(call["arguments"])
        except ValueError:
            raise CheckFailed(f"arguments are not JSON: {call['arguments']!r}") from None
        expect(args == {"price_inr": 1350}, f"wrong arguments: {args}")
        return f"first token {first * 1000:.0f} ms: record_price({args}) from 'तेराशे पन्नास'"

    def prism(self) -> str:
        data = self.post("/v2/systemone", json={
            "model": "sarvam-prism",
            "state": "Agent: मच्छरदाणी आहे का?\nShopkeeper: नाही, आमच्याकडे नाही",
            "questions": {"has_item": {
                "type": "noul", "instructions": "Does the shop have the item the agent asked for?",
            }},
        })
        self.cost += data["usage"]["input_tokens"] * PER_PRISM_TOKEN
        p_yes = data["answers"]["has_item"]["noul"]
        expect(p_yes < 0.5, f"P(has item) = {p_yes}, but the shopkeeper said no")
        return f"P(has item) = {p_yes}"

    def speak(self, text: str, lang: str, speaker: str) -> str:
        """Raw PCM, so the first byte is the first audio and not a file header."""
        body = {"model": "bulbul:v4-flash", "text": text, "language_code": lang, "speaker": speaker,
                "output_audio_codec": "linear16", "speech_sample_rate": SAMPLE_RATE}
        started, first, pcm = time.perf_counter(), None, b""
        with self.client.stream("POST", "/text-to-speech/stream", json=body) as response:
            raise_for_status(response)
            for chunk in response.iter_bytes():
                if first is None:
                    first = time.perf_counter() - started
                pcm += chunk
        seconds = len(pcm) / 2 / SAMPLE_RATE
        expect(first is not None and seconds > 0.5, f"only {seconds:.2f} s of audio")
        self.cost += len(text) * PER_TTS_CHAR
        RAW.mkdir(parents=True, exist_ok=True)
        path = RAW / f"check-{lang}.wav"
        with wave.open(str(path), "wb") as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(SAMPLE_RATE)
            out.writeframes(pcm)
        return f"first byte {first * 1000:.0f} ms, {seconds:.1f} s of audio, {path.relative_to(ROOT)}"

    def transcribe(self) -> str:
        path = RAW / "check-mr-IN.wav"
        with wave.open(str(path), "rb") as audio:
            self.cost += audio.getnframes() / SAMPLE_RATE * PER_STT_SECOND
        data = self.post("/speech-to-text", files={"file": (path.name, path.read_bytes(), "audio/wav")},
                         data={"model": "saaras:v4", "mode": "codemix", "language_code": "unknown"})
        heard = f"{data['language_code']}: {data['transcript']}"
        expect("मच्छरदाणी" in data["transcript"], f"lost the item name, heard {heard}")
        return heard

    def translate(self) -> str:
        text = "त्यांच्याकडे मच्छरदाणी आहे, तेराशे पन्नास रुपयांना."
        data = self.post("/translate", json={
            "model": "mayura:v1", "input": text, "source_language_code": "mr-IN",
            "target_language_code": "en-IN", "mode": "modern-colloquial",
        })
        self.cost += len(text) * PER_TRANSLATE_CHAR
        expect("mosquito" in data["translated_text"].lower(), f"lost the item: {data['translated_text']!r}")
        return data["translated_text"]


def raise_for_status(response: httpx.Response) -> None:
    if response.is_error:
        body = " ".join(response.read().decode(errors="replace").split())
        raise CheckFailed(f"HTTP {response.status_code}: {body[:300]}")


def sse(client: httpx.Client, path: str, body: dict[str, Any]) -> Iterator[dict[str, Any]]:
    with client.stream("POST", path, json=body) as response:
        raise_for_status(response)
        for line in response.iter_lines():
            if line.startswith("data:") and (data := line[5:].strip()) != "[DONE]":
                yield json.loads(data)


def main() -> int:
    parser = argparse.ArgumentParser(description="One real call to each Sarvam product we use.")
    parser.add_argument("--tool-calls", type=int, default=1, metavar="N", help="repeat the tool call N times")
    args = parser.parse_args()

    key = read_key()
    if not key:
        print("No SARVAM_API_KEY in the environment or .env. See .env.example.", file=sys.stderr)
        return 2

    failed = 0
    with httpx.Client(base_url="https://api.sarvam.ai", headers={"api-subscription-key": key},
                      timeout=30) as client:
        # Opens the connection, so the first check doesn't pay for the TLS handshake. Costs nothing.
        client.get("/v2/models")
        checks = Checks(client)
        plan: list[tuple[str, Callable[[], str]]] = [
            ("Chat v2 · reply", checks.chat),
            *[("Chat v2 · tool call", checks.tool_call)] * args.tool_calls,
            ("Prism · noul", checks.prism),
            ("Bulbul v4 Flash · mr", lambda: checks.speak(SPOKEN_MR, "mr-IN", "ritu_hi_customer")),
            ("Bulbul v4 Flash · en", lambda: checks.speak(SPOKEN_EN, "en-IN", "simran_en_customer")),
            ("Saaras v4 · REST", checks.transcribe),
            ("Mayura · mr→en", checks.translate),
        ]
        for name, check in plan:
            started = time.perf_counter()
            try:
                status, result = "OK  ", check()
            except (CheckFailed, httpx.HTTPError, OSError, ValueError, KeyError) as error:
                status, result = "FAIL", f"{type(error).__name__}: {error}"
                failed += 1
            ms = (time.perf_counter() - started) * 1000
            print(f"{status} {name:<21} {ms:6.0f} ms  {result.replace(key, '[key]')}", flush=True)

    print(f"\n{len(plan) - failed} of {len(plan)} OK. About ₹{checks.cost:.3f} at list price.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
