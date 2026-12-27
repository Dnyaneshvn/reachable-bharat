#!/bin/bash
# Run from demo/launch. The approved footage, calls, score and narration are local.
set -eu
python=${PYTHON:-../../apps/agent/.venv/bin/python}
cache=.cache/r3
archive=.cache/previous-$(date +%Y%m%d%H%M%S)
# --keep-titles reuses the rendered title frames and subtitle plates.
if [[ ${1:-} != --keep-titles ]]; then
for path in frames plates; do
  if test -d "$cache/$path"; then
    mkdir -p "$archive"
    mv "$cache/$path" "$archive/$path"
  fi
done
fi
bash prepare.sh
node timeline.mjs
"$python" -B song.py
both() { "$@" & local a=$!; "$@" --all & local b=$!; wait $a; wait $b; }
# The two cuts do not depend on each other.
both "$python" -B mix.py
# Renders only the frames that are missing.
node render.mjs plates
node render.mjs film
bash finish.sh --titles
both bash finish.sh
both "$python" -B verify.py
