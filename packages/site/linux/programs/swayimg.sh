#!/bin/bash
# swayimg 3.8, a picture viewer for Wayland that draws into shared memory. MIT. No patch; the formats are PNG and JPEG.
#   swayimg.sh [fetch] [linux] [wasm]
# Out: <work>/fork/programs/swayimg.wasm and swayimg.files/ (two pictures and what the site ships).
NAME=swayimg V=3.8 URL=https://codeload.github.com/artemsen/swayimg/tar.gz/refs/tags/v3.8 FILE=swayimg-3.8.tar.gz
SUM=b50b4ea3bac96e6262a9d75439e55d7137752d10091840745021842fa73c2d84
. "$(dirname "$0")/../libs/common.sh"
# The program is taken from what is installed.
KEEP_PROGRAMS=yes
OPTS="-Dexr=disabled -Dgif=disabled -Dheif=disabled -Davif=disabled -Djxl=disabled -Dsvg=disabled -Dtiff=disabled -Dsixel=disabled -Dwebp=disabled -Dexif=disabled -Dpng=enabled -Djpeg=enabled -Dbash=disabled -Dzsh=disabled -Dman=false -Ddesktop=false -Dtests=disabled -Dversion=3.8"
DEPENDS="json-c fontconfig wayland wayland-protocols xkbcommon libpng libjpeg-turbo"
linux () { need linux $DEPENDS && meson_linux_build $OPTS; }
wasm () {
  need wasm $DEPENDS freetype && need linux wayland wayland-protocols && meson_wasm_build $OPTS || return 1
  mkdir -p "$PROG_OUT/programs" && cp "$(wdir)/stage/usr/bin/swayimg" "$PROG_OUT/programs/swayimg.wasm" && ship "$PROG_OUT/programs/swayimg.wasm" && files
}
# The pictures are drawn by this computer's ffmpeg (libs/ffmpeg.sh); the font and the XKB folder are as in foot.sh.
files () {
  local out=$PROG_OUT/programs/swayimg.files mono=/usr/share/fonts/truetype/dejavu
  rm -rf "$out"; mkdir -p "$out/usr/share/fonts" "$out/etc/fonts" "$out/usr/share/X11/xkb" "$out/pictures"
  echo "the display gives the keymap" > "$out/usr/share/X11/xkb/README"
  cp "$mono/DejaVuSansMono.ttf" "$out/usr/share/fonts/"
  cp "$LIBS/../programs/foot.files/fonts.conf" "$out/etc/fonts/fonts.conf"
  bash "$LIBS/fc-cache.sh" "$out/usr/share/fonts" "$out/var/cache/fontconfig" || return 1
  "$LDEPS/bin/ffmpeg" -loglevel error -y -f lavfi -i testsrc2=size=640x480 -frames:v 1 "$out/pictures/a.png" &&
    "$LDEPS/bin/ffmpeg" -loglevel error -y -f lavfi -i smptebars=size=800x600 -frames:v 1 "$out/pictures/b.jpg"
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
