"""Content Studio: a shop owner's own voice for a demo-town shop, and dubbing a film.

**The shop's own voice.** An owner records a sample once and says, in that sample's consent record, that it
may be cloned. Their AI then answers stock calls in that voice, and its first sentence says it is an AI. Only
a shop speaks with a cloned voice, never our agent: `ShopVoice` refuses any side but "shop", and nothing under
`reachable.call` imports this module (a test checks it).

The sample, its consent record and anything said in the cloned voice stay out of git (`.gitignore`). Which
shop speaks with which voice is `REACHABLE_OWN_VOICE=<shop id>:<voice id>` in `.env`. Without it every shop
keeps its Bulbul voice.

Sarvam's side, from their docs, read 2026-12-26 (details in the worker-4 report in `notes/HANDOFF.md`):
- `POST /voices/create` makes the voice from 5 to 60 s of one speaker (10 to 15 s recommended). The API has
  no consent field: consent is a checkbox in the Studio app only. So it is kept here, checked before upload.
- `POST /voices/clone` speaks with it, ₹2 per 1,000 characters. Bulbul's `/text-to-speech` can't use a cloned
  voice, and LiveKit's plugin can't either, hence `ShopVoice`.
- `DELETE /voices/delete/{voice_id}` removes the voice and its audio. `forget_voice` below does that.
- Retention: "until an Owner sets a retention period, your workspace's data is retained indefinitely", and
  Content Studio can't yet be given its own period. Delete the voice when the demo is over.
"""

import asyncio
import base64
import hashlib
import io
import json
import os
import re
import wave
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any

import httpx
import numpy as np

from reachable import settings

TIMEOUT = 30
OWN = settings.ROOT / "demo" / "own-voice"  # in .gitignore: the sample, its consent, what the clone said

# Said in the cloned voice before anything else, so nobody takes it for the owner. No gendered verb, because
# the AI isn't a he or a she. Only the languages we can check ourselves: a shop in another one keeps Bulbul.
SAYS_IT_IS_AI = {
    "mr-IN": "नमस्कार, {name}. हा AI सहाय्यक बोलतोय, आवाज दुकानाच्या मालकांचा आहे.",
    "hi-IN": "नमस्ते, {name}. यह AI सहायक है, आवाज़ दुकान के मालिक की है.",
    "en-IN": "Hello, {name}. This is an AI assistant, speaking in the owner's voice.",
}


def _headers() -> dict[str, str]:
    return {"api-subscription-key": settings.sarvam_key()}


# --- consent ---------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Consent:
    """What the owner agreed to, kept beside the sample as `<sample>.consent.json`. `sample_sha256` ties it to
    this recording: another file needs its own consent."""

    speaker: str  # how they want to be named, in the report and nowhere public
    statement: str  # in their words
    given_on: str  # ISO date
    sample_sha256: str
    for_shop: str  # the demo-town shop id that may speak with it

    @staticmethod
    def path_for(sample: Path) -> Path:
        return sample.with_name(f"{sample.name}.consent.json")


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def record_consent(sample: Path, speaker: str, statement: str, for_shop: str) -> Consent:
    consent = Consent(speaker, statement.strip(), date.today().isoformat(), sha256(sample), for_shop)
    Consent.path_for(sample).write_text(json.dumps(consent.__dict__, ensure_ascii=False, indent=1) + "\n")
    return consent


def consent_for(sample: Path) -> Consent:
    """The consent for exactly this file, or an error."""
    path = Consent.path_for(sample)
    if not path.exists():
        raise PermissionError(
            f"no consent recorded for {sample.name}: run `python -m reachable.studio consent` first"
        )
    consent = Consent(**json.loads(path.read_text()))
    if consent.sample_sha256 != sha256(sample):
        raise PermissionError(f"{sample.name} changed after consent was given")
    if len(consent.statement) < 20:
        raise PermissionError("the consent statement is empty")
    return consent


