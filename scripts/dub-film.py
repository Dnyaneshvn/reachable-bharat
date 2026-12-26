"""Dubs the budget film into English and Hindi with Sarvam's dubbing (Content Studio), keeping the picture.

    uv run --project apps/agent scripts/dub-film.py prepare     finds each spoken turn in the films
    uv run --project apps/agent scripts/dub-film.py dub         the shops' turns, a job a call (₹40 a minute a language)
    uv run --project apps/agent scripts/dub-film.py agent       the agent's turns, by its own Bulbul voice
    uv run --project apps/agent scripts/dub-film.py check       Saaras listens to every dubbed turn: prices and names
    uv run --project apps/agent scripts/dub-film.py fix <turn> <lang> <text>   says one turn again in its dubbed voice
    uv run --project apps/agent scripts/dub-film.py mix         design/review/dub/film-budget-{en,hi}-{16x9,1x1}.mp4

Only the turns the film plays at 1× are dubbed (`cut.json`'s `heard`), and of those only the shops': each call
as its own job of one speaker, so no voice is mixed up with another and nothing silent is paid for. All eight
turns in two languages would be at least ₹43, over this job's ₹40. The agent's turns are said by the agent's own
Bulbul voice from lines written here, because our agent never speaks with a cloned voice, and dubbing clones.
Each turn goes back where the Marathi one was in the film, sped up a little if it is longer than the gap it has.
The film says on screen that its sound is dubbed, and it is brought to -16 LUFS, like the original.

The dubbing API takes no glossary and has no way to correct a word (2026-12-26), so `check` is how prices and
names are kept right, and `fix` re-says a wrong turn through `/voices/clone` with the dubbed turn as the voice.
"""

# ruff: noqa: E501  (ffmpeg arguments and spoken words read better on one line)

import asyncio
import json
import os
import re
import subprocess
import sys
import wave
from itertools import pairwise
from pathlib import Path

import av
import httpx
import numpy as np

from reachable import settings, studio
from reachable.voices import decode, loud_stretches

ROOT = settings.ROOT
REVIEW = ROOT / "design" / "review"
RUN = REVIEW / "film-budget"
# `FROM=<folder>` takes the films from elsewhere, to try a cut before it is in design/review.
FILMS = {
    shape: Path(os.environ.get("FROM", REVIEW)) / f"film-budget-{shape}.mp4" for shape in ("16x9", "1x1")
}
OUT = REVIEW / "dub"
WORK = OUT / "work"
TARGETS = ["en-IN", "hi-IN"]
RATE = 16000  # the calls' own
MIX_RATE = 48000  # the film's
GAP_S = 0.5  # silence between two turns in what is sent, so they can be told apart afterwards
LUFS = -16
PER_MINUTE = 40  # ₹ a minute of source a language, pay as you go, editor_flow false
PRICES = (4200, 2650)
SAARAS_PER_S = 30 / 3600

# What a price may sound like, as Saaras writes it down.
SAID = {
    4200: ["4200", "4,200", "four thousand two hundred", "forty two hundred", "forty-two hundred", "चार हज़ार दो सौ",
           "चार हजार दो सौ", "बयालीस सौ", "4 हज़ार 200", "4 हजार 200"],
    2650: ["2650", "2,650", "two thousand six hundred fifty", "two thousand six hundred and fifty",
           "twenty six fifty", "twenty-six fifty", "twenty six hundred fifty", "twenty-six hundred fifty",
           "twenty six hundred and fifty", "twenty-six hundred and fifty", "दो हज़ार छह सौ पचास", "दो हजार छह सौ पचास", "छब्बीस सौ पचास",
           "2 हज़ार 650", "2 हजार 650"],
}  # fmt: skip
# The agent's lines, from the run's English and the Hindi a call in Hindi would have. Prices in digits:
# `speakable` says them, as on a call.
AGENT = {
    "call-1-t4": {"en-IN": "All right. Do you know another shop that might have a 750 watt drill machine?",
                  "hi-IN": "ठीक है. क्या आपको पता है, किस और दुकान में 750 वॉट की ड्रिल मशीन मिल सकती है?"},
    "call-2-t4": {"en-IN": "₹4200 is the price, is that right?", "hi-IN": "₹4200 कीमत है, सही है ना?"},
    "call-3-t4": {"en-IN": "₹2650, is that the right price?", "hi-IN": "₹2650, यही कीमत सही है ना?"},
}  # fmt: skip
NAMES = {"call-1-t5": ["ranvata", "ranavata", "raanvata", "ranwata", "रानवाटा", "रणवाटा", "रानवटा"]}


