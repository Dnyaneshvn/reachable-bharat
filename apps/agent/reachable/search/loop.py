"""Rings one shop after another until one has it, the list runs out, or the buyer says stop.

No LiveKit and no network here: the phone, the judge and the writer are passed in, so every way a search can
go is tested offline.
"""

import logging
import secrets
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Literal

from reachable import settings
from reachable.call.numbers import mask_phone
from reachable.call.record import CallRecord, Referral
from reachable.call.verdict import NOT_REACHED, Verdict, emit_verdict
from reachable.demo_town.town import HOME, TOWNS, TownShop, find, shops
from reachable.places import locate
from reachable.runlog import RunLog
from reachable.search.desk import Desk
from reachable.search.order import SearchOrder
from reachable.search.words import Finding, proposal

logger = logging.getLogger("reachable.search")

_NEEDED_BY = {
    "mr-IN": {"today": "आजच हवं", "tomorrow": "उद्यापर्यंत हवं", "week": "या आठवड्यात हवं"},
    "hi-IN": {"today": "आज ही चाहिए", "tomorrow": "कल तक चाहिए", "week": "इसी हफ़्ते चाहिए"},
    "en-IN": {"today": "Needed today", "tomorrow": "Needed by tomorrow", "week": "Needed this week"},
}


@dataclass
class Lead:
    id: str
    shop: TownShop
    called: bool = False
    verdict: Verdict = field(default=NOT_REACHED)
    price_inr: int | None = None
    reached: bool = False


Phone = Callable[[Lead, CallRecord], Awaitable[None]]
Judge = Callable[[CallRecord], Awaitable[Verdict]]
Writer = Callable[[list[Finding], bool], Awaitable[tuple[str, str]]]


