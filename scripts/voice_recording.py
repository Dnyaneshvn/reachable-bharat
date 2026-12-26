"""Has Bulbul read recorded runs aloud, so that visitors can hear them. Each side has its own voice.

    uv run --project apps/agent scripts/voice_recording.py fixtures/runs/{demo,phaltan}-*.jsonl

Writes `apps/web/public/voices/<run>/`: `<call>.webm`, the same as `.m4a`, and `cues.json` (docs/API.md).
One-off: about ₹2 for each 1,000 characters. What Bulbul has read is kept in
`apps/agent/runs/voices/`, so running it again is free.
A shop's line is read only if `fixtures/runs/answered-by.json` says that no visitor answered that call.
"""

import argparse
import hashlib
from pathlib import Path

import numpy as np
from reachable import settings, voices
from reachable.demo_town.bot import PACE, PhoneLine
from reachable.demo_town.town import TownShop, shops
from reachable.runlog import read_events
from reachable.usage import RUPEES

from play_shopkeeper import synthesise

CACHE = settings.RUNS / "voices"
# Speaks in an invented run, and isn't in the demo town.
OTHERS = {"Prasanna Electricals": "manan_hi_conversational"}
# As in make_fixtures.py. Bulbul stretches more than the number says: 0.8 is about 35% longer (docs/TONE.md).
STYLE_PACE = {"repair": 0.87, "brisk": 1.12, "calm_exit": 0.9}

spent = {"characters": 0, "kept": 0}


def say(text: str, lang: str, speaker: str, pace: float) -> np.ndarray:
    name = hashlib.sha256(f"{settings.TTS_MODEL}|{speaker}|{pace}|{lang}|{text}".encode()).hexdigest()[:24]
    path = CACHE / f"{name}.npy"
    if path.exists():
        spent["kept"] += len(text)
        return np.load(path)
    sound = synthesise(text, lang, speaker, pace)
    spent["characters"] += len(text)
    CACHE.mkdir(parents=True, exist_ok=True)
    np.save(path, sound)
    return sound


def voice_of(name: str) -> tuple[str, float]:
    shop: TownShop | None = next((s for s in shops().values() if s.name == name), None)
    return (shop.voice, PACE[shop.temperament]) if shop else (OTHERS[name], 1.0)


def read_turn(turn: voices.Turn, shop: str) -> np.ndarray:
    if turn.speaker == "agent":
        speaker, pace = settings.TTS_SPEAKER, STYLE_PACE.get(turn.style, 1.0)
    else:
        speaker, pace = voice_of(shop)
    pause = np.zeros(voices.RATE // 8, np.int16)
    sound: list[np.ndarray] = []
    for part in voices.to_say(turn.text, turn.lang):
        sound += [voices.tone() if part is None else say(part, turn.lang, speaker, pace), pause]
    joined = np.concatenate(sound[:-1])
    return voices.level(PhoneLine()(joined) if turn.speaker == "shop" else joined)


def main(paths: list[Path]) -> None:
    for path in paths:
        run, events = path.stem, read_events(path)
        by = voices.answered_by(run)
        if by is None:
            raise SystemExit(f"{run} isn't in {voices.ANSWERED_BY.name}: was a visitor on the line?")
        names = {e.lead_id: e.shop.name for e in events if e.type == "lead.added"}
        calls = {}
        for call_id, (lead_id, turns) in voices.calls_in(events).items():
            sounds = {
                turn.turn_id: read_turn(turn, names[lead_id])
                for turn in turns
                if voices.may_voice(turn.speaker, by.get(call_id))
            }
            calls[call_id] = voices.lay_out(turns, sounds)
        size = voices.write(run, "bulbul", calls, voices.VOICES / run)
        silent = sum(not cue.voiced for _, cues in calls.values() for cue in cues)
        seconds = sum(len(sound) for sound, _ in calls.values()) / voices.RATE
        print(f"{run}: {len(calls)} calls, {seconds:.0f} s, {size / 1000:.0f} KB, {silent} turns not voiced")
    cost = spent["characters"] * RUPEES["tts_chars"]
    print(f"{spent['characters']} characters, ₹{cost:.2f} at list price ({spent['kept']} read before)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("runs", nargs="+", type=Path)
    main(parser.parse_args().runs)
