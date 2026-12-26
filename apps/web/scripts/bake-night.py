"""India's night lights for the landing's descent, from NASA's Black Marble.

    uvx --with pillow --with numpy python scripts/bake-night.py          # downloads are kept in .cache/

Source: NASA Earth Observatory, Black Marble 2016 (Suomi NPP VIIRS), cut to size by NASA GIBS. Public domain; the
page credits it. The picture is lights over a dark blue Earth. The scene has its own colours, so this splits it into
two grey pictures: how much light, and how bright the bare ground is.
"""

import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

WEB = Path(__file__).resolve().parent.parent
CACHE, OUT = WEB / ".cache", WEB / "public" / "map"
GIBS = (
    "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1"
    "&LAYERS=VIIRS_Black_Marble&TIME=2016-01-01&SRS=EPSG:4326&STYLES=&FORMAT=image/png"
)
# west, south, east, north; pixels. `scene/globe.ts` has the same boxes.
AREAS = {
    "india": ((45, -10, 113, 48), (2720, 2320)),
    "maharashtra": ((70.5, 14.5, 78.5, 21.5), (1920, 1680)),
}


def fetch(name: str) -> np.ndarray:
    (w, s, e, n), (width, height) = AREAS[name]
    path = CACHE / f"night-{name}.png"
    if not path.exists():
        url = f"{GIBS}&BBOX={w},{s},{e},{n}&WIDTH={width}&HEIGHT={height}"
        subprocess.run(["curl", "-sf", "-m", "90", "-o", path, url], check=True)
    return np.asarray(Image.open(path).convert("RGB")).astype(float)


def save(name: str, values: np.ndarray, quality: int, size: tuple[int, int] | None = None) -> None:
    image = Image.fromarray(np.clip(values, 0, 255).astype("uint8"))
    if size:
        image = image.resize(size, Image.Resampling.LANCZOS)
    path = OUT / f"{name}.webp"
    image.save(path, quality=quality, method=6)
    print(f"{path.name:26} {image.size[0]}x{image.size[1]}  {path.stat().st_size / 1024:5.0f} KB")


for area, quality in (("india", 74), ("maharashtra", 72)):
    rgb = fetch(area)
    red, blue = rgb[..., 0], rgb[..., 2]
    # Ground is bluer than it is red; lamps are at least as red as blue.
    light = np.clip(red - 1.3 * np.clip(blue - red, 0, None) - 14, 0, None) * 255 / 241
    save(f"night-{area}", light, quality)
    if area == "india":
        ground = np.where(light > 24, np.nan, blue)
        ground = np.where(np.isnan(ground), np.nanmedian(ground[ground > 20]), ground)
        soft = Image.fromarray(np.clip((ground - 12) * 4, 0, 255).astype("uint8")).filter(ImageFilter.GaussianBlur(1.2))
        save("ground-india", np.asarray(soft).astype(float), 60, (1360, 1160))
