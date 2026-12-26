"""The map behind the greetings: India's lights, and which of them are where each language is mostly spoken.

    uvx --with pillow --with numpy python scripts/bake-speech.py          # downloads are kept in .cache/

Lights: NASA Black Marble 2016, as in bake-night.py. States: Natural Earth 1:50m, public domain. The states only choose
lights: their edges are blurred away and never drawn, so the page shows no borders, disputed or not.
"""

import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

WEB = Path(__file__).resolve().parent.parent
CACHE, OUT = WEB / ".cache", WEB / "public" / "map"
# west, south, east, north. `scene/speech-map.ts` has the same box.
W, S, E, N = BOX = (66, 5, 98, 37)
MID = ((W + E) / 2, (S + N) / 2)
# In quarters, at once: the whole picture takes the server longer than it keeps a connection.
QUARTERS = {(x, y): CACHE / f"night-speech-{x}{y}.png" for x in (0, 1) for y in (0, 1)}
STATES = CACHE / "natural-earth" / "states-50m.geojson"


def quarter(x: int, y: int) -> str:
    box = (MID[0] if x else W, S if y else MID[1], E if x else MID[0], MID[1] if y else N)
    return (
        "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1"
        "&LAYERS=VIIRS_Black_Marble&TIME=2016-01-01&SRS=EPSG:4326&STYLES=&FORMAT=image/png"
        f"&BBOX={','.join(map(str, box))}&WIDTH=1280&HEIGHT=1280"
    )


SOURCES = {path: quarter(*at) for at, path in QUARTERS.items()} | {
    STATES: "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_1_states_provinces.geojson"
}
# The states where it is an official language and the most spoken one, or for Hindi the usual one between people.
SPOKEN = {
    "mr": ["Maharashtra"],
    "hi": ["Uttar Pradesh", "Bihar", "Madhya Pradesh", "Rajasthan", "Haryana", "Delhi", "Uttarakhand", "Himachal Pradesh", "Jharkhand", "Chhattisgarh"],
    "ta": ["Tamil Nadu", "Puducherry"],
    "te": ["Andhra Pradesh", "Telangana"],
    "kn": ["Karnataka"],
    "bn": ["West Bengal", "Tripura"],
}
SIZE = 320  # of a mask: ten pixels to a degree


def outline(ring: list, scale: int) -> list[tuple[float, float]]:
    return [((x - W) / (E - W) * SIZE * scale, (N - y) / (N - S) * SIZE * scale) for x, y in ring]


STATES.parent.mkdir(exist_ok=True)
# Under another name until it is whole: a download cut short must not pass for a picture.
loads = [(path, subprocess.Popen(["curl", "-sfL", "-m", "110", "-o", f"{path}.part", url])) for path, url in SOURCES.items() if not path.exists()]
for path, load in loads:
    if load.wait():
        raise SystemExit(f"{path.name}: curl gave up ({load.returncode}). Run it again for what is missing.")
    Path(f"{path}.part").rename(path)

night = Image.new("RGB", (2560, 2560))
for (x, y), path in QUARTERS.items():
    night.paste(Image.open(path).convert("RGB"), (x * 1280, y * 1280))
rgb = np.asarray(night).astype(float)
red, blue = rgb[..., 0], rgb[..., 2]
light = np.clip(red - 1.3 * np.clip(blue - red, 0, None) - 14, 0, None) * 255 / 241
picture = Image.fromarray(np.clip(light, 0, 255).astype("uint8")).resize((2048, 2048), Image.Resampling.LANCZOS)
picture.save(OUT / "speech-lights.webp", quality=70, method=6)

shapes = {f["properties"]["name"]: f["geometry"] for f in json.loads(STATES.read_text())["features"] if f["properties"]["admin"] == "India"}
masks = []
for states in SPOKEN.values():
    mask = Image.new("L", (SIZE * 4, SIZE * 4))
    draw = ImageDraw.Draw(mask)
    for state in states:
        shape = shapes[state]
        for polygon in shape["coordinates"] if shape["type"] == "MultiPolygon" else [shape["coordinates"]]:
            draw.polygon(outline(polygon[0], 4), fill=255)
    masks.append(np.asarray(mask.resize((SIZE, SIZE), Image.Resampling.BOX).filter(ImageFilter.GaussianBlur(1.6))))
# Three languages to a half, one in each channel.
halves = [np.stack(masks[i : i + 3], axis=-1) for i in (0, 3)]
Image.fromarray(np.concatenate(halves, axis=1)).save(OUT / "speech-where.webp", lossless=True, method=6)
for name in ("speech-lights", "speech-where"):
    print(name, Image.open(OUT / f"{name}.webp").size, (OUT / f"{name}.webp").stat().st_size // 1024, "KB")
