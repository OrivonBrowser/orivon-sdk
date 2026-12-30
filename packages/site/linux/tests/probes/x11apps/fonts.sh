#!/bin/sh
# fonts.sh <out>: what the X server lists and loads in Orivon, against Xvfb here with the same two font packages
# (xfonts-base, xfonts-75dpi). One line a check. Needs ORIVON, ORIVON_LINUX_CACHE, xvfb-run.
set -u
export ORIVON_BUILD=fork
here=$(cd "$(dirname "$0")" && pwd); sdk=$here/../../../../../sdk/bin/orivon-sdk.js
out=${1:?an output folder}; mkdir -p "$out"; cd "$out" || exit 1
eval "$(node "$sdk" linux env)"
cc -w "$here/corefonts.c" -lX11 -o linux && orivon-cc -w "$here/corefonts.c" -lX11 -o corefonts.wasm || { echo "not ok core-fonts did not build"; exit 1; }
X=/usr/share/fonts/X11
xvfb-run -a -s "-fp $X/misc,$X/75dpi,built-ins" ./linux > linux.txt
printf '[{"type":"expect","text":"end","limit":60000}]' > steps.json
bash "$here/../run-one.sh" "$PWD/corefonts.wasm" --script "$PWD/steps.json" --out "$PWD/run" > run.log 2>&1
grep -E '^(font|end)' run/output.txt > orivon.txt
while read -r line; do
  id=$(echo "$line" | awk '$1=="font"&&NF>2{print $2} $1=="fonts"{print "count"}'); [ -n "$id" ] || continue
  if grep -qxF -- "$line" orivon.txt; then echo "ok core-font-$id"; else echo "not ok core-font-$id Linux: $line"; fi
done < linux.txt