# --- the voice library -----------------------------------------------------------------------------------


async def make_voice(client: httpx.AsyncClient, sample: Path, name: str, lang: str) -> dict[str, Any]:
    """The cloned voice, after checking consent. Returns Sarvam's `data`: `voice_id`, `reference_text`, …"""
    consent_for(sample)
    response = await client.post(
        f"{settings.SARVAM_URL}/voices/create",
        headers=_headers(),
        data={"name": name, "language": lang, "remove_background_noise": "true"},
        files={"file": (sample.name, sample.read_bytes())},
        timeout=60,
    )
    if response.status_code == 422:
        raise ValueError(f"Sarvam refused the sample: {response.text}")  # too short, quiet, two speakers…
    response.raise_for_status()
    return dict(response.json()["data"])


async def voices(client: httpx.AsyncClient) -> list[dict[str, Any]]:
    response = await client.get(f"{settings.SARVAM_URL}/voices", headers=_headers(), timeout=TIMEOUT)
    response.raise_for_status()
    return list(response.json()["data"]["voices"])


async def forget_voice(client: httpx.AsyncClient, voice_id: str) -> None:
    """Deletes the voice and its audio at Sarvam. It can't be used again, in the API or in Studio."""
    response = await client.delete(
        f"{settings.SARVAM_URL}/voices/delete/{voice_id}", headers=_headers(), timeout=TIMEOUT
    )
    response.raise_for_status()


async def speak(
    client: httpx.AsyncClient,
    text: str,
    lang: str,
    *,
    voice_id: str | None = None,
    ref_audio: bytes | None = None,
    pace: float = 1.0,
    rate: int = 16000,
) -> np.ndarray:
    """Mono int16 at `rate`. Either a saved voice (`voice_id`) or a clip of at most 15 s (`ref_audio`).
    At most 1,000 characters."""
    if (voice_id is None) == (ref_audio is None):
        raise ValueError("a voice_id or a ref_audio, not both")
    fields = {"text": text, "language_code": lang, "pace": str(pace), "output_audio_codec": "wav",
              "speech_sample_rate": str(rate)}  # fmt: skip
    if voice_id:
        fields["voice_id"] = voice_id
    # Always multipart, as the endpoint wants, also when no file goes with it.
    files: dict[str, tuple[str | None, bytes | str] | tuple[str, bytes, str]] = {
        name: (None, value) for name, value in fields.items()
    }
    if ref_audio is not None:
        files["ref_audio"] = ("ref.wav", ref_audio, "audio/wav")
    response = await client.post(
        f"{settings.SARVAM_URL}/voices/clone", headers=_headers(), files=files, timeout=TIMEOUT
    )
    response.raise_for_status()
    return read_wav(base64.b64decode(response.json()["audio_b64"]), rate)


def read_wav(blob: bytes, rate: int) -> np.ndarray:
    with wave.open(io.BytesIO(blob)) as file:
        if file.getframerate() != rate or file.getsampwidth() != 2:
            raise ValueError(
                f"expected 16-bit {rate} Hz, got {file.getsampwidth() * 8}-bit {file.getframerate()}"
            )
        samples = np.frombuffer(file.readframes(file.getnframes()), np.int16)
        return samples.reshape(-1, file.getnchannels())[:, 0].copy()


# --- a demo-town shop speaking with it -------------------------------------------------------------------


def own_voice(shop_id: str) -> str | None:
    """The voice id a shop speaks with instead of Bulbul, from `REACHABLE_OWN_VOICE=<shop id>:<voice id>`."""
    setting = os.environ.get("REACHABLE_OWN_VOICE", "")
    shop, _, voice = setting.partition(":")
    return voice.strip() if shop.strip() == shop_id and voice.strip() else None


_SENTENCE = re.compile(r"(?<=[.!?।])\s+")


