#!/bin/bash
# Exiv2 0.28.5, image metadata, under gexiv2. GPL-2.0-or-later. It reports a bad file by a C++ exception, which both kinds
# have: never build it with -fno-exceptions or -fignore-exceptions, or a damaged picture ends the program that opens it.
NAME=exiv2 V=0.28.5 URL=https://codeload.github.com/Exiv2/exiv2/tar.gz/refs/tags/v0.28.5 FILE=exiv2-0.28.5.tar.gz
SUM=e1671f744e379a87ba0c984617406fdf8c0ad0c594e5122f525b2fb7c28d394d
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
OPTS="-DBUILD_SHARED_LIBS=OFF -DEXIV2_ENABLE_XMP=ON -DEXIV2_ENABLE_EXTERNAL_XMP=OFF -DEXIV2_ENABLE_INIH=OFF -DEXIV2_ENABLE_BROTLI=OFF -DEXIV2_ENABLE_VIDEO=OFF -DEXIV2_ENABLE_NLS=OFF -DEXIV2_BUILD_SAMPLES=OFF -DEXIV2_BUILD_EXIV2_COMMAND=OFF -DEXIV2_BUILD_UNIT_TESTS=OFF -DEXIV2_ENABLE_BMFF=OFF -DEXIV2_ENABLE_WEBREADY=OFF"
linux () { cmake_linux_build $OPTS; }
wasm () { need wasm zlib expat && cmake_wasm_build $OPTS; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
