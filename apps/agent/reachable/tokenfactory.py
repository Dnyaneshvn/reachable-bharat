"""Token Factory: open models served by Sarvam, on the same key and credits as everything else.

Two uses. The simulated shopkeepers in the demo town talk through an open model, so 105B is kept for our
agent. And if 105B fails, or is slow to start a reply during a call, that reply comes from an open model
instead.

Prices and abilities are from `GET /v2/models` (2026-12-26). Every open model there costs more per token than
105B (introductory price, until the end of 2026). So the town model is chosen to keep 105B's capacity for our
agent, not to save money. See docs/SARVAM.md, "Token Factory".

The LiveKit imports are inside the functions that use them: the API is deployed without the voice packages.
"""

import asyncio
import contextlib
import contextvars
import json
import logging
import os
import time
from collections import defaultdict
from collections.abc import AsyncIterable, AsyncIterator, Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

import httpx

from reachable import settings
from reachable.usage import RUPEES, Meter, Side

if TYPE_CHECKING:
    from livekit.agents import ModelSettings, llm
    from livekit.plugins import openai

logger = logging.getLogger("reachable.tokenfactory")

TOWN_LLM = os.environ.get("REACHABLE_TOWN_LLM", "gemma4")
BACKUP_LLM = os.environ.get("REACHABLE_BACKUP_LLM", "gemma4")


def backup_on() -> bool:
    """`REACHABLE_LLM_BACKUP`: on unless it says off. Read at each call, so it can be switched off live."""
    return os.environ.get("REACHABLE_LLM_BACKUP", "on").strip().lower() != "off"


# A job's ledger, for its saved cost: the worker sets it, and each call's agent adds to it. A search's calls
# run inside the worker's task, so they see it without being handed it.
LEDGER: contextvars.ContextVar["Ledger | None"] = contextvars.ContextVar("ledger", default=None)
# How long 105B may take to start a reply before the backup is asked. 105B Conversations started within
# 0.15 to 0.64 s in 12 of 12 tries (2026-12-26), so 2 s is well past normal and still short on a phone.
BACKUP_AFTER_SECONDS = float(os.environ.get("REACHABLE_BACKUP_AFTER_SECONDS", "2.0"))

# ₹ per million tokens, input and output, excluding GST. `GET /v2/models`, 2026-12-26.
PRICES: dict[str, tuple[float, float]] = {
    "sarvam-105b": (10, 25), "sarvam-105b-conversations": (10, 25), "gemma4": (35, 90),
    "deepseekv4.1-flash-1214": (14, 55), "deepseekv4.1-flash-1017": (14, 55), "qwen38-27b": (18, 230),
    "glm5.3-flash": (13.5, 45),
}  # fmt: skip
_SARVAM = frozenset({"sarvam-105b", "sarvam-105b-conversations"})
# What turns thinking off. gemma4 doesn't think unless asked, the GLM models can't stop, and qwen38-27b puts
# a forced tool call's JSON in its reasoning while it thinks (docs, chat completions).
_NO_THINKING: dict[str, dict[str, str]] = {
    "sarvam-105b": {"reasoning_effort": "none"},
    "deepseekv4.1-flash-1214": {"reasoning_effort": "none"},
    "deepseekv4.1-flash-1017": {"reasoning_effort": "none"},
    "qwen38-27b": {"reasoning_effort": "none"},
}


def rupees(model: str, tokens_in: int, tokens_out: int) -> float:
    price_in, price_out = PRICES[model]
    return (tokens_in * price_in + tokens_out * price_out) / 1e6


@dataclass(frozen=True)
class Answer:
    """One reply, and who gave it."""

    model: str
    seconds: float
    tokens_in: int
    tokens_out: int
    backup: bool = False  # it replaced a reply 105B didn't give
    reason: str | None = None  # why 105B didn't: "error" or "slow"
    wait: float | None = None  # seconds from giving up on 105B to the backup's first words

    @property
    def rupees(self) -> float:
        return rupees(self.model, self.tokens_in, self.tokens_out)


