#!/bin/bash
# build.sh linux|wasm: shot-compositor into $OUT/wayland/<side>/.
. "$(dirname "$0")/../../../libs/qt-common.sh"
here=$(cd "$(dirname "$0")" && pwd)
dir=$OUT/wayland/$1
xml=$(pkg-config --variable=pkgdatadir wayland-protocols)/stable/xdg-shell/xdg-shell.xml
mkdir -p "$dir"
wayland-scanner server-header "$xml" "$dir/xdg-shell-server-protocol.h"
wayland-scanner private-code "$xml" "$dir/xdg-shell-protocol.c"
cp "$here/shot-compositor.c" "$dir/"
own "$OUT/wayland"
if [ "$1" = linux ]; then
  sandbox "$dir" sh -c "cc -O2 -I. shot-compositor.c xdg-shell-protocol.c -o shot-compositor -lwayland-server"
else
  wasm_env_file
  in_wasm "$dir" "export WASIXCC_WASM_EXCEPTIONS=yes; wasixcc -O2 -I. -I'$DEPS/eh/include' shot-compositor.c xdg-shell-protocol.c -o shot-compositor -L'$DEPS/eh/lib' -lwayland-server -lffi"
fi
