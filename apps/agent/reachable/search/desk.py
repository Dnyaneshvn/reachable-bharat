"""The buyer's side of a running search: what they pressed, and whether they are still there.

The API passes presses on as LiveKit data messages sent with the server's key. Browsers can't send any.
"""

import asyncio
import logging
from typing import Any

from reachable.call.line import Handover

logger = logging.getLogger("reachable.search")

ANSWER_SECONDS = 300  # how long a question to the buyer stays open


class Desk:
    def __init__(self) -> None:
        self.go, self.gone = asyncio.Event(), asyncio.Event()
        self._answers: dict[str, asyncio.Future[bool]] = {}
        self._takers: dict[str, str] = {}  # lead_id → who plays that shop
        self._next_taker: str | None = None
        self._lead_id: str | None = None  # the call going on
        self._handover: Handover | None = None

    def handle(self, command: dict[str, Any]) -> None:
        match command:
            case {"type": "start"}:
                self.go.set()
            case {"type": "stop"}:
                self.gone.set()
            case {"type": "answer", "proposal_id": str(proposal), "accepted": bool(accepted)}:
                if (answer := self._answers.get(proposal)) and not answer.done():
                    answer.set_result(accepted)
            case {"type": "take", "identity": str(identity), "lead_id": str() | None as lead_id}:
                if self._handover and lead_id in (None, self._lead_id):
                    self._handover.ask(identity)
                elif lead_id is None:
                    self._next_taker = identity
                else:
                    self._takers[lead_id] = identity
            case _:
                logger.warning("ignored a command: %s", command.get("type"))

    async def wait_for_go(self) -> bool:
        """False if they left or never said so."""
        return await self._or_gone(asyncio.ensure_future(self.go.wait())) is True

    async def ask(self, proposal_id: str) -> bool | None:
        """Their answer, or None if they left or never gave one."""
        answer = self._answers[proposal_id] = asyncio.get_running_loop().create_future()
        return await self._or_gone(answer)

    async def _or_gone(self, answer: asyncio.Future[bool]) -> bool | None:
        gone = asyncio.create_task(self.gone.wait())
        await asyncio.wait({answer, gone}, timeout=ANSWER_SECONDS, return_when=asyncio.FIRST_COMPLETED)
        gone.cancel()
        if answer.done():
            return answer.result()
        answer.cancel()
        return None

    def taker(self, lead_id: str) -> str | None:
        """Who asked to play this shop, before it rang. Asked once per call."""
        named = self._takers.pop(lead_id, None)
        if named:
            return named
        taker, self._next_taker = self._next_taker, None
        return taker

    def call_begins(self, lead_id: str, handover: Handover) -> None:
        self._lead_id, self._handover = lead_id, handover

    def call_ends(self) -> None:
        self._lead_id = self._handover = None
