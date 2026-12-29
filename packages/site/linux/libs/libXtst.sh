#!/bin/bash
# libXtst 1.2.3: XTEST and RECORD. Linux uses the system's.
NAME=libXtst V=1.2.3 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxtst/libxtst_1.2.3.orig.tar.gz FILE=libxtst_1.2.3.tar.gz
SUM=a0c83acce02d4923018c744662cb28eb0dbbc33b4adc027726879ccf68fbc2c2
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm libXi && auto_wasm_build CC_FOR_BUILD=cc --disable-specs; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
