#!/bin/bash
# popup-race.sh <folder>: popup-race.py against Weston (x11 backend on Xvfb, input by xdotool) and against this server,
# with the same steps at the same times, then what each program was sent. Needs weston, Xvfb, xdotool and esbuild.
set -eu
here=$(cd "$(dirname "$0")" && pwd); root=$here/../..; out=${1:-/tmp/popup-race}
mkdir -p "$out/run"; chmod 700 "$out/run"; export XDG_RUNTIME_DIR=$out/run
"$root/node_modules/.bin/esbuild" "$here/host.ts" --bundle --platform=node --format=esm --outfile="$out/host.mjs" --log-level=warning
cp "$here/bridge.py" "$out/"
# Steps: <ms> <what>. `click x y`, `down`, `up`, `move x y`, `key` (a press and release of a), `wheel`.
steps () {
  case $1 in
    close) printf '%s\n' '300 click 50 50' '900 move 150 150' '1200 key' '1230 down' '1250 up' ;;
    wheel) printf '%s\n' '300 click 50 50' '900 move 150 150' '1200 key' '1230 wheel' ;;
    drag) printf '%s\n' '300 click 50 50' '900 move 150 150' '1000 down' '1200 key' '1230 move 160 160' '1250 up' ;;
    slow) printf '%s\n' '300 click 50 50' '450 click 500 400' ;;
  esac
}
Xvfb :77 -screen 0 1100x700x24 > "$out/x.log" 2>&1 & x=$!
trap 'kill $x ${weston:-} 2>/dev/null || true' EXIT
sleep 1
DISPLAY=:77 weston --backend=x11 --shell=kiosk-shell.so --socket=wayland-ref --width=1024 --height=640 > "$out/weston.log" 2>&1 & weston=$!
for _ in $(seq 50); do [ -S "$XDG_RUNTIME_DIR/wayland-ref" ] && break; sleep 0.1; done
sleep 1
window=$(DISPLAY=:77 xdotool search --name 'Weston Compositor' | head -1)
x () { DISPLAY=:77 xdotool "$@"; }
drive () {
  local at what a b begin=$(date +%s%3N)
  while read -r at what a b; do
    while [ $(($(date +%s%3N) - begin)) -lt "$at" ]; do sleep 0.002; done
    case $what in
      click) x mousemove --window "$window" "$a" "$b" click 1 ;;
      move) x mousemove --window "$window" "$a" "$b" ;;
      down) x mousedown 1 ;; up) x mouseup 1 ;; key) x key a ;; wheel) x click 5 ;;
    esac
  done
}
for case in close wheel drag slow; do
  mode=close; [ $case != slow ] || mode=slow
  x mousemove --window "$window" 900 600
  WAYLAND_DISPLAY=wayland-ref WAYLAND_DEBUG=1 RACE_SECONDS=2.5 python3 -I "$here/popup-race.py" $mode > "$out/$case.ref" 2> "$out/$case.ref.err" & client=$!
  for _ in $(seq 50); do grep -q ready "$out/$case.ref" && break; sleep 0.1; done
  steps $case | drive
  wait $client
  steps $case | python3 -I -c '
import json, sys
events = []
for line in sys.stdin:
    at, what, *args = line.split()
    at = int(at) + 200
    def pointer(kind, x, y, button=0, after=0):
        events.append({"at": at + after, "event": {"type": "pointer", "kind": kind, "x": x, "y": y, "button": button, "time": at + after}})
    if args: place = (int(args[0]), int(args[1]))
    if what in ("click", "move"): pointer("move", *place)
    if what in ("click", "down"): pointer("down", *place)
    if what == "up": pointer("up", *place)
    if what == "click": pointer("up", *place, after=1)
    if what == "key":
        for down, after in ((True, 0), (False, 1)):
            events.append({"at": at + after, "event": {"type": "key", "down": down, "code": 30, "time": at + after}})
    if what == "wheel": events.append({"at": at, "event": {"type": "wheel", "x": place[0], "y": place[1], "dx": 0, "dy": 1, "steps": True, "time": at}})
print(json.dumps(events))' > "$out/$case.json"
  rm -f "$XDG_RUNTIME_DIR/wayland-ours"
  node "$out/host.mjs" "$XDG_RUNTIME_DIR/wayland-ours" "$out/$case.json" > "$out/$case.host" 2>&1 & host=$!
  for _ in $(seq 50); do grep -q ready "$out/$case.host" && break; sleep 0.1; done
  WAYLAND_DISPLAY=wayland-ours RACE_SECONDS=2.5 python3 -I "$here/popup-race.py" $mode > "$out/$case.ours" 2> "$out/$case.ours.err" || true
  kill -TERM $host; wait $host || true
  for side in ref ours; do
    echo "== $case $side: $(grep -E ' (button|key|axis|drop|popup)' "$out/$case.$side" | cut -d' ' -f2- | tr '\n' ';')"
  done
done
