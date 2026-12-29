#!/bin/bash
# libxcb 1.15: the X protocol C binding. Linux uses the system's.
NAME=libxcb V=1.15 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxcb/libxcb_1.15.orig.tar.gz FILE=libxcb_1.15.tar.gz
SUM=1cb65df8543a69ec0555ac696123ee386321dfac1964a3da39976c9a05ad724d
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm xcb-proto libXau libXdmcp && auto_wasm_build CC_FOR_BUILD=cc --disable-devel-docs; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
