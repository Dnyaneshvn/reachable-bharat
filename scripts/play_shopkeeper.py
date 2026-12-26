"""Plays the shopkeeper in a real `/api/try` call, to test the whole path and time the replies.

    cd apps/agent && uv run reachable-agent dev      # one terminal
    cd apps/agent && uv run reachable-api            # another
    uv run --project apps/agent scripts/play_shopkeeper.py found

It joins the LiveKit room as the visitor, the way the browser does, and speaks lines made with Bulbul. The
agent can't tell the difference: it hears audio. Costs about ₹3 a call. The shop and number are invented.
"""

import argparse
import asyncio
import base64
import json
import re
import statistics
import time
import urllib.request

import numpy as np
from livekit import rtc
from reachable import settings

RATE = 16000
FRAME = RATE // 50  # 20 ms
VOICED = 400  # RMS. Bulbul's silence is digital zero and Opus adds very little.
NUMBER = "नऊ शून्य शून्य शून्य शून्य, शून्य एक दोन तीन चार"

# (what the agent said, what to answer). First unused match wins; None matches anything, but only once the
# lines before it are used up. Anything else gets a plain yes in that language.
SCENARIOS: dict[str, tuple[str, str, list[tuple[str | None, str]]]] = {
    "found": ("mr-IN", "nilesh_mr_conversation", [
        (r"उघड|चेन", "हो, चेनची आहे, पूर्ण उघडते."),
        (r"आहे का", "हो, आहे ना. Double bed ची आहे."),
        (r"किंमत|किती|केवढ|भाव", "साडेतेराशे रुपये."),
        (r"1350|१३५०|तेराशे|बरोबर", "हो, बरोबर."),
        (None, "ठीक आहे, पाठवा त्यांना."),
    ]),
    "referral": ("mr-IN", "nilesh_mr_conversation", [
        (r"आहे का", "नाही हो, डबल बेडची नाहीये आमच्याकडे."),
        (r"दुसर|दुकान|कुठे|कोणाकडे|माहीत|माहिती",
         "शिंदे ट्रेडर्सला विचारा, एस टी स्टँडजवळ. त्यांच्याकडे मिळेल."),
        (r"नंबर|फोन|क्रमांक", f"हो, घ्या. {NUMBER}."),
        (r"पुन्हा|परत", f"{NUMBER}."),
        (r"(\d[\s,]*){7,}|•|बरोबर", "हो, बरोबर आहे."),
        (None, "ठीक आहे."),
    ]),
    "hindi": ("hi-IN", "nilesh_mr_conversation", [
        (r"खुल|चेन|ज़िप|उघड", "हाँ जी, चेन वाली है, पूरी खुलती है।"),
        (r"आहे का|है\?", "भाई, हिंदी में बोलिए। हाँ, डबल बेड की मच्छरदानी है हमारे पास।"),
        (r"कीमत|क़ीमत|कितन|दाम|किंमत|किती", "बारह सौ रुपये की है।"),
        (r"1200|बारह|सही|बाराशे", "हाँ जी, सही है।"),
        (None, "ठीक है, भेज दीजिए।"),
    ]),
    "barge-in": ("mr-IN", "nilesh_mr_conversation", [
        (None, "थांबा, थांबा, कोण बोलतंय?"),  # over the question
        (r"आहे का|AI", "अच्छा. हो, आहे डबल बेडची."),
        (r"किंमत|किती", "साडेतेराशे रुपये."),
        (r"1350|१३५०|तेराशे|बरोबर", "हो, बरोबर."),
    ]),
    # Asks who is calling, though it has just been told, and doesn't answer until it is told again.
    "who": ("mr-IN", "nilesh_mr_conversation", [
        (r"आहे का", "कोण बोलतंय?"),
        (r"आहे का", "हो, आहे. 4200 रुपये."),
        (r"4,?200|४२००|चार हजार|बरोबर", "हो, बरोबर."),
        (None, "ठीक आहे."),
    ]),
    # Stops to think in the middle of a sentence. "|1.5|" is that many seconds of silence.
    "pauses": ("mr-IN", "nilesh_mr_conversation", [
        (r"आहे का", "हो, आहे, |0.7| double bed ची आहे."),
        (r"किंमत|किती|केवढ|भाव", "त्याची किंमत आहे |1.5| साडेतेराशे रुपये."),
        (r"1,?350|१३५०|तेराशे|बरोबर", "हो, बरोबर, पण |1.2| एकच पीस आहे."),
        (None, "ठीक आहे, पाठवा त्यांना."),
    ]),
    "pauses-no": ("mr-IN", "nilesh_mr_conversation", [
        (r"आहे का", "नाही हो, म्हणजे |1.0| डबल बेडची नाहीये आमच्याकडे."),
        (r"दुसर|दुकान|कुठे|कोणाकडे|माहीत|माहिती", "तुम्ही शिंदे ट्रेडर्सला |1.5| विचारा, एस टी स्टँडजवळ."),
        (r"नंबर|फोन|क्रमांक", "एक मिनिट, बघून |2.0| सांगतो. नाही, नंबर नाहीये."),
        (None, "ठीक आहे."),
    ]),
    "no-answer": ("mr-IN", "", []),
}  # fmt: skip

