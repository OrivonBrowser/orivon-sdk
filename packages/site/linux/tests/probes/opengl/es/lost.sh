#!/bin/bash
# lost.sh <lost.wasm> <out folder>: runs lost.c in Orivon and, while it draws, ends the graphics process of its browser.
# The tab is opened by ../../run-one.sh; its TMPDIR is LOST_TMP, which tells whose graphics process it is.
set -eu
wasm=${1:?}; out=$(mkdir -p "${2:?}" && cd "$2" && pwd); : "${LOST_TMP:?}"
echo '[{"type":"expect","text":"shown","limit":90000},{"type":"sleep","ms":2000},{"type":"shot","name":"after"},{"type":"expect","text":"end","limit":30000}]' > "$out/steps.json"
chmod -R a+rwX "$out"
TMPDIR=$LOST_TMP bash "$(cd "$(dirname "$0")" && pwd)/../../run-one.sh" "$wasm" --script "$out/steps.json" --timeout 150 --size 400x300 --out "$out/run" > "$out/run.log" 2>&1 &
run=$!
for _ in $(seq 90); do grep -q 'granted http' "$out/run.log" && break; sleep 1; done
sleep 12
for p in $(pgrep -f -- '--type=gpu-process'); do
  if tr '\0' '\n' < "/proc/$p/cmdline" | grep -q -- "--user-data-dir=$LOST_TMP/"; then kill -9 "$p"; echo "graphics process ended"; fi
done
wait $run || true
grep -v '^frames' "$out/run/output.txt"
