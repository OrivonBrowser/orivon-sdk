#!/bin/bash
# linux.sh <out> <program> [args]...: a probe on this computer under weston's headless compositor, with the fonts the
# site has (DejaVu) and a session bus. Its output goes to <out>/output.txt.
here=$(cd "$(dirname "$0")" && pwd)
out=$1; shift
mkdir -p "$out/run" "$out/home"; chmod 700 "$out/run"
export XDG_RUNTIME_DIR=$out/run HOME=$out/home FONTCONFIG_FILE=${FONTCONFIG_FILE:-$here/../../qt/fonts.conf} LANG=C.UTF-8
weston --backend=headless --renderer=pixman --width=1000 --height=700 --idle-time=0 --socket=probe > "$out/weston.log" 2>&1 &
weston=$!
for _ in $(seq 50); do [ -S "$out/run/probe" ] && break; sleep 0.1; done
WAYLAND_DISPLAY=probe QT_QPA_PLATFORM=wayland QT_QPA_PLATFORMTHEME= timeout -k 5 300 dbus-run-session -- "$@" > "$out/output.txt" 2>&1
code=$?
kill "$weston"; wait "$weston" 2> /dev/null
echo "rc $code"
