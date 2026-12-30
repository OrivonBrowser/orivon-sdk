#!/bin/bash
# qtbase-tests.sh <qtbase source> <out> linux <Qt prefix> | wasm <orivon-sdk bin> -- tst_name...
# qtbase's own tests, one program each, built against Linux's Qt or the set's, from the same sources.
set -u
src=$1 out=$2 side=$3 with=$4; shift 5
here=$(cd "$(dirname "$0")/../../.." && pwd)
# A caller that set ORIVON_PREFIX (libraries made again from this tree) keeps it.
[ "$side" = linux ] || [ -n "${ORIVON_PREFIX:-}" ] || eval "$(ORIVON_BUILD=eh node "$with" linux env)"
mkdir -p "$out"
for t in "$@"; do
  from=$(grep -rlE "qt_internal_add_test\($t( |\$)" "$src/tests/auto" --include=CMakeLists.txt | head -1)
  [ -n "$from" ] || { echo "$t nosource"; continue; }
  mkdir -p "$out/p/$t"
  printf '%s\n' 'cmake_minimum_required(VERSION 3.19)' "project(one_$t LANGUAGES CXX)" 'find_package(Qt6BuildInternals REQUIRED COMPONENTS STANDALONE_TEST)' \
    'set(QT_BUILD_STANDALONE_TESTS ON)' "add_subdirectory($(dirname "$from") test)" > "$out/p/$t/CMakeLists.txt"
  if [ "$side" = linux ]; then
    cmake -S "$out/p/$t" -B "$out/b/$t" -G Ninja -DCMAKE_PREFIX_PATH="$with" -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_COMPILER_LAUNCHER=ccache > "$out/p/$t/configure.log" 2>&1
  else
    cmake -S "$out/p/$t" -B "$out/b/$t" -G Ninja -DCMAKE_TOOLCHAIN_FILE="$here/tool/cmake/qt.cmake" -DQT_HOST_PATH="$ORIVON_PREFIX/host/linux-x64" \
      -DCMAKE_PROJECT_INCLUDE="$here/tool/cmake/qt-wayland.cmake" -DCMAKE_BUILD_TYPE=Release -DCMAKE_SKIP_RPATH=ON > "$out/p/$t/configure.log" 2>&1
  fi
  cmake --build "$out/b/$t" -j2 > "$out/p/$t/make.log" 2>&1
  bin=$(find "$out/b/$t" -type f -name "$t" -perm -u+x | head -1)
  if [ -n "$bin" ]; then cp "$bin" "$out/$t.wasm"; echo "$t built"; else echo "$t nobuild: $(grep -m1 -E 'error|Error' "$out/p/$t/make.log" "$out/p/$t/configure.log" | cut -c1-200)"; fi
done
