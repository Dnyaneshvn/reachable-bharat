"""Puts the questions from `clarify.py` to the buyer, before the search. Runs in the worker."""

import logging
from collections.abc import Awaitable, Callable
from typing import Any

from reachable.call.numbers import NumberMask, digits_in
from reachable.runlog import RunLog
from reachable.search.desk import SKIPPED, Desk
from reachable.search.order import NotAnItem, SearchOrder

logger = logging.getLogger("reachable.search")

Said = list[tuple[str, str]]
Replan = Callable[[SearchOrder, Said], Awaitable[SearchOrder]]


async def ask_buyer(order: SearchOrder, log: RunLog, desk: Desk, replan: Replan) -> SearchOrder | None:
    """Asks the order's questions one at a time, and plans again if an answer changes what to ask shops for.
    None if the buyer left."""
    said: Said = []
    size = None
    limits: dict[str, Any] = {}
    for question in order.questions:
        log.emit("brief.question", question_id=question.id, about=question.about, text=question.text,
                 text_en=question.text_en,
                 options=[o.model_dump(include={"id", "label", "label_en"}) for o in question.options],
                 )  # fmt: skip
        reply = await desk.ask_question(question.id)
        if reply is None:
            return None
        if reply is SKIPPED:
            log.emit("brief.answer", question_id=question.id, answer=None)
            break
        option = next((o for o in question.options if o.id == reply.get("option_id")), None)
        typed = str(reply.get("text") or "")
        if len(digits_in(typed)) >= 7:  # a price can have five
            typed = NumberMask()(typed)
        log.emit("brief.answer", question_id=question.id, answer=option.label if option else typed,
                 option_id=option.id if option else None)  # fmt: skip
        if option is None:
            said.append((question.text_en or question.text, typed))
        elif option.limit:
            limits["budget_inr"] = option.limit
        elif option.needed_by:
            limits["needed_by"] = option.needed_by
        elif question.about == "size" and option.id != "any":
            said.append((question.text_en or question.text, option.label_en or option.label))
        if question.about == "size" and (option is None or option.id != "any"):
            size = option.label if option else typed
    order = _with(order, **limits)
    if not said:
        return order
    planned = order
    try:
        # A new plan doesn't know whether the request was typed, spoken or photographed.
        planned = (await replan(order, said)).model_copy(update={"source": order.source})
    except (RuntimeError, NotAnItem):
        logger.warning("could not plan with the answers", exc_info=True)
    before, after = order.brief, planned.brief
    if size and (after.item, after.must_have) == (before.item, before.must_have):
        # The plan took no notice, so the agent asks the shop for it, in the buyer's own words.
        return _with(planned, must_have=[*after.must_have, size])
    return planned


def _with(order: SearchOrder, **changes: Any) -> SearchOrder:  # noqa: ANN401
    return order.model_copy(update={"brief": order.brief.model_copy(update=changes)})
