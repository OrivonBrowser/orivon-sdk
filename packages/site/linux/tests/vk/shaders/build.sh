#!/bin/sh
# build.sh <out folder>: the test shaders as SPIR-V and as C arrays.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=${1:?}; mkdir -p "$out"
: > "$out/shaders.h"
for s in "$here"/*.vert "$here"/*.frag "$here"/*.comp; do
  name=$(basename "$s" | tr . _)
  glslangValidator -V --quiet "$s" -o "$out/$name.spv" > /dev/null
  glslangValidator -V --quiet --vn "${name}_spv" "$s" -o "$out/$name.h" > /dev/null
  cat "$out/$name.h" >> "$out/shaders.h"; rm "$out/$name.h"
done
