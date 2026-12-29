#!/bin/bash
# foot 1.16.2, a Wayland terminal. MIT. No patch: the options below only leave out what a page has no use for (utmp, man pages).
#   foot.sh [fetch] [linux] [wasm] [test-linux] [test-host]      KIND=fork
# Out: <work>/fork/programs/foot.wasm and foot.files/ (the files the site ships, seen at /), and <deps>/linux/bin/foot.
NAME=foot V=1.16.2 URL=http://archive.ubuntu.com/ubuntu/pool/universe/f/foot/foot_1.16.2.orig.tar.gz FILE=foot-1.16.2.tar.gz
SUM=7a83df6705e1d5ea4b2eaef667b0137cbabb178d713900882425e427b1587fb2
. "$(dirname "$0")/../libs/common.sh"
# The program is taken from what is installed.
KEEP_PROGRAMS=yes
OPTS="-Ddocs=disabled -Dterminfo=enabled -Dutmp-backend=none -Dthemes=false -Dwerror=false"
DEPENDS="tllist utf8proc fontconfig wayland wayland-protocols xkbcommon fcft"
# The systemd units would be installed outside the prefix.
linux () { need linux $DEPENDS && meson_linux_build $OPTS -Dsystemd-units-dir="$LDEPS/lib/systemd"; }
# The site ships a monospaced font: the host's one made font is proportional.
files () {
  local out=$PROG_OUT/programs/foot.files mono=/usr/share/fonts/truetype/dejavu
  rm -rf "$out"; mkdir -p "$out/etc/fonts" "$out/usr/share/fonts"
  # libxkbcommon gives no context where its data directory is missing, and then a program gets no keys. The keymap itself
  # comes from the display, so the folder only has to be there.
  mkdir -p "$out/usr/share/X11/xkb" && echo "the display gives the keymap" > "$out/usr/share/X11/xkb/README"
  cp "$mono/DejaVuSansMono.ttf" "$mono/DejaVuSansMono-Bold.ttf" "$out/usr/share/fonts/"
  cp "$LIBS/../programs/foot.files/fonts.conf" "$out/etc/fonts/fonts.conf"
  # Without a cache fontconfig reads every font at each start, some 450 ms.
  bash "$LIBS/fc-cache.sh" "$out/usr/share/fonts" "$out/var/cache/fontconfig" || return 1
  [ ! -d "$DEPS/share/terminfo" ] || cp -a "$DEPS/share/terminfo" "$out/usr/share/"
  # FOOT_WINDOWS: foot and footclient on the path, for `foot --server` and several windows of one program from its shell.
  [ -z "${FOOT_WINDOWS:-}" ] || { mkdir -p "$out/usr/bin" && cp "$(wdir)/stage/usr/bin/foot" "$(wdir)/stage/usr/bin/footclient" "$out/usr/bin/"; }
  # VIM_WASM: a vim built by the C library's recipe (programs/term/vim.sh), for a shell that edits files.
  [ -z "${VIM_WASM:-}" ] || { mkdir -p "$out/usr/bin" && cp "$VIM_WASM" "$out/usr/bin/vim"; }
}
wasm () {
  need wasm $DEPENDS pixman freetype harfbuzz && need linux wayland wayland-protocols && meson_wasm_build $OPTS -Dsystemd-units-dir=/usr/lib/systemd || return 1
  mkdir -p "$PROG_OUT/programs" && cp "$(wdir)/stage/usr/bin/foot" "$PROG_OUT/programs/foot.wasm" && ship "$PROG_OUT/programs/foot.wasm" && files
}
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
