"""Sound for recorded runs: one WebM file per call, and `cues.json` saying who speaks when.

Two ways to get there: `scripts/voice_recording.py` has Bulbul read a transcript, and `scripts/save_run.py
--with-audio` keeps what was really said in a demo-town run. `source` says which.

**A visitor is never given a voice, and never recorded.** Events don't say who answered a call, so it is kept
beside them. A shop's line has a voice only where that says "simulated" or "invented"; not knowing is a no.
"""

import json
import re
from collections.abc import Sequence
from dataclasses import asdict, dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Literal

import av
import numpy as np

from reachable.call.numbers import DIGIT_WORDS
from reachable.events import RunEvent
from reachable.settings import ROOT

VOICES = ROOT / "apps" / "web" / "public" / "voices"
ANSWERED_BY = ROOT / "fixtures" / "runs" / "answered-by.json"
RATE = 16000  # what the calls themselves use
BIT_RATE = 24_000
MAX_BYTES = 1_000_000  # for all calls of a search, in each of the two formats

SETTLE_MS = 300  # from a shopkeeper's last word to the final transcript
BREATH_MS = 250  # the least between two turns
TAIL_MS = 400

AnsweredBy = Literal["simulated", "invented", "visitor"]


@dataclass(frozen=True)
class Turn:
    """Times are in ms since the call was picked up, which is where its sound begins."""

    turn_id: str
    speaker: str
    text: str
    lang: str
    first_ms: int  # of its first event
    final_ms: int
    style: str = "neutral"


@dataclass(frozen=True)
class Cue:
    turn_id: str
    speaker: str
    start_ms: int
    end_ms: int
    voiced: bool = True


def _ms(at: str) -> int:
    return round(datetime.fromisoformat(at).timestamp() * 1000)


def calls_in(events: Sequence[RunEvent]) -> dict[str, tuple[str, list[Turn]]]:
    """call_id → (lead_id, its turns), without the calls in which nobody spoke."""
    leads = {e.call_id: e.lead_id for e in events if e.type == "call.started"}
    picked_up = {e.call_id: _ms(e.at) for e in events if e.type == "call.status" and e.status == "connected"}
    styles = {e.turn_id: e.style for e in events if e.type == "tone.applied"}
    first: dict[str, int] = {}
    turns: dict[str, dict[str, Turn]] = {}
    for e in events:
        if e.type != "call.turn" or e.call_id not in picked_up:
            continue
        at = max(_ms(e.at) - picked_up[e.call_id], 0)
        first.setdefault(e.turn_id, at)
        if e.final:  # a second final cuts the first to what was heard
            turns.setdefault(e.call_id, {})[e.turn_id] = Turn(
                e.turn_id, e.speaker, e.text, e.lang, first[e.turn_id], at, styles.get(e.turn_id, "neutral")
            )
    return {
        call: (leads[call], sorted(by_id.values(), key=lambda t: t.first_ms)) for call, by_id in turns.items()
    }


def may_voice(speaker: str, answered_by: AnsweredBy | str | None) -> bool:
    return speaker == "agent" or answered_by in ("simulated", "invented")


