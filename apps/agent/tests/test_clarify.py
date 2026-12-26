"""What the buyer is asked before a search, and what becomes of the answers."""

import asyncio
from pathlib import Path
from typing import Any

import pytest

from reachable.brief import Brief
from reachable.call.language import scripts
from reachable.runlog import RunLog
from reachable.search.ask import ask_buyer
from reachable.search.clarify import _ANY_SIZE, _DATE, _PRICE, questions
from reachable.search.desk import Desk
from reachable.search.loop import begin
from reachable.search.order import NotAnItem, SearchOrder
from reachable.spoken import SCRIPT, SPOKEN

COOKER = {
    "size_given": "", "size_matters": True, "size_question": "What size?", "size_question_en": "What size?",
    "size_options": [{"label": s, "label_en": s} for s in ("3 litre", "5 litre")],
    "price_given": "", "price_from": 600, "price_to": 2500,
    "date_given": "", "date_matters": True,
}  # fmt: skip
BRIEF = Brief(item="cooker", item_en="cooker", lang="en-IN")


def about(gaps: dict[str, Any], brief: Brief = BRIEF) -> list[str]:
    return [question.about for question in questions(gaps, brief, "en-IN")]


def test_only_what_is_missing() -> None:
    assert about(COOKER) == ["size", "budget", "needed_by"]
    # 105B sometimes says a thing is both given and missing. Given wins.
    assert about({**COOKER, "size_given": "5 litre"}) == ["budget", "needed_by"]
    assert about(COOKER, BRIEF.model_copy(update={"budget_inr": 900, "needed_by": "today"})) == ["size"]
    # The date alone is not worth a question.
    assert about({**COOKER, "size_given": "5 litre", "price_given": "under 900"}) == []


@pytest.mark.parametrize(
    "broken",
    [
        {}, {"size_matters": True}, {**COOKER, "size_options": [], "price_to": 500},
        {**COOKER, "size_question": "कौन सा?", "price_from": 0},
        {"price_from": 900, "price_to": 1000}, {"price_from": 100, "price_to": "many"},
    ],
)  # fmt: skip
def test_a_useless_answer_from_the_model_asks_nothing(broken: dict[str, Any]) -> None:
    assert about(broken) == []


@pytest.mark.parametrize("lang", SPOKEN)
def test_every_language_has_its_own_words(lang: str) -> None:
    price, date = _PRICE[lang], _DATE[lang]
    for text in (_ANY_SIZE[lang], *price, date[0], *date[1].values()):
        assert set(scripts(text.replace("{n}", ""))) <= {SCRIPT[lang].upper()}
    assert "{n}" in price[1]
    asked = questions({**COOKER, "size_matters": False}, BRIEF, lang)
    assert [len(q.options) for q in asked] == [3, 3]
    assert "₹1,000" in asked[0].options[0].label and asked[0].options[0].label_en == "Up to ₹1,000"


ORDER = SearchOrder(
    brief=BRIEF, buyer_lang="en-IN", max_distance_km=5, shops=["gharkul-home"], text="cooker",
    source="voice",
    questions=questions(COOKER, BRIEF, "en-IN"),
)  # fmt: skip


async def answer(tmp_path: Path, *replies: dict[str, Any], replan: Any = None) -> tuple[Any, Any, list]:  # noqa: ANN401
    log, desk, planned = RunLog("run_test", tmp_path), Desk(), []

    async def plan_again(order: SearchOrder, said: list) -> SearchOrder:
        planned.append((order.brief.budget_inr, order.brief.needed_by, said))
        if replan:
            raise replan
        brief = order.brief.model_copy(update={"item": "5 litre cooker"})
        return order.model_copy(update={"brief": brief, "source": "text"})

    begin(log, ORDER)
    asking = asyncio.create_task(ask_buyer(ORDER, log, desk, plan_again))
    for reply in replies:
        for _ in range(5):
            await asyncio.sleep(0)
        desk.handle(reply)
    return await asyncio.wait_for(asking, 2), log.events, planned


def reply(question: str, **what: str) -> dict[str, Any]:
    return {"type": "reply", "question_id": question, **what}


async def test_the_answers_become_limits(tmp_path: Path) -> None:
    order, events, planned = await answer(
        tmp_path, reply("q-size", option_id="size-2"), reply("q-price", option_id="up-to-1000"),
        reply("q-date", option_id="week"),
    )  # fmt: skip
    assert [e.type for e in events] == ["run.started"] + ["brief.question", "brief.answer"] * 3
    assert [e.answer for e in events if e.type == "brief.answer"] == ["5 litre", "Up to ₹1,000", "This week"]
    assert (order.brief.item, order.brief.budget_inr, order.brief.needed_by) == (
        "5 litre cooker",
        1000,
        "week",
    )
    assert planned == [(1000, "week", [("What size?", "5 litre")])]  # once, at the end
    assert order.source == "voice"  # the new plan would have said "text"


async def test_an_answer_that_needs_no_understanding_plans_nothing_again(tmp_path: Path) -> None:
    order, _, planned = await answer(
        tmp_path, reply("q-size", option_id="any"), reply("q-price", option_id="any"),
        reply("q-date", option_id="today"),
    )  # fmt: skip
    assert planned == [] and order.brief == BRIEF.model_copy(update={"needed_by": "today"})


async def test_search_anyway(tmp_path: Path) -> None:
    order, events, planned = await answer(tmp_path, reply("q-size", option_id="any"), {"type": "skip"})
    assert [(e.question_id, e.answer) for e in events if e.type == "brief.answer"] == [
        ("q-size", "Any is fine"), ("q-price", None),
    ]  # fmt: skip
    assert events[-1].type == "brief.answer" and planned == [] and order.brief == BRIEF


async def test_their_own_words(tmp_path: Path) -> None:
    typed = reply("q-price", text="25000 is fine, call 98230 45678")
    _, events, planned = await answer(
        tmp_path, reply("q-size", text="for ten people"), typed, {"type": "skip"}
    )
    answers = [e for e in events if e.type == "brief.answer"]
    assert answers[0].answer == "for ten people" and answers[0].option_id is None
    assert "45678" not in answers[1].answer
    assert [said for _, said in planned[0][2]] == ["for ten people", answers[1].answer]


@pytest.mark.parametrize("broken", [RuntimeError("down"), NotAnItem("x")])
async def test_an_answer_is_not_lost_if_planning_fails(tmp_path: Path, broken: Exception) -> None:
    order, *_ = await answer(tmp_path, reply("q-size", option_id="size-1"), {"type": "skip"}, replan=broken)
    assert order.brief.must_have == ["3 litre"] and order.shops == ORDER.shops


async def test_leaving_instead(tmp_path: Path) -> None:
    order, events, _ = await answer(tmp_path, {"type": "stop"})
    assert order is None and events[-1].type == "brief.question"


async def test_a_size_the_planner_ignores_is_still_asked_for(tmp_path: Path) -> None:
    log, desk = RunLog("run_test", tmp_path), Desk()

    async def same_again(order: SearchOrder, _: list) -> SearchOrder:
        return order

    asking = asyncio.create_task(ask_buyer(ORDER, log, desk, same_again))
    for given in (reply("q-size", text="for ten"), reply("q-price", text="cheap"), {"type": "skip"}):
        for _ in range(5):
            await asyncio.sleep(0)
        desk.handle(given)
    assert (await asking).brief.must_have == ["for ten"]
