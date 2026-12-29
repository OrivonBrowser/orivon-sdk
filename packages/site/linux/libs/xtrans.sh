#!/bin/bash
# xtrans 1.4.0: the transport layer X libraries are compiled with. Linux uses the system's.
NAME=xtrans V=1.4.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/x/xtrans/xtrans_1.4.0.orig.tar.gz FILE=xtrans_1.4.0.tar.gz
SUM=48ed850ce772fef1b44ca23639b0a57e38884045ed2cbb18ab137ef33ec713f9
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { auto_wasm_build CC_FOR_BUILD=cc; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
