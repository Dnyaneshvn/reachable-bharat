#!/bin/bash
# Keep the app at its recorded frame rate. zoom.py moves the camera, the captions go on top unzoomed.
# finish.sh --titles, then finish.sh and finish.sh --all in any order.
set -euo pipefail
python=${PYTHON:-../../apps/agent/.venv/bin/python}
base=.cache/r3
src=../../design/review/film-budget-16x9.mp4
rate=(-c:v libx264 -preset veryfast -crf 15 -pix_fmt yuv420p -colorspace bt709 -color_trc bt709 -color_primaries bt709 -video_track_timescale 60000)
if [[ ${1:-} == --titles ]]; then
  for first in 0 4572; do
    ffmpeg -v error -y -xerror -framerate 60 -start_number "$first" -i "$base/frames/%d.jpg" \
      -vf 'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p' \
      "${rate[@]}" "$base/$first.mp4"
  done
  exit
elif [[ ${1:-} != --all ]]; then
  # --remux keeps the encoded picture when only the sound changed.
  if [[ ${1:-} != --remux ]]; then
  "$python" -B zoom.py "$src" 3686 | ffmpeg -v error -xerror -y -f rawvideo -pix_fmt yuv420p -s 1920x1080 -framerate 60 -color_range tv -colorspace bt709 -i - -i "$base/plates/5160.png" -i "$base/plates/5163.png" \
   -filter_complex "[1:v]crop=768:60:264:16[a];[2:v]crop=1270:262:0:762[b];[0:v][a]overlay=264:16:enable='between(n,770,3548)'[c];[c][b]overlay=0:762:enable='between(n,1091,1398)',tpad=stop_mode=clone:stop=322[out]" \
   -map '[out]' -an "${rate[@]}" "$base/launch/demo.mp4"
  fi
  pack=launch;name=launch
else
  if [[ ${2:-} != --remux ]]; then "$python" -B compose.py; fi
  pack=all;name=launch-all-turns
fi
dir=$base/$pack
printf "file '../0.mp4'\nfile 'demo.mp4'\nfile '../4572.mp4'\n" > "$dir/list.txt"
ffmpeg -v error -xerror -y -f concat -safe 0 -i "$dir/list.txt" -i "$dir/master.wav" -map 0:v -map 1:a \
  -c:v copy -video_track_timescale 60000 -c:a aac -b:a 192k -ar 48000 -movflags +faststart "$dir/$name-16x9.mp4"
ffprobe -v error -show_entries stream=duration,nb_frames,r_frame_rate -of compact "$dir/$name-16x9.mp4"
