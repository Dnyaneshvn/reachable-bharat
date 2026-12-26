"""A photo of a label becomes the line in the ask box. No network."""

import io
import json
from collections.abc import Iterator
from pathlib import Path
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from reachable import settings
from reachable.api import app as module
from reachable.sarvam import read_document
from reachable.search.photo import Label, NoLabel, only_the_picture, read_label
from reachable.usage import Meter


def picture(kind: str = "JPEG", size: tuple[int, int] = (40, 20), **save: object) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", size, "white").save(out, kind, **save)
    return out.getvalue()


class Sarvam:
    """Document AI reads `text`, after one look that finds it still running, and 105B answers `answers`."""

    def __init__(self, text: str, *answers: dict, ends: str = "completed") -> None:
        self.text, self.answers, self.ends = text, [*answers], ends
        self.states = ["pending", "running", ends]
        self.sent: list[bytes] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path.endswith("/parse"):
            self.sent.append(request.content)
            return httpx.Response(201, json={"job_id": "j1", "status": "pending", "run_id": "r"})
        if path.endswith("/j1/status"):
            return httpx.Response(200, json={"status": self.states.pop(0)})
        if path.endswith("/j1/results"):
            pages = [{"blocks": [{"text": self.text}]}]
            return httpx.Response(
                200, json={"usage": {"pages_succeeded": 1}, "documents": [{"pages": pages}]}
            )
        call = {"function": {"arguments": json.dumps(self.answers.pop(0))}}
        usage = {"prompt_tokens": 1, "completion_tokens": 1}
        return httpx.Response(200, json={"usage": usage, "choices": [{"message": {"tool_calls": [call]}}]})

    def client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(transport=httpx.MockTransport(self))


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("reachable.sarvam.LOOK_AGAIN_SECONDS", 0)


def says(details: str, *items: str, could_be: tuple[str, ...] = (), kind: str = "label") -> dict:
    return {"kind": kind, "details": details, "items": [*items], "could_be": [*could_be]}


async def read(sarvam: Sarvam) -> Label:
    async with sarvam.client() as client:
        return await read_label(picture(), "mr-IN", client, Meter())


async def test_a_label_is_one_item() -> None:
    sarvam = Sarvam("BALL BEARING\n6203-2RS\nLOT 2241", says("6203-2RS", "बेअरिंग 6203-2RS"))
    assert await read(sarvam) == Label("BALL BEARING\n6203-2RS\nLOT 2241", ["बेअरिंग 6203-2RS"])
    assert b"sarvam-vision-v1" in sarvam.sent[0]


async def test_a_list_is_a_choice() -> None:
    sarvam = Sarvam("वॉकर - १\nझाडू - २", says("", "वॉकर", " झाडू - २", "झाडू", "", kind="list"))
    assert (await read(sarvam)).items == ["वॉकर", "झाडू"]


async def test_a_number_cut_short_is_asked_about() -> None:
    both = ("6203 बेअरिंग", "6203-2RS बेअरिंग")
    assert (await read(Sarvam("6203", says("6203", "6203 बेअरिंग", could_be=both)))).items == [*both]
    # A label is one thing, however 105B cuts it up.
    assert (await read(Sarvam("BULB 9W B22", says("9W", "बल्ब 9W", "बल्ब B22")))).items == ["बल्ब 9W"]
    # What it says is clear, so there is nothing to ask, whatever 105B thinks.
    clear = says("12V 5Ah", "बॅटरी 12V 5Ah", could_be=("बॅटरी 12V 5Ah", "बॅटरी ETZ5"))
    assert (await read(Sarvam("BATTERY 12V 5Ah ETZ5", clear))).items == ["बॅटरी 12V 5Ah"]


