#!/bin/bash
# Chocolate Doom 3.1.1 with SDL 2, SDL_mixer and SDL_net, unpatched, for this machine and for a tab (KIND=fork). Its game data is
# Freedoom's. Built under $OUT; chocolate-doom.wasm is $OUT/choc-wasm/build/src/chocolate-doom.
. "$(dirname "$0")/../../../libs/sdl-common.sh"
V=3.1.1 URL=https://codeload.github.com/chocolate-doom/chocolate-doom/tar.gz/refs/tags/chocolate-doom-3.1.1 SUM=1edcc41254bdc194beb0d33e267fae306556c4d24110a1d3d3f865717f25da23
fetched () { fetch $URL $SUM chocolate-doom-$V.tar.gz; }
linux () { fetched && build_tree choc-linux chocolate-doom-chocolate-doom-$V && cmake_linux choc-linux -DCMAKE_PREFIX_PATH="${SDL_LINUX:-/usr}"; }
wasm () {
  fetched && build_tree choc-wasm chocolate-doom-chocolate-doom-$V || return 1
  cmake_wasm choc-wasm "-DCMAKE_EXE_LINKER_FLAGS=-L$DEPS/lib -L$DEPS/lib/pulseaudio -L$STANDIN/lib" \
    "-DCMAKE_C_STANDARD_LIBRARIES=-lpulse-simple -lpulse -lpulsecommon-16.1 -lsndfile -lEGL -lGLESv2 -lwayland-client -lwayland-cursor -lwayland-egl -lxkbcommon -lffi -lm"
}
test_linux () { echo "chocolate-doom: see tests/sdl/linux-window.sh"; }
test_host () { echo "chocolate-doom: see tests/sdl/decode.sh"; }
steps "$@"
