#!/bin/bash
# xcb-util-wm 0.4.1: XCB ICCCM and EWMH. Linux uses the system's.
NAME=xcb-util-wm V=0.4.1 URL=http://archive.ubuntu.com/ubuntu/pool/main/x/xcb-util-wm/xcb-util-wm_0.4.1.orig.tar.gz FILE=xcb-util-wm_0.4.1.tar.gz
SUM=038b39c4bdc04a792d62d163ba7908f4bb3373057208c07110be73c1b04b8334
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libxcb && auto_wasm_build CC_FOR_BUILD=cc "PKG_CONFIG='pkg-config --static'"; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
