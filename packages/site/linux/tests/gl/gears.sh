#!/bin/bash
# gears.sh <out folder>: es2gears of mesa-demos 9.0.0 (its sources in $DEMOS) built for a tab (es2gears.wasm) and for
# this machine (es2gears.linux), over eglut-lite.c. $DEPS holds the libraries of libs/wayland.sh and gpu/gl/build.sh.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=${1:?out}; demos=${DEMOS:?}; deps=${DEPS:?}
mkdir -p "$out"
xml=/usr/share/wayland-protocols/stable/xdg-shell/xdg-shell.xml
wayland-scanner client-header "$xml" "$out/xdg-shell-client-protocol.h"
wayland-scanner private-code "$xml" "$out/xdg-shell-protocol.c"
src=("$demos/src/egl/opengles2/es2gears.c" "$demos/src/util/matrix.c" "$here/eglut-lite.c" "$out/xdg-shell-protocol.c")
inc=(-I"$out" -I"$demos/src/egl/eglut" -I"$demos/src/util")
gcc -O2 "${inc[@]}" "${src[@]}" -o "$out/es2gears.linux" -lEGL -lGLESv2 -lwayland-client -lwayland-egl -lm
export WASIXCC_WASM_EXCEPTIONS=no WASIXCC_PIC=no
wasixcc -O2 -D_GNU_SOURCE "${inc[@]}" -I"$deps/include" "${src[@]}" -L"$deps/lib" -lEGL -lGLESv2 -lwayland-egl -lwayland-client -lffi -lm -o "$out/es2gears.wasm"
