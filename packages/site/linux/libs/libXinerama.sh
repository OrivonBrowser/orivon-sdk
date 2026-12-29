#!/bin/bash
# libXinerama 1.1.4: Xinerama. Linux uses the system's.
NAME=libXinerama V=1.1.4 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxinerama/libxinerama_1.1.4.orig.tar.gz FILE=libxinerama_1.1.4.tar.gz
SUM=64de45e18cc76b8e703cb09b3c9d28bd16e3d05d5cd99f2d630de2d62c3acc18
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libXext && auto_wasm_build CC_FOR_BUILD=cc --enable-malloc0returnsnull; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