def lay_out(turns: Sequence[Turn], sounds: dict[str, np.ndarray]) -> tuple[np.ndarray, list[Cue]]:
    """One call's sound, on the clock of its events, because the page can hold a line back but not bring it
    forward. The agent begins when its first event says so, a shop ends just before its final. Where Bulbul
    takes longer than the call did, what follows waits.

    A turn without a sound is only a moment (`start_ms` = `end_ms`, `voiced: false`)."""
    cues: list[Cue] = []
    free = 0
    for turn in turns:
        sound = sounds.get(turn.turn_id)
        if sound is None:
            at = max(turn.first_ms, free)
            cues.append(Cue(turn.turn_id, turn.speaker, at, at, voiced=False))
            continue
        length = round(len(sound) * 1000 / RATE)
        start = turn.first_ms if turn.speaker == "agent" else turn.final_ms - SETTLE_MS - length
        start = max(start, free)
        cues.append(Cue(turn.turn_id, turn.speaker, start, start + length))
        free = start + length + BREATH_MS
    whole = np.zeros((cues[-1].end_ms + TAIL_MS) * RATE // 1000, np.int16)
    for cue in cues:
        if cue.voiced:
            sound, at = sounds[cue.turn_id], cue.start_ms * RATE // 1000
            whole[at : at + len(sound)] = sound[: len(whole) - at]
    return whole, cues


def level(sound: np.ndarray, rms: float = 2600) -> np.ndarray:
    """Every voice about equally loud. The phone filter takes a lot out of a shopkeeper's."""
    samples = sound.astype(float)
    voiced = samples[np.abs(samples) > 200]
    if not len(voiced):
        return sound
    gain = min(rms / np.sqrt((voiced**2).mean()), 30_000 / np.abs(samples).max())
    return (samples * gain).astype(np.int16)


# What was said, where Saaras wrote it in a way that reads aloud wrongly.
_SAID = {"5 L-चा": "पाच लिटरचा", "Bigwan Chowk": "भिगवण चौक"}
_MASKED = re.compile(r"\+91 (\d\d)•••\s?••(\d{3})")
HIDDEN = None  # stands for the digits nobody may hear


def to_say(text: str, lang: str) -> list[str | None]:
    """The line as Bulbul should read it. A masked number is read digit by digit, with a tone (`HIDDEN`) for
    the part that is masked: made-up digits would be a lie, and could be somebody's number."""
    for written, said in _SAID.items():
        text = text.replace(written, said)
    parts: list[str | None] = []
    end = 0
    for number in _MASKED.finditer(text):
        front, back = (
            " ".join(DIGIT_WORDS[lang][int(d)].split()[0] for d in digits) for digits in number.groups()
        )
        parts += [f"{text[end : number.start()]}{front}".strip(), HIDDEN]
        end, parts = number.end(), [*parts, back]
    rest = text[end:].strip()
    if parts and rest:
        parts[-1] = f"{parts[-1]}{'' if rest[0] in ',.' else ' '}{rest}"
    elif rest:
        parts.append(rest)
    return parts


def tone(seconds: float = 0.7) -> np.ndarray:
    n = np.arange(int(RATE * seconds))
    fade = np.minimum(1, np.minimum(n, n[::-1]) / (RATE * 0.01))
    return (np.sin(2 * np.pi * 1000 * n / RATE) * fade * 1200).astype(np.int16)


def encode(sound: np.ndarray, path: Path) -> None:
    """Opus in WebM, or AAC in MP4 (`.m4a`) for the Safaris that can't play that."""
    opus = path.suffix == ".webm"
    with av.open(path, "w", format="webm" if opus else "ipod") as container:
        stream = container.add_stream("libopus" if opus else "aac", rate=RATE, layout="mono")
        stream.bit_rate = BIT_RATE
        frame = av.AudioFrame.from_ndarray(sound[None, :], format="s16", layout="mono")
        frame.sample_rate = RATE
        for packet in (*stream.encode(frame), *stream.encode(None)):
            container.mux(packet)


def decode(path_or_file: Any, channels: Literal["mono", "stereo"] = "mono") -> np.ndarray:  # noqa: ANN401
    """(channels, samples) at `RATE`."""
    resampler = av.AudioResampler(format="s16p", layout=channels, rate=RATE)
    with av.open(path_or_file) as container:
        frames = [f for frame in container.decode(audio=0) for f in resampler.resample(frame)]
    frames += resampler.resample(None)
    return np.concatenate([f.to_ndarray() for f in frames], axis=1)


def loud_stretches(side: np.ndarray, gap_ms: int = 350) -> list[tuple[int, int]]:
    """Where one side of a call is talking, in ms. Pauses shorter than `gap_ms` don't count."""
    step = RATE // 50
    frames = side[: len(side) // step * step].reshape(-1, step).astype(float)
    talking = np.flatnonzero(np.sqrt((frames**2).mean(axis=1)) > 150) * 20
    stretches: list[tuple[int, int]] = []
    for at in map(int, talking):
        if stretches and at - stretches[-1][1] <= gap_ms:
            stretches[-1] = (stretches[-1][0], at + 20)
        else:
            stretches.append((at, at + 20))
    return stretches


def mix(shop: np.ndarray, agent: np.ndarray) -> np.ndarray:
    """Both sides of a real recording as one. They can talk at once, hence the clipping."""
    both = level(shop).astype(int) + level(agent).astype(int)
    return np.clip(both, -32768, 32767).astype(np.int16)


def cues_from_sound(turns: Sequence[Turn], shop: np.ndarray, agent: np.ndarray) -> list[Cue]:
    """For a real recording: each side's talking, shared out among its turns. An agent's stretch belongs to
    the last turn that had begun by its middle, a shop's to the first that settles after it."""
    spans: dict[str, list[tuple[int, int]]] = {}
    for speaker, side in (("shop", shop), ("agent", agent)):
        own = [t for t in turns if t.speaker == speaker]
        for start, end in loud_stretches(side) if own else []:
            if speaker == "agent":
                turn = next((t for t in reversed(own) if t.first_ms <= (start + end) / 2), own[0])
            else:
                # A sound long before any line of theirs began was never written down (pune-budget, 27 Dec:
                # a word over the start of the intro). It is nobody's line.
                turn = next((t for t in own if t.final_ms >= end - 200), own[-1])
                if turn.first_ms > end + 2000:
                    continue
            spans.setdefault(turn.turn_id, []).append((start, end))
    cues, latest = [], 0
    for turn in turns:
        heard = spans.get(turn.turn_id)
        start, end = (heard[0][0], heard[-1][1]) if heard else (turn.first_ms, turn.first_ms)
        start = max(start, latest)  # they can talk over each other, but the page goes line by line
        cues.append(Cue(turn.turn_id, turn.speaker, start, max(end, start), voiced=bool(heard)))
        latest = start
    return cues


def write(
    run: str,
    source: Literal["bulbul", "recorded"],
    calls: dict[str, tuple[np.ndarray | None, list[Cue]]],
    directory: Path,
) -> int:
    """`calls`: call_id → its sound, if it may have one, and its cues. Returns the bytes of WebM."""
    directory.mkdir(parents=True, exist_ok=True)
    listed, sizes = {}, {".webm": 0, ".m4a": 0}
    for call_id, (sound, cues) in calls.items():
        for suffix in sizes if sound is not None else ():
            file = directory / f"{call_id}{suffix}"
            encode(sound, file)
            sizes[suffix] += file.stat().st_size
        listed[call_id] = {
            "file": None if sound is None else f"{call_id}.webm",
            "file_m4a": None if sound is None else f"{call_id}.m4a",
            "duration_ms": 0 if sound is None else len(sound) * 1000 // RATE,
            "turns": [asdict(cue) for cue in cues],
        }
    if max(sizes.values()) > MAX_BYTES:
        raise ValueError(f"{run}: too much sound, {sizes}")
    text = json.dumps({"run": run, "source": source, "calls": listed}, indent=1)
    (directory / "cues.json").write_text(text + "\n", encoding="utf-8")
    return sizes[".webm"]


def answered_by(run: str) -> dict[str, str] | None:
    """call_id → who answered, for a recorded run. None if nobody wrote it down."""
    known = json.loads(ANSWERED_BY.read_text(encoding="utf-8")) if ANSWERED_BY.exists() else {}
    return known.get(run)
