#!/bin/bash
# wayland-protocols 1.45: XML files, and a test that compiles what the scanner makes of each.
NAME=wayland-protocols V=1.45 URL=http://archive.ubuntu.com/ubuntu/pool/main/w/wayland-protocols/wayland-protocols_1.45.orig.tar.xz FILE=wayland-protocols-1.45.tar.xz
SUM=4d2b2a9e3e099d017dc8107bf1c334d27bb87d9e4aff19a0c8d856d17cd41ef0
. "$(dirname "$0")/common.sh"
linux () { need linux wayland && meson_linux_build; }
wasm () { need linux wayland && meson_data_build -Dtests=false; }
test_linux () { meson_tests linux; }
test_host () { echo "Data: tested on Linux, compiled with the scanner for both."; }
run_recipe "$@"
