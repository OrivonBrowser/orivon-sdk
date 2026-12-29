#!/bin/bash
# Pango 1.56.3 over fontconfig, FreeType, HarfBuzz, FriBidi and Cairo. Its testsuite runs on both.
NAME=pango V=1.56.3 URL=http://archive.ubuntu.com/ubuntu/pool/main/p/pango1.0/pango1.0_1.56.3.orig.tar.xz FILE=pango-1.56.3.tar.xz
SUM=2606252bc25cd8d24e1b7f7e92c3a272b37acd6734347b73b47a482834ba2491
. "$(dirname "$0")/common.sh"
OPTS="-Dintrospection=disabled -Dfontconfig=enabled -Dfreetype=enabled -Dcairo=enabled -Dxft=disabled -Dlibthai=disabled -Dsysprof=disabled -Dman-pages=false -Ddocumentation=false -Dbuild-testsuite=${PANGO_TESTS:-true} -Dbuild-examples=false"
[ $ORIVON_TESTS = yes ] || OPTS="$OPTS -Dbuild-testsuite=false"
linux () { need linux glib harfbuzz fribidi cairo fontconfig && meson_linux_build $OPTS -Ddefault_library=static; }
wasm () { need wasm glib harfbuzz fribidi cairo fontconfig && need linux glib && meson_wasm_build $OPTS; }
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
