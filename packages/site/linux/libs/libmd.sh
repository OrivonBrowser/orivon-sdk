#!/bin/bash
# libmd 1.1.0: message digests. Linux uses the system's.
NAME=libmd V=1.1.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/libm/libmd/libmd_1.1.0.orig.tar.xz FILE=libmd_1.1.0.tar.xz
SUM=1bd6aa42275313af3141c7cf2e5b964e8b1fd488025caf2f971f43b00776b332
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { auto_wasm_build CC_FOR_BUILD=cc; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
