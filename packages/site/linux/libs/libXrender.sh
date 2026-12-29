#!/bin/bash
# libXrender 0.9.10: Render. Linux uses the system's.
NAME=libXrender V=0.9.10 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxrender/libxrender_0.9.10.orig.tar.gz FILE=libxrender_0.9.10.tar.gz
SUM=770527cce42500790433df84ec3521e8bf095dfe5079454a92236494ab296adf
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libX11 && auto_wasm_build CC_FOR_BUILD=cc --enable-malloc0returnsnull; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
