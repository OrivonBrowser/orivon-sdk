#!/bin/bash
# libXext 1.3.4: common X extensions. Linux uses the system's.
NAME=libXext V=1.3.4 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxext/libxext_1.3.4.orig.tar.gz FILE=libxext_1.3.4.tar.gz
SUM=8ef0789f282826661ff40a8eef22430378516ac580167da35cc948be9041aac1
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libX11 && auto_wasm_build CC_FOR_BUILD=cc --disable-specs --enable-malloc0returnsnull; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