def load(path: Path) -> object:
    return json.loads(path.read_text(encoding="utf-8"))


def save(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def write_wav(path: Path, samples: np.ndarray, rate: int = RATE) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as file:
        file.setnchannels(1), file.setsampwidth(2), file.setframerate(rate)
        file.writeframes(np.clip(samples, -32768, 32767).astype(np.int16).tobytes())


def read_mono(path: Path, rate: int) -> np.ndarray:
    resampler = av.AudioResampler(format="s16p", layout="mono", rate=rate)
    with av.open(str(path)) as container:
        frames = [f for frame in container.decode(audio=0) for f in resampler.resample(frame)]
    frames += resampler.resample(None)
    return np.concatenate([f.to_ndarray() for f in frames], axis=1)[0].astype(np.float64)


def texts() -> dict[str, dict[str, str]]:
    turns = {}
    for line in (REVIEW / "film-budget.jsonl").read_text(encoding="utf-8").splitlines():
        event = json.loads(line)
        if event["type"] == "call.turn" and event["final"]:
            turns[event["turn_id"]] = {
                "speaker": event["speaker"],
                "text": event["text"],
                "en": event.get("gloss_en", ""),
            }
    return turns


def find(clip: np.ndarray, film: np.ndarray) -> tuple[int, float]:
    """Where `clip` is in `film` (both at RATE), and how sure: the normalised correlation at that place."""
    n = 1 << int(np.ceil(np.log2(len(film) + len(clip))))
    product = np.fft.irfft(np.fft.rfft(film, n) * np.conj(np.fft.rfft(clip, n)), n)[: len(film) - len(clip)]
    at = int(np.argmax(product))
    window = film[at : at + len(clip)]
    sure = float(np.dot(window, clip) / (np.linalg.norm(window) * np.linalg.norm(clip) + 1e-9))
    return at, sure


# --- prepare ---------------------------------------------------------------------------------------------


def prepare() -> None:
    cues, heard = load(RUN / "cues.json"), load(RUN / "cut.json")["heard"]  # type: ignore[index]
    films = {shape: read_mono(path, RATE) for shape, path in FILMS.items()}
    layout: dict[str, dict] = {}
    for call_id, call in cues["calls"].items():  # type: ignore[index]
        sound = decode(RUN / call["file"])[0].astype(np.float64)
        parts, at = [np.zeros(int(0.3 * RATE))], 0.3
        for cue in call["turns"]:
            if cue["turn_id"] not in heard:
                continue
            clip = sound[cue["start_ms"] * RATE // 1000 : cue["end_ms"] * RATE // 1000]
            placed = {}
            for shape, film in films.items():
                where, sure = find(clip, film)
                if sure < 0.8:
                    raise SystemExit(f"{cue['turn_id']} isn't in the {shape} film (best match {sure:.2f})")
                placed[shape] = where / RATE
            if cue["speaker"] == "agent":
                layout[cue["turn_id"]] = {
                    "call": call_id,
                    "speaker": "agent",
                    "length_s": len(clip) / RATE,
                    "film_s": placed,
                }
                continue
            layout[cue["turn_id"]] = {
                "call": call_id, "speaker": cue["speaker"], "length_s": len(clip) / RATE,
                "sent_from_s": at, "sent_to_s": at + len(clip) / RATE, "film_s": placed,
            }  # fmt: skip
            parts += [clip, np.zeros(int(GAP_S * RATE))]
            at += len(clip) / RATE + GAP_S
        if len(parts) > 1:
            write_wav(WORK / f"{call_id}.wav", np.concatenate(parts))
    save(WORK / "layout.json", layout)
    seconds = sum(len(decode(p)[0]) / RATE for p in WORK.glob("call-[0-9].wav"))
    for turn, place in layout.items():
        print(
            turn,
            place["speaker"],
            f"{place['length_s']:.1f} s",
            {k: round(v, 2) for k, v in place["film_s"].items()},
        )
    print(
        f"{seconds:.1f} s to dub, about ₹{seconds / 60 * PER_MINUTE * len(TARGETS):.2f} for {len(TARGETS)} languages"
    )


# --- dub -------------------------------------------------------------------------------------------------


async def dub() -> None:
    async with httpx.AsyncClient() as client:
        for source in sorted(WORK.glob("call-[0-9].wav")):
            done = WORK / f"{source.stem}.job.json"
            if done.exists():  # never pay twice: only the files are fetched again
                job = load(done)
                job["exports"] = await studio.dub_exports(client, job["job_id"], len(TARGETS) * 2)  # type: ignore[index]
            else:
                job = await studio.dub(
                    client, source, source="mr-IN", targets=TARGETS, speakers=1, exports=["audio", "srt"],
                    name=f"reachable-film-budget-{source.stem}",
                )  # fmt: skip
            save(done, job)
            for export in job["exports"]:  # type: ignore[index]
                url = export.get("download_url")
                if not url:
                    print(f"  no file for {export}")
                    continue
                got = await client.get(url, timeout=120, follow_redirects=True)  # signed: no key
                got.raise_for_status()
                kind = export.get("export_type", "audio")
                suffix = {"srt": ".srt", "vtt": ".vtt"}.get(kind, ".wav")
                (WORK / f"{source.stem}.{export['target_language']}.{kind}{suffix}").write_bytes(got.content)
                print(f"  {source.stem} {export['target_language']} {kind}: {len(got.content)} bytes")


# --- split and check -------------------------------------------------------------------------------------


def srt_spans(path: Path) -> list[tuple[float, float, str]]:
    stamp = r"(\d+):(\d+):(\d+)[,.](\d+)"
    spans = []
    for block in path.read_text(encoding="utf-8").strip().split("\n\n"):
        found = re.search(f"{stamp} --> {stamp}", block)
        if found:
            h, m, s, ms, h2, m2, s2, ms2 = map(int, found.groups())
            text = block.split(found.group(0))[1].strip()
            spans.append((h * 3600 + m * 60 + s + ms / 1000, h2 * 3600 + m2 * 60 + s2 + ms2 / 1000, text))
    return spans


def cut_between(
    before: dict, after: dict, sound: np.ndarray, blocks: list[tuple[float, float, str]]
) -> float:
    """Where one dubbed turn ends and the next begins. A dubbed turn can run past where the next Marathi one
    began ("four thousand" | "two hundred rupees", 2026-12-26), so the subtitles' own breaks come first, then
    the pause nearest to the Marathi break."""
    marathi = (before["sent_to_s"] + after["sent_from_s"]) / 2
    breaks = [(a[1] + b[0]) / 2 for a, b in pairwise(blocks)]
    near = [t for t in breaks if abs(t - marathi) <= 1.5]
    if near:
        return min(near, key=lambda t: abs(t - marathi))
    stretches = loud_stretches(sound.astype(np.int16), gap_ms=100)
    pauses = [(a[1] + b[0]) / 2000 for a, b in pairwise(stretches) if b[0] - a[1] >= 150]
    return min(pauses, key=lambda t: abs(t - marathi)) if pauses else marathi


def split() -> None:
    """Each dubbed turn as its own file. A turn said again by `fix` is kept; what was dubbed goes beside it."""
    layout = load(WORK / "layout.json")
    by_call: dict[str, list[tuple[str, dict]]] = {}
    for turn, place in layout.items():  # type: ignore[union-attr]
        if place["speaker"] == "agent":
            continue
        by_call.setdefault(place["call"], []).append((turn, place))
    for call_id, turns in by_call.items():
        for lang in TARGETS:
            audio = next(WORK.glob(f"{call_id}.{lang}.audio*.wav"), None)
            if audio is None:
                raise SystemExit(f"no dubbed sound for {call_id} {lang}: run dub first")
            sound = read_mono(audio, RATE)
            blocks = srt_spans(next(WORK.glob(f"{call_id}.{lang}.srt*")))
            cuts = [0.0]
            cuts += [cut_between(a[1], b[1], sound, blocks) for a, b in pairwise(turns)]
            cuts += [len(sound) / RATE]
            for i, (turn, _) in enumerate(turns):
                window = sound[int(cuts[i] * RATE) : int(cuts[i + 1] * RATE)]
                stretches = loud_stretches(window.astype(np.int16), gap_ms=600)
                if not stretches:
                    raise SystemExit(f"{turn} {lang}: nothing was said")
                a, b = stretches[0][0] - 40, stretches[-1][1] + 60
                path = WORK / "turns" / f"{turn}.{lang}.wav"
                kept = path.with_suffix(".dubbed.wav")
                write_wav(
                    kept if kept.exists() else path, window[max(a, 0) * RATE // 1000 : b * RATE // 1000]
                )


def expected(text: str) -> set[int]:
    return {p for p in PRICES if str(p) in text.replace(",", "")}


def heard_prices(transcript: str) -> set[int]:
    flat = " ".join(transcript.lower().replace("₹", " ").split())
    found = {p for p, ways in SAID.items() if any(w in flat.replace(",", "") or w in flat for w in ways)}
    return found


async def check() -> None:
    split()
    layout, said = load(WORK / "layout.json"), texts()
    result_path = WORK / "check.json"
    result = load(result_path) if result_path.exists() else {}
    seconds = 0.0
    async with httpx.AsyncClient() as client:
        for turn in layout:  # type: ignore[union-attr]
            for lang in TARGETS:
                path = WORK / "turns" / f"{turn}.{lang}.wav"
                key = f"{turn}.{lang}"
                if key in result and result[key].get("sha") == studio.sha256(path):  # type: ignore[union-attr]
                    continue
                seconds += len(decode(path)[0]) / RATE
                response = await client.post(
                    f"{settings.SARVAM_URL}/speech-to-text",
                    headers={"api-subscription-key": settings.sarvam_key()},
                    files={"file": (path.name, path.read_bytes(), "audio/wav")},
                    data={"model": "saaras:v4", "mode": "transcribe", "language_code": lang},
                    timeout=60,
                )  # fmt: skip
                response.raise_for_status()
                transcript = response.json()["transcript"]
                want, got = expected(said[turn]["text"]), heard_prices(transcript)
                names = NAMES.get(turn)
                ok = want == got and (not names or any(n in transcript.lower() for n in names))
                result[key] = {"sha": studio.sha256(path), "heard": transcript, "prices": sorted(got),  # type: ignore[index]
                               "want": sorted(want), "ok": ok}  # fmt: skip
    save(result_path, result)
    for key, row in result.items():  # type: ignore[union-attr]
        print(
            f"{'ok ' if row['ok'] else 'BAD'} {key}: {row['heard']}  prices {row['prices']} want {row['want']}"
        )
    print(f"Saaras: {seconds:.0f} s, about ₹{seconds * SAARAS_PER_S:.2f}")


def agent() -> None:
    """The agent's turns, by the voice it has on every call. ₹2 per 1,000 characters."""
    sys.path.insert(0, str(ROOT / "scripts"))
    from play_shopkeeper import synthesise

    from reachable.call.numbers import speakable

    chars = 0
    for turn, lines in AGENT.items():
        for lang, line in lines.items():
            said = speakable(line, lang)
            chars += len(said)
            write_wav(WORK / "turns" / f"{turn}.{lang}.wav", synthesise(said, lang, settings.TTS_SPEAKER))
            print(f"{turn} {lang}: {said}")
    print(f"Bulbul: {chars} characters, ₹{chars * 2 / 1000:.2f}")


async def fix(turn: str, lang: str, text: str) -> None:
    """The turn said again, with what was dubbed for it as the voice (at most 15 s of it)."""
    path = WORK / "turns" / f"{turn}.{lang}.wav"
    original = path.with_suffix(".dubbed.wav")
    if not original.exists():
        original.write_bytes(path.read_bytes())
    voice = decode(original)[0][: 15 * RATE]
    ref = WORK / "ref.wav"
    write_wav(ref, voice)
    async with httpx.AsyncClient() as client:
        samples = await studio.speak(client, text, lang, ref_audio=ref.read_bytes(), rate=RATE)
    write_wav(path, samples)
    print(
        f"{turn} {lang}: {len(samples) / RATE:.1f} s, was {len(voice) / RATE:.1f} s; ₹{len(text) * 2 / 1000:.3f}"
    )


# --- mix -------------------------------------------------------------------------------------------------

# Under the logo, on the map: the top right has the page's own buttons. The square has less room.
LABEL = {
    ("en-IN", "16x9"): "AI-dubbed English audio · the calls were in Marathi",
    ("hi-IN", "16x9"): "AI-dubbed Hindi audio · the calls were in Marathi",
    ("en-IN", "1x1"): "AI-dubbed English audio",
    ("hi-IN", "1x1"): "AI-dubbed Hindi audio",
}
PLACE = {"16x9": (32, 84), "1x1": (24, 62)}


def label(lang: str, shape: str) -> Path:
    from PIL import Image, ImageDraw, ImageFont

    size = 19 if shape == "16x9" else 17
    font = ImageFont.truetype(str(ROOT / "apps" / "web" / "public" / "fonts" / "plex-mono-500.woff2"), size)
    text = LABEL[lang, shape]
    box = font.getbbox(text)
    pad = 10
    image = Image.new("RGBA", (box[2] + 2 * pad, box[3] + 2 * pad - 4), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((0, 0, image.width - 1, image.height - 1), radius=6, fill=(12, 12, 12, 150))
    draw.text((pad, pad - 4), text, font=font, fill=(236, 232, 222, 215))
    path = WORK / f"label-{lang}-{shape}.png"
    image.save(path)
    return path


def ffmpeg(*args: str) -> str:
    done = subprocess.run(
        ["ffmpeg", "-hide_banner", "-y", *args], capture_output=True, text=True, check=False
    )
    if done.returncode:
        raise SystemExit(done.stderr[-2000:])
    return done.stderr


def fit(segment: np.ndarray, room_s: float) -> np.ndarray:
    """At MIX_RATE. Sped up, by at most a quarter, if it doesn't fit before the next turn."""
    raw = WORK / "fit-in.wav"
    write_wav(raw, segment, RATE)
    tempo = min(max(len(segment) / RATE / room_s, 1.0), 1.25)
    out = WORK / "fit-out.wav"
    ffmpeg("-i", str(raw), "-af", f"atempo={tempo:.4f},aresample={MIX_RATE}", "-ar", str(MIX_RATE), str(out))
    return read_mono(out, MIX_RATE)


def loudness(path: Path, gain: float) -> float:
    err = ffmpeg(
        "-i",
        str(path),
        "-af",
        f"volume={gain:.2f}dB,alimiter=limit=0.8:level=false,ebur128",
        "-f",
        "null",
        "-",
    )
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", err)[-1])


def mix() -> None:
    layout = load(WORK / "layout.json")
    report = []
    for shape, film_path in FILMS.items():
        original = read_mono(film_path, MIX_RATE)
        order = sorted(layout.items(), key=lambda kv: kv[1]["film_s"][shape])  # type: ignore[union-attr]
        quiet = original[: int(0.25 * MIX_RATE)]
        for lang in TARGETS:
            sound = original.copy()
            room = room_noise(len(sound)) * (np.sqrt((quiet**2).mean()) / 1000)
            for i, (turn, place) in enumerate(order):
                at, length = place["film_s"][shape], place["length_s"]
                nxt = order[i + 1][1]["film_s"][shape] if i + 1 < len(order) else at + length + 2.0
                a, b = int(at * MIX_RATE), int((at + length) * MIX_RATE)
                # The Marathi out, the room back in under it.
                sound[a:b] = room[a:b]
                segment = decode(WORK / "turns" / f"{turn}.{lang}.wav")[0].astype(np.float64)
                dubbed = fit(segment, min(nxt - at - 0.25, length + 1.2))
                clip = original[a:b]
                level = np.sqrt((clip[np.abs(clip) > 200] ** 2).mean()) / max(
                    np.sqrt((dubbed[np.abs(dubbed) > 200] ** 2).mean()), 1
                )
                end = min(a + len(dubbed), len(sound))
                sound[a:end] += dubbed[: end - a] * level
                report.append({"shape": shape, "lang": lang, "turn": turn, "marathi_s": round(length, 2),
                               "dubbed_s": round(len(dubbed) / MIX_RATE, 2), "spare_s": round(nxt - at - len(dubbed) / MIX_RATE, 2)})  # fmt: skip
            mixed = WORK / f"mix-{lang}-{shape}.wav"
            write_wav(mixed, sound, MIX_RATE)
            gain = 0.0
            for _ in range(4):
                gain += LUFS - loudness(mixed, gain)
            name = f"film-budget-{lang.split('-')[0]}-{shape}.mp4"
            x, y = PLACE[shape]
            ffmpeg(
                "-i", str(film_path), "-i", str(mixed), "-i", str(label(lang, shape)),
                "-filter_complex", f"[0:v][2:v]overlay=x={x}:y={y}:format=auto,format=yuv420p[v]",
                "-map", "[v]", "-map", "1:a", "-af", f"volume={gain:.2f}dB,alimiter=limit=0.8:level=false",
                "-ar", str(MIX_RATE), "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
                "-color_range", "tv", "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-c:a", "aac",
                "-b:a", "160k", "-shortest", "-movflags", "+faststart", str(OUT / name),
            )  # fmt: skip
            print(f"{name}: {loudness(OUT / name, 0):.1f} LUFS")
    save(WORK / "fit.json", report)
    for row in report:
        flag = "  TIGHT" if row["spare_s"] < 0.2 else ""
        print(f"{row['shape']} {row['lang']} {row['turn']}: {row['marathi_s']} s → {row['dubbed_s']} s{flag}")


def room_noise(n: int) -> np.ndarray:
    """Brown noise under 900 Hz, the film's quiet room, scaled to 1000 RMS."""
    path = WORK / "room.wav"
    ffmpeg("-f", "lavfi", "-t", f"{n / MIX_RATE + 0.1:.3f}", "-i", "anoisesrc=color=brown:amplitude=0.012:sample_rate=48000:seed=11",
           "-af", "lowpass=f=900", "-ar", str(MIX_RATE), str(path))  # fmt: skip
    noise = read_mono(path, MIX_RATE)[:n]
    return noise / max(np.sqrt((noise**2).mean()), 1e-9) * 1000


if __name__ == "__main__":
    match sys.argv[1:]:
        case ["prepare"]:
            prepare()
        case ["dub"]:
            asyncio.run(dub())
        case ["agent"]:
            agent()
        case ["check"]:
            asyncio.run(check())
        case ["fix", turn, lang, text]:
            asyncio.run(fix(turn, lang, text))
        case ["mix"]:
            mix()
        case _:
            print(__doc__)
