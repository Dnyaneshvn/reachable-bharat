"""Writes the words around a saved run again, after a change to how they are written:
`uv run --project apps/agent scripts/redo_words.py pune-budget [--summary]`.

The calls stay as they were: only the English under each turn changes, and with `--summary` the summary, from
the same calls. Prints what changed. Costs a few rupees at most.
"""

import argparse
import asyncio
import logging
import sys
from typing import Any

import httpx
from reachable import settings
from reachable.call.language import scripts
from reachable.gloss import gloss
from reachable.runlog import dump_event, read_events
from reachable.search.words import UNCONFIRMED, Finding, summary
from reachable.usage import Meter


def findings(events: list[Any]) -> list[Finding]:
    """What `search/loop.py` had in hand when it asked for the summary."""
    shops = {e.lead_id: e for e in events if e.type == "lead.added"}
    limit = next(e for e in reversed(events) if e.type == "brief.set").budget_inr
    reached = {e.call_id: e.reached for e in events if e.type == "call.ended"}
    found = []
    for v in (e for e in events if e.type == "verdict.set"):
        if v.has_item == "yes":
            over = limit is not None and v.price_inr is not None and v.price_inr > limit
            result = "has it, but over the price limit" if over else "has it" if v.price_inr else UNCONFIRMED
        elif v.has_item == "no":
            result = "doesn't have it"
        else:
            result = "answered, but it stayed unclear" if reached[v.call_id] else "never answered"
        lead = shops[v.lead_id]
        found.append(Finding(lead.shop.name, lead.shop.name_local or lead.shop.name, lead.shop.place.name,
                             lead.road_km, result, v.price_inr, v.note))  # fmt: skip
    return found


async def main(name: str, again: bool) -> None:
    path = settings.RECORDED / f"{name}.jsonl"
    events, meter = read_events(path), Meter()
    if not events:
        sys.exit(f"No run called {name}.")
    turns = [e for e in events if e.type == "call.turn" and e.final and e.lang != "en-IN" and scripts(e.text)]
    async with httpx.AsyncClient() as client:
        different = {turn.text: turn for turn in turns}
        lines = await asyncio.gather(*(gloss(turn, client, meter) for turn in different.values()))
        english = dict(zip(different, lines, strict=True))
        for i, e in enumerate(events):
            if e in turns and e.gloss_en != english[e.text]:
                print(f"{e.turn_id}  {e.text}\n    was {e.gloss_en}\n    now {english[e.text]}")
                events[i] = e.model_copy(update={"gloss_en": english[e.text]})
            elif e.type == "summary.ready" and again:
                brief = next(b for b in reversed(events) if b.type == "brief.set")
                item = " / ".join(filter(None, (brief.item, brief.item_en)))
                declined = any(p.type == "proposal.answered" and not p.accepted for p in events)
                text, text_en = await summary(e.lang, item, findings(events), client, meter,
                                              declined=declined, limit=brief.budget_inr)  # fmt: skip
                print(f"summary\n    was {e.text}\n        {e.text_en}\n    now {text}\n        {text_en}")
                events[i] = e.model_copy(update={"text": text, "text_en": text_en})
    path.write_text("\n".join(map(dump_event, events)) + "\n", encoding="utf-8")
    print(f"₹{meter.rupees('agent'):.2f}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("name")
    parser.add_argument("--summary", action="store_true", help="the summary too")
    options = parser.parse_args()
    logging.basicConfig(format="%(message)s")
    logging.getLogger("reachable").setLevel(logging.INFO)
    asyncio.run(main(options.name, options.summary))
