#!/bin/bash
# libXaw 1.0.14: the Athena widgets. Linux uses the system's.
NAME=libXaw V=1.0.14 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxaw/libxaw_1.0.14.orig.tar.gz FILE=libxaw_1.0.14.tar.gz
SUM=59cfed2712cc80bbfe62dd1aacf24f58d74a76dd08329a922077b134a8d8048f
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libXmu libXpm && auto_wasm_build CC_FOR_BUILD=cc --disable-specs; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
