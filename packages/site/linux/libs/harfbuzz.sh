#!/bin/bash
# HarfBuzz 10.2.0 with FreeType, GLib and GObject. Its tests run on both.
NAME=harfbuzz V=10.2.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/h/harfbuzz/harfbuzz_10.2.0.orig.tar.xz FILE=harfbuzz-10.2.0.tar.xz
SUM=620e3468faec2ea8685d32c46a58469b850ef63040b3565cde05959825b48227
. "$(dirname "$0")/common.sh"
# GLib needs fork(), which the eh build does not have: there HarfBuzz is built without it.
if [ $KIND = fork ]; then GLIB="-Dglib=enabled -Dgobject=enabled" DEP=glib; else GLIB="-Dglib=disabled -Dgobject=disabled" DEP=; fi
OPTS="-Dtests=enabled $GLIB -Dfreetype=enabled -Dcairo=disabled -Dchafa=disabled -Dicu=disabled -Ddocs=disabled -Dintrospection=disabled -Dutilities=enabled"
[ $ORIVON_TESTS = yes ] || OPTS="$OPTS -Dtests=disabled -Dutilities=disabled"
linux () { need linux glib && meson_linux_build ${OPTS/=disabled -Dgobject=disabled/=enabled -Dgobject=enabled} -Ddefault_library=static; }
wasm () { need wasm $DEP freetype && need linux glib && meson_wasm_build $OPTS; }
test_linux () { meson_tests linux; }
test_host () { wrap_programs "$(wdir)"/build/util/* "$(wdir)"/build/test/fuzzing/*; meson_tests wasm; }
run_recipe "$@"
