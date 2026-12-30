#!/bin/bash
# build.sh <out> [linux] [tab]: the probes of this folder. For a tab, with the compiler kit's variables
# (`eval "$(orivon-sdk linux env)"`, ORIVON_BUILD=eh); VKLIB names a folder whose libvulkan.a is linked.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "${1:?}" && cd "$1" && pwd); shift
[ $# != 0 ] || set -- linux tab
for side in "$@"; do
  mkdir -p "$out/$side"
  for src in "$here"/loader.c "$here"/many*.c; do
    p=$(basename "${src%.c}")
    case $side in
      linux) gcc -O1 -w -I"$here/../../../vk" "$src" -lvulkan -o "$out/linux/$p" ;;
      tab) ORIVON_BUILD=eh orivon-cc -O1 -w -I"$here/../../../vk" "$src" ${VKLIB:+-L$VKLIB} $(PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR pkg-config --cflags --libs vulkan) -o "$out/tab/$p.wasm" ;;
    esac
    echo "built $side $p"
  done
done
