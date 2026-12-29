#!/bin/bash
# utf8proc 2.9.0: grapheme boundaries and case folding. MIT (with Unicode data licence).
NAME=utf8proc V=2.9.0 URL=http://archive.ubuntu.com/ubuntu/pool/universe/u/utf8proc/utf8proc_2.9.0.orig.tar.gz FILE=utf8proc-2.9.0.tar.gz
SUM=18c1626e9fc5a2e192311e36b3010bfc698078f692888940f1fa150547abb0c1
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
linux () { cmake_linux_build -DUTF8PROC_ENABLE_TESTING=OFF -DBUILD_SHARED_LIBS=OFF; }
wasm () { cmake_wasm_build -DUTF8PROC_ENABLE_TESTING=OFF -DBUILD_SHARED_LIBS=OFF; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
