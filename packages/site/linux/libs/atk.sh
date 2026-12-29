#!/bin/bash
# at-spi2-core 2.52.0: ATK, the AT-SPI client library and the ATK bridge, static. The bus launcher needs a session bus at run time.
NAME=atk V=2.52.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/a/at-spi2-core/at-spi2-core_2.52.0.orig.tar.xz FILE=at-spi2-core-2.52.0.tar.xz
SUM=0ac3fc8320c8d01fa147c272ba7fa03806389c6b03d3c406d0823e30e35ff5ab
. "$(dirname "$0")/common.sh"
OPTS="-Dintrospection=disabled -Dx11=disabled -Ddocs=false -Duse_systemd=false -Dgtk2_atk_adaptor=false -Ddefault_bus=dbus-daemon"
linux () { need linux glib && meson_linux_build $OPTS -Ddefault_library=static; }
wasm () { need wasm glib dbus libxml2 && need linux glib && meson_wasm_build $OPTS; }
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
