#!/bin/bash
# Chocolate Doom 3.1.1 (GPL-2.0-or-later) with SDL 2, SDL_mixer and SDL_net. Its game data is Freedoom 0.13.0 (BSD-3-Clause).
PROGRAM=chocolate-doom
. "$(dirname "$0")/common.sh"
V=3.1.1 URL=https://codeload.github.com/chocolate-doom/chocolate-doom/tar.gz/refs/tags/chocolate-doom-3.1.1 SUM=1edcc41254bdc194beb0d33e267fae306556c4d24110a1d3d3f865717f25da23
fetched () { fetch $URL $SUM chocolate-doom-$V.tar.gz; }
linux () { fetched && build_tree choc-linux chocolate-doom-chocolate-doom-$V && cmake_linux choc-linux; }
wasm () {
  fetched && build_tree choc-wasm chocolate-doom-chocolate-doom-$V || return 1
  cmake_wasm choc-wasm "-DCMAKE_EXE_LINKER_FLAGS=-L$DEPS/lib -L$DEPS/lib/pulseaudio -L$STANDIN/lib" \
    "-DCMAKE_C_STANDARD_LIBRARIES=-lpulse-simple -lpulse -lpulsecommon-16.1 -lsndfile -lEGL -lGLESv2 -lwayland-client -lwayland-cursor -lwayland-egl -lxkbcommon -lffi -lm" &&
    put "$OUT/choc-wasm/build/src/chocolate-doom"
}
data () {
  deb_file http://archive.ubuntu.com/ubuntu/pool/universe/f/freedoom/freedoom_0.13.0-1_all.deb b7dd84233d088c2089f06764f2546ca68d663054799cc0df97ac1195eafa77ae || return 1
  mkdir -p "$DIST/share/games/doom"; cp "$DATA_TREE"/usr/share/games/doom/freedoom2.wad "$DIST/share/games/doom/"
}
test_linux () { data && picture 6 "$OUT/choc-linux" "./build/src/chocolate-doom -iwad '$DIST/share/games/doom/freedoom2.wad'"; }
test_host () { echo "chocolate-doom: it draws a window: tests/run/open.mjs runs it in a tab"; }
steps "$@"
