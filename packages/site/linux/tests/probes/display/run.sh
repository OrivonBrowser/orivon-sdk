#!/bin/bash
# run.sh [out]: builds these probes with the released kit and x11 set and runs each in Orivon. A line per check: `ok <id>`
# or `not ok <id> <what was seen>`. Needs ORIVON (a built browser checkout), xvfb and dbus-run-session.
set -eu
here=$(cd "$(dirname "$0")" && pwd); sdk=$here/../../../../../sdk/bin/orivon-sdk.js
out=$(mkdir -p "${1:-build/probes-display}" && cd "${1:-build/probes-display}" && pwd)
eval "$(ORIVON_BUILD=fork node "$sdk" linux env)"
orivon-cc -O1 "$here/xfix.c" -o "$out/xfix.wasm" $(orivon-pkg-config --static --libs x11)
orivon-cc -O1 "$here/chatty.c" -o "$out/chatty.wasm"
for name in xfix chatty; do
  OTIME=250 bash "$here/../run-one.sh" "$out/$name.wasm" --script "$here/$name.json" --size 800x600 --timeout 200 --out "$out/$name" > "$out/$name.log" 2>&1 || echo "not ok run.$name the run failed, see $out/$name.log"
  grep -aE '^(ok|not ok|# )' "$out/$name/output.txt" | cut -c1-200 || true
done
