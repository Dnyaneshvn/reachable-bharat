#!/bin/bash
set -eu
root=.cache/r3/public
mkdir -p "$root"/{era0,era1,era2,era3} .cache/r3/{frames,test} out
cp ../../apps/web/public/fonts/{newsreader-latin,plex-mono-500,plex-mono-500-rupee}.woff2 "$root/"
sourceFilm=../../design/review/film-budget-16x9.mp4
python3 -B - "$sourceFilm" <<'PY'
import hashlib,sys
from pathlib import Path
for p,h in [(sys.argv[1],'a28a0f644a3dc544b6cfe7ae1208ebd780fb4e625876525093c6242735d2a91c'),('../../fixtures/runs/pune-budget.jsonl','829bc5a2fed3cbd2b129e8f05671e02c27e5187b80f3c45abd897d3c8180974c')]:
    if hashlib.sha256(Path(p).read_bytes()).hexdigest()!=h:sys.exit('Please recheck changed source '+p)
PY
era() {
 ffmpeg -v error -y -ss "$2" -i "footage/$3.mp4" -an -t 3.4 -vf "fps=30,scale=1920:1080:flags=lanczos,eq=saturation=0.82:contrast=1.04" -q:v 2 -start_number 0 "$root/era$1/%d.jpg"
}
era 0 0 visit-sofia
era 1 7.7 854698
era 2 1.95 7535095
era 3 3 4168703-4k
cp ../../apps/web/public/fonts/anek-{devanagari,latin}.woff2 "$root/"
ffmpeg -v error -y -i "$sourceFilm" -frames:v 1 "$root/first.png"
