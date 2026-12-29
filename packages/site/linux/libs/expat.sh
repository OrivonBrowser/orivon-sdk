#!/bin/bash
# Expat 2.6.4, for fontconfig and D-Bus. Linux uses the system's.
NAME=expat V=2.6.4 URL=https://codeload.github.com/libexpat/libexpat/tar.gz/refs/tags/R_2_6_4 FILE=expat-2.6.4.tar.gz
SUM=372b18f6527d162fa9658f1c74d22a37429b82d822f5a1e1fc7e00f6045a06a2
. "$(dirname "$0")/common.sh"
tree_of () { echo "$SRC_DIR/$NAME-$V/expat"; }
fetch_step () { source_tree "$SRC_DIR/$NAME-$V"; }
linux () { built linux; }
wasm () { cmake_wasm_build -DEXPAT_SHARED_LIBS=OFF -DEXPAT_BUILD_TESTS=OFF -DEXPAT_BUILD_TOOLS=OFF -DEXPAT_BUILD_EXAMPLES=OFF; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
