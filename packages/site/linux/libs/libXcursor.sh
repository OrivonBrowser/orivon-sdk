#!/bin/bash
# libXcursor 1.2.1: themed cursors. Linux uses the system's.
NAME=libXcursor V=1.2.1 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxcursor/libxcursor_1.2.1.orig.tar.gz FILE=libxcursor_1.2.1.tar.gz
SUM=77f96b9ad0a3c422cfa826afabaf1e02b9bfbfc8908c5fa1a45094faad074b98
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libXrender libXfixes && auto_wasm_build CC_FOR_BUILD=cc; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
