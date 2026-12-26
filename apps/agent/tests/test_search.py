"""Every way a search can go, with scripted shops: no network, no LiveKit."""

import asyncio
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import pytest

from reachable import settings
from reachable.brief import Brief
from reachable.call.record import CallRecord
from reachable.call.verdict import NOT_REACHED, Verdict
from reachable.runlog import RunLog
from reachable.search.desk import Desk
from reachable.search.loop import Lead, Search
from reachable.search.order import SearchOrder
from reachable.search.words import Finding, _facts, plain_summary


@dataclass(frozen=True)
class Says:
    has: bool
    price: int | None = None
    refers: str | None = None


NO, SILENT, BROKEN = Says(False), "silent", "broken"
NEAR = ["suyog-mattress", "tanmay-general", "varad-bedding"]
FAR = ["suyash-spares", "nirdhar-surgical", "anvay-surgical"]


class Town:
    """Runs a search against `script` (shop id → what it does) and keeps what happened."""

    def __init__(self, tmp_path: Path) -> None:
        self.log = RunLog("run_test", tmp_path)
        self.desk = Desk()
        self.rang: list[str] = []
        self.findings: list[Finding] = []

    async def search(
        self,
        script: dict[str, Says | str],
        shops: list[str] = NEAR,
        *,
        budget: int | None = None,
        distance: float = 5,
        buyer: Callable[[], None] | bool | None = None,
        start: bool = True,
    ) -> str:
        """`buyer` is their answer to any proposal, or what happens instead of an answer."""

        async def phone(lead: Lead, record: CallRecord) -> None:
            self.rang.append(lead.shop.id)
            does = script.get(lead.shop.id, NO)
            if does == BROKEN:
                raise ConnectionError
            record.status("ringing")
            if isinstance(does, str):
                record.status("no_answer")
                return
            record.status("connected")
            record.agent_turn(record.new_turn(), "AI असिस्टंट बोलतेय. आहे का?", "mr-IN", final=True)
            record.shop_turn("हो" if does.has else "नाही", "mr-IN", final=True)
            record.record_availability(does.has)
            if does.price:
                record.record_price(does.price)
            if does.refers:
                record.record_referral(does.refers)

        async def judge(record: CallRecord) -> Verdict:
            if not record.reached:
                return NOT_REACHED
            return Verdict("yes", 0.97) if record.has_item == "yes" else Verdict("no", 0.03)

        async def write(findings: list[Finding], declined: bool) -> tuple[str, str]:
            self.findings = findings
            return tuple(plain_summary(to, findings, declined=declined) for to in ("mr-IN", "en-IN"))

        order = SearchOrder(
            brief=Brief(item="मच्छरदाणी", budget_inr=budget), buyer_lang="mr-IN", max_distance_km=distance,
            shops=shops,
        )  # fmt: skip
        search = Search(order, self.log, self.desk, phone=phone, judge=judge, write=write)
        if start:
            self.desk.handle({"type": "start"})
        running = asyncio.create_task(search.run())
        answered = 0
        while not running.done():
            await asyncio.sleep(0)
            asked = self.of("proposal.raised")
            if len(asked) > answered and buyer is not None:
                answered += 1
                if callable(buyer):
                    buyer()
                else:
                    self.desk.handle(
                        {"type": "answer", "proposal_id": asked[-1].proposal_id, "accepted": buyer}
                    )
        await running
        return self.log.events[-1].reason

    def of(self, type_: str) -> list:
        return [event for event in self.log.events if event.type == type_]

    def leads(self) -> dict[str, str]:
        return {event.lead_id: event.shop.id for event in self.of("lead.added")}

    def verdicts(self) -> dict[str, str]:
        return {self.leads()[v.lead_id]: v.has_item for v in self.of("verdict.set")}


@pytest.fixture
def town(tmp_path: Path) -> Town:
    return Town(tmp_path)


