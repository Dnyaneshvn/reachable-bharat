"""Takes jobs from LiveKit: a `/api/try` call or a search. `uv run reachable-agent dev`."""

import asyncio
import logging
from contextlib import suppress

import httpx
from livekit.agents import AgentServer, JobContext, cli

from reachable import settings, tokenfactory
from reachable.anywhere.town import register
from reachable.brief import Brief
from reachable.call.line import Line, first_of, run_call
from reachable.call.record import CallRecord
from reachable.call.verdict import emit_verdict
from reachable.gloss import Glosses
from reachable.places import PHALTAN
from reachable.runlog import RunLog
from reachable.search.order import SEARCH, SearchOrder
from reachable.search.run import run_search, verdict_to_tell
from reachable.store import Feed, open_store
from reachable.usage import Meter

logger = logging.getLogger("reachable.call")
# WebRTC warns about video codecs some 700 times a call, and we have no video.
logging.getLogger("livekit").addFilter(lambda record: "libwebrtc" not in record.getMessage())


def fullness(server: AgentServer) -> float:
    """By default it goes by CPU load. Starting one process then counts as "full" for some seconds, in which
    LiveKit drops the next visitor's call without telling anybody (2026-12-26)."""
    return len(server.active_jobs) / settings.RUNS_AT_ONCE


server = AgentServer(
    load_fnc=fullness,
    load_threshold=0.99,
    # Visitors who come at the same moment. One more waits for a process to start: 14 s on a busy laptop,
    # and `/try` gives up after 10. About 150 MB each.
    num_idle_processes=3,
    initialize_process_timeout=60,  # a busy laptop took 20 s on 2026-12-26; the default gives up at 10
)

TOPIC = "run-events"


@server.rtc_session(agent_name=settings.AGENT_NAME)
async def answer(ctx: JobContext) -> None:
    """One worker for both: LiveKit gives a server a single entry point."""
    await ctx.connect()

    async def send(line: str) -> None:
        await ctx.room.local_participant.publish_data(line, reliable=True, topic=TOPIC)

    store, meter, run_id, job = open_store(), Meter(), ctx.room.name, ctx.job.metadata
    ledger = tokenfactory.Ledger(meter)  # which model wrote each of the agent's replies, in every call
    tokenfactory.LEDGER.set(ledger)
    feed = Feed(store, run_id, send)
    log = RunLog(run_id, store.log_directory, feed.publish)
    try:
        if job.startswith(SEARCH):
            order = SearchOrder.model_validate_json(job.removeprefix(SEARCH))
            if order.area:
                register(order.area)
            await run_search(ctx, log, order, meter, store)
        else:
            await run_try(ctx, log, Brief.model_validate_json(job), meter)
    finally:
        await feed.aclose()
        logger.info("spent ₹%.2f calling and ₹%.2f on the town", meter.rupees("agent"), meter.rupees("town"))
        with suppress(httpx.HTTPError):
            await store.save_cost(run_id, {**meter.report(), "models": ledger.report()})
        await store.aclose()
        await asyncio.sleep(1)  # let the last packets land before the room goes away
        await ctx.delete_room()
        ctx.shutdown()


async def run_try(ctx: JobContext, log: RunLog, brief: Brief, meter: Meter) -> None:
    record = open_run(log, brief)
    line = Line(ctx.room, settings.VISITOR)
    client = httpx.AsyncClient()
    glosses = Glosses(log, client, meter)
    log.on_turn = glosses.add
    try:
        if await first_of(line.joined, timeout=60):
            await run_call(ctx.room, record, brief, line, ring_seconds=settings.RING_SECONDS,
                           max_seconds=settings.MAX_CALL_SECONDS, meter=meter)  # fmt: skip
        else:
            record.status("failed")
    except Exception:
        logger.exception("the call failed")
        if not record.ended:
            record.status("failed")
    finally:
        record.end()
        await close_run(record, brief, glosses, client, meter)
        glosses.close()
        await client.aclose()


_YOUR_SHOP = {
    "mr-IN": "तुमचं दुकान", "hi-IN": "आपकी दुकान", "ta-IN": "உங்க கடை", "te-IN": "మీ షాపు",
    "kn-IN": "ನಿಮ್ಮ ಅಂಗಡಿ", "bn-IN": "আপনার দোকান", "gu-IN": "તમારી દુકાન", "ml-IN": "നിങ്ങളുടെ കട",
    "pa-IN": "ਤੁਹਾਡੀ ਦੁਕਾਨ", "od-IN": "ଆପଣଙ୍କ ଦୋକାନ",
}  # fmt: skip


def open_run(log: RunLog, brief: Brief) -> CallRecord:
    centre = PHALTAN.model_dump(exclude={"radius_km"})
    log.emit("run.started", buyer_lang=brief.lang, origin=centre)
    log.emit("brief.set", item=brief.item, item_en=brief.item_en, must_have=brief.must_have,
             budget_inr=brief.budget_inr, area=PHALTAN.model_dump(), source="text")  # fmt: skip
    shop = {"id": "shop-1", "name": "Your shop", "name_local": _YOUR_SHOP.get(brief.lang), "place": centre}
    shop = {k: v for k, v in shop.items() if v}
    log.emit("lead.added", lead_id="lead-1", shop=shop, source="buyer")
    record = CallRecord(log, call_id="call-1", lead_id="lead-1")
    record.start()
    return record


async def close_run(
    record: CallRecord, brief: Brief, glosses: Glosses, client: httpx.AsyncClient, meter: Meter
) -> None:
    verdict, _ = await asyncio.gather(
        verdict_to_tell(record, brief.item, brief.item_en or brief.item, client, meter), glosses.settle()
    )
    emit_verdict(record, verdict)
    if verdict.has_item == "yes":
        reason = "found"
    else:
        # A shop we were told about but haven't called means the search isn't used up.
        reason = "stopped" if record.referrals else "exhausted"
    record.log.emit("run.ended", reason=reason)


def main() -> None:
    asyncio.run(open_store().aclose())  # a wrong setup should stop the worker, not the first call
    cli.run_app(server)
