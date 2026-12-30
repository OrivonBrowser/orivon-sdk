#!/bin/bash
# hlsl.sh <work folder> <folder of run.sh> [dxc|slang|signs]: the HLSL probe shaders, or the
# integer signedness ones of signs.py, on this machine and in Orivon, compared,
# with the runner that run.sh built. DXC and SLANGC name the compilers; the variables as run.sh.
set -eu
here=$(cd "$(dirname "$0")" && pwd); w=$(mkdir -p "$1" && cd "$1" && pwd); r=$(cd "$2" && pwd)
if [ "${3:-dxc}" = signs ]; then python3 "$here/signs.py" "$w/cases"; else python3 "$here/hlsl.py" "$w/cases" "${3:-dxc}"; fi
(cd "$w/cases" && timeout -k 5 100 "$r/runner" cases.txt 2> "$w/native.txt")
chmod -R a+rwX "$w"
OTIME=280 bash "$here/../../run-one.sh" "$r/runner.wasm" /orivon/app/cases.txt --files "$w/cases" --out "$w/tab" --timeout 200 > "$w/tab.log" 2>&1 || true
python3 "$here/compare.py" "$w/cases" "$w/native.txt" "$w/tab/output.txt" > "$w/compare.txt"
grep '^not ok' "$w/compare.txt" || true
