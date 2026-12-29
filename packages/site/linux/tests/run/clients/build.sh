#!/bin/bash
# build.sh linux|wasm <folder>: the test clients, for this computer or with our C library. wasm needs the library's
# libwayland-client in $DEPS (a prefix with lib/pkgconfig) built for fork(), and the environment of the C library.
set -eu
KIND=${1:?linux or wasm}; OUT=${2:?a folder}; HERE=$(cd "$(dirname "$0")" && pwd); mkdir -p "$OUT"
XML=$(pkg-config --variable=pkgdatadir wayland-protocols 2>/dev/null || echo /usr/share/wayland-protocols)/stable/xdg-shell/xdg-shell.xml
wayland-scanner client-header "$XML" "$OUT/xdg-shell-client-protocol.h"
wayland-scanner private-code "$XML" "$OUT/xdg-shell-protocol.c"
case $KIND in
  linux) CC=cc; FLAGS=$(pkg-config --cflags --libs wayland-client) ; SUFFIX= ;;
  wasm) : "${DEPS:?the prefix with libwayland}" "${BW_ROOT:?source the env of the C library first}"; CC=wasixcc; SUFFIX=.wasm
    export WASIXCC_PIC=no WASIXCC_WASM_EXCEPTIONS=no WASIXCC_RUN_WASM_OPT=yes
    FLAGS=$(PKG_CONFIG_PATH= PKG_CONFIG_LIBDIR=$DEPS/lib/pkgconfig:$BW_ROOT/build/sysroots/sysroot/lib/wasm32-wasi/pkgconfig pkg-config --static --cflags --libs wayland-client) ;;
  *) echo "linux or wasm" >&2; exit 64 ;;
esac
for name in shm input popup anim clip peer; do
  # shellcheck disable=SC2086
  $CC -O2 -Wall -Wno-unused-parameter -Wno-unused-function -I"$OUT" -I"$HERE" "$HERE/$name.c" "$OUT/xdg-shell-protocol.c" -o "$OUT/$name$SUFFIX" $FLAGS
done
echo "built shm input popup anim clip peer in $OUT"
