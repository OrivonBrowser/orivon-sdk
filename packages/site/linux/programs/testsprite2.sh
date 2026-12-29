#!/bin/bash
# testsprite2 of SDL 2.32 (Zlib): SDL's own moving sprites, built against the SDL of libs/sdl2.sh. KIND=fork.
#   testsprite2.sh fetch linux wasm data
PROGRAM=testsprite2
. "$(dirname "$0")/common.sh"
V=2.32.8 URL=https://codeload.github.com/libsdl-org/SDL/tar.gz/refs/tags/release-2.32.8 SUM=dd35e05644ae527848d02433bec24dd0ea65db59faecf1a0e5d1880c533dac2c
SOURCES="src/test/testsprite2.c src/test/testutils.c"
fetched () { fetch $URL $SUM sdl2-$V.tar.gz; }
linux () {
  fetched && build_tree testsprite2-linux SDL-release-$V || return 1
  sandbox "$OUT/testsprite2-linux" sh -c "gcc -O2 $SOURCES \$(sdl2-config --cflags --libs) -lSDL2_test -o testsprite2 > make.log 2>&1" || first_errors "$OUT/testsprite2-linux/make.log"
}
wasm () {
  fetched && build_tree testsprite2-wasm SDL-release-$V || return 1
  local dir=$OUT/testsprite2-wasm; wasm_setup
  in_wasm "$dir" "WASIXCC_RUN_WASM_OPT=yes wasixcc -O2 $SOURCES \$(pkg-config --static --cflags sdl2) -lSDL2_test \$(pkg-config --static --libs sdl2) -lwayland-cursor -lwayland-egl -lxkbcommon -lwayland-client -lffi -lm -o testsprite2 > make.log 2>&1" &&
    put "$dir/testsprite2" || first_errors "$dir/make.log"
}
data () { fetched && mkdir -p "$DIST/share" && cp "$OUT/src/SDL-release-$V/test/icon.bmp" "$DIST/share/"; }
test_linux () { :; }
test_host () { :; }
steps "$@"
