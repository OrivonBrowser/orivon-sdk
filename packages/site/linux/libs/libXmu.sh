#!/bin/bash
# libXmu 1.1.3: Xt utilities. Linux uses the system's.
NAME=libXmu V=1.1.3 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxmu/libxmu_1.1.3.orig.tar.gz FILE=libxmu_1.1.3.tar.gz
SUM=5bd9d4ed1ceaac9ea023d86bf1c1632cd3b172dce4a193a72a94e1d9df87a62e
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libXt libXext && auto_wasm_build CC_FOR_BUILD=cc --disable-docs; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
