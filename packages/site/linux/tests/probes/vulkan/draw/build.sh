#!/bin/bash
# build.sh <out folder> [name...]: each probe for this machine and for a tab. Needs glslangValidator, Linux's Vulkan
# and the kit's environment with the Vulkan set (`eval "$(orivon-sdk linux env)"`); VKLIB names a libvulkan.a of one's own.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "${1:?}" && cd "$1" && pwd); shift
[ $# != 0 ] || set -- state tex pass target alias odd members blocks twouse
mkdir -p "$out/shaders" "$out/native" "$out/wasm"
: > "$out/shaders/shaders.h"
for s in "$here"/shaders/*.vert "$here"/shaders/*.frag "$here"/shaders/*.comp; do
  name=$(basename "$s" | tr . _)
  glslangValidator -V --quiet --vn "${name}_spv" "$s" -o "$out/shaders/$name.h" || exit 1
  cat "$out/shaders/$name.h" >> "$out/shaders/shaders.h"
done
# t.frag holds one sampler a build: a pipeline must have every descriptor it names written.
for k in 0 1 2 3 4 5 6 7; do
  glslangValidator -V --quiet -DKIND=$k --vn "t${k}_frag_spv" "$here/shaders/t.frag.in" -S frag -o "$out/shaders/t$k.h" || exit 1
  cat "$out/shaders/t$k.h" >> "$out/shaders/shaders.h"
done
for t in "$@"; do
  gcc -O1 -w -I"$out/shaders" -I"$here/../../../vk" "$here/$t.c" -lvulkan -lm -o "$out/native/$t"
  orivon-cc -O2 -w -I"$out/shaders" -I"$here/../../../vk" -I"${ORIVON_PREFIX:?}/include" "$here/$t.c" ${VKLIB:-} -L"$ORIVON_PREFIX/lib" -lvulkan -lwayland-client -lffi -lm -o "$out/wasm/$t.wasm"
done
