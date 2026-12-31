#!/bin/bash
# translate.sh <naga.wasm> <work folder>: the shaders of translate/, each compiled, translated and given to Tint. All
# print `ok` but those that WebGPU cannot do, refused by name: int16, storage_texel, and an array of buffers, or of images
# that are written, named by a number the shader reads (dynamic_storage_buffers, dynamic_uniform_buffers, dynamic_storage_images).
set -eu
here=$(cd "$(dirname "$0")" && pwd); w=$(mkdir -p "$2" && cd "$2" && pwd)
for f in "$here"/translate/*; do
  case $f in
    *.spvasm) spirv-as --target-env vulkan1.1 "$f" -o "$w/$(basename "$f").spv" ;;
    *) glslangValidator -V --target-env vulkan1.1 "$f" -o "$w/$(basename "$f").spv" > /dev/null ;;
  esac
done
node "$here/tint.mjs" "$1" "$w"
# The side a specialization constant drops is gone, not only never taken: its writes must not count.
if node "$here/tint.mjs" "$1" "$w/settled_branch.comp.spv" "$w/settled_loads.comp.spv" --wgsl 2> /dev/null | grep -q 'four\[[^]]*\] = '; then
  echo "not ok settled.dropped a write of the side not taken is still there"
else echo "ok settled.dropped"; fi
