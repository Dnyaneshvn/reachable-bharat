"""A run's event log: the only way events leave the agent.

Every event is validated, numbered, masked, appended to <directory>/<run_id>.jsonl if there is a directory,
and handed to `publish`, in that order, so what a late joiner reads is exactly what the room was sent.
"""

from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from reachable.call.numbers import NumberMask
from reachable.events import CallTurn, RunEvent, dump_event, event_adapter, parse_event

# Free text that came out of somebody's mouth, or out of a model that heard it.
_SPOKEN = ("text", "text_en", "gloss_en", "note", "name", "place_hint", "message", "message_en")


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class RunLog:
    def __init__(
        self, run_id: str, directory: Path | None, publish: Callable[[str], None] | None = None
    ) -> None:
        self.run_id = run_id
        self.path = directory / f"{run_id}.jsonl" if directory else None
        self.events: list[RunEvent] = []
        self.on_turn: Callable[[CallTurn], None] | None = None  # told of every finished turn
        self._publish = publish
        self._mask_shop = NumberMask()
        if directory:
            directory.mkdir(parents=True, exist_ok=True)

    def emit(self, type_: str, **payload: Any) -> RunEvent:  # noqa: ANN401
        """Leave a field out, or pass None, when there is nothing to say. `p_yes` and `answer` keep it."""
        payload = {k: v for k, v in payload.items() if v is not None or k in ("p_yes", "answer")}
        if type_ == "call.turn":
            if payload["speaker"] == "shop":
                payload["text"] = self._mask_shop(payload["text"], final=payload["final"])
            else:
                # The agent's turns grow by whole sentences and hold whole numbers, so there is nothing to
                # guess at. "10 digits" stays readable.
                payload["text"] = NumberMask()(payload["text"])
        else:
            for field in _SPOKEN:
                if isinstance(payload.get(field), str):
                    payload[field] = NumberMask()(payload[field])
        event = self._append(type_, payload)
        if event.type == "call.turn" and event.final and self.on_turn:
            self.on_turn(event)
        return event

    def gloss(self, turn: CallTurn, gloss_en: str) -> None:
        """Says a finished turn again, now with its English. Not if it has been cut short since, or if the run
        is over. The text is masked already, and masking it twice would confuse the next turn."""
        if self.events[-1].type == "run.ended":
            return
        latest = next(
            e
            for e in reversed(self.events)
            if e.type == "call.turn" and e.turn_id == turn.turn_id and e.final
        )
        if latest.text != turn.text:
            return
        # The newest final, not `turn`: its language may have been corrected since (`restate`).
        said = latest.model_dump(exclude_none=True, exclude={"v", "run", "seq", "at", "type"})
        self._append("call.turn", {**said, "gloss_en": NumberMask()(gloss_en)})

    def restate(self, turn_id: str, **changes: Any) -> None:  # noqa: ANN401
        """Says a finished turn again with `changes`, like a shop turn's language once Sarvam's language
        identification has answered. Already masked, so not masked again, and not a new turn for `on_turn`."""
        if self.events[-1].type == "run.ended":
            return
        latest = next(
            (e for e in reversed(self.events) if e.type == "call.turn" and e.turn_id == turn_id and e.final),
            None,
        )
        if latest is None:
            return
        said = latest.model_dump(exclude_none=True, exclude={"v", "run", "seq", "at", "type"})
        if any(said.get(k) != v for k, v in changes.items()):
            self._append("call.turn", {**said, **changes})

    def _append(self, type_: str, payload: dict[str, Any]) -> RunEvent:
        event = event_adapter.validate_python(
            {"v": 1, "run": self.run_id, "seq": len(self.events) + 1, "at": _now(), "type": type_, **payload}
        )
        line = dump_event(event)
        self.events.append(event)
        if self.path:
            with self.path.open("a", encoding="utf-8") as file:
                file.write(line + "\n")
        if self._publish:
            self._publish(line)
        return event


def fold_glosses(events: list[RunEvent]) -> list[RunEvent]:
    """A finished run with each English line on the turn it belongs to, instead of the turn a second time."""
    kept: list[RunEvent] = []
    finals: dict[str, int] = {}
    for event in events:
        if event.type == "call.turn" and event.final:
            at = finals.get(event.turn_id)
            if at is not None and event.gloss_en and kept[at].text == event.text:
                kept[at] = kept[at].model_copy(update={"gloss_en": event.gloss_en})
                continue
            finals[event.turn_id] = len(kept)
        kept.append(event)
    return [event.model_copy(update={"seq": i}) for i, event in enumerate(kept, 1)]


def read_events(path: Path) -> list[RunEvent]:
    """A line still being written has no newline yet, and is left for the next read."""
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    return [parse_event(line) for line in lines if line.endswith("\n") and line.strip()]