# One plain call in every language a visitor can pick (docs/LANGUAGES.md): they have it, for 1350, said the
# way people say it. Per language: the voice; "yes, we have it"; the price; "yes, right"; "fine"; and what
# the agent says when it asks about the zip, asks the price, or reads it back.
_FOUND = {
    "mr-IN": (
        "nilesh_mr_conversation", "हो, आहे ना आमच्याकडे.",
        "साडेतेराशे रुपये.", "हो, बरोबर.", "ठीक आहे, पाठवा त्यांना.",
        "उघड|चेन", "किंमत|किती|केवढ|भाव", "तेराशे|बरोबर",
    ),
    "hi-IN": (
        "rahul_hi_conversational", "हाँ जी, है हमारे पास।",
        "साढ़े तेरह सौ रुपये।", "हाँ जी, सही है।", "ठीक है, भेज दीजिए।",
        "खुल|चेन|ज़िप", "कीमत|क़ीमत|कितन|दाम", "तेरह|सही",
    ),
    "en-IN": (
        "dev_en_conversational", "Yes, we have it.",
        "Thirteen fifty rupees.", "Yes, that's right.", "Okay, send them over.",
        "zip|open", "price|how much|cost", "thirteen|right|correct",
    ),
    "ta-IN": (
        "arun_ta_customer", "ஆமா, எங்ககிட்ட இருக்கு.",
        "ஆயிரத்து முன்னூத்தி அம்பது ரூபா.", "ஆமா, சரிதான்.", "சரிங்க, வர சொல்லுங்க.",
        "ஜிப்|திற|zip", "விலை|எவ்வளவு|எவ்ளோ", "முன்னூ|சரியா",
    ),
    "te-IN": (
        "srinath_te_customer", "అవునండి, మా దగ్గర ఉంది.",
        "పదమూడు వందల యాభై రూపాయలు.", "అవును, కరెక్టే.", "సరే, పంపించండి.",
        "జిప్|తెరవ|zip", "ధర|ఎంత|రేటు", "పదమూడు|కరెక్ట|సరైన|correct",
    ),
    "kn-IN": (
        "chetan_kn_conversation", "ಹೌದು, ನಮ್ಮ ಹತ್ರ ಇದೆ.",
        "ಸಾವಿರದ ಮುನ್ನೂರ ಐವತ್ತು ರೂಪಾಯಿ.", "ಹೌದು, ಸರಿ.", "ಸರಿ, ಕಳಿಸಿ.",
        "ಜಿಪ್|ತೆಗೆ|zip", "ಬೆಲೆ|ಎಷ್ಟು|ರೇಟ್", "ಮುನ್ನೂರ|ಸರಿನಾ|ಅಲ್ವಾ",
    ),
    "bn-IN": (
        "arnab_bn_conversation", "হ্যাঁ, আমাদের কাছে আছে।",
        "সাড়ে তেরোশো টাকা।", "হ্যাঁ, ঠিক আছে।", "আচ্ছা, পাঠিয়ে দিন।",
        "চেন|খোলা|zip", "দাম|কত", "তেরো|ঠিক",
    ),
    "gu-IN": (
        "bhavik_gu_conversation", "હા, અમારી પાસે છે.",
        "સાડા તેરસો રૂપિયા.", "હા, બરાબર.", "સારું, મોકલી આપો.",
        "ચેન|ખૂલ|ખુલ|zip", "ભાવ|કિંમત|કેટલ", "તેરસો|બરાબર",
    ),
}  # fmt: skip
YES = {"mr-IN": "हो.", "hi-IN": "हाँ जी.", "en-IN": "Yes.", "ta-IN": "ஆமா.", "te-IN": "అవును.", "kn-IN": "ಹೌದು.",
       "bn-IN": "হ্যাঁ।", "gu-IN": "હા."}  # fmt: skip
for _lang, (_voice, _have, _price, _right, _fine, *_asks) in _FOUND.items():
    _zip, _how_much, _back = _asks
    SCENARIOS[_lang] = (_lang, _voice, [
        (rf"1,?350|{_back}", _right), (_how_much, _price), (_zip, YES[_lang]), (r"[?？]", _have),
        (None, _fine),
    ])  # fmt: skip


