#!/bin/bash
# nghttp2 1.59.0, the library alone, for libsoup. MIT. Its tests need CUnit, which is not built.
NAME=nghttp2 V=1.59.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/n/nghttp2/nghttp2_1.59.0.orig.tar.gz
SUM=0dd5c980f1262ff5f03676fd99f46f250b66c842f7d864fa1ca9f8453e5f8868
. "$(dirname "$0")/common.sh"
OPTS="-DENABLE_LIB_ONLY=ON -DENABLE_STATIC_LIB=ON -DENABLE_SHARED_LIB=OFF -DBUILD_SHARED_LIBS=OFF -DBUILD_STATIC_LIBS=ON"
fetch_step () { source_tree "$(tree_of)"; }
linux () { cmake_linux_build $OPTS; }
wasm () { cmake_wasm_build $OPTS; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
