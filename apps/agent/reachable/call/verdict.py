"""Has the shop got it? Asked of Prism after the call, because we want a probability and not prose."""

import logging
from dataclasses import dataclass
from typing import Any, Literal

import httpx

from reachable import settings
from reachable.call.numbers import whole_numbers
from reachable.call.record import CallRecord
from reachable.sarvam import ask_prism
from reachable.usage import Meter

logger = logging.getLogger("reachable.call")

# What they said, asked separately for yes and for no. "Did they answer?" took "no, no time now" and "I'm a
# computer" for answers, and so for a no, and "wait, I'll look" for a yes. On 89 real calls these two changed
# no right verdict, and put right the 2 that were wrong (2026-12-26). "हो, बोला" (yes, go on) still passes for
# a yes.
SAYS: dict[str, Any] = {
    "says_yes": {
        "type": "noul",
        "instructions": "Does the shopkeeper say, in their own words, that this shop has the item wanted?",
        "criteria": {
            "true": "They say yes to the item, or give its price or how many they have",
            "false": "They say no, or they never say. They only asked who is calling, talked about something "
            "else, didn't understand, or said they would look",
        },
    },
    "says_no": {
        "type": "noul",
        "instructions": "Does the shopkeeper say, in their own words, that this shop doesn't have the item "
        "wanted?",
        "criteria": {
            "true": "They say no to the item, that they have only a different kind or size, that it is sold "
            "out, or that another shop has it",
            "false": "They never say. They only asked who is calling, talked about themselves or something "
            "else, didn't understand, were busy, or put it off",
        },
    },
}


@dataclass(frozen=True)
class Verdict:
    has_item: Literal["yes", "no", "unknown"]
    p_yes: float | None
    note: str | None = None


NOT_REACHED = Verdict("unknown", None)


def to_verdict(p_has_item: float, says_yes: float, says_no: float, note: str | None = None) -> Verdict:
    """Never reached is not "doesn't have it", and neither is somebody who never said. Without an answer there
    is no probability to report."""
    has = p_has_item >= 0.5
    if (says_yes if has else says_no) < 0.5:
        return NOT_REACHED
    return Verdict("yes" if has else "no", round(p_has_item, 3), note)


def question(item: str, transcript: str, note: str | None = None) -> dict[str, Any]:
    body: dict[str, Any] = {
        "model": settings.PRISM_MODEL,
        "state": f"Item wanted: {item}\n\nPhone call:\n{transcript}",
        "questions": {
            **SAYS,
            "has_item": {
                "type": "noul",
                "instructions": "Does this shop itself have the item wanted, available to buy? The same "
                "words may be written in an Indian script or in English letters.",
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


async def judge(
    record: CallRecord, item: str, client: httpx.AsyncClient, meter: Meter | None = None
) -> Verdict:
    if not record.reached:
        return NOT_REACHED
    p = await ask_prism(client, question(item, record.transcript(), record.note), meter=meter)
    # 105B likes to fill `note` with what the customer wanted, or with "it's a good one".
    note = record.note if record.note and p["note_is_true"] >= 0.5 else None
    return to_verdict(p["has_item"], p["says_yes"], p["says_no"], note)


async def judge_twice(
    record: CallRecord, item: str, client: httpx.AsyncClient, meter: Meter | None = None
) -> Verdict:
    for attempt in (1, 2):
        try:
            return await judge(record, item, client, meter)
        except (httpx.HTTPError, KeyError, ValueError):
            logger.warning("Prism failed, attempt %d", attempt, exc_info=True)
    return NOT_REACHED


async def price_told(
    record: CallRecord, item: str, client: httpx.AsyncClient, meter: Meter | None = None
) -> int | None:
    """The price in the transcript, for when the agent never called `record_price`. On 2026-12-26 it said
    "I've noted the price" and hadn't, so the buyer heard that the shop never named one. Tried on 41 real
    calls, this found that price, and the recorded one in all the others."""
    transcript = record.transcript()
    # Only numbers somebody said, so it can't make one up. Under 10 is a size or a count.
    said = sorted(n for n in whole_numbers(transcript) if n >= 10)[:12]
    if not said:
        return None
    questions = {
        f"p{n}": {
            "type": "noul",
            "instructions": f"Does the shopkeeper say that the item wanted costs {n} rupees, or agree when "
            "the agent says so?",
            "criteria": {
                "true": f"{n} rupees is this shop's price for it",
                "false": "It is a size, a quantity, a phone number, or the price of something else",
            },
        }
        for n in said
    }
    state = f"Item wanted: {item}\n\nPhone call:\n{transcript}"
    body = {"model": settings.PRISM_MODEL, "state": state, "questions": questions}
    try:
        p = await ask_prism(client, body, meter=meter)
        likeliest = max(said, key=lambda n: p[f"p{n}"])
        return likeliest if p[f"p{likeliest}"] >= 0.5 else None
    except (httpx.HTTPError, KeyError, ValueError):
        logger.warning("could not look for a price", exc_info=True)
        return None


def emit_verdict(record: CallRecord, verdict: Verdict) -> None:
    """The price comes from `record_price`, and only counts if they have the item."""
    record.log.emit(
        "verdict.set", lead_id=record.lead_id, call_id=record.call_id, has_item=verdict.has_item,
        p_yes=verdict.p_yes, price_inr=record.price_inr if verdict.has_item == "yes" else None,
        note=verdict.note,
    )  # fmt: skip
