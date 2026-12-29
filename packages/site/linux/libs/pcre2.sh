#!/bin/bash
# PCRE2 10.45, for GLib. Linux uses the system's.
NAME=pcre2 V=10.45 URL=https://github.com/PCRE2Project/pcre2/releases/download/pcre2-10.45/pcre2-10.45.tar.bz2 FILE=pcre2-10.45.tar.bz2
SUM=21547f3516120c75597e5b30a992e27a592a31950b5140e7b8bfde3f192033c4
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { auto_wasm_build --disable-pcre2grep-callout-fork; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
