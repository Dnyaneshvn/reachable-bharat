"""Mayura under the calls and in the summary, and Dictate at the ask line. No network."""

import asyncio
import json
from pathlib import Path

import httpx
import pytest

from reachable.call import prompt
from reachable.call.record import CallRecord
from reachable.gloss import Glosses
from reachable.runlog import RunLog, fold_glosses
from reachable.sarvam import dictate
from reachable.search.words import Finding, _rules, plain_summary, summary
from reachable.usage import Meter


class Sarvam:
    """Mayura says what `english` holds, Prism agrees unless told otherwise, 105B writes `written`."""

    def __init__(
        self,
        english: dict[str, str],
        *,
        same: float = 0.97,
        wrong: float = 0.02,
        written: dict | None = None,
        gone: dict[str, str] | None = None,
    ) -> None:
        """`gone`: what Prism finds missing from an English line."""
        self.english, self.same, self.wrong, self.written = english, same, wrong, written
        self.gone = gone or {}
        self.asked: list[dict] = []
        self.wait = asyncio.Event()
        self.wait.set()

    async def __call__(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        path = request.url.path
        if path == "/translate":
            self.asked.append(body)
            await self.wait.wait()
            return httpx.Response(200, json={"translated_text": self.english[body["input"]]})
        if path == "/v2/systemone":
            line = body["state"].rsplit("\n", 1)[-1]
            p = {"same": self.same, "wrong": self.wrong, self.gone.get(line): 0.95}
            answers = {q: {"noul": p.get(q, 0.02)} for q in body["questions"]}
            return httpx.Response(200, json={"answers": answers})
        fields = body["tools"][0]["function"]["parameters"]["required"]
        self.asked.append({"fields": fields})
        call = {"function": {"arguments": json.dumps({f: self.written[f] for f in fields})}}
        return httpx.Response(
            200,
            json={
                "usage": {"prompt_tokens": 1, "completion_tokens": 1},
                "choices": [{"message": {"tool_calls": [call]}}],
            },
        )

    def client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(transport=httpx.MockTransport(self))


def a_call(log: RunLog) -> CallRecord:
    record = CallRecord(log, "call-1", "lead-1")
    record.start()
    record.status("connected")
    return record


async def test_a_turn_is_said_again_with_its_english(tmp_path: Path) -> None:
    sarvam = Sarvam({"हो, आहे.": "Yes, we have it.", "किंमत किती?": "What is the price?"})
    log, meter = RunLog("run_x", tmp_path), Meter()
    async with sarvam.client() as client:
        glosses = Glosses(log, client, meter)
        log.on_turn = glosses.add
        record = a_call(log)
        record.shop_turn("हो", "mr-IN", final=False)
        record.shop_turn("हो, आहे.", "mr-IN", final=True)
        record.agent_turn(record.new_turn(), "किंमत किती?", "mr-IN", final=True)
        record.shop_turn("₹1350.", "mr-IN", final=True)
        record.shop_turn("Yes, thank you.", "en-IN", final=True)
        before = len(log.events)
        await glosses.settle()
    assert [body["model"] for body in sarvam.asked] == ["mayura:v1"] * 2  # not the number, not the English
    added = log.events[before:]
    assert {(e.turn_id, e.text, e.gloss_en) for e in added} == {
        ("call-1-t1", "हो, आहे.", "Yes, we have it."),
        ("call-1-t2", "किंमत किती?", "What is the price?"),
    }
    assert record.transcript().count("हो, आहे.") == 1
    assert meter.used["agent"]["mayura_chars"] == len("हो, आहे.किंमत किती?")
    # A saved run has each line once, with its English on it.
    folded = fold_glosses(log.events)
    assert [e.seq for e in folded] == [*range(1, before + 1)]
    turns = [e.gloss_en for e in folded if e.type == "call.turn" and e.final]
    assert turns == ["Yes, we have it.", "What is the price?", None, None]


async def test_what_the_agent_repeats_is_translated_once(tmp_path: Path) -> None:
    sarvam = Sarvam({"आहे का?": "Do you have it?"})
    log = RunLog("run_x", tmp_path)
    async with sarvam.client() as client:
        glosses = Glosses(log, client, Meter())
        log.on_turn = glosses.add
        for i in (1, 2, 3):
            record = CallRecord(log, f"call-{i}", "lead-1")
            record.agent_turn(record.new_turn(), "आहे का?", "mr-IN", final=True)
            if i == 2:
                await glosses.settle()
        await glosses.settle()
    assert len(sarvam.asked) == 1
    assert [e.turn_id for e in log.events if e.gloss_en] == ["call-1-t1", "call-2-t1", "call-3-t1"]


async def test_the_call_does_not_wait_for_mayura(tmp_path: Path) -> None:
    sarvam = Sarvam({"हो, आहे.": "Yes, we have it."})
    sarvam.wait.clear()  # Mayura never answers
    log = RunLog("run_x", tmp_path)
    async with sarvam.client() as client:
        glosses = Glosses(log, client, Meter())
        log.on_turn = glosses.add
        record = a_call(log)
        record.shop_turn("हो, आहे.", "mr-IN", final=True)
        record.agent_turn(record.new_turn(), "OK", "en-IN", final=True)
        record.end()
        log.emit("run.ended", reason="found")
        assert [e.type for e in log.events[-3:]] == ["call.turn", "call.ended", "run.ended"]
        sarvam.wait.set()
        await glosses.settle()
    assert log.events[-1].type == "run.ended"  # too late, so it is left out


@pytest.mark.parametrize("why", ["a wrong amount", "a wrong thing", "cut short since", "Mayura is down"])
async def test_no_english_rather_than_wrong_english(tmp_path: Path, why: str) -> None:
    said = "साडे तेराशे रुपये"
    sarvam = Sarvam(
        {said: "Thirteen hundred and thirty rupees"},
        same=0.04 if why == "a wrong amount" else 0.97,
        wrong=0.89 if why == "a wrong thing" else 0.02,
    )
    client = sarvam.client()
    if why == "Mayura is down":
        client = httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(503)))
    log = RunLog("run_x", tmp_path)
    glosses = Glosses(log, client, Meter())
    log.on_turn = glosses.add
    record = a_call(log)
    turn = record.new_turn()
    record.agent_turn(turn, said, "mr-IN", final=True)
    if why == "cut short since":
        log.on_turn = None
        record.agent_turn(turn, "साडे", "mr-IN", final=True)
    await glosses.settle()
    await client.aclose()
    assert all(e.gloss_en is None for e in log.events if e.type == "call.turn")


