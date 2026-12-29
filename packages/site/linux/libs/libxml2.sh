#!/bin/bash
# libxml2 2.13.5, for at-spi2-core and librsvg. Its tests are run by the C library's recipe (programs/lang-glib/libxml2.sh); Linux uses
# the system's.
NAME=libxml2 V=2.13.5 URL=https://codeload.github.com/GNOME/libxml2/tar.gz/refs/tags/v2.13.5 FILE=libxml2-2.13.5.tar.gz
SUM=87d681718760ba42e749a61482d71b34d1d566843e9ade39a73fea92caf8293b
. "$(dirname "$0")/common.sh"
linux () { built linux; }
# Its meson build leaves libxml2 out of the include path its .pc file names.
wasm () {
  need wasm zlib && meson_wasm_build -Dpython=false -Dreadline=false -Dhistory=false -Dlzma=disabled -Dicu=disabled -Dhttp=true -Dmodules=disabled &&
    sed -i 's|^Cflags: -I${includedir} |Cflags: -I${includedir}/libxml2 |' "$DEPS/lib/pkgconfig/libxml-2.0.pc"
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
