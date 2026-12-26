"""Runs a search in its LiveKit room.

Everything happens in one room: the agent, one shop at a time, and the buyer watching. The agent listens only
to the shop, so a buyer can't be mistaken for one unless they take a call.
"""

import asyncio
import json
import logging
from contextlib import suppress
from dataclasses import replace
from datetime import timedelta

import httpx
from livekit import api, rtc
from livekit.agents import JobContext

from reachable import settings
from reachable.call.language import scripts
from reachable.call.line import Handover, Line, run_call
from reachable.call.record import CallRecord
from reachable.call.verdict import Verdict, judge_twice
from reachable.demo_town.bot import ShopPhone
from reachable.runlog import RunLog
from reachable.sarvam import ask_json, ask_prism
from reachable.search.desk import Desk
from reachable.search.loop import Lead, Search
from reachable.search.order import COMMANDS, SearchOrder
from reachable.search.words import Finding, summary
from reachable.usage import Meter

logger = logging.getLogger("reachable.search")

SHOP = "shop-"
# A page being reloaded comes back well within this. Nobody watching means nobody to spend credits for.
ALONE_SECONDS = 45
JOIN_SECONDS = 6


def is_command(packet: rtc.DataPacket) -> bool:
    """Only the server's key can send without being a participant."""
    return packet.topic == COMMANDS and packet.participant is None


async def notice_when_alone(room: rtc.Room, desk: Desk) -> None:
    alone_for = 0.0
    while alone_for < ALONE_SECONDS:
        await asyncio.sleep(1)
        watching = any(not identity.startswith(SHOP) for identity in room.remote_participants)
        alone_for = 0 if watching else alone_for + 1
    logger.info("nobody is watching any more")
    desk.gone.set()


async def in_english(note: str, client: httpx.AsyncClient, meter: Meter) -> str | None:
    """The contract wants notes in English. 105B is told so, and writes some in the shopkeeper's language."""
    if not scripts(note)["DEVANAGARI"]:
        return note
    schema = {"type": "object", "properties": {"english": {"type": "string"}}, "required": ["english"]}
    ask = [{"role": "user", "content": note}]
    try:
        told = await ask_json(
            client, "Translate this shop note into short, plain English.", ask, schema, meter=meter
        )
        return str(told["english"]).strip() or None
    except (httpx.HTTPError, KeyError, TypeError, ValueError):
        logger.warning("a note could not be translated", exc_info=True)
        return None


async def worth_telling(note: str, item: str, client: httpx.AsyncClient, meter: Meter) -> bool:
    """105B also notes "It is." and the item's own name. Right for 19 of 20 notes on 2026-12-26."""
    body = {
        "model": "sarvam-prism",
        "state": f"Item asked for: {item}\nNote about the shop: {note}",
        "questions": {
            "new": {
                "type": "noul",
                "instructions": "Would a buyer who already knows whether the shop has the item learn "
                "anything new from the note?",
                "criteria": {"true": "Yes, a concrete new fact", "false": "No, nothing new"},
            },
            "instead": {
                "type": "noul",
                "instructions": "Does the note name another kind, size or type that the shop has in place of "
                "the item asked for?",
                "criteria": {
                    "true": 'Like "only single bed", "only sticks", "just the 3 litre one"',
                    "false": "It names nothing else, or only says yes or no",
                },
            },
        },
    }
    try:
        return max((await ask_prism(client, body, meter=meter)).values()) >= 0.5
    except (httpx.HTTPError, KeyError, ValueError):
        logger.warning("could not check a note", exc_info=True)
        return False


class TownLine:
    """Gets a shop on the line: a simulated shopkeeper, or the visitor if they asked to play it."""

    def __init__(self, ctx: JobContext, order: SearchOrder, desk: Desk, client: httpx.AsyncClient,
                 meter: Meter) -> None:  # fmt: skip
        self._ctx, self._order, self._desk, self._client, self._meter = ctx, order, desk, client, meter

    async def __call__(self, lead: Lead, record: CallRecord) -> None:
        room = self._ctx.room
        bot: ShopPhone | None = None
        taker = self._desk.taker(lead.id)
        if taker and not await self._is_here(taker):
            taker = None  # they asked for it and left, so the shop answers its own phone
        if taker is None:
            bot = ShopPhone(lead.shop, self._client, self._meter, seed=room.name)
        handover = Handover(bot.aclose if bot else None)
        self._desk.call_begins(lead.id, handover)
        try:
            identity = taker or f"{SHOP}{lead.shop.id}"
            line = Line(room, identity)
            if bot:
                await bot.ring(self._ctx._info.url, self._token(identity), room.local_participant.identity)
            await run_call(
                room, record, self._order.brief, line, meter=self._meter, stop=self._desk.gone,
                handover=handover,
                ring_seconds=settings.RING_SECONDS if taker else settings.SEARCH_RING_SECONDS,
                max_seconds=settings.SEARCH_CALL_SECONDS,
            )  # fmt: skip
        finally:
            self._desk.call_ends()
            if bot:
                await bot.aclose()
            if taker := taker or handover.identity:
                # They stay to watch the rest. Their microphone doesn't.
                with suppress(api.TwirpError):
                    await self._ctx.api.room.update_participant(
                        api.UpdateParticipantRequest(
                            room=room.name, identity=taker,
                            permission=api.ParticipantPermission(can_subscribe=True, can_publish=False),
                        )
                    )  # fmt: skip

    async def _is_here(self, identity: str) -> bool:
        """They get their token just before they join with it."""
        for _ in range(JOIN_SECONDS * 10):
            if identity in self._ctx.room.remote_participants:
                return True
            await asyncio.sleep(0.1)
        return False

    def _token(self, identity: str) -> str:
        grants = api.VideoGrants(room_join=True, room=self._ctx.room.name, can_publish_data=False)
        token = api.AccessToken().with_identity(identity).with_grants(grants)
        return token.with_ttl(timedelta(minutes=5)).to_jwt()


async def run_search(ctx: JobContext, log: RunLog, order: SearchOrder, meter: Meter) -> None:
    desk, item = Desk(), order.brief.item
    if order.brief.needed_by == "week":
        item += " (having it within a week is enough)"

    def on_data(packet: rtc.DataPacket) -> None:
        if is_command(packet):
            desk.handle(json.loads(packet.data))

    ctx.room.on("data_received", on_data)
    ctx.room.on("disconnected", lambda _: desk.gone.set())
    watching = asyncio.create_task(notice_when_alone(ctx.room, desk))
    async with httpx.AsyncClient() as client:

        async def judge(record: CallRecord) -> Verdict:
            verdict = await judge_twice(record, item, client, meter)
            if not verdict.note:
                return verdict
            note = await in_english(verdict.note, client, meter)
            if note and not await worth_telling(note, order.brief.item_en or item, client, meter):
                note = None
            return replace(verdict, note=note)

        async def write(findings: list[Finding], declined: bool) -> tuple[str, str]:
            # With the English name, "पाच" in the item is also a 5 that the summary may use.
            named = " / ".join(filter(None, (order.brief.item, order.brief.item_en)))
            return await summary(order.buyer_lang, named, findings, client, meter,
                                 declined=declined, limit=order.brief.budget_inr)  # fmt: skip

        phone = TownLine(ctx, order, desk, client, meter)
        try:
            await Search(order, log, desk, phone=phone, judge=judge, write=write).run()
        except Exception:
            logger.exception("the search broke")
            if not log.events or log.events[-1].type != "run.ended":
                log.emit("run.ended", reason="stopped")
        finally:
            watching.cancel()
