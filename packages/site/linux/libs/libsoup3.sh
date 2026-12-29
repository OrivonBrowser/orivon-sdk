#!/bin/bash
# libsoup 3.4.4 and its tests. Its TLS is GLib's, linked in by glib-networking.sh: whoever links libsoup gets it.
NAME=libsoup3 V=3.4.4 URL=http://archive.ubuntu.com/ubuntu/pool/main/libs/libsoup3/libsoup3_3.4.4.orig.tar.xz
SUM=291c67725f36ed90ea43efff25064b69c5a2d1981488477c05c481a3b4b0c5aa
. "$(dirname "$0")/common.sh"
OPTS="-Dgssapi=disabled -Dbrotli=disabled -Dintrospection=disabled -Dvapi=disabled -Ddocs=disabled -Dautobahn=disabled -Dsysprof=disabled -Dntlm=disabled -Dtls_check=false -Dpkcs11_tests=disabled"
linux () { meson_linux_build $OPTS; }
wasm () {
  need wasm glib zlib sqlite nghttp2 libpsl glib-networking && meson_wasm_build $OPTS -Dtests=false &&
    sed -i 's/^Requires: /Requires: gioopenssl, /' "$DEPS/lib/pkgconfig/libsoup-3.0.pc"
}
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
