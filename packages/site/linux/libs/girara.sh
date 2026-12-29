#!/bin/bash
# girara 0.4.2 (Zlib), the user interface library of zathura, on GTK 3. Linux uses the system's.
NAME=girara V=0.4.2 URL=http://archive.ubuntu.com/ubuntu/pool/universe/g/girara/girara_0.4.2.orig.tar.xz FILE=girara-0.4.2.tar.xz
SUM=6148c089cb6eac4ec5d25e769300b9f4d52b4ce363d9c238cf7c9dea704dda95
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { need wasm gtk3 json-glib && meson_wasm_build -Djson=enabled -Dnotify=disabled -Ddocs=disabled -Dtests=disabled; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
