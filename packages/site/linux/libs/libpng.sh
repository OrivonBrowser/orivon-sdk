#!/bin/bash
# libpng 1.6.44. Linux uses the system's.
NAME=libpng V=1.6.44 URL=https://codeload.github.com/pnggroup/libpng/tar.gz/refs/tags/v1.6.44 FILE=libpng-1.6.44.tar.gz
SUM=0ef5b633d0c65f780c4fced27ff832998e71478c13b45dfb6e94f23a82f64f7c
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm zlib && cmake_wasm_build -DPNG_SHARED=OFF -DPNG_STATIC=ON -DPNG_TESTS=OFF -DPNG_TOOLS=OFF -DPNG_HARDWARE_OPTIMIZATIONS=OFF; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
