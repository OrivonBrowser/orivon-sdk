#!/bin/bash
# libXdmcp 1.1.3: XDMCP. Linux uses the system's.
NAME=libXdmcp V=1.1.3 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxdmcp/libxdmcp_1.1.3.orig.tar.gz FILE=libxdmcp_1.1.3.tar.gz
SUM=2ef9653d32e09d1bf1b837d0e0311024979653fe755ad3aaada8db1aa6ea180c
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm xorgproto && auto_wasm_build CC_FOR_BUILD=cc --disable-docs; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
