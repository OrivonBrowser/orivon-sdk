#!/bin/bash
# pixman 0.42.2. Linux uses the system's.
NAME=pixman V=0.42.2 URL=http://archive.ubuntu.com/ubuntu/pool/main/p/pixman/pixman_0.42.2.orig.tar.gz FILE=pixman-0.42.2.tar.gz
SUM=ea1480efada2fd948bc75366f7c349e1c96d3297d09a3fe62626e38e234a625e
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { meson_wasm_build -Dtests=disabled -Dgtk=disabled -Dlibpng=disabled; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
