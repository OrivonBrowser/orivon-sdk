#!/bin/bash
# xcb-util-keysyms 0.4.0: XCB key symbols. Linux uses the system's.
NAME=xcb-util-keysyms V=0.4.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/x/xcb-util-keysyms/xcb-util-keysyms_0.4.0.orig.tar.bz2 FILE=xcb-util-keysyms_0.4.0.tar.bz2
SUM=0ef8490ff1dede52b7de533158547f8b454b241aa3e4dcca369507f66f216dd9
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libxcb && auto_wasm_build CC_FOR_BUILD=cc "PKG_CONFIG='pkg-config --static'"; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
