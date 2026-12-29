#!/bin/bash
# libtiff 4.7.0 with JPEG and zlib. Its tests run on both.
NAME=tiff V=4.7.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/t/tiff/tiff_4.7.0.orig.tar.bz2 FILE=tiff-4.7.0.tar.bz2
SUM=2b8b5c4e79cb2a4651796602e45d6179b7f18bc283feab417b8e881ef7e81862
. "$(dirname "$0")/common.sh"
OPTS="-DBUILD_SHARED_LIBS=OFF -Djpeg=ON -Dzlib=ON -Dwebp=OFF -Dzstd=OFF -Dlzma=OFF -Dlerc=OFF -Djbig=OFF -Dlibdeflate=OFF -Dtiff-tools=ON -Dtiff-tests=ON -Dtiff-contrib=OFF -Dtiff-docs=OFF"
[ $ORIVON_TESTS = yes ] || OPTS="$OPTS -Dtiff-tests=OFF -Dtiff-tools=OFF"
fetch_step () { source_tree "$(tree_of)"; }
linux () { cmake_linux_build $OPTS; }
wasm () { need wasm zlib libjpeg-turbo && cmake_wasm_build $OPTS -Dtiff-opengl=OFF; }
test_linux () { ctest_run linux; }
# Its tests start the built programs from cmake scripts, not through the emulator.
test_host () { wrap_programs "$(wdir)"/build/test/* "$(wdir)"/build/tools/*; ctest_run wasm; }
run_recipe "$@"
