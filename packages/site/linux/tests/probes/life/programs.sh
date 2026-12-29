#!/bin/bash
# programs.sh <out>: builds the small programs the specs of tests/orivon and the probes of this folder run, with the
# released kit and libraries (ORIVON_LINUX_CACHE). What is already built is kept.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd); T=$HERE/../..; OUT=${1:?a folder}; mkdir -p "$OUT"
SDK=${SDK:-$HERE/../../../../../sdk/bin/orivon-sdk.js}
eval "$(ORIVON_BUILD=fork node "$SDK" linux env)"
export PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR
XML=/usr/share/wayland-protocols/stable/xdg-shell/xdg-shell.xml
wayland-scanner client-header $XML "$OUT/xdg-shell-client-protocol.h"
wayland-scanner private-code $XML "$OUT/xdg-shell-protocol.c"
flags () { orivon-pkg-config --static --cflags --libs "$@"; }
cc () { local to=$OUT/$1.wasm; [ -s "$to" ] && return 0; shift; echo "== $to"; orivon-cc -O2 "$@" -o "$to"; }
for n in shm input popup anim clip; do cc $n -I"$OUT" -I"$T/run/clients" "$T/run/clients/$n.c" "$OUT/xdg-shell-protocol.c" $(flags wayland-client); done
cc save "$T/orivon/save.c"
cc keep "$T/orivon/keep.c"
cc hog -Wl,--max-memory=4294967296 "$T/orivon/hog.c"
cc dial "$T/orivon/dial.c"
cc chooser "$T/orivon/chooser.c" $(flags gtk+-3.0) -lEGL -lGLESv2
cc hello3 "$T/gtk/hello.c" $(flags gtk+-3.0) -lEGL -lGLESv2
cc mic "$HERE/mic.c" $(flags libpulse-simple)
cc life "$HERE/life.c"
cc notify "$HERE/notify.c" $(flags gio-2.0)
