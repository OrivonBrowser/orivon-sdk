#!/bin/bash
# xcb-util-image 0.4.0: XCB images and shared memory. Linux uses the system's.
NAME=xcb-util-image V=0.4.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/x/xcb-util-image/xcb-util-image_0.4.0.orig.tar.bz2 FILE=xcb-util-image_0.4.0.tar.bz2
SUM=2db96a37d78831d643538dd1b595d7d712e04bdccf8896a5e18ce0f398ea2ffc
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm xcb-util && auto_wasm_build CC_FOR_BUILD=cc "PKG_CONFIG='pkg-config --static'"; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
