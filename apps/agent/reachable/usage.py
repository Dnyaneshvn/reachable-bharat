"""What a run spent at Sarvam, in rupees at list price, split by who spent it.

`agent` is what a search costs with real shops. `town` is what the simulated shopkeepers add on top.
"""

from collections import defaultdict
from typing import TYPE_CHECKING, Any, Literal

if TYPE_CHECKING:
    from livekit.agents.metrics import AgentSessionUsage

Side = Literal["agent", "town"]
What = Literal[
    "stt_s", "tts_chars", "llm_in", "llm_out", "prism_in", "mayura_chars", "dictate_s", "pages", "lid_chars",
    "open_llm_rupees", "tavily_credits", "llm_calls",
]  # fmt: skip

# List prices on pay as you go (docs.sarvam.ai pricing page, 2026-12-25 and 26). Cached input counts in full.
RUPEES: dict[What, float] = {
    "stt_s": 0.49 / 60, "tts_chars": 2 / 1e3, "llm_in": 10 / 1e6, "llm_out": 25 / 1e6, "prism_in": 4 / 1e6,
    "mayura_chars": 2 / 1e3, "dictate_s": 0.5 / 60, "pages": 0.5,
    # Language identification, `/text-lid`: ₹0.35 per 1,000 characters (pricing page, 2026-12-26).
    "lid_chars": 0.35 / 1e3,
    # Token Factory's open models are priced per model (`tokenfactory.PRICES`), so the ledger adds them
    # in rupees. 105B's own tokens stay `llm_in` and `llm_out`; LiveKit counts only the session's own LLM, so
    # a backup reply is never in those too.
    "open_llm_rupees": 1.0,
    # Calls are priced by tokens. Report Tavily in credits separately from Sarvam rupees.
    "tavily_credits": 0, "llm_calls": 0,
}  # fmt: skip


class Meter:
    def __init__(self) -> None:
        self.used: dict[Side, dict[What, float]] = {"agent": defaultdict(float), "town": defaultdict(float)}

    def add(self, side: Side, what: What, amount: float) -> None:
        self.used[side][what] += amount

    def add_session(self, side: Side, usage: "AgentSessionUsage") -> None:
        # Imported here because the API uses this module too, and is deployed without the voice packages.
        from livekit.agents.metrics import LLMModelUsage, STTModelUsage, TTSModelUsage

        for model in usage.model_usage:
            if isinstance(model, LLMModelUsage):
                self.add(side, "llm_in", model.input_tokens)
                self.add(side, "llm_out", model.output_tokens)
            elif isinstance(model, TTSModelUsage):
                self.add(side, "tts_chars", model.characters_count)
            elif isinstance(model, STTModelUsage):
                self.add(side, "stt_s", model.audio_duration)

    def rupees(self, side: Side) -> float:
        return sum(RUPEES[what] * amount for what, amount in self.used[side].items())

    def report(self) -> dict[str, Any]:
        return {
            side: {**{k: round(v, 1) for k, v in used.items()}, "rupees": round(self.rupees(side), 2)}
            for side, used in self.used.items()
        }
