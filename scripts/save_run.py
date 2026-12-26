"""Keeps a real run as a fixture: `uv run --project apps/agent scripts/save_run.py run_abc demo-found`.

Changes nothing but the run's ID, and refuses a run that isn't finished or that still holds a phone number.
"""

import re
import sys

from reachable import settings
from reachable.runlog import dump_event, read_events


def main(run_id: str, name: str) -> None:
    if not re.fullmatch(r"(live|demo)-[a-z-]+", name):
        sys.exit("The name must look like live-found (one call) or demo-found (a search in the demo town).")
    events = read_events(settings.RUNS / f"{run_id}.jsonl")
    if not events or events[-1].type != "run.ended":
        sys.exit("That run hasn't ended.")
    lines = [dump_event(event.model_copy(update={"run": name})) for event in events]
    for line in lines:
        spoken = re.sub(r'"(?:at|lat|lng)":[^,}]+', "", line)
        if re.search(r"[0-9०-९](?:[ ,-]{0,2}[0-9०-९]){6,}", spoken):
            sys.exit(f"Unmasked number, not saved: seq {events[lines.index(line)].seq}")
    path = settings.RECORDED / f"{name}.jsonl"
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{path.relative_to(settings.ROOT)}: {len(lines)} events")


if __name__ == "__main__":
    main(*sys.argv[1:3])
