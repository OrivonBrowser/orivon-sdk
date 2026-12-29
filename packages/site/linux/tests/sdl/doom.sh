#!/bin/bash
# doom.sh <out folder> <chocolate-doom> <wad> [timedemo]: Chocolate Doom under a headless Weston (run inside the sandbox of the C
# library's test.sh, --run, with verdict.sh beside it): a picture of the running game, what it asks of the display, and the frame
# rate of its first demo. Fails when the game is not running or draws nothing at the picture, or the demo is shorter than
# KEPT_TICS.
set -u
. "$(dirname "$0")/verdict.sh"
KEPT_TICS=${KEPT_TICS:-7117} rc=0
out=$1 bin=$2 wad=$3; rm -f "$out"/{empty,game}.png "$out"/{game.out,game.wl,timedemo.out}; mkdir -p "$out"; export HOME=$out XDG_RUNTIME_DIR=$out/run; mkdir -p "$XDG_RUNTIME_DIR"; chmod 700 "$XDG_RUNTIME_DIR"
weston --backend=headless --renderer=pixman --width=800 --height=600 --socket=wayland-0 --idle-time=0 --debug > "$out/weston.log" 2>&1 &
weston=$!
for i in $(seq 50); do [ -S "$XDG_RUNTIME_DIR/wayland-0" ] && break; sleep 0.1; done
export WAYLAND_DISPLAY=wayland-0 SDL_VIDEODRIVER=wayland SDL_AUDIODRIVER=dummy
empty_screen "$out/empty.png" || { kill $weston; exit 1; }
WAYLAND_DEBUG=1 timeout -k 5 -s INT 12 "$bin" -iwad "$wad" -window -warp 1 1 -nomusic > "$out/game.out" 2> "$out/game.wl" &
run=$!
sleep 9; snap "$out/game.png"
kill -0 $run 2> /dev/null || { echo "FAIL doom: not running after 9 s"; rc=1; }
drew "$out/empty.png" "$out/game.png" 64 || { echo "FAIL doom: nothing of the game on the screen"; rc=1; }
wait $run
[ "$(grep -ac -- ' -> wl_surface.*commit' "$out/game.wl")" -ge 30 ] || { echo "FAIL doom: under 30 frames committed"; rc=1; }
timeout -k 5 300 "$bin" -iwad "$wad" -window -nosound -timedemo demo1 > "$out/timedemo.out" 2>&1
grep -a 'timed\|gametics' "$out/timedemo.out"
tics=$(sed -n 's/^timed \([0-9]*\) gametics.*/\1/p' "$out/timedemo.out" | tail -1)
[ "${tics:-0}" -ge "$KEPT_TICS" ] || { echo "FAIL doom: the demo timed ${tics:-no} gametics, $KEPT_TICS are kept"; rc=1; }
kill $weston; wait $weston 2> /dev/null
exit $rc
