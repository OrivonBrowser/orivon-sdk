#!/bin/bash
# libXt 1.2.1: the X toolkit intrinsics. Linux uses the system's.
NAME=libXt V=1.2.1 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxt/libxt_1.2.1.orig.tar.gz FILE=libxt_1.2.1.tar.gz
SUM=6da1bfa9dd0ed87430a5ce95b129485086394df308998ebe34d98e378e3dfb33
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libX11 libSM && auto_wasm_build CC_FOR_BUILD=cc --disable-specs --enable-malloc0returnsnull; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
