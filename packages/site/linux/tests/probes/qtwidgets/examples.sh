#!/bin/bash
# examples.sh <qtbase source> <out> linux <Qt prefix> | wasm <orivon-sdk bin> -- <folder under examples>...
# qtbase's own examples, one program each, built against Linux's Qt or the set's, from the same sources.
# <out>/<folder with _ for />.wasm is the program; its resources are inside it.
set -u
src=$1 out=$2 side=$3 with=$4; shift 5
here=$(cd "$(dirname "$0")/../../.." && pwd)
# A caller that set ORIVON_PREFIX (libraries made again from this tree) keeps it.
[ "$side" = linux ] || [ -n "${ORIVON_PREFIX:-}" ] || eval "$(ORIVON_BUILD=eh node "$with" linux env)"
mkdir -p "$out/log"
for e in "$@"; do
  n=${e//\//_}
  if [ "$side" = linux ]; then
    cmake -S "$src/examples/$e" -B "$out/b/$n" -G Ninja -DCMAKE_PREFIX_PATH="$with" -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_COMPILER_LAUNCHER=ccache > "$out/log/$n" 2>&1
  else
    cmake -S "$src/examples/$e" -B "$out/b/$n" -G Ninja -DCMAKE_TOOLCHAIN_FILE="$here/tool/cmake/qt.cmake" -DQT_HOST_PATH="$ORIVON_PREFIX/host/linux-x64" \
      -DCMAKE_PROJECT_INCLUDE="$here/tool/cmake/qt-wayland.cmake" -DCMAKE_BUILD_TYPE=Release -DCMAKE_SKIP_RPATH=ON > "$out/log/$n" 2>&1
  fi
  cmake --build "$out/b/$n" -j2 >> "$out/log/$n" 2>&1
  rc=$?
  bins=$(find "$out/b/$n" -type f -perm -u+x ! -path '*/CMakeFiles/*' ! -name '*.so*' ! -name '*.sh')
  first=$(echo "$bins" | grep -m1 . )
  if [ $rc = 0 ] && [ -n "$first" ]; then
    for b in $bins; do if [ "$(basename "$b")" = "${e##*/}" ]; then first=$b; fi; done
    cp "$first" "$out/$n.wasm"; echo "$e built $(echo "$bins" | wc -l)"
  else echo "$e nobuild: $(grep -m1 -E 'error:|CMake Error|undefined symbol' "$out/log/$n" | cut -c1-200)"; fi
done
