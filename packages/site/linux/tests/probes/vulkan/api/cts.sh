#!/bin/bash
# cts.sh <deqp-vk built for wasm> <out folder> <name> <case pattern>...: each pattern's cases in Orivon, a line of
# totals each. Tabs are opened by ../../run-one.sh.
set -u
here=$(cd "$(dirname "$0")" && pwd); bin=$1; out=$2; shift 2
mkdir -p "$out/files"; echo '[{"type":"expect","text":"ended with","limit":560000}]' > "$out/steps.json"
: > "$out/files/empty"; chmod -R a+rwX "$out"
while [ $# -ge 2 ]; do
  # The empty folder makes /tmp there, where deqp writes its log.
  OTIME=640 bash "$(dirname "$(readlink -f "$0")")/../../run-one.sh" "$bin" --files "$out/files" --script "$out/steps.json" --out "$out/$1" --timeout 620 -- \
    --deqp-case="$2" --deqp-log-filename=/tmp/r.qpa --deqp-log-images=disable --deqp-log-shader-sources=disable > "$out/$1.out" 2>&1
  echo "$1: $(grep -E '^\s*(Passed|Failed|Not supported|Warnings):' "$out/$1/output.txt" | tr -s ' ' | tr '\n' ' ')"
  python3 "$here/fails.py" "$out/$1/output.txt"
  shift 2
done
