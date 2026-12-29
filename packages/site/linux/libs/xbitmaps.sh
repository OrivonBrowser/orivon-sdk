#!/bin/bash
# xbitmaps 1.1.1: the bitmaps of <X11/bitmaps/>, which Motif and old programs include. Headers alone. Linux uses the system's.
NAME=xbitmaps V=1.1.1 URL=http://archive.ubuntu.com/ubuntu/pool/main/x/xbitmaps/xbitmaps_1.1.1.orig.tar.gz FILE=xbitmaps_1.1.1.tar.gz
SUM=3bc89e05be4179ce4d3dbba1ae554da4591d41f7a489d9e2735a18cfd8378188
. "$(dirname "$0")/common.sh"
linux () { built linux; }
# Projects ask `pkg-config xbitmaps` before they include one.
pc () { mkdir -p "$DEPS/share/pkgconfig" && printf '%s\n' 'prefix=${pcfiledir}/../..' 'includedir=${prefix}/include' '' 'Name: X bitmaps' 'Description: Bitmaps that are shared between X applications' "Version: $V" 'Cflags: -I${includedir}' 'Libs:' > "$DEPS/share/pkgconfig/xbitmaps.pc"; }
wasm () { mkdir -p "$DEPS/include/X11/bitmaps" && { grep -rlZE '^#define [A-Za-z0-9_]+_width ' "$(tree_of)" | xargs -0 -r cp -t "$DEPS/include/X11/bitmaps/"; } && pc && built; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
