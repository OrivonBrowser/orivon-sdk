#!/bin/bash
# ScummVM 2.8.1 (GPL-3.0-or-later) with the engines of Sky, Queen and the SCUMM games, software renderer, SDL 2. Its game data is
# Beneath a Steel Sky (freeware, its own licence in the package). No patch: the host name picks ScummVM's generic 32-bit build.
PROGRAM=scummvm
. "$(dirname "$0")/common.sh"
V=2.8.1 URL=https://codeload.github.com/scummvm/scummvm/tar.gz/refs/tags/v2.8.1 SUM=e3634e007c5e67d58dafee527d7e2c86b1f88a4cdd958a631659517c387bc3e7
OPTS="--disable-all-engines --enable-engine=sky,queen,scumm --enable-release --enable-optimizations --disable-mt32emu --disable-cloud \
  --disable-fluidsynth --disable-libcurl --disable-sdlnet --disable-alsa --disable-opengl-game --disable-opengl-game-classic \
  --disable-opengl-game-shaders --disable-taskbar --disable-enet --disable-mad --disable-a52 --disable-faad --disable-theoradec --disable-freetype2"
fetched () { fetch $URL $SUM scummvm-$V.tar.gz; }
linux () {
  fetched && build_tree scummvm-linux scummvm-$V || return 1
  local dir=$OUT/scummvm-linux
  sandbox "$dir" sh -c "cd src && ./configure $OPTS > ../configure.log 2>&1 && make -j$JOBS > ../make.log 2>&1" || first_errors "$dir/make.log" "$dir/configure.log"
}
wasm () {
  fetched && build_tree scummvm-wasm scummvm-$V || return 1
  local dir=$OUT/scummvm-wasm libs
  wasm_setup
  libs="-lpulse-simple -lpulse -lpulsecommon-16.1 -lsndfile -lEGL -lGLESv2 -lwayland-client -lwayland-cursor -lwayland-egl -lxkbcommon -lffi -lm"
  in_wasm "$dir" "cd src && LDFLAGS='-L$DEPS/lib -L$DEPS/lib/pulseaudio' LIBS='$libs' ./configure --host=riscv32-linux-gnu --prefix=/usr \
      --with-sdl-prefix=$DEPS/bin --with-png-prefix=$DEPS --with-jpeg-prefix=$DEPS --with-zlib-prefix=$DEPS $OPTS > ../configure.log 2>&1 &&
    WASIXCC_RUN_WASM_OPT=yes make -j$JOBS > ../make.log 2>&1 && make DESTDIR='$dir/stage' install > ../install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"; return 1; }
  put "$dir/src/scummvm"
  mkdir -p "$DIST/share"; cp -a "$dir/stage/usr/share/." "$DIST/share/"
}
data () {
  deb_file http://archive.ubuntu.com/ubuntu/pool/universe/b/beneath-a-steel-sky/beneath-a-steel-sky_0.0372-8_all.deb 4e8a78487688411e918e2cd6a7699492b361397375de302b206e1e15000330de || return 1
  mkdir -p "$DIST/share/scummvm"; cp -a "$DATA_TREE/usr/share/scummvm/beneath-a-steel-sky" "$DIST/share/scummvm/"
}
test_linux () { data && picture 8 "$OUT/scummvm-linux" "./src/scummvm --themepath=$OUT/scummvm-linux/src/gui/themes"; }
test_host () { echo "scummvm: it draws a window: tests/run/open.mjs runs it in a tab"; }
steps "$@"
