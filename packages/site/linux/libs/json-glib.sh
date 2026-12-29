#!/bin/bash
# json-glib 1.10.6, for GEGL and GIMP. LGPL-2.1-or-later.
NAME=json-glib V=1.10.6 URL=https://codeload.github.com/GNOME/json-glib/tar.gz/refs/tags/1.10.6 FILE=json-glib-1.10.6.tar.gz
SUM=d23cbd4094a32cc05cf22cd87a83da1f799e182e286133b49fde3c9241a32006
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
OPTS="-Dintrospection=disabled -Dtests=true -Dman=false -Dinstalled_tests=false -Ddocumentation=disabled -Dnls=disabled"
linux () { meson_linux_build $OPTS -Ddefault_library=static; }
wasm () { need wasm glib && meson_wasm_build $OPTS; }
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
