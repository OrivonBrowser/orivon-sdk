#!/bin/bash
# picture.sh <out> <name> <seconds> <command line>: run inside the sandbox of the C library's test.sh.
set -u
out=$1 name=$2 seconds=$3
export XDG_RUNTIME_DIR=$PWD/run; mkdir -p "$XDG_RUNTIME_DIR"; chmod 700 "$XDG_RUNTIME_DIR"
weston --backend=headless --renderer=pixman --width=1024 --height=768 --socket=wayland-0 --idle-time=0 --debug > "$out/$name.weston.log" 2>&1 &
weston=$!
for _ in $(seq 100); do [ -S "$XDG_RUNTIME_DIR/wayland-0" ] && break; sleep 0.1; done
export WAYLAND_DISPLAY=wayland-0 SDL_VIDEODRIVER=wayland SDL_AUDIODRIVER=dummy HOME=$PWD/home
mkdir -p "$HOME"
WAYLAND_DEBUG=1 timeout -k 5 -s INT $((seconds + 3)) sh -c "$4" > "$out/$name.out" 2> "$out/$name.wl" &
run=$!
sleep "$seconds"
rm -f wayland-screenshot-*.png; timeout -k 5 20 weston-screenshooter > "$out/$name.shot" 2>&1 && mv wayland-screenshot-*.png "$out/$name.png"
wait $run; echo "$name: exit $?, $(grep -ac -- ' -> ' "$out/$name.wl") requests, $(grep -ac -- 'attach(wl_buffer' "$out/$name.wl") frames"
kill $weston; wait $weston 2> /dev/null
[ -s "$out/$name.png" ]
