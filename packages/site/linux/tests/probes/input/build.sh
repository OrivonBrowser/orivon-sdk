#!/bin/bash
# build.sh linux|wasm <folder>: the input probes for this computer, or with the released kit and sets.
set -eu
KIND=${1:?linux or wasm}; OUT=${2:?a folder}; HERE=$(cd "$(dirname "$0")" && pwd); mkdir -p "$OUT"
P=${PROTOCOLS:-$(pkg-config --variable=pkgdatadir wayland-protocols 2>/dev/null || echo /usr/share/wayland-protocols)}
SOURCES=()
for pair in xdg-shell:stable/xdg-shell/xdg-shell cursor-shape:staging/cursor-shape/cursor-shape-v1 tablet:stable/tablet/tablet-v2 \
  text-input:unstable/text-input/text-input-unstable-v3 constraints:unstable/pointer-constraints/pointer-constraints-unstable-v1 \
  relative:unstable/relative-pointer/relative-pointer-unstable-v1 gestures:unstable/pointer-gestures/pointer-gestures-unstable-v1; do
  name=${pair%%:*}; xml=$P/${pair#*:}.xml
  wayland-scanner client-header "$xml" "$OUT/$name-client-protocol.h"
  wayland-scanner private-code "$xml" "$OUT/$name-protocol.c"
  SOURCES+=("$OUT/$name-protocol.c")
done
case $KIND in
  linux) CC=cc; SUFFIX=; FLAGS=$(pkg-config --cflags --libs wayland-client xkbcommon) ;;
  wasm) export ORIVON_BUILD=${ORIVON_BUILD:-fork}; eval "$(node "${SDK:?the bin of the SDK}" linux env)"
    CC=orivon-cc; SUFFIX=.wasm; FLAGS=$(orivon-pkg-config --static --cflags --libs wayland-client xkbcommon) ;;
  *) echo "linux or wasm" >&2; exit 64 ;;
esac
for name in seatlog padlog; do
  # shellcheck disable=SC2086
  $CC -O1 -Wall -Wno-unused-parameter -Wno-unused-function -I"$OUT" -I"$HERE/../../run/clients" "$HERE/$name.c" "${SOURCES[@]}" -o "$OUT/$name$SUFFIX" $FLAGS
done
echo "built seatlog padlog in $OUT"
