#!/bin/bash
# libwebp 1.5.0 (decode, encode, mux, demux). It has no tests of its own.
NAME=libwebp V=1.5.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/libw/libwebp/libwebp_1.5.0.orig.tar.gz FILE=libwebp-1.5.0.tar.gz
SUM=7d6fab70cf844bf6769077bd5d7a74893f8ffd4dfb42861745750c63c2a5c92c
. "$(dirname "$0")/common.sh"
OPTS="-DBUILD_SHARED_LIBS=OFF -DWEBP_BUILD_ANIM_UTILS=OFF -DWEBP_BUILD_CWEBP=OFF -DWEBP_BUILD_DWEBP=OFF -DWEBP_BUILD_GIF2WEBP=OFF -DWEBP_BUILD_IMG2WEBP=OFF -DWEBP_BUILD_VWEBP=OFF -DWEBP_BUILD_WEBPINFO=OFF -DWEBP_BUILD_EXTRAS=OFF -DWEBP_ENABLE_SIMD=OFF"
fetch_step () { source_tree "$(tree_of)"; }
linux () { built linux; }
wasm () { cmake_wasm_build $OPTS; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
