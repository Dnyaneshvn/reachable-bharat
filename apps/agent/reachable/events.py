"""The run-event contract, v1, in Python. Mirrors packages/run/src/types.ts; see docs/CONTRACT.md.

tests/test_events.py compares every model here with packages/run/schema/run-event.schema.json, so a
change on one side only fails the tests.
"""

from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    SerializerFunctionWrapHandler,
    TypeAdapter,
    model_serializer,
)

Lang = Literal[
    "hi-IN", "mr-IN", "en-IN", "bn-IN", "gu-IN", "kn-IN", "ml-IN", "od-IN", "pa-IN", "ta-IN", "te-IN"
]

Speaker = Literal["agent", "shop"]

# Room for five digits only, so a real number cannot validate.
MaskedPhone = Annotated[str, Field(pattern=r"^\+91 [0-9]{2}••• ••[0-9]{3}$")]

# `int | float` keeps 47 as 47. A plain float would write 47.0, which JavaScript never does. The bounds sit
# on both halves because pydantic leaves bounds on a union out of the JSON Schema.
_LAT, _LNG = Field(ge=-90, le=90), Field(ge=-180, le=180)
_POSITIVE, _NON_NEGATIVE, _PROBABILITY = Field(gt=0), Field(ge=0), Field(ge=0, le=1)
Latitude = Annotated[int, _LAT] | Annotated[float, _LAT]
Longitude = Annotated[int, _LNG] | Annotated[float, _LNG]
Positive = Annotated[int, _POSITIVE] | Annotated[float, _POSITIVE]
NonNegative = Annotated[int, _NON_NEGATIVE] | Annotated[float, _NON_NEGATIVE]
Probability = Annotated[int, _PROBABILITY] | Annotated[float, _PROBABILITY]


def _parses(value: str) -> str:
    datetime.fromisoformat(value)
    return value


# Kept as text so an event is written back exactly as it was read.
Timestamp = Annotated[str, Field(pattern=r"Z$"), AfterValidator(_parses)]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)

    @model_serializer(mode="wrap")
    def _leave_out_absent(self, handler: SerializerFunctionWrapHandler) -> dict[str, Any]:
        """Optional fields that are None are left out, as in TypeScript. A required null (`p_yes`) stays."""
        fields = type(self).model_fields
        return {k: v for k, v in handler(self).items() if v is not None or fields[k].is_required()}


class Place(_Model):
    name: str
    lat: Latitude
    lng: Longitude
    # Only roughly known: a landmark or a neighbourhood, not the shop's door.
    approx: bool | None = None
    # Not known at all. `lat`/`lng` are required, so they hold the run's area: never draw it there.
    unlocated: bool | None = None


class Area(Place):
    radius_km: Positive


class Shop(_Model):
    id: str
    name: str
    name_local: str | None = None
    kind: str | None = None
    place: Place
    phone_masked: MaskedPhone | None = None


class Pick(_Model):
    lead_id: str
    price_inr: NonNegative | None = None
    road_km: NonNegative | None = None


class _Event(_Model):
    v: Literal[1] = 1
    run: str
    seq: Annotated[int, Field(ge=1)]
    at: Timestamp
    type: str


class RunStarted(_Event):
    type: Literal["run.started"] = "run.started"
    buyer_lang: Lang
    origin: Place
    synthetic_shopkeeper: bool | None = None
    started_by: Literal["cowork"] | None = None


class QuestionOption(_Model):
    id: str
    label: str
    label_en: str | None = None


class BriefQuestion(_Event):
    type: Literal["brief.question"] = "brief.question"
    question_id: str
    about: Literal["size", "budget", "needed_by"]
    text: str
    text_en: str | None = None
    options: Annotated[list[QuestionOption], Field(min_length=2, max_length=4)]


class BriefAnswer(_Event):
    type: Literal["brief.answer"] = "brief.answer"
    question_id: str
    # Required, and null when they pressed "Search anyway".
    answer: str | None
    option_id: str | None = None


class BriefSet(_Event):
    type: Literal["brief.set"] = "brief.set"
    item: str
    item_en: str | None = None
    must_have: list[str]
    budget_inr: NonNegative | None = None
    needed_by: Literal["today", "tomorrow", "week"] | None = None
    area: Area
    source: Literal["text", "voice", "photo"]


class LeadAdded(_Event):
    type: Literal["lead.added"] = "lead.added"
    lead_id: str
    shop: Shop
    source: Literal["buyer", "map", "referral"]
    referred_by: str | None = None
    road_km: NonNegative | None = None
    # The straight line × 1.3, not a route. Only around a place chosen on the map (`/api/area`).
    road_estimate: bool | None = None


