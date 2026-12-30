#!/bin/bash
# run.sh <out> [linux|tab]: builds the probes and runs data and dnd (both sides), drop and page (tab). Each run leaves
# <out>/<name>/output.txt; compare the obs lines of <name>-linux with those of <name>. Linux needs ORIVON_B (see
# tests/run/README.md); the tab needs ORIVON (see tests/orivon/README.md) and ORIVON_LINUX_CACHE. The tab is opened by
# ../run-one.sh.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd); L=$HERE/../../..; OUT=$(mkdir -p "${1:?a folder}" && cd "$1" && pwd); SDK=$L/../../sdk/bin/orivon-sdk.js
(eval "$(ORIVON_BUILD=fork node "$SDK" linux env)"; "$HERE/build.sh" wasm "$OUT/wasm")
"$HERE/build.sh" linux "$OUT/bin"
python3 -I "$HERE/steps.py" "$OUT"
for name in data dnd1:dnd dnd2:dnd drop page; do
  s=${name%:*}; p=${name#*:}; args=; [ "$p" = data ] && args=v
  if [ "${2:-tab}" = linux ]; then
    case $p in data|dnd) "$L/tests/run/linux.sh" "$OUT/bin/$p" $args --script "$OUT/$s.json" --size 800x600 --out "$OUT/$s-linux" --timeout 200 || echo "$s failed" ;; esac
  else bash "$HERE/../run-one.sh" "$OUT/wasm/$p.wasm" $args --script "$OUT/$s.json" --size 800x600 --out "$OUT/$s" --timeout 200 || echo "$s failed"; fi
done
