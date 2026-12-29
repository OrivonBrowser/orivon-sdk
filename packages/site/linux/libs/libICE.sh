#!/bin/bash
# libICE 1.0.10: inter-client exchange. Linux uses the system's.
NAME=libICE V=1.0.10 URL=http://archive.ubuntu.com/ubuntu/pool/main/libi/libice/libice_1.0.10.orig.tar.gz FILE=libice_1.0.10.tar.gz
SUM=1116bc64c772fd127a0d0c0ffa2833479905e3d3d8197740b3abd5f292f22d2d
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm xorgproto xtrans && auto_wasm_build CC_FOR_BUILD=cc --disable-docs --disable-specs; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
