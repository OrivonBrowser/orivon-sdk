#!/bin/bash
# build.sh linux|wasm <folder>: the programs of this folder. wasm needs ORIVON_BUILD=fork and the variables of `orivon-sdk linux env`.
set -eu
KIND=${1:?linux or wasm}; OUT=${2:?a folder}; HERE=$(cd "$(dirname "$0")" && pwd); CLIENTS=$HERE/../../run/clients; mkdir -p "$OUT"
XML=$(pkg-config --variable=pkgdatadir wayland-protocols 2>/dev/null || echo /usr/share/wayland-protocols)/stable/xdg-shell/xdg-shell.xml
wayland-scanner client-header "$XML" "$OUT/xdg-shell-client-protocol.h"; wayland-scanner private-code "$XML" "$OUT/xdg-shell-protocol.c"
node "$HERE/gen-tables.mjs" "$OUT/tables.h"
PKGS="wayland-client wayland-egl egl glesv2 gtk+-3.0"
VPKGS="wayland-client wayland-egl egl glesv2 libpulse-simple dbus-1"
case $KIND in
  linux) CC=cc; SUF=; FLAGS=$(pkg-config --cflags --libs $PKGS); VFLAGS=$(pkg-config --cflags --libs $VPKGS) ;;
  wasm) : "${ORIVON_PREFIX:?eval orivon-sdk linux env}"; CC=orivon-cc; SUF=.wasm; export WASIXCC_RUN_WASM_OPT=yes; FLAGS=$(orivon-pkg-config --static --cflags --libs $PKGS); VFLAGS=$(orivon-pkg-config --static --cflags --libs $VPKGS) ;;
esac
$CC -O2 -I"$OUT" -I"$CLIENTS" "$HERE/beside.c" "$OUT/xdg-shell-protocol.c" -o "$OUT/beside$SUF" $FLAGS &
$CC -O2 -I"$OUT" -I"$CLIENTS" "$HERE/never.c" "$OUT/xdg-shell-protocol.c" -o "$OUT/never$SUF" $(case $KIND in linux) pkg-config --cflags --libs wayland-client ;; wasm) orivon-pkg-config --static --cflags --libs wayland-client ;; esac) &
$CC -O2 -I"$OUT" -I"$CLIENTS" "$HERE/victim.c" "$OUT/xdg-shell-protocol.c" -o "$OUT/victim$SUF" $VFLAGS -lpthread &
for f in away:wayland-client "mute:wayland-client dbus-1" deaf:dbus-1; do n=${f%%:*}; P=${f#*:}
  if [ "$KIND" = wasm ]; then L=$(orivon-pkg-config --static --cflags --libs $P); else L=$(pkg-config --cflags --libs $P); fi
  case $P in *wayland*) shell=$OUT/xdg-shell-protocol.c ;; *) shell= ;; esac
  $CC -O2 -I"$OUT" -I"$CLIENTS" "$HERE/$n.c" $shell -o "$OUT/$n$SUF" $L -lpthread &
done
for f in "$HERE"/flood-*.c "$HERE"/aim.c "$HERE"/bomb.c; do n=$(basename "$f" .c); $CC -O2 -I"$OUT" -I"$HERE" -I"$HERE/../../../gpu" "$f" -o "$OUT/$n$SUF" & done
for f in "$HERE"/limit-*.c; do n=$(basename "$f" .c)
  case $n in limit-wl) P=wayland-client ;; limit-bus) P=dbus-1 ;; limit-snd) P="libpulse-simple libpulse" ;; limit-gl) P="egl glesv2" ;; limit-vk) P=vulkan ;; *) P= ;; esac
  if [ -z "$P" ]; then L= ; elif [ "$KIND" = wasm ]; then L=$(orivon-pkg-config --static --cflags --libs $P); else L=$(pkg-config --cflags --libs $P); fi
  $CC -O2 -I"$HERE" "$f" -o "$OUT/$n$SUF" $L &
done
for f in "$HERE"/x*.c; do n=$(basename "$f" .c)
  if [ "$KIND" = wasm ]; then X=$(orivon-pkg-config --static --cflags --libs x11); else X=$(pkg-config --cflags --libs x11); fi
  $CC -O2 "$f" -o "$OUT/$n$SUF" $X &
done
wait
ls "$OUT"
