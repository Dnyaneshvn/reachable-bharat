"""Assemble the demo and the launch film from real footage, with ffmpeg.

    python3 demo/edit/sounds.py          # once: ringback, pickup, stamp, room tone
    python3 demo/edit/edit.py demo       # -> demo/out/demo.mp4   (~2:30)
    python3 demo/edit/edit.py film       # -> demo/out/film.mp4   (~40 s)

Footage goes in demo/raw/ (owner) and demo/film/ (frontend captures), all git-ignored. A missing file becomes a
grey slate naming the shot, so the cut can be timed before everything is recorded.
Text is set in the product's own fonts by headless Chrome (this ffmpeg has no drawtext), then overlaid.
Subtitles for the real call: demo/edit/subs.tsv (start, end, Marathi, English), one line per row.
"""
import csv, html, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EDIT = ROOT / "demo/edit"; RAW = ROOT / "demo/raw"; FILM = ROOT / "demo/film"; OUT = ROOT / "demo/out"
TMP = OUT / "tmp"; SFX = EDIT / "sfx"; FONTS = ROOT / "apps/web/public/fonts"
W, H, FPS = 1920, 1080, 60
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

# Each shot: id, seconds, video source(s), text overlays [(kind, text, start, end)], sound layers [(file, start, gain)]
DEMO = [
    dict(id="ring", dur=8, video=None, audio=RAW / "ring.wav",
         text=[("title", "Finding one thing in a small town means calling shops.", 2.5, 7.6)],
         sfx=[("room", 0, 1.0)]),
    dict(id="problem", dur=14, video=FILM / "landing-01.mp4", sfx=[("room", 0, 1.0)]),
    dict(id="owner", dur=8, video=RAW / "camera.mp4"),
    dict(id="call", dur=60, video=(RAW / "call-screen.mp4", RAW / "call-cam.mp4"),
         text=[("label", "Test call, uncut. The shopkeeper is played by a friend.", 0.5, 6)], subs=True),
    dict(id="hard", dur=20, video=FILM / "landing-03.mp4", sfx=[("room", 0, 1.0)]),
    dict(id="search", dur=25, video=FILM / "search.mp4", audio=FILM / "search-audio.wav",
         text=[("label", "Recorded run. Invented shops, real roads.", 0.5, 24.5)]),
    dict(id="sarvam", dur=10, video=FILM / "landing-04.mp4", sfx=[("room", 0, 1.0)]),
    dict(id="end", dur=5, video=None, text=[("end", "Reachable|github.com/Dnyaneshvn/reachable-bharat", 0, 5)],
         sfx=[("room", 0, 1.0)]),
]
FILM_CUT = [DEMO[0], dict(DEMO[3], dur=6, start=34, text=[], subs=True), DEMO[5], DEMO[7]]

CSS = f"""@font-face{{font-family:N;src:url(file://{FONTS}/newsreader-latin.woff2)}}
@font-face{{font-family:A;src:url(file://{FONTS}/anek-latin.woff2)}}
@font-face{{font-family:A;src:url(file://{FONTS}/anek-devanagari.woff2);unicode-range:U+0900-097F}}
html,body{{margin:0;width:{W}px;height:{H}px;background:transparent;font-family:A;color:#ECE4D6}}
.title{{position:absolute;left:160px;bottom:200px;font:400 54px/1.2 N;max-width:1100px}}
.label{{position:absolute;left:64px;bottom:52px;font:500 24px ui-monospace,Menlo;color:#B9AE9C;
  background:#14110Ecc;padding:10px 14px}}
.sub{{position:absolute;left:0;right:0;bottom:70px;text-align:center}}
.sub span{{background:#14110Ed9;padding:8px 18px;line-height:1.5}}
.sub .mr{{font-size:38px}} .sub .en{{font-size:28px;color:#B9AE9C}}
.end{{position:absolute;inset:0;background:#14110E;display:flex;flex-direction:column;justify-content:center;
  padding-left:160px}} .end b{{font:400 120px N}} .end i{{font:400 30px ui-monospace,Menlo;color:#B9AE9C;
  margin-top:24px;font-style:normal}}
.slate{{position:absolute;inset:0;background:#2a2723;display:flex;align-items:center;justify-content:center;
  font:500 34px ui-monospace,Menlo;color:#8F8576}}"""


def run(cmd):
    subprocess.run([str(c) for c in cmd], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def card(name, kind, text):
    """Render one transparent 1920x1080 PNG overlay in our type."""
    TMP.mkdir(parents=True, exist_ok=True)
    if kind == "sub":
        mr, en = text
        body = f'<div class=sub><span class=mr>{html.escape(mr)}</span><br><span class=en>{html.escape(en)}</span></div>'
    elif kind == "end":
        a, b = text.split("|"); body = f"<div class=end><b>{a}</b><i>{b}</i></div>"
    else:
        body = f"<div class={kind}>{html.escape(text)}</div>"
    page = TMP / f"{name}.html"; png = TMP / f"{name}.png"
    page.write_text(f"<!doctype html><meta charset=utf-8><style>{CSS}</style>{body}")
    run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
         "--default-background-color=00000000", f"--window-size={W},{H}", f"--screenshot={png}", f"file://{page}"])
    return png


