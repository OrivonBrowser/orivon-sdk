#!/bin/bash
# libxshmfence 1.3: fences in shared memory, which Xwayland is compiled with. Linux uses the system's.
NAME=libxshmfence V=1.3 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxshmfence/libxshmfence_1.3.orig.tar.gz FILE=libxshmfence-1.3.tar.gz
SUM=7eb3d46ad91bab444f121d475b11b39273142d090f7e9ac43e6a87f4ff5f902c
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm xorgproto && auto_wasm_build CC_FOR_BUILD=cc; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