@dataclass
class _Frame:
    """What the bot reads from a LiveKit `SynthesizedAudio`: only `.frame`."""

    frame: Any


class _Stream:
    def __init__(self, voice: "ShopVoice") -> None:
        self._voice, self._text, self._ended = voice, [], asyncio.Event()

    def push_text(self, text: str) -> None:
        self._text.append(text)

    def end_input(self) -> None:
        self._ended.set()

    async def __aiter__(self) -> AsyncIterator[_Frame]:
        from livekit import rtc

        await self._ended.wait()
        text = " ".join(self._text).strip()
        if not self._voice.introduced:
            text = f"{self._voice.introduction} {text}".strip()
            self._voice.introduced = True
        # One sentence at a time, so the first is heard while the next is made.
        for sentence in (s for s in _SENTENCE.split(text) if s.strip()):
            for chunk in [sentence[i : i + 900] for i in range(0, len(sentence), 900)]:
                samples = await speak(
                    self._voice.client, chunk, self._voice.lang, voice_id=self._voice.voice_id,
                    pace=self._voice.pace, rate=self._voice.rate,
                )  # fmt: skip
                self._voice.chars += len(chunk)
                yield _Frame(rtc.AudioFrame(samples.tobytes(), self._voice.rate, 1, len(samples)))


class ShopVoice:
    """In place of `make_tts(...)` for one shop: the same `stream()`, `prewarm()` and `aclose()` the bot uses.
    The first thing it says on a call is `SAYS_IT_IS_AI`."""

    def __init__(
        self, voice_id: str, lang: str, shop_name: str, *, side: str, pace: float = 1.0, rate: int = 16000
    ) -> None:
        if side != "shop":
            raise PermissionError("a cloned voice is only ever a shop's, never our agent's")
        if lang not in SAYS_IT_IS_AI:
            raise ValueError(f"no checked sentence saying it is an AI in {lang}")
        self.voice_id, self.lang, self.pace, self.rate = voice_id, lang, pace, rate
        self.introduction = SAYS_IT_IS_AI[lang].format(name=shop_name)
        self.introduced = False
        self.chars = 0  # ₹2 per 1,000
        self.client = httpx.AsyncClient()

    def prewarm(self) -> None:
        pass

    @asynccontextmanager
    async def stream(self) -> AsyncIterator[_Stream]:
        yield _Stream(self)

    async def aclose(self) -> None:
        await self.client.aclose()


# --- dubbing ---------------------------------------------------------------------------------------------

DUBBING = "/dubbing/jobs"


async def dub(
    client: httpx.AsyncClient,
    media: Path,
    *,
    source: str,
    targets: list[str],
    speakers: int,
    exports: list[str],
    name: str,
    poll_s: float = 10,
    log: Any = print,  # noqa: ANN401
) -> dict[str, Any]:
    """Uploads, starts and waits for one dubbing job. Returns the last `live-status` with its exports.

    Billed by the minute of `media` times the number of `targets`: ₹40 a minute each, pay as you go."""
    created = await client.post(
        f"{settings.SARVAM_URL}{DUBBING}",
        headers=_headers(),
        json={
            "src_lang": source,
            "target_langs": targets,
            "num_speakers": speakers,
            "export_options": exports,
            "voice_cloning": True,
            "editor_flow": False,
            "job_name": name,
        },
        timeout=TIMEOUT,
    )
    if created.is_error:
        raise RuntimeError(f"dubbing job refused: {created.status_code} {created.text}")
    job = created.json()["data"]
    mime = {".wav": "audio/wav", ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".m4a": "audio/mp4"}[media.suffix]
    # The upload URL is signed: our key must not go there.
    uploaded = await client.put(
        job["upload_url"], content=media.read_bytes(),
        headers={"Content-Type": mime, "x-ms-blob-type": "BlockBlob"}, timeout=120,
    )  # fmt: skip
    uploaded.raise_for_status()
    started = await client.post(
        f"{settings.SARVAM_URL}{DUBBING}/{job['job_id']}/start", headers=_headers(), timeout=TIMEOUT
    )
    if started.is_error:
        raise RuntimeError(f"dubbing job didn't start: {started.status_code} {started.text}")
    log(f"dubbing {job['job_id']} started")
    while True:
        await asyncio.sleep(poll_s)
        status = await client.get(
            f"{settings.SARVAM_URL}{DUBBING}/{job['job_id']}/live-status", headers=_headers(), timeout=TIMEOUT
        )
        status.raise_for_status()
        now = status.json().get("data", status.json())
        log(f"  {now.get('status')} {now.get('current_step_label') or ''} {now.get('progress') or ''}")
        if now.get("status") in ("completed", "partial_failure", "failed"):
            break
    return {
        "job_id": job["job_id"],
        "status": now,
        "exports": await dub_exports(client, job["job_id"], len(targets) * len(exports)),
    }


