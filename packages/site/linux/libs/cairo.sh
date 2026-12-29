#!/bin/bash
# Cairo 1.18.0, image surfaces with FreeType, fontconfig, GLib (cairo-gobject) and PNG. Its suite of reference pictures runs in the
# C library's recipe (programs/lang-glib/cairo.sh).
NAME=cairo V=1.18.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/c/cairo/cairo_1.18.0.orig.tar.xz FILE=cairo-1.18.0.tar.xz
SUM=243a0736b978a33dee29f9cca7521733b78a65b5418206fef7bd1c3d4cf10b64
. "$(dirname "$0")/common.sh"
OPTS="-Dxlib=disabled -Dxcb=disabled -Dfontconfig=enabled -Dfreetype=enabled -Dpng=enabled -Dzlib=enabled -Dglib=enabled -Dspectre=disabled -Dsymbol-lookup=disabled -Dtee=enabled -Dtests=disabled"
linux () { need linux fontconfig glib && meson_linux_build $OPTS -Ddefault_library=static; }
wasm () { need wasm zlib libpng freetype pixman fontconfig glib && need linux glib && meson_wasm_build $OPTS; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