SENT_ON = "हो, रानवाटा hardware, Nare, इथे drill machine मिळतील."
HALF = "Yes, the hardware store is located at Ranwata Hardware, Nare."  # as Mayura had it, 2026-12-26
WHOLE = "Yes, you can get drill machines at Ranwata Hardware, Nare."


@pytest.mark.parametrize("fact", ["item", "have", "got", "price", "place"])
async def test_a_missing_fact_gets_the_line_translated_again(tmp_path: Path, fact: str) -> None:
    async def english(sarvam: Sarvam) -> str | None:
        log = RunLog("run_x", tmp_path)
        async with sarvam.client() as client:
            glosses = Glosses(log, client, Meter())
            log.on_turn = glosses.add
            a_call(log).shop_turn(SENT_ON, "mr-IN", final=True)
            await glosses.settle()
        return log.events[-1].gloss_en

    second = {"english": WHOLE}
    assert await english(Sarvam({SENT_ON: WHOLE})) == WHOLE
    assert await english(Sarvam({SENT_ON: HALF}, gone={HALF: fact}, written=second)) == WHOLE
    # The second one is checked too.
    assert await english(Sarvam({SENT_ON: HALF}, gone={HALF: fact, WHOLE: fact}, written=second)) is None


async def test_the_agents_fixed_lines_need_no_translation(tmp_path: Path) -> None:
    sarvam = Sarvam({})
    log = RunLog("run_x", tmp_path)
    async with sarvam.client() as client:
        glosses = Glosses(log, client, Meter())
        log.on_turn = glosses.add
        record = a_call(log)
        for line in (prompt.disclosure("mr-IN"), prompt.who("ta-IN"), prompt.thanks("mr-IN")):
            record.agent_turn(record.new_turn(), line, "mr-IN", final=True)
        await glosses.settle()
    assert sarvam.asked == []
    english = [e.gloss_en for e in log.events if e.type == "call.turn" and e.gloss_en]
    assert english == [prompt.disclosure("en-IN"), prompt.who("en-IN"), prompt.thanks("en-IN")]


async def test_a_number_never_reaches_mayura_unmasked(tmp_path: Path) -> None:
    sarvam = Sarvam({})
    log = RunLog("run_x", tmp_path)
    async with sarvam.client() as client:
        glosses = Glosses(log, client, Meter())
        log.on_turn = glosses.add
        with pytest.raises(KeyError):
            a_call(log).shop_turn("नंबर घ्या 98230 45678", "mr-IN", final=True)
            await asyncio.gather(*glosses._tasks)
            raise KeyError
    assert "•••" in sarvam.asked[0]["input"] and "45678" not in sarvam.asked[0]["input"]


