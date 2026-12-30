#!/bin/bash
# run.sh <out folder>: builds libs.c and the programs of found/, runs each in a tab of Orivon (ORUN, tests/orivon/open.mjs
# by default) and prints what it said. gtk4-tests.sh builds the GTK 4 tests apart.
set -u
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "$1" && cd "$1" && pwd)
ORUN=${ORUN:-node $here/../../orivon/open.mjs}
eval "$(ORIVON_BUILD=fork node "${SDK:-$here/../../../../../sdk/bin/orivon-sdk.js}" linux env 2> /dev/null)"
mkdir -p "$out/files"; echo hi > "$out/files/doc.txt"
echo '[{"type":"expect","text":"ended","limit":19000}]' > "$out/steps.json"
for src in "$here/libs.c" "$here"/found/*.c "$here/../x11apps/found/ctty.c" "$here/../x11apps/found/ro-files.c" "$here/../libs/found/self-exec.c"; do
	n=$(basename "$src" .c)
	pkgs=$(sed -n 's/^\/\/ pkgs: *//p' "$src" | head -1)
	orivon-cc -O1 -w -o "$out/$n.wasm" "$src" ${pkgs:+$(orivon-pkg-config --static --cflags --libs $pkgs)} 2> "$out/$n.log" || { echo "not ok build.$n"; continue; }
	$ORUN "$out/$n.wasm" --files "$out/files" --script "$out/steps.json" --out "$out/$n" > "$out/$n.run" 2>&1
	grep -a -v '^orivon' "$out/$n/output.txt"
done
