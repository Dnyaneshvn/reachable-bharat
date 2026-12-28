"""What one call finds out, and how that becomes events.

No LiveKit and no network here, so all of it can be tested offline. The agent's tools are thin wrappers around
`CallRecord`, and what each `record_…` returns is what the model reads next.
"""

import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Literal

from reachable.call.language import scripts
from reachable.call.numbers import digit_by_digit, digits_in, mask_phone, normalise_phone, whole_numbers
from reachable.call.rupees import prices_in
from reachable.events import Lang, Speaker
from reachable.places import locate
from reachable.runlog import RunLog


@dataclass(frozen=True)
class Referral:
    name: str
    name_local: str | None = None
    place_hint: str | None = None
    phone: str | None = None


@dataclass
class Turn:
    speaker: Speaker
    text: str  # as spoken, unmasked: stays in memory


class CallRecord:
    def __init__(
        self,
        log: RunLog,
        call_id: str,
        lead_id: str,
        *,
        clock: Callable[[], float] = time.monotonic,
        on_referral: Callable[[Referral], None] | None = None,
    ) -> None:
        """`on_referral` takes over what a referral leads to. Without it, each one becomes a new lead."""
        self.log, self.call_id, self.lead_id = log, call_id, lead_id
        self.has_item: Literal["yes", "no", "unknown"] = "unknown"
        self.price_inr: int | None = None
        self.note: str | None = None
        self.referrals: dict[str, Referral] = {}  # by lead_id
        self.ended = False
        self._clock = clock
        self._on_referral = on_referral
        self._connected_at: float | None = None
        self._turns: dict[str, Turn] = {}
        self._turn_count = 0
        self._open_shop_turn: str | None = None
        self._unconfirmed: Referral | None = None
        self._bad_numbers = 0

    # --- the line ---------------------------------------------------------------------------------------

    def start(self, attempt: int = 1) -> None:
        self.log.emit("call.started", call_id=self.call_id, lead_id=self.lead_id, attempt=attempt)
        self.status("dialing")

    def status(self, status: str) -> None:
        if status == "connected":
            self._connected_at = self._clock()
        self.log.emit("call.status", call_id=self.call_id, status=status)

    @property
    def reached(self) -> bool:
        """Somebody picked up and spoke. A line that opens and stays silent reached no one."""
        return self._connected_at is not None and any(t.speaker == "shop" for t in self._turns.values())

    def end(self) -> None:
        if self.ended:
            return
        if self._unconfirmed:
            # They never confirmed the number, so drop it. The shop's name is still a lead.
            r = self._unconfirmed
            self._save(Referral(r.name, r.name_local, r.place_hint))
        self.ended = True
        seconds = 0 if self._connected_at is None else round(self._clock() - self._connected_at)
        self.log.emit("call.ended", call_id=self.call_id, duration_s=seconds, reached=self.reached)

    # --- turns ------------------------------------------------------------------------------------------

    def new_turn(self) -> str:
        self._turn_count += 1
        return f"{self.call_id}-t{self._turn_count}"

    def agent_turn(
        self, turn_id: str, text: str, lang: Lang, *, final: bool, backup: dict[str, Any] | None = None
    ) -> None:
        """A second final for the same turn replaces the first, to cut a turn to what was heard. `backup`:
        Token Factory's model wrote it, not 105B (`events.Backup`)."""
        self._turn(turn_id, "agent", text, lang, final=final, backup=backup)

    def shop_turn(self, text: str, lang: Lang, *, final: bool) -> str:
        turn_id = self._open_shop_turn or self.new_turn()
        self._open_shop_turn = None if final else turn_id
        self._turn(turn_id, "shop", text, lang, final=final)
        return turn_id

    def relang(self, turn_id: str, lang: Lang) -> None:
        """A finished shop turn is in another language than we first thought: Sarvam's language
        identification answered after the words had decided nothing."""
        if not self.ended and turn_id in self._turns:
            self.log.restate(turn_id, lang=lang)

    def _turn(
        self, turn_id: str, speaker: Speaker, text: str, lang: Lang, *, final: bool,
        backup: dict[str, Any] | None = None,
    ) -> None:  # fmt: skip
        if self.ended:
            return
        if final:
            self._turns[turn_id] = Turn(speaker, text)
        self.log.emit("call.turn", call_id=self.call_id, turn_id=turn_id, speaker=speaker, text=text,
                      lang=lang, final=final, backup=backup)  # fmt: skip

    def transcript(self) -> str:
        """For Prism. Masked: a verdict never needs a phone number."""
        latest: dict[str, str] = {}
        for event in self.log.events:
            if event.type == "call.turn" and event.call_id == self.call_id and event.final:
                who = "Agent" if event.speaker == "agent" else "Shopkeeper"
                latest[event.turn_id] = f"{who}: {event.text}"
        return "\n".join(latest.values())

    def prices_said(self) -> list[int]:
        """What the shopkeeper named as a price in digits, which is how Saaras nearly always writes it. What
        the agent recorded counts too: "नाही, 4300 ला" has no sign, and it is the newest."""
        said = [n for t in self._turns.values() if t.speaker == "shop" for n in prices_in(t.text)]
        return said if self.price_inr is None or self.price_inr in said else [*said, self.price_inr]

    def shop_said(self) -> str:
        return " ".join(t.text for t in self._turns.values() if t.speaker == "shop")

    @property
    def any_referral(self) -> bool:
        return bool(self.referrals or self._unconfirmed)

    def numbers_said(self) -> set[int]:
        """Every number the shopkeeper said, a price or not."""
        return whole_numbers(" ".join(t.text for t in self._turns.values() if t.speaker == "shop"))

    # --- tools ------------------------------------------------------------------------------------------

    def record_availability(self, has_item: bool, note: str | None = None) -> str:
        self.has_item, self.note = "yes" if has_item else "no", (note or "").strip() or None
        if has_item:
            return "Saved. If they haven't told you the price, ask for it now."
        return "Saved. If you haven't asked yet, ask which other shop might have it."

    def record_price(self, price_inr: int) -> str:
        if price_inr <= 0 or not self.reached:
            return "Not saved: the shopkeeper hasn't said a price. Ask for it."
        if (said := self.prices_said()) and price_inr not in self.numbers_said():
            return f"Not saved: they said ₹{said[-1]}, not ₹{price_inr}. Save the price they said."
        self.price_inr = price_inr
        if self._read_back(price_inr):
            # Tamil, 2026-12-27: the agent read ₹4000 back, heard yes, saved it, then read it back again.
            return "Saved. You read it back and they answered: don't say it again. Thank them, say goodbye."
        return f"Saved. Say it back once, written as ₹{price_inr}, and ask if it is right."

    def _read_back(self, price: int) -> bool:
        """The agent said this price and the shopkeeper spoke after it."""
        said = False
        for turn in self._turns.values():
            if turn.speaker == "agent" and price in prices_in(turn.text):
                said = True
            elif turn.speaker == "shop" and said:
                return True
        return False

    def record_referral(
        self,
        name: str,
        name_local: str | None = None,
        place_hint: str | None = None,
        phone: str | None = None,
    ) -> str:
        """A phone number is saved only once the agent has read it out and the shopkeeper has answered."""
        name = name.strip()
        if not name:
            return "Not saved: ask for the shop's name."
        # Saaras mixes scripts, and the model copies it: "शिंदी Traders" is nobody's name for the shop.
        written = [n.strip() for n in (name_local, name) if n and scripts(n) and not scripts(n)["LATIN"]]
        local = written[0] if written else None
        place = (place_hint or "").strip()
        if place.lower() in ("null", "none"):  # 105B, 4 times in 39, for a place nobody said (2026-12-26)
            place = ""
        referral = Referral(name, local, place or None)
        if not digits_in(phone or ""):
            self._save(referral)
            # We look the shop up ourselves. Asking for its number cost a turn in each referral of 2026-12-27,
            # and nobody knew it.
            return "Saved. Don't ask for its phone number. Thank them."

        self._unconfirmed = referral
        national = normalise_phone(phone or "")
        if national is None:
            count = len(digits_in(phone or ""))
            self._bad_numbers += 1
            if self._bad_numbers > 1:
                return "Not saved, and that's fine: the name is enough. Don't ask again. Thank them."
            return f"Not saved: that is {count} digits, not 10. Ask once more for the whole number."
        if not self._confirmed(national):
            return (
                f"Not saved yet. Read it back exactly like this: {digit_by_digit(national)}. Ask if it is "
                "right, and wait. When they say yes, call record_referral again with the same details."
            )
        self._unconfirmed = None
        self._save(Referral(name, local, referral.place_hint, national))
        return "Saved. Thank them warmly."

    def _confirmed(self, national: str) -> bool:
        read_back = False
        for turn in self._turns.values():
            if turn.speaker == "agent" and national in digits_in(turn.text):
                read_back = True
            elif turn.speaker == "shop" and read_back:
                return True
        return False

    def _save(self, new: Referral) -> None:
        known = next((k for k, r in self.referrals.items() if r.name.casefold() == new.name.casefold()), None)
        if known and (self.referrals[known].phone or not new.phone):
            return
        lead_id = known or f"{self.lead_id}-r{len(self.referrals) + 1}"
        self.referrals[lead_id] = new
        masked = mask_phone(new.phone) if new.phone else None
        if not known:
            self.log.emit("referral.captured", call_id=self.call_id, from_lead_id=self.lead_id, name=new.name,
                          place_hint=new.place_hint, phone_masked=masked)  # fmt: skip
        if self._on_referral:
            self._on_referral(new)
            return
        # The same lead_id again, now with a number, replaces the lead.
        shop = {
            "id": lead_id.replace("lead", "shop"), "name": new.name, "name_local": new.name_local,
            "place": locate(new.place_hint).model_dump(), "phone_masked": masked,
        }  # fmt: skip
        self.log.emit("lead.added", lead_id=lead_id, source="referral", referred_by=self.lead_id,
                      shop={k: v for k, v in shop.items() if v is not None})  # fmt: skip
