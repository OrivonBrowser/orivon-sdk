#!/bin/bash
# xbitmaps 1.1.1: the bitmaps of <X11/bitmaps/>, which Motif and old programs include. Headers alone. Linux uses the system's.
NAME=xbitmaps V=1.1.1 URL=http://archive.ubuntu.com/ubuntu/pool/main/x/xbitmaps/xbitmaps_1.1.1.orig.tar.gz FILE=xbitmaps_1.1.1.tar.gz
SUM=3bc89e05be4179ce4d3dbba1ae554da4591d41f7a489d9e2735a18cfd8378188
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { mkdir -p "$DEPS/include/X11/bitmaps" && find "$(tree_of)" -maxdepth 1 -type f ! -name '*.*' ! -name COPYING ! -name README ! -name INSTALL ! -name ChangeLog ! -name AUTHORS ! -name NEWS -exec cp {} "$DEPS/include/X11/bitmaps/" \; && built; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
