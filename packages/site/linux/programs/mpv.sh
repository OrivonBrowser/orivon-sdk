#!/bin/bash
# mpv 0.38.0 (0.39.0 asks Weston for an empty viewport and is refused), software decoding into a shared memory window (--vo=wlshm) or through OpenGL ES (--vo=gpu). GPL-2.0-or-later (built here as an application).
# One patch (libs/patches/mpv): the scalers' lookup textures. Without Lua (no on-screen controller). Sound goes to PulseAudio (libs/pulse.sh).
#   mpv.sh [fetch] [linux] [wasm]
NAME=mpv V=0.38.0 URL=https://codeload.github.com/mpv-player/mpv/tar.gz/refs/tags/v0.38.0 FILE=mpv-0.38.0.tar.gz
SUM=86d9ef40b6058732f67b46d0bbda24a074fae860b3eaae05bab3145041303066
. "$(dirname "$0")/../libs/common.sh"
# The program is taken from what is installed.
KEEP_PROGRAMS=yes
OPTS="-Dlua=disabled -Djavascript=disabled -Dlibarchive=disabled -Dx11=disabled -Ddrm=disabled -Dvaapi=disabled -Dvdpau=disabled -Dvulkan=disabled -Degl=enabled -Degl-wayland=enabled -Dgl=enabled -Dalsa=disabled -Dpulse=disabled -Dpipewire=disabled -Djack=disabled -Dsdl2=disabled -Dwayland=enabled -Dlcms2=disabled -Dlibbluray=disabled -Ddvdnav=disabled -Dcdda=disabled -Duchardet=disabled -Drubberband=disabled -Dzimg=disabled -Dmanpage-build=disabled -Dhtml-build=disabled -Dwerror=false"
DEPENDS="ffmpeg libass libplacebo wayland wayland-protocols xkbcommon"
# EGL and OpenGL ES are Mesa's on Linux and this repository's (gpu/gl) with the C library.
linux () { need linux $DEPENDS && meson_linux_build $OPTS; }
wasm () {
  need wasm $DEPENDS && need linux wayland wayland-protocols ffmpeg && WAYLAND_INCLUDE=$DEPS/include bash "$LIBS/../gpu/gl/build.sh" $KIND "$DEPS" && sound && meson_wasm_build $OPTS -Dpulse=enabled || return 1
  mkdir -p "$PROG_OUT/programs" && cp "$(wdir)/stage/usr/bin/mpv" "$PROG_OUT/programs/mpv.wasm" && ship "$PROG_OUT/programs/mpv.wasm" && files
}
sound () { [ -f "$DEPS/lib/pkgconfig/libpulse.pc" ] || KIND=$KIND DEPS=$DEPS bash "$LIBS/pulse.sh" wasm; }
# A clip made on Linux (CLIP_SECONDS long, 4 where unsaid), and the data folder libxkbcommon wants to find (as in foot.sh).
files () {
  local out=$PROG_OUT/programs/mpv.files secs=${CLIP_SECONDS:-4}
  rm -rf "$out"; mkdir -p "$out/usr/share/X11/xkb"; echo "the display gives the keymap" > "$out/usr/share/X11/xkb/README"
  "$LDEPS/bin/ffmpeg" -loglevel error -y -f lavfi -i testsrc2=size=640x360:rate=30:duration=$secs -f lavfi -i sine=beep_factor=4:duration=$secs \
    -c:v mpeg4 -b:v 500k -c:a aac -shortest "$out/clip.mp4"
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
