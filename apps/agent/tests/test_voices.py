"""Sound for recorded runs: who may be heard, and cues that fit the sound. No network."""

import asyncio
import io
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest

from reachable import settings, voices
from reachable.call.recorder import CallRecorder
from reachable.runlog import read_events
from reachable.store import KeptCall
from reachable.voices import RATE, Cue, Turn, calls_in, cues_from_sound, lay_out, may_voice, to_say

RECORDED = sorted(settings.RECORDED.glob("*.jsonl"))
SHIPPED = sorted(voices.VOICES.glob("*/cues.json"))


def hum(ms: int) -> np.ndarray:
    return (np.sin(np.arange(ms * RATE // 1000) / 5) * 3000).astype(np.int16)


def turn(n: int, speaker: str, first: int, final: int) -> Turn:
    return Turn(f"t{n}", speaker, "हो", "mr-IN", first, final)


CALL = [turn(1, "agent", 100, 2000), turn(2, "shop", 4000, 9000), turn(3, "agent", 9900, 12000)]


@pytest.mark.parametrize("who", ["visitor", None, "", "someone"])
def test_only_a_known_simulated_shop_gets_a_voice(who: str | None) -> None:
    assert not may_voice("shop", who)
    assert may_voice("agent", who)
    assert may_voice("shop", "simulated") and may_voice("shop", "invented")


def test_sound_keeps_to_the_clock_of_the_call() -> None:
    sound, cues = lay_out(CALL, {"t1": hum(1900), "t2": hum(3000), "t3": hum(1000)})
    assert [(c.start_ms, c.end_ms) for c in cues] == [(100, 2000), (5700, 8700), (9900, 10900)]
    for cue in cues:
        assert np.abs(sound[cue.start_ms * RATE // 1000 :][:1600]).max() > 2000
    assert not sound[cues[0].end_ms * RATE // 1000 + 1 : cues[1].start_ms * RATE // 1000].any()


def test_a_slow_voice_holds_up_the_next() -> None:
    _, cues = lay_out(CALL, {"t1": hum(1900), "t2": hum(9000), "t3": hum(1000)})
    assert cues[1].start_ms == cues[0].end_ms + voices.BREATH_MS
    assert cues[2].start_ms == cues[1].end_ms + voices.BREATH_MS


def test_a_visitor_is_left_out() -> None:
    sound, cues = lay_out(CALL, {"t1": hum(1900), "t3": hum(1000)})
    assert cues[1] == Cue("t2", "shop", 4000, 4000, voiced=False)
    assert not sound[2100 * RATE // 1000 : 9900 * RATE // 1000].any()


def test_a_masked_number_is_never_filled_in() -> None:
    assert to_say("घ्या, +91 98••• ••364.", "mr-IN") == ["घ्या, नऊ आठ", None, "तीन सहा चार."]
    assert to_say("नाही.", "mr-IN") == ["नाही."]


def test_a_real_recording_gives_each_turn_its_sound() -> None:
    def silence(ms: int) -> np.ndarray:
        return np.zeros(ms * RATE // 1000, np.int16)

    agent = np.concatenate([silence(200), hum(1800), silence(8000), hum(1500), silence(500)])
    shop = np.concatenate([silence(4000), hum(1500), silence(700), hum(2300), silence(3500)])
    first, second, third = cues_from_sound(CALL, shop, agent)
    assert (first.start_ms, first.end_ms) == pytest.approx((200, 2000), abs=40)
    assert (second.start_ms, second.end_ms) == pytest.approx((4000, 8500), abs=40)
    assert (third.start_ms, third.end_ms) == pytest.approx((10000, 11500), abs=40)
    assert not cues_from_sound(CALL, silence(12000), agent)[1].voiced


def test_a_word_nobody_wrote_down_is_no_line() -> None:
    """pune-budget, 27 Dec: the shop said a word over the start of the intro, and Saaras never wrote it. Its
    line then seemed to begin 6 s before it did."""

    def silence(ms: int) -> np.ndarray:
        return np.zeros(ms * RATE // 1000, np.int16)

    agent = np.concatenate([silence(200), hum(1800), silence(8000), hum(1500), silence(500)])
    shop = np.concatenate([silence(500), hum(800), silence(2700), hum(4500), silence(3500)])
    second = cues_from_sound(CALL, shop, agent)[1]
    assert (second.start_ms, second.end_ms) == pytest.approx((4000, 8500), abs=40)


@pytest.mark.parametrize("path", RECORDED, ids=lambda p: p.stem)
def test_it_is_written_down_who_answered_every_recorded_call(path: Path) -> None:
    by = voices.answered_by(path.stem)
    assert by is not None
    assert set(calls_in(read_events(path))) <= set(by)
    assert set(by.values()) <= {"simulated", "invented", "visitor"}


@pytest.mark.parametrize("path", SHIPPED, ids=lambda p: p.parent.name)
def test_shipped_sound_fits_its_run(path: Path) -> None:
    run = path.parent.name
    told, by = json.loads(path.read_text()), voices.answered_by(run)
    calls = calls_in(read_events(settings.RECORDED / f"{run}.jsonl"))
    assert told["run"] == run and told["calls"].keys() == calls.keys()
    named = {"cues.json"}
    for call_id, call in told["calls"].items():
        assert [c["turn_id"] for c in call["turns"]] == [t.turn_id for t in calls[call_id][1]]
        at = 0
        for cue in call["turns"]:
            assert at <= cue["start_ms"] <= cue["end_ms"] <= call["duration_ms"]
            at = cue["start_ms"] if told["source"] == "recorded" else cue["end_ms"]
            assert not cue["voiced"] or may_voice(cue["speaker"], by[call_id])
        for name in filter(None, (call["file"], call["file_m4a"])):
            named.add(name)
            length = voices.decode(str(path.parent / name)).shape[1] * 1000 / RATE
            assert length == pytest.approx(call["duration_ms"], abs=150)
    assert {p.name for p in path.parent.iterdir()} == named  # nothing left over from an earlier try
    for suffix in ("webm", "m4a"):
        assert sum(p.stat().st_size for p in path.parent.glob(f"*.{suffix}")) < voices.MAX_BYTES


def test_the_six_recordings_have_voices() -> None:
    have = {p.parent.name for p in SHIPPED}
    assert {p.stem for p in RECORDED if not p.stem.startswith("live-")} <= have


def test_a_visitor_cannot_be_kept() -> None:
    with pytest.raises(ValueError, match="never recorded"):
        KeptCall("visitor", b"sound")


async def test_nothing_is_left_of_a_call_that_changed_hands() -> None:
    recorder = CallRecorder()
    recorder._path.write_bytes(b"the shop, before the visitor")
    await recorder.discard()
    await recorder.start(None)  # taken while it still rang: it must not begin afterwards
    assert await recorder.take() is None
    assert not recorder._path.parent.exists()


async def test_a_call_that_stayed_with_the_shop_is_kept() -> None:
    recorder = CallRecorder()
    recorder._path.write_bytes(b"sound")
    recorder.stop()
    assert await recorder.take() == b"sound"
    assert not recorder._path.parent.exists()


async def test_a_slow_file_holds_nobody_up_and_is_still_kept_whole() -> None:
    recorder, finished = CallRecorder(), asyncio.Event()

    class Slow:
        async def aclose(self) -> None:
            await finished.wait()
            recorder._path.write_bytes(b"all of it")

    recorder._recorder = Slow()
    recorder.stop()
    taking = asyncio.create_task(recorder.take())
    await asyncio.sleep(0.01)
    assert not taking.done()
    finished.set()
    assert await taking == b"all of it"


def test_stereo_comes_back_as_shop_and_agent(tmp_path: Path) -> None:
    import av

    path = tmp_path / "call.ogg"
    with av.open(str(path), "w") as container:
        stream = container.add_stream("libopus", rate=RATE, layout="stereo")
        both = np.stack([hum(1000), np.zeros(RATE, np.int16)], axis=1).reshape(1, -1)
        frame = av.AudioFrame.from_ndarray(both, format="s16", layout="stereo")
        frame.sample_rate = RATE
        for packet in (*stream.encode(frame), *stream.encode(None)):
            container.mux(packet)
    shop, agent = voices.decode(io.BytesIO(path.read_bytes()), "stereo")
    assert np.abs(shop).max() > 1000 > 100 > np.abs(agent).max()


def test_a_run_nobody_wrote_down_is_refused(tmp_path: Path) -> None:
    run = tmp_path / "demo-unknown.jsonl"
    run.write_text(RECORDED[0].read_text())
    script = settings.ROOT / "scripts" / "voice_recording.py"
    done = subprocess.run([sys.executable, script, run], capture_output=True, text=True, check=False)
    assert done.returncode and "was a visitor on the line?" in done.stderr
