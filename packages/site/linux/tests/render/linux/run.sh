#!/bin/bash
# run.sh <folder> <output scale>: builds scene.c, shows it in a headless Weston and leaves <folder>/screen.png.
set -eu
src=$(cd "$(dirname "$0")" && pwd); out=$(cd "$1" && pwd); scale=$2
protocols=/usr/share/wayland-protocols/stable
for p in xdg-shell viewporter; do
  wayland-scanner client-header $protocols/$p/$p.xml "$out/$p.h"; wayland-scanner private-code $protocols/$p/$p.xml "$out/$p.c"
done
cc -Wall -I"$out" "$src/scene.c" "$out/xdg-shell.c" "$out/viewporter.c" -lwayland-client -o "$out/scene"
export XDG_RUNTIME_DIR="$out/runtime" WAYLAND_DISPLAY=judge
mkdir -p -m 700 "$XDG_RUNTIME_DIR"
timeout -k 5 40 weston --backend=headless --renderer=pixman --shell=kiosk-shell.so --socket=judge --width=320 --height=240 --scale="$scale" --idle-time=0 --debug > "$out/weston.log" 2>&1 & weston=$!
for i in $(seq 100); do [ -S "$XDG_RUNTIME_DIR/judge" ] && break; sleep 0.1; done
timeout -k 5 30 "$out/scene" "$scale" > "$out/scene.log" 2>&1 & scene=$!
for i in $(seq 100); do grep -q drawn "$out/scene.log" && break; sleep 0.1; done
sleep 0.5
(cd "$out" && rm -f wayland-screenshot-*.png && timeout -k 5 20 weston-screenshooter && mv wayland-screenshot-*.png screen.png)
kill $scene $weston 2> /dev/null || true
wait 2> /dev/null || true