class Ledger:
    """Which model answered, how often, and what it cost. `report()` goes beside `Meter.report()` in the
    saved cost, so a run shows how many of its replies came from the backup.

    Given a meter, an open model's cost is added to it too, at that model's price. That waits for `usage.py`
    to price "open_llm_rupees" (at 1.0, as it is in rupees already), so a report never holds a cost it can't
    add up. 105B's tokens go to the meter as before."""

    def __init__(self, meter: Meter | None = None, side: Side = "agent") -> None:
        self.answers: list[Answer] = []
        self._meter, self._side = meter, side

    def add(self, answer: Answer) -> None:
        self.answers.append(answer)
        if self._meter is None:
            pass
        elif answer.model in _SARVAM:  # zero from `Backup`, whose 105B tokens the session counts
            self._meter.add(self._side, "llm_in", answer.tokens_in)
            self._meter.add(self._side, "llm_out", answer.tokens_out)
        elif "open_llm_rupees" in RUPEES:
            self._meter.add(self._side, "open_llm_rupees", answer.rupees)  # type: ignore[arg-type]
        if answer.backup:
            logger.warning(
                "%s answered instead of 105B (%s), %.2f s after giving up", answer.model, answer.reason,
                answer.wait or 0,
            )  # fmt: skip

    def report(self) -> dict[str, Any]:
        by_model: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
        for a in self.answers:
            row = by_model[a.model]
            row["replies"] += 1
            row["backup"] += a.backup
            row["llm_in"] += a.tokens_in
            row["llm_out"] += a.tokens_out
            row["rupees"] += a.rupees
        return {
            model: {k: round(v, 2) if k == "rupees" else int(v) for k, v in row.items()}
            for model, row in by_model.items()
        }


def _headers() -> dict[str, str]:
    return {"api-subscription-key": settings.sarvam_key()}


async def ask_json(
    client: httpx.AsyncClient,
    model: str,
    system: str,
    messages: list[dict[str, str]],
    schema: dict[str, Any],
    *,
    ledger: Ledger,
    max_tokens: int = 600,
    temperature: float = 0.2,
    timeout: float = 20,
) -> dict[str, Any]:
    """Like `sarvam.ask_json`, on any Token Factory model: an object that fits `schema`, as the arguments of a
    tool the model has to call."""
    started = time.monotonic()
    response = await client.post(
        f"{settings.SARVAM_URL}/v2/chat/completions",
        headers=_headers(),
        json={
            "model": model,
            "messages": [{"role": "system", "content": system}, *messages],
            "tools": [{"type": "function", "function": {"name": "answer", "parameters": schema}}],
            "tool_choice": {"type": "function", "function": {"name": "answer"}},
            "max_tokens": max_tokens,
            "temperature": temperature,
            **_NO_THINKING.get(model, {}),
        },
        timeout=timeout,
    )
    response.raise_for_status()
    body = response.json()
    usage = body["usage"]
    ledger.add(Answer(model, time.monotonic() - started, usage["prompt_tokens"], usage["completion_tokens"]))
    answer = json.loads(body["choices"][0]["message"]["tool_calls"][0]["function"]["arguments"])
    if not isinstance(answer, dict):
        raise ValueError(f"{model} did not answer with an object")
    return answer


# --- the backup during a call ---------------------------------------------------------------------------


async def with_backup[T](
    primary: AsyncIterable[T],
    backup: Callable[[], AsyncIterable[T]],
    *,
    says_something: Callable[[T], bool],
    wait: float = BACKUP_AFTER_SECONDS,
    on_switch: Callable[[str, float], None] | None = None,
) -> AsyncIterator[T]:
    """The primary's stream, or the backup's if the primary fails or says nothing within `wait` seconds.

    Only the start is guarded. Once the primary has said something it has been spoken, and a second model
    starting over would say it twice, so a later failure is left to the caller as before. Parts before the
    first word (a role, an empty delta) are held back until we know which stream they belong to.

    `on_switch(reason, seconds)` is called with "error" or "slow" when the backup's first words arrive,
    `seconds` counted from giving up on the primary."""
    parts = aiter(primary)
    held: list[T] = []
    reason: str | None = None
    try:
        async with asyncio.timeout(wait):
            while True:
                part = await anext(parts)
                held.append(part)
                if says_something(part):
                    break
    except StopAsyncIteration:
        pass  # it finished without a word, e.g. it chose to stay quiet: that is its answer
    except TimeoutError:
        reason = "slow"
    except Exception:
        logger.warning("105B failed before its first word", exc_info=True)
        reason = "error"
    if reason is None:
        for part in held:
            yield part
        async for part in parts:
            yield part
        return
    gave_up = time.monotonic()
    if aclose := getattr(parts, "aclose", None):
        with contextlib.suppress(Exception):
            await aclose()
    noticed = False
    async for part in backup():
        if not noticed and says_something(part):
            noticed = True
            if on_switch:
                on_switch(reason, time.monotonic() - gave_up)
        yield part


