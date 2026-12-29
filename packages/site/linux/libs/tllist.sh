#!/bin/bash
# tllist 1.1.0: typed linked lists, a header alone. MIT. Its test runs on both.
NAME=tllist V=1.1.0 URL=http://archive.ubuntu.com/ubuntu/pool/universe/t/tllist/tllist_1.1.0.orig.tar.gz FILE=tllist-1.1.0.tar.gz
SUM=85d33ecfa67b47ddf9586fda37b74d6f09c5b630275efdda6ab9d044e5da0ac2
. "$(dirname "$0")/common.sh"
linux () { meson_linux_build; }
wasm () { meson_wasm_build; }
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
