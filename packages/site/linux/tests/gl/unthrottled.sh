#!/bin/bash
# unthrottled.sh <out folder>: unthrottled.c in a tab. $DEPS as for gears.sh, $DEMOS for eglut.h.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=${1:?out}; demos=${DEMOS:?}; deps=${DEPS:?}
mkdir -p "$out"
xml=/usr/share/wayland-protocols/stable/xdg-shell/xdg-shell.xml
wayland-scanner client-header "$xml" "$out/xdg-shell-client-protocol.h"
wayland-scanner private-code "$xml" "$out/xdg-shell-protocol.c"
WASIXCC_WASM_EXCEPTIONS=no WASIXCC_PIC=no wasixcc -O2 -I"$out" -I"$demos/src/egl/eglut" -I"$deps/include" "$here/unthrottled.c" "$here/eglut-lite.c" \
  "$out/xdg-shell-protocol.c" -L"$deps/lib" -lEGL -lGLESv2 -lwayland-egl -lwayland-client -lffi -o "$out/unthrottled.wasm"
echo '[{ "type": "sleep", "ms": 2500 }, { "type": "shot", "name": "seen" }, { "type": "sleep", "ms": 6000 }]' > "$out/steps.json"
node "$here/../run/open.mjs" "$out/unthrottled.wasm" --out "$out/tab" --size 400x400 --script "$out/steps.json" --timeout 60 > /dev/null
grep -E '^(PASS|FAIL)' "$out/tab/output.txt"
grep -q '^PASS' "$out/tab/output.txt"
