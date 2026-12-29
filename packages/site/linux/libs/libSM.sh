#!/bin/bash
# libSM 1.2.3: session management. Linux uses the system's.
NAME=libSM V=1.2.3 URL=http://archive.ubuntu.com/ubuntu/pool/main/libs/libsm/libsm_1.2.3.orig.tar.gz FILE=libsm_1.2.3.tar.gz
SUM=1e92408417cb6c6c477a8a6104291001a40b3bb56a4a60608fdd9cd2c5a0f320
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libICE && auto_wasm_build CC_FOR_BUILD=cc --disable-docs --without-libuuid; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
