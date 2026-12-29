#!/bin/bash
# libadwaita 1.5.0, for GTK 4 programs of GNOME. LGPL-2.1-or-later. libs/patches/libadwaita leaves AppStream out.
NAME=libadwaita V=1.5.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/liba/libadwaita-1/libadwaita-1_1.5.0.orig.tar.xz
SUM=92d887c51c164ddd4b445db64edf13fa3a198cd15202006988e9aac9613e1f41
. "$(dirname "$0")/common.sh"
OPTS="-Dintrospection=disabled -Dvapi=false -Dexamples=false -Dgtk_doc=false"
linux () { meson_linux_build $OPTS; }
# Its resources register themselves from a constructor in a member no program names: the link is asked to take them.
wasm () {
  need wasm gtk4 fribidi && meson_wasm_build $OPTS -Dtests=false &&
    sed -i 's| -ladwaita-1| -Wl,-u,adw_get_resource,-u,adw_stylesheet_get_resource -ladwaita-1|' "$DEPS/lib/pkgconfig/libadwaita-1.pc"
}
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
