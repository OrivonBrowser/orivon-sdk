#!/bin/bash
# libjpeg-turbo 3.1.1, with TurboJPEG's own API (libturbojpeg). Linux uses the system's.
NAME=libjpeg-turbo V=3.1.1 URL=https://codeload.github.com/libjpeg-turbo/libjpeg-turbo/tar.gz/refs/tags/3.1.1 FILE=libjpeg-turbo-3.1.1.tar.gz
SUM=304165ae11e64ab752e9cfc07c37bfdc87abd0bfe4bc699e59f34036d9c84f72
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { cmake_wasm_build -DENABLE_SHARED=OFF -DWITH_TURBOJPEG=ON -DWITH_SIMD=OFF; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
