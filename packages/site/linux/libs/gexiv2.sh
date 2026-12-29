#!/bin/bash
# gexiv2 0.14.3, the GObject face of Exiv2. GPL-2.0-or-later.
NAME=gexiv2 V=0.14.3 URL=https://codeload.github.com/GNOME/gexiv2/tar.gz/refs/tags/gexiv2-0.14.3 FILE=gexiv2-0.14.3.tar.gz
SUM=5a7ea82effa9c812ac1518a1b4a22a15035d721b0b30cd4b8303228fd5b38e3c
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
OPTS="-Dintrospection=false -Dvapi=false -Dtools=false -Dpython3=false -Dtests=false"
linux () { need linux exiv2 && meson_linux_build $OPTS -Ddefault_library=static; }
# As exiv2: a throw ends the program.
wasm () { need wasm glib exiv2 && meson_wasm_build $OPTS "'-Dcpp_args=-fcxx-exceptions -fignore-exceptions'"; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
