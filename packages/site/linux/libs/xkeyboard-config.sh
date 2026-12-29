#!/bin/bash
# xkeyboard-config 2.41: the keymap data libxkbcommon reads at /usr/share/X11/xkb. The same for every kind.
NAME=xkeyboard-config V=2.41 URL=http://archive.ubuntu.com/ubuntu/pool/main/x/xkeyboard-config/xkeyboard-config_2.41.orig.tar.gz FILE=xkeyboard-config-2.41.tar.gz
SUM=8af4ed51ce0dc6fcf8cd9291355eec0221b3f0e531ad3ab022f086c05b7fe93f
. "$(dirname "$0")/common.sh"
linux () { meson_linux_build -Dnls=false; }
wasm () { meson_data_build -Dnls=false; }
test_linux () { echo "Data: checked through libxkbcommon's tests."; }
test_host () { :; }
run_recipe "$@"
