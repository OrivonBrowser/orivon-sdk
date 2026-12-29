#!/bin/bash
# build.sh <3|2> <out> [--vulkan]: the probes of one SDL, as a developer builds them. Source the variables of
# `orivon-sdk linux env` with ORIVON_BUILD=fork first. --vulkan links the driver for SDL_GPU and Vulkan.
set -e
here=$(cd "$(dirname "$0")" && pwd); kit=$(cd "$here/../../.." && pwd)
flags=(); [ "${3:-}" != --vulkan ] || flags=("-DCMAKE_EXE_LINKER_FLAGS=$(orivon-pkg-config --static --libs vulkan)")
PKG_CONFIG="orivon-pkg-config --static" cmake -G Ninja -S "$here" -B "$2" -DSDL_VERSION_PROBES="$1" -DCMAKE_TOOLCHAIN_FILE="$kit/tool/cmake/sdl.cmake" -DCMAKE_BUILD_TYPE=Release "${flags[@]}"
ninja -C "$2"
