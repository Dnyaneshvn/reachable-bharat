"""The two Sarvam calls made outside a phone line: a JSON answer from 105B, and Prism."""

import json
from typing import Any

import httpx

from reachable import settings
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
    meter.add(side, "llm_in", body["usage"]["prompt_tokens"])
    meter.add(side, "llm_out", body["usage"]["completion_tokens"])
    answer = json.loads(body["choices"][0]["message"]["tool_calls"][0]["function"]["arguments"])
    if not isinstance(answer, dict):
        raise ValueError("105B did not answer with an object")
    return answer


async def ask_prism(
    client: httpx.AsyncClient, body: dict[str, Any], *, meter: Meter | None = None, side: Side = "agent"
) -> dict[str, float]:
    """P(yes) for each question."""
    response = await client.post(
        f"{settings.SARVAM_URL}/v2/systemone", headers=_headers(), json=body, timeout=10
    )
    response.raise_for_status()
    answer = response.json()
    if meter:
        meter.add(side, "prism_in", answer.get("usage", {}).get("input_tokens", 0))
    return {name: value["noul"] for name, value in answer["answers"].items()}
