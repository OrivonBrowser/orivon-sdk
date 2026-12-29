#!/bin/bash
# desktop.sh: desktop.c against Mesa here and against libGL in a tab, compared. As run.sh, and $DEPS as libs/gl4es.sh
# left it, with GL4ES naming that recipe's build folder.
set -eu
here=$(cd "$(dirname "$0")" && pwd); gpu=$here/../../gpu; out=${OUT:-$(mktemp -d)}; deps=${DEPS:?}; gl4es=${GL4ES:?}
export WASIXCC_WASM_EXCEPTIONS=no WASIXCC_PIC=no
gcc -O1 "$here/desktop.c" -o "$out/desktop.linux" -lGL -lEGL -lm
# The same libGL, its ring handed to the harness instead of a socket.
ORIVON_DESKTOP=$gl4es/build ORIVON_GL4ES=$gl4es/src ORIVON_RING_LINK=$here/link.c WAYLAND_INCLUDE=${WAYLAND_INCLUDE:-$deps/include} bash "$gpu/gl/build.sh" fork "$out/prefix"
wasixcc -c -O2 -I"$out/prefix/include" -I"$gpu/gl/include" -I"$gpu/gl" -I"$gpu" "$here/nowayland.c" -o "$out/nowayland.o"
wasixcc -O1 -I"$out/prefix/include" "$here/desktop.c" "$out/nowayland.o" -L"$out/prefix/lib" -lGL -lm -o "$out/desktop.wasm"
chmod -R a+rX "$out"; [ "$(id -u)" != 0 ] || chown -R orv "$out"
(cd "${C_LIBRARY:?}" && timeout -k 5 100 bash libc/test.sh --run "$out" env EGL_PLATFORM=surfaceless ./desktop.linux) > "$out/desktop-linux.txt"
timeout -k 5 200 node "$here/run.mjs" "$out/desktop.wasm" > "$out/desktop-tab.txt" || true
node "$here/compare.mjs" "$out/desktop-linux.txt" "$out/desktop-tab.txt"