async def test_found_at_the_first_shop(town: Town) -> None:
    assert await town.search({"suyog-mattress": Says(True, 1200)}, budget=1500) == "found"
    assert town.rang == ["suyog-mattress"]
    assert [e.type for e in town.log.events[:5]] == ["run.started", "brief.set"] + ["lead.added"] * 3
    assert town.log.events[0].synthetic_shopkeeper is True
    (summary,) = town.of("summary.ready")
    assert [(p.lead_id, p.price_inr, p.road_km) for p in summary.picks] == [("lead-1", 1200, 0.8)]
    assert "₹1,200" in summary.text and "₹1,200" in summary.text_en


async def test_a_referral_is_rung_next(town: Town) -> None:
    script = {"suyog-mattress": Says(False, refers="Shindi Trader"), "shinde-traders": Says(True, 1350)}
    assert await town.search(script, budget=1500) == "found"
    assert town.rang == ["suyog-mattress", "shinde-traders"]
    lead = town.of("lead.added")[-1]
    assert (lead.shop.name, lead.source, lead.referred_by) == ("Shinde Traders", "referral", "lead-1")
    types = [e.type for e in town.log.events]
    assert types.index("referral.captured") == len(types) - 1 - types[::-1].index("lead.added") - 1


async def test_a_referral_to_a_shop_already_planned_moves_it_up(town: Town) -> None:
    script = {"suyog-mattress": Says(False, refers="Varad Bedding"), "varad-bedding": Says(True)}
    assert await town.search(script) == "found"
    assert town.rang == ["suyog-mattress", "varad-bedding"]
    assert len(town.leads()) == 3


async def test_shops_that_refer_to_each_other_are_rung_once(town: Town) -> None:
    script = {"suyog-mattress": Says(False, refers="Varad Bedding House"),
              "varad-bedding": Says(False, refers="Suyog Mattress")}  # fmt: skip
    assert await town.search(script) == "exhausted"
    assert sorted(town.rang) == sorted(NEAR)


async def test_a_referral_nobody_can_place_is_told_but_not_rung(town: Town) -> None:
    script = {"suyog-mattress": Says(False, refers="Patil Kirana")}
    assert await town.search(script, NEAR[:1]) == "exhausted"
    assert town.rang == ["suyog-mattress"]
    assert town.of("lead.added")[-1].shop.name == "Patil Kirana"


async def test_nobody_answers(town: Town) -> None:
    assert await town.search(dict.fromkeys(NEAR, SILENT)) == "exhausted"
    assert set(town.verdicts().values()) == {"unknown"}
    assert all(v.p_yes is None for v in town.of("verdict.set"))
    assert {f.result for f in town.findings} == {"never answered"}
    text_en = town.of("summary.ready")[0].text_en
    assert "don't know whether" in text_en and "None of the shops" not in text_en


async def test_it_asks_before_going_further_and_goes_when_told_to(town: Town) -> None:
    town_script = {"suyog-mattress": SILENT, "anvay-surgical": Says(True, 1850)}
    assert await town.search(town_script, NEAR + FAR, buyer=True) == "found"
    types = [e.type for e in town.log.events]
    asked = types.index("proposal.raised")
    assert types[asked + 1] == "proposal.answered"
    assert types.count("proposal.raised") == 1
    raised = town.of("proposal.raised")[0]
    assert (raised.to_area.name, raised.new_leads) == ("Baramati", 3)
    assert "about 25 km" in raised.message_en and "One didn't pick up" in raised.message_en
    # Nobody out there is even listed before the buyer agrees.
    before = {e.shop.id for e in town.log.events[:asked] if e.type == "lead.added"}
    assert before == set(NEAR)
    assert town.rang == NEAR + FAR


async def test_the_buyer_says_no(town: Town) -> None:
    assert await town.search({}, NEAR + FAR, buyer=False) == "declined"
    assert town.rang == NEAR
    after = [e.type for e in town.log.events[-3:]]
    assert after == ["proposal.answered", "summary.ready", "run.ended"]


async def test_a_referral_out_of_range_waits_for_the_buyer(town: Town) -> None:
    script = {"suyog-mattress": Says(False, refers="Anvay Surgical"), "anvay-surgical": Says(True)}
    assert await town.search(script, NEAR + FAR, buyer=True) == "found"
    assert town.rang == [*NEAR, "anvay-surgical"]  # first among the far ones
    assert town.of("lead.added")[-3].source == "referral"


