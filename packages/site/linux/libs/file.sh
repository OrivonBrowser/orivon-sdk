#!/bin/bash
# libmagic of file 5.45 (BSD-2-Clause), which zathura asks what a file is. Linux uses the system's, and the build for a page is
# made with the system's `file` of the same version.
NAME=file V=5.45 URL=http://archive.ubuntu.com/ubuntu/pool/main/f/file/file_5.45.orig.tar.gz FILE=file-5.45.tar.gz
SUM=fc97f51029bb0e2c9f4e3bffefdaf678f0e039ee872b9de5c002a6d09c784d82
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
linux () { built linux; }
wasm () { need wasm zlib && auto_wasm_build --disable-bzlib --disable-xzlib --disable-zstdlib --disable-lzlib --disable-libseccomp; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
