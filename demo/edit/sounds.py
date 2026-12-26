"""Sound effects for the demo, synthesised from first principles (no samples, no generated music).

    python3 demo/edit/sounds.py      -> demo/edit/sfx/*.wav (48 kHz mono, git-ignored)

ringback : what a caller hears in India: 400 Hz x 25 Hz modulation, 0.4 s on, 0.2 s off, 0.4 s on, 2.0 s off.
pickup   : a short mechanical click with a little body.
stamp    : a rubber stamp on paper: a soft low thud plus a dry paper slap.
room     : quiet room tone (filtered noise), to sit under silence so cuts don't sound dead.
line     : the hiss of a phone line, to sit under the shopkeeper side.
"""
import math, random, struct, wave
from pathlib import Path

SR = 48_000
OUT = Path(__file__).with_name("sfx")
random.seed(7)


def write(name, samples, peak=0.7):
    OUT.mkdir(exist_ok=True)
    m = max(1e-9, max(abs(s) for s in samples))
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(32767 * peak * s / m)) for s in samples))


def lowpass(x, cutoff):
    a = 1 - math.exp(-2 * math.pi * cutoff / SR); y, out = 0.0, []
    for s in x:
        y += a * (s - y); out.append(y)
    return out


def highpass(x, cutoff):
    lp = lowpass(x, cutoff)
    return [s - l for s, l in zip(x, lp)]


def ringback(cycles=3):
    out = []
    for _ in range(cycles):
        for on, dur in ((1, .4), (0, .2), (1, .4), (0, 2.0)):
            n = int(dur * SR)
            for i in range(n):
                t = i / SR
                env = min(1, i / 240, (n - i) / 240) if on else 0  # 5 ms ramps, no clicks
                out.append(env * math.sin(2 * math.pi * 400 * t) * (0.5 + 0.5 * math.sin(2 * math.pi * 25 * t)))
    # phone-line colour: band-limit to ~300-3400 Hz
    return lowpass(highpass(out, 300), 3400)


def pickup():
    n = int(.12 * SR); out = []
    for i in range(n):
        t = i / SR
        click = random.uniform(-1, 1) * math.exp(-t * 900)
        body = math.sin(2 * math.pi * 180 * t) * math.exp(-t * 60) * .5
        out.append(click + body)
    return lowpass(out, 5000)


def stamp():
    n = int(.35 * SR); out = []
    for i in range(n):
        t = i / SR
        thud = math.sin(2 * math.pi * (95 - 40 * t) * t) * math.exp(-t * 28)
        slap = random.uniform(-1, 1) * math.exp(-t * 160) * .8
        out.append(thud + slap)
    return lowpass(out, 6000)


def noise(seconds, lo, hi):
    x = [random.uniform(-1, 1) for _ in range(int(seconds * SR))]
    return lowpass(highpass(x, lo), hi)


if __name__ == "__main__":
    write("ringback", ringback(), .5)
    write("pickup", pickup(), .6)
    write("stamp", stamp(), .8)
    write("room", noise(30, 40, 900), .03)
    write("line", noise(30, 300, 3400), .02)
    print("wrote", sorted(p.name for p in OUT.glob("*.wav")))
