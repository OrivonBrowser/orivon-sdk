#!/bin/bash
# libxkbfile 1.1.0: XKB files. Linux uses the system's.
NAME=libxkbfile V=1.1.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxkbfile/libxkbfile_1.1.0.orig.tar.gz FILE=libxkbfile_1.1.0.tar.gz
SUM=2a92adda3992aa7cbad758ef0b8dfeaedebb49338b772c64ddf369d78c1c51d3
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libX11 && auto_wasm_build CC_FOR_BUILD=cc; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
