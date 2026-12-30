#!/bin/bash
# build.sh <folder> [native] [wasm]: deqp-vk for this machine and for a tab, in <folder>. Run with the C library's env
# sourced; wasm needs libwayland (libs/wayland.sh, KIND=eh), the Vulkan headers and gpu/vk/build.sh eh in $W/deps/eh.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "${1:?}" && cd "$1" && pwd); shift
[ $# != 0 ] || set -- native wasm
COMMIT=6343a79c01cdd888ac292a9288dc8daaa1dac210
if [ ! -d "$out/cts" ]; then
  git clone -q https://github.com/KhronosGroup/VK-GL-CTS "$out/cts"
  git -C "$out/cts" checkout -q "$COMMIT"
  (cd "$out/cts" && python3 external/fetch_sources.py)
  python3 "$here/${CTS_REDUCE:-reduce.py}" "$out/cts"
  git -C "$out/cts" apply "$here/wasi.patch"
fi
for side in "$@"; do
  case $side in
    native)
      cmake -S "$out/cts" -B "$out/native" -G Ninja -DDEQP_TARGET=wayland -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS=-w
      ninja -C "$out/native" -j2 deqp-vk ;;
    wasm)
      : "${W:?}" "${BW_ROOT:?source the env of the C library first}"
      export WASIXCC_WASM_EXCEPTIONS=yes WASIXCC_PIC=no WASIXCC_RUN_WASM_OPT=no
      export PKG_CONFIG_LIBDIR=$W/deps/eh/lib/pkgconfig:$W/deps/eh/share/pkgconfig:$BW_ROOT/build/sysroots/sysroot-exnref-eh/lib/wasm32-wasi/pkgconfig:/usr/share/pkgconfig
      cmake -S "$out/cts" -B "$out/wasm" -G Ninja -DCMAKE_TOOLCHAIN_FILE="$BW_ROOT/libc/orivon/programs/serve/wasix.cmake" -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_FLAGS_RELEASE="-O1 -DNDEBUG" -DCMAKE_CXX_FLAGS_RELEASE="-O1 -DNDEBUG" \
        -DCMAKE_SKIP_RPATH=ON -DDEQP_TARGET=wayland -DCMAKE_FIND_ROOT_PATH="$W/deps/eh" -DCMAKE_PREFIX_PATH="$W/deps/eh" -DCMAKE_FIND_ROOT_PATH_MODE_PROGRAM=NEVER \
        -DCMAKE_FIND_ROOT_PATH_MODE_INCLUDE=ONLY -DCMAKE_FIND_ROOT_PATH_MODE_LIBRARY=ONLY -DCMAKE_FIND_ROOT_PATH_MODE_PACKAGE=ONLY \
        -DCMAKE_C_FLAGS=-w -DCMAKE_CXX_FLAGS=-w -DCMAKE_CXX_STANDARD_LIBRARIES="-L$W/deps/eh/lib -lvulkan -lwayland-client -lffi"
      ninja -C "$out/wasm" -j2 deqp-vk ;;
    *) echo "native or wasm" >&2; exit 64 ;;
  esac
done
