#!/bin/bash
# libpsl 0.21.2, the public suffix list built in, for libsoup's cookies.
NAME=libpsl V=0.21.2 URL=http://archive.ubuntu.com/ubuntu/pool/main/libp/libpsl/libpsl_0.21.2.orig.tar.xz
SUM=11e34380f2c81d6e72c710464aae3b680df4ddcc1007826c630fb03c7ca6aa54
. "$(dirname "$0")/common.sh"
OPTS="-Druntime=no -Dbuiltin=true"
# The archive leaves the public suffix list out: this machine's copy (package publicsuffix, MPL-2.0) is built in.
fetch_step () { meson_fetch && mkdir -p "$(tree_of)/list" && cp /usr/share/publicsuffix/public_suffix_list.dat "$(tree_of)/list/"; }
linux () { meson_linux_build $OPTS; }
wasm () { meson_wasm_build $OPTS; }
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
