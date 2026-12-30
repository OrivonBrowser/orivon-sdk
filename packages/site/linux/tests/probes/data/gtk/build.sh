#!/bin/bash
# build.sh linux|wasm <out>: the GTK 3 clipboard probe. wasm wants the kit's variables (orivon-sdk linux env).
set -eu
KIND=${1:?linux or wasm}; OUT=${2:?a folder}; HERE=$(cd "$(dirname "$0")" && pwd); mkdir -p "$OUT"
case $KIND in
  linux) CC=cc; SUFFIX=; FLAGS=$(pkg-config --cflags --libs gtk+-3.0) ;;
  wasm) CC=orivon-cc; SUFFIX=.wasm; FLAGS=$(PKG_CONFIG_PATH= PKG_CONFIG_LIBDIR=${ORIVON_PKG_CONFIG_LIBDIR:?} pkg-config --static --cflags --libs gtk+-3.0) ;;
  *) echo "linux or wasm" >&2; exit 64 ;;
esac
# shellcheck disable=SC2086
$CC -O2 -Wno-deprecated-declarations "$HERE/gtkclip.c" -o "$OUT/gtkclip$SUFFIX" $FLAGS
