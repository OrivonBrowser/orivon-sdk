#!/bin/bash
# Schism Tracker 20250415, a music player and tracker with a window of its own. GPL-2.0-or-later (built here as an application).
# No patch. SDL 2 with Wayland video and PulseAudio sound.
#   schismtracker.sh [fetch] [linux] [wasm]
# Out: <work>/fork/programs/schismtracker.wasm and schismtracker.files/ (a small module to play).
NAME=schismtracker V=20250415 URL=https://codeload.github.com/schismtracker/schismtracker/tar.gz/refs/tags/20250415 FILE=schismtracker-20250415.tar.gz
SUM=ba9b8e4381e9f3a3110ae7bb4e7794ac2399e88bb26a50c86a6f45beed57c5f3
. "$(dirname "$0")/../libs/common.sh"
# The program is taken from what is installed.
KEEP_PROGRAMS=yes
OPTS="--enable-sdl2-linking --with-sdl2 --without-sdl3 --without-sdl12 --without-flac"
# The release tag holds no configure: it is made here, in the sandbox.
fetch_step () {
  source_tree "$(tree_of)" || return 1
  [ -f "$(tree_of)/configure" ] && return 0
  local dir=$WORK/linux/$NAME-autoreconf
  fresh_dir "$dir"; cp -a "$(tree_of)/." "$dir/"; own "$dir"
  bash "$ROOT/libc/test.sh" --run "$dir" sh -c 'mkdir -p auto && autoreconf -i > autoreconf.log 2>&1' || { first_errors "$dir/autoreconf.log"; return 1; }
  cp -a "$dir/." "$(tree_of)/"
}
linux () { need linux utf8proc && auto_linux_build $OPTS; }
wasm () {
  need wasm utf8proc wayland xkbcommon || return 1
  [ -f "$DEPS/lib/pkgconfig/sdl2.pc" ] || { [ -f "$DEPS/lib/libpulse.a" ] || KIND=$KIND DEPS=$DEPS bash "$LIBS/pulse.sh" wasm
    WAYLAND_INCLUDE=$DEPS/include bash "$LIBS/../gpu/gl/build.sh" $KIND "$DEPS" && KIND=$KIND DEPS_DIR=$DEPS bash "$LIBS/sdl2.sh" wasm; } || return 1
  PKG_CONFIG_STATIC="pkg-config --static" \
    auto_wasm_build $OPTS 'PKG_CONFIG="pkg-config --static"' 'LIBS="-lEGL -lGLESv2 -lwayland-client -lwayland-cursor -lwayland-egl -lxkbcommon -lffi -lpulse-simple -lpulse -lpulsecommon-16.1 -lsndfile -lm"' || return 1
  mkdir -p "$PROG_OUT/programs" && cp "$(wdir)/stage/usr/bin/schismtracker" "$PROG_OUT/programs/schismtracker.wasm" && ship "$PROG_OUT/programs/schismtracker.wasm" && files
}
files () {
  local out=$PROG_OUT/programs/schismtracker.files
  rm -rf "$out"; mkdir -p "$out/usr/share/X11/xkb"; echo "the display gives the keymap" > "$out/usr/share/X11/xkb/README"
  python3 -I "$LIBS/../programs/schismtracker.files/tune.py" "$out/scale.mod"
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
