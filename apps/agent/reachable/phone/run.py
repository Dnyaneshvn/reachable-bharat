"""A call to a phone, as a run: the same events as a search with one shop, written by the API.

The events of one run come in several requests: when the call is placed, from each tool Voice Agents calls,
and from its webhook at the end. Each loads what is there and goes on from the last `seq`. Requests for one
run are taken one at a time in each process. Two instances writing the same run at the same moment would
collide on `seq`, and the store keeps the first; nothing in a two-minute call has made that likely yet.
"""

import asyncio
import json
import logging
import re
from datetime import UTC, datetime
from typing import Any, Literal

import httpx

from reachable.call.record import CallRecord
from reachable.call.verdict import NOT_REACHED, Verdict, judge_twice, price_told
from reachable.events import (
    BriefSet,
    CallStarted,
    Lang,
    LeadAdded,
    Place,
    ProposalRaised,
    RunEvent,
    RunStarted,
    Speaker,
)
from reachable.langdetect import guess
from reachable.phone.referral import call_it
from reachable.places import Resolved, locate, resolve
from reachable.runlog import RunLog
from reachable.store import Store
from reachable.usage import Meter

logger = logging.getLogger("reachable.phone")

CALL, LEAD, SHOP = "call-1", "lead-1", "phone"
_locks: dict[str, asyncio.Lock] = {}


def lock(run_id: str) -> asyncio.Lock:
    return _locks.setdefault(run_id, asyncio.Lock())


