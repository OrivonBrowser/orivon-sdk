#!/bin/bash
# libass 0.17.1: subtitle rendering over FreeType, FriBidi, HarfBuzz and fontconfig. ISC.
NAME=libass V=0.17.1 URL=http://archive.ubuntu.com/ubuntu/pool/universe/liba/libass/libass_0.17.1.orig.tar.gz FILE=libass-0.17.1.tar.gz
SUM=d653be97198a0543c69111122173c41a99e0b91426f9e17f06a858982c2fb03d
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
OPTS="--disable-asm"
linux () { need linux fontconfig fribidi harfbuzz && auto_linux_build $OPTS; }
wasm () { need wasm freetype fontconfig fribidi harfbuzz && auto_wasm_build $OPTS; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
