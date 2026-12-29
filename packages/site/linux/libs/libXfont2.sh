#!/bin/bash
# libXfont2 2.0.6: server-side fonts. Linux uses the system's.
NAME=libXfont2 V=2.0.6 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxfont/libxfont_2.0.6.orig.tar.gz FILE=libxfont_2.0.6.tar.gz
SUM=a944df7b6837c8fa2067f6a5fc25d89b0acc4011cd0bc085106a03557fb502fc
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libfontenc freetype xtrans && auto_wasm_build CC_FOR_BUILD=cc --disable-devel-docs; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
