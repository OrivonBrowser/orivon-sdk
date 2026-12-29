#!/bin/bash
# libXrandr 1.5.2: RandR. Linux uses the system's.
NAME=libXrandr V=1.5.2 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxrandr/libxrandr_1.5.2.orig.tar.gz FILE=libxrandr_1.5.2.tar.gz
SUM=3f10813ab355e7a09f17e147d61b0ce090d898a5ea5b5519acd0ef68675dcf8e
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libXext libXrender && auto_wasm_build CC_FOR_BUILD=cc --enable-malloc0returnsnull; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