def post(url: str, body: dict, headers: dict | None = None) -> dict:
    request = urllib.request.Request(
        url, json.dumps(body).encode(), {"Content-Type": "application/json", **(headers or {})}
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def synthesise(text: str, lang: str, speaker: str, pace: float = 1.0) -> np.ndarray:
    """The line as 16 kHz samples, cut right after the last word so the end can be timed."""
    body = {
        "model": "bulbul:v4-flash", "text": text, "language_code": lang, "speaker": speaker, "pace": pace,
        "output_audio_codec": "linear16", "speech_sample_rate": RATE,
    }  # fmt: skip
    key = {"api-subscription-key": settings.sarvam_key()}
    audio = base64.b64decode(post(f"{settings.SARVAM_URL}/text-to-speech", body, key)["audios"][0])
    start = 44 if audio[:4] == b"RIFF" else 0
    samples = np.frombuffer(audio[start : start + (len(audio) - start) // 2 * 2], np.int16)
    loud = np.flatnonzero(np.abs(samples) > 500)
    return samples[loud[0] : loud[-1] + 1]


def with_pauses(text: str, lang: str, speaker: str) -> np.ndarray:
    """A line with silence where it says "|1.5|"."""
    parts = re.split(r"\|([\d.]+)\|", text)
    sound = [synthesise(part.strip(), lang, speaker) for part in parts[::2]]
    silence = [np.zeros(int(float(seconds) * RATE), np.int16) for seconds in parts[1::2]]
    pairs = zip(sound, [*silence, sound[0][:0]], strict=True)
    return np.concatenate([piece for pair in pairs for piece in pair])


class Shopkeeper:
    def __init__(self, scenario: str) -> None:
        self.lang, speaker, script = SCENARIOS[scenario]
        self.scenario = scenario
        self.script = [(pattern, text) for pattern, text in script]
        self.yes = YES[self.lang]
        lines = [text for _, text in script] + ([self.yes] if script else [])
        self.voice = {text: with_pauses(text, self.lang, speaker) for text in lines}
        self.room = rtc.Room()
        self.events: list[dict] = []
        self.agent_heard_at = 0.0  # last moment the agent was audible
        self.agent_sound: list[float] = []  # every 20 ms in which it was
        self.lines: list[tuple[float, float, str]] = []  # when our own lines began and ended
        self.first_seen: dict[str, float] = {}  # by turn_id
        self.over = asyncio.Event()

    async def run(self, live: dict) -> None:
        self.room.on("data_received", self._on_data)
        self.room.on("track_subscribed", self._on_track)
        self.room.on("disconnected", lambda _: self.over.set())
        await self.room.connect(live["url"], live["token"])
        for _ in range(100):
            if self.events:
                break
            await asyncio.sleep(0.1)
        else:
            raise SystemExit("No events after 10 s. Is `reachable-agent dev` running and registered?")
        if self.script:
            await asyncio.sleep(1.5)
            source = rtc.AudioSource(RATE, 1, queue_size_ms=60)
            track = rtc.LocalAudioTrack.create_audio_track("mic", source)
            options = rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_MICROPHONE)
            await self.room.local_participant.publish_track(track, options)
            talking = asyncio.create_task(self._talk(source))
        await asyncio.wait_for(self.over.wait(), 150)
        if self.script:
            talking.cancel()
        await self.room.disconnect()

    def _on_data(self, packet: rtc.DataPacket) -> None:
        if packet.topic != "run-events":
            return
        event = json.loads(packet.data)
        self.events.append(event)
        if event["type"] == "call.turn":
            if event["final"]:
                print(f"  {event['at'][14:23]} {event['speaker']:5} {event['lang']}  {event['text']}")
        else:
            rest = {k: v for k, v in event.items() if k not in ("v", "run", "seq", "at", "type")}
            print(f"  {event['at'][14:23]} {event['type']}  {json.dumps(rest, ensure_ascii=False)[:230]}")

    def _on_track(self, track: rtc.Track, *_: object) -> None:
        if track.kind == rtc.TrackKind.KIND_AUDIO:
            self._listening = asyncio.create_task(self._listen(track))

    async def _listen(self, track: rtc.Track) -> None:
        async for event in rtc.AudioStream(track, sample_rate=RATE, num_channels=1, frame_size_ms=20):
            samples = np.frombuffer(event.frame.data, np.int16).astype(float)
            if np.sqrt((samples**2).mean()) < VOICED:
                continue
            self.agent_heard_at = time.monotonic()
            self.agent_sound.append(self.agent_heard_at)

    def replies(self) -> list[tuple[str, float | None]]:
        """Per line: seconds from the end of our last word to the agent's next sound. None if the agent was
        still talking while we were, because then its next sound isn't a reply."""
        found: list[tuple[str, float | None]] = []
        for start, end, text in self.lines:
            after = [t for t in self.agent_sound if t > start]
            overlapped = bool(after) and after[0] < end + 0.1
            if after:
                found.append((text, None if overlapped else after[0] - end))
        return found

    async def _talk(self, source: rtc.AudioSource) -> None:
        """A microphone never stops sending, so silence goes out between lines."""
        pending = np.zeros(0, np.int16)
        while True:
            if not len(pending) and (line := self._next_line()):
                pending, began, speaking = self.voice[line], time.monotonic(), True
                line_said = line
            else:
                speaking = bool(len(pending))
            chunk, pending = pending[:FRAME], pending[FRAME:]
            chunk = np.pad(chunk, (0, FRAME - len(chunk)))
            await source.capture_frame(rtc.AudioFrame(chunk.tobytes(), RATE, 1, FRAME))
            if speaking and not len(pending):
                self.lines.append((began, time.monotonic() + source.queued_duration, line_said))

    def _next_line(self) -> str | None:
        """Answers 1.5 s after the agent's last sound. Or, in `barge-in`, talks over it."""
        turns = [e for e in self.events if e["type"] == "call.turn"]
        if not turns or turns[-1]["speaker"] != "agent" or not self.agent_heard_at:
            return None
        # The text arrives as the voice starts. Wait to have heard it, or we would answer over it.
        seen = self.first_seen.setdefault(turns[-1]["turn_id"], time.monotonic())
        if self.agent_heard_at < seen + 0.3:
            return None
        quiet = time.monotonic() - self.agent_heard_at
        interrupt = self.scenario == "barge-in" and len(self.script) == 4
        if interrupt:
            if self._agent_talking_for(turns[-1]) < 0.7:
                return None
        elif quiet < 1.5 or not turns[-1]["final"]:
            return None
        if turns[-1]["turn_id"] == getattr(self, "_answered", None):
            return None
        # The disclosure alone isn't a question. Wait for the one that follows it.
        if len({e["turn_id"] for e in turns if e["speaker"] == "agent"}) == 1:
            return None
        self._answered = turns[-1]["turn_id"]
        for i, (pattern, text) in enumerate(self.script):
            if re.search(pattern, turns[-1]["text"]) if pattern else i == 0:
                del self.script[i]
                return text
        return self.yes

    def _agent_talking_for(self, turn: dict) -> float:
        if getattr(self, "_talking", (None, 0))[0] != turn["turn_id"]:
            self._talking = (turn["turn_id"], time.monotonic())
        return time.monotonic() - self._talking[1]


async def play(scenario: str, api: str, item: str | None = None) -> list[dict]:
    shopkeeper = Shopkeeper(scenario)
    # `hindi` is about a shopkeeper who doesn't speak the language the call opens in.
    ask = {"lang": scenario if scenario in _FOUND else "mr-IN", **({"item": item} if item else {})}
    started = await asyncio.to_thread(post, f"{api}/api/try", ask)
    print(f"{scenario}: {started['run_id']}")
    await shopkeeper.run(started["live"])
    with urllib.request.urlopen(f"{api}/api/runs/{started['run_id']}/events", timeout=10) as response:
        logged = json.load(response)["events"]
    # Events before we joined are only in the log, so compare what arrived with the same stretch of it.
    got = {event["seq"]: event for event in shopkeeper.events}
    missed = [e["seq"] for e in logged if got and e["seq"] > min(got) and got.get(e["seq"]) != e]
    print(f"{scenario}: {len(logged)} events logged, {len(got)} live, missed or changed: {missed or 'none'}")
    for start, _, text in shopkeeper.lines:
        sound = [t for t in shopkeeper.agent_sound if t > start]
        if sound and sound[0] - start < 0.1:
            # The agent was talking when this line began. When did it stop?
            pairs = zip(sound, [*sound[1:], sound[-1] + 9], strict=True)
            stop = next(this for this, after in pairs if after - this > 0.4)
            print(f"{scenario}: agent went quiet {(stop - start) * 1000:.0f} ms into {text}")
    for text, delay in shopkeeper.replies():
        print(f"{scenario}: {'talked over' if delay is None else f'{delay * 1000:5.0f} ms'} after {text}")
    ms = [delay * 1000 for _, delay in shopkeeper.replies() if delay is not None]
    if ms:
        print(f"{scenario}: last word to first sound: median {statistics.median(ms):.0f} ms of {len(ms)}")
    return logged


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("scenarios", nargs="+", choices=SCENARIOS)
    parser.add_argument("--api", default="http://127.0.0.1:8000")
    parser.add_argument("--item", help="ask for this instead of the mosquito net")
    options = parser.parse_args()
    for name in options.scenarios:
        asyncio.run(play(name, options.api, options.item))
