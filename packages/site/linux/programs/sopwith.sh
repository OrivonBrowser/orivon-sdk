#!/bin/bash
# SDL Sopwith 2.7.0 (GPL-2.0-or-later) with SDL 2: a game taken as it is, to see what one nobody prepared meets. It carries its
# levels in its program, so there is no data.
PROGRAM=sopwith
. "$(dirname "$0")/common.sh"
V=2.7.0 URL=https://codeload.github.com/fragglet/sdl-sopwith/tar.gz/refs/tags/sdl-sopwith-2.7.0 SUM=48e90f1c837fbe8c91f639500c70c69493cb6ec22f7e769b2e27d252c167033e
fetched () { fetch $URL $SUM sopwith-$V.tar.gz; }
tree () { fetched && build_tree "$1" sdl-sopwith-sdl-sopwith-$V && sandbox "$OUT/$1" sh -c "cd src && autoreconf -i > ../autoreconf.log 2>&1"; }
linux () { tree sopwith-linux && sandbox "$OUT/sopwith-linux" sh -c "cd src && ./configure > ../configure.log 2>&1 && make -j$JOBS > ../make.log 2>&1" || first_errors "$OUT/sopwith-linux/make.log" "$OUT/sopwith-linux/configure.log"; }
wasm () {
  tree sopwith-wasm || return 1
  local dir=$OUT/sopwith-wasm libs="-lSDL2 -lpulse-simple -lpulse -lpulsecommon-16.1 -lsndfile -lEGL -lGLESv2 -lwayland-client -lwayland-cursor -lwayland-egl -lxkbcommon -lffi -lm"
  wasm_setup
  in_wasm "$dir" "cd src && SDL_CFLAGS='-I$DEPS/include/SDL2' SDL_LIBS='-L$DEPS/lib -L$DEPS/lib/pulseaudio $libs' ./configure --host=wasm32-unknown-linux-musl > ../configure.log 2>&1 &&
    WASIXCC_RUN_WASM_OPT=yes make -j$JOBS > ../make.log 2>&1" || { first_errors "$dir/make.log" "$dir/configure.log"; return 1; }
  put "$dir/src/src/sopwith"
}
data () { mkdir -p "$DIST/share"; }
test_linux () { picture 6 "$OUT/sopwith-linux/src" "./src/sopwith"; }
test_host () { echo "sopwith: it draws a window: tests/run/open.mjs runs it in a tab"; }
steps "$@"
