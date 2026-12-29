#!/bin/bash
# libXcomposite 0.4.5: Composite. Linux uses the system's.
NAME=libXcomposite V=0.4.5 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxcomposite/libxcomposite_0.4.5.orig.tar.gz FILE=libxcomposite_0.4.5.tar.gz
SUM=581c7fc0f41a99af38b1c36b9be64bc13ef3f60091cd3f01105bbc7c01617d6c
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libXfixes && auto_wasm_build CC_FOR_BUILD=cc; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