class PhoneRun:
    def __init__(self, store: Store, run_id: str, events: list[RunEvent]) -> None:
        self.store, self.run_id = store, run_id
        self._lines: list[str] = []
        self.log = RunLog(run_id, store.log_directory, self._lines.append)
        self.log.events = list(events)

    @classmethod
    async def load(cls, store: Store, run_id: str) -> "PhoneRun | None":
        """None unless it is a run of a call to a phone, and still kept."""
        if not re.fullmatch(r"run_[A-Za-z0-9_-]{1,60}", run_id):
            return None
        events = await store.read(run_id)
        if not events:
            return None
        run = cls(store, run_id, events)
        first = run._first(LeadAdded)
        return (
            run if first and first.shop.id.startswith(SHOP) else None
        )  # "phone", or "phone-osm-n…" for a shop

    async def save(self) -> None:
        """With files, the log has written them already, and `add` does nothing."""
        if self._lines:
            lines, self._lines = self._lines, []
            await self.store.add(self.run_id, lines)

    def _first[E](self, kind: type[E]) -> E | None:
        return next((e for e in self.log.events if isinstance(e, kind)), None)

    def has(self, type_: str) -> bool:
        return any(e.type == type_ for e in self.log.events)

    @property
    def lang(self) -> Lang:
        started = self._first(RunStarted)
        return started.buyer_lang if started else "hi-IN"

    @property
    def brief(self) -> BriefSet:
        found = self._first(BriefSet)
        if found is None:
            raise ValueError("a phone run without a brief")
        return found

    def seconds_since_placed(self) -> float:
        started = self._first(CallStarted)
        if started is None:
            return 0.0
        return (datetime.now(UTC) - datetime.fromisoformat(started.at)).total_seconds()

    @property
    def ended(self) -> bool:
        return self.has("run.ended")

    @property
    def call_over(self) -> bool:
        """The run may still wait for the buyer's answer to a referral (`propose_referrals`)."""
        return self.has("call.ended")

    def connected(self) -> None:
        if not any(e.type == "call.status" and e.status == "connected" for e in self.log.events):
            self.log.emit("call.status", call_id=CALL, status="connected")

    def referral(self, name: str, place_hint: str | None) -> bool:
        """As when the agent calls `record_referral` in a search. The same shop again with another place is
        the shopkeeper correcting it, after the agent said it back. False if nothing changed.

        Only our own landmarks here: the tool's reply is waited for. Photon and 105B come at the end of the
        call (`propose_referrals`)."""
        name, place = name.strip(), (place_hint or "").strip() or None
        known = [e for e in self.log.events if e.type == "referral.captured"]
        if not name:
            return False
        if same := next((n for n, e in enumerate(known, 1) if e.name.casefold() == name.casefold()), None):
            lead_id = f"{LEAD}-r{same}"
            if not place or place == self.heard().get(lead_id):
                return False
        else:
            self.log.emit("referral.captured", call_id=CALL, from_lead_id=LEAD, name=name, place_hint=place)
            lead_id = f"{LEAD}-r{len(known) + 1}"
        where = locate(place, self.brief.area)
        shop = {"id": lead_id.replace("lead", "shop"), "name": name, "place": where.model_dump()}
        self.log.emit("lead.added", lead_id=lead_id, source="referral", referred_by=LEAD, shop=shop)
        return True

    def heard(self) -> dict[str, str | None]:
        """Each referred lead's place as the shopkeeper's words were heard; the latest, if corrected."""
        heard: dict[str, str | None] = {}
        for n, e in enumerate((e for e in self.log.events if e.type == "referral.captured"), 1):
            heard[f"{LEAD}-r{n}"] = e.place_hint
        seen: set[str] = set()
        for e in self.log.events:
            if e.type == "lead.added" and e.lead_id in heard:
                if e.lead_id in seen:  # added again: corrected
                    heard[e.lead_id] = e.shop.place.name
                seen.add(e.lead_id)
        return heard

    def hint(self, has_item: bool | None, price_inr: int | None) -> None:
        """What the agent says it heard. Voice Agents' tools get no transcript (its tool editor has no such
        variable, 27 Dec 2026), so this is a guess, kept apart from the verdict until the call ends."""
        has = "unknown" if has_item is None else "yes" if has_item else "no"
        self.log.emit("verdict.hint", lead_id=LEAD, call_id=CALL, has_item=has, price_inr=price_inr)

    def hinted_price(self) -> int | None:
        hints = [e for e in self.log.events if e.type == "verdict.hint"]
        return hints[-1].price_inr if hints else None

    def verdict(self, verdict: Verdict, price_inr: int | None) -> None:
        self.log.emit(
            "verdict.set", lead_id=LEAD, call_id=CALL, has_item=verdict.has_item, p_yes=verdict.p_yes,
            price_inr=price_inr if verdict.has_item == "yes" else None, note=verdict.note,
        )  # fmt: skip

    def finish(
        self,
        status: Literal["connected", "no_answer", "busy", "failed"],
        turns: list[tuple[Speaker, str]],
        duration_s: float | None,
        judged: tuple[Verdict, int | None] | None = None,
    ) -> None:
        """The end of the call, from the webhook, in a search's order: the turns, the end, the verdict. The
        verdict is `judged`, from the transcript; without one it is unknown, whatever the agent hinted."""
        if status == "connected":
            self.connected()
            for n, (speaker, text) in enumerate(turns, 1):
                self.log.emit("call.turn", call_id=CALL, turn_id=f"{CALL}-v{n}", speaker=speaker, text=text,
                              lang=lang_of(text, self.lang), final=True)  # fmt: skip
        else:
            self.log.emit("call.status", call_id=CALL, status=status)
        reached = status == "connected" and any(speaker == "shop" for speaker, _ in turns)
        self.log.emit("call.ended", call_id=CALL, duration_s=round(duration_s or 0), reached=reached)
        if not self.has("verdict.set"):
            if judged and reached:
                self.verdict(*judged)
            elif status == "connected" and not turns:
                self.verdict(Verdict("unknown", None, "No transcript came back from the call."), None)
            else:
                self.verdict(NOT_REACHED, None)  # never reached is not "doesn't have it"

    def open_referrals(self) -> list[ProposalRaised]:
        """The buyer still has to say yes or no to these, and where."""
        return [
            e
            for e in self.log.events
            if e.type == "proposal.raised" and e.proposal_id in self._open_proposals()
        ]

    def _open_proposals(self) -> list[str]:
        answered = {e.proposal_id for e in self.log.events if e.type == "proposal.answered"}
        return [
            e.proposal_id
            for e in self.log.events
            if e.type == "proposal.raised" and e.proposal_id not in answered
        ]

    def close(self) -> None:
        """Ends the run, unless the buyer still has a referral to answer."""
        if self.ended or self._open_proposals():
            return
        found = any(e.type == "verdict.set" and e.has_item == "yes" for e in self.log.events)
        declined = any(e.type == "proposal.answered" and not e.accepted for e in self.log.events)
        self.log.emit("run.ended", reason="found" if found else "declined" if declined else "exhausted")

    def _lead(self, lead_id: str) -> LeadAdded | None:
        return next(
            (e for e in reversed(self.log.events) if e.type == "lead.added" and e.lead_id == lead_id), None
        )

    def _move(self, lead: LeadAdded, place: Place) -> None:
        if place != lead.shop.place:
            shop = {**lead.shop.model_dump(), "place": place.model_dump()}
            self.log.emit("lead.added", lead_id=lead.lead_id, source="referral", referred_by=LEAD, shop=shop)

    async def propose_referrals(self, client: httpx.AsyncClient, meter: Meter | None = None) -> None:
        """At the end of the call: where each referred shop is, for the buyer to confirm or correct before
        anybody rings it. Photon and 105B may take seconds, which the agent's tool couldn't wait for."""
        for lead_id, heard in self.heard().items():
            lead = self._lead(lead_id)
            if lead is None or any(
                e.type == "proposal.raised" and e.lead_id == lead_id for e in self.log.events
            ):
                continue
            area = self.brief.area
            # An explicit repeat of the exact search origin needs no fuzzy landmark or Photon guess.
            if (
                heard
                and heard.strip().casefold() == area.name.casefold()
                and not area.approx
                and not area.unlocated
            ):
                point = Place(name=area.name, lat=area.lat, lng=area.lng)
                found = Resolved(point, heard, [], "ours")
            else:
                found = await resolve(heard, area, client, self.lang, meter)
            self._move(lead, found.place)
            where = found.heard if found.place.unlocated else found.place.name
            self.log.emit(
                "proposal.raised", proposal_id=f"prop-{lead_id}", kind="call_referral", lead_id=lead_id,
                message=call_it(self.lang, lead.shop.name, where or self.brief.area.name),
                message_en=call_it("en-IN", lead.shop.name, where or self.brief.area.name),
                place=found.place.model_dump(), heard=found.heard,
                candidates=[c.model_dump() for c in found.candidates] or None,
            )  # fmt: skip

    async def where_to(
        self,
        proposal_id: str,
        accepted: bool,
        client: httpx.AsyncClient,
        *,
        choice: int | None,
        typed: str | None,
    ) -> tuple[ProposalRaised, LeadAdded, Place | None] | None:
        """The buyer's answer checked, nothing kept yet: the proposal, its lead, and the place they chose or
        typed if it wasn't ours. None if there is no such proposal still open. A yes needs a place we know:
        a shop can't be looked for near words we couldn't place."""
        raised = next(
            (e for e in self.log.events if e.type == "proposal.raised" and e.proposal_id == proposal_id), None
        )
        if raised is None or raised.kind != "call_referral" or proposal_id not in self._open_proposals():
            return None
        lead = self._lead(raised.lead_id or "")
        if lead is None:
            return None
        chosen: Place | None = None
        if choice is not None and raised.candidates and 0 <= choice < len(raised.candidates):
            chosen = raised.candidates[choice]
        elif choice is not None:
            raise ValueError("not one of the candidates")
        elif typed:
            chosen = (await resolve(typed, self.brief.area, client, self.lang)).place
        if accepted and (chosen or lead.shop.place).unlocated:
            raise NeedsPlace(chosen.name if chosen else raised.heard or "")
        return raised, lead, chosen

    def answered(self, raised: ProposalRaised, lead: LeadAdded, accepted: bool, chosen: Place | None) -> None:
        self.log.emit("proposal.answered", proposal_id=raised.proposal_id, accepted=accepted,
                      place=chosen.model_dump() if chosen else None)  # fmt: skip
        if chosen:
            self._move(lead, chosen)
        self.close()


