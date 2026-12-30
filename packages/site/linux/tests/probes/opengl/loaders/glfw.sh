#!/bin/bash
# glfw.sh <out folder>: GLFW 3.3.10 and its examples, built from its own source for a tab as a developer does (the eh
# build). The examples link no OpenGL, since GLFW opens it by name, so -lGL is named. ECM of this computer is needed.
set -eu
out=$(mkdir -p "$1" && cd "$1" && pwd); site=$(cd "$(dirname "$0")/../../../.." && pwd)
export ORIVON_BUILD=eh
eval "$(node "$site/../../sdk/bin/orivon-sdk.js" linux env)"
cd "$out"
curl -sSfL -o glfw.tar.gz https://codeload.github.com/glfw/glfw/tar.gz/refs/tags/3.3.10
echo "4ff18a3377da465386374d8127e7b7349b685288cb8e17122f7e1179f73769d5  glfw.tar.gz" | sha256sum -c --quiet -
mkdir -p glfw && tar xzf glfw.tar.gz --strip-components=1 -C glfw
cmake -G Ninja -S glfw -B build -DCMAKE_TOOLCHAIN_FILE="$CMAKE_TOOLCHAIN_FILE" -DGLFW_USE_WAYLAND=ON -DCMAKE_BUILD_TYPE=MinSizeRel \
  -DECM_DIR=/usr/share/ECM/cmake -DGLFW_BUILD_TESTS=OFF -DCMAKE_C_STANDARD_LIBRARIES=-lGL
ninja -C build -j2 examples/all
ls build/examples
