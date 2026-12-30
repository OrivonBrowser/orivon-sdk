#!/bin/bash
# run-linux.sh <program> <out>: runs the calls program until it reaches its end, adding each call that ends it to a skip
# list and starting over, so that the output is one process's from first call to last, as the tab's is. The list is in <out>.skip.
export SDL_ASSERT=always_ignore XDG_RUNTIME_DIR=${XDG_RUNTIME_DIR:-/tmp/sdl/xdg} WAYLAND_DISPLAY=${WAYLAND_DISPLAY:-wl-sdl} SDL_AUDIO_DRIVER=dummy SDL_AUDIODRIVER=dummy
export LD_LIBRARY_PATH=/usr/lib/x86_64-linux-gnu/pulseaudio
skip=; : > "$2.skip"
for i in $(seq 1 400); do
  { timeout -k 5 20 "$1" 0 "$skip" < /dev/null > "$2"; } 2> /dev/null; rc=$?
  grep -q '^END' "$2" && break
  last=$(grep '^DO ' "$2" | tail -1 | cut -d' ' -f2); [ -n "$last" ] || { echo "NOTHING rc=$rc"; exit 1; }
  echo "$rc $(grep "^DO $last " "$2" | tail -1)" >> "$2.skip"; skip=${skip:+$skip,}$last
done