class CallStarted(_Event):
    type: Literal["call.started"] = "call.started"
    call_id: str
    lead_id: str
    attempt: Annotated[int, Field(ge=1)]


class CallStatusChanged(_Event):
    type: Literal["call.status"] = "call.status"
    call_id: str
    status: Literal["dialing", "ringing", "connected", "no_answer", "busy", "failed"]


class Backup(_Model):
    """Who wrote an agent turn when Sarvam 105B didn't: Token Factory's open model, and why."""

    model: str
    reason: Literal["error", "slow"]  # 105B failed, or hadn't started its reply in 2 s
    wait_s: Annotated[float, Field(ge=0)]  # from giving up on 105B to the backup's first words


class CallTurn(_Event):
    type: Literal["call.turn"] = "call.turn"
    call_id: str
    turn_id: str
    speaker: Speaker
    text: str
    lang: Lang
    gloss_en: str | None = None
    final: bool
    backup: Backup | None = None  # agent turns only


class ToneApplied(_Event):
    """Emitted before the agent turn it names: the style is chosen before the reply is generated."""

    type: Literal["tone.applied"] = "tone.applied"
    call_id: str
    turn_id: str
    style: Literal["repair", "brisk", "calm_exit", "grateful"]
    reason: str


class CallEnded(_Event):
    type: Literal["call.ended"] = "call.ended"
    call_id: str
    duration_s: NonNegative
    reached: bool


class VerdictSet(_Event):
    type: Literal["verdict.set"] = "verdict.set"
    lead_id: str
    call_id: str
    has_item: Literal["yes", "no", "unknown"]
    # Required, and null when nobody was reached. That is not the same as leaving it out.
    p_yes: Probability | None
    price_inr: NonNegative | None = None
    note: str | None = None


class VerdictHint(_Event):
    """What the agent said it heard, during a call to a phone (Voice Agents' `save_verdict` tool). Not a
    verdict: that comes in `verdict.set`, judged from the transcript when the call ends."""

    type: Literal["verdict.hint"] = "verdict.hint"
    lead_id: str
    call_id: str
    has_item: Literal["yes", "no", "unknown"]
    price_inr: NonNegative | None = None


class ReferralCaptured(_Event):
    type: Literal["referral.captured"] = "referral.captured"
    call_id: str
    from_lead_id: str
    name: str
    place_hint: str | None = None
    phone_masked: MaskedPhone | None = None


class ProposalRaised(_Event):
    type: Literal["proposal.raised"] = "proposal.raised"
    proposal_id: str
    kind: Literal["widen_area", "change_item", "over_budget", "call_referral"]
    message: str
    message_en: str | None = None
    to_area: Area | None = None
    new_leads: Annotated[int, Field(ge=0)] | None = None
    # `call_referral`: ring the shop a shopkeeper sent us to? Where we think it is, and what was heard, so the
    # buyer can say "yes, Katraj" or correct it before anybody is rung.
    lead_id: str | None = None
    place: Place | None = None
    heard: str | None = None
    candidates: list[Place] | None = None


class ProposalAnswered(_Event):
    type: Literal["proposal.answered"] = "proposal.answered"
    proposal_id: str
    accepted: bool
    automatic: bool | None = None
    place: Place | None = None  # `call_referral`: the place the buyer chose, if not the one proposed


class SummaryReady(_Event):
    type: Literal["summary.ready"] = "summary.ready"
    lang: Lang
    text: str
    text_en: str
    audio_url: str | None = None
    picks: list[Pick]


class RunEnded(_Event):
    type: Literal["run.ended"] = "run.ended"
    reason: Literal["found", "exhausted", "declined", "stopped"]


RunEvent = Annotated[
    RunStarted
    | BriefQuestion
    | BriefAnswer
    | BriefSet
    | LeadAdded
    | CallStarted
    | CallStatusChanged
    | CallTurn
    | ToneApplied
    | CallEnded
    | VerdictSet
    | VerdictHint
    | ReferralCaptured
    | ProposalRaised
    | ProposalAnswered
    | SummaryReady
    | RunEnded,
    Field(discriminator="type"),
]

event_adapter: TypeAdapter[RunEvent] = TypeAdapter(RunEvent)


def parse_event(line: str | bytes) -> RunEvent:
    return event_adapter.validate_json(line)


def dump_event(event: RunEvent) -> str:
    """One line of compact JSON, as the run logs and the `run-events` topic carry it."""
    return event.model_dump_json()
