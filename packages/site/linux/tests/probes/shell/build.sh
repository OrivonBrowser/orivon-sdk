#!/bin/bash
# build.sh linux|wasm <folder> [name...]: the window probes, with the released kit and sets for wasm.
set -eu
KIND=${1:?linux or wasm}; OUT=${2:?a folder}; shift 2; HERE=$(cd "$(dirname "$0")" && pwd); mkdir -p "$OUT"; cd "$OUT"
P=/usr/share/wayland-protocols
for x in $P/stable/xdg-shell/xdg-shell $P/unstable/xdg-decoration/xdg-decoration-unstable-v1 $P/staging/xdg-activation/xdg-activation-v1 \
  $P/unstable/xdg-foreign/xdg-foreign-unstable-v2 "$HERE/../../../protocols/kde-server-decoration"; do
  n=$(basename "$x" | sed 's/-unstable-v[0-9]*$//; s/^xdg-activation-v1$/xdg-activation/; s/^kde-server-decoration$/server-decoration/')
  wayland-scanner client-header "$x.xml" "$n-client-protocol.h"; wayland-scanner private-code "$x.xml" "$n-protocol.c"
done
if [ "$KIND" = linux ]; then CC=cc; FLAGS=$(pkg-config --cflags --libs wayland-client); SUF=
else
  : "${SDK:?the orivon-sdk command}"; eval "$(ORIVON_BUILD=eh node "$SDK" linux env)"
  CC=orivon-cc; SUF=.wasm
  FLAGS=$(orivon-pkg-config --static --cflags --libs wayland-client)
fi
[ $# -gt 0 ] || set -- $(cd "$HERE" && ls *.c | sed 's/\.c$//')
for name; do
  # shellcheck disable=SC2086
  $CC -O1 -Wall -Wno-unused-parameter -Wno-unused-function -Wno-unused-variable -I. -I"$HERE" "$HERE/$name.c" *-protocol.c -o "$name$SUF" $FLAGS
  echo "built $name$SUF"
done
