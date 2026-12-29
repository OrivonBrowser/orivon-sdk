#!/bin/bash
# libXfixes 6.0.0: XFIXES. Linux uses the system's.
NAME=libXfixes V=6.0.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxfixes/libxfixes_6.0.0.orig.tar.gz FILE=libxfixes_6.0.0.tar.gz
SUM=82045da5625350838390c9440598b90d69c882c324ca92f73af9f0e992cb57c7
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libX11 && auto_wasm_build CC_FOR_BUILD=cc; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
