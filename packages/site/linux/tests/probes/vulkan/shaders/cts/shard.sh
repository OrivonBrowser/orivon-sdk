#!/bin/bash
# shard.sh of tests/probes/vulkan/draw/cts, with every data file of the CTS in the site.
# ended the program, up to 40 times. <out>/results gets a line a case: name, status, what was said.
here=$(cd "$(dirname "$0")" && pwd)
deqp=$1 data=$2 list=$3 d=$4; shift 5
rm -rf "$d"; mkdir -p "$d/files/vulkan"; cp "$list" "$d/todo"; : > "$d/results"
cp -r "$data/." "$d/files/vulkan/"
echo '[{"type":"expect","text":"ended with exit code","limit":560000}]' > "$d/steps.json"
for round in $(seq 1 40); do
  [ -s "$d/todo" ] || break
  cp "$d/todo" "$d/files/cases.txt"; chmod -R a+rwX "$d"
  "$@" "$deqp" --files "$d/files" --timeout 600 --script "$d/steps.json" --out "$d/out" -- --deqp-caselist-file=/orivon/app/cases.txt \
    --deqp-log-filename=/tmp/r.qpa --deqp-log-images=disable --deqp-log-shader-sources=disable > "$d/log.$round" 2>&1
  python3 "$here/../../draw/cts/parse.py" "$d" >> "$d/progress"
done
tail -1 "$d/progress"
