#!/bin/bash
# build.sh linux|wasm <out>: the probes, for this computer or for a site. wasm wants the kit's variables of a build
# that can fork (ORIVON_BUILD=fork orivon-sdk linux env).
set -eu
KIND=${1:?linux or wasm}; OUT=${2:?a folder}; HERE=$(cd "$(dirname "$0")" && pwd); mkdir -p "$OUT"
P=/usr/share/wayland-protocols
for x in stable/xdg-shell/xdg-shell unstable/primary-selection/primary-selection-unstable-v1; do
  n=$(basename $x); n=${n%-unstable-v1}
  wayland-scanner client-header $P/$x.xml "$OUT/$n-client-protocol.h"; wayland-scanner private-code $P/$x.xml "$OUT/$n-protocol.c"
done
case $KIND in
  linux) CC=cc; SUFFIX=; FLAGS=$(pkg-config --cflags --libs wayland-client) ;;
  wasm) CC=orivon-cc; SUFFIX=.wasm
    FLAGS=$(PKG_CONFIG_PATH= PKG_CONFIG_LIBDIR=${ORIVON_PKG_CONFIG_LIBDIR:?} pkg-config --static --cflags --libs wayland-client) ;;
  *) echo "linux or wasm" >&2; exit 64 ;;
esac
for src in "$HERE"/*.c; do
  name=$(basename "$src" .c)
  # shellcheck disable=SC2086
  $CC -O2 -Wall -Wno-unused-parameter -Wno-unused-function -Wno-unused-variable -I"$OUT" -I"$HERE" "$src" "$OUT/xdg-shell-protocol.c" "$OUT/primary-selection-protocol.c" -o "$OUT/$name$SUFFIX" $FLAGS
done