async def test_no_number_that_is_not_on_the_label() -> None:
    right, wrong = says("५ लिटर", "५ लिटर कुकर"), says("5", "7 लिटर कुकर")
    assert (await read(Sarvam("कुकर 5 L", wrong, right))).items == ["५ लिटर कुकर"]
    with pytest.raises(ValueError, match="adding numbers"):
        await read(Sarvam("कुकर 5 L", wrong, wrong))


async def test_only_labels() -> None:
    for sarvam in (Sarvam("Happy Birthday Aai!", says("", kind="neither")), Sarvam("  \n△")):
        with pytest.raises(NoLabel):
            await read(sarvam)


async def test_a_failed_job() -> None:
    async with Sarvam("x", ends="failed").client() as client:
        with pytest.raises(ValueError, match="failed"):
            await read_document(client, b"jpeg", meter=Meter())


def test_where_it_was_taken_stays_here() -> None:
    exif = Image.Exif()
    exif[0x0112] = 6  # lying on its side
    exif.get_ifd(0x8825)[2] = (18.0, 26.0, 41.0)
    exif[0x010F] = "PhoneMaker"
    sent = only_the_picture(picture(exif=exif))
    assert b"PhoneMaker" not in sent
    with Image.open(io.BytesIO(sent)) as image:
        assert not image.getexif() and image.size == (20, 40)


@pytest.mark.parametrize("kind", ["PNG", "WEBP"])
def test_every_kind_is_sent_as_a_small_jpeg(kind: str) -> None:
    with Image.open(io.BytesIO(only_the_picture(picture(kind, (3000, 1500))))) as image:
        assert image.format == "JPEG" and image.size == (2000, 1000)


def test_not_a_picture() -> None:
    for wrong in (b"GIF89a not one", picture()[:200], picture("GIF")):
        with pytest.raises(NoLabel):
            only_the_picture(wrong)


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[TestClient]:
    monkeypatch.setattr(settings, "RUNS", tmp_path)
    for name in ("SUPABASE_URL", "SUPABASE_SECRET_KEY"):
        monkeypatch.delenv(name, raising=False)
    with TestClient(module.app) as client:
        yield client


SENT = {"content": b"JPEG", "headers": {"Content-Type": "image/jpeg"}}


def test_the_endpoint(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    label = AsyncMock(return_value=Label("6203-2RS", ["बेअरिंग 6203-2RS"]))
    monkeypatch.setattr(module, "read_label", label)
    body = client.post("/api/photo", **SENT).json()
    assert body == {"text": "बेअरिंग 6203-2RS", "read": "6203-2RS", "question": None}
    label.return_value = Label("वॉकर\nझाडू", ["वॉकर", "झाडू"])
    body = client.post("/api/photo?buyer_lang=hi-IN", **SENT).json()
    assert label.await_args.args[:2] == (b"JPEG", "hi-IN")
    assert body["text"] is None and body["question"]["text"] == "इनमें से कौन सी चीज़ ढूँढूँ?"
    assert body["question"]["options"] == [
        {"id": "item-1", "label": "वॉकर"},
        {"id": "item-2", "label": "झाडू"},
    ]
    for wrong, status, code in (
        (NoLabel("nothing"), 422, "no_label"),
        (TimeoutError(), 503, "unavailable"),
        (httpx.ConnectError("down"), 503, "unavailable"),
    ):
        label.side_effect = [wrong]
        response = client.post("/api/photo", **SENT)
        assert (response.status_code, response.json()["error"]["code"]) == (status, code)
    # That was the fifth.
    assert client.post("/api/photo", **SENT).json()["error"]["code"] == "rate_limited"
    assert settings.PHOTOS_PER_VISITOR == 5


def test_other_files_are_refused(client: TestClient) -> None:
    pdf = client.post("/api/photo", content=b"%PDF", headers={"Content-Type": "application/pdf"})
    big = client.post("/api/photo", content=b"x" * 4_000_001, headers={"Content-Type": "image/png"})
    assert (pdf.status_code, big.status_code) == (415, 413)
