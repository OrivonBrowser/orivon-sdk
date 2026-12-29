#!/bin/bash
# libmypaint 1.6.1, the brush engine of GIMP. ISC. Its source has no configure script: autogen.sh writes it here.
NAME=libmypaint V=1.6.1 URL=https://codeload.github.com/mypaint/libmypaint/tar.gz/refs/tags/v1.6.1 FILE=libmypaint-1.6.1.tar.gz
SUM=9d888a0f13deeba06f2d63949426f4a5e4656f451b9052e4d8f7fd372a6f274e
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)" && { [ -x "$(tree_of)/configure" ] || (cd "$(tree_of)" && ./autogen.sh > autogen.log 2>&1); }; }
OPTS="--disable-introspection --disable-gegl --disable-openmp --disable-gtk-doc"
linux () { need linux json-c && auto_linux_build $OPTS; }
# The names json-c is built with (libs/json-c.sh).
wasm () { need wasm json-c && auto_wasm_build $OPTS "CPPFLAGS='-Djson_object_equal=json_c_object_equal -Djson_object_get_type=json_c_object_get_type -Djson_object_iter_next=json_c_object_iter_next'"; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
