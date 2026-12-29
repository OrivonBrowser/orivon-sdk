#!/bin/bash
# liblzma of XZ Utils 5.6.3. 0BSD.
NAME=xz V=5.6.3 URL=https://codeload.github.com/tukaani-project/xz/tar.gz/refs/tags/v5.6.3 FILE=xz-5.6.3.tar.gz
SUM=1256ba1212249569e572ffe412635becbe4b033145ba30ff24dcb7e9c6c04b27
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
OPTS="-DBUILD_SHARED_LIBS=OFF -DXZ_THREADS=no -DXZ_NLS=OFF -DXZ_DOC=OFF -DXZ_TOOL_XZ=OFF -DXZ_TOOL_XZDEC=OFF -DXZ_TOOL_LZMADEC=OFF -DXZ_TOOL_LZMAINFO=OFF"
linux () { built linux; }
wasm () { cmake_wasm_build $OPTS; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
