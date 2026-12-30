#!/bin/bash
# run.sh <out>: the probes of fixes to the site and the session, each in Orivon. A line per check: `ok <id>` or
# `not ok <id> <what was seen>`. Needs ORIVON, ORIVON_LINUX_CACHE with the base, gtk3 and gl sets, SDK (orivon-sdk.js).
set -eu
here=$(cd "$(dirname "$0")" && pwd)
out=$(mkdir -p "${1:?a folder}" && cd "$1" && pwd); mkdir -p "$out/files"; echo hi > "$out/files/a.txt"
echo '[{"type":"sleep","ms":6000}]' > "$out/steps.json"
eval "$(ORIVON_BUILD=fork node "${SDK:?the path of orivon-sdk.js}" linux env)"
orivon-cc -O1 "$here/fonts.c" -o "$out/fonts.wasm" $(orivon-pkg-config --static --cflags --libs fontconfig)
orivon-cc -O1 "$here/found/again.c" -o "$out/again.wasm"
orivon-cc -O1 -w "$here/../apps1/found/print-dialog.c" -o "$out/print.wasm" $(orivon-pkg-config --static --cflags --libs gtk+-3.0)
run () { # run <name> [open.mjs arguments]
  ${ORIVON_RUN:-node "$here/../../orivon/open.mjs"} "$out/$1.wasm" --script "$out/steps.json" --out "$out/$1" "${@:2}" > "$out/$1.log" 2>&1 || true
}
run fonts; run again --files "$out/files"; run print
check () { if grep -q "$3" "$out/$2/output.txt" 2> /dev/null; then echo "ok $1"; else echo "not ok $1 see $out/$2/output.txt"; fi; }
check fonts.listed-once fonts '^8 faces'
check site.respawn-by-argv0 again '^ok respawn-by-path'
check site.respawn-searched again '^ok respawn-searched'
check portal.print-refused print 'printing is not possible in a browser tab'