async def test_the_buyer_leaves_during_the_question(town: Town) -> None:
    assert await town.search({}, NEAR + FAR, buyer=town.desk.gone.set) == "stopped"
    assert town.of("proposal.answered") == [] and town.of("summary.ready") == []


async def test_too_expensive_keeps_going(town: Town) -> None:
    script = {"suyog-mattress": Says(True, 1800), "varad-bedding": Says(True, 1400)}
    assert await town.search(script, budget=1500) == "found"
    assert town.rang == NEAR
    assert town.verdicts()["suyog-mattress"] == "yes"
    picks = town.of("summary.ready")[0].picks
    assert [p.price_inr for p in picks] == [1400, 1800]  # the one within the limit first


async def test_only_an_expensive_one_is_not_found_but_told(town: Town) -> None:
    assert await town.search({"suyog-mattress": Says(True, 1800)}, budget=1500) == "exhausted"
    assert "over your limit" in town.of("summary.ready")[0].text_en


async def test_a_price_nobody_told_is_not_within_a_limit(town: Town) -> None:
    assert await town.search({"suyog-mattress": Says(True)}, NEAR[:1], budget=1500) == "exhausted"
    assert town.findings[0].result == "has it, price not told"


async def test_a_short_distance_leaves_nearby_shops_for_the_question(town: Town) -> None:
    script = {"varad-bedding": Says(True)}
    assert await town.search(script, distance=1, buyer=True) == "found"
    raised = town.of("proposal.raised")[0]
    assert (raised.to_area.name, raised.new_leads) == ("Phaltan", 1)
    assert town.of("brief.set")[0].area.radius_km == 1


async def test_eight_calls_at_most(town: Town, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "CALLS_PER_SEARCH", 4)
    assert await town.search({}, NEAR + FAR, buyer=True) == "exhausted"
    assert len(town.rang) == 4
    assert town.of("proposal.raised")[0].new_leads == 1  # it asks only for the calls it has left


async def test_one_broken_call_is_not_a_no_and_two_end_it(town: Town) -> None:
    assert await town.search({"suyog-mattress": BROKEN, "tanmay-general": BROKEN}) == "stopped"
    assert town.verdicts() == {"suyog-mattress": "unknown", "tanmay-general": "unknown"}
    assert [e.status for e in town.of("call.status")].count("failed") == 2


async def test_nobody_is_rung_before_start(town: Town) -> None:
    waiting = asyncio.create_task(town.search({"suyog-mattress": Says(True)}, start=False))
    await asyncio.sleep(0.01)
    assert town.rang == [] and len(town.leads()) == 3
    town.desk.handle({"type": "start"})
    assert await waiting == "found"


async def test_stopping_before_start(town: Town) -> None:
    town.desk.handle({"type": "stop"})
    assert await town.search({}, start=False) == "stopped" and town.rang == []


async def test_stopping_instead_of_answering(town: Town) -> None:
    shops = [*NEAR, "nirdhar-surgical"]
    assert await town.search({}, shops, buyer=lambda: town.desk.handle({"type": "stop"})) == "stopped"
    assert town.of("proposal.answered") == [] and "nirdhar-surgical" not in town.rang


def test_plain_summary_never_turns_silence_into_a_no() -> None:
    shop = ("Varad Bedding House", "वरद बेडिंग हाऊस", "Ring Road", 1.3)
    for lang in ("mr-IN", "hi-IN", "en-IN"):
        silent = plain_summary(lang, [Finding(*shop, "never answered")], declined=False)
        no = plain_summary(lang, [Finding(*shop, "doesn't have it")], declined=False)
        assert silent and no and silent != no
        assert no not in silent


def test_the_summary_is_not_told_what_it_would_ramble_about() -> None:
    no = Finding("Anushka Medical", "अनुष्का मेडिकल", "Ring Road", 0.9, "doesn't have it")
    has = Finding("Anvay Surgical", "अन्वय सर्जिकल", "Bhigwan Chowk", 25.2, "has it", 1850)
    facts = _facts("walker", [no, has], limit=None)
    assert "Anushka" not in facts and "Bhigwan" not in facts and "25.2" in facts
    facts = _facts("walker", [no], limit=None)
    assert "Anushka" in facts and "0.9" not in facts
