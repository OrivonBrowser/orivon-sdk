#!/bin/bash
# SQLite 3.45.1, for libsoup. Its tests need Tcl, which is not built.
NAME=sqlite V=3.45.1 URL=http://archive.ubuntu.com/ubuntu/pool/main/s/sqlite3/sqlite3_3.45.1.orig.tar.xz FILE=sqlite3_3.45.1.orig.tar.xz
SUM=e32e817f7b4166a301f60b14a711871bfab7d35c1d7e29b585dfc479ae150aa4
. "$(dirname "$0")/common.sh"
OPTS="--disable-tcl --disable-load-extension"
fetch_step () { source_tree "$(tree_of)"; }
linux () { auto_linux_build $OPTS; }
wasm () { auto_wasm_build $OPTS; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