def make_backup_llm(
    model: str = BACKUP_LLM, *, temperature: float = 0.3, max_tokens: int = 300
) -> "openai.LLM":
    """The backup as a LiveKit LLM. The Sarvam plugin accepts only Sarvam's models, so this is the OpenAI
    plugin pointed at Token Factory, which takes the key as a bearer token (verified 2026-12-26)."""
    from livekit.agents import NOT_GIVEN
    from livekit.plugins import openai

    return openai.LLM(
        model=model,
        base_url=f"{settings.SARVAM_URL}/v2",
        api_key=settings.sarvam_key(),
        temperature=temperature,
        max_completion_tokens=max_tokens,
        extra_body=_NO_THINKING.get(model) or NOT_GIVEN,
    )


class Backup:
    """The backup for our agent's replies in a call, and the ledger of who gave each one.

    In `ShopCaller.llm_node`, `backup.stream(Agent.default.llm_node(...), chat_ctx, tools, model_settings)`
    takes the place of `Agent.default.llm_node(...)`."""

    def __init__(self, ledger: Ledger, *, primary: str = settings.CALL_LLM, model: str = BACKUP_LLM) -> None:
        self.ledger, self.primary, self.model = ledger, primary, model
        self._llm: openai.LLM | None = None

    def _backup_llm(self) -> "openai.LLM":
        if self._llm is None:
            self._llm = make_backup_llm(self.model)
        return self._llm

    async def stream(
        self,
        primary: "AsyncIterable[llm.ChatChunk | str]",
        chat_ctx: "llm.ChatContext",
        tools: "list[llm.Tool]",
        model_settings: "ModelSettings | None" = None,
        *,
        wait: float = BACKUP_AFTER_SECONDS,
        on_switch: Callable[[str, str, float], None] | None = None,
    ) -> "AsyncIterator[llm.ChatChunk | str]":
        """`on_switch(model, reason, seconds)` as the backup's first words arrive, so the turn can say so."""
        from livekit.agents import NOT_GIVEN, llm

        started = time.monotonic()
        switched: dict[str, Any] = {}

        def says_something(part: llm.ChatChunk | str) -> bool:
            if isinstance(part, str):
                return bool(part.strip())
            return bool(part.delta and (part.delta.content or part.delta.tool_calls))

        def switch(reason: str, seconds: float) -> None:
            switched.update(reason=reason, wait=seconds)
            if on_switch:
                on_switch(self.model, reason, seconds)

        def backup() -> AsyncIterable[llm.ChatChunk]:
            tool_choice = model_settings.tool_choice if model_settings else NOT_GIVEN
            return self._backup_llm().chat(chat_ctx=chat_ctx, tools=tools, tool_choice=tool_choice)

        tokens_in = tokens_out = 0
        parts = with_backup(primary, backup, says_something=says_something, wait=wait, on_switch=switch)
        async for part in parts:
            if isinstance(part, llm.ChatChunk) and part.usage:
                tokens_in, tokens_out = part.usage.prompt_tokens, part.usage.completion_tokens
            yield part
        seconds = time.monotonic() - started
        if switched:
            self.ledger.add(Answer(self.model, seconds, tokens_in, tokens_out, backup=True, **switched))
        else:  # 105B's tokens are counted by the session's usage already. This only says who answered.
            self.ledger.add(Answer(self.primary, seconds, 0, 0))