HAS = [Finding("Anvay Surgical", "अन्वय सर्जिकल", "Bhigwan Chowk", 0.9, "has it", 1850)]
EN = "Anvay Surgical has the walker for ₹1,850, 0.9 km away."
TA = "Anvay Surgical-ல walker ₹1,850-க்கு இருக்கு, 0.9 km தூரத்துல."


async def test_mayura_says_the_summary_in_tamil() -> None:
    sarvam = Sarvam({EN: TA}, written={"text_en": EN})
    async with sarvam.client() as client:
        assert await summary("ta-IN", "walker", HAS, client, Meter()) == (TA, EN)
    assert sarvam.asked[0] == {"fields": ["text_en"]}
    assert sarvam.asked[1]["target_language_code"] == "ta-IN"


async def test_marathi_and_english_need_no_mayura() -> None:
    marathi = "अन्वय सर्जिकलकडे वॉकर ₹1,850 ला आहे, 0.9 किमीवर."
    sarvam = Sarvam({}, written={"text": marathi, "text_en": EN})
    async with sarvam.client() as client:
        assert await summary("mr-IN", "वॉकर", HAS, client, Meter()) == (marathi, EN)
        assert await summary("en-IN", "walker", HAS, client, Meter()) == (EN, EN)


async def test_a_summary_with_another_price_is_not_used() -> None:
    sarvam = Sarvam({EN: TA.replace("1,850", "1,580")}, written={"text_en": EN})
    async with sarvam.client() as client:
        text, _ = await summary("ta-IN", "walker", HAS, client, Meter())
    assert text == plain_summary("ta-IN", HAS, declined=False)


DEAR = Finding("Ranvata Hardware", "रानवाटा हार्डवेअर", "Narhe", 1.0, "has it, but over the price limit", 4200)
FITS = Finding("Dongarmatha Hardware", "डोंगरमाथा हार्डवेअर", "Katraj", 5.3, "has it", 2650)
FIRST = "Dongarmatha Hardware has it for ₹2,650, 5.3 km away."
THEN = "Ranvata Hardware has it for ₹4,200, over your limit."


async def test_the_summary_starts_with_the_shop_within_the_limit() -> None:
    async def told(written: str) -> str:
        async with Sarvam({}, written={"text_en": written}).client() as client:
            return (await summary("en-IN", "drill", [DEAR, FITS], client, Meter(), limit=3000))[0]

    plain = plain_summary("en-IN", [FITS, DEAR], declined=False)
    assert plain.startswith("Dongarmatha") and "Ranvata" in plain
    assert await told(f"{FIRST} {THEN}") == f"{FIRST} {THEN}"
    assert await told(f"{THEN} {FIRST}") == plain  # called first, but it isn't what the buyer can use
    assert await told(f"Dongarmatha Hardware has it for ₹2,650. {THEN}") == plain  # not how far
    # With nothing within the limit, the dear one is what there is to tell.
    async with Sarvam({}, written={"text_en": THEN}).client() as client:
        assert (await summary("en-IN", "drill", [DEAR], client, Meter(), limit=3000))[0] == THEN


def test_the_writer_is_told_only_what_applies() -> None:
    silent = Finding("Navpaya", "नवपाया", "Katraj", 5.4, "never answered")
    no = Finding("Bhakkam", "भक्कम", "Narhe", 4.7, "doesn't have it")
    assert "never answered" not in _rules([FITS, DEAR], "x") and "over the price" in _rules([FITS, DEAR], "x")
    assert "never answered" in _rules([FITS, silent], "x") and "over the price" not in _rules([FITS], "x")
    assert "nobody" in _rules([no, silent], "x") and "nobody" not in _rules([no, DEAR], "x")


async def test_dictate_sends_the_model_and_reads_the_language() -> None:
    def sarvam(request: httpx.Request) -> httpx.Response:
        form = request.content
        assert request.url.path == "/v2/dictate"
        assert b"dictate-v1-2026-11-05" in form and b"OPUS" in form and b"audio/webm" in form
        usage = {"audio_duration_s": 4.2}
        answer = {"text": " 5 ଲିଟର ", "language_code": "or-IN", "degraded": None, "usage": usage}
        return httpx.Response(200, json=answer)

    meter = Meter()
    async with httpx.AsyncClient(transport=httpx.MockTransport(sarvam)) as client:
        heard = await dictate(client, b"OPUS", "audio/webm", meter=meter)
    assert (heard.text, heard.lang) == ("5 ଲିଟର", "od-IN")
    assert meter.used["agent"]["dictate_s"] == 4.2
