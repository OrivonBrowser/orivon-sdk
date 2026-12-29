#!/bin/bash
# run.sh <work folder>: the probe shaders on this machine and in Orivon, compared. NAGA, a built translator,
# is put into a copy of the runtime (ORIVON_LINUX_CACHE names it); VKLIB names a libvulkan.a of the checkout. Needs SDK
# (orivon-sdk.js), ORIVON and ORIVON_LINUX_CACHE.
set -eu
here=$(cd "$(dirname "$0")" && pwd); w=$(mkdir -p "$1" && cd "$1" && pwd)
python3 "$here/gen.py" "$w/cases"
gcc -O1 "$here/runner.c" -lvulkan -o "$w/runner"
(eval "$(ORIVON_BUILD=fork node "$SDK" linux env)"; "$ORIVON_KIT/bin/orivon-cc" -O1 "$here/runner.c" ${VKLIB:-} $("$ORIVON_KIT/bin/orivon-pkg-config" --cflags --libs vulkan) -o "$w/runner.wasm")
(cd "$w/cases" && timeout -k 5 100 "$w/runner" cases.txt 2> "$w/native.txt")
chmod -R a+rwX "$w"
OTIME=280 bash "$here/../../run-one.sh" "$w/runner.wasm" /orivon/app/cases.txt --files "$w/cases" --out "$w/tab" --timeout 200 > "$w/tab.log" 2>&1 || true
python3 "$here/compare.py" "$w/cases" "$w/native.txt" "$w/tab/output.txt" > "$w/compare.txt"
python3 "$here/claims.py" "$w/cases" "$w/compare.txt" "$w/claims.tsv"
grep '^not ok' "$w/compare.txt" || true
