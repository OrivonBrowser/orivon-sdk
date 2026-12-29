#!/bin/bash
# GNU FriBidi 1.0.16. Its tests run on both.
NAME=fribidi V=1.0.16 URL=http://archive.ubuntu.com/ubuntu/pool/main/f/fribidi/fribidi_1.0.16.orig.tar.xz FILE=fribidi-1.0.16.tar.xz
SUM=1b1cde5b235d40479e91be2f0e88a309e3214c8ab470ec8a2744d82a5a9ea05c
. "$(dirname "$0")/common.sh"
OPTS="-Ddocs=false -Dtests=true"
[ $ORIVON_TESTS = yes ] || OPTS="$OPTS -Dtests=false"
linux () { meson_linux_build $OPTS -Ddefault_library=static; }
wasm () { meson_wasm_build $OPTS -Dbin=false; }
test_linux () { meson_tests linux; }
test_host () { wrap_programs "$(wdir)"/build/bin/*; meson_tests wasm; }
run_recipe "$@"
