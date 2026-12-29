#!/bin/bash
# xcb-util-cursor 0.1.4: XCB themed cursors. Linux uses the system's.
NAME=xcb-util-cursor V=0.1.4 URL=http://archive.ubuntu.com/ubuntu/pool/universe/x/xcb-util-cursor/xcb-util-cursor_0.1.4.orig.tar.gz FILE=xcb-util-cursor_0.1.4.tar.gz
SUM=cc8608ebb695742b6cf84712be29b2b66aa5f6768039528794fca0fa283022bf
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm xcb-util-image xcb-util-renderutil && auto_wasm_build CC_FOR_BUILD=cc "PKG_CONFIG='pkg-config --static'"; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
