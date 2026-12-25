"""Has the shop got it? Asked of Prism after the call, because we want a probability and not prose."""

from dataclasses import dataclass
from typing import Any, Literal

import httpx

from reachable import settings
from reachable.call.record import CallRecord

ANSWERED = (
    "Did a shopkeeper pick up the phone and give an answer about whether they have the item? "
    "Answer no if nobody spoke, or if the call ended before they answered."
)


@dataclass(frozen=True)
class Verdict:
    has_item: Literal["yes", "no", "unknown"]
    p_yes: float | None
    note: str | None = None


NOT_REACHED = Verdict("unknown", None)


def to_verdict(p_answered: float, p_has_item: float, note: str | None = None) -> Verdict:
    """Never reached is not "doesn't have it": without an answer there is no probability to report."""
    if p_answered < 0.5:
        return NOT_REACHED
    return Verdict("yes" if p_has_item >= 0.5 else "no", round(p_has_item, 3), note)


def question(item: str, transcript: str, note: str | None = None) -> dict[str, Any]:
    body: dict[str, Any] = {
        "model": "sarvam-prism",
        "state": f"Item wanted: {item}\n\nPhone call:\n{transcript}",
        "questions": {
            "answered": {"type": "noul", "instructions": ANSWERED},
            "has_item": {
                "type": "noul",
                "instructions": "Does this shop itself have the item wanted, available to buy? The same "
                "words may be written in Marathi, Hindi or English letters.",
                "criteria": {
                    "true": "The shopkeeper says they have it",
                    "false": "They don't have it, have only a different kind, or point to another shop",
                },
            },
        },
    }
    if note:
        body["questions"]["note_is_true"] = {
            "type": "noul",
            "instructions": f"Did the shopkeeper themselves say all of this, in any language: {note!r}?",
            "criteria": {
                "true": "Every part of it is in the shopkeeper's own lines",
                "false": "Some part is missing, was only said by the agent, or is an opinion of its own",
            },
        }
    return body


async def judge(record: CallRecord, item: str, client: httpx.AsyncClient) -> Verdict:
    if not record.reached:
        return NOT_REACHED
    response = await client.post(
        f"{settings.SARVAM_URL}/v2/systemone",
        headers={"api-subscription-key": settings.sarvam_key()},
        json=question(item, record.transcript(), record.note),
        timeout=10,
    )
    response.raise_for_status()
    answers = response.json()["answers"]
    # 105B likes to fill `note` with what the customer wanted, or with "it's a good one".
    note = record.note if record.note and answers["note_is_true"]["noul"] >= 0.5 else None
    return to_verdict(answers["answered"]["noul"], answers["has_item"]["noul"], note)


def emit_verdict(record: CallRecord, verdict: Verdict) -> None:
    """The price comes from `record_price`, and only counts if they have the item."""
    record.log.emit(
        "verdict.set", lead_id=record.lead_id, call_id=record.call_id, has_item=verdict.has_item,
        p_yes=verdict.p_yes, price_inr=record.price_inr if verdict.has_item == "yes" else None,
        note=verdict.note if record.reached else "Nobody answered.",
    )  # fmt: skip
