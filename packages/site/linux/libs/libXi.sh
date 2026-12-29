#!/bin/bash
# libXi 1.8.1: XInput. Linux uses the system's.
NAME=libXi V=1.8.1 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxi/libxi_1.8.1.orig.tar.gz FILE=libxi_1.8.1.tar.gz
SUM=3b5f47c223e4b63d7f7fe758886b8bf665b20a7edb6962c423892fd150e326ea
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libXext libXfixes && auto_wasm_build CC_FOR_BUILD=cc --disable-specs --disable-docs --enable-malloc0returnsnull; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
