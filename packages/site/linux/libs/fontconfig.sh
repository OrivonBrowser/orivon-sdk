#!/bin/bash
# fontconfig 2.15.0: reads /etc/fonts and the fonts under /usr/share/fonts, cache in /var/cache/fontconfig. Its tests run on both.
NAME=fontconfig V=2.15.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/f/fontconfig/fontconfig_2.15.0.orig.tar.xz FILE=fontconfig-2.15.0.tar.xz
SUM=63a0658d0e06e0fa886106452b58ef04f21f58202ea02a94c39de0d3335d7c0e
. "$(dirname "$0")/common.sh"
OPTS="-Ddoc=disabled -Dnls=disabled -Dtools=enabled -Dcache-build=disabled -Dtests=enabled"
linux () { meson_linux_build $OPTS -Ddefault_library=static; }
# The links of conf.d name paths of the guest, which the page's files cannot carry: each becomes the file it names.
wasm () {
  need wasm freetype expat && meson_wasm_build $OPTS || return 1
  local l; for l in "$DEPS"/etc/fonts/conf.d/*.conf; do
    [ -L "$l" ] && cp --remove-destination "$DEPS/share/fontconfig/conf.avail/${l##*/}" "$l"
  done; true
}
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
