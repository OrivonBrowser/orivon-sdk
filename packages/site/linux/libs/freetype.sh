#!/bin/bash
# FreeType 2.13.3 with PNG, for colour glyphs. Linux uses the system's.
NAME=freetype V=2.13.3 URL=https://codeload.github.com/freetype/freetype/tar.gz/refs/tags/VER-2-13-3 FILE=freetype-2.13.3.tar.gz
SUM=bc5c898e4756d373e0d991bab053036c5eb2aa7c0d5c67e8662ddc6da40c4103
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm zlib libpng && cmake_wasm_build -DFT_DISABLE_HARFBUZZ=ON -DFT_DISABLE_BZIP2=ON -DFT_DISABLE_BROTLI=ON -DFT_REQUIRE_PNG=ON -DFT_REQUIRE_ZLIB=ON; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
