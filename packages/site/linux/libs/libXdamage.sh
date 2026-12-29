#!/bin/bash
# libXdamage 1.1.6: DAMAGE. Linux uses the system's.
NAME=libXdamage V=1.1.6 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxdamage/libxdamage_1.1.6.orig.tar.gz FILE=libxdamage_1.1.6.tar.gz
SUM=2afcc139eb6eb926ffe344494b1fc023da25def42874496e6e6d3aa8acef8595
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libXfixes && auto_wasm_build CC_FOR_BUILD=cc; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
