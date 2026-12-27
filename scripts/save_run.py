"""Keeps a real run as a fixture: `uv run --project apps/agent scripts/save_run.py run_abc demo-found`.

Changes nothing but the run's ID and where the English under a turn is written.
Refuses a run that isn't finished or that still holds a phone number.

`--with-audio` also keeps what was really said, in `apps/web/public/voices/demo-found/`, in the same format as
`voice_recording.py`. **That folder is public.** A call that a visitor answered has no sound to keep.

`--into fixtures/runs/candidates` keeps a run that may become a fixture without making it one: the events,
the sound in `voices/<name>/` and who answered in `<name>.answered-by.json`, all in that folder, which git
ignores. The store forgets a run after a day; this does not. To make it the fixture, copy those three.
"""

import argparse
import asyncio
import io
import json
import re
import sys
from pathlib import Path

from reachable import settings, voices
from reachable.runlog import dump_event, fold_glosses
from reachable.store import KeptCall, open_store

LONG_NUMBER = re.compile(r"\d(?:[ ,-]{0,2}\d){6,}")  # \d is every script's digits


def note_who_answered(name: str, calls: dict[str, KeptCall], path: Path = voices.ANSWERED_BY) -> None:
    """`voice_recording.py` gives a shop a voice only if this says that no visitor was speaking."""
    known = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    known[name] = {call_id: call.answered_by for call_id, call in sorted(calls.items())}
    lines = [f"  {json.dumps(run)}: {json.dumps(by)}" for run, by in sorted(known.items())]
    path.write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8")


async def main(run_id: str, name: str, with_audio: bool, into: Path | None = None) -> None:
    if not re.fullmatch(r"(live|demo|pune|anywhere)-[a-z0-9-]+", name):
        sys.exit(
            "The name must look like live-found (one call), or demo-found, pune-near or anywhere-coimbatore"
            " (a search)."
        )
    store = open_store()
    events, kept = await store.read(run_id), await store.read_calls(run_id)
    await store.aclose()
    if not events or events[-1].type != "run.ended":
        sys.exit("That run hasn't ended, or is more than a day old.")
    events = fold_glosses(events)
    lines = [dump_event(event.model_copy(update={"run": name})) for event in events]
    for line in lines:
        spoken = re.sub(r'"(?:at|lat|lng)":[^,}]+', "", line)
        if LONG_NUMBER.search(spoken):
            sys.exit(f"Unmasked number, not saved: seq {events[lines.index(line)].seq}")
    calls = voices.calls_in(events)
    # Nothing written down: a call on /try, or the store was down. Either way, take it for a visitor.
    kept = {call_id: kept.get(call_id, KeptCall("visitor")) for call_id in calls}
    if with_audio:
        if not any(call.sound for call in kept.values()):
            sys.exit("No sound was kept for that run.")
        if any("•" in turn.text for _, turns in calls.values() for turn in turns):
            sys.exit("A phone number is masked in the text, but would be heard in the sound. Not saved.")
        heard = {}
        for call_id, (_, turns) in calls.items():
            if sound := kept[call_id].sound:
                shop, agent = voices.decode(io.BytesIO(sound), "stereo")
                mixed = voices.mix(shop, agent)
                heard[call_id] = mixed, voices.cues_from_sound(turns, shop, agent)
            else:
                heard[call_id] = None, [voices.Cue(t.turn_id, t.speaker, 0, 0, voiced=False) for t in turns]
        sound_in = into / "voices" / name if into else voices.VOICES / name
        size = voices.write(name, "recorded", heard, sound_in)
        print(f"{sound_in}: {size / 1000:.0f} KB")
    path = (into or settings.RECORDED) / f"{name}.jsonl"
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    note_who_answered(name, kept, into / f"{name}.answered-by.json" if into else voices.ANSWERED_BY)
    print(f"{path}: {len(lines)} events")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("run_id")
    parser.add_argument("name")
    parser.add_argument("--with-audio", action="store_true")
    parser.add_argument("--into", type=Path, help="a folder for candidates instead of the fixtures")
    options = parser.parse_args()
    into = options.into.resolve() if options.into else None
    if into:
        into.mkdir(parents=True, exist_ok=True)
    asyncio.run(main(options.run_id, options.name, options.with_audio, into))
