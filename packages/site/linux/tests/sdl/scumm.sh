#!/bin/bash
# scumm.sh <out folder> <scummvm> <game folder> <game id>: ScummVM under a headless Weston (inside the sandbox of the C library's
# test.sh, --run, with verdict.sh beside it): the game is started, a picture taken, and what it asked of the display counted.
# Fails when the game is not running or draws nothing at the picture, or commits fewer than KEPT_FRAMES frames.
set -u
. "$(dirname "$0")/verdict.sh"
KEPT_FRAMES=${KEPT_FRAMES:-30} rc=0
out=$1 bin=$2 data=$3 game=$4; mkdir -p "$out"; export HOME=$out XDG_RUNTIME_DIR=$out/run; mkdir -p "$XDG_RUNTIME_DIR"; chmod 700 "$XDG_RUNTIME_DIR"
weston --backend=headless --renderer=pixman --width=800 --height=600 --socket=wayland-0 --idle-time=0 --debug > "$out/weston.log" 2>&1 &
weston=$!
for i in $(seq 50); do [ -S "$XDG_RUNTIME_DIR/wayland-0" ] && break; sleep 0.1; done
export WAYLAND_DISPLAY=wayland-0 SDL_VIDEODRIVER=wayland SDL_AUDIODRIVER=dummy
rm -f "$out/empty.png" "$out/$game.png" "$out/$game.wl"
empty_screen "$out/empty.png" || { kill $weston; exit 1; }
WAYLAND_DEBUG=1 timeout -k 5 -s INT 25 "$bin" --no-fullscreen -p "$data" "$game" > "$out/$game.out" 2> "$out/$game.wl" &
run=$!
sleep 20; snap "$out/$game.png"
kill -0 $run 2> /dev/null || { echo "FAIL $game: not running after 20 s"; rc=1; }
drew "$out/empty.png" "$out/$game.png" 16 || { echo "FAIL $game: nothing of the game on the screen"; rc=1; }
wait $run; status=$?; frames=$(grep -ac -- ' -> wl_surface.*commit' "$out/$game.wl")
echo "$game exit $status, $frames frames committed"
[ "$frames" -ge "$KEPT_FRAMES" ] || { echo "FAIL $game: $frames frames, $KEPT_FRAMES are kept"; rc=1; }
kill $weston; wait $weston 2> /dev/null
exit $rc
