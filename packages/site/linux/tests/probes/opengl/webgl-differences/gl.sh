#!/bin/sh
# gl.sh <out> [buf get counts bgra]: these probes built for this computer and with the kit, run on Mesa and in Orivon; a line
# `ok gl.<name>`, or what differs. Needs the variables of orivon-sdk linux env (ORIVON_BUILD=fork), the gl set built
# from this tree (gpu/gl/build.sh fork) and ORIVON.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "${1:?}" && cd "$1" && pwd); shift
echo '[{"type":"expect","text":"end","limit":60000}]' > "$out/end.json"
for n in ${@:-buf get counts bgra}; do
  orivon-cc -O1 -w "$here/$n.c" $(PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR orivon-pkg-config --static --cflags --libs egl glesv2 wayland-egl wayland-client) -o "$out/$n.wasm"
  gcc -O1 -w "$here/$n.c" -o "$out/$n.linux" -lEGL -lGLESv2
  EGL_PLATFORM=surfaceless timeout 60 "$out/$n.linux" > "$out/$n.txt"
  bash "$here/../../run-one.sh" "$out/$n.wasm" --script "$out/end.json" --timeout 120 --size 400x300 --out "$out/$n" > "$out/$n.log" 2>&1 || true
  grep -v '^orivon\|ended with' "$out/$n/output.txt" | diff "$out/$n.txt" - && echo "ok gl.$n" || echo "not ok gl.$n"
done
