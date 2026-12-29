#!/bin/bash
# libXpm 3.5.17: pixmap files. Linux uses the system's.
NAME=libXpm V=3.5.17 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxpm/libxpm_3.5.17.orig.tar.gz FILE=libxpm_3.5.17.tar.gz
SUM=959466c7dfcfcaa8a65055bfc311f74d4c43d9257900f85ab042604d286df0c6
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libXt libXext && auto_wasm_build CC_FOR_BUILD=cc "'LIBS=-lSM -lICE -lX11 -lxcb -lXau -lXdmcp'" --disable-open-zfile; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
