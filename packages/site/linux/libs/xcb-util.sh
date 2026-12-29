#!/bin/bash
# xcb-util 0.4.0: XCB utility functions. Linux uses the system's.
NAME=xcb-util V=0.4.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/x/xcb-util/xcb-util_0.4.0.orig.tar.gz FILE=xcb-util_0.4.0.tar.gz
SUM=0ed0934e2ef4ddff53fcc70fc64fb16fe766cd41ee00330312e20a985fd927a7
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libxcb && auto_wasm_build CC_FOR_BUILD=cc "PKG_CONFIG='pkg-config --static'"; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