class Search:
    def __init__(
        self, order: SearchOrder, log: RunLog, desk: Desk, *, phone: Phone, judge: Judge, write: Writer
    ) -> None:
        self.order, self.log, self.desk = order, log, desk
        self._phone, self._judge, self._write = phone, judge, write
        self._queue = [shops()[i] for i in order.shops]
        self._leads: dict[str, Lead] = {}  # by shop id
        self._lead_count = 0
        self._referred_by: dict[str, str] = {}  # shop id → lead id
        self._agreed: set[str] = set()  # towns the buyer said yes to
        self._calls = 0

    async def run(self) -> None:
        o = self.order
        origin = HOME.model_dump(exclude={"radius_km"})
        self.log.emit("run.started", buyer_lang=o.buyer_lang, origin=origin, synthetic_shopkeeper=True)
        needed = [_NEEDED_BY[o.brief.lang][o.brief.needed_by]] if o.brief.needed_by else []
        self.log.emit("brief.set", item=o.brief.item, item_en=o.brief.item_en, source="text",
                      must_have=[*o.brief.must_have, *needed], budget_inr=o.brief.budget_inr,
                      area={**HOME.model_dump(), "radius_km": o.max_distance_km})  # fmt: skip
        self._add_leads()
        # That was the plan. Nobody is rung before the buyer has seen it and said go.
        if not await self.desk.wait_for_go():
            self.log.emit("run.ended", reason="stopped")
            return
        reason = await self._search()
        if reason != "stopped":
            await self._sum_up(declined=reason == "declined")
        self.log.emit("run.ended", reason=reason)

    async def _search(self) -> Literal["found", "exhausted", "declined", "stopped"]:
        failures = 0
        while self._calls < settings.CALLS_PER_SEARCH:
            if self.desk.gone.is_set():
                return "stopped"
            lead = self._next()
            if lead is None:
                answer = await self._ask_to_go_further()
                if answer != "yes":
                    return answer
                continue
            if await self._call(lead):
                failures = 0
            else:
                failures += 1
                if failures == 2:  # the line is down, not the shops
                    return "stopped"
            if self._within_limits(lead):
                return "found"
        return "stopped" if self.desk.gone.is_set() else "exhausted"

    # --- who to ring ------------------------------------------------------------------------------------

    def _in_range(self, shop: TownShop) -> bool:
        return shop.road_km <= self.order.max_distance_km or shop.town in self._agreed

    def _next(self) -> Lead | None:
        """In the order planned, except that a shop somebody pointed us to jumps the queue."""
        leads = (self._leads.get(shop.id) for shop in self._queue)
        return next((lead for lead in leads if lead and not lead.called), None)

    def _add_leads(self) -> None:
        for shop in self._queue:
            if shop.id in self._leads or not self._in_range(shop):
                continue
            referred_by = self._referred_by.get(shop.id)
            self._lead_count += 1
            lead = self._leads[shop.id] = Lead(f"lead-{self._lead_count}", shop)
            self.log.emit("lead.added", lead_id=lead.id, shop=shop.event(), road_km=shop.road_km,
                          source="referral" if referred_by else "map", referred_by=referred_by)  # fmt: skip

    def _on_referral(self, by: Lead, referral: Referral) -> None:
        shop = find(referral.name, referral.name_local)
        if shop is None:
            # Nobody we have a number for. Worth telling the buyer, but there is nothing to ring.
            self._lead_count += 1
            told = {
                "id": f"told-{self._lead_count}", "name": referral.name, "name_local": referral.name_local,
                "place": locate(referral.place_hint).model_dump(),
                "phone_masked": mask_phone(referral.phone) if referral.phone else None,
            }  # fmt: skip
            self.log.emit("lead.added", lead_id=f"lead-{self._lead_count}", source="referral",
                          referred_by=by.id, shop={k: v for k, v in told.items() if v})  # fmt: skip
            return
        known = self._leads.get(shop.id)
        if shop.id == by.shop.id or (known and known.called):
            return
        self._queue = [shop, *(s for s in self._queue if s.id != shop.id)]
        self._referred_by.setdefault(shop.id, by.id)
        # Out of range it waits in the queue, and gets rung only if the buyer agrees to go there.
        self._add_leads()

    async def _ask_to_go_further(self) -> Literal["yes", "exhausted", "declined", "stopped"]:
        left = settings.CALLS_PER_SEARCH - self._calls
        beyond = [shop for shop in self._queue if not self._in_range(shop)]
        if not beyond:
            return "exhausted"
        town = min(beyond, key=lambda shop: shop.road_km).town
        there = [shop for shop in beyond if shop.town == town][:left]
        called = [lead for lead in self._leads.values() if lead.called]
        words = {
            "town": town, "km": max(shop.road_km for shop in there), "new": len(there),
            "called": len(called), "silent": sum(not lead.reached for lead in called),
        }  # fmt: skip
        proposal_id = f"prop_{secrets.token_urlsafe(8)}"
        self.log.emit("proposal.raised", proposal_id=proposal_id, kind="widen_area",
                      message=proposal(self.order.buyer_lang, **words), message_en=proposal("en-IN", **words),
                      to_area=TOWNS[town].model_dump(), new_leads=len(there))  # fmt: skip
        accepted = await self.desk.ask(proposal_id)
        if accepted is None:
            return "stopped"
        self.log.emit("proposal.answered", proposal_id=proposal_id, accepted=accepted)
        if not accepted:
            return "declined"
        self._agreed.add(town)
        self._add_leads()
        return "yes"

    # --- one shop ---------------------------------------------------------------------------------------

    async def _call(self, lead: Lead) -> bool:
        """False if the call itself broke. A shop that doesn't answer is not a broken call."""
        self._calls += 1
        lead.called = True
        record = CallRecord(self.log, f"call-{self._calls}", lead.id,
                            on_referral=lambda referral: self._on_referral(lead, referral))  # fmt: skip
        record.start()
        worked = True
        try:
            await self._phone(lead, record)
        except Exception:
            logger.exception("the call failed")
            worked = False
            if not record.ended:
                record.status("failed")
        record.end()
        lead.reached = record.reached
        lead.verdict = await self._judge(record)
        if lead.verdict.has_item == "yes":
            lead.price_inr = record.price_inr
        emit_verdict(record, lead.verdict)
        return worked

    def _within_limits(self, lead: Lead) -> bool:
        if lead.verdict.has_item != "yes":
            return False
        limit = self.order.brief.budget_inr
        # With a limit, a shop that never named its price might be over it. Keep looking.
        return limit is None or (lead.price_inr is not None and lead.price_inr <= limit)

    # --- the end ----------------------------------------------------------------------------------------

    async def _sum_up(self, *, declined: bool) -> None:
        called = [lead for lead in self._leads.values() if lead.called]
        text, text_en = await self._write([self._finding(lead) for lead in called], declined)
        have = [lead for lead in called if lead.verdict.has_item == "yes"]
        have.sort(key=lambda lead: not self._within_limits(lead))
        picks = [
            {"lead_id": lead.id, "price_inr": lead.price_inr, "road_km": lead.shop.road_km} for lead in have
        ]
        self.log.emit("summary.ready", lang=self.order.buyer_lang, text=text, text_en=text_en,
                      picks=[{k: v for k, v in pick.items() if v is not None} for pick in picks])  # fmt: skip

    def _finding(self, lead: Lead) -> Finding:
        if lead.verdict.has_item == "yes":
            if self._within_limits(lead):
                result = "has it"
            else:
                result = "has it, but over the price limit" if lead.price_inr else "has it, price not told"
        elif lead.verdict.has_item == "no":
            result = "doesn't have it"
        else:
            result = "answered, but it stayed unclear" if lead.reached else "never answered"
        shop = lead.shop
        return Finding(shop.name, shop.name_local, shop.place.name, shop.road_km, result, lead.price_inr,
                       lead.verdict.note)  # fmt: skip
