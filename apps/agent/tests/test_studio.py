"""Content Studio: consent before cloning, a cloned voice only for a shop, saying it is an AI. Offline."""

import asyncio
import base64
import io
import subprocess
import sys
import wave
from pathlib import Path

import httpx
import numpy as np
import pytest

from reachable import settings
from reachable.studio import SAYS_IT_IS_AI, ShopVoice, consent_for, make_voice, own_voice, record_consent

STATEMENT = "I agree that my voice may be cloned for the Reachable demo shop, and deleted after."


def wav(samples: np.ndarray, rate: int = 16000) -> bytes:
    out = io.BytesIO()
    with wave.open(out, "wb") as file:
        file.setnchannels(1), file.setsampwidth(2), file.setframerate(rate)
        file.writeframes(samples.astype(np.int16).tobytes())
    return out.getvalue()


@pytest.fixture
def sample(tmp_path: Path) -> Path:
    path = tmp_path / "owner.wav"
    path.write_bytes(wav(np.sin(np.arange(16000 * 12) / 7) * 3000))
    return path


def test_no_consent_no_voice(sample: Path) -> None:
    calls: list[httpx.Request] = []
    client = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: calls.append(r) or httpx.Response(201))
    )
    with pytest.raises(PermissionError, match="no consent"):
        asyncio.run(make_voice(client, sample, "x", "mr-IN"))
    assert not calls  # nothing left the machine


def test_consent_is_for_this_recording_only(sample: Path) -> None:
    record_consent(sample, "the owner", STATEMENT, "dongarmatha-hardware")
    assert consent_for(sample).for_shop == "dongarmatha-hardware"
    sample.write_bytes(sample.read_bytes() + b"\0\0")
    with pytest.raises(PermissionError, match="changed"):
        consent_for(sample)


def test_empty_consent_is_none(sample: Path) -> None:
    record_consent(sample, "the owner", "  ok ", "dongarmatha-hardware")
    with pytest.raises(PermissionError, match="empty"):
        consent_for(sample)


def test_make_voice_sends_the_sample(sample: Path) -> None:
    record_consent(sample, "the owner", STATEMENT, "dongarmatha-hardware")
    seen: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(
            201, json={"status": "success", "data": {"voice_id": "svc-1", "status": "saved"}}
        )

    client = httpx.AsyncClient(transport=httpx.MockTransport(answer))
    made = asyncio.run(make_voice(client, sample, "reachable-dongarmatha-hardware", "mr-IN"))
    assert made["voice_id"] == "svc-1"
    assert seen[0].url.path == "/voices/create"
    assert b'name="language"\r\n\r\nmr-IN' in seen[0].content


def test_never_the_agents_voice() -> None:
    with pytest.raises(PermissionError):
        ShopVoice("svc-1", "mr-IN", "Dongarmatha Hardware", side="agent")


def test_no_unchecked_language() -> None:
    with pytest.raises(ValueError, match="ta-IN"):
        ShopVoice("svc-1", "ta-IN", "x", side="shop")


def test_nothing_on_the_agents_side_imports_studio() -> None:
    for path in (settings.ROOT / "apps" / "agent" / "reachable" / "call").rglob("*.py"):
        assert "studio" not in path.read_text(encoding="utf-8"), path


def test_own_voice_is_for_one_shop(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("REACHABLE_OWN_VOICE", "dongarmatha-hardware:svc-1")
    assert own_voice("dongarmatha-hardware") == "svc-1"
    assert own_voice("ranvata-hardware") is None
    monkeypatch.setenv("REACHABLE_OWN_VOICE", "dongarmatha-hardware:")
    assert own_voice("dongarmatha-hardware") is None
    monkeypatch.delenv("REACHABLE_OWN_VOICE")
    assert own_voice("dongarmatha-hardware") is None


def test_first_sentence_says_it_is_an_ai() -> None:
    texts: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        fields = request.content.decode("utf-8", "replace")
        texts.append(fields.split('name="text"\r\n\r\n')[1].split("\r\n")[0])
        assert 'name="voice_id"\r\n\r\nsvc-1' in fields
        sound = base64.b64encode(wav(np.ones(1600) * 100)).decode()
        return httpx.Response(200, json={"audio_b64": sound, "request_id": "r"})

    async def call() -> int:
        voice = ShopVoice("svc-1", "mr-IN", "डोंगरमाथा हार्डवेअर", side="shop")
        voice.client = httpx.AsyncClient(transport=httpx.MockTransport(answer))
        frames = 0
        for line in ["हॅलो, बोला.", "हो, आहे. 2650 रुपये."]:
            async with voice.stream() as stream:
                stream.push_text(line)
                stream.end_input()
                async for audio in stream:
                    frames += audio.frame.samples_per_channel
        await voice.aclose()
        return frames

    assert asyncio.run(call()) == 1600 * len(texts)
    intro = SAYS_IT_IS_AI["mr-IN"].format(name="डोंगरमाथा हार्डवेअर")
    assert " ".join(texts[:3]).startswith(intro.split(". ")[0])
    assert "AI" in " ".join(texts[:2])
    assert sum("AI" in t for t in texts) == 1  # once a call, not every reply


def test_every_sentence_names_the_ai() -> None:
    for lang, line in SAYS_IT_IS_AI.items():
        assert "AI" in line and "{name}" in line, lang


def test_samples_stay_out_of_git() -> None:
    for path in [
        "demo/own-voice/owner.wav",
        "demo/own-voice/owner.m4a.consent.json",
        "design/review/dub/x.mp4",
    ]:
        ignored = subprocess.run(["git", "check-ignore", "-q", path], cwd=settings.ROOT, check=False)
        assert ignored.returncode == 0, path


def test_cli_without_arguments_prints_usage() -> None:
    out = subprocess.run(
        [sys.executable, "-m", "reachable.studio"], capture_output=True, text=True, check=True,
        cwd=settings.ROOT / "apps" / "agent",
    )  # fmt: skip
    assert "forget <voice id>" in out.stdout
