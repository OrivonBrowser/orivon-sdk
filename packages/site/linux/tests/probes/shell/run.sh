#!/bin/bash
# run.sh <folder> [linux|tab]: builds the window probes and runs those that check themselves. `tab` (the default) opens
# them in Orivon (ORIVON, a built browser checkout), `linux` under a headless weston.
# stage.c is driven by steps of its own (its header lists the keys); SDK names the orivon-sdk command.
set -eu
OUT=${1:?a folder}; SIDE=${2:-tab}; HERE=$(cd "$(dirname "$0")" && pwd); mkdir -p "$OUT"; OUT=$(cd "$OUT" && pwd)
if [ "$SIDE" = linux ]; then
  "$HERE/build.sh" linux "$OUT" proto positioner
  export XDG_RUNTIME_DIR=$OUT/run; mkdir -p -m 700 "$XDG_RUNTIME_DIR"
  weston --backend=headless --shell=kiosk-shell.so --width=800 --height=600 --socket=probe --idle-time=0 > "$OUT/weston.log" 2>&1 & W=$!
  trap 'kill $W 2> /dev/null' EXIT; sleep 2
  export WAYLAND_DISPLAY=probe
  # Weston has no constraint adjustments: its rectangles are compared by hand for the first column alone.
  timeout -k 5 90 "$OUT/positioner" plain > "$OUT/positioner-plain.txt"
  timeout -k 5 90 "$OUT/proto" || true
  exit 0
fi
"$HERE/build.sh" wasm "$OUT" proto positioner stage
echo '[{"type":"expect","text":"done,","limit":240000}]' > "$OUT/done.json"
open () { local out=$1; shift; bash "$HERE/../run-one.sh" "$@" --script "$OUT/done.json" --size 800x600 --out "$OUT/$out" > "$OUT/$out.log" 2>&1 || true; }
bad=0
open proto "$OUT/proto.wasm"
grep -E '^(not ok|done)' "$OUT/proto/output.txt" || bad=1
grep -q '^done, 0 not ok' "$OUT/proto/output.txt" || bad=1
for kind in plain offset big; do
  open "positioner-$kind" "$OUT/positioner.wasm" "$kind"
  python3 -I "$HERE/positioner-check.py" "$OUT/positioner-$kind/output.txt" "$kind" || bad=1
done
exit $bad
