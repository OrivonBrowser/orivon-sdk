#!/bin/bash
# The snake game of SDL 3's own examples (Zlib), as released: an SDL 3 program with the callbacks of SDL 3, a joystick's hat and
# the keyboard. It needs libs/sdl3.sh.
PROGRAM=sdl3-snake
. "$(dirname "$0")/common.sh"
V=3.2.24 URL=https://codeload.github.com/libsdl-org/SDL/tar.gz/refs/tags/release-3.2.24 SUM=66c374ee7f786abcd8592d18fc5b18b1e3f1c67e923867eee5f9c503cb253afd
SOURCE=examples/demo/01-snake/snake.c
fetched () { fetch $URL $SUM sdl3-$V.tar.gz; }
linux () {
  fetched && build_tree snake-linux SDL-release-$V || return 1
  sandbox "$OUT/snake-linux" sh -c "cc -O2 src/$SOURCE \$(PKG_CONFIG_PATH=$LDEPS/lib/pkgconfig pkg-config --cflags --libs --static sdl3) -o snake > make.log 2>&1" || first_errors "$OUT/snake-linux/make.log"
}
wasm () {
  fetched && build_tree snake-wasm SDL-release-$V || return 1
  local dir=$OUT/snake-wasm
  wasm_setup
  in_wasm "$dir" "WASIXCC_RUN_WASM_OPT=yes wasixcc -O2 src/$SOURCE -I$DEPS/include -L$DEPS/lib -L$DEPS/lib/pulseaudio -lSDL3 -lpulse-simple -lpulse -lpulsecommon-16.1 -lsndfile -lEGL -lGLESv2 -lwayland-client -lwayland-cursor -lwayland-egl -lxkbcommon -lffi -lm -o snake > make.log 2>&1" ||
    { first_errors "$dir/make.log"; return 1; }
  put "$dir/snake"
}
data () { mkdir -p "$DIST/share"; }
test_linux () { picture 6 "$OUT/snake-linux" "./snake"; }
test_host () { echo "sdl3-snake: it draws a window: tests/run/open.mjs runs it in a tab"; }
steps "$@"
