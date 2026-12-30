#!/bin/bash
# opened.sh: opened.c linked as `pkg-config --libs vulkan` says, run by the program host under Node.
. "$(dirname "$0")/lib.sh"
for k in fork eh; do
  kit $k
  orivon-cc "$here/opened.c" $(orivon-pkg-config --static --libs vulkan) -o "$O/wasm/opened-$k.wasm" 2> "$O/opened.log" || { echo "not ok loader.build-$k $(grep -m2 error "$O/opened.log" | tr '\n' ' ')"; continue; }
  timeout -k 5 60 "$L/../../../node_modules/.bin/wasix-run" "$O/wasm/opened-$k.wasm" | sed "s/\$/ ($k)/"
done
