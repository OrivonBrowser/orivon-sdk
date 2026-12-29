#!/bin/sh
# with-weston.sh <command>...: Weston (1024x768, software renderer) inside an Xvfb of its own, the command as its client, then
# both stop. Weston's headless backend has no seat, which GTK's tests need; its X11 backend gives a pointer and a keyboard.
# SHOT=<file.png> also keeps a picture of the screen, taken SHOT_AFTER seconds (3) after the command starts, and then ends it.
XDG_RUNTIME_DIR=$(mktemp -d) || exit 1
export XDG_RUNTIME_DIR
mkfifo "$XDG_RUNTIME_DIR/display"
timeout -k 5 ${LIMIT:-900} Xvfb -displayfd 3 -screen 0 1280x900x24 -nolisten tcp 3> "$XDG_RUNTIME_DIR/display" > /dev/null 2>&1 &
x=$!
read -r number < "$XDG_RUNTIME_DIR/display" || exit 1
DISPLAY=:$number timeout -k 5 ${LIMIT:-900} weston --backend=x11 --renderer=pixman --width=1024 --height=768 --socket=judge --idle-time=0 --debug > "$XDG_RUNTIME_DIR/weston.log" 2>&1 &
server=$!
tries=0
while [ ! -S "$XDG_RUNTIME_DIR/judge" ]; do tries=$((tries + 1)); [ $tries -lt 100 ] || { cat "$XDG_RUNTIME_DIR/weston.log" >&2; exit 1; }; sleep 0.1; done
export WAYLAND_DISPLAY=judge GDK_BACKEND=wayland
unset DISPLAY
if [ -n "${SHOT:-}" ]; then
  "$@" & client=$!
  sleep "${SHOT_AFTER:-3}"
  here=$(mktemp -d); (cd "$here" && timeout -k 5 10 weston-screenshooter) && mv "$here"/*.png "$SHOT"; status=$?
  rm -rf "$here"; kill $client 2> /dev/null; wait $client 2> /dev/null
else
  "$@"; status=$?
fi
kill $server $x; wait $server $x 2> /dev/null
rm -rf "$XDG_RUNTIME_DIR"
exit $status