async def dub_exports(
    client: httpx.AsyncClient, job_id: str, expect: int, *, poll_s: float = 5, tries: int = 60
) -> list[dict[str, Any]]:
    """The files of a finished job. They are made a little after it says `completed` (2026-12-26), and their
    links last about 6 hours, so this can be asked again later for the same job without paying again."""
    for _ in range(tries):
        response = await client.get(
            f"{settings.SARVAM_URL}{DUBBING}/{job_id}/export-status",
            params={"limit": 100}, headers=_headers(), timeout=TIMEOUT,
        )  # fmt: skip
        response.raise_for_status()
        found = list(response.json().get("data", {}).get("exports", []))
        ready = [e for e in found if e.get("status") == "completed" and e.get("download_url")]
        if len(ready) >= expect or any(e.get("status") == "failed" for e in found):
            return found
        await asyncio.sleep(poll_s)
    return found


# --- by hand ---------------------------------------------------------------------------------------------

USAGE = """python -m reachable.studio …
  consent <sample> <shop id> <speaker>   asks for the owner's statement and keeps it beside the sample
  make <sample> <lang>                   the cloned voice; prints the line for .env
  try <voice id> <lang> <text>           says one line into demo/own-voice/<voice id>.wav
  list                                   the voices this workspace has at Sarvam
  forget <voice id>                      deletes the voice and its audio at Sarvam"""


async def _main(args: list[str]) -> None:
    async with httpx.AsyncClient() as client:
        match args:
            case ["consent", sample, shop, speaker]:
                print("In the owner's words: what may be done with this voice? End with an empty line.")
                lines = iter(input, "")
                consent = record_consent(Path(sample), speaker, "\n".join(lines), shop)
                print(f"kept in {Consent.path_for(Path(sample))} ({consent.given_on})")
            case ["make", sample, lang]:
                consent = consent_for(Path(sample))
                made = await make_voice(client, Path(sample), f"reachable-{consent.for_shop}", lang)
                print(f"heard: {made.get('reference_text')}")
                print(f"REACHABLE_OWN_VOICE={consent.for_shop}:{made['voice_id']}")
            case ["try", voice_id, lang, text]:
                samples = await speak(client, text, lang, voice_id=voice_id)
                OWN.mkdir(parents=True, exist_ok=True)
                out = OWN / f"{voice_id}.wav"
                with wave.open(str(out), "wb") as file:
                    file.setnchannels(1), file.setsampwidth(2), file.setframerate(16000)
                    file.writeframes(samples.tobytes())
                print(out)
            case ["list"]:
                for voice in await voices(client):
                    print(voice.get("id"), voice.get("name"), voice.get("created_at", ""))
            case ["forget", voice_id]:
                await forget_voice(client, voice_id)
                print(f"deleted {voice_id}")
            case _:
                print(USAGE)


if __name__ == "__main__":
    import sys

    asyncio.run(_main(sys.argv[1:]))
