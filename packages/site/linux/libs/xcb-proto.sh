#!/bin/bash
# xcb-proto 1.16.0: XCB protocol descriptions. Linux uses the system's.
NAME=xcb-proto V=1.16.0 URL=http://archive.ubuntu.com/ubuntu/pool/universe/x/xcb-proto/xcb-proto_1.16.0.orig.tar.gz FILE=xcb-proto_1.16.0.tar.gz
SUM=d9c7f010b1105fc3858bf07b5169b2dd8e7493c6652b1fe45f3321d874f291d7
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { auto_wasm_build CC_FOR_BUILD=cc; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
