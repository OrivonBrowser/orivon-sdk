#!/bin/bash
# build.sh <linux|wasm> <source folder> <build folder> [cmake option...]: the way a developer builds a Qt program.
# wasm: with the released kit and sets (L, SDK and ORIVON_LINUX_CACHE set). linux: with a Qt of this computer (QT).
set -eu
side=$1 src=$(cd "$2" && pwd) out=$3; shift 3
if [ "$side" = linux ]; then
  export PATH="${QT:?a Qt 6.8 of this computer}/bin:$PATH"
  cmake -S "$src" -B "$out" -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_PREFIX_PATH="$QT" "$@"
else
  eval "$(ORIVON_BUILD=eh node "$SDK" linux env)"
  cmake -S "$src" -B "$out" -DCMAKE_TOOLCHAIN_FILE="$L/tool/cmake/qt.cmake" -DQT_HOST_PATH="$ORIVON_PREFIX/host/linux-x64" \
    -DCMAKE_PROJECT_INCLUDE="$L/tool/cmake/qt-wayland.cmake" -DCMAKE_BUILD_TYPE=Release -DPKG_CONFIG_ARGN=--static -DCMAKE_SKIP_RPATH=ON "$@"
fi
cmake --build "$out" --parallel 2
