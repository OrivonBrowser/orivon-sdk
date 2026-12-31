#!/bin/bash
# build.sh <out folder> [name...]: each probe for this machine and for a tab. Needs glslangValidator, Linux's Vulkan
# and the kit's environment with the Vulkan set (`eval "$(orivon-sdk linux env)"`); VKLIB names a libvulkan.a of one's own.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "${1:?}" && cd "$1" && pwd); shift
[ $# != 0 ] || set -- state tex pass target alias odd members blocks twouse pairs groups counts coverage
mkdir -p "$out/shaders" "$out/native" "$out/wasm"
: > "$out/shaders/shaders.h"
for s in "$here"/shaders/*.vert "$here"/shaders/*.frag "$here"/shaders/*.comp; do
  name=$(basename "$s" | tr . _)
  glslangValidator -V --quiet --target-env vulkan1.1 --vn "${name}_spv" "$s" -o "$out/shaders/$name.h" || exit 1
  cat "$out/shaders/$name.h" >> "$out/shaders/shaders.h"
done
# t.frag holds one sampler a build: a pipeline must have every descriptor it names written.
for k in 0 1 2 3 4 5 6 7; do
  glslangValidator -V --quiet -DKIND=$k --vn "t${k}_frag_spv" "$here/shaders/t.frag.in" -S frag -o "$out/shaders/t$k.h" || exit 1
  cat "$out/shaders/t$k.h" >> "$out/shaders/shaders.h"
done
# The rest are built once a word they are given: name, stage, file, what it defines.
while read -r name stage file defines; do
  glslangValidator -V --quiet $defines --vn "${name}_spv" "$here/shaders/$file" -S "$stage" -o "$out/shaders/$name.h" || exit 1
  cat "$out/shaders/$name.h" >> "$out/shaders/shaders.h"
done << 'END'
pair0_vert vert pair.vert.in -DQ=smooth
pair1_vert vert pair.vert.in -DQ=flat
pair2_vert vert pair.vert.in -DQ=noperspective
pair3_vert vert pair.vert.in -DQ=centroid
pair0_frag frag pair.frag.in -DQ=smooth
pair1_frag frag pair.frag.in -DQ=flat
pair2_frag frag pair.frag.in -DQ=noperspective
pair3_frag frag pair.frag.in -DQ=centroid
short1_frag frag short.frag.in -DT=float -DX=c.r
short2_frag frag short.frag.in -DT=vec2 -DX=c.rg
short3_frag frag short.frag.in -DT=vec3 -DX=c.rgb
sign0_frag frag sign.frag.in -DT=ivec4
sign1_frag frag sign.frag.in -DT=uvec4
early00_frag frag early.frag.in -DWHAT=0
early01_frag frag early.frag.in -DWHAT=1
early02_frag frag early.frag.in -DWHAT=2
early10_frag frag early.frag.in -DWHAT=0 -DEARLY
early11_frag frag early.frag.in -DWHAT=1 -DEARLY
early12_frag frag early.frag.in -DWHAT=2 -DEARLY
END
for s in "$here"/shaders/*.spvasm; do
  name=$(basename "$s" .spvasm)_spvasm
  spirv-as --target-env vulkan1.1 "$s" -o "$out/shaders/$name.spv"
  { echo "const uint32_t ${name}_spv[] = {"; od -An -v -tx4 "$out/shaders/$name.spv" | sed 's/ *\([0-9a-f]\{8\}\)/0x\1,/g'; echo "};"; } >> "$out/shaders/shaders.h"
done
for t in "$@"; do
  gcc -O1 -w -I"$out/shaders" -I"$here/../../../vk" "$here/$t.c" -lvulkan -lm -o "$out/native/$t"
  orivon-cc -O2 -w -I"$out/shaders" -I"$here/../../../vk" -I"${ORIVON_PREFIX:?}/include" "$here/$t.c" ${VKLIB:-} -L"$ORIVON_PREFIX/lib" -lvulkan -lwayland-client -lffi -lm -o "$out/wasm/$t.wasm"
done
