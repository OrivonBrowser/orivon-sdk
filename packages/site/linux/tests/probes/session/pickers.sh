#!/bin/bash
# pickers.sh <out>: chooser.c, the portal's file chooser, address and network calls, in Orivon with each question of the page and
# the browser's picker answered (pickers.mjs). Needs the kit's variables (`eval "$(orivon-sdk linux env)"`) and ORIVON.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "${1:?}" && cd "$1" && pwd); mkdir -p "$out/b"
orivon-cc -O1 "$here/chooser.c" -o "$out/b/chooser.wasm" $(PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR orivon-pkg-config --static --cflags --libs dbus-1)
PROGRAMS=$out/b OUT=$out/out bash "$here/../run-one.sh" "$here/pickers.mjs"
