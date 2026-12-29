#!/bin/bash
# linux-window.sh <out folder> <build folder of SDL's test programs>: the judge. Each window program runs on this machine under a
# headless Weston; what it asks of the display (WAYLAND_DEBUG), what it prints and a picture of the screen are kept.
# Run inside the sandbox of the C library's test.sh (--run), with verdict.sh beside it. Fails when a program is not running or
# has not drawn at its picture, or committed fewer frames than it is run for.
set -u
. "$(dirname "$0")/verdict.sh"
rc=0
out=$1 bin=$(cd "$2" && pwd); mkdir -p "$out"; export XDG_RUNTIME_DIR=$out/run; mkdir -p "$XDG_RUNTIME_DIR"; chmod 700 "$XDG_RUNTIME_DIR"
weston --backend=headless --renderer=pixman --width=800 --height=600 --socket=wayland-0 --idle-time=0 --debug > "$out/weston.log" 2>&1 &
weston=$!
for i in $(seq 50); do [ -S "$XDG_RUNTIME_DIR/wayland-0" ] && break; sleep 0.1; done
export WAYLAND_DISPLAY=wayland-0 SDL_VIDEODRIVER=wayland SDL_AUDIODRIVER=dummy
rm -f "$out/empty.png"; empty_screen "$out/empty.png" || { kill $weston; exit 1; }
cd "$bin" || { kill $weston; exit 1; }
run () { # run <name> <least frames> <program> [args]: 6 seconds, a picture at 4
  local name=$1 kept=$2 frames; shift 2; rm -f "$out/$name.png" "$out/$name.wl"
  WAYLAND_DEBUG=1 timeout -k 5 -s INT 6 "$@" > "$out/$name.out" 2> "$out/$name.wl" &
  local run=$!
  sleep 4; snap "$out/$name.png"
  kill -0 $run 2> /dev/null || { echo "FAIL $name: not running after 4 s"; rc=1; }
  drew "$out/empty.png" "$out/$name.png" 1 || { echo "FAIL $name: nothing of it on the screen"; rc=1; }
  wait $run; echo "$name exit $?"
  grep -ah "frames per second" "$out/$name.wl" "$out/$name.out"; echo "$name: $(grep -ac -- " -> " "$out/$name.wl") requests"
  frames=$(grep -ac -- ' -> wl_surface.*commit' "$out/$name.wl")
  [ "$frames" -ge "$kept" ] || { echo "FAIL $name: $frames frames committed, $kept are kept"; rc=1; }
}
run testsprite2 60 ./testsprite2
run testsprite2-gles2 60 ./testsprite2 --renderer opengles2
run testwm2 1 ./testwm2
run testkeys 1 ./testkeys
run testgles2 60 ./testgles2
kill $weston; wait $weston 2> /dev/null
exit $rc
