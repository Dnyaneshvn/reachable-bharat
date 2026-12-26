"""Cut the self-hosted fonts down to what the app uses.

    npm pack @fontsource-variable/anek-devanagari @fontsource-variable/anek-latin \
        @fontsource/tiro-devanagari-marathi @fontsource-variable/newsreader \
        @fontsource/ibm-plex-mono @fontsource/tiro-{tamil,telugu,kannada,bangla} \
        @fontsource-variable/anek-{tamil,telugu,kannada,bangla}     # unpack each into SRC/<name>
    uvx --with 'fonttools[woff]' python scripts/fonts.py SRC public/fonts

Anek Devanagari with its full weight and width axes is 726 KB (25 Dec 2026), too heavy for a phone on 4G.
Latin keeps both axes (85 KB). Devanagari is cut at one weight: 91 KB, against 210 KB with a 400-600 axis.
Newsreader is the Latin beside Tiro: one weight, with its optical size axis, so large and small both look drawn: 52 KB.
Tamil, Telugu, Kannada and Bengali only appear in the landing's examples, so they are cut to the letters in
lib/speaks: run this again after changing a line there.
"""

import json
import sys
from io import BytesIO
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

src, out = Path(sys.argv[1]), Path(sys.argv[2])
LATIN = [*range(0x20, 0x7F), *range(0xA0, 0x100), 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x20B9, 0x2212]
MONO = [*LATIN, 0x00D7, 0x2192]

JOBS = [
    ("anek-latin/files/anek-latin-latin-standard-normal.woff2", "anek-latin.woff2",
     {"wght": (400, 700), "wdth": (75, 125)}, LATIN),
    ("anek-devanagari/files/anek-devanagari-devanagari-standard-normal.woff2", "anek-devanagari.woff2",
     {"wght": 450, "wdth": 100}, None),
    ("tiro-devanagari-marathi/files/tiro-devanagari-marathi-devanagari-400-normal.woff2",
     "tiro-devanagari-marathi.woff2", None, None),
    ("newsreader/files/newsreader-latin-standard-normal.woff2", "newsreader-latin.woff2", {"wght": 400}, LATIN),
    ("ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2", "plex-mono-400.woff2", None, MONO),
    ("ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2", "plex-mono-500.woff2", None, MONO),
    # The rupee sign sits in the latin-ext file.
    ("ibm-plex-mono/files/ibm-plex-mono-latin-ext-400-normal.woff2", "plex-mono-400-rupee.woff2", None, [0x20B9]),
    ("ibm-plex-mono/files/ibm-plex-mono-latin-ext-500-normal.woff2", "plex-mono-500-rupee.woff2", None, [0x20B9]),
]

SPEAKS = Path(__file__).parent.parent / "lib/speaks"
NAMES = (SPEAKS / "index.ts").read_text()
for lang, script, block, file in [
    ("ta", "tamil", 0x0B80, "tamil"), ("te", "telugu", 0x0C00, "telugu"),
    ("kn", "kannada", 0x0C80, "kannada"), ("bn", "bangla", 0x0980, "bengali"),
]:
    said = "".join(line.get(lang, "") for line in json.loads((SPEAKS / "lines.json").read_text()).values()) + NAMES
    letters = sorted({ord(c) for c in said if block <= ord(c) < block + 0x80} | {0x200C, 0x200D})
    hello = json.loads((SPEAKS / "lines.json").read_text())["Hello"][lang]
    JOBS += [
        (f"tiro-{script}/files/tiro-{script}-{file}-400-normal.woff2", f"hello-{script}.woff2", None, sorted({ord(c) for c in hello})),
        (f"tiro-{script}/files/tiro-{script}-{file}-400-normal.woff2", f"tiro-{script}.woff2", None, letters),
        (f"anek-{script}/files/anek-{script}-{file}-standard-normal.woff2", f"anek-{script}.woff2", {"wght": 450, "wdth": 100}, letters),
    ]

for path, name, axes, codepoints in JOBS:
    if not (src / path).exists():
        print(f"{name:34} skipped, no source")
        continue
    font = TTFont(src / path)
    if axes:
        # Round-trip through bytes: the subsetter can't work on the instancer's lazy tables.
        buffer = BytesIO()
        instancer.instantiateVariableFont(font, axes).save(buffer)
        buffer.seek(0)
        font = TTFont(buffer)
    options = Options(layout_features=["*"], flavor="woff2", notdef_outline=True)
    subsetter = Subsetter(options)
    subsetter.populate(unicodes=codepoints or list(font.getBestCmap()))
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(out / name)
    print(f"{name:34} {(out / name).stat().st_size / 1024:6.1f} KB")
