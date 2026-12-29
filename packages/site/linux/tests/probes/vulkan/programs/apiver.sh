#!/bin/bash
# apiver.sh: apiver.c in Orivon. Both lines are expected: the version offered, and the console's line about the one asked for.
. "$(dirname "$0")/lib.sh"
kit fork
t=$O/apiver; mkdir -p "$t"
orivon-cc -O2 "$here/apiver.c" $(orivon-pkg-config --static --cflags --libs vulkan) -o "$O/wasm/apiver.wasm"
echo '[{"type":"expect","text":"api.newer","limit":30000}]' > "$t/steps.json"; chmod -R a+rwX "$t"
bash "$here/../../run-one.sh" "$O/wasm/apiver.wasm" --script "$t/steps.json" --out "$t/out" > "$t/log" 2>&1
grep 'api.newer' "$t/out/output.txt"
grep -q 'the program asks for Vulkan 1.3; this is Vulkan 1.1' "$t/out/output.txt" && echo "ok api.said" || echo "not ok api.said no line about the version asked for"
