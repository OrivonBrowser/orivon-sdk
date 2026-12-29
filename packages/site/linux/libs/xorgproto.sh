#!/bin/bash
# xorgproto 2023.2: X11 protocol headers. Linux uses the system's.
NAME=xorgproto V=2023.2 URL=http://archive.ubuntu.com/ubuntu/pool/main/x/xorgproto/xorgproto_2023.2.orig.tar.gz FILE=xorgproto_2023.2.tar.gz
SUM=c791aad9b5847781175388ebe2de85cb5f024f8dabf526d5d699c4f942660cc3
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { auto_wasm_build CC_FOR_BUILD=cc; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
