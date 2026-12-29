#!/bin/bash
# libXau 1.0.9: X authority files. Linux uses the system's.
NAME=libXau V=1.0.9 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxau/libxau_1.0.9.orig.tar.gz FILE=libxau_1.0.9.tar.gz
SUM=1f123d8304b082ad63a9e89376400a3b1d4c29e67e3ea07b3f659cccca690eea
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm xorgproto && auto_wasm_build CC_FOR_BUILD=cc; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
