#!/bin/bash
# libX11 1.8.7: Xlib. Linux uses the system's.
NAME=libX11 V=1.8.7 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libx11/libx11_1.8.7.orig.tar.gz FILE=libx11_1.8.7.tar.gz
SUM=793ebebf569f12c864b77401798d38814b51790fce206e01a431e5feb982e20b
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm xorgproto xtrans libxcb && auto_wasm_build CC_FOR_BUILD=cc --disable-loadable-i18n --disable-loadable-xcursor --disable-specs --disable-devel-docs --without-xmlto --without-fop --enable-malloc0returnsnull; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
