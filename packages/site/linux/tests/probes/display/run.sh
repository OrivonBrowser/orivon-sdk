#!/bin/bash
# run.sh [out]: builds these probes with the released kit and x11 set and runs each in Orivon. A line per check: `ok <id>`
# or `not ok <id> <what was seen>`. Needs ORIVON (a built browser checkout), xvfb,
# dbus-run-session, wayland-scanner and Python's Pillow. ONLY names some of them.
set -eu
here=$(cd "$(dirname "$0")" && pwd); sdk=$here/../../../../../sdk/bin/orivon-sdk.js
out=$(mkdir -p "${1:-build/probes-display}" && cd "${1:-build/probes-display}" && pwd)
eval "$(ORIVON_BUILD=fork node "$sdk" linux env)"
orivon-cc -O1 "$here/xfix.c" -o "$out/xfix.wasm" $(orivon-pkg-config --static --libs x11)
orivon-cc -O1 "$here/chatty.c" -o "$out/chatty.wasm"
xml=$(orivon-pkg-config --variable=pkgdatadir wayland-protocols)/stable/xdg-shell/xdg-shell.xml
wayland-scanner client-header "$xml" "$out/xdg-shell-client-protocol.h"
wayland-scanner private-code "$xml" "$out/xdg-shell.c"
for name in first-frames shown-again; do orivon-cc -O1 -I"$out" "$here/$name.c" "$out/xdg-shell.c" -o "$out/$name.wasm" $(orivon-pkg-config --static --libs wayland-client); done
for name in ${ONLY:-xfix chatty first-frames shown-again}; do
  OTIME=250 bash "$here/../run-one.sh" "$out/$name.wasm" --script "$here/$name.json" --size 800x600 --timeout 200 --out "$out/$name" > "$out/$name.log" 2>&1 || echo "not ok run.$name the run failed, see $out/$name.log"
  grep -aE '^(ok|not ok|# )' "$out/$name/output.txt" | cut -c1-200 || true
done
# The last window shown is blue; the one it was shown over is red.
[ ! -f "$out/shown-again/again.png" ] || python3 -I -c 'import sys; from PIL import Image; seen = Image.open(sys.argv[1]).convert("RGB").getpixel((400, 300)); print("ok shown-again" if seen == (32, 64, 192) else f"not ok shown-again {seen}")' "$out/shown-again/again.png"
