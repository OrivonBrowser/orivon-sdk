#!/bin/bash
# xcb-util-renderutil 0.3.9: XCB Render helpers. Linux uses the system's.
NAME=xcb-util-renderutil V=0.3.9 URL=http://archive.ubuntu.com/ubuntu/pool/main/x/xcb-util-renderutil/xcb-util-renderutil_0.3.9.orig.tar.bz2 FILE=xcb-util-renderutil_0.3.9.tar.bz2
SUM=c6e97e48fb1286d6394dddb1c1732f00227c70bd1bedb7d1acabefdd340bea5b
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libxcb && auto_wasm_build CC_FOR_BUILD=cc "PKG_CONFIG='pkg-config --static'"; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
