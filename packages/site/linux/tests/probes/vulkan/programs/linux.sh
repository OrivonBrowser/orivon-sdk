#!/bin/bash
# linux.sh <out folder> <name> <seconds> <width> <height> <command...>: the judge (WSHELL=desktop for a window of a fixed size). The command runs under a headless Weston
# (kiosk shell, lavapipe); $out/<name>.png is the screen after <seconds>, $out/<name>.out what it printed.
set -u
out=$(mkdir -p "$1" && cd "$1" && pwd) name=$2 seconds=$3 w=$4 h=$5; shift 5
export XDG_RUNTIME_DIR=$(mktemp -d /tmp/wl.XXXXXX); chmod 700 "$XDG_RUNTIME_DIR"
export VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/lvp_icd.json
weston --backend=headless --renderer=pixman --shell=${WSHELL:-kiosk}-shell.so --width=$w --height=$h --socket=wayland-0 --idle-time=0 --debug > "$out/$name.weston.log" 2>&1 &
weston=$!
for _ in $(seq 100); do [ -S "$XDG_RUNTIME_DIR/wayland-0" ] && break; sleep 0.1; done
export WAYLAND_DISPLAY=wayland-0 SDL_VIDEODRIVER=wayland SDL_VIDEO_DRIVER=wayland
timeout -k 3 -s INT $((seconds + 2)) "$@" > "$out/$name.out" 2>&1 &
run=$!
sleep "$seconds"
( cd "$XDG_RUNTIME_DIR" && timeout -k 3 15 weston-screenshooter > "$out/$name.shot" 2>&1; mv wayland-screenshot-*.png "$out/$name.png" 2> /dev/null )
wait $run; code=$?; kill $weston; wait $weston 2> /dev/null; rm -rf "$XDG_RUNTIME_DIR"; echo "$code" > "$out/$name.code"
