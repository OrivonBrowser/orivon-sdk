#!/bin/bash
# weston.sh linux|wasm <folder>: Weston's simple-shm (MIT), from its pinned source, unchanged: the first program of
# another's to judge the display with. Built as <folder>/weston-simple-shm[.wasm]; wasm asks what build.sh asks.
set -eu
KIND=${1:?linux or wasm}; OUT=$(mkdir -p "${2:?a folder}" && cd "$2" && pwd)
URL=http://archive.ubuntu.com/ubuntu/pool/universe/w/weston/weston_13.0.0.orig.tar.xz
SUM=52ff1d4aa2394a2e416c85a338b627ce97fa71d43eb762fd4aaf145d36fc795a
SRC=$OUT/weston-13.0.0
if [ ! -f "$SRC/.unpacked" ]; then
  curl -sSfL --connect-timeout 20 --max-time 600 --retry 3 -o "$OUT/weston.tar.xz" "$URL"
  echo "$SUM  $OUT/weston.tar.xz" | sha256sum -c --status - || { echo "not the pinned archive" >&2; exit 1; }
  mkdir -p "$SRC" && tar xf "$OUT/weston.tar.xz" --strip-components=1 -C "$SRC" && touch "$SRC/.unpacked"
fi
PROTOCOLS=$(pkg-config --variable=pkgdatadir wayland-protocols 2>/dev/null || echo /usr/share/wayland-protocols)
for xml in stable/xdg-shell/xdg-shell unstable/fullscreen-shell/fullscreen-shell-unstable-v1; do
  name=${xml##*/}
  wayland-scanner client-header "$PROTOCOLS/$xml.xml" "$OUT/$name-client-protocol.h"
  wayland-scanner private-code "$PROTOCOLS/$xml.xml" "$OUT/$name-protocol.c"
done
printf '#define HAVE_MEMFD_CREATE 1\n#define HAVE_POSIX_FALLOCATE 1\n' > "$OUT/config.h"
case $KIND in
  linux) CC=cc; SUFFIX=; FLAGS=$(pkg-config --cflags --libs wayland-client) ;;
  wasm) : "${DEPS:?the prefix with libwayland}" "${BW_ROOT:?source the env of the C library first}"; CC=wasixcc; SUFFIX=.wasm
    export WASIXCC_PIC=no WASIXCC_WASM_EXCEPTIONS=no WASIXCC_RUN_WASM_OPT=yes
    FLAGS=$(PKG_CONFIG_PATH= PKG_CONFIG_LIBDIR=$DEPS/lib/pkgconfig:$BW_ROOT/build/sysroots/sysroot/lib/wasm32-wasi/pkgconfig pkg-config --static --cflags --libs wayland-client) ;;
  *) echo "linux or wasm" >&2; exit 64 ;;
esac
# shellcheck disable=SC2086
$CC -O2 -D_GNU_SOURCE -I"$OUT" -I"$SRC" -I"$SRC/include" "$SRC/clients/simple-shm.c" "$SRC/shared/os-compatibility.c" \
  "$OUT/xdg-shell-protocol.c" "$OUT/fullscreen-shell-unstable-v1-protocol.c" -o "$OUT/weston-simple-shm$SUFFIX" $FLAGS
echo "built weston-simple-shm in $OUT"
