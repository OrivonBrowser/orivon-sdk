#!/bin/bash
# libxkbcommon 1.7.0: keymaps and compose. Its tests run on both.
NAME=xkbcommon V=1.7.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxkbcommon/libxkbcommon_1.7.0.orig.tar.xz FILE=libxkbcommon-1.7.0.tar.xz
SUM=65782f0a10a4b455af9c6baab7040e2f537520caa2ec2092805cdfd36863b247
. "$(dirname "$0")/common.sh"
OPTS="-Denable-x11=false -Denable-docs=false -Denable-wayland=false -Denable-xkbregistry=false -Dxkb-config-root=/usr/share/X11/xkb -Dx-locale-root=/usr/share/X11/locale"
linux () { need linux xkeyboard-config && meson_linux_build $OPTS -Denable-tools=true -Ddefault_library=static; }
wasm () { meson_wasm_build $OPTS; }
test_linux () { meson_tests linux; }
test_host () { wrap_programs "$(wdir)"/build/xkbcli*; meson_tests wasm; }
run_recipe "$@"
