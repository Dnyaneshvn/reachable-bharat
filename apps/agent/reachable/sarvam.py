"""The Sarvam calls made outside a phone line: 105B for JSON, Prism, Mayura, Dictate and Document AI."""

import asyncio
import json
from dataclasses import dataclass
from typing import Any

import httpx

from reachable import settings
from reachable.events import Lang
from reachable.usage import Meter, Side


def _headers() -> dict[str, str]:
    return {"api-subscription-key": settings.sarvam_key()}


async def ask_json(
    client: httpx.AsyncClient,
    system: str,
    messages: list[dict[str, str]],
    schema: dict[str, Any],
    *,
    meter: Meter,
    side: Side = "agent",
    max_tokens: int = 600,
    temperature: float = 0.2,
) -> dict[str, Any]:
    """An object that fits `schema`, as the arguments of a tool 105B has to call.

    Not `response_format: json_schema`: `sarvam-105b` then fell into writing blank lines until `max_tokens`,
    in 10 of 10 tries, where a forced tool call was right 10 of 10 in about 0.5 s (2026-12-26). Without
    `reasoning_effort: none` it can spend all of `max_tokens` thinking."""
    response = await client.post(
        f"{settings.SARVAM_URL}/v2/chat/completions",
        headers=_headers(),
        json={
            "model": settings.PLAN_LLM,
            "messages": [{"role": "system", "content": system}, *messages],
            "tools": [{"type": "function", "function": {"name": "answer", "parameters": schema}}],
            "tool_choice": {"type": "function", "function": {"name": "answer"}},
            "reasoning_effort": "none",
            "max_tokens": max_tokens,
            "temperature": temperature,
        },
        timeout=20,
    )
    response.raise_for_status()
    body = response.json()
    meter.add(side, "llm_calls", 1)
    meter.add(side, "llm_in", body["usage"]["prompt_tokens"])
    meter.add(side, "llm_out", body["usage"]["completion_tokens"])
    answer = json.loads(body["choices"][0]["message"]["tool_calls"][0]["function"]["arguments"])
    if not isinstance(answer, dict):
        raise ValueError("105B did not answer with an object")
    return answer


async def ask_prism(
    client: httpx.AsyncClient,
    body: dict[str, Any],
    *,
    meter: Meter | None = None,
    side: Side = "agent",
    timeout: float = 10,
) -> dict[str, float]:
    """P(yes) for each question."""
    response = await client.post(
        f"{settings.SARVAM_URL}/v2/systemone", headers=_headers(), json=body, timeout=timeout
    )
    response.raise_for_status()
    answer = response.json()
    if meter:
        meter.add(side, "prism_in", answer.get("usage", {}).get("input_tokens", 0))
    return {name: value["noul"] for name, value in answer["answers"].items()}


async def translate(
    client: httpx.AsyncClient, text: str, source: Lang, target: Lang, *, meter: Meter,
    mode: str = "modern-colloquial",
) -> str:  # fmt: skip
    """By Mayura. `modern-colloquial` keeps shop names as they are and sounds like a shop, while `formal`
    renamed the shops ("Shinde's merchants"). All three modes gave the same English (2026-12-26)."""
    text = text[:1000]
    response = await client.post(
        f"{settings.SARVAM_URL}/translate",
        headers=_headers(),
        json={
            "model": settings.TRANSLATE_MODEL, "input": text, "mode": mode,
            "source_language_code": source, "target_language_code": target,
        },
        timeout=6,
    )  # fmt: skip
    response.raise_for_status()
    meter.add("agent", "mayura_chars", len(text))
    translated = response.json()["translated_text"].strip()
    if not translated:
        raise ValueError("Mayura sent nothing back")
    return translated


async def transliterate(client: httpx.AsyncClient, text: str, target: Lang, *, meter: Meter) -> str:
    """An English name in `target`'s script, as it sounds: "Ranvata Hardware" became "ರಣ್ವಾಟಾ ಹಾರ್ಡ್‌ವೇರ್"
    (2026-12-27), where Mayura kept it in English or translated what it means. Takes no model."""
    text = text[:1000]
    response = await client.post(
        f"{settings.SARVAM_URL}/transliterate",
        headers=_headers(),
        json={"input": text, "source_language_code": "en-IN", "target_language_code": target},
        timeout=6,
    )
    response.raise_for_status()
    meter.add("agent", "mayura_chars", len(text))  # priced as Mayura is, not checked
    said = response.json()["transliterated_text"].strip()
    if not said:
        raise ValueError("transliteration sent nothing back")
    return said


@dataclass(frozen=True)
class Dictated:
    text: str  # "" if there was nothing to hear
    lang: str | None
    seconds: float


async def dictate(client: httpx.AsyncClient, audio: bytes, mime: str, *, meter: Meter) -> Dictated:
    """What the speaker meant, in their own script: "3 लिटरचा, नाही नाही, 5 लिटरचा" becomes 5 litres."""
    response = await client.post(
        f"{settings.SARVAM_URL}/v2/dictate",
        headers=_headers(),
        data={"model": settings.DICTATE_MODEL, "language_code": "auto", "mode": "transcribe"},
        files={"file": ("ask", audio, mime)},
        timeout=20,
    )
    response.raise_for_status()
    body = response.json()
    seconds = body["usage"]["audio_duration_s"]
    if not body["degraded"]:  # those are free
        meter.add("agent", "dictate_s", seconds)
    lang = body["language_code"]
    return Dictated(body["text"].strip(), "od-IN" if lang == "or-IN" else lang, seconds)


DOCUMENT_SECONDS, LOOK_AGAIN_SECONDS = 20, 0.5


async def read_document(client: httpx.AsyncClient, jpeg: bytes, *, meter: Meter) -> str:
    """The text in a photo, by Document AI's Parse. It is a job to wait for: 1.0 to 1.8 s for each of ten
    photos (2026-12-26). There is no call to delete it, and Sarvam keeps it for 8 days."""
    jobs = f"{settings.SARVAM_URL}/doc-ai/v1/job"
    response = await client.post(
        f"{jobs}/parse",
        headers=_headers(),
        data={"model": settings.DOCUMENT_MODEL, "output_format": "md", "content_type": "mixed"},
        files={"file": ("photo.jpg", jpeg, "image/jpeg")},
        timeout=20,
    )
    response.raise_for_status()
    job = f"{jobs}/{response.json()['job_id']}"
    async with asyncio.timeout(DOCUMENT_SECONDS):
        while True:
            state = await client.get(f"{job}/status", headers=_headers(), timeout=10)
            state.raise_for_status()
            status = state.json()["status"]
            if status in ("completed", "partially_completed"):
                break
            if status not in ("pending", "running"):
                raise ValueError(f"Document AI: {status}")
            await asyncio.sleep(LOOK_AGAIN_SECONDS)
    results = await client.get(f"{job}/results", headers=_headers(), timeout=10)
    results.raise_for_status()
    body = results.json()
    meter.add("agent", "pages", body["usage"]["pages_succeeded"])
    pages = [page for document in body["documents"] for page in document["pages"]]
    return "\n".join(block.get("text") or "" for page in pages for block in page["blocks"]).strip()