class NeedsPlace(Exception):
    """A yes to a shop whose place we couldn't find: the buyer chooses one of the candidates or types it."""


def lang_of(text: str, opened_in: Lang) -> Lang:
    """By its letters, as in a search. Saaras's English for a turn is English."""
    return guess(text) or opened_in


_ROLES: dict[str, Speaker] = {
    "agent": "agent", "assistant": "agent", "bot": "agent", "ai": "agent",
    "user": "shop", "human": "shop", "customer": "shop", "caller": "shop",
}  # fmt: skip


def turns_of(transcript: Any) -> list[tuple[Speaker, str]]:  # noqa: ANN401
    """Voice Agents' transcript, in any shape it comes in: its webhook's list of `{role, en_text}` (with
    `indic_text` in some payloads), JSON of that as a string, or lines like "user: …" from a tool's
    "Call Transcript". The shopkeeper's own words are kept over the English where both are there."""
    if isinstance(transcript, str):
        try:
            transcript = json.loads(transcript)
        except ValueError:
            turns = []
            for line in transcript.splitlines():
                role, sep, text = line.partition(":")
                if sep and (speaker := _ROLES.get(role.strip().lower())) and text.strip():
                    turns.append((speaker, text.strip()))
            return turns
    if not isinstance(transcript, list):
        return []
    turns = []
    for item in transcript:
        if not isinstance(item, dict):
            continue
        speaker = _ROLES.get(str(item.get("role", "")).strip().lower())
        text = next((str(item[k]).strip() for k in ("indic_text", "text", "content", "en_text")
                     if isinstance(item.get(k), str) and item[k].strip()), "")  # fmt: skip
        if speaker and text:
            turns.append((speaker, text))
    return turns


async def judge_call(
    item: str,
    turns: list[tuple[Speaker, str]],
    client: httpx.AsyncClient,
    *,
    hinted_price: int | None = None,
    meter: Meter | None = None,
) -> tuple[Verdict, int | None]:
    """The verdict from the call's transcript alone: Prism, as in a search. Whether they have it is never
    taken from the agent. A price counts only if the shopkeeper said it: the agent's, if they did, else the
    one Prism finds in what was said, and either must be a number in the shopkeeper's own turns."""
    record = CallRecord(RunLog("run_scratch", None), CALL, LEAD)  # its events are thrown away
    record.status("connected")
    for speaker, text in turns:
        if speaker == "agent":
            record.agent_turn(record.new_turn(), text, "en-IN", final=True)
        else:
            record.shop_turn(text, "en-IN", final=True)
    verdict = await judge_twice(record, item, client, meter)
    if verdict.has_item != "yes":
        return verdict, None
    shop_said = record.numbers_said()
    if hinted_price and hinted_price in shop_said:
        record.record_price(hinted_price)  # also refuses it if they named a different price in rupees
    price = record.price_inr if record.price_inr in shop_said else None
    if price is None:
        price = await price_told(record, item, client, meter)
    # `price_told` also counts a price the agent said and they agreed to. Here only theirs counts.
    return verdict, price if price in shop_said else None