def subs():
    f = EDIT / "subs.tsv"
    if not f.exists():
        return []
    rows = [r for r in csv.reader(f.open(), delimiter="\t") if r and not r[0].startswith("#")]
    return [(float(a), float(b), mr, en) for a, b, mr, en in rows]


def shot(s, i):
    """Render one shot to a uniform 1920x1080@60 clip with stereo audio."""
    dur, start = s["dur"], s.get("start", 0)
    ins, filt, n = [], [], 0
    v = s.get("video")
    if isinstance(v, tuple) and all(p.exists() for p in v):        # split frame: screen 2/3, camera 1/3
        for p in v:
            ins += ["-ss", start, "-t", dur, "-i", p]
        filt.append(f"[0:v]scale=1280:1080:force_original_aspect_ratio=increase,crop=1280:1080[l];"
                    f"[1:v]scale=640:1080:force_original_aspect_ratio=increase,crop=640:1080[r];[l][r]hstack[v0]")
        n = 2; vsrc_audio = "0:a"
    elif isinstance(v, Path) and v.exists():
        ins += ["-ss", start, "-t", dur, "-i", v]
        filt.append(f"[0:v]scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:"
                    f"color=0x14110E[v0]"); n = 1; vsrc_audio = "0:a"
    else:                                                           # black, or a slate for missing footage
        missing = v is not None
        if missing:
            ins += ["-loop", "1", "-t", dur, "-i", card(f"slate-{i}", "slate", f"[{s['id']}] footage not recorded yet")]
            filt.append(f"[0:v]format=yuv420p[v0]"); n = 1
        else:
            ins += ["-f", "lavfi", "-t", dur, "-i", f"color=c=0x14110E:s={W}x{H}:r={FPS}"]
            filt.append("[0:v]null[v0]"); n = 1
        vsrc_audio = None
    last = "v0"
    overlays = [(k, t, a, b) for k, t, a, b in s.get("text", [])]
    if s.get("subs"):
        overlays += [("sub", (mr, en), a - start, b - start) for a, b, mr, en in subs() if 0 <= a - start < dur]
    for j, (kind, text, a, b) in enumerate(overlays):
        ins += ["-loop", "1", "-t", dur, "-i", card(f"{s['id']}-{i}-{j}", kind, text)]
        fade = f"fade=t=in:st={a}:d=0.4:alpha=1,fade=t=out:st={max(a, b - 0.4)}:d=0.4:alpha=1"
        filt.append(f"[{n}:v]format=rgba,{fade}[t{j}];[{last}][t{j}]overlay=0:0:enable='between(t,{a},{b})'[o{j}]")
        last = f"o{j}"; n += 1
    # audio: the shot's own sound, an optional separate track, and sfx layers
    a_in = []
    if vsrc_audio and has_audio(v[0] if isinstance(v, tuple) else v):
        a_in.append(f"[{vsrc_audio}]")
    if s.get("audio") and s["audio"].exists():
        ins += ["-ss", start, "-t", dur, "-i", s["audio"]]; a_in.append(f"[{n}:a]"); n += 1
    for name, at, gain in s.get("sfx", []):
        ins += ["-i", SFX / f"{name}.wav"]
        filt.append(f"[{n}:a]volume={gain},adelay={int(at*1000)}|{int(at*1000)}[s{n}]"); a_in.append(f"[s{n}]"); n += 1
    ins += ["-f", "lavfi", "-t", dur, "-i", "anullsrc=r=48000:cl=stereo"]; a_in.append(f"[{n}:a]")
    filt.append(f"{''.join(a_in)}amix=inputs={len(a_in)}:normalize=0:duration=longest,atrim=0:{dur},"
                f"aformat=sample_rates=48000:channel_layouts=stereo[a]")
    filt.append(f"[{last}]fps={FPS},format=yuv420p,trim=0:{dur},setpts=PTS-STARTPTS[v]")
    out = TMP / f"shot-{i:02d}-{s['id']}.mp4"
    run(["ffmpeg", "-y", *ins, "-filter_complex", ";".join(filt), "-map", "[v]", "-map", "[a]",
         "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-c:a", "aac", "-b:a", "256k", "-t", dur, out])
    return out


def has_audio(p):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index",
                        "-of", "csv=p=0", str(p)], capture_output=True, text=True)
    return bool(r.stdout.strip())


def build(name, shots):
    OUT.mkdir(exist_ok=True)
    parts = [shot(s, i) for i, s in enumerate(shots)]
    lst = TMP / f"{name}.txt"; lst.write_text("".join(f"file '{p}'\n" for p in parts))
    out = OUT / f"{name}.mp4"
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c:v", "copy",
         "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", out])
    print(out, f"{sum(s['dur'] for s in shots)} s")


if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else "demo"
    build(which, DEMO if which == "demo" else FILM_CUT)
