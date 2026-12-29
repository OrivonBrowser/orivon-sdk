#!/bin/bash
# libfontenc 1.1.8: font encodings. Linux uses the system's.
NAME=libfontenc V=1.1.8 URL=http://archive.ubuntu.com/ubuntu/pool/main/libf/libfontenc/libfontenc_1.1.8.orig.tar.gz FILE=libfontenc_1.1.8.tar.gz
SUM=b55039f70959a1b2f02f4ec8db071e5170528d2c9180b30575dccf7510d7fb9f
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm xorgproto zlib && auto_wasm_build CC_FOR_BUILD=cc; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
