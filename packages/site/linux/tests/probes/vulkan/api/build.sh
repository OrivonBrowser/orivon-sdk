#!/bin/bash
# build.sh <out> [linux] [tab]: the probes for this machine (lavapipe judges) and for a tab. For a tab, with the
# compiler kit's variables (`eval "$(orivon-sdk linux env)"`, ORIVON_BUILD=eh); VKLIB names a folder whose
# libvulkan.a is linked instead of the released one.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "${1:?}" && cd "$1" && pwd); shift
[ $# != 0 ] || set -- linux tab
(cd "$here" && PYTHONDONTWRITEBYTECODE=1 python3 gen.py "$out/names.h")
[ ! -f "$here/shaders.py" ] || PYTHONDONTWRITEBYTECODE=1 python3 "$here/shaders.py" "$out"
xdg=/usr/share/wayland-protocols/stable/xdg-shell/xdg-shell.xml
wayland-scanner client-header "$xdg" "$out/xdg.h"
wayland-scanner private-code "$xdg" "$out/xdg.c"
for side in "$@"; do
  mkdir -p "$out/$side"
  for src in "$here"/*.c; do
    p=$(basename "${src%.c}"); inc=$out
    more=; libs=
    [ "$p" != wsi ] || { more=$out/xdg.c; libs=wayland-client; }
    case $side in
      linux) gcc -O1 -Wall -Wno-unused-function -I"$here" -I"$out" "$src" $more -lvulkan ${libs:+-lwayland-client} -lm -lpthread -o "$out/linux/$p" ;;
      tab) ORIVON_BUILD=eh orivon-cc -O1 -Wall -Wno-unused-function -I"$here" -I"$out" "$src" $more ${VKLIB:+-L$VKLIB} $(PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR pkg-config --cflags --libs vulkan $libs) -lpthread -o "$out/tab/$p.wasm" ;;
    esac
    echo "built $side $p"
  done
done
