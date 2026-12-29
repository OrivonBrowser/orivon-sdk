#!/bin/bash
# build.sh wasm <out>: the bridge probe, the X half (xbridge) and the Wayland half (wlside), with the kit's variables of a
# build that can fork.
set -eu
OUT=${2:?a folder}; HERE=$(cd "$(dirname "$0")" && pwd); mkdir -p "$OUT"
P=/usr/share/wayland-protocols
for x in stable/xdg-shell/xdg-shell unstable/primary-selection/primary-selection-unstable-v1; do
  n=$(basename $x); n=${n%-unstable-v1}
  wayland-scanner client-header $P/$x.xml "$OUT/$n-client-protocol.h"; wayland-scanner private-code $P/$x.xml "$OUT/$n-protocol.c"
done
export PKG_CONFIG_PATH= PKG_CONFIG_LIBDIR=${ORIVON_PKG_CONFIG_LIBDIR:?}
# shellcheck disable=SC2046
orivon-cc -O2 "$HERE/xbridge.c" -o "$OUT/xbridge.wasm" $(pkg-config --static --cflags --libs x11)
# shellcheck disable=SC2046
orivon-cc -O2 -Wno-unused-function -Wno-unused-variable -I"$OUT" "$HERE/wlside.c" "$OUT/xdg-shell-protocol.c" "$OUT/primary-selection-protocol.c" -o "$OUT/wlside.wasm" $(pkg-config --static --cflags --libs wayland-client)
