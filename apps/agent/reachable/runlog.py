"""A run's event log: the only way events leave the agent.

Every event is validated, numbered, masked, appended to <directory>/<run_id>.jsonl if there is a directory,
and handed to `publish`, in that order, so what a late joiner reads is exactly what the room was sent.
"""

from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from reachable.call.numbers import NumberMask
from reachable.events import RunEvent, dump_event, event_adapter, parse_event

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
        self._publish = publish
        self._mask_shop = NumberMask()
        if directory:
            directory.mkdir(parents=True, exist_ok=True)

    def emit(self, type_: str, **payload: Any) -> RunEvent:  # noqa: ANN401
        """Leave a field out, or pass None, when there is nothing to say. `p_yes=None` is kept."""
        payload = {k: v for k, v in payload.items() if v is not None or k == "p_yes"}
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


def read_events(path: Path) -> list[RunEvent]:
    """A line still being written has no newline yet, and is left for the next read."""
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    return [parse_event(line) for line in lines if line.endswith("\n") and line.strip()]
