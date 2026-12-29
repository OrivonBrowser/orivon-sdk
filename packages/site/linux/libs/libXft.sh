#!/bin/bash
# libXft 2.3.6: anti-aliased fonts over Render. Linux uses the system's.
NAME=libXft V=2.3.6 URL=http://archive.ubuntu.com/ubuntu/pool/main/x/xft/xft_2.3.6.orig.tar.gz FILE=xft_2.3.6.tar.gz
SUM=b7e59f69e0bbabe9438088775f7e5a7c16a572e58b11f9722519385d38192df5
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libXrender fontconfig freetype && auto_wasm_build CC_FOR_BUILD=cc; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
