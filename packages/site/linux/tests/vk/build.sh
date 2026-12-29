#!/bin/bash
# build.sh <out folder>: the translator, the driver for the stand-in, and each test program for Linux and
# for the tab. Run with the C library's env sourced and the Vulkan headers in $W/deps/fork. Then:
# node tests/vk/run.mjs <out folder>
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "${1:?}" && cd "$1" && pwd)
: "${W:?}"
"$here/../../gpu/vk/naga/build.sh" "$out/naga.wasm"
sh "$here/shaders/build.sh" "$out/shaders"
mkdir -p "$out/native" "$out/wasm" "$out/prefix/include"
cp -r "$W/deps/fork/include/vulkan" "$W/deps/fork/include/vk_video" "$out/prefix/include/"
# libwayland's headers, from this machine; stand-in/wayland.c is the library.
mkdir -p "$out/wayland"
cp /usr/include/wayland-{client,client-core,client-protocol,util,version}.h "$out/wayland/"
WAYLAND_INCLUDE="$out/wayland" ORIVON_RING_LINK="$here/stand-in/ring_link_test.c" "$here/../../gpu/vk/build.sh" fork "$out/prefix"
for t in triangle cube compute features big more indexed gaps stores past reversed; do
  gcc -O1 -Wall -Wextra -I"$out/shaders" "$here/$t.c" -lvulkan -lm -o "$out/native/$t"
  WASIXCC_WASM_EXCEPTIONS=no WASIXCC_PIC=no WASIXCC_RUN_WASM_OPT=no wasixcc -O1 -I"$out/shaders" -I"$out/prefix/include" -I"$out/wayland" "$here/$t.c" \
    "$here/stand-in/wayland.c" -L"$out/prefix/lib" -lvulkan -o "$out/wasm/$t.wasm"
done
WASIXCC_WASM_EXCEPTIONS=no WASIXCC_PIC=no WASIXCC_RUN_WASM_OPT=no wasixcc -O1 -I"$out/shaders" -I"$out/prefix/include" -I"$out/wayland" \
  "$here/window.c" "$here/stand-in/wayland.c" -L"$out/prefix/lib" -lvulkan -o "$out/wasm/window.wasm"
WASIXCC_WASM_EXCEPTIONS=no WASIXCC_PIC=no WASIXCC_RUN_WASM_OPT=no wasixcc -O1 -I"$out/prefix/include" -I"$out/wayland" \
  "$here/cards.c" "$here/stand-in/wayland.c" -L"$out/prefix/lib" -lvulkan -o "$out/wasm/cards.wasm"
