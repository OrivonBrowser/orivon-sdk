#!/bin/bash
# xkbcomp 1.4: compiles keymaps for Xwayland. Linux uses the system's.
NAME=xkbcomp V=7.7+8 URL=http://archive.ubuntu.com/ubuntu/pool/main/x/x11-xkb-utils/x11-xkb-utils_7.7%2b8build2.tar.xz FILE=x11-xkb-utils-7.7.tar.xz
SUM=8c15f2bc3f9e2b48fc0e8c459fb5e090bfb67b3ebef56fe2316d93ebcb5e8236
. "$(dirname "$0")/common.sh"
# What this builds is a program a page starts.
KEEP_PROGRAMS=yes
. "$(dirname "$0")/x11-program.sh"
linux () { built linux; }
wasm () { need wasm libX11 libxkbfile && program_build xkbcomp && built; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
