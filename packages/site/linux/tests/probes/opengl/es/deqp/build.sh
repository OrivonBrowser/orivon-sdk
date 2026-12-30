#!/bin/bash
# build.sh <folder> [native] [wasm]: deqp-egl, deqp-gles2 and deqp-gles3 of opengl-es-cts-3.2.12.0, for this machine and for
# a tab, in <folder>. wasm needs the compiler kit and its sets (orivon-sdk linux env, with ORIVON_BUILD=eh).
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "${1:?}" && cd "$1" && pwd); shift
[ $# != 0 ] || set -- native wasm
SHA=88327f659065bbacc9d4a5820493038a34ff97dcbc852f7c41d6246e10a8d63f
if [ ! -d "$out/cts" ]; then
  curl -sSfL -o "$out/cts.tar.gz" https://codeload.github.com/KhronosGroup/VK-GL-CTS/tar.gz/refs/tags/opengl-es-cts-3.2.12.0
  echo "$SHA  $out/cts.tar.gz" | sha256sum -c -
  mkdir "$out/cts" && tar -xzf "$out/cts.tar.gz" -C "$out/cts" --strip-components=1
fi
[ -f "$out/cts/.reduced" ] || { python3 "$here/reduce.py" "$out/cts" && touch "$out/cts/.reduced"; }
for side in "$@"; do
  case $side in
    native)
      cmake -S "$out/cts" -B "$out/native" -G Ninja -DDEQP_TARGET=wayland -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS=-w -DCMAKE_C_FLAGS=-w
      nice ninja -C "$out/native" -j2 deqp-egl deqp-gles2 deqp-gles3 ;;
    wasm)
      : "${ORIVON_KIT:?eval the output of orivon-sdk linux env first}"
      cmake -S "$out/cts" -B "$out/wasm" -G Ninja -DCMAKE_TOOLCHAIN_FILE="$ORIVON_KIT/share/orivon.cmake" -DORIVON_BUILD=eh -DDEQP_TARGET=wayland -DWAYLAND_SCANNER=/usr/bin/wayland-scanner \
        -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_FLAGS=-w -DCMAKE_CXX_FLAGS=-w -DCMAKE_C_FLAGS_RELEASE="-O1 -DNDEBUG" -DCMAKE_CXX_FLAGS_RELEASE="-O1 -DNDEBUG" \
        -DGLES_ALLOW_DIRECT_LINK=ON -DDEQP_EGL_LIBRARIES=EGL -DDEQP_GLES2_LIBRARIES=GLESv2 -DDEQP_GLES3_LIBRARIES=GLESv2 -DCMAKE_CXX_STANDARD_LIBRARIES="-lEGL -lGLESv2 -lwayland-client -lffi"
      nice ninja -C "$out/wasm" -j2 deqp-egl deqp-gles2 deqp-gles3 ;;
    *) echo "native or wasm" >&2; exit 64 ;;
  esac
done
