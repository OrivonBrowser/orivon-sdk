#!/bin/bash
# clients.sh <folder> <seconds> <client>...: runs each of Weston's clients against Weston's headless
# backend and against the server of host.mjs (built in <folder>), keeping both protocol logs there.
# Run it inside the sandbox of libc/test.sh --run.
set -u
out=$1; seconds=$2; shift 2
export XDG_RUNTIME_DIR=$out/run; mkdir -p "$XDG_RUNTIME_DIR"; chmod 700 "$XDG_RUNTIME_DIR"
rm -f "$XDG_RUNTIME_DIR"/wayland-*
weston --backend=headless --socket=wayland-ref --width=1024 --height=640 > "$out/weston.log" 2>&1 & weston=$!
for _ in $(seq 50); do [ -S "$XDG_RUNTIME_DIR/wayland-ref" ] && break; sleep 0.1; done
for client in "$@"; do
  name=${client%% *}
  timeout -k 5 "$seconds" env WAYLAND_DISPLAY=wayland-ref WAYLAND_DEBUG=1 $client > "$out/$name.ref.out" 2> "$out/$name.ref.log"
  echo "$?" > "$out/$name.ref.status"
  rm -f "$XDG_RUNTIME_DIR/wayland-ours"
  "${NODE:-node}" "$out/host.mjs" "$XDG_RUNTIME_DIR/wayland-ours" $([ -f "$out/script.json" ] && echo "$out/script.json") > "$out/$name.host" 2>&1 & host=$!
  for _ in $(seq 50); do grep -q ready "$out/$name.host" 2>/dev/null && break; sleep 0.1; done
  timeout -k 5 "$seconds" env WAYLAND_DISPLAY=wayland-ours WAYLAND_DEBUG=1 $client > "$out/$name.ours.out" 2> "$out/$name.ours.log"
  echo "$?" > "$out/$name.ours.status"
  kill -TERM $host 2>/dev/null; wait $host 2>/dev/null
  echo "$name: weston $(cat "$out/$name.ref.status") ours $(cat "$out/$name.ours.status")"
done
kill $weston; wait $weston 2>/dev/null
