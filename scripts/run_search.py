"""Starts a real search in the demo town and plays the buyer: watches it, and answers if it asks something.

    cd apps/agent && uv run reachable-agent dev      # one terminal
    cd apps/agent && uv run reachable-api            # another
    uv run --project apps/agent scripts/run_search.py "डबल बेडची मच्छरदाणी" --max-price 1500

Everything in it is real except who answers. `--take lead-2` answers that shop's call here instead of leaving
it to the simulated shopkeeper, with a few lines made by Bulbul.
"""

import argparse
import asyncio
import json
import time
import urllib.error
import urllib.request

import numpy as np
from livekit import rtc
from reachable import settings

from play_shopkeeper import FRAME, RATE, synthesise

# Said one after another, each once the agent has been quiet for a moment.
TAKEN = ["हो, आहे आमच्याकडे.", "नऊशे रुपये.", "हो, बरोबर.", "ठीक आहे, धन्यवाद."]


def post(url: str, body: dict) -> dict:
    request = urllib.request.Request(url, json.dumps(body).encode(), {"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise SystemExit(f"{error.code}: {error.read().decode()}") from error


class Buyer:
    def __init__(self, api: str, options: argparse.Namespace) -> None:
        self.api, self.options = api, options
        self.events: list[dict] = []
        self.planned, self.over = asyncio.Event(), asyncio.Event()
        self.tasks: list[asyncio.Task] = []

    async def watch(self, started: dict) -> None:
        self.run_id = started["run_id"]
        self.room = await self._join(started["live"])
        with urllib.request.urlopen(f"{self.api}/api/runs/{self.run_id}/events", timeout=10) as response:
            for event in json.load(response)["events"]:
                self._see(event)
        await asyncio.wait_for(self.planned.wait(), 40)  # or no worker was free
        if self.options.take and not self.options.mid_call:
            await self._take()
        await self._post("start", {})
        await asyncio.wait_for(self.over.wait(), 900)
        await self.room.disconnect()

    async def _join(self, live: dict) -> rtc.Room:
        room = rtc.Room()
        room.on("data_received", self._on_data)
        room.on("disconnected", lambda _: self.over.set() if room is self.room else None)
        await room.connect(live["url"], live["token"])
        return room

    async def _post(self, what: str, body: dict) -> dict:
        return await asyncio.to_thread(post, f"{self.api}/api/search/{self.run_id}/{what}", body)

    async def _take(self) -> None:
        """Like the page: moves over to the connection that may speak, and stays on it afterwards."""
        taken = await self._post("take", {"lead_id": self.options.take})
        old, self.room = self.room, await self._join(taken["live"])
        await old.disconnect()
        self.tasks.append(asyncio.create_task(self._play_shop(self.room)))

    def _on_data(self, packet: rtc.DataPacket) -> None:
        if packet.topic == "run-events":
            self._see(json.loads(packet.data))

    def _see(self, event: dict) -> None:
        if any(event["seq"] == seen["seq"] for seen in self.events):
            return
        self.events.append(event)
        kind, at = event["type"], event["at"][14:21]
        if kind == "call.turn":
            if event["final"]:
                print(f"  {at}   {event['speaker']:5} {event['lang'][:2]}  {event['text']}")
            return
        rest = {k: v for k, v in event.items() if k not in ("v", "run", "seq", "at", "type")}
        if kind == "lead.added":
            self.planned.set()
            rest = {
                "lead_id": rest["lead_id"],
                "shop": rest["shop"]["name"],
                "source": rest["source"],
                "referred_by": rest.get("referred_by"),
                "km": rest.get("road_km"),
            }
        print(f"  {at} {kind}  {json.dumps(rest, ensure_ascii=False)[:420]}")
        if kind == "brief.question":
            self.tasks.append(asyncio.create_task(self._reply(event)))
        if kind == "proposal.raised":
            self.tasks.append(asyncio.create_task(self._answer(event["proposal_id"])))
        if self.options.mid_call and self._in_call("connected"):
            self.options.mid_call = False
            self.tasks.append(asyncio.create_task(self._take()))

    async def _answer(self, proposal_id: str) -> None:
        await asyncio.sleep(3)
        await self._post("answer", {"proposal_id": proposal_id, "accepted": not self.options.decline})

    async def _reply(self, question: dict) -> None:
        """The first option, unless `--reply` says otherwise: a number, words of your own, or "skip"."""
        await asyncio.sleep(1)
        given = self.options.reply.pop(0) if self.options.reply else "1"
        if given == "skip":
            await self._post("skip", {})
            return
        if given.isdigit():
            option = question["options"][int(given) - 1]["id"]
        else:  # a buyer who sees their answer among the options taps it
            option = next((o["id"] for o in question["options"] if o["label"] == given), None)
        what = {"option_id": option} if option else {"text": given}
        await self._post("reply", {"question_id": question["question_id"], **what})

    async def _play_shop(self, room: rtc.Room) -> None:
        voice = [synthesise(line, "mr-IN", "ishita_mr_conversational") for line in TAKEN]
        heard_at, spoke = 0.0, False

        async def listen(track: rtc.Track) -> None:
            nonlocal heard_at, spoke
            async for event in rtc.AudioStream(track, sample_rate=RATE, num_channels=1, frame_size_ms=20):
                if np.sqrt((np.frombuffer(event.frame.data, np.int16).astype(float) ** 2).mean()) > 400:
                    heard_at, spoke = time.monotonic(), True

        def hear(track: rtc.Track, *_: object) -> None:
            if track.kind == rtc.TrackKind.KIND_AUDIO:
                self.tasks.append(asyncio.create_task(listen(track)))

        room.on("track_subscribed", hear)
        for person in room.remote_participants.values():  # in the middle of a call it is already there
            for publication in person.track_publications.values():
                if publication.track:
                    hear(publication.track)
        while not self._in_call("ringing"):
            await asyncio.sleep(0.1)
        await asyncio.sleep(2)
        source = rtc.AudioSource(RATE, 1, queue_size_ms=60)
        microphone = await room.local_participant.publish_track(
            rtc.LocalAudioTrack.create_audio_track("mic", source),
            rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_MICROPHONE),
        )
        print("  (picked up)")
        pending = np.zeros(0, np.int16)
        while not self._in_call("ended"):
            if not len(pending) and voice and spoke and time.monotonic() - heard_at > 1.8:
                pending, spoke = voice.pop(0), False
                if self.options.hang_up and len(voice) < len(TAKEN) - 1:
                    print("  (hanging up)")
                    await room.local_participant.unpublish_track(microphone.sid)
                    return
            chunk, pending = pending[:FRAME], pending[FRAME:]
            chunk = np.pad(chunk, (0, FRAME - len(chunk)))
            await source.capture_frame(rtc.AudioFrame(chunk.tobytes(), RATE, 1, FRAME))

    def _in_call(self, status: str) -> bool:
        """Has the call to the shop we play got this far?"""
        calls = {
            e["call_id"]
            for e in self.events
            if e["type"] == "call.started" and e["lead_id"] == self.options.take
        }
        return any(
            e.get("call_id") in calls and (e.get("status") == status or e["type"] == f"call.{status}")
            for e in self.events
        )


async def main(options: argparse.Namespace) -> None:
    ask = {
        "text": options.item,
        "buyer_lang": options.lang,
        "radius_km": options.distance,
    }
    if options.call_lang:  # else Marathi in a town, and the place's language anywhere else
        ask["call_lang"] = options.call_lang
    if options.place:  # "11.018,76.968": anywhere in India (docs/API.md, "Anywhere")
        lat, lng = (float(n) for n in options.place.split(","))
        ask["place"] = {"lat": lat, "lng": lng}
    else:
        ask["town"] = options.town
    if options.max_price:
        ask["max_price_inr"] = options.max_price
    began = time.monotonic()
    started = await asyncio.to_thread(post, f"{options.api}/api/search", ask)
    planned = time.monotonic() - began
    print(f"{started['run_id']}, planned in {planned:.1f} s, up to {started['searches_left']} more today")
    buyer = Buyer(options.api, options)
    await buyer.watch(started)
    for task in buyer.tasks:
        task.cancel()
    calls = [e for e in buyer.events if e["type"] == "call.ended"]
    print(
        f"{len(calls)} calls, {[c['duration_s'] for c in calls]} s; {time.monotonic() - began:.0f} s in all"
    )
    cost = settings.RUNS / f"{started['run_id']}.cost.json"  # only when the agent runs on this machine
    if cost.exists():
        print(cost.read_text().strip())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("item")
    parser.add_argument("--max-price", type=int)
    parser.add_argument("--distance", type=float, default=5)
    parser.add_argument("--lang", default="mr-IN")
    parser.add_argument("--call-lang")
    parser.add_argument("--town", default="pune", help="where to start: pune, phaltan or baramati")
    parser.add_argument("--place", metavar="LAT,LNG", help="or anywhere in India, instead of a town")
    parser.add_argument("--reply", action="append", default=[], help='to a question: 2, "5 litre" or skip')
    parser.add_argument("--decline", action="store_true", help="say no to searching further")
    parser.add_argument("--take", metavar="LEAD", help="play this shop yourself, like lead-2")
    parser.add_argument(
        "--mid-call", action="store_true", help="with --take: only once the shop has answered"
    )
    parser.add_argument("--hang-up", action="store_true", help="with --take: after the first words")
    parser.add_argument("--api", default="http://127.0.0.1:8000")
    asyncio.run(main(parser.parse_args()))
